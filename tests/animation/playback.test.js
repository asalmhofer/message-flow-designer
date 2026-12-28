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

test('timeline uses the longest path and exact boundaries, even when scrubbed backwards',()=>{
  const plan=engine.build(motion.groups(flows),{speed:100,processing:true,hold:900});
  assert.deepEqual(plan.entries.map(e=>e.transfer.duration),[550,719,413]);
  assert.equal(engine.at(plan,plan.duration+1).progress,1);
  assert.deepEqual(engine.at(plan,2100).completed,['one','two']);
  assert.equal(engine.at(plan,1650).progress,.5);
  assert.equal(engine.at(plan,1200).phase,'processing');
  assert.equal(engine.at(plan,980).pulse,1);
  assert.equal(engine.at(plan,765).pulse,.5);
  assert.equal(engine.at(plan,550).phase,'arrived');
  assert.equal(engine.at(plan,549.999).phase,'transfer');
  assert.equal(engine.at(plan,-1).progress,0);
  assert.equal(engine.at(engine.build([]),1).phase,'ready');
});

test('a late frame catches up across groups, including loop hold and restart after Play from here',()=>{
  const {player,state,advance}=live({loop:true});
  player.start(1);
  const plan=media.build(flows,{speed:100,processing:true,hold:.9});
  const duration=Math.round(plan.duration*1000);
  advance(duration-2100-900);
  assert.equal(state.phase,'completed');
  assert.deepEqual([...state.completed],['three','four']);
  advance(900+2*duration+275);
  assert.equal(state.phase,'transfer');
  assert.equal(state.index,0);
  assert.equal(state.progress,.5);
  assert.equal(state.completed.size,0);
  advance(2100+719+650+450-275);
  assert.equal(state.index,1);
  assert.equal(state.phase,'processing');
  assert.equal(state.progress,.5);
  assert.deepEqual([...state.completed],['one','two']);
});

test('paused time is excluded and speed changes take effect on the next transfer',()=>{
  const {player,state,advance,configure,pending}=live();
  player.start();
  advance(275);
  player.toggle();
  advance(5000);
  configure({speed:1});
  assert.equal(state.progress,.5);
  assert.equal(pending(),false);
  player.toggle();
  assert.equal(advance(275).phase,'arrived');
  assert.equal(advance(650).phase,'processing');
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
  advance(550);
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
  player.inspect(1);
  advance(60000);
  assert.equal(state.phase,'arrived');
  player.inspect(1);
  advance(60000);
  assert.equal(state.phase,'processing');
  player.inspect(-1);
  assert.equal(state.phase,'arrived');
  player.preview(2);
  assert.equal(pending(),false);
  player.move(1);
  assert.equal(advance(60000).phase,'completed');
  assert.deepEqual([...state.completed],['four']);
});

test('switching to Auto after prolonged phase inspection resumes at that group',()=>{
  const {player,state,advance,configure}=live({mode:'step'});
  player.inspect(1);
  advance(60000);
  configure({mode:'auto'});
  assert.equal(state.index,0);
  assert.equal(state.phase,'arrived');
  assert.equal(advance(650).phase,'processing');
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
