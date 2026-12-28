/* The media APIs use seconds. Keep the shared engine's integer millisecond
   boundaries intact, including when seeking to a phase's exact start. */
(function(root){
  'use strict';
  const {groups,timing}=root.MessageFlowMotion;
  const engine=root.MessageFlowTimeline;
  const seconds=item=>({...item,start:item.start/1000,end:item.end/1000,duration:item.duration/1000});
  function build(flows,{hold=timing.exportHold/1000,...options}={}){
    const timeline=engine.build(groups(flows),{...options,hold:Math.round(hold*1000)});
    const entries=timeline.entries.map(({index,flows,start,end})=>({index,flows,start:start/1000,end:end/1000}));
    return {timeline,entries,phases:timeline.phases.map(seconds),
      duration:timeline.duration/1000,first:timeline.first,last:timeline.last};
  }
  function at({timeline},time){
    const frame=engine.at(timeline,Math.round(time*1e6)/1000);
    return frame.phase==='ready'?frame:seconds(frame);
  }

  function frames(duration,fps){
    const count=Math.max(1,Math.ceil(duration*fps));
    return Array.from({length:count},(_,i)=>({time:i/fps,duration:Math.min(1/fps,Math.max(.001,duration-i/fps))}));
  }
  root.MessageFlowExportTimeline=Object.freeze({groups,build,at,frames});
})(globalThis);
