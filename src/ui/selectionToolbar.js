/* HTML controls stay screen-sized while the SVG diagram pans and zooms. */
(function(root){
  'use strict';
  const icon=root.MessageFlowIcons.svg;
  const colours={fill:['fillColor','fillOpacity'],border:['borderColor','borderOpacity'],line:['color','opacity'],text:['textColor','textOpacity']};
  const separator='<span class="toolSeparator" aria-hidden="true"></span>';
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  function button(action,symbol,label,options=''){
    const title=action==='paint'?'Format painter · Double-click to keep painting':label;
    return `<button type="button" data-tool="${action}" aria-label="${label}" title="${title}" ${options}>${icon(symbol)}${colours[action]?'<span class="toolSwatch"></span>':''}</button>`;
  }
  function popup(action,symbol,label){
    return button(action,symbol,label,'aria-controls="selectionPopover" aria-expanded="false"');
  }
  function tools({kind,connectable,hidden,step}){
    const multi=kind==='multi',flow=kind==='connection';
    const painter=button('paint','paint','Format painter','aria-pressed="false"');
    const more=popup('more','more','More actions');
    const text=button('text','text','Change text colour','aria-haspopup="dialog"');
    if(flow)return (hidden?`<span class="toolStep">#${step}</span>`:'')+
      button('edit','pencil','Edit message')+separator+button('line','lineColour','Change line colour','aria-haspopup="dialog"')+
      popup('style','lineStyle','Line style and width')+painter+separator+
      button('visibility',hidden?'eyeOff':'eye',hidden?'Show connection':'Hide connection')+
      button('delete','trash','Delete connection')+more;
    const actions=multi ? popup('align','alignLeft','Align components')+popup('distribute','gapX','Distribute components')+
      popup('match','matchBoth','Match dimensions') : button('duplicate','copy','Duplicate component')+
      (connectable?button('connect','connect','Connect from selection'):'');
    return actions+separator+button('fill','fill','Change fill colour','aria-haspopup="dialog"')+
      button('border','border','Change border colour','aria-haspopup="dialog"')+(multi?text:'')+
      separator+(multi?'':painter)+more;
  }

  function create({bar,panel,canvas,appearance,layout,command}){
    let current=null,trigger=null;
    const visibleButtons=group=>Array.from(group.querySelectorAll('button:not(:disabled)'));
    function close(focus=false){
      if(!trigger)return;
      trigger.setAttribute('aria-expanded','false');
      if(focus)trigger.focus({preventScroll:true});
      trigger=null;panel.hidden=true;panel.replaceChildren();
    }
    function hide(){
      close();
      bar.hidden=true;
      current=null;
    }

    function positionPanel(){
      if(!trigger)return;
      const w=canvas.clientWidth,h=canvas.clientHeight;
      const above=bar.offsetTop-14,below=h-bar.offsetTop-bar.offsetHeight-14;
      const need=panel.scrollHeight+2;
      const barAbove=bar.offsetTop+bar.offsetHeight<=current.anchor.y;
      const up=(barAbove && above>=need) || (below<need && above>below);
      panel.style.maxHeight=Math.max(50,up?above:below)+'px';
      panel.style.left=clamp(bar.offsetLeft+trigger.offsetLeft+(trigger.offsetWidth-panel.offsetWidth)/2,7,w-panel.offsetWidth-7)+'px';
      panel.style.top=(up?bar.offsetTop-6-panel.offsetHeight:bar.offsetTop+bar.offsetHeight+6)+'px';
    }

    function position(){
      if(!current)return;
      const w=canvas.clientWidth,h=canvas.clientHeight;
      const {x,y,width,height}=current.anchor;
      if(x+width<0 || y+height<0 || x>w || y>h || w<80 || h<60){
        close();bar.hidden=true;return;
      }
      bar.hidden=false;
      const bw=bar.offsetWidth,bh=bar.offsetHeight;
      const gap=current.connectable && current.kind==='component'?44:current.kind==='multi'?23:15;
      const cx=x+(width-bw)/2,cy=y+(height-bh)/2;
      const above=y-gap-bh,below=y+height+gap;
      const candidates=[[cx,above],[cx,below],[x+width+gap,cy],[x-gap-bw,cy]];
      const origin=canvas.getBoundingClientRect();
      const obstacles=current.obstacles.slice();
      for(const el of document.querySelectorAll('#leftCreateToolbar,.canvasView,#selectionTools,#animationBar,#statusBar,#nameMessageAction')){
        const box=el.getBoundingClientRect();
        if(box.width)obstacles.push({x:box.left-origin.left,y:box.top-origin.top,width:box.width,height:box.height,control:true});
      }
      const conflicts=(left,top,box)=>left<box.x+box.width+5&&left+bw+5>box.x&&top<box.y+box.height+5&&top+bh+5>box.y;
      // Shift along a row to clear a nearby control or shape before covering
      // another target. Keep the centre of the selection under the toolbar.
      for(const row of [above,below]){
        for(const box of obstacles){
          if(!conflicts(clamp(cx,7,w-bw-7),row,box))continue;
          for(const shifted of [box.x+box.width+7,box.x-bw-7]){
            if(Math.abs(shifted-cx)<=bw/2)candidates.push([shifted,row]);
          }
        }
      }
      let best=Infinity;
      for(const [a,b] of candidates){
        const left=clamp(a,7,w-bw-7),top=clamp(b,7,h-bh-7);
        let score=conflicts(left,top,current.anchor)?1000:0;
        if(b===above||b===below){
          if(Math.abs(top-b)>1)score+=50;
          if(b===below)score+=2;
          score+=Math.abs(left-cx)/bw;
        }else score+=4;
        for(const box of obstacles)if(conflicts(left,top,box))score+=box.control?100:25;
        if(score<best){
          bar.style.left=Math.round(left)+'px';bar.style.top=Math.round(top)+'px';best=score;
        }
        if(!score)break;
      }
      positionPanel();
    }

    function render(model){
      if(!model){hide();return;}
      if(current?.key!==model.key){
        close();
        bar.innerHTML=tools(model);
        bar.dataset.kind=model.kind;
        bar.setAttribute('aria-label',({multi:'Multiple selection',component:'Component',connection:'Connection'})[model.kind]+' actions');
      }
      current=model;
      if(model.kind==='multi'){
        for(const button of bar.querySelectorAll('[data-tool="align"],[data-tool="match"],[data-tool="distribute"]')){
          button.disabled=model.count<(button.dataset.tool==='distribute'?3:2);
        }
      }
      const paint=bar.querySelector('[data-tool="paint"]');
      if(paint){
        paint.setAttribute('aria-pressed',String(!!model.painter));
        paint.classList.toggle('persistent',model.painter==='repeat');
      }
      for(const chip of bar.querySelectorAll('.toolSwatch')){
        const [key,alpha]=colours[chip.parentElement.dataset.tool];
        const colour=appearance.value(key),opacity=appearance.value(alpha);
        chip.classList.toggle('mixed',colour===null || opacity===null);
        chip.classList.toggle('empty',colour==='transparent');
        chip.style.backgroundColor=colour || '';
        chip.style.opacity=opacity ?? 1;
      }
      position();
    }

    function row(action,symbol,label,disabled=false){
      return `<button type="button" data-tool="${action}" ${disabled?'disabled':''}>${icon(symbol)}${label}</button>`;
    }
    function more(){
      const flow=current.kind==='connection',multi=current.kind==='multi';
      return (flow?row('resetLabel','reset','Reset label position',!current.labelMoved):
        multi?row('duplicate','copy','Duplicate selection'):row('rename','pencil','Rename component'))+
        (!multi?row('text','text','Change text colour')+row('copyFormat','paint','Copy formatting'):'')+
        row('pasteFormat','paint','Paste formatting',!current.canPaste)+
        (flow?'':'<hr>'+row('front','front','Bring to front')+row('back','back','Send to back')+
        '<hr>'+row('delete','trash',multi?'Delete selection':'Delete component'));
    }
    function lineOptions(){
      const choice=(action,v,label,sample='')=>`<button type="button" data-tool="${action}" data-value="${v}" aria-pressed="${appearance.value(action)===v}">${sample}${label}</button>`;
      return '<h3>Line style</h3><div class="strokeChoices">'+['solid','dashed','dotted','none'].map(s=>
        choice('lineStyle',s,s[0].toUpperCase()+s.slice(1),`<span class="borderSample ${s}"></span>`)).join('')+
        '</div><h3>Width (px)</h3><div class="strokeWidths">'+[.5,1,1.5,1.7,2,3,4,6].map(n=>choice('thickness',n,n)).join('')+'</div>';
    }
    function showPanel(button){
      if(trigger===button){close(true);return;}
      close();trigger=button;
      const action=button.dataset.tool;
      trigger.setAttribute('aria-expanded','true');
      panel.dataset.section=action;
      panel.setAttribute('aria-label',trigger.getAttribute('aria-label'));
      panel.innerHTML=action==='more'?more():action==='style'?lineOptions():layout(action);
      panel.hidden=false;
      positionPanel();
      (visibleButtons(panel)[0]||trigger).focus({preventScroll:true});
    }
    function click(event){
      const button=event.target.closest('button');
      if(!button || button.disabled || !current)return;
      if(button.hasAttribute('aria-expanded'))return showPanel(button);
      const action=button.dataset.tool;
      const anchor=trigger||button;
      close(true);
      if(colours[action]){
        appearance.show(anchor,...colours[action],button.getAttribute('aria-label')||button.textContent);
        return;
      }
      command(action || 'layout',button.dataset.value || button.dataset.layout,event.detail);
    }
    function keys(e){
      if(e.key==='Escape' && trigger){e.preventDefault();e.stopPropagation();close(true);return;}
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
      const list=visibleButtons(e.currentTarget);
      const delta=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1;
      const i=e.key==='Home'?0:e.key==='End'?list.length-1:(list.indexOf(e.target)+delta+list.length)%list.length;
      e.preventDefault();e.stopPropagation();list[i]?.focus();
    }
    for(const element of [bar,panel]){
      element.addEventListener('click',click);
      element.addEventListener('keydown',keys);
    }
    for(const event of ['pointerdown','focusin'])document.addEventListener(event,e=>{
      if(trigger && !panel.contains(e.target) && !bar.contains(e.target))close();
    },true);
    new ResizeObserver(position).observe(canvas);
    return {render,hide,close};
  }
  root.MessageFlowSelectionToolbar=Object.freeze({create});
})(globalThis);
