/* Serialize only the newest committed version when the write lock is granted.
   Keep one pending version, even if another tab or the browser delays a save. */
(function(root){
  'use strict';
  function create({repository,key,locks,onStatus,delay=120}){
    let pending=null,writing=false,timer=null,queued=false,lastSaved=null;

    function notify(result={}){
      onStatus({pending:!!pending || writing,...result});
    }

    function write(lock,job){
      if(!lock){
        repository.checkForConflict(true);
        return;
      }
      const result=job.resume ? repository.resume(job.document) :
        lastSaved===job.document ? repository.checkForConflict() : repository.save(job.document);
      function saved(){
        if(!repository.conflicted())lastSaved=job.document;
      }
      if(result?.then)return result.then(saved);
      saved();
    }

    async function flush(){
      clearTimeout(timer);
      timer=null;
      if(writing || !pending)return;
      if(repository.conflicted()){
        pending=null;
        notify();
        return;
      }
      writing=true;
      const requested=pending;
      let job,result;
      function perform(lock){
        job=pending;
        pending=null;
        return write(lock,job);
      }
      try{
        if(locks?.request)await locks.request(key,{ifAvailable:true},perform);
        else{
          const result=perform(true);
          if(result?.then)await result;
        }
        result={success:!!job && !repository.conflicted(),explicit:job?.explicit};
      }catch(error){
        // A lock request may reject before calling perform. Never discard an
        // edit queued since the request, even when the previous write failed.
        if(pending===requested)pending=null;
        result={error,explicit:(job || requested).explicit};
      }finally{
        writing=false;
        notify(result);
        if(pending && timer===null)void flush();
      }
    }

    function schedule(document,{defer=false,explicit=false,resume=false}={}){
      if(repository.conflicted())return;
      pending={document,explicit:explicit || !!pending?.explicit,resume:resume || !!pending?.resume};
      notify();
      clearTimeout(timer);
      timer=null;
      if(defer && !pending.explicit && !pending.resume){
        timer=setTimeout(flush,delay);
      }else if(!queued){
        queued=true;
        queueMicrotask(()=>{
          queued=false;
          if(timer===null)void flush();
        });
      }
    }

    return {schedule,flush};
  }
  root.MessageFlowAutosave=Object.freeze({create});
})(globalThis);
