import test from 'node:test';
import assert from 'node:assert/strict';
import {diagram} from '../fixtures/diagram.js';
import '../../src/storage/diagramDocument.js';
import '../../src/storage/images.js';
import '../../src/state/diagramHistory.js';
import '../../src/model/scenarios.js';

const scenarios=globalThis.MessageFlowScenarios;
const {normalizeDiagram,allSteps}=globalThis.MessageFlowDocuments;
const {pack,unpack}=globalThis.MessageFlowImages;
const start=()=>scenarios.attach(normalizeDiagram(diagram()));
const portable=state=>scenarios.portable(scenarios.journal(state));
let next=0;
const id=prefix=>prefix+'-'+(++next);
function duplicate(state){
  scenarios.change(state,'duplicate',{name:'Cancelled',description:' Payment failed '},id);
  return scenarios.active(state);
}

test('the legacy default stays flat and an empty named scenario owns a separate flow',()=>{
  const state=start(),original=state.messageFlows;
  assert.equal(scenarios.active(state).name,'Default');
  assert.equal(portable(state).messageFlows[0],original[0]);
  assert.equal(portable(state).scenarios,undefined);
  assert.equal(scenarios.change(state,'delete',{},id),false);
  assert.equal(scenarios.change(state,'create',{name:' default ',description:''},id),false);
  scenarios.change(state,'create',{name:' Alternative ',description:'  '},id);
  assert.deepEqual(state.messageFlows,[]);
  assert.equal(scenarios.active(state).name,'Alternative');
  scenarios.change(state,'switch',{targetId:'default'});
  assert.equal(state.messageFlows,original);
  assert.equal(scenarios.suggest(state,false),'Scenario 3');
});

test('duplicate and copy preserve image, style, routing and timing while isolating edits',()=>{
  const state=start(),original=state.messageFlows;
  original[0].style={color:'#345678'};
  const copy=duplicate(state);
  assert.equal(copy.description,'Payment failed');
  assert.equal(copy.messageFlows[0].processingImageDataUrl,original[0].processingImageDataUrl);
  assert.equal(copy.messageFlows[1].timing,'withPrevious');
  state.messageFlows[0].style.color='red';
  state.messageFlows[0].controlPoint.x=10;
  assert.equal(original[0].style.color,'#345678');
  assert.equal(original[0].controlPoint.x,350);
  scenarios.change(state,'copy',{targetId:'default',steps:[state.messageFlows[1]]},id);
  scenarios.change(state,'copy',{targetId:'default',steps:state.messageFlows},id);
  const target=state.scenarios[0].messageFlows;
  assert.deepEqual(target.map(f=>f.timing),['afterPrevious','withPrevious','afterPrevious','afterPrevious','withPrevious']);
  assert.deepEqual(target.map(f=>f.sequenceNumber),[1,2,3,4,5]);
  assert.equal(new Set(allSteps(state).map(s=>s.id)).size,7);
  assert.deepEqual(scenarios.affected(state,new Set(['web'])).map(s=>s.count),[5,2]);
});

test('journal restores scenario identity, membership and pictures after removal, switching and undo',()=>{
  const state=start(),journal=()=>scenarios.journal(state);
  const history=globalThis.MessageFlowHistory.create(journal());
  const copy=duplicate(state);
  history.commit(journal(),'duplicate');
  const firstVersion=history.document();
  state.messageFlows[0].processingImageDataUrl='data:image/png;base64,QQ==';
  history.commit(journal(),'edit image');
  assert.equal(history.document().messageFlows[0],firstVersion.messageFlows[0]);
  const expected=portable(state);
  scenarios.change(state,'delete',{},id);
  history.commit(journal(),'delete');
  assert.equal(history.images().size,2);
  assert.deepEqual(scenarios.portable({schemaVersion:1,...history.undo(journal())}),expected);
  assert.equal(history.document().activeScenarioId,copy.id);
  history.preferences(state.settings,'default');
  assert.equal(history.undo().activeScenarioId,copy.id);
  assert.equal(history.undo().activeScenarioId,'default');
  history.redo();
  history.redo();
  assert.deepEqual(scenarios.portable(history.document()),expected);
  assert.equal(history.redo().scenarios.length,1);
});

test('storage preserves inactive steps and deduplicates common images across scenarios',()=>{
  const state=start();
  duplicate(state);
  const input=portable(state),images=new Map(),record=pack(input,images);
  assert.equal(images.size,1);
  assert.deepEqual(record.refs,[record.refs[0],null,record.refs[0],null]);
  assert.ok(!record.json.includes('data:image/'));
  const restored=unpack(record,new Map([...images].map(([url,key])=>[key,url])));
  assert.deepEqual(restored,normalizeDiagram(input));
  assert.equal(restored.scenarios[0].messageFlows[0].processingImageDataUrl,diagram().messageFlows[0].processingImageDataUrl);
});

test('rejects mixed, ambiguous and damaged scenario files, including invalid inactive steps',()=>{
  const state=start();
  duplicate(state);
  for(const [damage,message] of [
    [d=>d.scenarios[0].playback=null,/Default: Playback must be an object/],
    [d=>d.scenarios[0].playback.animationSpeed=0,/Default: Animation speed/],
    [d=>d.scenarios[0].playback.playbackRate=1.1,/Default: Unsupported playback speed/],
    [d=>d.settings.playbackRate='2',/Unsupported playback speed/],
    [d=>d.scenarios[0].playback.showProcessingActionInPresentation=1,/Default: Show processing/],
    [d=>d.settings.showScenarioNameInPresentation='false',/showScenarioNameInPresentation/],
    [d=>d.scenarios=[],/at least one/],
    [d=>d.messageFlows=[],/top-level/],
    [d=>d.activeScenarioId='missing',/active scenario/],
    [d=>d.scenarios[0].id=d.scenarios[1].id,/Duplicate scenario id/],
    [d=>d.scenarios[0].name=' CANCELLED ',/Duplicate scenario name/],
    [d=>d.scenarios[0].name=' ',/needs a name/],
    [d=>d.scenarios[0].description=42,/description must be text/],
    [d=>delete d.scenarios[0].messageFlows,/messageFlows array/],
    [d=>d.scenarios[0].messageFlows[1].sequenceNumber=1,/Duplicate sequence/],
    [d=>d.scenarios[0].messageFlows[0].id=d.scenarios[1].messageFlows[0].id,/Duplicate flow id/],
    [d=>d.scenarios[0].messageFlows[0].targetComponentId='missing',/Default: .*missing component/]
  ]){
    const input=structuredClone(portable(state));
    damage(input);
    assert.throws(()=>normalizeDiagram(input),message);
  }
});

test('old diagrams keep their travel baseline at 1× and flat diagrams round-trip each rate',()=>{
  const data=diagram();
  data.settings.animationSpeed=86;
  const state=scenarios.attach(normalizeDiagram(data));
  assert.equal(scenarios.active(state).playback.playbackRate,1);
  for(const rate of [.25,.5,.75,1,1.25,1.5,2,3,4]){
    scenarios.active(state).playback.playbackRate=rate;
    const restored=scenarios.active(scenarios.attach(normalizeDiagram(portable(state)))).playback;
    assert.equal(restored.playbackRate,rate);
    assert.equal(restored.animationSpeed,86);
  }
});

test('playback preferences follow a scenario without creating edits or losing redo',()=>{
  const state=start(),current=scenarios.active(state);
  const history=globalThis.MessageFlowHistory.create(scenarios.journal(state));
  current.playback.animationSpeed=29;
  current.playback.playbackRate=1.5;
  history.preferences(state.settings,current.id,current.playback);
  assert.equal(history.size,0);
  assert.equal(scenarios.portable(history.document()).settings.animationSpeed,29);
  const copy=duplicate(state);
  history.commit(scenarios.journal(state),'duplicate');
  assert.equal(copy.playback.animationSpeed,29);
  assert.equal(copy.playback.playbackRate,1.5);
  assert.notEqual(copy.playback,current.playback);
  copy.playback={animationSpeed:87,playbackRate:2,showProcessingActionInPresentation:true};
  history.preferences(state.settings,copy.id,copy.playback);
  const saved=history.document();
  assert.equal(history.size,1);
  assert.ok(Object.isFrozen(saved.scenarios[1].playback));
  assert.equal(saved.scenarios[0].playback.animationSpeed,29);
  scenarios.change(state,'delete',{},id);
  history.commit(scenarios.journal(state),'delete');
  assert.deepEqual(history.undo().scenarios[1].playback,copy.playback);
  history.preferences(state.settings,current.id,current.playback);
  assert.equal(history.redoLabel,'delete');
  assert.equal(history.redo().scenarios.length,1);
});

test('undoing a timing edit preserves subsequent playback preferences and redo restores the durations',()=>{
  const state=start(),current=scenarios.active(state);
  const history=globalThis.MessageFlowHistory.create(scenarios.journal(state));
  const timingDefaults={processingMs:700,delayMs:5};
  scenarios.change(state,'timing',{timingDefaults});
  history.commit(scenarios.journal(state),'timing');
  current.playback.animationSpeed=31;
  current.playback.playbackRate=.75;
  current.playback.showProcessingActionInPresentation=true;
  history.preferences(state.settings,current.id,current.playback);
  const previous=history.undo().scenarios[0].playback;
  assert.deepEqual(previous,{animationSpeed:31,playbackRate:.75,showProcessingActionInPresentation:true});
  assert.deepEqual(history.redo().scenarios[0].playback,current.playback);
});

test('checking an unfinished scenario does not mark unrelated complete flows as invalid',()=>{
  const state=start(),copy=duplicate(state);
  copy.messageFlows[1].messageText='  ';
  assert.deepEqual(scenarios.issues(copy,state.components),['Flow 2 has no message text.']);
  assert.deepEqual(scenarios.issues(state.scenarios[0],state.components),[]);
  copy.messageFlows=[];
  assert.deepEqual(scenarios.issues(copy,state.components),['No message flows exist yet.']);
  state.components.push({id:'extra',name:''});
  assert.deepEqual(scenarios.issues(state.scenarios[0],state.components),[]);
  state.scenarios[0].messageFlows[0].targetComponentId='extra';
  assert.deepEqual(scenarios.issues(state.scenarios[0],state.components),['Flow 1 has an unnamed target component.']);
});
