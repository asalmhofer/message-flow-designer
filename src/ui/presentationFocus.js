/* Presentation toolbar focus picker and mode-specific controls. */
(function(root){
  'use strict';
  const focus=root.MessageFlowPresentationFocus;
  const hints={
    overview:'Keep the entire diagram in view.',
    spotlight:'Outline the active senders and receivers.',
    reveal:'Reveal participants as the flow progresses.',
    trace:'Keep completed connections visible in teal.',
    follow:'Frame and outline the active participants.'
  };
  function create(change){
    const $=id=>document.getElementById(id);
    const mode=$('focusMode');
    let lastValue,lastInactive,lastReduced,current;
    for(const [key,{label}] of Object.entries(focus.modes)){
      const option=document.createElement('label');
      const input=document.createElement('input');
      input.type='radio';
      input.name='presentationFocus';
      input.value=key;
      input.onchange=()=>change(key);
      option.title=hints[key];
      option.append(input,label);
      mode.append(option);
    }
    $('focusInactive').onchange=event=>change(current.mode,{inactive:event.target.checked});
    const radios=$('focusCamera').querySelectorAll('input[type=radio]');
    for(const node of radios)node.onchange=()=>change(current.mode,{[node.name]:node.value});

    function percent(id,field,factor=1){
      const slider=$(id),number=$(id+'Value');
      const min=Number(slider.min),max=Number(slider.max);
      function set(value){
        slider.value=value;
        slider.setAttribute('aria-valuetext',value+'%');
        slider.style.setProperty('--fill',(value-min)*100/(max-min)+'%');
        if(number.valueAsNumber!==value)number.value=value;
      }
      function preview(value){
        if(value!==Math.round(current[field]*factor))change(current.mode,{[field]:value/factor},true);
      }
      slider.oninput=()=>preview(slider.valueAsNumber);
      // Allow an empty field or partial number while typing. Only valid
      // whole percentages reach the diagram or the autosave queue.
      number.oninput=()=>{
        if(number.validity.valid && number.value!=='')preview(number.valueAsNumber);
      };
      number.onblur=()=>{
        if(number.value!=='')preview(Math.min(max,Math.max(min,Math.round(number.valueAsNumber))));
        set(Math.round(current[field]*factor));
      };
      number.onkeydown=event=>{
        if(event.key==='Enter'){event.preventDefault();number.blur();}
      };
      return ()=>set(Math.round(current[field]*factor));
    }
    const zoom=percent('focusMaxZoom','maxZoom',100),background=percent('focusBackground','background');
    function render(settings,reduced){
      const {presentationFocus:value,showInactiveConnectionsInPresentation:inactive}=settings;
      if(current && value===lastValue && inactive===lastInactive && reduced===lastReduced)return;
      lastValue=value;
      lastInactive=inactive;
      lastReduced=reduced;
      current=focus.resolve(settings);
      const name=current.mode,definition=focus.modes[name];
      for(const input of mode.querySelectorAll('input'))input.checked=input.value===name;
      const label=definition?.label || 'Saved effects';
      $('focusSummary').textContent=label;
      $('openFocus').title='Presentation focus · '+label;
      $('openFocus').setAttribute('aria-label',$('openFocus').title);
      $('focusHint').textContent=hints[name] || 'This diagram uses a combination of earlier effects. Choose a mode to replace it.';
      $('focusCamera').hidden=name!=='follow';
      $('focusAppearance').hidden=!definition;
      if(!definition)return;
      const {options}=definition;
      $('focusBackgroundField').hidden=!Object.hasOwn(options,'background');
      $('focusInactive').parentElement.hidden=!Object.hasOwn(options,'inactive');
      $('focusInactive').checked=current.inactive;
      $('focusInactiveLabel').textContent=focus.connectionLabel(name);
      zoom();
      background();
      for(const node of radios){
        const selected=reduced && node.name==='movement'?'instant':current[node.name];
        node.checked=node.value===selected;
      }
      $('focusMovement').disabled=reduced;
      $('focusCameraHint').textContent=reduced?'Reduced motion uses instant framing.':
        'Pan or zoom to pause. Select Follow to resume.';
    }
    return {render};
  }
  root.MessageFlowFocusControls=Object.freeze({create});
})(globalThis);
