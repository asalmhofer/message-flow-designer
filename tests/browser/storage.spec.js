import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {diagram} from '../fixtures/diagram.js';
import {saved,stored} from './autosaveHelpers.js';

const key='event-flow-designer-state-v1';
const direct=new URL('../../index.html',import.meta.url).href;
const ready=page=>expect(page.locator('#app')).toHaveAttribute('aria-busy','false');
const mode=(page,value='IndexedDB')=>expect(page.locator('#app')).toHaveAttribute('data-storage',value);
function repeated(){
  const data=diagram();
  data.messageFlows[1].processingImageDataUrl=data.messageFlows[0].processingImageDataUrl;
  return data;
}
async function load(page,data=diagram(),name='Storage.json'){
  await page.locator('#importInput').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await expect(page.locator('#diagramName')).toHaveValue(name.replace(/\.json$/,''));
  await expect(page.locator('#saveStatus')).toHaveText('Saved on this device');
}
async function open(page){
  await page.locator('#fileMenu summary').click();
  await page.locator('#storageBtn').click();
  await expect(page.locator('.storageDialog')).toBeVisible();
}
async function download(page,button){
  const next=page.waitForEvent('download');
  await button.click();
  const file=await next;
  return JSON.parse(await readFile(await file.path(),'utf8'));
}
async function rename(page,name){
  await page.locator('#diagramName').fill(name);
  await page.locator('#diagramName').press('Enter');
}
async function seedLegacy(page){
  await page.addInitScript(({key,data})=>{
    if(sessionStorage.seeded)return;
    sessionStorage.seeded='yes';
    localStorage.setItem(key,JSON.stringify(data));
    data.components[0].name='Earlier';
    localStorage.setItem(key+'.backup',JSON.stringify(data));
    localStorage.setItem(key+'.recovery','{preserved');
  },{key,data:repeated()});
}
test.beforeEach(({page})=>{
  page._storageErrors=[];
  page.on('pageerror',error=>page._storageErrors.push(error.message));
});
test.afterEach(({page})=>expect(page._storageErrors).toEqual([]));

for(const url of ['/',direct])test('migration shares one image across versions and preserves the previous save on '+(url==='/'?'localhost':'disk'),async({page})=>{
  await seedLegacy(page);
  await page.goto(url);
  await ready(page);
  await mode(page);
  const state=await stored(page);
  expect(state.count).toBe(1);
  expect(state.refs[0]).toBe(state.refs[1]);
  expect(state.raw).not.toContain('data:image/');
  expect(JSON.parse(state.current).components[0].name).toBe('Web UI');
  expect(JSON.parse(state.backup).components[0].name).toBe('Earlier');
  expect(await page.evaluate(key=>['','.backup','.recovery'].map(s=>localStorage.getItem(key+s)),key)).toEqual([null,null,'{preserved']);
  await page.setViewportSize({width:600,height:620});
  await open(page);
  const dialog=page.locator('.storageDialog');
  await expect(dialog).toContainText('IndexedDB');
  await expect(dialog).toContainText('1 unique image');
  const box=await dialog.boundingBox();
  expect(box.x).toBeGreaterThan(0);
  expect(box.y+box.height).toBeLessThan(620);
  const backup=await download(page,dialog.locator('[data-copy=backup]'));
  expect(backup.components[0].name).toBe('Earlier');
  expect(backup.messageFlows[0].processingImageDataUrl).toBe(diagram().messageFlows[0].processingImageDataUrl);
  const portable=await download(page,dialog.locator('.storageExport'));
  expect(portable.messageFlows.map(f=>f.processingImageDataUrl)).toEqual(repeated().messageFlows.map(f=>f.processingImageDataUrl));
  expect(portable).not.toHaveProperty('refs');
  await page.keyboard.press('Escape');
  await expect(page.locator('#fileMenu summary')).toBeFocused();
  await page.reload();
  await ready(page);
  expect((await stored(page)).count).toBe(1);
  expect((await saved(page)).messageFlows).toEqual(JSON.parse(state.current).messageFlows);
});

test('a failed migration retains the old primary and backup, then retries safely',async({page})=>{
  await seedLegacy(page);
  await page.addInitScript(()=>{
    if(sessionStorage.blocked)return;
    sessionStorage.blocked='yes';
    const add=IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add=function(value,key){
      if(this.name==='documents')throw new DOMException('No space','QuotaExceededError');
      return add.call(this,value,key);
    };
  });
  await page.goto('/');
  await ready(page);
  await mode(page,'localStorage');
  expect(JSON.parse((await stored(page)).backup).components[0].name).toBe('Earlier');
  expect((await saved(page)).components[0].name).toBe('Web UI');
  await page.reload();
  await ready(page);
  await mode(page);
  expect((await stored(page)).count).toBe(1);
  expect(JSON.parse((await stored(page)).backup).components[0].name).toBe('Earlier');
});

test('transaction failure rolls back every store, retry saves the latest edit without a split copy',async({page})=>{
  await page.goto('/');
  await load(page);
  const before=await stored(page);
  await page.evaluate(()=>{
    const put=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(value,key){
      if(key==='current'){
        IDBObjectStore.prototype.put=put;
        throw new DOMException('No space','QuotaExceededError');
      }
      return put.call(this,value,key);
    };
  });
  const changed=repeated();
  changed.messageFlows[1].processingImageDataUrl='data:image/png;base64,QQ==';
  await page.locator('#importInput').setInputFiles({name:'New.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(changed))});
  await expect(page.locator('#storageNotice')).toBeVisible();
  await expect(page.locator('#storageNotice')).toContainText('Browser storage is full');
  expect(await stored(page)).toEqual(before);
  expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBeNull();
  await page.locator('#retrySaveBtn').click();
  expect((await saved(page)).settings.diagramFileName).toBe('New.json');
  const result=await stored(page);
  expect(result.backup).toBe(before.current);
  expect(result.count).toBe(2);
});

test('removing the last reference keeps an image through backup and undo until the session ends',async({page,context})=>{
  await page.goto('/');
  await load(page);
  const original=await saved(page);
  await page.locator('.flowItem').first().locator('[data-action=edit-flow]').click();
  await page.locator('.flowEditorAdvanced').filter({hasText:'Processing image'}).locator('summary').click();
  await page.getByRole('button',{name:'Remove image',exact:true}).click();
  await page.locator('#okFlowEditorBtn').click();
  expect((await saved(page)).messageFlows[0].processingImageDataUrl).toBe('');
  expect((await stored(page)).count).toBe(1);
  await rename(page,'Next');
  await saved(page);
  expect((await stored(page)).count).toBe(1);
  const other=await context.newPage();
  await other.goto('/');
  await ready(other);
  await other.close();
  await page.locator('#undoBtn').click();
  await page.locator('#undoBtn').click();
  expect((await saved(page)).messageFlows).toEqual(original.messageFlows);
  await page.locator('#redoBtn').click();
  await saved(page);
  await page.locator('#redoBtn').click();
  await saved(page);
  expect((await stored(page)).count).toBe(1);
  await page.reload();
  await ready(page);
  expect((await stored(page)).count).toBe(0);
});

test('damaged database primary uses backup, preserves recovery images and never writes before resume',async({page})=>{
  await page.goto('/');
  await load(page);
  const newer=diagram();
  newer.messageFlows[0].processingImageDataUrl='data:image/png;base64,Qg==';
  await load(page,newer,'Latest.json');
  await page.evaluate(async()=>{
    const db=await window.MessageFlowDatabase.open();
    const tx=db.transaction('documents','readwrite');
    const docs=tx.objectStore('documents'),request=docs.get('current');
    request.onsuccess=()=>docs.put({...request.result,json:'{broken'},'current');
    await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=reject;});
    db.close();
  });
  await page.reload();
  await expect(page.locator('#storageNotice')).toBeVisible();
  await expect(page.locator('#diagramName')).toHaveValue('Storage');
  const raw=await download(page,page.locator('#recoveryBtn'));
  expect(raw.record.json).toBe('{broken');
  expect(Object.values(raw.images)).toContain(newer.messageFlows[0].processingImageDataUrl);
  await page.locator('#retrySaveBtn').click();
  await expect(page.locator('#storageNotice')).toBeHidden();
  expect((await stored(page)).count).toBe(2);
  await rename(page,'Recovered');
  await saved(page);
  await page.reload();
  await ready(page);
  expect((await stored(page)).count).toBe(2);
  await open(page);
  expect(await download(page,page.locator('[data-copy=recovery]'))).toEqual(raw);
});

test('database rejects a stale writer even without notifications and locks',async({page,context})=>{
  await context.addInitScript(()=>{
    Object.defineProperty(navigator,'locks',{value:undefined});
    Object.defineProperty(window,'BroadcastChannel',{value:undefined});
    window.addEventListener('storage',e=>e.stopImmediatePropagation());
  });
  await page.goto('/');
  await load(page);
  const other=await context.newPage();
  await other.goto('/');
  await ready(other);
  await page.bringToFront();
  await rename(other,'First');
  const latest=await saved(other);
  await rename(page,'Stale');
  await expect(page.locator('#saveConflict')).toBeVisible();
  expect(await saved(other)).toEqual(latest);
  expect(latest.settings.diagramFileName).toBe('First.json');
});

test('direct file fallback saves and reloads with blocked IndexedDB and Web Locks',async({page})=>{
  await page.addInitScript(()=>{
    const deny=()=>{throw new DOMException('Unavailable','SecurityError');};
    Object.defineProperty(window,'indexedDB',{get:deny});
    Object.defineProperty(navigator,'locks',{get:deny});
  });
  await page.goto(direct);
  await mode(page,'localStorage');
  await load(page,repeated());
  const first=await saved(page);
  await page.reload();
  expect(await saved(page)).toEqual(first);
  await open(page);
  await expect(page.locator('.storageWarning')).toContainText('IndexedDB is unavailable');
  await expect(page.locator('.storageSummary')).toContainText('1 unique image');
});

test('restricted local storage still allows a database save and a portable export',async({page})=>{
  await page.addInitScript(()=>{
    Object.defineProperty(window,'localStorage',{get:()=>{throw new DOMException('Unavailable','SecurityError');}});
  });
  await page.goto('/');
  await mode(page);
  await load(page,repeated());
  await page.reload();
  expect((await stored(page)).count).toBe(1);
  await open(page);
  const copy=await download(page,page.locator('.storageExport'));
  expect(copy.messageFlows[1].processingImageDataUrl).toBe(repeated().messageFlows[1].processingImageDataUrl);
});

test('a later fallback copy stays downloadable without replacing the existing database',async({page})=>{
  await page.goto('/');
  await load(page);
  await page.evaluate(({key,data})=>localStorage.setItem(key,JSON.stringify(data)),{key,data:repeated()});
  await page.reload();
  await ready(page);
  await mode(page);
  expect((await saved(page)).settings.diagramFileName).toBe('Storage.json');
  await open(page);
  await expect(page.locator('.storageWarning')).toContainText('Another local copy');
  const copy=await download(page,page.locator('[data-copy=legacy]'));
  expect(copy).toEqual(repeated());
});

test('large uploads can be dismissed before any draft or database change',async({page})=>{
  await page.goto('/');
  await load(page);
  const before=await stored(page);
  await page.locator('.flowItem').last().locator('[data-action=edit-flow]').click();
  await page.locator('.flowEditorAdvanced').filter({hasText:'Processing image'}).locator('summary').click();
  const picker=page.waitForEvent('filechooser');
  await page.getByRole('button',{name:'Upload / replace image'}).click();
  let text='';
  page.once('dialog',async dialog=>{text=dialog.message();await dialog.dismiss();});
  await (await picker).setFiles({name:'large.png',mimeType:'image/png',buffer:Buffer.alloc(1024*1024)});
  expect(text).toContain('1 MiB');
  await expect(page.getByRole('button',{name:'Remove image',exact:true})).toBeDisabled();
  await page.locator('#cancelFlowEditorBtn').click();
  expect(await stored(page)).toEqual(before);
});

test('a diagram larger than the localStorage limit saves and reopens as one image',async({page})=>{
  const data=repeated();
  const image='data:image/svg+xml;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><!--'+'x'.repeat(2100000)+'--></svg>').toString('base64');
  data.messageFlows.forEach(flow=>flow.processingImageDataUrl=image);
  await page.goto(direct);
  await mode(page);
  await load(page,data);
  await open(page);
  await expect(page.locator('.storageLarge')).toContainText('steps 1, 2');
  await page.reload();
  await ready(page);
  const summary=await page.evaluate(async()=>{
    const db=await window.MessageFlowDatabase.open();
    const data=await window.MessageFlowDatabase.read(db);
    db.close();
    const doc=window.MessageFlowImages.unpack(data.current,data.assets);
    return {count:data.assets.size,sizes:doc.messageFlows.map(flow=>flow.processingImageDataUrl.length)};
  });
  expect(summary).toEqual({count:1,sizes:[image.length,image.length]});
});
