/* Link a card or timeline button to its progress controls once. Only the
   active group's meters participate in the requestAnimationFrame loop. */
(function(root){
  'use strict';
  function create(timeline){
    let activeMeters=[],buttons=[],previous=[];
    const meters=new WeakMap();

    function renderTimeline(groups,index,html){
      const inputs=[groups];
      for(const group of groups)for(const flow of group.flows)inputs.push(flow.messageText);
      if(inputs.length!==previous.length || inputs.some((value,i)=>previous[i]!==value)){
        const focused=document.activeElement?.dataset.presentationGroup;
        timeline.innerHTML=groups.map(html).join('');
        buttons=Array.from(timeline.children);
        previous=inputs;
        if(focused!==undefined)buttons[Number(focused)]?.focus({preventScroll:true});
      }
      buttons.forEach((button,i)=>{
        const value=i===index?'step':'false';
        if(button.getAttribute('aria-current')!==value)button.setAttribute('aria-current',value);
      });
    }

    function setValue(entry,value){
      if(entry.value===value)return;
      entry.value=value;
      entry.node.style.setProperty('--step-progress',value);
      const percent=Math.round(value*100);
      if(entry.percent!==percent)entry.meter.setAttribute('aria-valuenow',percent);
      entry.percent=percent;
    }

    function render({rows,groups,animation,active,progress}){
      activeMeters=[];
      const phase=animation.phase;
      const status=animation.manualWaiting?'Completed':({transfer:'Sending',arrived:'Received',processing:'Processing'})[phase];
      function update(node,done,playing){
        let entry=meters.get(node);
        if(!entry){
          const caption=node.querySelector('.flowTiming');
          entry={node,caption,timing:caption?.textContent,mark:node.querySelector('.stepCompletion'),meter:node.querySelector('.stepProgress')};
          meters.set(node,entry);
        }
        playing=playing && animation.running && !done;
        const state=done?'completed':playing?phase:'idle';
        const label=done?'Completed':playing?(animation.paused?'Paused · ':'')+status:'';
        if(entry.state!==state || entry.label!==label){
          entry.state=state;
          entry.label=label;
          node.dataset.playbackState=state;
          entry.mark.hidden=!done;
          entry.meter.setAttribute('aria-label',label || 'Not played');
          if(entry.caption)entry.caption.textContent=label || entry.timing;
        }
        setValue(entry,done?1:playing?progress:0);
        if(playing)activeMeters.push(entry);
      }
      for(const node of rows){
        const id=node.dataset.flowId;
        update(node,animation.completed.has(id),active.has(id));
      }
      buttons.forEach((button,i)=>{
        const group=groups[i];
        if(group)update(button,group.ids.every(id=>animation.completed.has(id)),i===animation.index);
      });
    }

    function frame(progress){
      for(const meter of activeMeters)setValue(meter,progress);
    }

    return {renderTimeline,render,frame};
  }
  root.MessageFlowProgress=Object.freeze({create});
})(globalThis);
