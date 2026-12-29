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
    let frameId=null,origin=0,offset=0,rate=1;
    const sample=timestamp=>offset+Math.max(0,timestamp-origin)*rate;
    function stop(){
      if(frameId!==null)cancel(frameId);
      frameId=null;
    }
    function seek(time){
      stop();
      origin=now();
      offset=time;
    }
    // Bank elapsed diagram time at the old rate without cancelling the pending
    // frame. Its timestamp can precede this event within the same render cycle.
    function setRate(value=1){
      if(value===rate || !Number.isFinite(value) || value<=0)return;
      const timestamp=now();
      offset=sample(timestamp);
      origin=timestamp;
      rate=value;
    }
    function next(callback){
      frameId=request(timestamp=>{
        frameId=null;
        callback(sample(timestamp));
      });
    }
    return {stop,seek,next,setRate,elapsed:()=>sample(now()),shift:duration=>{offset-=duration;}};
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
    let plan,options,phase,pausedAt,first,completedUntil,checkpoint,range=null;

    function reset(index=-1){
      clock.stop();
      plan=phase=checkpoint=null;
      Object.assign(state,{index,phase:index<0?'stopped':'ready',running:false,paused:false,time:0,atEnd:false,
        manualWaiting:false,completed:new Set(),progress:0,pulse:1,
        processingFlows:null,targets:null,elapsedMs:0});
    }
    reset();

    function build(from=0,activeTransfer){
      options={...settings()};
      clock.setRate(options.playbackRate);
      plan=timeline.build(groups(),{speed:options.speed,processing:options.processing,
        defaults:options.defaults,hold:options.loop?timing.loopHold:0,lengthOf,activeTransfer});
      if(range && range.end>duration())range=null;
      checkpoint=plan.checkpoints.find(item=>item.index>=from);
    }

    // Ranges use absolute diagram time. The loop hold and presenter pauses
    // have no extent on the seek bar. A range ends just before its out point.
    function duration(){return plan.entries.at(-1)?.end || 0;}
    function bounds(source=plan){
      if(!range || !source.entries.length)return {first:0,last:source.last};
      return {first:timeline.phaseAt(source,range.start).index,
        last:timeline.phaseAt(source,range.end-1).index};
    }

    function setRange(value){
      range=value && Number.isInteger(value.start) && Number.isInteger(value.end) &&
        value.start>=0 && value.end>value.start && (!state.running || value.end<=duration()) ? {...value} : null;
      if(!state.running)return;
      if(range && (state.time<range.start || state.time>=range.end))position(range.start);
      else if(state.atEnd && state.time<duration()){
        state.atEnd=false;
        onChange('change');
      }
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
      const changed=force || phase!==target || state.manualWaiting!==waiting || state.running!==running ||
        (state.pulse===1 && sample.pulse<1) ||
        sample.processingFlows?.length!==state.processingFlows?.length;
      phase=target;
      markCompleted(target.index+Number(wait || name==='completed'));
      Object.assign(state,{index:target.index,phase:name,progress:sample.progress,pulse:sample.pulse,
        time:wait?target.end:Math.min(target.end,time,duration()),
        processingFlows:sample.processingFlows,targets:sample.targets,elapsedMs:sample.elapsedMs,
        manualWaiting:waiting,running});
      if(changed)onChange(running?'change':'completed');
      else onFrame();

      // Manual playback can be ready for Next while the arrival pulse fades.
      const needsFrame=wait ? target.phase==='arrived' && sample.pulse<1 : running;
      if(!state.paused && needsFrame)clock.next(tick);
    }

    function waitForPresenter(){
      const marker=checkpoint;
      checkpoint=plan.checkpoints.find(item=>item.index>marker.index);
      pausedAt=marker.start;
      state.paused=true;
      display(marker,pausedAt,false,true);
    }

    function advance(time,force=false){
      // Check the boundary before sampling, including when a late frame would
      // otherwise skip an entire step or even a complete loop.
      if(options.mode==='auto' && checkpoint && (!range || checkpoint.start<range.end) &&
        time>=checkpoint.start)return waitForPresenter();
      if(range && time>=range.end && (options.mode==='auto' || range.end<=manualLimit().end)){
        if(options.mode!=='auto' || !options.loop)return position(range.end,true);
        const span=range.end-range.start;
        const next=range.start+(time-range.start)%span;
        clock.shift(time-next);
        first=completedUntil=bounds().first;
        state.completed.clear();
        checkpoint=plan.checkpoints.find(item=>item.start>range.start);
        // Even a delayed frame may not cross a checkpoint in the next pass.
        if(checkpoint && checkpoint.start<range.end && time-range.end>=checkpoint.start-range.start){
          return waitForPresenter();
        }
        time=next;
        force=true;
      }
      if(options.mode==='step' && phase.phase!=='completed'){
        const entry=plan.entries[state.index];
        const limit=manualLimit();
        if(time>=limit.start){
          // With processing hidden, Manual Next is ready on arrival, even
          // while the pulse is fading.
          const immediate=limit===entry.arrived && !entry.explicitArrival && (!range || range.end>entry.end);
          return display(limit,time,immediate || time>=limit.end,force);
        }
      }else if(options.mode==='auto' && options.loop && time>=plan.duration){
        // A loop after Play from here restarts at the beginning of the diagram.
        clock.shift(plan.duration);
        time-=plan.duration;
        build();
        first=completedUntil=0;
        state.completed.clear();
        if(checkpoint && time>=checkpoint.start)return waitForPresenter();
        clock.shift(Math.floor(time/plan.duration)*plan.duration);
        time%=plan.duration;
        force=true;
      }
      display(timeline.phaseAt(plan,time),time,false,force);
    }

    function tick(time){
      advance(Math.max(phase.start,time));
    }

    function position(time,end=false,refresh=false){
      const target=timeline.phaseAt(plan,end?time-1:time);
      const changed=refresh || !state.paused || state.atEnd!==end || state.manualWaiting;
      clock.stop();
      state.atEnd=end;
      state.paused=true;
      pausedAt=time;
      checkpoint=plan.checkpoints.find(item=>item.start>time);
      if(target.index<first){
        first=completedUntil=0;
        state.completed.clear();
      }
      display(target,time,false,changed);
    }

    function scrub(ms){
      if(!Number.isFinite(ms))return;
      if(!state.running){
        if(!prepare())return;
        build();
        if(!plan.entries.length)return stop();
        phase=null;
      }
      const time=Math.max(0,Math.min(duration(),ms));
      const refresh=first!==0 || !phase;
      if(refresh){
        state.completed.clear();
        first=completedUntil=0;
      }
      position(time,time===duration(),refresh);
    }

    function start(index){
      const fromRange=range && index===undefined && state.phase!=='ready';
      index??=state.phase==='completed' || state.atEnd?0:currentIndex();
      // The editor clears its selection while preparing the canvas.
      if(!prepare())return;
      build(index);
      if(!plan.entries.length)return stop();
      const limits=bounds();
      index=fromRange?limits.first:Math.max(limits.first,Math.min(limits.last,index));
      checkpoint=plan.checkpoints.find(item=>item.index>=index);
      if(!state.manualWaiting || index!==state.index+1){
        first=completedUntil=index;
        state.completed.clear();
      }
      state.paused=false;
      state.atEnd=false;
      if(range && index===limits.first){
        clock.seek(range.start);
        return display(timeline.phaseAt(plan,range.start),range.start,false,true);
      }
      const transfer=plan.entries[index].transfer;
      clock.seek(transfer.start);
      display(transfer,transfer.start,false,true);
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
      return settings().mode==='step' && state.running && !state.manualWaiting;
    }

    function move(direction){
      if(direction>0 && state.phase==='checkpoint')return toggle();
      const index=currentIndex();
      if(range){
        if(!plan)build();
        const limits=bounds();
        if(direction<0 && index<=limits.first || direction>0 && index>=limits.last && state.running)return;
        if(settings().mode==='auto'){
          const target=Math.max(limits.first,Math.min(limits.last,index+direction));
          if(state.running && !state.paused)return start(target);
          if(range && plan.entries[target])return scrub(Math.max(range.start,plan.entries[target].start));
          return;
        }
      }
      if(settings().mode==='auto')return jump(index<0?0:index+direction);
      if(direction<0)return preview(index-1);
      if(busy())return;
      const next=['ready','stopped'].includes(state.phase)?Math.max(0,index):index+1;
      if(groups()[next])start(next);
    }

    function manualLimit(){
      const entry=plan.entries[state.index];
      return entry.delay || entry.processing || entry.arrived;
    }

    function toggle(){
      if(state.atEnd || (range && state.paused && (state.time<range.start || state.time>=range.end)))return start();
      if(state.manualWaiting)return move(1);
      if(!state.running)return start();
      if(!state.paused){
        clock.stop();
        // Keep the frame on screen when modes change between animation ticks.
        // The loop hold alone runs past the visible end of the timeline.
        pausedAt=phase.phase==='completed'?Math.max(phase.start,clock.elapsed()):state.time;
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
      clock.setRate(next.playbackRate);
      if(previous.mode===next.mode && previous.processing===next.processing &&
        previous.loop===next.loop && previous.speed===next.speed)return;
      // Changing a preference cannot replay a message that already settled.
      if(state.manualWaiting && next.mode==='step' && previous.processing===next.processing && previous.speed===next.speed)return;
      const elapsed=(state.paused?pausedAt:clock.elapsed())-phase.start;
      const settled=state.manualWaiting || ['checkpoint','completed'].includes(phase.phase);
      const oldDuration=duration();
      build(state.index+Number(settled),phase.phase==='transfer'?phase:undefined);
      if(oldDuration!==duration())range=null;
      const entry=plan.entries[state.index];
      if(state.atEnd)return position(range?.end??duration(),true);
      // A Manual wait has already completed every phase of this group.
      if(state.manualWaiting && options.mode==='auto'){
        clock.seek(entry.end);
        return advance(entry.end,true);
      }
      if(state.manualWaiting || (phase.phase==='checkpoint' && options.mode==='step')){
        state.paused=false;
        const last=entry.delay || entry.processing || entry.arrived;
        return display(last,last.end,true,true);
      }
      const removed=phase.phase==='processing' && !entry.processing;
      phase=phase.phase==='completed'?plan.phases.at(-1):entry[phase.phase] || entry.arrived;
      const time=removed ? phase.end : phase.start+Math.max(0,elapsed);
      clock.seek(time);
      if(state.paused){
        pausedAt=time;
        display(phase,time,false,true);
      }else advance(time,true);
    }

    return {state,start,stop,preview,jump,busy,move,toggle,configure,scrub,setRange,bounds,
      get range(){return range;},get timeline(){return state.running?plan:null;}};
  }

  root.MessageFlowPlayback=Object.freeze({create,createClock,playPreview});
})(globalThis);
