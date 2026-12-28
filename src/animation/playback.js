/* Live controls over the same timeline sampled by media export. The clock
   and UI are injected so playback can run without a document or real timers. */
(function(root){
  'use strict';
  const timeline=root.MessageFlowTimeline;
  const {timing}=root.MessageFlowMotion;

  // Every player owns a separate origin. Frames are sampled from elapsed time,
  // including when a slow SVG rasterization delays the next preview frame.
  function createClock({now=()=>performance.now(),request=callback=>requestAnimationFrame(callback),
    cancel=id=>cancelAnimationFrame(id)}={}){
    let frameId=null,origin=0;
    function stop(){
      if(frameId!==null)cancel(frameId);
      frameId=null;
    }
    function seek(time){
      stop();
      origin=now()-time;
    }
    function next(callback){
      frameId=request(timestamp=>{
        frameId=null;
        callback(timestamp-origin);
      });
    }
    return {stop,seek,next,elapsed:()=>now()-origin,shift:duration=>{origin+=duration;}};
  }

  function playPreview({start,duration,draw,done,clock=createClock()}){
    let stopped=false;
    clock.seek(start>=duration?0:start);
    async function tick(time){
      await draw(Math.max(0,Math.min(time,duration)));
      if(stopped)return;
      if(time>=duration)done();
      else clock.next(tick);
    }
    clock.next(tick);
    return ()=>{stopped=true;clock.stop();};
  }

  function create({groups,lengthOf,settings,selection,prepare=()=>true,
    onChange=()=>{},onFrame=()=>{},clock=createClock()}){
    const state={};
    const currentIndex=selection || (()=>state.index);
    let plan,options,phase,pausedAt,first,completedUntil;

    function reset(index=-1){
      clock.stop();
      plan=phase=null;
      Object.assign(state,{index,phase:index<0?'stopped':'ready',running:false,paused:false,
        phaseInspection:false,manualWaiting:false,completed:new Set(),progress:0,pulse:1});
    }
    reset();

    function build(activeTransfer){
      options={...settings()};
      plan=timeline.build(groups(),{speed:options.speed,processing:options.processing,
        hold:options.loop?timing.loopHold:0,lengthOf,activeTransfer});
    }

    function markCompleted(until){
      // A regular tick never scans the diagram. Only transitions change the set.
      if(until<completedUntil){
        state.completed.clear();
        completedUntil=first;
      }
      while(completedUntil<until){
        for(const flow of plan.entries[completedUntil++].flows)state.completed.add(flow.id);
      }
    }

    function display(target,time,wait=false,force=false){
      const sample=timeline.sample(target,time);
      const finished=wait && target.index===plan.last;
      const name=finished?'completed':target.phase;
      const running=name!=='completed' || (options.loop && options.mode==='auto');
      if(!running)state.paused=false;
      const waiting=wait && !finished;
      const changed=force || phase!==target || state.manualWaiting!==waiting || state.running!==running;
      phase=target;
      markCompleted(target.index+Number(wait || name==='completed'));
      Object.assign(state,{index:target.index,phase:name,progress:sample.progress,pulse:sample.pulse,
        manualWaiting:waiting,running});
      if(changed)onChange(running?'change':'completed');
      else onFrame();

      // A held phase may finish its feedback without advancing the message.
      const held=wait || (state.phaseInspection && (name==='arrived' || name==='processing'));
      const needsFrame=held ? (target.phase==='arrived'?sample.pulse:sample.progress)<1 : running;
      if(!state.paused && needsFrame)clock.next(tick);
    }

    function advance(time,force=false){
      if(options.mode==='step' && phase.phase!=='completed'){
        const entry=plan.entries[state.index];
        const limit=state.phaseInspection ?
          (phase===entry.transfer?entry.arrived:phase) : entry.processing || entry.arrived;
        if(time>=limit.start){
          // With processing hidden, Manual Next is ready on arrival, even
          // while the pulse is fading. Inspection holds each phase separately.
          const wait=!state.phaseInspection && (!entry.processing || time>=limit.end);
          return display(limit,time,wait,force);
        }
      }else if(options.mode==='auto' && options.loop && time>=plan.duration){
        // A loop after Play from here restarts at the beginning of the diagram.
        clock.shift(plan.duration);
        time-=plan.duration;
        build();
        clock.shift(Math.floor(time/plan.duration)*plan.duration);
        time%=plan.duration;
        first=completedUntil=0;
        state.completed.clear();
        force=true;
      }
      display(timeline.phaseAt(plan,time),time,false,force);
    }

    function tick(time){
      advance(Math.max(phase.start,time));
    }

    function seek(target){
      clock.seek(target.start);
      display(target,target.start,false,true);
    }

    function start(index=state.phase==='completed'?0:currentIndex(),inspect=false){
      if(!prepare())return;
      const continuing=state.manualWaiting && index===state.index+1;
      build();
      if(!plan.entries.length)return stop();
      index=Math.max(0,Math.min(plan.last,index));
      if(!continuing){
        first=completedUntil=index;
        state.completed.clear();
      }
      state.paused=false;
      state.phaseInspection=inspect;
      seek(plan.entries[index].transfer);
    }

    function stop(){
      reset();
      onChange('stopped');
    }

    function preview(index){
      if(!groups()[index])return;
      reset(index);
      onChange('preview');
    }

    function jump(index){
      if(!groups()[index])return;
      if(state.running && !state.paused)start(index);
      else preview(index);
    }

    function busy(){
      return settings().mode==='step' && state.running && !state.manualWaiting &&
        (state.paused || state.phase==='transfer' || !state.phaseInspection);
    }

    function move(direction){
      const index=currentIndex();
      if(settings().mode==='auto')return jump(index<0?0:index+direction);
      if(direction<0)return preview(index-1);
      if(busy())return;
      const next=['ready','stopped'].includes(state.phase)?Math.max(0,index):index+1;
      if(groups()[next])start(next);
    }

    function inspect(direction){
      if(settings().mode==='auto' || state.paused)return;
      if(!state.running){
        if(direction>0)start(undefined,true);
        return;
      }
      if(direction>0 && phase.phase==='transfer')return;
      // Preferences changed while waiting apply to subsequent navigation.
      if(state.manualWaiting){
        build();
        const entry=plan.entries[state.index];
        phase=entry.processing || entry.arrived;
      }
      const target=plan.phases[phase.position+direction];
      if(!target)return;
      first=Math.min(first,target.index);
      state.phaseInspection=true;
      seek(target);
    }

    function toggle(){
      if(state.manualWaiting)return move(1);
      if(!state.running)return start();
      if(!state.paused){
        clock.stop();
        pausedAt=Math.max(phase.start,clock.elapsed());
        state.paused=true;
        onChange('paused');
      }else{
        state.paused=false;
        clock.seek(pausedAt);
        advance(pausedAt,true);
      }
    }

    function configure(){
      if(!state.running)return;
      const previous=options,next=settings();
      if(previous.mode===next.mode && previous.processing===next.processing &&
        previous.loop===next.loop && previous.speed===next.speed)return;
      // Changing a preference cannot replay a message that already settled.
      if(state.manualWaiting && next.mode==='step')return;
      const held=state.manualWaiting || (state.phaseInspection && phase.phase!=='transfer');
      const elapsed=held && previous.mode!==next.mode?0:(state.paused?pausedAt:clock.elapsed())-phase.start;
      build(phase.phase==='transfer'?phase:undefined);
      if(previous.mode!==options.mode)state.phaseInspection=false;
      const entry=plan.entries[state.index];
      const removed=phase.phase==='processing' && !entry.processing;
      phase=phase.phase==='completed'?plan.phases.at(-1):entry[phase.phase] || entry.arrived;
      const time=removed ? phase.end : phase.start+Math.max(0,elapsed);
      clock.seek(time);
      if(state.paused){
        pausedAt=time;
        display(phase,time,false,true);
      }else advance(time,true);
    }

    return {state,start,stop,preview,jump,busy,move,inspect,toggle,configure};
  }

  root.MessageFlowPlayback=Object.freeze({create,createClock,playPreview});
})(globalThis);
