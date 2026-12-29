/* Presentation and detached media sample the same diagram state. No DOM or timers. */
(function(root){
  'use strict';
  const defaults=Object.freeze({highlight:false,background:100,trace:false,reveal:false,follow:false,
    inactive:true,maxZoom:1.5,movement:'smooth',framing:'balanced'});
  const modes={
    overview:{label:'Overview',options:{inactive:true}},
    spotlight:{label:'Spotlight',options:{background:25,inactive:true}},
    follow:{label:'Follow message',options:{maxZoom:1.5,framing:'balanced',movement:'smooth',background:25}},
    reveal:{label:'Progressive reveal',options:{inactive:true}},
    trace:{label:'Trace',options:{inactive:true}}
  };

  // Earlier files saved independent switches. Keep combinations that cannot
  // be expressed by one mode intact until the presenter chooses a mode.
  function legacyMode(s){
    if(s.follow)return !s.trace && !s.reveal && s.inactive?'follow':null;
    if(s.trace || s.reveal){
      if(s.background!==100 || (s.trace && s.reveal))return null;
      return s.trace?'trace':'reveal';
    }
    return s.highlight || s.background!==100?'spotlight':'overview';
  }
  function optionsFor(name,values){
    const options={...modes[name].options};
    for(const key of Object.keys(options))options[key]=values?.[key]??options[key];
    return options;
  }
  function resolve(settings={}){
    const value=settings.presentationFocus;
    const old=value?.mode?null:{...defaults,...value,inactive:settings.showInactiveConnectionsInPresentation!==false};
    const mode=old?legacyMode(old):value.mode;
    if(!mode)return {...old,mode:null};
    // Both renderers use the mode's outline rule, including for files with
    // a saved highlight switch. Only unmatched legacy combinations keep it.
    const options=old || optionsFor(mode,value.byMode?.[mode]);
    return {...defaults,...options,mode,highlight:mode==='spotlight' || mode==='follow',
      follow:mode==='follow',reveal:mode==='reveal',trace:mode==='trace'};
  }
  function update(settings,mode,changes={}){
    const value=settings.presentationFocus;
    const byMode={};
    for(const [name,options] of Object.entries(value?.byMode || {})){
      byMode[name]=optionsFor(name,options);
    }
    if(!value?.mode){
      const old=resolve(settings);
      byMode.overview={inactive:old.inactive};
      // Camera preferences used to be shared even when follow was off.
      const {maxZoom,framing,movement}=old;
      byMode.follow=optionsFor('follow',{maxZoom,framing,movement});
      if(old.mode)byMode[old.mode]=optionsFor(old.mode,old);
    }
    byMode[mode]=optionsFor(mode,{...byMode[mode],...changes});
    return {mode,byMode};
  }
  function connectionLabel(mode){
    if(mode==='reveal')return 'Show previously revealed connections';
    if(mode==='trace')return 'Show future connections';
    return 'Show inactive connections';
  }

  function participants(flows,lookup){
    const ids=new Set();
    function include(id){
      while(id && !ids.has(id)){
        ids.add(id);
        id=lookup.get(id)?.ownerId;
      }
    }
    for(const f of flows){
      include(f.sourceComponentId);
      include(f.targetComponentId);
    }
    return ids;
  }

  const traceColor='#138279';
  function outline(c){
    return {x:c.x-5,y:c.y-5,width:c.width+10,height:c.height+10,rx:9,
      fill:'none',stroke:'#d5901d','stroke-width':2,'vector-effect':'non-scaling-stroke'};
  }

  function scene(settings,lookup,flows,current,completed,finished){
    if(!current.length || !settings || settings.mode==='overview')return null;
    const done=completed instanceof Set?completed:new Set(completed);
    const visible=new Set(current.map(f=>f.id));
    const active=participants(current,lookup);
    const seen=settings.reveal?participants(flows.filter(f=>done.has(f.id)),lookup):null;
    const opacity=settings.background/100;
    function component(c){
      if(active.has(c.id))return {highlight:settings.highlight,opacity:1};
      const anchor=c.annotatedElementId;
      const hidden=seen && !seen.has(c.id) && c.shape!=='package' &&
        !(anchor && (active.has(anchor) || seen.has(anchor)));
      return {opacity:hidden?0:opacity,highlight:false};
    }
    function connection(id){
      if(visible.has(id) && !(finished && settings.trace))return 'active';
      if(done.has(id) && settings.trace)return 'trace';
      return !opacity || (seen && !done.has(id) && !visible.has(id))?'hidden':'inactive';
    }
    return {component,connection,opacity};
  }

  function bounds(boxes){
    if(!boxes.length)return {x:0,y:0,width:640,height:360};
    const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));
    return {x,y,width:Math.max(1,Math.max(...boxes.map(b=>b.x+b.width))-x),
      height:Math.max(1,Math.max(...boxes.map(b=>b.y+b.height))-y)};
  }
  function center(box,area,zoom){
    return {zoom,panX:area.x+area.width/2-(box.x+box.width/2)*zoom,
      panY:area.y+area.height/2-(box.y+box.height/2)*zoom};
  }
  function contains(view,box,area,pad){
    const x=box.x*view.zoom+view.panX-area.x,y=box.y*view.zoom+view.panY-area.y;
    return x>=pad && y>=pad && x+box.width*view.zoom<=area.width-pad && y+box.height*view.zoom<=area.height-pad;
  }
  // Compute shots on layout changes only. Nearby interactions can reuse a
  // shot. Each transition is a function of diagram time, including on rewind.
  function camera(settings,entries,area,lookup,componentBox,pathBox,extras){
    const fill={tight:.91,balanced:.78,wide:.62}[settings.framing];
    const fit=box=>Math.max(.01,Math.min(settings.maxZoom,area.width*fill/box.width,area.height*fill/box.height));
    const shots=new Map();
    let previous,prior;
    for(const {index,flows} of entries){
      const ids=participants(flows,lookup);
      const boxes=[...Array.from(ids,componentBox),...flows.map(pathBox)].filter(Boolean);
      let box=bounds(boxes);
      if(extras)box=bounds([box,...extras(flows,fit(box))]);
      const zoom=fit(box),initial=center(box,area,zoom);
      const target=previous && previous.zoom>=zoom*.88 && previous.zoom<=zoom*1.12 &&
        contains(previous,box,area,12)?previous:initial;
      const sources=bounds(flows.map(f=>componentBox(f.sourceComponentId)).filter(Boolean));
      // When the next departure lies outside the previous shot, cut to a
      // wider view of the new interaction so the token is visible immediately.
      const from=!previous || target===previous ? target : contains(previous,sources,area,12) ?
        previous : center(box,area,zoom*.8);
      shots.set(index,{from,target,prior});
      previous=target;
      prior=flows[0].id;
    }
    function at(frame,duration,reduced){
      const shot=shots.get(frame.index);
      if(!shot)return null;
      const {from,target,prior}=shot;
      if(reduced || from===target || frame.phase!=='transfer' || settings.movement==='instant')return target;
      const history=frame.completed;
      if(!(history instanceof Set?history.has(prior):history.includes(prior)))return target;
      const ms=settings.movement==='quick'?230:480;
      const t=Math.min(1,frame.progress*Math.max(1/.4,duration/ms));
      if(t<=0)return from;
      if(t>=1)return target;
      const p=t*t*(3-2*t);
      // Interpolate the visible world rectangle. This keeps the departure
      // in frame when a short interaction leads to a very long transfer.
      const zoom=1/((1-p)/from.zoom+p/target.zoom);
      const pan=key=>zoom*((1-p)*from[key]/from.zoom+p*target[key]/target.zoom);
      return {zoom,panX:pan('panX'),panY:pan('panY')};
    }
    return {at,zoom:index=>shots.get(index)?.target.zoom};
  }
  root.MessageFlowPresentationFocus=Object.freeze({modes,resolve,update,connectionLabel,scene,traceColor,outline,bounds,center,camera});
})(globalThis);
