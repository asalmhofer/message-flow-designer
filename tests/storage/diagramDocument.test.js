import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/storage/diagramDocument.js';
import { importProjectFromText } from '../../src/storage/importExportService.js';
import { diagram } from '../fixtures/diagram.js';

const { normalizeDiagram, createAutosaveRepository } = globalThis.MessageFlowDocuments;
function memoryStorage(){
  const values = new Map();
  return { getItem:key => values.get(key) ?? null, setItem:(key,value) => values.set(key,value) };
}
test('current diagram JSON round-trips without losing features or mutating input', () => {
  const input = diagram(), original = structuredClone(input);
  const normalized = normalizeDiagram(input);
  assert.deepEqual(input, original);
  assert.deepEqual(normalizeDiagram(JSON.parse(JSON.stringify(normalized))), normalized);
  assert.equal(normalized.components[0].shape, 'text');
  assert.equal(normalized.messageFlows[0].hiddenInDrawingMode, true);
  assert.equal(normalized.messageFlows[1].timing, 'withPrevious');
  assert.equal(normalized.messageFlows[0].processingImageDataUrl, input.messageFlows[0].processingImageDataUrl);
  assert.deepEqual(normalized.messageFlows[0].controlPoint, input.messageFlows[0].controlPoint);
});
test('optional timing survives both imports and malformed timing is rejected before use',()=>{
  const data=diagram(),timing={travelMs:320,arrivalMs:0,processingMs:1500,delayMs:5,checkpoint:true};
  data.settings.timingDefaults={delayMs:10};
  data.messageFlows[0].animationTiming=timing;
  assert.deepEqual(normalizeDiagram(data).messageFlows[0].animationTiming,timing);
  assert.deepEqual(importProjectFromText(JSON.stringify(data)).flowSteps[0].animationTiming,timing);
  for(const bad of [{travelMs:0},{arrivalMs:-1},{processingMs:1.2},{delayMs:600001},{travelMs:'5'},{checkpoint:1}]){
    data.messageFlows[0].animationTiming=bad;
    assert.throws(()=>normalizeDiagram(data),/timing|checkpoint/);
  }
  delete data.messageFlows[0].animationTiming;
  data.settings.timingDefaults={checkpoint:true};
  assert.throws(()=>normalizeDiagram(data),/timing/);
  delete data.settings.timingDefaults;
  const scenarios=[{id:'one',name:'First',messageFlows:data.messageFlows},
    {id:'two',name:'Second',messageFlows:[],playback:{timingDefaults:{delayMs:-1}}}];
  assert.throws(()=>normalizeDiagram({components:data.components,scenarios,activeScenarioId:'one'}),/Second.*timing/);
});
test('legacy flows without a connection style keep their curved routing', () => {
  const input = diagram();
  delete input.messageFlows[0].connectionStyle;
  const normalized = normalizeDiagram(input);
  assert.equal(normalized.messageFlows[0].connectionStyle, 'arc');
});
test('modular import preserves text, hidden connectors, viewport and processing images', () => {
  const input = diagram();
  const result = importProjectFromText(JSON.stringify(input));
  assert.equal(result.components[0].shapeType, 'text');
  assert.equal(result.connectors[0].visibility.visibleInEditor, false);
  assert.deepEqual(result.viewport, {zoom:0.82,panX:28,panY:34});
  assert.equal(result.flowSteps[0].imageRef, input.messageFlows[0].processingImageDataUrl);
  assert.equal(result.flowSteps[1].executionMode, 'withPrevious');
});
for(const [name, mutate] of [
  ['duplicate component ids', d => d.components[1].id = 'web'],
  ['duplicate flow ids', d => d.messageFlows[1].id = 'request'],
  ['missing endpoint', d => d.messageFlows[0].targetComponentId = 'missing'],
  ['invalid dimensions', d => d.components[0].width = -1],
  ['unsupported shape', d => d.components[0].shape = 'unknown'],
  ['invalid zoom', d => d.settings.zoom = 'large'],
  ['duplicate order', d => d.messageFlows[1].sequenceNumber = 1],
  ['future schema', d => d.schemaVersion = 99],
]) test(`rejects ${name}`, () => { const d = diagram(); mutate(d); assert.throws(() => normalizeDiagram(d)); });
test('fills missing legacy dimensions and preserves decimal sub-step order for migration', () => {
  const d = diagram(); delete d.components[0].width; d.messageFlows[1].sequenceNumber = '1.1';
  const result = normalizeDiagram(d);
  assert.equal(result.components[0].width, 160);
  assert.equal(result.messageFlows[1].sequenceNumber, '1.1');
});
test('out-of-order v1 steps are sorted before timing is applied, without changing the input', () => {
  const steps = [
    {id:'second',sequenceNumber:'20',timing:'withPrevious'},
    {id:'third',sequenceNumber:30,timing:'afterPrevious'},
    {id:'first',sequenceNumber:10,timing:'withPrevious'}
  ];
  const original=structuredClone(steps);
  const ordered=globalThis.MessageFlowDocuments.orderedSteps(steps);
  assert.deepEqual(ordered.map(f=>[f.id,f.sequenceNumber,f.timing]),[
    ['first',1,'afterPrevious'],['second',2,'withPrevious'],['third',3,'afterPrevious']
  ]);
  assert.deepEqual(steps,original);
});
test('legacy decimal substeps sort numerically and preserve simultaneous groups during migration', () => {
  const data=diagram();
  data.messageFlows=['1.10','2','1.2','1.1','1'].map(sequenceNumber=>({
    ...data.messageFlows[0],id:'f'+sequenceNumber,sequenceNumber
  }));
  const result=importProjectFromText(JSON.stringify(data));
  assert.deepEqual(result.flowSteps.map(step=>[step.id,step.executionMode]),[
    ['f1','afterPrevious'],['f1.1','withPrevious'],['f1.2','withPrevious'],['f1.10','withPrevious'],['f2','afterPrevious']
  ]);
});
test('autosave keeps a previous valid document and recovers without overwriting damaged data', () => {
  const storage = memoryStorage();
  const repository = createAutosaveRepository(() => storage, 'diagram');
  repository.load(); repository.save(diagram());
  const edited = diagram(); edited.components[0].name = 'Changed'; repository.save(edited);
  storage.setItem('diagram', '{broken');
  const reopened = createAutosaveRepository(() => storage, 'diagram');
  const result = reopened.load();
  assert.equal(result.recovered, true);
  assert.equal(result.document.components[0].name, 'Web UI');
  assert.throws(() => reopened.save(edited), /Autosave paused/);
  assert.equal(storage.getItem('diagram'), '{broken');
  reopened.resume(edited);
  assert.equal(storage.getItem('diagram.recovery'), '{broken');
  assert.equal(JSON.parse(storage.getItem('diagram')).components[0].name, 'Changed');
});
test('a stale tab cannot overwrite the primary or backup even before the storage event', () => {
  const storage = memoryStorage();
  const first = createAutosaveRepository(() => storage, 'diagram');
  const second = createAutosaveRepository(() => storage, 'diagram');
  first.load();
  first.save(diagram());
  const original = storage.getItem('diagram');
  second.load();
  const edited = diagram();
  edited.components[0].name = 'Newer diagram';
  first.save(edited);
  const latest = storage.getItem('diagram');
  assert.throws(() => second.save(diagram()), /Another tab/);
  assert.equal(second.conflicted(), true);
  assert.throws(() => second.resume(diagram()), /Another tab/);
  assert.equal(storage.getItem('diagram'), latest);
  assert.equal(storage.getItem('diagram.backup'), original);
  assert.equal(second.load().document.components[0].name, 'Newer diagram');
  assert.equal(second.conflicted(), false);
  second.save(diagram());
  assert.equal(storage.getItem('diagram.backup'), latest);
});
test('creation and removal in another tab pause saving until an explicit reload', () => {
  const storage = memoryStorage();
  const repository = createAutosaveRepository(() => storage, 'diagram');
  repository.load();
  storage.setItem('diagram', JSON.stringify(diagram()));
  assert.equal(repository.checkForConflict(), true);
  storage.setItem('diagram', null);
  assert.throws(() => repository.save(diagram()), /Another tab/);
  repository.load();
  repository.save(diagram());
  storage.setItem('diagram', null);
  assert.throws(() => repository.save(diagram()), /Another tab/);
  assert.equal(storage.getItem('diagram'), null);
});
test('recovery restores an unchanged backup once and cannot replace a repair in another tab', () => {
  const storage = memoryStorage();
  const first = createAutosaveRepository(() => storage, 'diagram');
  const second = createAutosaveRepository(() => storage, 'diagram');
  first.save(diagram());
  const valid = storage.getItem('diagram');
  storage.setItem('diagram.backup', valid);
  storage.setItem('diagram', '{damaged');
  const restored = first.load().document;
  second.load();
  first.resume(restored);
  assert.equal(storage.getItem('diagram'), valid);
  assert.equal(storage.getItem('diagram.recovery'), '{damaged');
  assert.throws(() => second.resume(diagram()), /Another tab/);
  assert.equal(storage.getItem('diagram'), valid);
  assert.equal(second.recoveryText(), '{damaged');
});
test('storage failures preserve the saved document and allow retry', () => {
  const storage = memoryStorage();
  const repository = createAutosaveRepository(() => storage, 'diagram');
  repository.save(diagram());
  const original = storage.getItem('diagram');
  const setItem = storage.setItem;
  storage.setItem = () => { throw new Error('Storage is full'); };
  const edited = diagram(); edited.components[0].name = 'Changed';
  assert.throws(() => repository.save(edited), /Storage is full/);
  assert.equal(storage.getItem('diagram'), original);
  storage.setItem = setItem;
  repository.resume(edited);
  assert.equal(JSON.parse(storage.getItem('diagram')).components[0].name, 'Changed');
});
