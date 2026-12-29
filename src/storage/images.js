/* Portable diagrams carry complete data URLs. Only the IndexedDB envelope
   uses image IDs, so rendering and JSON round trips keep the original bytes. */
(function(root){
  'use strict';
  const largeImage=1024*1024;
  const encoder=new TextEncoder();
  const bytes=value=>encoder.encode(value).byteLength;
  const id=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');

  function format(size){
    if(size<1024)return size+' B';
    const unit=Math.min(3,Math.floor(Math.log(size)/Math.log(1024)));
    return Number((size/1024**unit).toFixed(1))+' '+['B','KiB','MiB','GiB'][unit];
  }

  function imageSize(url){
    const comma=url.indexOf(',');
    if(comma>=0 && /;base64$/i.test(url.slice(0,comma))){
      const padding=url.endsWith('==')?2:url.endsWith('=')?1:0;
      return Math.max(0,Math.floor((url.length-comma-1)*.75)-padding);
    }
    return bytes(url);
  }

  function pack(document,images){
    const data=root.MessageFlowDocuments.forStorage(document);
    const refs=root.MessageFlowDocuments.allSteps(data).map(flow=>{
      const url=flow.processingImageDataUrl;
      delete flow.processingImageDataUrl;
      if(!url)return null;
      if(!images.has(url))images.set(url,id());
      return images.get(url);
    });
    return {revision:id(),json:JSON.stringify(data),refs};
  }

  function unpack(record,assets){
    const data=JSON.parse(record.json);
    const steps=root.MessageFlowDocuments.allSteps(data);
    if(!Array.isArray(record.refs) || steps.length!==record.refs.length)
      throw new Error('The saved image list is incomplete.');
    steps.forEach((flow,i)=>{
      const ref=record.refs[i];
      if(ref!==null && !assets.get(ref))throw new Error('A saved processing image is missing.');
      flow.processingImageDataUrl=ref===null?'':assets.get(ref);
    });
    return root.MessageFlowDocuments.forStorage(data);
  }

  function retained(records,images,history){
    const keep=new Set();
    for(const record of records){
      if(!record)continue;
      if(!Array.isArray(record.refs))return null; // Never guess which damaged assets are safe to remove.
      for(const ref of record.refs)if(ref!==null)keep.add(ref);
    }
    for(const url of history)if(images.has(url))keep.add(images.get(url));
    return keep;
  }

  function usage(records,assets){
    const sizes=records.map(record=>record?bytes(JSON.stringify(record)):0);
    const refs=records[0]?.refs?.filter?.(Boolean) || [];
    const images=[...assets.values()].reduce((sum,url)=>sum+bytes(url),0);
    return {diagram:sizes[0] || 0,backup:sizes.slice(1).reduce((a,b)=>a+b,0),
      images,count:assets.size,uses:refs.length,unique:new Set(refs).size};
  }
  root.MessageFlowImages=Object.freeze({pack,unpack,retained,usage,format,bytes,imageSize,largeImage});
})(globalThis);
