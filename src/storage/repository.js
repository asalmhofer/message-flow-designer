/* Choose one authoritative store at startup. Never redirect a failed
   IndexedDB write to a second store behind the user's back. */
(function(root){
  'use strict';
  const database=root.MessageFlowDatabase,images=root.MessageFlowImages;
  const key='event-flow-designer-state-v1';
  const marker=key+'.revision';
  const read=suffix=>localStorage.getItem(key+suffix);
  function optional(suffix){
    try{return read(suffix);}catch{return null;}
  }

  function legacyCopy(){
    const current=optional(''),backup=optional('.backup');
    return {
      current,backup,
      complete(revision,hasBackup){
        if(read('')!==current || read('.backup')!==backup)return;
        // Never retire the old copy if we cannot signal the migration.
        try{localStorage.setItem(marker,revision);}catch{return;}
        localStorage.removeItem(key);
        if(hasBackup)localStorage.removeItem(key+'.backup');
      }
    };
  }

  function fallback(warning){
    const repo=root.MessageFlowDocuments.createAutosaveRepository(()=>localStorage,key);
    const baseline=optional('.revision');
    const check=busy=>repo.checkForConflict(busy || optional('.revision')!==baseline);
    function write(doc,resume){
      if(check())throw new Error('Another tab changed the saved diagram.');
      if(resume)repo.resume(doc);
      else repo.save(doc);
    }
    function usage(){
      const raw=read(''),backup=read('.backup'),recovery=read('.recovery');
      let uses=0,unique=0,encoded=0;
      try{
        const urls=root.MessageFlowDocuments.allSteps(JSON.parse(raw)).map(flow=>flow.processingImageDataUrl).filter(Boolean);
        uses=urls.length;
        unique=new Set(urls).size;
        encoded=urls.reduce((sum,url)=>sum+images.bytes(url),0);
      }catch{ /* Include the original bytes even for a damaged primary. */ }
      return {diagram:Math.max(0,images.bytes(raw || '')-encoded),backup:images.bytes(backup || '')+images.bytes(recovery || ''),
        images:encoded,uses,unique,count:uses,hasBackup:backup!==null,hasRecovery:recovery!==null || repo.recoveryText()!==null};
    }
    return {
      ...repo,mode:'localStorage',warning,checkForConflict:check,usage,needsRecovery:()=>repo.recoveryText()!==null,
      save:doc=>write(doc,false),resume:doc=>write(doc,true),
      download:slot=>slot==='recovery'?repo.recoveryText() ?? read('.recovery'):read('.backup')
    };
  }

  async function connect({historyImages,onChange}){
    let db;
    try{db=await database.open();}
    catch{
      return fallback(optional('.revision')?
        'IndexedDB is unavailable. This separate fallback copy may differ from your last diagram. Export JSON before switching browsers or storage modes.':
        'IndexedDB is unavailable. This browser is using local storage with limited space.');
    }
    let data;
    try{data=await database.read(db);}
    catch{
      db.close();
      // An existing store that cannot be read might hold the only good copy.
      return fallback('The database could not be read. This fallback copy is separate. Export JSON and reload to retry.');
    }
    const legacy=legacyCopy();
    if(data.current===undefined && !data.backup && legacy.current!==null){
      try{
        data=await database.migrate(db,legacy);
      }catch{
        // Migration might have committed just before a read-back failure.
        // Never overwrite or remove either copy on an ambiguous result.
        try{data=await database.read(db);}catch{data=null;}
        if(!data || data.current===undefined){
          db.close();
          return fallback('The original local save was kept. Reload to retry migration after resolving any storage or recovery issue.');
        }
      }
    }

    const remaining=optional('');
    let channel;
    try{
      channel=new BroadcastChannel(key);
      channel.onmessage=onChange;
    }catch{ /* Storage events, focus and transactional checks also detect conflicts. */ }
    function notify(revision){
      try{localStorage.setItem(marker,revision);}catch{}
      channel?.postMessage(revision);
    }
    const repo=database.create(db,data,{historyImages,notify,legacyChanged:()=>optional('')!==remaining});
    try{await repo.cleanup();}
    catch{ /* A later successful save also retries cleanup. */ }
    const warning=remaining!==null?
      'Another local copy was preserved. Download it from File → Storage before deciding which diagram to keep.':'';
    return {
      ...repo,mode:'IndexedDB',warning,
      usage(){
        const usage=repo.usage();
        const original=optional('.recovery');
        for(const suffix of ['','.backup','.recovery'])usage.backup+=images.bytes(optional(suffix) || '');
        return {...usage,hasLegacy:remaining!==null,hasOriginal:original!==null,hasOldBackup:optional('.backup')!==null};
      },
      download(slot){
        if(slot==='legacy')return remaining;
        if(slot==='oldBackup')return optional('.backup');
        if(slot==='original')return optional('.recovery');
        return repo.download(slot);
      }
    };
  }
  root.MessageFlowStorage=Object.freeze({key,marker,connect});
})(globalThis);
