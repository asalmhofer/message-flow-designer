/* Layout uses diagram coordinates. Capture the members once per action so a
   package crossing another element during a resize never absorbs it. */
(function(root){
  'use strict';
  const elements=root.MessageFlowElements;
  const box=c=>({x:c.x,y:c.y,width:c.width,height:c.height});
  const axes=[['x','width','w','e'],['y','height','n','s']];
  const alignments={left:[0,0],centre:[0,.5],right:[0,1],top:[1,0],middle:[1,.5],bottom:[1,1]};
  const different=(a,b)=>Math.abs(a-b)>1e-8;

  function bounds(items){
    const x=Math.min(...items.map(c=>c.x)),y=Math.min(...items.map(c=>c.y));
    return {x,y,width:Math.max(...items.map(c=>c.x+c.width))-x,height:Math.max(...items.map(c=>c.y+c.height))-y};
  }

  // Selection order, rather than drawing order, determines the size reference.
  function targets(components,ids){
    const byId=new Map(components.map(c=>[c.id,c]));
    const selected=ids.map(id=>byId.get(id)).filter(c=>c&&!c.ownerId);
    const packages=selected.filter(c=>c.shape==='package');
    // Use the same centre-in-package rule as moving a selection. Resolve
    // overlapping containers by area, then selection order for equal sizes.
    return selected.filter(c=>!packages.some((p,i)=>{
      if(p===c)return false;
      if(c.shape==='package'){
        const area=p.width*p.height-c.width*c.height;
        if(area<0 || (area===0 && i>packages.indexOf(c)))return false;
      }
      const x=c.x+c.width/2,y=c.y+c.height/2;
      return x>=p.x && x<=p.x+p.width && y>=p.y && y<=p.y+p.height;
    }));
  }

  function arrange(items,command){
    if(items.length<2)return;
    const first=items[0];
    if(command.startsWith('match-')){
      for(const c of items.slice(1)){
        if(command!=='match-height')c.width=first.width;
        if(command!=='match-width')c.height=first.height;
      }
    }else if(alignments[command]){
      const [axis,fraction]=alignments[command], [pos,size]=axes[axis];
      const frame=bounds(items);
      // Preserve the existing centre commands' average centre line.
      const line=fraction===.5 ? items.reduce((sum,c)=>sum+c[pos]+c[size]/2,0)/items.length :
        frame[pos]+frame[size]*fraction;
      for(const c of items)c[pos]=line-c[size]*fraction;
    }else if(items.length>=3){
      const [pos,size]=axes[command.endsWith('-x')?0:1];
      const gaps=command.startsWith('gaps-');
      const centre=c=>c[pos]+c[size]/2;
      const order=[...items].sort((a,b)=>gaps?a[pos]-b[pos]:centre(a)-centre(b));
      const start=order[0],end=order.at(-1),n=order.length-1;
      if(gaps){
        const space=end[pos]+end[size]-start[pos]-order.reduce((sum,c)=>sum+c[size],0);
        if(space < -1e-8)return 'Spread the outer components farther apart to leave room for equal gaps.';
        let edge=start[pos]+start[size];
        for(const c of order.slice(1,-1)){
          c[pos]=edge+space/n;
          edge=c[pos]+c[size];
        }
      }else{
        const step=(centre(end)-centre(start))/n;
        order.slice(1,-1).forEach((c,i)=>c[pos]=centre(start)+(i+1)*step-c[size]/2);
      }
    }
  }

  function begin(items,components,flows,members){
    const frame=bounds(items);
    const originals=new Map();
    const groups=new Map(items.map(c=>[c.id,c]));
    const byId=new Map(components.map(c=>[c.id,c]));
    for(const c of items){
      if(c.shape==='package'){
        for(const id of elements.descendants([c.id],components,true)){
          if(members.has(id)&&!groups.has(id)&&!byId.get(id).ownerId)groups.set(id,c);
        }
      }
    }
    for(const c of components){
      if(groups.has(c.id))originals.set(c,box(c));
      // Ports and interfaces only participate through a moving owner.
      if(c.ownerId && members.has(c.id)){
        const owner=byId.get(c.ownerId);
        const group=groups.get(owner?.ownerId || owner?.id);
        if(group)groups.set(c.id,group);
      }
    }
    const bends=flows.filter(f=>f.controlPoint&&groups.has(f.sourceComponentId)&&groups.has(f.targetComponentId))
      .map(flow=>({flow,point:flow.controlPoint}));
    const changed=()=>[...originals].some(([c,b])=>Object.keys(b).some(k=>different(c[k],b[k])));
    function cancel(){
      for(const [c,b] of originals)Object.assign(c,b);
      for(const {flow,point} of bends)flow.controlPoint=point;
      elements.sync(components);
    }

    function apply(command){
      const error=arrange(items,command);
      if(error)return error;
      // Package contents follow its translation, retaining their own size.
      for(const [c,b] of originals){
        const parent=groups.get(c.id);
        if(parent===c)continue;
        const old=originals.get(parent);
        c.x=b.x+(parent.x-old.x);
        c.y=b.y+(parent.y-old.y);
      }
      elements.sync(components);
      // A bend travels with its endpoints if they moved together.
      for(const {flow,point} of bends){
        const a=groups.get(flow.sourceComponentId),b=groups.get(flow.targetComponentId);
        const dx=a.x-originals.get(a).x,dy=a.y-originals.get(a).y;
        if(!different(dx,b.x-originals.get(b).x)&&!different(dy,b.y-originals.get(b).y)){
          flow.controlPoint={x:point.x+dx,y:point.y+dy};
        }
      }
    }

    // Constrain the common scale once. Clamping individual boxes would distort
    // the layout or enlarge an imported component that started below a minimum.
    const limits=axes.map(([pos,size])=>{
      let min=0,max=Infinity;
      for(const [c,b] of originals){
        const uml=c.shape.startsWith('uml');
        const minimum=pos==='x'?(uml?130:60):(uml?80:44);
        min=Math.max(min,Math.min(1,minimum/b[size]));
        max=Math.min(max,Math.max(1,4000/b[size]));
      }
      return {min,max};
    });
    function resize(handle,dx,dy,snap){
      axes.forEach(([pos,size,low,high],index)=>{
        const delta=index?dy:dx;
        const reverse=handle.includes(low);
        if(!reverse&&!handle.includes(high))return;
        const fixed=frame[pos]+(reverse?frame[size]:0);
        const length=frame[size]+(reverse?-delta:delta);
        const {min,max}=limits[index];
        const scale=delta===0?1:Math.max(min,Math.min(max,snap(length,pos)/frame[size]));
        const transform=v=>scale===1?v:fixed+(v-fixed)*scale;
        for(const [c,b] of originals){
          c[pos]=transform(b[pos]);
          c[size]=b[size]*scale;
        }
        for(const {flow,point} of bends){
          flow.controlPoint={...flow.controlPoint,[pos]:transform(point[pos])};
        }
      });
      elements.sync(components);
    }
    return {apply,resize,changed,cancel,frame};
  }

  root.MessageFlowSelectionLayout=Object.freeze({targets,bounds,begin});
})(globalThis);
