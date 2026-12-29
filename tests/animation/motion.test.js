import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/animation/motion.js';
import '../../src/animation/transferLayout.js';

const {transferDuration,travelProgress} = globalThis.MessageFlowMotion;

test('presentation deduplicates exact message names and routes independently',()=>{
  const flows=['Submit','Submit','submit','Submit'].map((messageText,i)=>({
    messageText,sourceComponentId:'A',targetComponentId:i===1?'B':'C'
  }));
  assert.deepEqual(globalThis.MessageFlowMotion.summary(flows,id=>id),{
    name:'Submit | submit',route:'A → C | A → B'
  });
});

test('stacked token names avoid each other and the dots at both edges of the viewport',()=>{
  const view={x:20,y:10,width:500,height:300};
  for(const point of [{x:30,y:20},{x:500,y:300},{x:250,y:140}]){
    const items=[1,2,3,4].map(id=>({id,point,radius:7,width:100+id*20,height:id%2?46:29}));
    const boxes=[...globalThis.MessageFlowTransferLayout.labels(items,view,1).values()];
    assert.equal(boxes.length,items.length);
    for(const [i,box] of boxes.entries()){
      assert.ok(box.x>=view.x && box.x+box.width<=view.x+view.width);
      assert.ok(box.y>=view.y && box.y+box.height<=view.y+view.height);
      assert.ok(box.y>point.y+7 || box.y+box.height<point.y-7);
      for(const other of boxes.slice(0,i)) assert.ok(box.y>other.y+other.height || box.y+box.height<other.y);
    }
  }
});

test('phase durations round to tenths, preserve zero and keep short phases active',()=>{
  const {phaseDuration,durationForAnimationSpeed}=globalThis.MessageFlowMotion;
  assert.deepEqual([0,1,49,100,149,150,650,1585,599999].map(phaseDuration),[0,100,100,100,100,200,700,1600,600000]);
  for(let speed=1;speed<=100;speed++){
    for(const length of [32,210,586,1024]){
      assert.equal(transferDuration(durationForAnimationSpeed(speed),[length])%100,0);
    }
  }
});

test('distance adjusts short and long transfers before rounding to tenths',()=>{
  assert.equal(transferDuration(1000,[80]),800);
  assert.equal(transferDuration(1000,[240]),1000);
  assert.equal(transferDuration(1000,[520]),1000);
  assert.equal(transferDuration(1000,[650]),1300);
  assert.equal(transferDuration(1000,[10000]),1400);
});

test('simultaneous paths share the longest path timing regardless of ordering',()=>{
  assert.equal(transferDuration(550,[80,650]),transferDuration(550,[650,80]));
  assert.equal(transferDuration(550,[80,650]),transferDuration(550,[650]));
});

test('travel starts with a departure cue, progresses monotonically and reaches its endpoint',()=>{
  assert.equal(travelProgress(0),0);
  assert.equal(travelProgress(.08),0);
  let previous = 0;
  for(let i=9;i<=100;i++){
    const current=travelProgress(i/100);
    assert.ok(current>=previous && current<=1);
    previous=current;
  }
  assert.equal(travelProgress(1),1);
});
