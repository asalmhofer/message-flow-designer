import test from 'node:test';
import assert from 'node:assert/strict';
import {diagram} from '../fixtures/diagram.js';
import '../../src/storage/diagramDocument.js';
import '../../src/storage/images.js';
import '../../src/state/diagramHistory.js';

const images=globalThis.MessageFlowImages;
const assetsFor=pool=>new Map([...pool].map(([url,id])=>[id,url]));

test('the storage envelope reuses a single asset across steps and versions, with untouched portable input',()=>{
  const data=diagram(),pool=new Map();
  data.messageFlows[1].processingImageDataUrl=data.messageFlows[0].processingImageDataUrl;
  const before=structuredClone(data);
  const a=images.pack(data,pool);
  data.settings.zoom=1.5;
  const b=images.pack(data,pool);
  assert.deepEqual(data.messageFlows,before.messageFlows);
  assert.equal(pool.size,1);
  assert.equal(a.refs[0],a.refs[1]);
  assert.deepEqual(a.refs,b.refs);
  assert.notEqual(a.revision,b.revision);
  assert.ok(!a.json.includes('data:image/'));
  assert.deepEqual(images.unpack(a,assetsFor(pool)),globalThis.MessageFlowDocuments.normalizeDiagram(before));
  const usage=images.usage([a,b],assetsFor(pool));
  assert.equal(usage.unique,1);
  assert.equal(usage.uses,2);
  assert.equal(usage.images,images.bytes(before.messageFlows[0].processingImageDataUrl));
  assert.ok(usage.diagram>0 && usage.backup>0);
});

test('missing assets, invalid image data and inconsistent reference lists cannot load silently',()=>{
  const pool=new Map(),record=images.pack(diagram(),pool);
  assert.throws(()=>images.unpack(record,new Map()),/missing/);
  assert.throws(()=>images.unpack(record,new Map([[record.refs[0],'https://invalid']])),/embedded/);
  assert.throws(()=>images.unpack({...record,refs:[]},assetsFor(pool)),/incomplete/);
  assert.equal(images.retained([{json:'damaged'}],pool,[]),null);
});

test('image retention covers replacements, undo, redo, branch removal, backup and recovery',()=>{
  const live=diagram(),pool=new Map();
  const first=images.pack(live,pool);
  const history=globalThis.MessageFlowHistory.create(live,{limit:2});
  const flow=live.messageFlows[0],a=flow.processingImageDataUrl;
  const b='data:image/png;base64,QQ==';
  flow.processingImageDataUrl=b;
  history.commit(live,'import',{replace:true});
  const second=images.pack(live,pool);
  const prior=history.undo();
  assert.deepEqual(history.images(),new Set([a,b]));
  prior.components[0].x++;
  history.commit(prior,'move');
  assert.deepEqual(history.images(),new Set([a]));
  assert.deepEqual(images.retained([first,null,second],pool,history.images()),new Set([pool.get(a),pool.get(b)]));
  prior.messageFlows.splice(0,1);
  history.commit(prior,'delete');
  assert.ok(history.images().has(a));
  for(let i=0;i<2;i++){
    prior.components[0].x++;
    history.commit(prior,'move');
  }
  assert.equal(history.images().size,0);
  assert.deepEqual(images.retained([null,first],pool,history.images()),new Set([pool.get(a)]));
  assert.equal(images.retained([],pool,history.images()).size,0);
});

test('an image over one MiB is stored once even with many repeated placements',()=>{
  const data=diagram(),pool=new Map();
  const image='data:image/jpeg;base64,'+'abcd'.repeat(350000);
  data.messageFlows=Array.from({length:10},(_,i)=>({...data.messageFlows[0],id:String(i),sequenceNumber:i+1,processingImageDataUrl:image}));
  const packed=images.pack(data,pool);
  assert.ok(images.imageSize(image)>=images.largeImage);
  assert.equal(images.imageSize('data:image/png;base64,QQ=='),1);
  assert.equal(images.format(1024**2),'1 MiB');
  assert.equal(images.format(1024),'1 KiB');
  assert.equal(images.bytes('☃'),3);
  assert.ok(packed.json.length<10000);
  assert.equal(pool.size,1);
  assert.equal(images.unpack(packed,assetsFor(pool)).messageFlows[9].processingImageDataUrl,image);
});
