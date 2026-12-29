/* A detached, immutable version of the last committed diagram also serves as
   the autosave input. Keep live, mutable editor objects out of the journal. */
(function(root){
  'use strict';
  const lists=['components','messageFlows','scenarios'];
  const documentSettings=['diagramFileName','diagramTheme','diagramPalette'];
  const object=value=>value!==null && typeof value==='object';

  function copy(value,freeze=false){
    if(!object(value))return value;
    const result=Array.isArray(value)?value.map(item=>copy(item,freeze)):
      Object.fromEntries(Object.entries(value).map(([key,item])=>[key,copy(item,freeze)]));
    return freeze?Object.freeze(result):result;
  }

  function equal(a,b){
    if(a===b)return true;
    if(!object(a) || !object(b) || Array.isArray(a)!==Array.isArray(b))return false;
    const keys=Object.keys(a);
    return keys.length===Object.keys(b).length && keys.every(key=>Object.hasOwn(b,key) && equal(a[key],b[key]));
  }

  // Retain just the fields that differ. A key on only one side represents a
  // property being added or deleted, including explicit nulls and zero values.
  function fields(before,after,keys){
    if(equal(before,after))return null;
    const left=[],right=[];
    for(const key of keys || new Set([...Object.keys(before),...Object.keys(after)])){
      const had=Object.hasOwn(before,key),has=Object.hasOwn(after,key);
      if(had===has && equal(before[key],after[key]))continue;
      if(had)left.push([key,before[key]]);
      if(has)right.push([key,copy(after[key],true)]);
    }
    return left.length || right.length ? {before:Object.fromEntries(left),after:Object.fromEntries(right)} : null;
  }

  function change(record,patch,side){
    const result={...record,...patch[side]};
    for(const key of Object.keys(patch[side==='before'?'after':'before'])){
      if(!Object.hasOwn(patch[side],key))delete result[key];
    }
    return Object.freeze(result);
  }

  const byId=items=>new Map(items.map(item=>[item.id,item]));
  function diffList(before,after,scenarioList=false){
    const reordered=before.length!==after.length || before.some((item,i)=>item.id!==after[i].id);
    const previous=reordered?byId(before):null;
    const changes=[];
    after.forEach((item,i)=>{
      const old=reordered?previous.get(item.id):before[i];
      previous?.delete(item.id);
      if(!old)changes.push({id:item.id,after:copy(item,true)});
      else{
        const patch=fields(old,item);
        // A timing edit is undoable. Later changes to speed and presentation
        // preferences must survive undoing just the timing defaults.
        if(scenarioList && patch?.before.playback && patch.after.playback){
          patch.playback=fields(old.playback,item.playback);
          delete patch.before.playback;
          delete patch.after.playback;
        }
        if(patch)changes.push({id:item.id,...patch});
      }
    });
    if(previous)for(const item of previous.values())changes.push({id:item.id,before:item});
    if(!reordered && !changes.length)return null;
    const order=reordered?{before:before.map(item=>item.id),after:after.map(item=>item.id)}:null;
    return {changes,order};
  }

  function applyList(items,patch,side){
    const records=byId(items);
    for(const row of patch.changes){
      if(row.before && row.after){
        const record=records.get(row.id);
        const base=row.playback ? {...record,playback:change(record.playback,row.playback,side)} : record;
        records.set(row.id,change(base,row,side));
      }else if(row[side])records.set(row.id,row[side]);
      else records.delete(row.id);
    }
    const result=patch.order?patch.order[side].map(id=>records.get(id)):Array.from(records.values());
    return Object.freeze(result);
  }

  function snapshot(document){return copy(snapshotView(document),true);}

  function difference(before,after,replace){
    if(replace)return equal(before,snapshotView(after))?null:{snapshot:{before,after:snapshot(after)}};
    const settings=fields(before.settings,after.settings,documentSettings);
    const components=diffList(before.components,after.components);
    const messageFlows=diffList(before.messageFlows,after.messageFlows);
    const scenarios=before.scenarios && diffList(before.scenarios,after.scenarios,true);
    if(!components && !messageFlows && !settings && !scenarios)return null;
    const patch={components,messageFlows,settings,scenarios};
    if(before.scenarios)patch.active={before:before.activeScenarioId,after:after.activeScenarioId};
    return patch;
  }

  function snapshotView({components,messageFlows,settings,scenarios,activeScenarioId}){
    return {schemaVersion:1,components,messageFlows,settings,...(scenarios?{scenarios,activeScenarioId}:{})};
  }

  function apply(current,patch,side){
    if(patch.snapshot)return patch.snapshot[side];
    const next={...current};
    if(patch.active)next.activeScenarioId=patch.active[side];
    for(const list of lists)if(patch[list])next[list]=applyList(current[list],patch[list],side);
    if(patch.settings)next.settings=change(current.settings,patch.settings,side);
    return Object.freeze(next);
  }

  // Estimate UTF-16 data and record overhead without serializing image data.
  function bytes(value){
    if(typeof value==='string')return 16+2*value.length;
    if(!object(value))return 8;
    let size=32;
    for(const key of Object.keys(value))size+=16+2*key.length+bytes(value[key]);
    return size;
  }

  function create(initial,{limit=60,budget=16*1024*1024}={}){
    const entries=[];
    let current=snapshot(initial),cursor=0,total=0;

    function preferences(settings,activeScenarioId=current.activeScenarioId,playback){
      // These follow the view across ordinary edits. Import and replacement
      // snapshots restore the complete document, including its own preferences.
      const active=playback && current.scenarios?.find(s=>s.id===activeScenarioId);
      const changed=active && !equal(active.playback,playback);
      if(!changed && equal(current.settings,settings) && current.activeScenarioId===activeScenarioId)return false;
      const next={...current,settings:copy(settings,true)};
      if(current.scenarios)next.activeScenarioId=activeScenarioId;
      if(changed)next.scenarios=Object.freeze(current.scenarios.map(s=>s===active?
        Object.freeze({...s,playback:copy(playback,true)}):s));
      current=Object.freeze(next);
      return true;
    }

    function commit(document,label,{replace=false,join}={}){
      const patch=difference(current,document,replace);
      if(!patch)return null;
      while(entries.length>cursor)total-=entries.pop().size;
      const previous=entries.at(-1);
      const entry=join && previous?.token===join ? previous :
        {label,token:Symbol(label),steps:[],size:0};
      if(entry!==previous)entries.push(entry);
      const size=bytes(patch);
      entry.steps.push(patch);
      entry.size+=size;
      total+=size;
      current=apply(current,patch,'after');
      preferences(document.settings);
      // Always allow the latest edit to be undone, even for an oversized import.
      while(entries.length>1 && (entries.length>limit || total>budget))total-=entries.shift().size;
      cursor=entries.length;
      return entry.token;
    }

    function travel(live,side){
      const undo=side==='before';
      const entry=entries[undo?cursor-1:cursor];
      if(!entry)return null;
      const old=current;
      for(const patch of undo?entry.steps.slice().reverse():entry.steps)current=apply(current,patch,side);
      cursor+=undo?-1:1;
      const result={settings:copy(current.settings)};
      if(current.scenarios)result.activeScenarioId=current.activeScenarioId;
      for(const list of lists){
        if(!current[list])continue;
        if(old[list]===current[list] && live)result[list]=live[list];
        else{
          const previous=byId(old[list]);
          const existing=live && byId(live[list]);
          result[list]=current[list].map(row=>existing && previous.get(row.id)===row?existing.get(row.id):copy(row));
        }
      }
      return result;
    }

    // Include both directions. A removed image can still be restored by Undo,
    // and a newly inserted one by Redo after its addition has been undone.
    function images(){
      const urls=new Set();
      const collect=flow=>{if(flow?.processingImageDataUrl)urls.add(flow.processingImageDataUrl);};
      current.messageFlows.forEach(collect);
      for(const entry of entries)for(const step of entry.steps){
        if(step.snapshot){
          step.snapshot.before.messageFlows.forEach(collect);
          step.snapshot.after.messageFlows.forEach(collect);
        }
        for(const row of step.messageFlows?.changes || []){
          collect(row.before);
          collect(row.after);
        }
      }
      return urls;
    }

    return {
      commit,preferences,images,undo:live=>travel(live,'before'),redo:live=>travel(live,'after'),
      document:()=>current,
      get undoLabel(){return entries[cursor-1]?.label;},
      get redoLabel(){return entries[cursor]?.label;},
      get size(){return entries.length;},
      get estimatedBytes(){return total;}
    };
  }
  root.MessageFlowHistory=Object.freeze({create});
})(globalThis);
