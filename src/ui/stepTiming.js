/* Popup-only timing controls. Blank fields inherit. All changes use tenths. */
(function(root){
  'use strict';
  const motion=root.MessageFlowMotion,engine=root.MessageFlowTimeline;
  const icon=root.MessageFlowIcons.svg;
  const fields=[
    {key:'travelMs',phase:'transfer',label:'Travel',name:'Travel duration'},
    {key:'arrivalMs',phase:'arrived',label:'Arrival',name:'Arrival duration',fallback:motion.timing.arrived},
    {key:'processingMs',phase:'processing',label:'Processing',name:'Processing duration',fallback:motion.timing.processing},
    {key:'delayMs',phase:'delay',label:'Delay',name:'Delay after step',fallback:0}
  ];
  const {phaseDuration,timing:{step:tick}}=motion;
  const format=ms=>(ms/1000).toFixed(1);
  const seconds=ms=>ms/1000+' s';
  const duration=(ms,pause)=>seconds(ms)+(pause?' + pause':'');
  function control({key,phase,name,label},values,prefix){
    const id=prefix+key,value=values[key]===undefined?'':format(phaseDuration(values[key]));
    return `<div class="durationControl" data-phase="${phase}">
      <div class="durationLabel"><label for="${id}">${label}</label>
        <button type="button" class="durationReset" aria-label="Reset ${name.toLowerCase()}" title="Reset ${name.toLowerCase()}" data-reset-duration>${icon('reset')}</button>
      </div>
      <div class="timingSpinner">
        <button type="button" data-nudge="-1" aria-label="Decrease ${name.toLowerCase()} by 0.1 seconds">${icon('minus')}</button>
        <input id="${id}" type="number" step="${tick/1000}" inputmode="decimal" min="${key==='travelMs' ? tick/1000 : 0}" max="600"
          data-duration="${key}" value="${value}" aria-label="${name} (seconds)" aria-describedby="${id}State">
        <span aria-hidden="true">s</span>
        <button type="button" data-nudge="1" aria-label="Increase ${name.toLowerCase()} by 0.1 seconds">${icon('plus')}</button>
      </div>
      <span class="durationState" id="${id}State"></span>
    </div>`;
  }

  function inputs(values={},step=false){
    const [travel,...rest]=fields.map(field=>control(field,values,step?'step-':'default-'));
    const segments=fields.map(({phase})=>`<button type="button" data-phase="${phase}"></button>`).join('');
    return `<div class="timingStudio">
      <div class="timingScene">
        <div class="timingNode timingSource"></div>
        <div class="timingRoute">${travel}
          <div class="timingLink" data-phase="transfer"><span class="timingDot"></span></div>
          <div class="timingMessage"></div>
        </div>
        <div class="timingNode timingTarget" data-phase="arrived">
          <div class="timingWork" data-phase="processing"><span></span></div>
        </div>
      </div>
      <div class="timingPhases">${rest.join('')}</div>
      <div class="timingOverview">
        <div class="timingTransport">
          <button type="button" data-preview-step></button>
          <span class="timingStatus" role="status"></span>
          <span class="timingAdjustment" aria-hidden="true" hidden></span>
          <span class="timingClock" data-phase="delay">${icon('clock')}<span></span></span>
        </div>
        <div class="timingTrack" role="group" aria-label="Phase durations">${segments}<i hidden></i></div>
        <div class="timingReadout" aria-live="polite"></div>
        <div class="timingGroupHint" hidden></div>
      </div>
      <div class="timingActions">
        ${step?`<label class="presenterWait"><input type="checkbox" data-checkpoint ${values.checkpoint?'checked':''}>${icon('pause')}Wait for presenter confirmation</label>`:'<span>Clear a field to restore built-in timing.</span>'}
        <button type="button" data-reset-timing>Reset to defaults</button>
      </div>
    </div>`;
  }
  function editor(flow){
    return `<details class="flowEditorAdvanced animationTiming"><summary>Animation timing
      <span class="timingEstimate" data-step-estimate></span></summary>
      ${inputs(flow.animationTiming,true)}</details>`;
  }
  function read(container){
    const values={};
    for(const input of container.querySelectorAll('[data-duration]')){
      if(input.value!=='' && input.validity.valid)values[input.dataset.duration]=Math.round(input.valueAsNumber*1000);
    }
    if(container.querySelector('[data-checkpoint]')?.checked)values.checkpoint=true;
    return Object.keys(values).length?values:undefined;
  }
  function validate(container){
    const invalid=container.querySelector('[data-duration]:invalid');
    if(!invalid)return true;
    const details=invalid.closest('details');
    if(details)details.open=true;
    invalid.reportValidity();
    return false;
  }

  function nudge(input,sign){
    const inherited=Number(input.dataset.inheritedMs);
    const current=input.value && input.validity.valid ? Math.round(input.valueAsNumber*1000) : inherited;
    const next=Math.max(Number(input.min)*1000,Math.min(Number(input.max)*1000,current+sign*tick));
    if(current===next && input.validity.valid)return;
    input.value=format(next);
    input.dispatchEvent(new Event('input',{bubbles:true}));
  }

  function bindControls(studio){
    const field=el=>el.closest('.durationControl')?.querySelector('input');
    studio.addEventListener('keydown',event=>{
      if(!event.target.matches('[data-duration]') || !['ArrowUp','ArrowDown'].includes(event.key))return;
      event.preventDefault();
      nudge(event.target,event.key==='ArrowUp'?1:-1);
    });
    studio.addEventListener('wheel',event=>{
      if(event.target!==document.activeElement || !event.target.matches('[data-duration]') || !event.deltaY || event.ctrlKey)return;
      event.preventDefault();
      nudge(event.target,event.deltaY<0?1:-1);
    },{passive:false});
    studio.addEventListener('input',event=>{
      const input=event.target;
      if(!input.matches('[data-duration]'))return;
      input.setCustomValidity(input.validity.stepMismatch?'Use 0.1-second increments.':'');
    });
    studio.addEventListener('focusout',event=>{
      const input=event.target;
      if(input.matches('[data-duration]') && input.value && input.validity.valid){
        input.value=format(Math.round(input.valueAsNumber*1000));
      }
    });
    studio.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(!button)return;
      if(button.hasAttribute('data-nudge'))return nudge(field(button),Number(button.dataset.nudge));
      if(button.matches('.timingTrack button')){
        const input=studio.querySelector('.durationControl[data-phase="'+button.dataset.phase+'"] input');
        input.focus();
        input.select();
        return;
      }
      const all=button.hasAttribute('data-reset-timing');
      if(!all && !button.hasAttribute('data-reset-duration'))return;
      const inputs=all?[...studio.querySelectorAll('[data-duration]')]:[field(button)];
      for(const input of inputs){
        input.setCustomValidity('');
        input.value='';
      }
      const checkpoint=studio.querySelector('[data-checkpoint]');
      if(all && checkpoint)checkpoint.checked=false;
      inputs[0].dispatchEvent(new Event('input',{bubbles:true}));
      if(!all)inputs[0].focus({preventScroll:true});
    });
  }

  function showControl(input,field,defaults,automatic){
    const {key,fallback}=field;
    const custom=input.value!=='';
    const group=input.closest('.durationControl');
    const auto=key==='travelMs' && defaults[key]===undefined;
    const inherited=auto?automatic:phaseDuration(defaults[key] ?? fallback);
    input.dataset.inheritedMs=inherited;
    input.placeholder=format(inherited);
    const ms=custom?Math.round(input.valueAsNumber*1000):inherited;
    const source=custom?'Custom':auto?'Automatic':defaults[key]!==undefined?'Scenario default':'Built-in';
    const state=group.querySelector('.durationState');
    state.textContent=input.validity.stepMismatch?'Use 0.1 s steps':!input.validity.valid?'Invalid time':ms===0?'Off · '+source:source;
    state.title=auto && !custom?'Based on path length at 1× · '+seconds(automatic):state.textContent;
    group.dataset.override=String(custom);
    group.querySelector('[data-reset-duration]').disabled=!custom && input.validity.valid;
    group.querySelector('[data-nudge="-1"]').disabled=ms<=Number(input.min)*1000;
    group.querySelector('[data-nudge="1"]').disabled=ms>=600000;
  }

  // Geometry is drawn by the app's SVG shape renderer. Keep the miniature's
  // labels independent of the canvas zoom and the document's font size.
  function node(host,component,shape){
    if(!component){
      const generic=document.createElement('span');
      generic.textContent=host.classList.contains('timingSource')?'Source':'Target';
      host.prepend(generic);
      return;
    }
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 160 88');
    svg.setAttribute('aria-hidden','true');
    const small=['actor','umlPort','providedInterface','requiredInterface'].includes(component.shape);
    const copy={...component,x:5,y:5,width:150,height:78,borderWidth:Math.min(4,component.borderWidth ?? 2)};
    if(small){
      copy.width=component.shape==='actor'?62:32;
      copy.height=component.shape==='actor'?78:32;
      copy.x=80-copy.width/2;
      copy.y=44-copy.height/2;
    }
    svg.append(shape(copy));
    host.prepend(svg);
    const label=document.createElement('span');
    label.textContent=host.title=component.name || 'Component';
    const external=small || ['triangle','diamond','cloud','package','umlComponent','umlArtifact'].includes(component.shape);
    if(external)host.classList.add('externalLabel');
    else label.style.color=component.textColor || '#233751';
    host.append(label);
  }

  function createStudio(container,{flow,shape,source,target}={}){
    const studio=container.querySelector('.timingStudio');
    const find=selector=>studio.querySelector(selector);
    node(find('.timingSource'),source,shape);
    node(find('.timingTarget'),target,shape);
    bindControls(studio);
    const button=find('[data-preview-step]'),status=find('.timingStatus'),clock=find('.timingClock span');
    const playhead=find('.timingTrack i'),message=find('.timingMessage');
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const details=studio.closest('details');
    let cancel,entry,ownProcessing,hover,focus;
    const controls=fields.map(field=>({...field,
      input:find('[data-duration="'+field.key+'"]'),
      segment:find('.timingTrack [data-phase="'+field.phase+'"]')
    }));
    const boundaries=root.MessageFlowTimingBoundaries.bind(studio,controls,{flow,stop,format});

    function highlight(){
      studio.dataset.highlight=hover || focus || '';
    }
    for(const element of studio.querySelectorAll('[data-phase]')){
      const phase=element.dataset.phase;
      element.addEventListener('mouseenter',()=>{hover=phase;highlight();});
      element.addEventListener('mouseleave',()=>{hover=null;highlight();});
      element.addEventListener('focusin',()=>{focus=phase;highlight();});
      element.addEventListener('focusout',()=>{focus=null;highlight();});
    }
    function stop(complete=false){
      cancel?.();
      cancel=null;
      studio.dataset.playing='';
      studio.classList.toggle('atCheckpoint',complete && !!entry.checkpoint);
      playhead.hidden=true;
      studio.style.removeProperty('--token');
      studio.style.removeProperty('--work');
      button.innerHTML=icon('play')+(flow?'Preview step':'Preview');
      status.textContent=complete?(entry.checkpoint?'Presenter pause':'Finished'):'';
      if(entry)clock.textContent=format(entry.end-entry.start)+' s';
    }

    function draw(ms){
      const total=entry.end-entry.start;
      const time=entry.start+ms;
      const active=controls.find(({phase})=>entry[phase] && time<entry[phase].end);
      if(!active)return;
      const phase=entry[active.phase],sample=engine.sample(phase,time);
      const visuals=engine.visuals(sample,reduced.matches);
      const waiting=active.phase==='processing' && time-phase.start>=ownProcessing;
      const state=waiting?'waiting':active.phase;
      if(studio.dataset.playing!==state){
        studio.dataset.playing=state;
        status.textContent=waiting?'Waiting for group':active.label;
      }
      const elapsed=Math.floor(ms/100)/10;
      const counter=elapsed.toFixed(1)+' / '+format(total)+' s';
      if(clock.textContent!==counter)clock.textContent=counter;
      if(!reduced.matches)playhead.style.left=100*ms/total+'%';
      studio.style.setProperty('--token',100*visuals.travel+'%');
      if(active.phase==='processing'){
        const ratio=ownProcessing ? (time-phase.start)/ownProcessing : 1;
        studio.style.setProperty('--work',reduced.matches ? .5:Math.min(1,ratio));
      }
    }
    button.onclick=()=>{
      if(cancel)return stop();
      if(!validate(container))return;
      studio.classList.remove('atCheckpoint');
      button.innerHTML=icon('stop')+'Stop preview';
      playhead.hidden=reduced.matches;
      draw(0);
      cancel=root.MessageFlowPlayback.playPreview({start:0,duration:entry.end-entry.start,
        draw,done:()=>stop(true)});
    };
    if(details)details.addEventListener('toggle',()=>{
      if(!details.open)stop();
      else if(details.isConnected)details.scrollIntoView({block:'nearest'});
    });

    function update(info,defaults={}){
      entry=info.entry;
      stop();
      button.disabled=!!find('[data-duration]:invalid');
      ownProcessing=flow ? phaseDuration(flow.animationTiming?.processingMs ?? defaults.processingMs ?? motion.timing.processing) :
        entry.processing?.duration || 0;
      message.textContent=message.title=flow?.messageText || 'Message';
      if(details)details.querySelector('[data-step-estimate]').textContent=info.text;
      find('.timingReadout').textContent=info.note;
      const hint=find('.timingGroupHint');
      hint.hidden=!info.parallel;
      hint.textContent=info.parallel?'Shared timing for '+entry.flows.length+' messages. Processing finishes individually.':'';
      const automatic=info.automatic;
      for(const field of controls){
        const {phase,input,segment,label}=field;
        showControl(input,field,defaults,automatic);
        const length=entry[phase]?.duration || 0;
        segment.hidden=!length;
        segment.style.flexGrow=length;
        const caption=label+' · '+format(length)+' s';
        segment.title=caption;
        segment.setAttribute('aria-label',caption);
        segment.dataset.label=label;
        segment.dataset.time=format(length)+' s';
      }
      boundaries.update(entry,defaults,button.disabled);
    }
    return {stop(){boundaries.dispose();stop();},update};
  }

  // Keep the full scenario estimate across selection changes and playback
  // transitions. Timing objects and cached paths are replaced on edits.
  function createEstimator(geometry){
    let previous=[],result;
    return (groups,preferences)=>{
      const inputs=[groups,preferences.animationSpeed,preferences.timingDefaults,preferences.showProcessingActionInPresentation];
      for(const group of groups){
        for(const flow of group)inputs.push(flow.animationTiming,geometry(flow));
      }
      if(inputs.length!==previous.length || inputs.some((value,i)=>value!==previous[i])){
        result=estimate(groups,preferences,geometry);
        previous=inputs;
      }
      return result;
    };
  }
  function estimate(groups,preferences,geometry){
    const {animationSpeed:speed,timingDefaults:defaults,showProcessingActionInPresentation:show}=preferences;
    const lengthOf=flow=>{
      const path=geometry(flow);
      return path && root.MessageFlowTransferLayout.original(path).baseLength;
    };
    const plan=engine.build(groups,{speed,defaults,processing:true,lengthOf});
    let presentation=0;
    const byId=new Map();
    for(const entry of plan.entries){
      const ms=entry.end-entry.start;
      const projected=ms-(show?0:entry.processing?.duration || 0);
      presentation+=projected;
      const label=entry.flows.length>1?'Group':'Step';
      const text=duration(ms,entry.checkpoint);
      const note=label+' · Editor '+text+' · Presentation '+duration(projected,entry.checkpoint);
      const info={text,note,parallel:entry.flows.length>1,entry,
        get automatic(){return motion.transferDuration(motion.durationForAnimationSpeed(speed),entry.flows.map(lengthOf));}};
      for(const flow of entry.flows)byId.set(flow.id,info);
    }
    const pauses=plan.checkpoints.length;
    let projectedPlan;
    return {byId,total:groups.length?duration(plan.duration,pauses):'',
      timeline(processing){
        if(processing)return plan;
        return projectedPlan??=engine.build(groups,{speed,defaults,processing:false,lengthOf});
      },
      title:'Estimated scenario duration · Editor '+seconds(plan.duration)+' · Presentation '+seconds(presentation)+
        (pauses?' · '+pauses+' presenter pause'+(pauses===1?'':'s')+' excluded':'')};
  }

  // The defaults dialog illustrates an ordinary connection in diagram time.
  function createDefaults(container,preferences){
    container.innerHTML=inputs(preferences.timingDefaults);
    const studio=createStudio(container);
    function refresh(){
      const defaults=read(container);
      const automatic=phaseDuration(motion.durationForAnimationSpeed(preferences.animationSpeed));
      const entry=engine.build([[{length:240}]],{speed:preferences.animationSpeed,defaults,processing:true}).entries[0];
      studio.update({entry,automatic,note:'Example at 1× · '+seconds(entry.end)}, {});
    }
    container.oninput=refresh;
    refresh();
    return studio;
  }

  function render(rows,plan){
    const total=document.getElementById('scenarioDuration');
    if(total.textContent!==plan.total)total.textContent=plan.total;
    if(total.title!==plan.title)total.title=plan.title;
    for(const row of rows){
      const field=row.querySelector('.stepDuration'),info=plan.byId.get(row.dataset.flowId);
      if(!field || !info)continue;
      if(field.textContent!==info.text)field.textContent=info.text;
      if(field.title!==info.note)field.title=info.note;
    }
  }
  root.MessageFlowStepTiming=Object.freeze({editor,read,validate,createEstimator,createStudio,createDefaults,render});
})(globalThis);
