import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../../src/animation/motion.js';
import '../../src/canvas/labelLayout.js';
import '../../src/runtime/calculations.js';

function setup(size=4){
  const components=Array.from({length:size},(_,i)=>({
    id:'c'+i,shape:'rectangle',x:i*250,y:0,width:100,height:70
  }));
  const flows=components.map((c,i)=>({
    id:'f'+i,sourceComponentId:c.id,targetComponentId:components[(i+1)%size].id,
    messageText:'Message '+i,sequenceNumber:i+1,timing:i===1?'withPrevious':'afterPrevious'
  }));
  const calls={groups:0,paths:0,measure:0,layout:0};
  const cache=globalThis.MessageFlowCalculations.create({
    groupFlows(list){ calls.groups++; return globalThis.MessageFlowMotion.groups(list); },
    buildPath(flow,s,t,index,count){
      calls.paths++;
      return {id:flow.id,index,count,labelX:(s.x+t.x)/2,labelY:s.y-50};
    },
    measureLabel(text,fontSize){
      calls.measure++;
      return {lines:[text],width:text.length*8,height:fontSize+8};
    },
    layoutLabels(items,obstacles){
      calls.layout++;
      return globalThis.MessageFlowLabels.layoutLabels(items,obstacles);
    }
  });
  const paths=()=>cache.connections(flows,cache.components(components));
  const labels=(size=15)=>cache.labels(flows,components,paths(),size);
  return {cache,components,flows,calls,paths,labels};
}

test('repeated redraws of 250 connections do no extra grouping, routing, measuring or placement',()=>{
  const {components,flows,cache,calls,labels}=setup(250);
  const before=JSON.stringify({components,flows});
  const first=labels(), groups=cache.execution(flows);
  for(let i=0;i<60;i++){
    assert.equal(cache.execution(flows),groups);
    assert.equal(labels(),first);
  }
  assert.deepEqual(calls,{groups:1,paths:250,measure:250,layout:1});
  assert.equal(JSON.stringify({components,flows}),before);
});

test('ID maps follow appends, removal and replacement on undo or import with reused IDs',()=>{
  const {components,flows,cache}=setup();
  for(const [items,index] of [[components,cache.components],[flows,cache.flows]]){
    const first=index(items);
    items[0].name='Updated';
    assert.equal(index(items),first);
    assert.equal(first.get(items[0].id).name,'Updated');
    items.push({id:'extra'});
    assert.equal(index(items).get('extra'),items.at(-1));
    const replacement=structuredClone(items);
    assert.equal(index(replacement).get(items[0].id),replacement[0]);
    assert.equal(index(replacement.slice(0,-1)).has('extra'),false);
  }
});

test('groups keep live text, and refresh after timing edits, renumbering, reordering and replacement',()=>{
  const {cache,flows}=setup();
  const first=cache.execution(flows);
  assert.deepEqual(first.groups[0].ids,['f0','f1']);
  assert.equal(first.groups[1].first,3);
  assert.equal(first.groups[0].last,2);
  assert.equal(first.groupById.get('f1'),0);
  flows[0].messageText='Revised';
  assert.equal(cache.execution(flows),first);
  assert.equal(first.raw[0][0].messageText,'Revised');
  flows[1].timing='afterPrevious';
  assert.equal(cache.execution(flows).groupById.get('f1'),1);
  flows[1].sequenceNumber=6;
  assert.equal(cache.execution(flows).groups[1].label,'6');
  flows.reverse();
  assert.equal(cache.execution(flows).groupById.get('f1'),2);
  const replacement=structuredClone(flows);
  assert.equal(cache.execution(replacement).raw[0][0],replacement[0]);
});

test('only affected paths rebuild after geometry, bend, direction, port and attachment edits',()=>{
  const {components,flows,paths,calls}=setup();
  const first=paths();
  components[0].fillColor='#ffffff';
  flows[0].style={color:'#000000'};
  flows[0].hiddenInDrawingMode=true;
  paths();
  assert.equal(calls.paths,4);
  for(const field of ['x','y','width','height']){
    components[0][field]+=10;
    const before=calls.paths;
    assert.equal(paths().get('f1'),first.get('f1'));
    assert.equal(calls.paths,before+2);
  }
  components[0].shape='umlPort';
  components[0].attachment={side:'left'};
  paths();
  components[0].attachment.side='top';
  paths();
  assert.equal(calls.paths,16);
  for(const patch of [{connectionStyle:'angular'},{sourcePortId:'right50'},{targetPortId:'left50'},
    {controlPoint:{x:10,y:15}},{sourceComponentId:'c1'},{targetComponentId:'c0'}]){
    const before=calls.paths;
    Object.assign(flows[0],patch);
    paths();
    assert.equal(calls.paths,before+1);
  }
  flows[0].controlPoint.x++;
  paths();
  assert.equal(calls.paths,23);
});

test('duplicate lanes include hidden steps, follow ordering, and separate replies and loops',()=>{
  const {flows,paths}=setup();
  const lane=id=>{const {index,count}=paths().get(id);return [index,count];};
  flows.push({...flows[0],id:'copy',hiddenInDrawingMode:true});
  assert.deepEqual(lane('f0'),[0,2]);
  assert.deepEqual(lane('copy'),[1,2]);
  flows.reverse();
  assert.deepEqual(lane('copy'),[0,2]);
  Object.assign(flows[0],{sourceComponentId:'c1',targetComponentId:'c0'});
  assert.deepEqual(lane('f0'),[0,1]);
  flows[0].targetComponentId='c1';
  flows.push({...flows[0],id:'loop'});
  assert.deepEqual(lane('loop'),[1,2]);
  flows.shift();
  assert.deepEqual(lane('loop'),[0,1]);
});

test('label layout follows text, visibility, offsets, obstacles, order and effective zoom',()=>{
  const {components,flows,calls,labels}=setup();
  const first=labels();
  flows[0].style={textColor:'#000000'};
  flows[0].actionText='New processing action';
  assert.equal(labels(),first);
  flows[0].messageText='Updated';
  assert.deepEqual(labels().items[0].lines,['Updated']);
  assert.equal(calls.measure,5);
  flows[0].labelOffset={x:20,y:10};
  const placed=labels().placements.get('f0');
  flows[0].labelOffset.x+=5;
  assert.equal(labels().placements.get('f0').x,placed.x+5);
  delete flows[0].labelOffset;
  const automatic=labels();
  components.push({id:'extra',shape:'rectangle',...automatic.placements.get('f0')});
  assert.notDeepEqual(labels().placements.get('f0'),automatic.placements.get('f0'));
  components.at(-1).shape='package';
  assert.deepEqual(labels().placements,automatic.placements);
  flows[0].hiddenInDrawingMode=true;
  assert.equal(labels().placements.has('f0'),false);
  flows.reverse();
  assert.equal(labels().items[0].id,'f3');
  assert.equal(calls.measure,5);
  assert.equal(labels(22).items[0].fontSize,22);
  assert.equal(calls.measure,8);
});
