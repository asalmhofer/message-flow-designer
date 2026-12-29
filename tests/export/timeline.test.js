import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/animation/motion.js';
import '../../src/animation/timeline.js';
import '../../src/export/timeline.js';
const {build,at,frames,groups}=globalThis.MessageFlowExportTimeline;
const flows=[{id:'a',length:220},{id:'b',length:260,timing:'withPrevious'},{id:'c',length:300}];
test('export ranges retain simultaneous messages and skip processing and its delay',()=>{
  assert.equal(groups(flows).length,2);
  const noProcessing=build(flows,{speed:100,processing:false}),withProcessing=build(flows,{speed:100,processing:true});
  assert.equal(noProcessing.entries[0].flows.length,2);
  assert.ok(Math.abs(withProcessing.duration-noProcessing.duration-1.8)<.0001);
  assert.ok(!noProcessing.phases.some(p=>p.phase==='processing'));
  assert.deepEqual(build(flows,{start:1,end:1}).entries.flatMap(e=>e.flows.map(f=>f.id)),['c']);
});
test('phase lookup depends on timestamps, including exact boundaries and final hold',()=>{
  const timeline=build(flows,{speed:100,processing:false,hold:1});
  assert.equal(at(timeline,0).phase,'transfer');assert.equal(at(timeline,.6).phase,'arrived');
  assert.equal(at(timeline,1.3).phase,'transfer');assert.equal(at(timeline,1.3).flows[0].id,'c');
  assert.deepEqual(at(timeline,1.3).completed,['a','b']);assert.equal(at(timeline,2.6).phase,'completed');
  assert.equal(at(timeline,200).progress,1);
});
test('scaled media timestamps preserve phase boundaries and exact output holds',()=>{
  const items=flows.map((f,i)=>({...f,animationTiming:i===0?{checkpoint:true,delayMs:300}:undefined}));
  const options={defaults:{travelMs:800,arrivalMs:100,processingMs:500},processing:true,hold:.5,checkpointHold:2};
  for(const playbackRate of [.25,.5,.75,1,1.25,1.5,2,3,4]){
    const plan=build(items,{...options,playbackRate});
    assert.ok(Math.abs(plan.duration-(3.1/playbackRate+2.5))<1e-10);
    assert.equal(plan.phases.find(p=>p.phase==='checkpoint').duration,2);
    assert.equal(plan.phases.at(-1).duration,.5);
    for(const phase of plan.phases){
      assert.equal(at(plan,phase.start).phase,phase.phase);
      assert.equal(at(plan,(phase.start+phase.end)/2).progress,.5);
    }
    assert.equal(plan.timeline.entries[0].transfer.duration,800);
  }
});
test('frame timestamps cover the exact duration without encoding wall-time drift',()=>{
  const sequence=frames(2.213,30);assert.equal(sequence.length,67);
  sequence.forEach((frame,i)=>assert.equal(frame.time,i/30));
  assert.ok(Math.abs(sequence.reduce((sum,f)=>sum+f.duration,0)-2.213)<.000001);
});
test('empty flows still permit static export without an animation',()=>{
  const timeline=build([]);assert.equal(timeline.duration,0);assert.equal(at(timeline,0).phase,'ready');
});
