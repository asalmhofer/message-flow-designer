/* Shared by the direct-open runtime and unit tests. Distances are diagram units. */
(function(root){
  'use strict';
  // Durations are milliseconds. Departure timings are fractions of a transfer.
  const timing=Object.freeze({
    fastest:550,slowest:2600,departure:.08,departurePulse:.16,
    step:100,arrived:700,arrivalPulse:430,processing:900,loopHold:900,exportHold:1000
  });
  // Snap phase lengths, never clock samples. Keep explicit zero off and
  // positive durations from older files active, even below half a step.
  function phaseDuration(ms){
    return ms===0 ? 0 : Math.max(1,Math.round(ms/timing.step))*timing.step;
  }
  function normalizeSpeed(value){
    if(typeof value==='string'){
      const preset={slow:25,normal:50,fast:82}[value.toLowerCase()];
      if(typeof preset==='number')return preset;
    }
    const speed=Number(value);
    return Number.isFinite(speed)?Math.max(1,Math.min(100,Math.round(speed))):50;
  }
  function durationForAnimationSpeed(value){
    const ratio=(normalizeSpeed(value)-1)/99;
    return Math.round(timing.slowest-ratio*(timing.slowest-timing.fastest));
  }
  function groups(flows){
    const result=[];
    for(const flow of flows){
      if(flow.timing==='withPrevious' && result.length) result.at(-1).push(flow);
      else result.push([flow]);
    }
    return result;
  }
  function summary(flows,componentName){
    const unique = values => [...new Set(values)].join(' | ');
    return {
      name:unique(flows.map(flow => flow.messageText || 'Message')),
      route:unique(flows.map(flow => componentName(flow.sourceComponentId) + ' → ' + componentName(flow.targetComponentId)))
    };
  }
  function transferDuration(baseDuration, lengths){
    const longest = Math.max(0,...lengths.filter(Number.isFinite));
    // Keep ordinary connections at the chosen speed, with bounded adjustments
    // for very short and long paths. A simultaneous group shares one duration.
    const shortFactor = Math.max(.75,Math.min(1,longest / 160));
    const longFactor = Math.max(1,Math.min(1.35,longest / 520));
    return phaseDuration(baseDuration * shortFactor * longFactor);
  }
  function travelProgress(progress){
    // Reserve the opening 8% for the departure cue, then ease into travel.
    const t = Math.max(0,Math.min(1,(progress-timing.departure)/(1-timing.departure)));
    return t < .5 ? 2*t*t : 1-Math.pow(-2*t+2,2)/2;
  }
  root.MessageFlowMotion = Object.freeze({timing,phaseDuration,normalizeSpeed,durationForAnimationSpeed,groups,summary,transferDuration,travelProgress});
})(globalThis);
