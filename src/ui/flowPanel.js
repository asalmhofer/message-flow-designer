/* Flow view preferences, filtering and collapsed groups stay outside the diagram. */
(function(root){
  'use strict';
  const icon=root.MessageFlowIcons.svg;
  const preference='message-flow-step-view';
  function create({pane,escape,refresh,insert}){
    const find=id=>pane.querySelector('#'+id);
    const list=find('flowList'),search=find('flowSearch');
    const views=pane.querySelectorAll('[data-flow-view]');
    const collapsed=new Set(),filteredCollapsed=new Set();
    let compact=false,partial=false,filtered=false;
    try{compact=localStorage.getItem(preference)==='compact';}catch{ /* Optional preference. */ }

    function changed(){
      filteredCollapsed.clear();
      list.parentElement.scrollTop=0;
      refresh();
    }
    search.addEventListener('input',changed);
    find('clearFlowSearch').addEventListener('click',()=>{search.value='';changed();search.focus();});
    views.forEach(button=>button.addEventListener('click',()=>{
      compact=button.dataset.flowView==='compact';
      try{localStorage.setItem(preference,button.dataset.flowView);}catch{ /* Optional preference. */ }
      refresh();
      list.querySelector('.flowItem.selected')?.scrollIntoView({block:'nearest'});
    }));
    find('addStepBtn').addEventListener('click',()=>insert(null));
    list.addEventListener('click',e=>{
      const slot=e.target.closest('[data-insert-after]');
      if(slot)return insert(slot.dataset.insertAfter);
      const toggle=e.target.closest('[data-action="toggle-group"]');
      if(!toggle)return;
      const key=toggle.closest('.parallelGroup').dataset.groupId;
      const set=filtered?filteredCollapsed:collapsed;
      if(set.has(key))set.delete(key);
      else set.add(key);
      refresh();
    });

    function slot(flow){
      if(partial)return '';
      const label='Insert step after step '+flow.sequenceNumber;
      return `<button type="button" class="flowInsert" data-insert-after="${escape(flow.id)}" aria-label="${label}" title="${label}">${icon('plus')}</button>`;
    }
    function groupHtml({group,visible},row,active,selected){
      const first=group[0],last=group.at(-1);
      const key=first.id,folded=(filtered?filteredCollapsed:collapsed).has(key);
      const range=first.sequenceNumber+'–'+last.sequenceNumber;
      const count=visible.length===group.length?group.length:visible.length+' of '+group.length;
      const toggle=(folded?'Expand':'Collapse')+' simultaneous steps '+range;
      const names=visible.map(f=>f.messageText || 'Message').join(' · ');
      const moving=partial?'Clear search to reorder':'Drag group or use Alt + ↑ / ↓';
      const activeGroup=visible.some(f=>active.has(f.id));
      return `<div class="parallelGroup${folded?' collapsed':''}" data-group-id="${escape(key)}" role="group" aria-label="${group.length} simultaneous messages">
        <div class="parallelLabel">
          <button type="button" class="flowGroupGrip" data-action="drag-group" aria-label="Reorder group ${range}" title="${moving}" ${partial?'disabled':''}>${icon('grip')}</button>
          <button type="button" class="flowGroupToggle" data-action="toggle-group" aria-expanded="${!folded}" aria-label="${toggle}" title="${toggle}">
            <span class="groupRange">${range}</span><span>${count} together</span>${icon(folded?'next':'down')}
          </button>
        </div>
        ${folded?`<div class="foldedSummary${activeGroup?' playing':''}${visible.some(f=>f.id===selected)?' selected':''}" title="${escape(names)}">${escape(names)}</div>`:''}
        ${visible.map((flow,i)=>row(flow)+(i<visible.length-1?slot(flow):'')).join('')}
      </div>`;
    }
    function render({components,groups,active,selected,canAdd,item}){
      const model=root.MessageFlowPanelSteps.project(groups,components,search.value);
      partial=model.partial;
      filtered=model.filtered;
      const {matched,total,results}=model;
      find('flowTools').hidden=!total && !filtered;
      find('addStepBtn').disabled=!canAdd;
      views.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.flowView===(compact?'compact':'detailed'))));
      find('flowSearchStatus').hidden=!filtered;
      const result=matched+' of '+total+' steps'+(partial?' · Reordering off':'');
      if(find('flowResults').textContent!==result)find('flowResults').textContent=result;
      const focused=document.activeElement;
      const action=focused?.dataset.action;
      const groupKey=focused?.closest('.parallelGroup')?.dataset.groupId;
      const rowKey=focused?.closest('.flowItem')?.dataset.flowId;
      const row=f=>item(f,{compact,partial});
      list.classList.toggle('compactList',compact);
      if(!matched){
        list.innerHTML=filtered?'<div class="flowEmpty"><strong>No matching steps</strong>Try another search or clear the search box.</div>':
          '<div class="flowEmpty"><strong>Build your flow</strong>Connect components on the canvas or use Add step to choose the source and destination.</div>';
      }else{
        list.innerHTML=results.map(({group,visible},i)=>{
          const html=group.length>1?groupHtml({group,visible},row,active,selected):row(visible[0]);
          return html+(i<results.length-1?slot(group.at(-1)):'');
        }).join('');
      }
      if(action && (rowKey || groupKey)){
        const container=rowKey?findRow(rowKey):findGroup(groupKey);
        [...container?.querySelectorAll('[data-action]') || []].find(b=>b.dataset.action===action)?.focus({preventScroll:true});
      }
    }
    const findRow=id=>[...list.querySelectorAll('.flowItem')].find(row=>row.dataset.flowId===id);
    const findGroup=id=>[...list.querySelectorAll('.parallelGroup')].find(group=>group.dataset.groupId===id);
    function reveal(id){
      const group=findRow(id)?.closest('.parallelGroup.collapsed');
      if(group){
        (filtered?filteredCollapsed:collapsed).delete(group.dataset.groupId);
        refresh();
      }
      const row=findRow(id);
      row?.scrollIntoView({block:'nearest'});
      return row;
    }
    function newDiagram(){
      search.value='';filteredCollapsed.clear();collapsed.clear();list.parentElement.scrollTop=0;
    }
    return {render,newDiagram,reveal,findGroup,findRow,locked:()=>partial};
  }
  root.MessageFlowPanel=Object.freeze({create});
})(globalThis);
