/* The media APIs use seconds. Keep the shared engine's integer millisecond
   boundaries intact, including when seeking to a phase's exact start. */
(function(root){
  'use strict';
  const {groups,timing}=root.MessageFlowMotion;
  const engine=root.MessageFlowTimeline;
  function seconds(item,scale){
    return {...item,start:item.start/scale,end:item.end/scale,duration:item.duration/scale};
  }
  function build(flows,{hold=timing.exportHold/1000,checkpointHold=2,playbackRate=1,...options}={}){
    // Diagram milliseconds per output second. Export-only holds are chosen
    // in output seconds, so they remain exact at every playback rate.
    const scale=1000*playbackRate;
    const timeline=engine.build(groups(flows),{...options,hold:Math.round(hold*scale),
      checkpointHold:Math.round(checkpointHold*scale)});
    const entries=timeline.entries.map(({index,flows,start,end})=>({index,flows,start:start/scale,end:end/scale}));
    return {timeline,scale,entries,phases:timeline.phases.map(item=>seconds(item,scale)),
      duration:timeline.duration/scale,first:timeline.first,last:timeline.last};
  }
  function at({timeline,scale},time){
    const frame=engine.at(timeline,Math.round(time*scale*1000)/1000);
    return frame.phase==='ready'?frame:seconds(frame,scale);
  }

  function frames(duration,fps){
    const count=Math.max(1,Math.ceil(duration*fps));
    return Array.from({length:count},(_,i)=>({time:i/fps,duration:Math.min(1/fps,Math.max(.001,duration-i/fps))}));
  }
  root.MessageFlowExportTimeline=Object.freeze({groups,build,at,frames});
})(globalThis);
