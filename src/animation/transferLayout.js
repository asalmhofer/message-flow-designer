/* Playback-only geometry shared by live SVG and the detached media renderer. */
(function(root){
  'use strict';
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  function measure(d){
    const path=document.createElementNS('http://www.w3.org/2000/svg','path');
    path.setAttribute('d',d);
    const length=path.getTotalLength();
    return {d,baseLength:length,at:t=>path.getPointAtLength(length*t)};
  }

  // Cached connection geometry is replaced on a path change. Reuse its
  // measurement for timing, zoom changes and repeat playback.
  const measured=new WeakMap();
  function original(geometry){
    if(!measured.has(geometry))measured.set(geometry,measure(geometry.d));
    return measured.get(geometry);
  }

  // Match by actual ports in either direction. A reply can share the same line.
  function routes(flows,unit,geometryOf=flow=>flow){
    const bundles=new Map(),paths=new Map();
    for(const flow of flows){
      const {id}=flow,geometry=geometryOf(flow);
      const {sourcePoint:a,targetPoint:b}=geometry;
      const path={...original(geometry)};
      paths.set(id,path);
      if(flows.length===1) continue;
      const key=[a.x+','+a.y,b.x+','+b.y].sort().join('/');
      if(!bundles.has(key)) bundles.set(key,[]);
      bundles.get(key).push({id,path,a,b});
    }
    for(const bundle of bundles.values()){
      if(bundle.length<2) continue;
      const {a,b}=bundle[0],dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
      const nx=length ? -dy/length : 1,ny=length ? dx/length : 0;
      // Respect any spacing already provided by custom bends and curved connectors.
      for(const entry of bundle){
        const mid=entry.path.at(.5);
        entry.position=nx*mid.x+ny*mid.y;
      }
      bundle.sort((p,q)=>p.position-q.position);
      let next=-Infinity;
      for(const entry of bundle){
        entry.lane=Math.max(next,entry.position);
        next=entry.lane+24*unit;
      }
      const shift=bundle.reduce((sum,e)=>sum+e.lane-e.position,0)/bundle.length;
      for(const entry of bundle){
        const offset=entry.lane-entry.position-shift;
        if(Math.abs(offset)<.01) continue;
        // Ease out from the port, hold a parallel course, then rejoin the target.
        // Sample only when building the group, never on an animation tick.
        let d='M'+entry.a.x+','+entry.a.y;
        const count=64;
        for(let i=1;i<count;i++){
          const t=i/count,p=entry.path.at(t);
          const ramp=Math.min(1,Math.min(t,1-t)*5);
          const distance=offset*ramp*ramp*(3-2*ramp);
          d+=' L'+(p.x+nx*distance)+','+(p.y+ny*distance);
        }
        paths.set(entry.id,{...measure(d+' L'+entry.b.x+','+entry.b.y),baseLength:entry.path.baseLength});
      }
      // Keep each caption on its own side as the lanes split and converge.
      // Assign the inside captions first so a stack keeps its reading order.
      const lanes=bundle.map(entry=>paths.get(entry.id)).map(path=>({path,mid:path.at(.5)}));
      lanes.sort((p,q)=>p.mid.y-q.mid.y || p.mid.x-q.mid.x);
      lanes.forEach(({path},i)=>{path.rank=i-(lanes.length-1)/2;});
    }
    return paths;
  }

  // All coordinates, including the viewport, are in diagram units. Reserve the
  // dots first, then stack labels around neighbouring dots in a stable order.
  function labels(items,view,unit){
    const gap=5*unit,pad=4*unit;
    const occupied=items.map(({point,radius})=>({
      x:point.x-radius,y:point.y-radius,width:radius*2,height:radius*2
    }));
    const result=new Map();
    const ordered=items.slice().sort((a,b)=>Math.abs(a.rank||0)-Math.abs(b.rank||0));
    for(const {id,point,width,height,rank} of ordered){
      const x=clamp(point.x-width/2,view.x+pad,view.x+view.width-width-pad);
      const min=view.y+pad,max=view.y+view.height-height-pad;
      const obstacles=occupied.filter(box=>box.x<x+width+gap && x<box.x+box.width+gap);
      const below=point.y+16*unit,above=point.y-16*unit-height;
      const candidates=[below,above,min,max];
      for(const box of obstacles) candidates.push(box.y+box.height+gap,box.y-height-gap);
      let y=below,best=Infinity;
      for(const top of candidates){
        if(top<min || top>max) continue;
        if(obstacles.some(box=>top+height+gap>box.y+.001 && top<box.y+box.height+gap-.001)) continue;
        const cost=rank===undefined ? Math.min(Math.abs(top-below),Math.abs(top-above)+unit)
          : Math.abs(top-(rank<0 ? above : below)) + ((top<point.y)===(rank<0) ? 0 : view.height);
        if(cost<best){best=cost;y=top;}
      }
      // In an overfull viewport, keep labels separate even when panning is needed.
      if(!Number.isFinite(best)) y=Math.max(below,...obstacles.map(box=>box.y+box.height+gap));
      const box={x,y,width,height};
      occupied.push(box);
      result.set(id,box);
    }
    return result;
  }
  root.MessageFlowTransferLayout=Object.freeze({routes,labels,original});
})(globalThis);
