/* Group before filtering so a matching group member never acquires a new predecessor. */
(function(root){
  'use strict';
  function project(groups,components,query=''){
    const needle=query.trim().toLowerCase();
    const names=needle && new Map(components.map(c=>[c.id,c.name || 'Component']));
    const results=[];
    let total=0,matched=0;
    for(const group of groups){
      total+=group.length;
      const visible=!needle?group:group.filter(f=>
        [f.messageText,names.get(f.sourceComponentId),names.get(f.targetComponentId),f.actionText]
          .some(field=>field?.toLowerCase().includes(needle)));
      matched+=visible.length;
      if(visible.length)results.push({group,visible});
    }
    return {results,matched,total,partial:matched<total,filtered:!!needle};
  }

  // A group leader starts its own execution. Put its copy beyond the group's
  // last member so none of the original messages switch execution groups.
  function duplicate(flows,sourceId,newId){
    const index=flows.findIndex(f=>f.id===sourceId);
    if(index<0)return null;
    const copy=structuredClone(flows[index]);
    copy.id=newId;
    let at=index+1;
    if(copy.timing!=='withPrevious'){
      while(flows[at]?.timing==='withPrevious')at++;
    }
    const next=flows.slice();
    next.splice(at,0,copy);
    return next;
  }

  function moveGroup(groups,leaderId,direction){
    const index=groups.findIndex(group=>group[0].id===leaderId);
    const target=index+direction;
    if(index<0 || target<0 || target>=groups.length)return null;
    const next=groups.slice();
    next.splice(target,0,...next.splice(index,1));
    return next.flat();
  }

  function insertion(flows,index,components){
    const previous=flows[index-1],next=flows[index];
    const parallel=!!previous && next?.timing==='withPrevious';
    const available=new Set(components.map(c=>c.id));
    const preferred=parallel?previous.sourceComponentId:previous?.targetComponentId;
    const source=[preferred,next?.sourceComponentId,...available].find(id=>available.has(id));
    const candidates=[next?.sourceComponentId,next?.targetComponentId,previous?.sourceComponentId,...available];
    const target=candidates.find(id=>available.has(id) && id!==source) || source;
    return {source,target,timing:parallel?'withPrevious':'afterPrevious'};
  }

  // Only top-level fields change in the step editor. Preserve the original
  // list for cancellation and share immutable image strings and geometry.
  function draft(flows,insert){
    const rows=flows.map(flow=>({...flow}));
    if(insert)rows.splice(insert.index,0,insert.flow);
    return rows;
  }

  function move(flows,id,direction){
    const index=flows.findIndex(flow=>flow.id===id);
    if(index<0 || !flows[index+direction])return null;
    const next=flows.slice();
    const [item]=next.splice(index,1);
    next.splice(index+direction,0,item);
    return next;
  }

  // A deleted leader must not join its remaining messages to another group.
  function retain(groups,keep){
    return groups.flatMap(group=>group.filter(keep)
      .map((flow,index)=>({...flow,timing:index?'withPrevious':'afterPrevious'})));
  }

  root.MessageFlowPanelSteps=Object.freeze({project,duplicate,moveGroup,insertion,draft,move,retain});
})(globalThis);
