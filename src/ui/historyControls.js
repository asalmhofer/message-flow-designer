/* Keep stable accessible names on the toolbar and show the pending operation
   in its tooltip and in the two Edit menu commands. */
(function(root){
  'use strict';
  function create({history,undo,redo}){
    const mac=/Mac|iPhone|iPad/.test(navigator.platform);
    function control(action,shortcut,command){
      const id=action.toLowerCase();
      const tool=document.getElementById(id+'Btn');
      const menu=document.getElementById(id+'MenuBtn');
      const label=menu.querySelector('.historyLabel');
      menu.querySelector('kbd').textContent=shortcut;
      tool.addEventListener('click',command);
      menu.addEventListener('click',()=>{
        command();
        const edit=document.getElementById('editMenu');
        edit.open=false;
        edit.querySelector('summary').focus({preventScroll:true});
      });
      return operation=>{
        const text=operation?action+' '+operation:action;
        if(label.textContent!==text)label.textContent=text;
        tool.title=menu.title=text+' ('+shortcut+')';
        tool.disabled=menu.disabled=!operation;
        if(operation)tool.setAttribute('aria-description',operation);
        else tool.removeAttribute('aria-description');
      };
    }
    const back=control('Undo',mac?'Cmd+Z':'Ctrl+Z',undo);
    const forward=control('Redo',mac?'Cmd+Shift+Z':'Ctrl+Y',redo);
    return ()=>{back(history.undoLabel);forward(history.redoLabel);};
  }
  root.MessageFlowHistoryControls=Object.freeze({create});
})(globalThis);
