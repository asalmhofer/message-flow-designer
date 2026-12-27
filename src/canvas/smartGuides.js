/* Match the unsnapped pointer position in diagram units. Only the tolerance
   depends on zoom. All reference geometry is fixed for the duration of a drag. */
(function(root){
  'use strict';
  const axes=[
    {pos:'x',size:'width',cross:'y',depth:'height',low:'w',high:'e'},
    {pos:'y',size:'height',cross:'x',depth:'width',low:'n',high:'s'}
  ];
  const epsilon=1e-7;
  function project(box,axis){
    const from=box[axis.pos],length=box[axis.size],near=box[axis.cross];
    return {from,to:from+length,mid:from+length/2,length,near,far:near+box[axis.depth]};
  }

  // Find the closest neighbours in the same row or column. A component that
  // straddles the interval blocks a gap instead of being skipped over.
  function gapMatches(box,refs,side,tolerance,offer){
    let left,previous,right,next;
    for(const ref of refs){
      if(ref.near>=box.far || ref.far<=box.near)continue;
      if(ref.to<=box.from+tolerance){
        if(!left || ref.to>left.to){previous=left;left=ref;}
        else if(!previous || ref.to>previous.to)previous=ref;
      }else if(ref.from>=box.to-tolerance){
        if(!right || ref.from<right.from){next=right;right=ref;}
        else if(!next || ref.from<next.from)next=ref;
      }else if(ref.from>box.from || ref.to<box.to)return;
    }
    function pair(delta,value,a,b,c){
      if(Math.abs(delta)>tolerance || value<=epsilon)return;
      const near=Math.max(a.near,b.near,c.near),far=Math.min(a.far,b.far,c.far);
      if(near>=far)return;
      offer(delta,'gap',{near,far,pairs:[[a.to,b.from],[b.to,c.from]]});
    }
    const before=left&&box.from-left.to,after=right&&right.from-box.to;
    if(left&&right){
      // Translation changes both gaps. A resize changes only one.
      const gap=side===1?before:side===-1?after:(before+after)/2;
      pair((after-before)/(side?1:2),gap,left,box,right);
    }
    if(previous&&side!==1){
      const gap=left.from-previous.to;
      pair(gap-before,gap,previous,left,box);
    }
    if(next&&side!==-1){
      const gap=next.from-right.to;
      pair(after-gap,gap,box,right,next);
    }
  }

  function match(box,refs,side,tolerance,describe){
    let best=null,alignment=null,size=null,gaps=null;
    const distance=ref=>Math.hypot(box.mid-ref.mid,(box.near+box.far-ref.near-ref.far)/2);
    function offer(delta,kind,ref,at){
      const offset=Math.abs(delta);
      if(offset>tolerance)return;
      if(!describe){
        if(!best || offset<Math.abs(best.delta)-epsilon)best={delta};
        return;
      }
      if(kind==='gap'){
        gaps ||= ref;
      }else if(kind==='size'){
        if(!size || distance(ref)<distance(size))size=ref;
      }else if(!alignment || kind==='centre'&&alignment.kind!=='centre'){
        alignment={kind,at,near:Math.min(ref.near,box.near),far:Math.max(ref.far,box.far)};
      }else if(Math.abs(alignment.at-at)<epsilon){
        alignment.near=Math.min(alignment.near,ref.near);
        alignment.far=Math.max(alignment.far,ref.far);
      }
    }
    for(const ref of refs){
      if(side)offer((ref.length-box.length)*side,'size',ref);
      offer((ref.mid-box.mid)*(side?2:1),'centre',ref,ref.mid);
      for(const at of [ref.from,ref.to]){
        if(side!==1)offer(at-box.from,'edge',ref,at);
        if(side!==-1)offer(at-box.to,'edge',ref,at);
      }
    }
    gapMatches(box,refs,side,tolerance,offer);
    if(!describe)return best;
    const guides=[];
    if(alignment)guides.push(alignment);
    if(size)guides.push({kind:'size',boxes:[box,size]});
    if(gaps)guides.push({kind:'gap',...gaps});
    return guides;
  }

  function begin(frame,components,members,handle,zoom){
    const refs=components.filter(c=>!c.ownerId&&!members.has(c.id));
    const active=axes.filter(a=>!handle||handle.includes(a.low)||handle.includes(a.high)).map(axis=>({
      axis,side:!handle?0:handle.includes(axis.low)?-1:1,refs:refs.map(c=>project(c,axis))
    }));
    function snapper(dx,dy,grid){
      const raw={...frame},offsets={};
      for(const {axis,side} of active){
        const delta=axis.pos==='x'?dx:dy;
        if(side!==1)raw[axis.pos]+=delta;
        if(side)raw[axis.size]+=side*delta;
      }
      for(const {axis,refs,side} of active){
        const hit=match(project(raw,axis),refs,side,5/zoom,false);
        // Movement snaps the anchor coordinate. Resize snaps a length, so the
        // correction reverses for handles on the left or top of the frame.
        if(hit)offsets[axis.pos]=hit.delta*(side||1);
      }
      return (value,pos)=>{
        if(!(pos in offsets))return grid(value);
        const aligned=value+offsets[pos];
        // Avoid saving floating-point noise from fractional screen coordinates.
        return Math.abs(Math.round(aligned)-aligned)<epsilon?Math.round(aligned):aligned;
      };
    }
    // Describe the achieved geometry after grid fallback and size constraints.
    function describe(actual){
      return active.flatMap(({axis,refs,side})=>match(project(actual,axis),refs,side,epsilon,true)
        .map(guide=>({...guide,axis:axis.pos})));
    }
    return {snapper,describe};
  }
  root.MessageFlowSmartGuides=Object.freeze({begin});
})(globalThis);
