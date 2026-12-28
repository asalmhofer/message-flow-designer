/* Pure diagram time, in milliseconds. Phase intervals are [start, end).
   A simultaneous group has one clock, even when its paths differ in length. */
(function(root){
  'use strict';
  const motion=root.MessageFlowMotion;
  const {timing}=motion;

  function build(groups,{start=0,end=Infinity,speed=50,processing=false,hold=0,
    lengthOf=flow=>flow.length,activeTransfer}={}){
    const first=Math.max(0,Math.min(groups.length-1,Math.trunc(start)||0));
    const last=Math.max(first,Math.min(groups.length-1,Math.trunc(end)||0));
    const base=motion.durationForAnimationSpeed(speed);
    const phases=[],entries=[];
    let time=0;
    function add(phase,duration,index,flows){
      const item={phase,index,flows,start:time,duration,end:time+duration,position:phases.length};
      phases.push(item);
      time=item.end;
      return item;
    }
    for(let index=first;index<=last && groups[index];index++){
      const flows=groups[index];
      // A speed change takes effect on the next transfer.
      const duration=activeTransfer?.index===index ? activeTransfer.duration :
        motion.transferDuration(base,flows.map(lengthOf));
      const transfer=add('transfer',duration,index,flows);
      const arrived=add('arrived',timing.arrived,index,flows);
      const action=processing ? add('processing',timing.processing,index,flows) : null;
      entries.push({index,flows,start:transfer.start,end:time,transfer,arrived,processing:action});
    }
    if(entries.length)add('completed',Math.max(0,Number(hold)||0),last,entries.at(-1).flows);
    return {phases,entries,duration:time,first,last};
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
    const pulse=phase.phase==='arrived' ? progress*phase.duration/timing.arrivalPulse :
      phase.phase==='transfer' ? progress/timing.departurePulse : 1;
    return {...phase,progress,pulse:Math.min(1,pulse)};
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

  root.MessageFlowTimeline=Object.freeze({build,phaseAt,sample,at,visuals});
})(globalThis);
