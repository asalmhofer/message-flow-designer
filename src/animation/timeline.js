/* Pure diagram time, in milliseconds. Phase intervals are [start, end).
   A simultaneous group has one clock, even when its paths differ in length. */
(function(root){
  'use strict';
  const motion=root.MessageFlowMotion;
  const {timing,phaseDuration}=motion;

  function build(groups,{start=0,end=Infinity,speed=50,processing=false,hold=0,
    lengthOf=flow=>flow.length,activeTransfer,defaults={},checkpointHold=0}={}){
    const first=Math.max(0,Math.min(groups.length-1,Math.trunc(start)||0));
    const last=Math.max(first,Math.min(groups.length-1,Math.trunc(end)||0));
    const base=motion.durationForAnimationSpeed(speed);
    const phases=[],entries=[],checkpoints=[];
    let time=0;
    function add(phase,duration,index,flows){
      const item={phase,index,flows,start:time,duration,end:time+duration};
      phases.push(item);
      time=item.end;
      return item;
    }
    for(let index=first;index<=last && groups[index];index++){
      const flows=groups[index];
      const overrides=flows.map(flow=>flow.animationTiming || {});
      // One explicit travel time sets the pace of the entire group. Use the
      // longest when several are specified. The legacy speed is only a travel
      // baseline. Playback multipliers are applied outside this diagram timeline.
      const fixed=Math.max(...overrides.map(t=>t.travelMs || 0)) || defaults.travelMs || 0;
      const duration=activeTransfer?.index===index ? activeTransfer.duration :
        phaseDuration(fixed) || motion.transferDuration(base,flows.map(lengthOf));
      const transfer=add('transfer',duration,index,flows);
      const lengths=(key,fallback)=>overrides.map(t=>phaseDuration(t[key] ?? defaults[key] ?? fallback));
      const arrived=add('arrived',Math.max(...lengths('arrivalMs',timing.arrived)),index,flows);
      const explicitArrival=defaults.arrivalMs!==undefined || overrides.some(t=>t.arrivalMs!==undefined);
      const durations=processing ? lengths('processingMs',timing.processing) : [];
      const processTime=processing ? Math.max(...durations) : 0;
      const action=processTime ? add('processing',processTime,index,flows) : null;
      if(action){
        if(durations.some(ms=>ms!==processTime)){
          action.durations=durations;
          action.targets=new Map();
          flows.forEach(({targetComponentId:id},i)=>{
            action.targets.set(id,Math.max(action.targets.get(id)||0,durations[i]));
          });
        }
      }
      const delayTime=Math.max(...lengths('delayMs',0));
      const delay=delayTime ? add('delay',delayTime,index,flows) : null;
      const checkpoint=overrides.some(t=>t.checkpoint) ? add('checkpoint',checkpointHold,index,flows) : null;
      if(checkpoint)checkpoints.push(checkpoint);
      entries.push({index,flows,start:transfer.start,end:time,transfer,arrived,explicitArrival,processing:action,delay,checkpoint});
    }
    if(entries.length)add('completed',Math.max(0,Number(hold)||0),last,entries.at(-1).flows);
    return {phases,entries,checkpoints,duration:time,first,last};
  }

  function phaseAt(timeline,time){
    const {phases}=timeline;
    let low=0,high=phases.length-1;
    while(low<high){
      const middle=(low+high)>>>1;
      if(time<phases[middle].end)high=middle;
      else low=middle+1;
    }
    return phases[low];
  }

  // Sampling a specific phase also supports a manual hold on its last frame.
  function sample(phase,time){
    const progress=phase.duration ? Math.max(0,Math.min(1,(time-phase.start)/phase.duration)) : 1;
    const pulse=phase.phase==='arrived' ? progress*Math.max(1,phase.duration/timing.arrivalPulse) :
      phase.phase==='transfer' ? progress/timing.departurePulse : 1;
    const frame={...phase,progress,pulse:Math.min(1,pulse)};
    if(phase.durations){
      // Keep the last visible frame while Manual playback waits for Next.
      frame.elapsedMs=Math.min(phase.duration,time-phase.start);
      frame.processingFlows=phase.flows.filter((_,i)=>phase.durations[i]===phase.duration || phase.durations[i]>frame.elapsedMs);
    }
    return frame;
  }

  function completedIds(timeline,before){
    const ids=[];
    for(let i=timeline.first;i<before;i++){
      for(const flow of timeline.entries[i-timeline.first].flows)ids.push(flow.id);
    }
    return ids;
  }

  function at(timeline,time){
    const phase=phaseAt(timeline,time);
    if(!phase)return {phase:'ready',index:-1,progress:0,pulse:1,flows:[],completed:[]};
    const before=phase.phase==='completed'?phase.index+1:phase.index;
    return {...sample(phase,time),completed:completedIds(timeline,before)};
  }

  // Keep the timing of the rendered cues independent of viewport and output size.
  function visuals(frame,reduced){
    const traveling=frame.phase==='transfer';
    const travel=traveling ? (reduced?0:motion.travelProgress(frame.progress)) : 1;
    return {travel,tail:reduced?0:Math.min(.22,travel),pulse:reduced?1:frame.pulse,
      processing:reduced ? .5 : Math.max(.06,frame.progress)};
  }

  function processingProgress(frame,id,reduced){
    const duration=frame.targets?.get(id);
    return reduced ? .5 : Math.max(.06,duration ? Math.min(1,frame.elapsedMs/duration) : frame.progress);
  }

  root.MessageFlowTimeline=Object.freeze({build,phaseAt,sample,at,visuals,processingProgress});
})(globalThis);
