/* One gesture keeps the same members and starting geometry, even as a package moves. */
(function(root){
  'use strict';
  const elements=root.MessageFlowElements;

  function begin(components,flows,ids,anchorId){
    const originals=components.filter(c=>ids.has(c.id)).map(c=>({c,x:c.x,y:c.y,attachment:c.attachment}));
    const byId=new Map(originals.map(o=>[o.c.id,o]));
    const anchor=originals.find(o=>o.c.id===anchorId&&!o.attachment) || originals.find(o=>!o.attachment);
    const bends=flows.filter(f=>f.controlPoint&&(ids.has(f.sourceComponentId)||ids.has(f.targetComponentId)))
      .map(flow=>({flow,point:flow.controlPoint,endpoint:byId.get(flow.sourceComponentId)||byId.get(flow.targetComponentId)}));
    const hasAttachments=originals.some(o=>o.attachment);
    const attached=originals.filter(o=>o.attachment&&!ids.has(o.c.ownerId))
      .map(o=>({...o,owner:components.find(c=>c.id===o.c.ownerId)}));

    function move(dx,dy,{snap,duplicate=false}={}){
      // Snap the dragged component once, preserving distances within the selection.
      if(snap&&anchor){
        dx=snap(anchor.x+dx,'x')-anchor.x;
        dy=snap(anchor.y+dy,'y')-anchor.y;
      }
      for(const {c,x,y,attachment} of originals){
        if(!attachment){c.x=x+dx;c.y=y+dy;}
      }
      for(const {c,x,y,owner,attachment} of attached){
        if(duplicate)continue; // Copied ports already have their new edge positions.
        if(snap){
          const {side,ratio}=elements.boundary(owner,{x:x+c.width/2+dx,y:y+c.height/2+dy});
          c.attachment={side,ratio};
        }else{
          // Keyboard movement slides a port or interface along its current edge.
          const horizontal=['top','bottom'].includes(attachment.side);
          const delta=horizontal?dx/owner.width:dy/owner.height;
          c.attachment={...attachment,ratio:Math.max(0,Math.min(1,attachment.ratio+delta))};
        }
      }
      if(hasAttachments)elements.sync(components);
      for(const {flow,point,endpoint} of bends){
        const {c,x,y}=endpoint;
        flow.controlPoint={x:point.x+(c.x-x),y:point.y+(c.y-y)};
      }
    }

    function cancel(){
      for(const {c,x,y,attachment} of originals){
        c.x=x;c.y=y;
        if(attachment)c.attachment=attachment;
      }
      for(const {flow,point} of bends)flow.controlPoint=point;
    }
    const changed=()=>originals.some(({c,x,y,attachment})=>c.x!==x||c.y!==y||c.attachment?.side!==attachment?.side);
    return {move,cancel,changed};
  }
  root.MessageFlowSelectionMove=Object.freeze({begin});
})(globalThis);
