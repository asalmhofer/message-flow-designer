/* Components belong to the diagram. Each scenario owns an ordered list of steps. */
(function(root){
  'use strict';
  function active(state){
    return state.scenarios.find(s=>s.id===state.activeScenarioId);
  }
  function attach(document){
    const {messageFlows=[],...state}=document;
    if(!state.scenarios){
      const playback={};
      if(state.settings?.timingDefaults){
        const {timingDefaults,...settings}=state.settings;
        state.settings=settings;
        playback.timingDefaults=timingDefaults;
      }
      state.scenarios=[{id:'default',name:'Default',description:'',messageFlows,playback}];
      state.activeScenarioId='default';
    }
    // Older files kept these preferences on the diagram. Give each scenario
    // its own copy so editing one can never change another's defaults.
    for(const scenario of state.scenarios){
      scenario.playback={
        // Retain the old path-based travel calculation independently of the player clock.
        animationSpeed:state.settings?.animationSpeed ?? 50,
        playbackRate:state.settings?.playbackRate ?? 1,
        showProcessingActionInPresentation:state.settings?.showProcessingActionInPresentation ?? false,
        ...scenario.playback
      };
    }
    // Existing editor, playback and rendering operations work on the active list.
    return Object.defineProperty(state,'messageFlows',{
      get(){return active(this).messageFlows;},
      set(steps){active(this).messageFlows=steps;}
    });
  }

  function isDefault({scenarios}){
    return scenarios.length===1 && scenarios[0].id==='default' && scenarios[0].name==='Default' && !scenarios[0].description;
  }

  // The journal diffs lists by ID. Store only the partition sizes alongside
  // the steps, so editing one step never snapshots a whole scenario.
  function journal(state){
    const {components,settings,activeScenarioId}=state;
    return {schemaVersion:1,components,settings,activeScenarioId,
      scenarios:state.scenarios.map(({id,name,description,playback,messageFlows})=>({id,name,description,playback,stepCount:messageFlows.length})),
      messageFlows:root.MessageFlowDocuments.allSteps(state)};
  }
  function expand({messageFlows,scenarios,...document}){
    let start=0;
    document.scenarios=scenarios.map(({stepCount,...meta})=>{
      const steps=messageFlows.slice(start,start+stepCount);
      start+=stepCount;
      return {...meta,messageFlows:steps};
    });
    return document;
  }
  function portable(snapshot){
    const {schemaVersion,components,messageFlows}=snapshot;
    const {timingDefaults,...playback}=active(snapshot).playback;
    const settings={...snapshot.settings,...playback};
    delete settings.timingDefaults;
    if(!isDefault(snapshot))return expand({...snapshot,settings});
    if(timingDefaults)settings.timingDefaults=timingDefaults;
    return {schemaVersion,components,messageFlows,settings};
  }

  function available(state,name,except){
    const key=name.trim().toLowerCase();
    return !!key && !state.scenarios.some(s=>s.id!==except && s.name.toLowerCase()===key);
  }
  function suggest(state,duplicate){
    const base=duplicate?active(state).name+' copy':'Scenario';
    let index=duplicate?1:state.scenarios.length+1;
    let name;
    do{
      name=base+(index===1?'':' '+index);
      index++;
    }while(!available(state,name));
    return name;
  }

  function append(destination,steps,id){
    const copies=structuredClone(steps);
    copies.forEach((flow,index)=>{
      flow.id=id('flow');
      flow.sequenceNumber=destination.messageFlows.length+index+1;
      if(!index)flow.timing='afterPrevious';
    });
    destination.messageFlows=destination.messageFlows.concat(copies);
  }

  function change(state,action,{name,description,targetId,steps,timingDefaults},id){
    const current=active(state);
    if(action==='timing'){
      if(timingDefaults)current.playback.timingDefaults=timingDefaults;
      else delete current.playback.timingDefaults;
      return true;
    }
    if(action==='switch' || action==='copy'){
      const target=state.scenarios.find(s=>s.id===targetId);
      if(!target || target===current)return false;
      if(action==='switch')state.activeScenarioId=targetId;
      else append(target,steps,id);
      return true;
    }
    if(action==='delete'){
      if(state.scenarios.length===1)return false;
      const index=state.scenarios.indexOf(current);
      state.scenarios.splice(index,1);
      state.activeScenarioId=state.scenarios[Math.min(index,state.scenarios.length-1)].id;
      return true;
    }
    if(!['edit','create','duplicate'].includes(action) || !available(state,name,action==='edit'?current.id:undefined))return false;
    const details={name:name.trim(),description:description.trim()};
    if(action==='edit'){
      Object.assign(current,details);
    }else{
      const next={id:id('scenario'),...details,playback:structuredClone(current.playback),messageFlows:[]};
      if(action==='duplicate')append(next,current.messageFlows,id);
      state.scenarios.push(next);
      state.activeScenarioId=next.id;
    }
    return true;
  }

  function affected(state,ids){
    const touches=flow=>ids.has(flow.sourceComponentId) || ids.has(flow.targetComponentId);
    return state.scenarios.map(scenario=>({scenario,count:scenario.messageFlows.filter(touches).length}))
      .filter(item=>item.count);
  }

  // Structural import checks run separately. An unfinished message can be
  // saved while a different scenario remains ready to play.
  function issues(scenario,components){
    const errors=[],orders=new Set();
    const ids=new Map(components.map(c=>[c.id,c]));
    const unnamed=new Set();
    if(!scenario.messageFlows.length)errors.push('No message flows exist yet.');
    for(const flow of scenario.messageFlows){
      const step=flow.sequenceNumber || flow.id;
      for(const side of ['source','target']){
        const component=ids.get(flow[side+'ComponentId']);
        if(!component)errors.push(`Flow ${step} has a missing ${side} component.`);
        else if(!component.name?.trim() && !unnamed.has(component.id)){
          unnamed.add(component.id);
          errors.push(`Flow ${step} has an unnamed ${side} component.`);
        }
      }
      if(!flow.messageText?.trim())errors.push(`Flow ${step} has no message text.`);
      const order=Number(flow.sequenceNumber);
      if(!Number.isFinite(order) || order<=0)errors.push(`Flow ${step} needs a positive sequence number.`);
      else if(orders.has(order))errors.push(`Sequence number ${order} is used more than once.`);
      orders.add(order);
      if(!['afterPrevious','withPrevious'].includes(flow.timing))errors.push(`Flow ${step} has an invalid timing option.`);
    }
    return errors;
  }

  root.MessageFlowScenarios=Object.freeze({active,attach,isDefault,journal,expand,portable,available,suggest,change,affected,issues});
})(globalThis);
