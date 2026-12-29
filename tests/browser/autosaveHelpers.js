import {expect} from '@playwright/test';

// Inspect the persisted records independently of the in-memory editor.
export async function stored(page){
  await expect(page.locator('#app')).toHaveAttribute('aria-busy','false');
  const snapshot=await page.evaluate(async()=>{
    if(document.getElementById('app').dataset.storage==='localStorage'){
      const key='event-flow-designer-state-v1';
      return {current:localStorage.getItem(key),backup:localStorage.getItem(key+'.backup')};
    }
    const result=request=>new Promise((resolve,reject)=>{
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
    const db=await result(indexedDB.open('message-flow-designer'));
    try{
      const tx=db.transaction(['documents','images']);
      const docs=tx.objectStore('documents'),images=tx.objectStore('images');
      const [current,backup,keys,urls]=await Promise.all([
        result(docs.get('current')),result(docs.get('backup')),result(images.getAllKeys()),result(images.getAll())
      ]);
      return {current,backup,keys,urls};
    }finally{db.close();}
  });
  if(!snapshot.keys)return snapshot;
  const {current,backup,keys,urls}=snapshot;
  // Reconstruct outside the page so this test read never counts as a save.
  const inflate=record=>{
    if(!record)return null;
    const data=JSON.parse(record.json);
    const flows=data.scenarios?.flatMap(s=>s.messageFlows) || data.messageFlows;
    flows.forEach((f,i)=>{
      const key=record.refs[i];
      if(key && !keys.includes(key))throw new Error('Dangling image reference');
      f.processingImageDataUrl=key?urls[keys.indexOf(key)]:'';
    });
    return JSON.stringify(data);
  };
  return {current:inflate(current),backup:inflate(backup),count:keys.length,refs:current?.refs,raw:current?.json};
}

export async function savedText(page){
  await expect(page.locator('#saveStatus')).toHaveText('Saved on this device');
  return (await stored(page)).current;
}

export async function saved(page){
  return JSON.parse(await savedText(page));
}

export async function savedSteps(page){
  const data=await saved(page);
  return data.scenarios?data.scenarios.find(s=>s.id===data.activeScenarioId).messageFlows:data.messageFlows;
}
