/* Edit two adjacent, visible phases on the popup's shared timeline. */
(function(root){
  'use strict';
  const {phaseDuration,timing:{step:tick}}=root.MessageFlowMotion;
  function phases(controls,entry,defaults,flow){
    const others=flow?entry.flows.filter(item=>item.id!==flow.id):[];
    return controls.filter(field=>!field.segment.hidden).map(field=>{
      const {key,phase,input,label,fallback}=field;
      const ms=entry[phase].duration;
      // Explicit travel replaces automatic or scenario travel for the whole
      // group. Other phases must still accommodate every other member.
      const inherited=key==='travelMs'?0:defaults[key] ?? fallback;
      const floor=phaseDuration(others.reduce((limit,item)=>Math.max(limit,item.animationTiming?.[key] ?? inherited),0));
      // The visible segment can be longer than the selected step's own
      // value. In that case dragging would jump over the difference.
      const own=flow?.animationTiming?.[key] ?? (key==='travelMs'?ms:inherited);
      const shorter=others.length>0 && phaseDuration(own)<ms;
      return {ms,input,label,handle:field.handle,shorter,minimum:Math.max(floor,tick),maximum:Number(input.max)*1000};
    });
  }

  function bind(studio,controls,{flow,stop,format}){
    const track=studio.querySelector('.timingTrack');
    const hint=studio.querySelector('.timingAdjustment');
    let drag,hover,focus,width=0;
    const fields=controls.map(field=>({...field}));
    const dividers=fields.slice(0,-1).map(field=>{
      const handle=document.createElement('span');
      field.handle=handle;
      handle.className='timingBoundary';
      handle.setAttribute('role','slider');
      handle.setAttribute('aria-orientation','horizontal');
      field.segment.after(handle);
      handle.addEventListener('pointerenter',()=>{hover=handle;describe();});
      handle.addEventListener('pointerleave',()=>{hover=null;describe();});
      handle.onfocus=()=>{focus=handle;describe();};
      handle.onblur=()=>{focus=null;cancel();describe();};
      handle.onkeydown=key;
      handle.onpointerdown=start;
      handle.onpointermove=move;
      handle.onpointerup=event=>{
        if(event.pointerId!==drag?.id)return;
        move(event);
        finish();
      };
      handle.onlostpointercapture=handle.onpointercancel=event=>{
        if(event.pointerId===drag?.id)cancel();
      };
      return handle;
    });

    function describe(){
      const handle=drag?.handle || hover || focus;
      hint.hidden=!handle || handle.hidden;
      if(!hint.hidden)hint.textContent=handle.tabIndex<0?handle.title:handle.getAttribute('aria-valuetext');
    }

    // Stagger close neighbours vertically so even a very short segment
    // has two separate pointer targets. The time positions stay exact.
    function layout(){
      const visible=dividers.filter(handle=>!handle.hidden);
      for(let i=0;i<visible.length;){
        let end=i+1;
        while(end<visible.length && (visible[end].position-visible[end-1].position)*width<20)end++;
        for(let j=i;j<end;j++){
          const handle=visible[j];
          handle.classList.toggle('compact',end-i>1);
          handle.style.setProperty('--offset',(j-(i+end-1)/2)*14+'px');
        }
        i=end;
      }
    }
    const resize=new ResizeObserver(([entry])=>{
      width=entry.contentRect.width;
      layout();
    });
    resize.observe(track);

    function update(entry,defaults,invalid){
      const active=phases(fields,entry,defaults,flow);
      const total=entry.end-entry.start;
      let offset=0;
      const visible=new Set(active.slice(0,-1).map(item=>item.handle));
      for(const handle of dividers)handle.hidden=invalid || !visible.has(handle);
      for(let i=0;i<active.length-1;i++){
        const left=active[i],right=active[i+1],handle=left.handle;
        offset+=left.ms;

        const min=-Math.min(left.ms-left.minimum,right.maximum-right.ms);
        const max=Math.min(right.ms-right.minimum,left.maximum-left.ms);
        const locked=left.shorter || right.shorter || min===max;
        handle.position=offset/total;
        handle.style.left=100*handle.position+'%';
        handle.tabIndex=locked?-1:0;
        handle.title=locked ? (entry.flows.length>1?'Limited by simultaneous messages':'Use the fields to adjust these phases') :
          'Drag or use arrow keys to shift time in 0.1 s steps';
        handle.setAttribute('aria-disabled',String(locked));
        handle.setAttribute('aria-label',left.label+' / '+right.label+' boundary');
        handle.setAttribute('aria-valuemin',(left.ms+(locked?0:min))/1000);
        handle.setAttribute('aria-valuemax',(left.ms+(locked?0:max))/1000);
        handle.setAttribute('aria-valuenow',left.ms/1000);
        handle.setAttribute('aria-valuetext',left.label+' '+format(left.ms)+' s · '+right.label+' '+format(right.ms)+' s');
        handle.range={left,right,min,max,total};
      }
      layout();
      describe();
    }

    // One bubbling input event refreshes both fields, the estimates and the
    // preview. Preserve blank (inherited) fields if the pointer returns home.
    function shift(pair,delta){
      const {left,right,min,max}=pair;
      delta=Math.max(min,Math.min(max,delta));
      if(delta===(pair.delta || 0))return;
      pair.delta=delta;
      left.input.value=delta?format(left.ms+delta):pair.originalLeft;
      right.input.value=delta?format(right.ms-delta):pair.originalRight;
      left.input.dispatchEvent(new Event('input',{bubbles:true}));
    }
    function key(event){
      if(event.key==='Escape' && drag){
        event.preventDefault();
        event.stopPropagation();
        cancel();
        return;
      }
      const handle=event.currentTarget;
      const {min,max}=handle.range;
      const delta={ArrowLeft:-tick,ArrowDown:-tick,ArrowRight:tick,ArrowUp:tick,Home:min,End:max}[event.key];
      if(typeof delta!=='number')return;
      event.preventDefault();
      event.stopPropagation();
      if(!drag && handle.tabIndex===0)shift(handle.range,delta);
    }
    function start(event){
      const handle=event.currentTarget;
      if(drag || handle.tabIndex<0 || !event.isPrimary || event.button!==0)return;
      event.preventDefault();
      stop();
      handle.focus({preventScroll:true});
      handle.setPointerCapture(event.pointerId);
      const {left,right}=handle.range;
      drag={...handle.range,handle,id:event.pointerId,x:event.clientX,width:track.getBoundingClientRect().width,
        originalLeft:left.input.value,originalRight:right.input.value};
      handle.classList.add('dragging');
      window.addEventListener('blur',cancel);
      describe();
    }
    function move(event){
      if(drag?.id!==event.pointerId)return;
      const distance=(event.clientX-drag.x)*drag.total/drag.width;
      shift(drag,Math.sign(distance)*tick*Math.round(Math.abs(distance)/tick));
    }
    function finish(){
      const {handle,id}=drag;
      drag=null;
      window.removeEventListener('blur',cancel);
      handle.classList.remove('dragging');
      if(handle.hasPointerCapture(id))handle.releasePointerCapture(id);
      describe();
    }
    function cancel(){
      if(!drag)return;
      const pair=drag;
      finish();
      shift(pair,0);
    }
    function dispose(){
      if(drag)finish();
      resize.disconnect();
    }
    return {update,dispose};
  }
  root.MessageFlowTimingBoundaries=Object.freeze({bind});
})(globalThis);
