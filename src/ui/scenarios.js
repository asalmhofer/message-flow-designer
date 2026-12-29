(function(root){
  'use strict';
  const model=root.MessageFlowScenarios;
  const countSteps=n=>n+(n===1?' step':' steps');

  function create({getState,change}){
    const find=id=>document.getElementById(id);
    const select=find('scenarioSelect'),stats=find('scenarioStats'),description=find('scenarioDescription');
    const options=find('scenarioOptions'),menu=find('scenarioMenu');
    const dialog=find('scenarioDialog'),fields=find('scenarioFields'),hint=find('scenarioHint');
    const name=find('scenarioName'),notes=find('scenarioNotes'),error=find('scenarioError');
    const target=find('scenarioTarget'),submit=find('confirmScenario'),cancel=find('cancelScenario');
    const presenting=find('presentationScenario'),heading=find('presentationScenarioHeading');
    const checks=find('scenarioChecks'),results=find('scenarioCheckList');
    const timing=find('scenarioTiming'),timingUI=root.MessageFlowStepTiming;
    let timingPreview;
    let action,steps,opener;

    function render(groups){
      const state=getState(),current=model.active(state);
      const list=state.scenarios;
      for(const picker of [select,presenting]){
        if(picker.length!==list.length || list.some((s,i)=>picker[i].value!==s.id || picker[i].textContent!==s.name)){
          picker.replaceChildren(...list.map(s=>new Option(s.name,s.id)));
        }
        if(picker.value!==current.id)picker.value=current.id;
      }
      presenting.parentElement.hidden=list.length===1;
      presenting.title='Switch scenario · '+current.name;
      const named=!model.isDefault(state);
      const hint=find('scenarioPlaybackHint');
      hint.hidden=list.length===1;
      const text='The processing setting applies to “'+current.name+'”.';
      if(hint.textContent!==text)hint.textContent=text;
      find('scenarioHeadingOption').hidden=!named;
      heading.hidden=!named || !state.settings.showScenarioNameInPresentation;
      if(heading.textContent!==current.name)heading.textContent=heading.title=current.name;
      const validate=find('validateBtn'),caption=list.length===1?'Check flow':'Check scenarios';
      if(validate.textContent!==caption){
        validate.textContent=caption;
        validate.title=list.length===1?'Validate flow':'Check all scenarios for playback issues';
      }
      const parallel=groups.filter(g=>g.length>1).length;
      const summary=countSteps(current.messageFlows.length)+(parallel?' · '+parallel+' simultaneous group'+(parallel===1?'':'s'):'');
      if(stats.textContent!==summary)stats.textContent=summary;
      if(description.textContent!==current.description){
        description.textContent=description.title=current.description;
        description.hidden=!current.description;
      }
      select.title=current.name;
      menu.querySelector('[data-scenario="delete"]').disabled=list.length===1;
    }

    function toggleMenu(open){
      menu.hidden=!open;
      options.setAttribute('aria-expanded',String(open));
      if(open)menu.querySelector('button').focus();
    }
    options.onclick=()=>toggleMenu(menu.hidden);
    document.addEventListener('pointerdown',event=>{
      if(!menu.hidden && !options.parentElement.contains(event.target))toggleMenu(false);
    });
    options.parentElement.addEventListener('focusout',event=>{
      if(!options.parentElement.contains(event.relatedTarget))toggleMenu(false);
    });
    options.parentElement.addEventListener('keydown',event=>{
      if(menu.hidden || event.key!=='Escape')return;
      event.stopPropagation();
      toggleMenu(false);
      options.focus();
    });

    function open(mode,items){
      const state=getState(),current=model.active(state);
      opener=menu.contains(document.activeElement)?options:document.activeElement;
      toggleMenu(false);
      action=mode;
      steps=items;
      fields.hidden=mode==='delete' || mode==='copy' || mode==='timing';
      timing.hidden=mode!=='timing';
      timing.replaceChildren();
      find('scenarioDestination').hidden=mode!=='copy';
      error.hidden=true;
      name.removeAttribute('aria-invalid');
      submit.className=mode==='delete'?'danger':'primary';
      if(mode==='timing'){
        find('scenarioTitle').textContent='Timing defaults';
        hint.textContent='Applies to steps in “'+current.name+'” unless overridden. Automatic travel follows connection length. Times are shown at 1×.';
        timingPreview=timingUI.createDefaults(timing,current.playback);
        submit.textContent='Save defaults';
      }else if(mode==='copy'){
        const group=items.length>1;
        find('scenarioTitle').textContent=group?'Copy simultaneous steps':'Copy step';
        hint.textContent=group?'Append all '+items.length+' steps as a simultaneous group.':
          'Append “'+(items[0].messageText || 'Message')+'” as a separate step.';
        target.replaceChildren(...state.scenarios.filter(s=>s!==current).map(s=>new Option(s.name,s.id)));
        submit.textContent=group?'Copy group':'Copy step';
      }else if(mode==='delete'){
        find('scenarioTitle').textContent='Delete scenario?';
        const count=current.messageFlows.length;
        hint.textContent='Remove “'+current.name+'”'+(count?' and its '+countSteps(count):'')+'? All shared components will stay on the diagram.';
        submit.textContent='Delete scenario';
      }else{
        find('scenarioTitle').textContent={create:'New scenario',edit:'Edit scenario',duplicate:'Duplicate scenario'}[mode];
        name.value=mode==='edit'?current.name:model.suggest(state,mode==='duplicate');
        notes.value=mode==='create'?'':current.description;
        hint.textContent={
          create:'Start with the same components and an empty flow.',
          edit:'Give this flow a unique name and an optional description.',
          duplicate:'Copy all steps and connections. Changes to the copied flow will be independent.'
        }[mode];
        submit.textContent={create:'Create scenario',edit:'Save changes',duplicate:'Duplicate scenario'}[mode];
      }
      dialog.showModal();
      if(mode==='delete')cancel.focus();
      else if(mode==='timing')timing.querySelector('input').focus();
      else if(mode==='copy')target.focus();
      else{name.focus();name.select();}
    }

    for(const picker of [select,presenting])picker.onchange=()=>change('switch',{targetId:picker.value});
    find('newScenario').onclick=()=>open('create');
    menu.onclick=event=>{
      const button=event.target.closest('button');
      if(button && !button.disabled)open(button.dataset.scenario);
    };
    cancel.onclick=()=>dialog.close();
    dialog.addEventListener('close',()=>{
      timingPreview?.stop();
      timingPreview=null;
      timing.oninput=null;
      steps=null;
      (opener?.isConnected?opener:select).focus({preventScroll:true});
    });
    name.oninput=()=>{error.hidden=true;name.removeAttribute('aria-invalid');};
    find('scenarioForm').onsubmit=event=>{
      event.preventDefault();
      const state=getState(),value=name.value.trim();
      if(action==='timing' && !timingUI.validate(timing))return;
      if(!fields.hidden && !model.available(state,value,action==='edit'?state.activeScenarioId:undefined)){
        error.textContent=value?'That scenario name is already in use.':'Enter a scenario name.';
        error.hidden=false;
        name.setAttribute('aria-invalid','true');
        name.focus();
        return;
      }
      dialog.close();
      change(action,{name:value,description:notes.value,targetId:target.value,steps,
        timingDefaults:action==='timing'?timingUI.read(timing):undefined});
    };
    function checkAll(){
      const state=getState();
      let ready=0;
      results.replaceChildren();
      for(const scenario of state.scenarios){
        const issues=model.issues(scenario,state.components);
        const row=document.createElement('section'),title=document.createElement('h3');
        title.textContent=scenario.name;
        const status=document.createElement('span');
        status.className=issues.length?'needsAttention':'ready';
        status.textContent=!issues.length?'Ready':scenario.messageFlows.length?'Needs attention':'Empty';
        row.append(title,status);
        for(const issue of issues){
          const item=document.createElement('p');
          item.textContent=issue;
          row.append(item);
        }
        if(!issues.length)ready++;
        if(scenario.id!==state.activeScenarioId){
          const button=document.createElement('button');
          button.type='button';
          button.textContent='Open scenario';
          button.setAttribute('aria-label','Open scenario '+scenario.name);
          button.onclick=()=>{
            checks.close();
            change('switch',{targetId:scenario.id});
            select.focus();
          };
          row.append(button);
        }
        results.append(row);
      }
      find('scenarioCheckSummary').textContent=ready+' of '+state.scenarios.length+' scenarios ready to play';
      checks.showModal();
      find('closeScenarioChecks').focus({preventScroll:true});
      results.scrollTop=0;
    }
    find('closeScenarioChecks').onclick=()=>checks.close();
    return {render,checkAll,isOpen:()=>dialog.open || checks.open,copy:items=>open('copy',items)};
  }
  root.MessageFlowScenarioControls=Object.freeze({create});
})(globalThis);
