/* Keyboard reference shared by both entry points. */
(function(root){
  'use strict';
  function create(button){
    const mod=/Mac|iPhone|iPad/.test(navigator.platform)?'Cmd':'Ctrl';
    document.getElementById('duplicateKey').textContent=mod+'+D';
    for(const [id,key] of [['cutBtn','X'],['copyBtn','C'],['pasteBtn','V']]){
      document.querySelector('#'+id+' kbd').textContent=mod+'+'+key;
    }
    const arrows='← ↑ ↓ →';
    const groups=[
      ['Selection',[
        ['Move selection by 1 px',arrows,'nudge components precision'],
        ['Move selection by 10 px','Shift+'+arrows,'nudge components faster'],
        ['Duplicate or repeat spacing',mod+'+D','copy offset'],
        ['Select all components',mod+'+A'],
        ['Toggle selection',mod+'+Click','multi select shift click'],
        ['Drag a copy',mod+'+Drag','duplicate'],
        ['Bypass snapping while moving or resizing','Alt+Drag','option smart guides grid']
      ]],
      ['Editing',[
        ['Undo',mod+'+Z'],['Redo',mod==='Cmd'?'Cmd+Shift+Z':'Ctrl+Y'],
        ...(mod==='Ctrl'?[['Redo (alternate)','Ctrl+Shift+Z']]:[]),
        ['Copy formatting',mod+'+Shift+C','appearance format painter'],
        ['Paste formatting',mod+'+Shift+V','appearance format painter'],
        ['Stop the format painter','Esc','escape brush'],
        ['Copy',mod+'+C'],['Cut',mod+'+X'],['Paste',mod+'+V'],
        ['Delete selection','Delete','backspace remove'],
        ['Save on this device',mod+'+S','local'],
        ['Cancel a move or placement','Esc','escape']
      ]],
      ['Canvas and flow',[
        ['Pan the canvas','Space+Drag'],
        ['Zoom in',mod+'++'],['Zoom out',mod+'+−'],['Reset zoom',mod+'+0'],
        ['Move placement preview',arrows],['Place component','Enter'],
        ['Show ports on a focused component','Enter','connect'],
        ['Move focused label by 5 px',arrows,'nudge message'],
        ['Move focused label by 20 px','Shift+'+arrows,'nudge message'],
        ['Rename focused label','Enter','edit message'],
        ['Reorder step from its grip','Alt+↑ ↓','move flow'],
        ['Move a simultaneous group from its grip','Alt+↑ ↓','reorder together flow']
      ]],
      ['Presentation',[
        ['Previous or next message','← →','step navigation'],
        ['Play, pause or resume','Space','playback'],
        ['Exit full screen or presentation','Esc','escape']
      ]],
      ['Help',[['Keyboard shortcuts','?','reference']]]
    ];
    const dialog=document.createElement('dialog');
    dialog.className='shortcutsDialog';
    dialog.setAttribute('aria-labelledby','shortcutsTitle');
    const icon=root.MessageFlowIcons.svg;
    dialog.innerHTML=`
      <header><h2 id="shortcutsTitle">${icon('keyboard')} Keyboard shortcuts</h2>
      <button type="button" aria-label="Close keyboard shortcuts">${icon('close')}</button></header>
      <label class="shortcutSearch">${icon('search')}<input type="search" autofocus
        aria-label="Search shortcuts" placeholder="Search by action or key" autocomplete="off"></label>
      <div class="shortcutResults" role="region" aria-label="Shortcuts" tabindex="0"></div>
      <footer><span role="status"></span><span><kbd>Esc</kbd> Close</span></footer>`;
    document.body.appendChild(dialog);
    const input=dialog.querySelector('input'), results=dialog.querySelector('.shortcutResults');
    let previousFocus;
    const normalize=value=>value.toLowerCase().replace(/command|cmd|control/g,'ctrl').replace(/−/g,'-');
    function render(){
      const query=normalize(input.value).trim().replace(/\s*\+\s*/g,'+');
      const words=query.split(/\s+/);
      const exact=query.includes('+') && groups.some(([,rows])=>rows.some(([,keys])=>normalize(keys)===query));
      let count=0;
      results.innerHTML=groups.map(([title,rows])=>{
        const matches=rows.filter(([label,keys,aliases=''])=>{
          if(exact)return normalize(keys)===query;
          const directions=keys.replace(/←/g,'left').replace(/→/g,'right').replace(/↑/g,'up').replace(/↓/g,'down');
          const search=normalize([title,label,keys,aliases,directions!==keys?'arrow keys '+directions:''].join(' '));
          return words.every(word=>search.includes(word));
        });
        if(!matches.length)return '';
        count+=matches.length;
        return '<section><h3>'+title+'</h3><ul>'+matches.map(([label,keys])=>{
          const caps=keys.split(/\+(?!$)/).map(key=>'<kbd>'+key+'</kbd>').join('<span>+</span>');
          return '<li><span>'+label+'</span><span class="shortcutKeys">'+caps+'</span></li>';
        }).join('')+'</ul></section>';
      }).join('')||'<p class="shortcutEmpty"><strong>No matching shortcuts</strong>Try an action like “move” or a key like “Shift”.</p>';
      dialog.querySelector('[role="status"]').textContent=count+(count===1?' shortcut':' shortcuts');
      results.scrollTop=0;
    }
    function open(){
      previousFocus=document.activeElement?.closest('details')?.querySelector('summary')||document.activeElement;
      document.querySelectorAll('.menuGroup[open]').forEach(menu=>menu.open=false);
      input.value='';
      render();
      dialog.showModal();
      input.focus();
    }
    input.addEventListener('input',render);
    dialog.querySelector('button').addEventListener('click',()=>dialog.close());
    dialog.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Escape'){e.preventDefault();dialog.close();}
    });
    dialog.addEventListener('close',()=>previousFocus?.focus({preventScroll:true}));
    button.addEventListener('click',open);
    return {open,isOpen:()=>dialog.open};
  }
  root.MessageFlowShortcuts=Object.freeze({create});
})(globalThis);
