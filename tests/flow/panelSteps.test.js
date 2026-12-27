import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/animation/motion.js';
import '../../src/flow/panelSteps.js';

const steps=globalThis.MessageFlowPanelSteps;
const {groups}=globalThis.MessageFlowMotion;
const components=[{id:'a',name:'Orders'},{id:'b',name:'Inventory'},{id:'c',name:'Payments'}];
const flows=[
  {id:'1',sequenceNumber:1,sourceComponentId:'b',targetComponentId:'a',messageText:'Create',timing:'afterPrevious'},
  {id:'2',sequenceNumber:2,sourceComponentId:'a',targetComponentId:'c',messageText:'Charge',timing:'afterPrevious',style:{color:'#333333'}},
  {id:'3',sequenceNumber:3,sourceComponentId:'a',targetComponentId:'b',messageText:'Reserve',actionText:'Check quantities',timing:'withPrevious',hiddenInDrawingMode:true},
  {id:'4',sequenceNumber:4,sourceComponentId:'b',targetComponentId:'a',messageText:'Accept',timing:'afterPrevious'}
];
const ids=items=>items.map(f=>f.id);
const project=query=>steps.project(groups(flows),components,query);
test('search preserves execution groups and original step numbers, including hidden messages',()=>{
  const before=structuredClone(flows);
  const view=project('  QUANTITIES ');
  assert.equal(view.matched,1);
  assert.equal(view.total,4);
  assert.equal(view.partial,true);
  assert.deepEqual(ids(view.results[0].group),['2','3']);
  assert.equal(view.results[0].visible[0].sequenceNumber,3);
  assert.equal(project('inventory').matched,3);
  assert.equal(project('payments').matched,1);
  assert.equal(project('charge').results[0].visible[0].id,'2');
  assert.equal(project('orders').partial,false);
  assert.equal(project('  ').filtered,false);
  assert.equal(project().matched,flows.length);
  assert.deepEqual(flows,before);
});

test('duplicating a leader leaves the original group intact and copies nested settings independently',()=>{
  const result=steps.duplicate(flows,'2','copy');
  assert.deepEqual(groups(result).map(ids),[['1'],['2','3'],['copy'],['4']]);
  assert.deepEqual(result[3],{...flows[1],id:'copy'});
  result[3].style.color='#123456';
  assert.equal(flows[1].style.color,'#333333');
  const sibling=steps.duplicate(flows,'3','copy');
  assert.deepEqual(groups(sibling).map(ids),[['1'],['2','3','copy'],['4']]);
  assert.equal(steps.duplicate(flows,'absent','copy'),null);
});

test('moving an execution group crosses the adjacent group in one action',()=>{
  const items=groups(flows);
  assert.deepEqual(ids(steps.moveGroup(items,'2',-1)),['2','3','1','4']);
  assert.deepEqual(ids(steps.moveGroup(items,'2',1)),['1','4','2','3']);
  assert.equal(steps.moveGroup(items,'1',-1),null);
  assert.equal(steps.moveGroup(items,'4',1),null);
  assert.deepEqual(items.map(ids),[['1'],['2','3'],['4']]);
});

test('insertions infer connected endpoints and preserve adjacent simultaneous messages',()=>{
  assert.deepEqual(steps.insertion(flows,1,components),{source:'a',target:'c',timing:'afterPrevious'});
  assert.deepEqual(steps.insertion(flows,2,components),{source:'a',target:'b',timing:'withPrevious'});
  assert.deepEqual(steps.insertion([],0,components),{source:'a',target:'b',timing:'afterPrevious'});
  assert.deepEqual(steps.insertion(flows,flows.length,[components[1]]),{source:'b',target:'b',timing:'afterPrevious'});
});
