/* Derived data for the live diagram only. Never attach caches to saved objects. */
(function(root){
  'use strict';

  // IDs are immutable. Membership changes replace the list or change its length.
  // Position and style edits mutate the objects already held in the map.
  function indexById(){
    let source, index;
    return items=>{
      if(source!==items || index.size!==items.length){
        index=new Map(items.map(item=>[item.id,item]));
        source=items;
      }
      return index;
    };
  }

  function executionCache(groupFlows){
    let previous=[], result;
    return flows=>{
      if(result && previous.length===flows.length && previous.every((entry,i)=>
        entry.flow===flows[i] && entry.timing===flows[i].timing && entry.number===flows[i].sequenceNumber
      ))return result;
      previous=flows.map(flow=>({flow,timing:flow.timing,number:flow.sequenceNumber}));
      const raw=groupFlows(flows), groupById=new Map();
      let position=1;
      const groups=raw.map((members,index)=>{
        const ids=members.map(flow=>flow.id);
        for(const id of ids)groupById.set(id,index);
        const first=position;
        position+=members.length;
        return {key:ids[0],label:members.map(flow=>flow.sequenceNumber).join(' + '),
          flows:members,ids,first,last:position-1};
      });
      result={raw,groups,groupById};
      return result;
    };
  }

  // Group by ordered endpoint pair. A reply is a separate bundle. Lane positions
  // include hidden messages, just as when drawing all messages during playback.
  function lanesFor(flows){
    const sources=new Map();
    return flows.map(flow=>{
      const {sourceComponentId:source,targetComponentId:target}=flow;
      if(!sources.has(source))sources.set(source,new Map());
      const targets=sources.get(source);
      if(!targets.has(target))targets.set(target,{count:0});
      const bundle=targets.get(target);
      return {flow,source,target,bundle,index:bundle.count++};
    });
  }

  function same(a,b){
    return a.length===b.length && a.every((value,i)=>value===b[i]);
  }

  function connectionCache(buildPath){
    let lanes=[];
    const previous=new WeakMap();
    return (flows,components)=>{
      if(lanes.length!==flows.length || lanes.some((lane,i)=>lane.flow!==flows[i] ||
        lane.source!==flows[i].sourceComponentId || lane.target!==flows[i].targetComponentId)){
        lanes=lanesFor(flows);
      }
      const paths=new Map();
      for(const {flow,source,target,index,bundle} of lanes){
        const s=components.get(source),t=components.get(target);
        if(!s || !t)continue;
        const inputs=[index,bundle.count,source,target,flow.connectionStyle,flow.sourcePortId,flow.targetPortId,
          flow.controlPoint?.x,flow.controlPoint?.y,
          s.x,s.y,s.width,s.height,s.shape,s.attachment?.side,
          t.x,t.y,t.width,t.height,t.shape,t.attachment?.side];
        let entry=previous.get(flow);
        if(!entry || !same(entry.inputs,inputs)){
          entry={inputs,path:buildPath(flow,s,t,index,bundle.count)};
          previous.set(flow,entry);
        }
        paths.set(flow.id,entry.path);
      }
      return paths;
    };
  }

  function labelCache(measureLabel,layoutLabels){
    const measured=new WeakMap();
    let previous=[], result;
    return (flows,components,paths,fontSize)=>{
      const obstacles=components.filter(c=>c.shape!=='package');
      const inputs=[fontSize,obstacles.length];
      for(const c of obstacles)inputs.push(c.x,c.y,c.width,c.height);
      const visible=flows.filter(flow=>!flow.hiddenInDrawingMode && paths.has(flow.id));
      for(const flow of visible){
        const path=paths.get(flow.id);
        inputs.push(flow.id,flow.messageText,path.labelX,path.labelY,flow.labelOffset?.x,flow.labelOffset?.y);
      }
      if(result && same(previous,inputs))return result;
      const items=visible.map(flow=>{
        let item=measured.get(flow);
        if(!item || item.text!==flow.messageText || item.fontSize!==fontSize){
          item={text:flow.messageText,fontSize,...measureLabel(flow.messageText || 'Message',fontSize)};
          measured.set(flow,item);
        }
        const path=paths.get(flow.id);
        return {...item,id:flow.id,anchor:{x:path.labelX,y:path.labelY},
          offset:flow.labelOffset && {...flow.labelOffset}};
      });
      result={items,placements:layoutLabels(items,obstacles)};
      previous=inputs;
      return result;
    };
  }

  function create({groupFlows,buildPath,measureLabel,layoutLabels}){
    return {
      components:indexById(),flows:indexById(),execution:executionCache(groupFlows),
      connections:connectionCache(buildPath),labels:labelCache(measureLabel,layoutLabels)
    };
  }
  root.MessageFlowCalculations=Object.freeze({create});
})(globalThis);
