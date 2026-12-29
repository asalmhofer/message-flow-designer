import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/animation/motion.js';
import '../../src/animation/timeline.js';
import '../../src/animation/playback.js';
import '../../src/export/timeline.js';

const motion=globalThis.MessageFlowMotion;
const engine=globalThis.MessageFlowTimeline;
const media=globalThis.MessageFlowExportTimeline;
const flows=[{id:'one',length:80},{id:'two',length:220,timing:'withPrevious'},
  {id:'three',length:680},{id:'four',length:70}];

// A deliberately irregular clock. No callbacks run between sample times.
function live(options={},items=flows){
  let time=0,callback=null;
  const settings={mode:'auto',processing:true,speed:100,loop:false,...options};
  const groups=motion.groups(items);
  const clock=globalThis.MessageFlowPlayback.createClock({
    now:()=>time,request:fn=>{assert.equal(callback,null,'only one frame can be outstanding');callback=fn;return 0;},
    cancel:()=>{callback=null;}
  });
  const player=globalThis.MessageFlowPlayback.create({clock,groups:()=>groups,settings:()=>settings});
  const advance=ms=>{
    time+=ms;
    const fn=callback;
    callback=null;
    fn?.(time);
    return player.state;
  };
  const configure=changes=>{Object.assign(settings,changes);player.configure();};
  return {player,state:player.state,clock,advance,configure,pending:()=>!!callback};
}

test('scrub samples the same phases as export in both directions and resumes at that frame',()=>{
  const {player,state,advance,pending}=live();
  const exported=media.build(flows,{processing:true,speed:100,hold:0});
  player.start(2);
  for(const time of [4200,100,3100,2199,2200,2199,0,500,700,600,0,550]){
    player.scrub(time);
    const frame=media.at(exported,time/1000);
    assert.deepEqual([state.index,state.phase,state.progress,state.pulse,...state.completed],
      [frame.index,frame.phase,frame.progress,frame.pulse,...frame.completed]);
    assert.ok(state.paused);
    assert.equal(state.time,time);
    assert.equal(pending(),false);
  }
  advance(10000);
  player.toggle();
  assert.equal(advance(49).time,599);
  assert.equal(advance(1).phase,'arrived');
  player.scrub(Infinity);
  assert.ok(pending());
  player.scrub(80000);
  assert.equal(state.time,Math.round(exported.duration*1000));
  assert.ok(state.atEnd && !pending());
  player.toggle();
  assert.equal(state.time,0);
  assert.equal(advance(300).progress,.5);
});

test('a range may start and finish inside phases and replay after its exact out point',()=>{
  const {player,state,advance,pending}=live();
  player.setRange({start:300,end:2500});
  player.toggle();
  assert.equal(state.progress,.5);
  assert.equal(advance(2100).index,1);
  advance(5000);
  assert.equal(state.progress,300/700);
  assert.ok(state.paused && state.atEnd && !pending());
  assert.equal(state.time,2500);
  player.toggle();
  assert.equal(state.time,300);
  assert.deepEqual([...state.completed],[]);
  player.stop();
  player.setRange({start:2200,end:4500});
  player.start();
  assert.equal(state.index,1);
  advance(2300);
  assert.equal(state.index,1);
  assert.equal(state.phase,'processing');
  assert.equal(state.progress,1);
  player.setRange(null);
  player.toggle();
  assert.equal(state.index,2);
  assert.equal(advance(50).time,4550);
});

test('looping a range preserves overflow, resets completed messages and honors checkpoints',()=>{
  const items=flows.map((flow,i)=>({...flow,animationTiming:{travelMs:600,arrivalMs:0,processingMs:0,checkpoint:i===0}}));
  const {player,state,advance,pending}=live({loop:true},items);
  player.setRange({start:200,end:1100});
  player.start();
  advance(6000);
  assert.equal(state.phase,'checkpoint');
  assert.equal(state.time,600);
  assert.ok(!pending());
  player.toggle();
  advance(550);
  assert.equal(state.time,250);
  assert.equal(state.progress,250/600);
  assert.deepEqual([...state.completed],[]);
  advance(4000);
  assert.equal(state.phase,'checkpoint');
  player.scrub(800);
  player.toggle();
  advance(3200);
  assert.equal(state.phase,'checkpoint');
  player.setRange({start:700,end:1700});
  player.toggle();
  assert.equal(advance(8500).time,1200);
  assert.deepEqual([...state.completed],['three']);
  assert.equal(advance(501).time,701);
  assert.deepEqual([...state.completed],[]);
});

test('manual seek and range preserve one-message waits without running past the last frame',()=>{
  const {player,state,advance,pending}=live({loop:true,mode:'step'});
  player.setRange({start:500,end:2500});
  player.start();
  advance(5000);
  assert.ok(state.manualWaiting && !pending());
  assert.equal(state.time,2200);
  player.move(1);
  advance(1200);
  assert.equal(state.time,2500);
  assert.ok(state.atEnd && !pending());
  player.scrub(1000);
  player.toggle();
  assert.equal(advance(200).phase,'arrived');
  assert.ok(advance(1100).manualWaiting);
  player.stop();
  player.setRange(null);
  player.scrub(300);
  player.toggle();
  advance(5000);
  assert.ok(state.manualWaiting);
});

for(const processing of [true,false]){
  for(const speed of [1,37,50,100]){
    test(`live and exported timestamps match at speed ${speed}, processing ${processing}`,()=>{
      const options={processing,speed,hold:0};
      const {player,state,advance,pending}=live(options);
      player.start();
      const exported=media.build(flows,options);
      let previous=0;
      for(const phase of exported.phases){
        const start=Math.round(phase.start*1000),end=Math.round(phase.end*1000);
        const times=end===start?[start]:[start,start+1,Math.floor((start+end)/2),end-1];
        for(const ms of times){
          advance(ms-previous);
          previous=ms;
          const frame=media.at(exported,ms/1000);
          assert.equal(frame.phase,phase.phase);
          assert.equal(state.phase,frame.phase);
          assert.equal(state.index,frame.index);
          assert.equal(state.progress,frame.progress);
          assert.deepEqual([...state.completed],frame.completed);
          for(const reduced of [true,false]){
            assert.deepEqual(engine.visuals(state,reduced),engine.visuals(frame,reduced));
          }
        }
      }
      assert.equal(state.running,false);
      assert.equal(pending(),false);
    });
  }
}

test('older timing values snap before grouping and per-target progress without rewriting the source',()=>{
  const items=[
    {id:'a',targetComponentId:'A',animationTiming:{travelMs:251,processingMs:155,delayMs:5}},
    {id:'b',targetComponentId:'B',timing:'withPrevious',animationTiming:{processingMs:349,delayMs:0}}
  ];
  const defaults={arrivalMs:650};
  const original=structuredClone({items,defaults});
  const plan=engine.build(motion.groups(items),{defaults,processing:true});
  assert.deepEqual(plan.phases.map(p=>p.duration),[300,700,300,100,0]);
  assert.deepEqual(plan.entries[0].processing.durations,[200,300]);
  assert.equal(engine.processingProgress(engine.at(plan,1100),'A',false),.5);
  assert.deepEqual(engine.at(plan,1200).processingFlows.map(f=>f.id),['b']);
  assert.deepEqual({items,defaults},original);
});

test('group overrides keep travel synchronized, skip zero-length phases and finish processing independently',()=>{
  const items=[
    {id:'a',targetComponentId:'A',animationTiming:{travelMs:400,processingMs:800,delayMs:100}},
    {id:'b',targetComponentId:'B',timing:'withPrevious',animationTiming:{travelMs:600,processingMs:200,delayMs:400}},
    {id:'c',targetComponentId:'C',timing:'withPrevious',animationTiming:{processingMs:0}},
    {id:'d',animationTiming:{arrivalMs:50,processingMs:0}}
  ];
  const defaults={travelMs:900,arrivalMs:0,processingMs:100,delayMs:20};
  const plan=media.build(items,{processing:true,defaults,hold:0});
  assert.equal(plan.duration,2.9);
  assert.equal(media.at(plan,.59).phase,'transfer');
  const frame=media.at(plan,.7);
  assert.deepEqual(frame.processingFlows.map(f=>f.id),['a','b']);
  assert.equal(engine.processingProgress(frame,'B',false),.5);
  assert.equal(engine.processingProgress(frame,'A',false),.125);
  assert.deepEqual(media.at(plan,.8).processingFlows.map(f=>f.id),['a']);
  assert.equal(media.at(plan,1.4).phase,'delay');
  assert.equal(media.at(plan,1.8).phase,'transfer');
  assert.equal(media.at(plan,2.7).phase,'arrived');
  assert.equal(media.at(plan,2.8).phase,'delay');
  assert.equal(media.build(items,{processing:false,defaults,hold:0}).duration,2.1);
  const {player,state,advance,configure}=live({defaults},items);
  player.start();
  advance(700);
  assert.equal(state.processingFlows.length,2);
  configure({speed:1});
  assert.equal(advance(100).processingFlows.length,1);
  assert.equal(advance(600).phase,'delay');
  assert.equal(advance(400).index,1);
  assert.equal(advance(900).phase,'arrived');
});

test('late frames cannot cross a checkpoint, even on loop, restart or a changed preference',()=>{
  const items=flows.map(f=>({...f,animationTiming:{travelMs:100,arrivalMs:0,processingMs:0,checkpoint:true}}));
  const {player,state,advance,configure,pending}=live({loop:true},items);
  player.start(1);
  advance(50000);
  assert.equal(state.phase,'checkpoint');
  assert.equal(state.index,1);
  assert.ok(state.paused);
  assert.ok(!pending());
  configure({speed:50,processing:false});
  player.toggle();
  assert.equal(state.index,2);
  assert.equal(state.phase,'transfer');
  assert.equal(advance(100).phase,'checkpoint');
  player.move(1);
  assert.equal(state.phase,'completed');
  assert.equal(advance(8000).phase,'checkpoint');
  assert.equal(state.index,0);
  assert.deepEqual([...state.completed],[]);
  configure({mode:'step'});
  assert.equal(state.manualWaiting,true);
  player.move(1);
  assert.equal(state.index,1);
  assert.equal(advance(2000).manualWaiting,true);
  assert.ok(!pending());
  player.stop();
  configure({mode:'auto',loop:false});
  player.start(2);
  assert.equal(advance(200).phase,'checkpoint');
  player.toggle();
  assert.equal(state.phase,'completed');
  assert.ok(!pending());
  const exported=media.build(items,{hold:0,checkpointHold:1.5,start:1});
  assert.equal(exported.duration,3.2);
  assert.equal(media.at(exported,1.59).phase,'checkpoint');
  assert.equal(media.at(exported,1.6).phase,'transfer');
  assert.equal(media.build(items,{hold:0,checkpointHold:0}).duration,.3);
});

test('manual step honors explicit arrival and delay without a second checkpoint wait',()=>{
  const defaults={travelMs:300,arrivalMs:150,delayMs:250};
  const items=[{id:'one',animationTiming:{checkpoint:true}},{id:'two',animationTiming:{delayMs:0}}];
  const {player,state,advance,pending}=live({mode:'step',processing:false,defaults},items);
  player.move(1);
  assert.equal(advance(300).phase,'arrived');
  assert.equal(advance(200).phase,'delay');
  assert.ok(!state.manualWaiting);
  assert.equal(advance(300).manualWaiting,true);
  assert.ok(!pending());
  player.toggle();
  assert.equal(advance(300).phase,'arrived');
  assert.equal(advance(200).phase,'completed');
  assert.ok(!pending());
});

test('timeline uses the longest path and exact boundaries, even when scrubbed backwards',()=>{
  const plan=engine.build(motion.groups(flows),{speed:100,processing:true,hold:900});
  assert.deepEqual(plan.entries.map(e=>e.transfer.duration),[600,700,400]);
  assert.equal(engine.at(plan,plan.duration+1).progress,1);
  assert.deepEqual(engine.at(plan,2200).completed,['one','two']);
  assert.equal(engine.at(plan,1750).progress,.5);
  assert.equal(engine.at(plan,1300).phase,'processing');
  assert.equal(engine.at(plan,1030).pulse,1);
  assert.equal(engine.at(plan,815).pulse,.5);
  assert.equal(engine.at(plan,600).phase,'arrived');
  assert.equal(engine.at(plan,599.999).phase,'transfer');
  assert.equal(engine.at(plan,-1).progress,0);
  assert.equal(engine.at(engine.build([]),1).phase,'ready');
});

test('a late frame catches up across groups, including loop hold and restart after Play from here',()=>{
  const {player,state,advance}=live({loop:true});
  player.start(1);
  const plan=media.build(flows,{speed:100,processing:true,hold:.9});
  const duration=Math.round(plan.duration*1000);
  advance(duration-2200-900);
  assert.equal(state.phase,'completed');
  assert.deepEqual([...state.completed],['three','four']);
  advance(900+2*duration+300);
  assert.equal(state.phase,'transfer');
  assert.equal(state.index,0);
  assert.equal(state.progress,.5);
  assert.equal(state.completed.size,0);
  advance(2200+700+700+450-300);
  assert.equal(state.index,1);
  assert.equal(state.phase,'processing');
  assert.equal(state.progress,.5);
  assert.deepEqual([...state.completed],['one','two']);
});

test('changing rate mid-phase scales travel, arrival, parallel processing and delay without rebuilding',()=>{
  const items=flows.map((f,i)=>({...f,animationTiming:i===0?
    {travelMs:1200,arrivalMs:400,processingMs:300,delayMs:200,checkpoint:true}:undefined}));
  const {player,state,advance,configure,pending}=live({playbackRate:.5,defaults:{arrivalMs:100,processingMs:800}},items);
  player.start();
  const original=player.timeline;
  assert.equal(advance(600).progress,.25);
  configure({playbackRate:3});
  assert.equal(state.progress,.25);
  assert.equal(player.timeline,original);
  assert.equal(advance(100).progress,.5);
  assert.equal(advance(200).phase,'arrived');
  configure({playbackRate:2});
  assert.equal(advance(100).progress,.5);
  assert.equal(advance(100).phase,'processing');
  assert.equal(advance(149).processingFlows.length,2);
  assert.equal(advance(1).processingFlows.length,1);
  configure({playbackRate:.25});
  assert.equal(advance(2000).phase,'delay');
  configure({playbackRate:4});
  assert.equal(advance(25).progress,.5);
  assert.equal(advance(5000).phase,'checkpoint');
  configure({playbackRate:1.5});
  assert.ok(state.paused && !pending());
  assert.equal(advance(10000).time,2600);
  player.toggle();
  assert.equal(advance(100).time,2750);
  assert.equal(player.timeline,original);
});

test('a range loops in diagram time at the chosen rate and manual navigation still waits',()=>{
  const {player,state,advance,configure}=live({loop:true,playbackRate:2});
  player.setRange({start:200,end:700});
  player.start();
  assert.equal(advance(800).time,300);
  configure({playbackRate:.5});
  assert.equal(advance(800).time,200);
  assert.equal(advance(200).time,300);
  player.stop();
  player.setRange(null);
  configure({mode:'step',playbackRate:4});
  player.move(1);
  assert.equal(advance(150).phase,'arrived');
  advance(400);
  assert.ok(state.manualWaiting);
  configure({playbackRate:2});
  assert.equal(advance(12000).index,0);
  player.move(1);
  assert.equal(advance(100).time,2400);
});

test('clock banks the interval between a frame and a rate change exactly once',()=>{
  let time=0,frame;
  const clock=globalThis.MessageFlowPlayback.createClock({now:()=>time,request:fn=>{frame=fn;return 0;}});
  clock.seek(300);
  clock.next(ms=>assert.equal(ms,350));
  time=50;
  clock.setRate(2);
  frame(48);
  time+=50;
  assert.equal(clock.elapsed(),450);
  clock.setRate(.75);
  time+=200;
  assert.equal(clock.elapsed(),600);
});

test('pausing between frames keeps the displayed position when switching modes and Loop',()=>{
  let now=0,frame;
  const settings={mode:'auto',processing:true,speed:100,loop:true};
  const clock=globalThis.MessageFlowPlayback.createClock({
    now:()=>now,request:fn=>{frame=fn;return 0;},cancel:()=>{frame=null;}
  });
  const player=globalThis.MessageFlowPlayback.create({clock,groups:()=>motion.groups(flows),settings:()=>settings});
  player.start();
  now=300;
  frame(now);
  assert.equal(player.state.progress,.5);
  now=312;
  player.toggle();
  for(const mode of ['step','auto']){
    now+=2000;
    Object.assign(settings,{mode,loop:mode==='auto'});
    player.configure();
    assert.ok(player.state.paused);
    assert.equal(player.state.time,300);
    assert.equal(player.state.progress,.5);
    assert.equal(frame,null);
  }
  player.toggle();
  frame(now+300);
  assert.equal(player.state.phase,'arrived');
});

test('paused time is excluded and legacy baseline changes take effect on the next transfer',()=>{
  const {player,state,advance,configure,pending}=live();
  player.start();
  advance(300);
  player.toggle();
  advance(5000);
  configure({speed:1});
  assert.equal(state.progress,.5);
  assert.equal(pending(),false);
  player.toggle();
  assert.equal(advance(300).phase,'arrived');
  assert.equal(advance(700).phase,'processing');
  assert.equal(advance(900).index,1);
  assert.equal(advance(1700).progress,.5);
  player.stop();
  assert.equal(pending(),false);
  assert.equal(advance(8000).phase,'stopped');
  assert.equal(state.completed.size,0);
});

test('a delayed manual frame never overruns a group and navigation cancels pending feedback',()=>{
  const {player,state,advance,pending,configure}=live({mode:'step',processing:false});
  player.move(1);
  advance(600);
  assert.ok(state.manualWaiting);
  assert.ok(pending());
  configure({processing:true});
  player.move(1);
  assert.equal(state.index,1);
  assert.deepEqual([...state.completed],['one','two']);
  advance(60000);
  assert.equal(state.index,1);
  assert.equal(state.phase,'processing');
  assert.ok(state.manualWaiting);
  assert.equal(pending(),false);
  player.move(-1);
  assert.equal(state.phase,'ready');
  assert.equal(state.index,0);
  player.move(1);
  assert.equal(state.index,0);
  assert.equal(state.phase,'transfer');
  advance(60000);
  assert.ok(state.manualWaiting);
  assert.equal(state.phase,'processing');
  player.preview(2);
  assert.equal(pending(),false);
  player.move(1);
  assert.equal(advance(60000).phase,'completed');
  assert.deepEqual([...state.completed],['four']);
});

for(const processing of [true,false]){
  test('Manual timeline seeking stays paused through presentation changes with processing '+processing,()=>{
    const {player,state,advance,configure,pending}=live({mode:'step'});
    player.scrub(800);
    assert.equal(state.phase,'arrived');
    configure({processing});
    advance(9000);
    assert.ok(state.paused && !pending());
    assert.equal(state.time,800);
    player.move(1);
    assert.equal(state.index,0);
    player.toggle();
    if(processing){
      assert.equal(advance(500).phase,'processing');
      assert.equal(advance(450).progress,.5);
      advance(450);
    }
    assert.ok(state.manualWaiting);
    player.move(1);
    assert.equal(state.index,1);
    assert.equal(advance(100).phase,'transfer');
  });
}

test('switching to Auto after a long Manual wait continues without skipping a message',()=>{
  const {player,state,advance,configure}=live({mode:'step'});
  player.move(1);
  advance(2200);
  assert.ok(state.manualWaiting);
  advance(60000);
  configure({mode:'auto'});
  assert.equal(state.index,1);
  assert.equal(state.phase,'transfer');
  assert.equal(state.progress,0);
  assert.deepEqual([...state.completed],['one','two']);
  assert.equal(advance(900).index,1);
});

test('switching to Manual during the loop hold finishes once without replaying processing',()=>{
  const {player,state,advance,pending,configure}=live({loop:true},flows.slice(0,2));
  player.start();
  advance(2200);
  configure({mode:'step'});
  assert.equal(state.phase,'completed');
  assert.equal(state.running,false);
  assert.equal(pending(),false);
});

test('a preview resumes from the scrub time and cancellation survives an outstanding draw',async()=>{
  const {clock,advance,pending}=live();
  const times=[];
  let finishDraw;
  const cancel=globalThis.MessageFlowPlayback.playPreview({
    clock,start:800,duration:2000,done:()=>assert.fail('cancelled preview completed'),
    draw:ms=>{
      times.push(ms);
      return new Promise(resolve=>{finishDraw=resolve;});
    }
  });
  advance(120);
  advance(90);
  assert.deepEqual(times,[920]);
  finishDraw();
  await Promise.resolve();
  advance(10);
  assert.deepEqual(times,[920,1020]);
  cancel();
  finishDraw();
  await Promise.resolve();
  assert.equal(pending(),false);
});

test('a preview at the end restarts at zero and renders the final frame exactly once',async()=>{
  const {clock,advance,pending}=live();
  const times=[];
  globalThis.MessageFlowPlayback.playPreview({
    clock,start:1500,duration:1500,draw:ms=>times.push(ms),done:()=>times.push('done')
  });
  advance(16);
  await Promise.resolve();
  advance(1800);
  await Promise.resolve();
  assert.deepEqual(times,[16,1500,'done']);
  assert.equal(pending(),false);
});
