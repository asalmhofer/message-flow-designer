/* Continuous inspector input previews one field. Commit the finished value
   before another command can change the selection or rebuild the inspector. */
(function(root){
  'use strict';
  const fields={
    propName:['name','rename component'],
    propDetails:['details','edit details'],
    propStereotype:['stereotype','edit stereotype'],
    propWidth:['width','resize component'],
    propHeight:['height','resize component'],
    propAttachmentRatio:['ratio','move attachment']
  };

  function create({panel,component,preview,commit,status,save}){
    let edit=null;

    function restore({model,key,original}){
      if(original===undefined)delete model[key];
      else model[key]=original;
    }

    function finish(cancel=false){
      if(!edit)return;
      const previous=edit;
      edit=null;
      const {input,model,key,original,label}=previous;
      if(cancel || (!input.value && input.type==='number') || !input.validity.valid){
        restore(previous);
        input.value=key==='ratio'?Math.round(original*100):original ?? '';
        preview();
      }else if(model[key]!==original)commit(label);
      status();
    }

    function input(event){
      const input=event.target,field=fields[input.id];
      if(!field)return;
      if(edit && edit.input!==input)finish();
      if(!edit){
        const [key,label]=field;
        const selected=component();
        if(!selected)return;
        const model=key==='ratio'?selected.attachment:selected;
        edit={input,model,key,label,original:model[key]};
        status();
      }
      const {key,model,original}=edit;
      if(input.type==='number'){
        if(!input.value || !input.validity.valid)restore(edit);
        else model[key]=key==='ratio'?input.valueAsNumber/100:input.valueAsNumber;
      }else if(!input.value && original===undefined)restore(edit);
      else model[key]=input.value;
      preview();
    }

    panel.addEventListener('input',input);
    for(const event of ['change','focusout']){
      panel.addEventListener(event,e=>{if(edit?.input===e.target)finish();});
    }
    panel.addEventListener('keydown',e=>{
      if(edit?.input!==e.target || e.isComposing)return;
      if(e.key==='Escape'){
        e.preventDefault();
        finish(true);
      }else if(e.key==='Enter' && e.target.tagName!=='TEXTAREA'){
        e.preventDefault();
        e.target.blur();
      }else if((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='s'){
        e.preventDefault();
        finish();
        save();
      }
    });
    return {finish,get active(){return !!edit;}};
  }
  root.MessageFlowPropertyEdits=Object.freeze({create});
})(globalThis);
