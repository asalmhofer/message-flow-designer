/* Display only Message Flow data here. Browser quota estimates cover the
   entire origin, which can include unrelated sites and caches. */
(function(root){
  'use strict';
  function create({repository,downloadBlob,exportJson,getDocument,isSaving}){
    const {format,imageSize,largeImage}=root.MessageFlowImages;
    const dialog=document.createElement('dialog');
    dialog.className='storageDialog';
    dialog.setAttribute('aria-labelledby','storageTitle');
    const icon=root.MessageFlowIcons.svg;
    dialog.innerHTML=`
      <header><span class="storageIcon">${icon('storage')}</span>
        <h2 id="storageTitle">Device storage</h2>
        <button type="button" class="icon" aria-label="Close storage">${icon('close')}</button>
      </header>
      <section class="storageBody">
        <p class="storageWarning" hidden></p>
        <div class="storageOverview">
          <div class="storageTotal"><div>Estimated storage used<strong></strong></div><span></span></div>
          <div class="storageMeter" aria-hidden="true"><i></i><i></i><i></i></div>
          <dl>
            <div><dt>Saved diagram</dt><dd></dd></div>
            <div><dt>Processing images</dt><dd></dd></div>
            <div><dt>Backups and recovery</dt><dd></dd></div>
          </dl>
          <p class="storageNote"></p>
        </div>
        <div class="storageImages"><h3>${icon('image')} Processing images</h3>
          <p class="storageSummary"></p>
          <p class="storageLarge" hidden></p>
        </div>
        <div class="storageCopies" hidden><h3>Available copies</h3>
          <button data-copy="backup">Download previous save</button>
          <button data-copy="recovery">Download recovery data</button>
          <button data-copy="legacy">Download local copy</button>
          <button data-copy="oldBackup">Download original backup</button>
          <button data-copy="original">Download original recovery data</button>
        </div>
        <p class="storageHelp">Clearing browser data can remove your diagrams. Export JSON to keep a portable copy with every image included.</p>
        <p class="storageResult" role="status"></p>
      </section>
      <footer><button class="storageExport">Export JSON</button><button class="storageDone">Done</button></footer>`;
    document.body.appendChild(dialog);
    const find=selector=>dialog.querySelector(selector);
    const copies=find('.storageCopies');
    const warning=find('.storageWarning');
    const result=find('.storageResult');
    const trigger=document.getElementById('storageBtn');

    function refresh(){
      if(!dialog.open)return;
      const indexed=repository.mode==='IndexedDB';
      warning.textContent=repository.warning;
      warning.hidden=!repository.warning;
      try{
        const usage=repository.usage();
        const sizes=[usage.diagram,usage.images,usage.backup];
        const total=sizes.reduce((a,b)=>a+b,0);
        find('.storageTotal strong').textContent=format(total);
        find('.storageTotal span').textContent=indexed?'IndexedDB':'Local storage';
        dialog.querySelectorAll('dd').forEach((el,i)=>el.textContent=format(sizes[i]));
        dialog.querySelectorAll('.storageMeter i').forEach((el,i)=>el.style.flexGrow=total?sizes[i]:0);
        find('.storageNote').textContent=(isSaving()?'Saving changes… ':'')+
          'Estimated from saved data in this browser. Browser overhead and interface preferences are excluded.';
        const count=usage.count,extra=count-usage.unique;
        const summary=usage.uses?
          usage.unique+' unique '+(usage.unique===1?'image':'images')+' across '+usage.uses+(usage.uses===1?' step.':' steps.'):
          'No images in the saved diagram.';
        find('.storageSummary').textContent=indexed?
          summary+(extra?' '+extra+' more kept for undo or recovery.':'')+' Unused images are removed automatically.':
          summary+' Local storage keeps a full copy for each step.';
        const choices={backup:usage.hasBackup,recovery:usage.hasRecovery,legacy:usage.hasLegacy,
          original:usage.hasOriginal,oldBackup:usage.hasOldBackup};
        copies.hidden=!Object.values(choices).some(Boolean);
        copies.querySelectorAll('button').forEach(button=>button.hidden=!choices[button.dataset.copy]);
        find('.storageOverview').hidden=false;
      }catch{
        find('.storageOverview').hidden=true;
        copies.hidden=true;
        warning.hidden=false;
        warning.textContent='Storage usage is unavailable. Export JSON to keep this diagram.';
        find('.storageSummary').textContent='';
      }
      const large=find('.storageLarge');
      const doc=getDocument();
      const steps=(doc.scenarios || [doc]).flatMap(s=>s.messageFlows
        .filter(f=>f.processingImageDataUrl && imageSize(f.processingImageDataUrl)>=largeImage)
        .map(f=>(doc.scenarios?s.name+' / ':'')+f.sequenceNumber));
      large.hidden=!steps.length;
      large.textContent=steps.length?'Large images in '+(steps.length===1?'step ':'steps ')+steps.join(', ')+
        '. Smaller images can reduce storage and JSON file size.':'';
    }

    trigger.addEventListener('click',()=>{
      document.getElementById('fileMenu').open=false;
      result.textContent='';
      dialog.showModal();
      refresh();
    });
    dialog.addEventListener('close',()=>document.querySelector('#fileMenu summary').focus({preventScroll:true}));
    find('header button').onclick=find('.storageDone').onclick=()=>dialog.close();
    find('.storageExport').onclick=exportJson;
    copies.addEventListener('click',event=>{
      const slot=event.target.dataset.copy;
      if(!slot)return;
      try{
        const text=repository.download(slot);
        if(text==null)throw new Error();
        downloadBlob(text,'message-flow-'+slot+'.json','application/json');
        result.textContent='';
      }catch{
        result.textContent='This copy could not be opened. Export the current diagram to keep your changes.';
      }
    });
    return {refresh,isOpen:()=>dialog.open};
  }
  root.MessageFlowStorageDialog=Object.freeze({create});
})(globalThis);
