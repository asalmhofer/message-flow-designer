/* Every writer reads the revision and rotates recovery copies in the same
   IndexedDB transaction as its image changes, including without Web Locks. */
(function(root){
  'use strict';
  const images=root.MessageFlowImages;
  const documents=root.MessageFlowDocuments;
  const name='message-flow-designer';
  const slots=['current','backup','recovery'];
  function open(){
    return new Promise((resolve,reject)=>{
      const request=root.indexedDB.open(name,1);
      let blocked=false;
      request.onupgradeneeded=()=>{
        request.result.createObjectStore('documents');
        request.result.createObjectStore('images');
      };
      request.onblocked=()=>{
        blocked=true;
        reject(new Error('Close other Message Flow tabs to finish opening storage.'));
      };
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{
        const db=request.result;
        if(blocked)return db.close();
        db.onversionchange=()=>db.close();
        resolve(db);
      };
    });
  }

  function run(db,mode,work){
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(['documents','images'],mode);
      let result,failure;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(failure || tx.error || new Error('Storage update interrupted.'));
      const records=tx.objectStore('documents'),assets=tx.objectStore('images');
      const current=records.get('current');
      current.onsuccess=()=>{
        try{result=work(current.result,records,assets);}
        catch(error){failure=error;tx.abort();}
      };
    });
  }

  async function read(db){
    const values=await run(db,'readonly',(current,records,assets)=>({
      current,backup:records.get('backup'),recovery:records.get('recovery'),
      ids:assets.getAllKeys(),urls:assets.getAll()
    }));
    const assets=new Map(values.ids.result.map((key,i)=>[key,values.urls.result[i]]));
    return {current:values.current,backup:values.backup.result,recovery:values.recovery.result,assets};
  }

  // If validation or the transaction fails, the original storage is untouched.
  async function migrate(db,legacy){
    const byUrl=new Map();
    const current=images.pack(documents.normalizeDiagram(JSON.parse(legacy.current)),byUrl);
    let backup=null;
    if(legacy.backup!==null){
      try{backup=images.pack(documents.normalizeDiagram(JSON.parse(legacy.backup)),byUrl);}
      catch{ /* A damaged older backup stays available in localStorage. */ }
    }
    await run(db,'readwrite',(existing,records,assets)=>{
      if(existing!==undefined)return;
      for(const [url,key] of byUrl)assets.add(url,key);
      records.add(current,'current');
      if(backup)records.put(backup,'backup');
    });
    const data=await read(db);
    if(data.current?.revision===current.revision){
      images.unpack(data.current,data.assets);
      if(backup)images.unpack(data.backup,data.assets);
      legacy.complete(current.revision,!!backup);
    }
    return data;
  }

  function restore(data){
    if(data.current===undefined && !data.backup)return {document:null};
    try{return {document:images.unpack(data.current,data.assets)};}
    catch(error){
      try{return {document:images.unpack(data.backup,data.assets),error,recovered:true};}
      catch{return {document:null,error,recovered:false};}
    }
  }

  function create(db,data,{notify,historyImages,legacyChanged}){
    let conflict=false;
    let loaded=restore(data);
    let damaged=!!loaded.error;
    const byUrl=new Map([...data.assets].map(([key,url])=>[url,key]));

    function changed(current){
      if(current?.revision!==data.current?.revision || legacyChanged())conflict=true;
      return conflict;
    }
    function checkForConflict(busy=false){
      if(busy)conflict=true;
      if(conflict)return true;
      return run(db,'readonly',changed);
    }

    async function write(document,resume){
      if(damaged && !resume)throw new Error('Autosave paused. Download recovery data or resume autosave.');
      const nextUrls=new Map(byUrl);
      const current=images.pack(document,nextUrls);
      const backup=damaged?data.backup:data.current;
      const recovery=damaged?data.current:data.recovery;
      const keep=images.retained([current,backup,recovery],nextUrls,historyImages());
      await run(db,'readwrite',(existing,records,assets)=>{
        if(changed(existing))throw new Error('Another tab changed the saved diagram.');
        // A second tab may have swept assets held only by this tab's in-memory
        // undo stack. Restore those bytes with the first reference to them.
        const persisted=images.retained(slots.map(key=>data[key]),byUrl,[]) || new Set();
        const referenced=new Set(current.refs);
        for(const [url,key] of nextUrls){
          if(!byUrl.has(url))assets.add(url,key);
          else if(referenced.has(key) && !persisted.has(key))assets.put(url,key);
        }
        if(keep)for(const key of data.assets.keys())if(!keep.has(key))assets.delete(key);
        if(backup)records.put(backup,'backup');
        if(damaged && recovery)records.put(recovery,'recovery');
        records.put(current,'current');
      });
      // Publish only after transaction completion. A failed quota check may
      // abort even after every individual put request succeeded.
      for(const [url,key] of nextUrls){
        if(!keep || keep.has(key)){byUrl.set(url,key);data.assets.set(key,url);}
        else {byUrl.delete(url);data.assets.delete(key);}
      }
      Object.assign(data,{current,backup,recovery});
      damaged=false;
      notify(current.revision);
    }

    async function cleanup(){
      if(damaged)return;
      const keep=images.retained(slots.map(key=>data[key]),byUrl,historyImages());
      if(!keep)return;
      const unused=[...data.assets.keys()].filter(key=>!keep.has(key));
      if(!unused.length)return;
      await run(db,'readwrite',(existing,records,assets)=>{
        if(changed(existing))throw new Error('Another tab changed the saved diagram.');
        for(const key of unused)assets.delete(key);
      });
      for(const key of unused){byUrl.delete(data.assets.get(key));data.assets.delete(key);}
    }

    function recoveryText(){
      const record=damaged?data.current:data.recovery;
      if(!record && !damaged)return null;
      const refs=Array.isArray(record?.refs)?record.refs:[...data.assets.keys()];
      return JSON.stringify({record,images:Object.fromEntries(refs.filter(Boolean).map(key=>[key,data.assets.get(key)]))});
    }
    return {
      load(){
        // Release the original mutable rows once handed to the editor. They
        // could otherwise retain images for the entire lifetime of the tab.
        const result=loaded || restore(data);
        loaded=null;
        return result;
      },
      cleanup,checkForConflict,conflicted:()=>conflict,needsRecovery:()=>damaged,
      save:doc=>write(doc,false),resume:doc=>write(doc,true),
      recoveryText:()=>damaged?recoveryText():null,
      download:slot=>slot==='recovery'?recoveryText():JSON.stringify(images.unpack(data[slot],data.assets)),
      usage:()=>({...images.usage(slots.map(key=>data[key]),data.assets),
        hasBackup:!!data.backup,hasRecovery:damaged || !!data.recovery})
    };
  }
  root.MessageFlowDatabase=Object.freeze({name,open,read,migrate,create});
})(globalThis);
