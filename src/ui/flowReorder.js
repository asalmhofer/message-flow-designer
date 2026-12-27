/* Sort the visible units in the DOM. Only a valid drop changes the diagram. */
(function(root){
  'use strict';
  function create({list,commit,cancelled}){
    let drag=null,frame=null;
    const scroller=list.closest('.flowPanelBody');
    const rows=node=>node.matches('.flowItem')?[node]:[...node.querySelectorAll('.flowItem')];
    const order=()=>rows(list).map(c=>c.dataset.flowId);
    function start(){
      const box=drag.card.getBoundingClientRect();
      drag.started=true;
      drag.original=order();
      const ghost=drag.ghost=drag.card.cloneNode(true);
      ghost.classList.add('flowFloatingCard');
      ghost.classList.remove('selected');
      ghost.inert=true;
      ghost.setAttribute('aria-hidden','true');
      ghost.querySelectorAll('.flowInsert').forEach(button=>button.remove());
      rows(ghost).forEach(card=>card.removeAttribute('data-flow-id'));
      ghost.removeAttribute('data-group-id');
      ghost.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
      ghost.style.width=box.width+'px';
      document.body.appendChild(ghost);
      list.querySelectorAll('.flowInsert').forEach(button=>button.remove());
      // An expanded group can be edited one card at a time. Keep every other
      // group intact when dragging a header, and never split folded groups.
      if(!drag.group){
        list.querySelectorAll('.parallelGroup:not(.collapsed)').forEach(group=>group.replaceWith(...rows(group)));
      }
      drag.card.classList.add('flowDropSlot');
      list.classList.add('flowSorting');
      document.body.classList.add('sortingFlow');
      list.setPointerCapture(drag.pointerId);
      update();
      frame=requestAnimationFrame(scroll);
    }
    function renumber(unit,index){
      const cards=rows(unit);
      cards.forEach((card,i)=>{
        const n=index+i+1;
        card.querySelector('.seqBadge').textContent=n;
        const timing=card.querySelector('.flowTiming');
        if(timing)timing.textContent=(n===1?'First message':card.dataset.timing==='withPrevious'?'Together with previous':'After previous')+
          (card.classList.contains('hiddenConnector')?' · Connection hidden':'');
      });
      const range=unit.querySelector('.groupRange');
      if(range)range.textContent=(index+1)+'–'+(index+cards.length);
      return cards.length;
    }
    function update(){
      if(!drag?.started)return;
      const {card,ghost,x,y,dx,dy}=drag;
      ghost.style.left=(x-dx)+'px';
      ghost.style.top=(y-dy)+'px';
      const remaining=[...list.children].filter(c=>c!==card),top=list.getBoundingClientRect().top;
      const next=remaining.find(c=>y<top+c.offsetTop+c.offsetHeight/2) || null;
      if(card.nextElementSibling===next)return;
      const before=new Map(remaining.map(c=>[c,c.getBoundingClientRect().top]));
      list.insertBefore(card,next);
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)remaining.forEach(c=>{
        c.getAnimations().forEach(a=>a.cancel());
        const delta=before.get(c)-c.getBoundingClientRect().top;
        if(delta)c.animate([{transform:'translateY('+delta+'px)'},{transform:'translateY(0)'}],{duration:160,easing:'ease-out'});
      });
      let index=0;
      for(const unit of list.children){
        if(unit===card)renumber(ghost,index);
        index+=renumber(unit,index);
      }
    }
    function scroll(){
      if(!drag?.started)return;
      const b=scroller.getBoundingClientRect(),edge=48;
      if(drag.x>=b.left && drag.x<=b.right){
        const speed=drag.y<b.top+edge?-Math.min(14,(b.top+edge-drag.y)/3):drag.y>b.bottom-edge?Math.min(14,(drag.y-b.bottom+edge)/3):0;
        if(speed){scroller.scrollTop+=speed;update();}
      }
      frame=requestAnimationFrame(scroll);
    }
    function finish(cancel=false){
      if(!drag)return;
      const old=drag;
      drag=null;
      cancelAnimationFrame(frame);
      if(!old.started)return;
      const b=scroller.getBoundingClientRect();
      cancel ||= old.x<b.left || old.x>b.right || old.y<b.top || old.y>b.bottom;
      const ids=order();
      old.ghost.remove();
      old.card.classList.remove('flowDropSlot');
      list.classList.remove('flowSorting');
      document.body.classList.remove('sortingFlow');
      if(list.hasPointerCapture(old.pointerId))list.releasePointerCapture(old.pointerId);
      if(cancel || ids.every((id,i)=>old.original[i]===id))cancelled(old.id,cancel,old.group);
      else commit(ids,old.id,old.group);
    }
    list.addEventListener('pointerdown',e=>{
      const handle=e.target.closest('.flowDragHandle,.flowGroupGrip');
      if(!handle || handle.disabled || e.button!==0 || !e.isPrimary || drag)return;
      e.preventDefault();
      handle.focus({preventScroll:true});
      const group=handle.matches('.flowGroupGrip');
      const card=handle.closest(group?'.parallelGroup':'.flowItem'),b=card.getBoundingClientRect();
      drag={card,group,id:group?card.dataset.groupId:card.dataset.flowId,pointerId:e.pointerId,
        startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,dx:e.clientX-b.left,dy:e.clientY-b.top,started:false};
    });
    document.addEventListener('pointermove',e=>{
      if(!drag || e.pointerId!==drag.pointerId)return;
      if(!drag.card.isConnected)return finish(true);
      drag.x=e.clientX;drag.y=e.clientY;
      if(!drag.started && Math.hypot(drag.x-drag.startX,drag.y-drag.startY)>6)start();
      if(drag.started){e.preventDefault();update();}
    },{passive:false});
    document.addEventListener('pointerup',e=>{
      if(drag && e.pointerId===drag.pointerId){drag.x=e.clientX;drag.y=e.clientY;finish();}
    });
    document.addEventListener('pointercancel',()=>finish(true));
    list.addEventListener('lostpointercapture',()=>finish(true));
    document.addEventListener('keydown',e=>{
      if(!drag)return;
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();finish(true);}
      else if(drag.started){e.preventDefault();e.stopImmediatePropagation();}
    },true);
    window.addEventListener('blur',()=>finish(true));
    return {cancel:()=>finish(true),active:()=>!!drag?.started};
  }
  root.MessageFlowReorder=Object.freeze({create});
})(globalThis);
