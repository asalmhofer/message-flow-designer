/* Only resolved appearance values travel between objects. A copied format
   contains no reference to either the document or the object clipboard. */
(function(root){
  'use strict';
  const elements=root.MessageFlowElements;
  function componentAppearance(c){
    const attached=elements.attached(c.shape),isText=c.shape === 'text',isPackage=c.shape==='package';
    const detailed=c.shape.startsWith('uml') || attached || isPackage || c.stereotype || c.details;
    // Resolve omitted legacy values so copying or inheriting a style preserves its rendered appearance.
    return {
      fillColor:c.fillColor || (isText?'transparent':'#ffffff'),fillOpacity:c.fillOpacity ?? (isPackage?.38:1),
      borderColor:c.borderColor || (isText?'transparent':'#334155'),borderWidth:c.borderWidth ?? (isText?0:2),
      borderStyle:c.borderStyle || 'solid',borderOpacity:c.borderOpacity ?? 1,
      textColor:c.textColor || (detailed?'#202b3c':'#0f172a'),textOpacity:c.textOpacity ?? 1,
      fontSize:c.fontSize ?? (isText?18:isPackage?13:attached?12:14),fontWeight:c.fontWeight ?? (attached?500:600),
      textAlign:c.textAlign || (isPackage?'left':c.shape==='umlPort'&&c.attachment?.side==='left'?'right':c.shape==='umlPort'&&c.attachment?.side==='right'?'left':'center')
    };
  }

  function connectionAppearance(flow){
    const s=flow.style || {};
    return {
      color:s.color || '#475569',opacity:s.opacity ?? 1,thickness:s.thickness ?? 1.7,
      lineStyle:s.lineStyle || 'solid',textColor:s.textColor || '#1e293b',textOpacity:s.textOpacity ?? 1
    };
  }

  function copy(component,flow){
    if(component)return {kind:'component',values:componentAppearance(component)};
    if(flow)return {kind:'connection',values:connectionAppearance(flow)};
    return null;
  }

  function apply(format,components,flow){
    if(!format)return false;
    const connection=format.kind==='connection';
    const targets=connection?(flow?[flow]:[]):components;
    let changed=false;
    for(const target of targets){
      const current=connection?connectionAppearance(target):componentAppearance(target);
      if(Object.keys(current).every(key=>current[key]===format.values[key]))continue;
      if(connection)Object.assign(target.style ||= {},format.values);
      else Object.assign(target,format.values);
      changed=true;
    }
    return changed;
  }
  root.MessageFlowFormatting=Object.freeze({componentAppearance,connectionAppearance,copy,apply});
})(globalThis);
