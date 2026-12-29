import {test,expect} from '@playwright/test';
import {diagram} from '../fixtures/diagram.js';
import {saved} from './autosaveHelpers.js';

const direct=new URL('../../index.html',import.meta.url).href;
const shape=(page,id='web')=>page.locator('.componentGroup[data-id="'+id+'"] .componentShape').first();
async function seed(page,url='/'){
  const data=diagram();
  data.components[0].shape='roundedRectangle';
  data.messageFlows[0].hiddenInDrawingMode=false;
  await page.goto(url);
  await page.locator('#importInput').setInputFiles({
    name:'History.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))
  });
  await expect(page.locator('.flowItem')).toHaveCount(2);
  return saved(page);
}

test('Edit and toolbar describe grouped changes, preserve preferences and restore cut connections',async({page})=>{
  const initial=await seed(page,direct);
  const edit=page.locator('#editMenu summary');
  await shape(page).click();
  await shape(page,'service').click({modifiers:['Control']});
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#undoBtn')).toHaveAttribute('title',/^Undo move 2 components /);
  await page.locator('#gridBtn').evaluate(button=>button.click());
  const moved=await saved(page);
  expect(moved.settings.showGrid).toBe(!initial.settings.showGrid);
  await edit.click();
  await expect(page.locator('#undoMenuBtn')).toHaveAccessibleName('Undo move 2 components');
  await expect(page.locator('#redoMenuBtn')).toBeDisabled();
  await page.locator('#undoMenuBtn').click();
  await expect(page.locator('#editMenu')).not.toHaveAttribute('open');
  const undone=await saved(page);
  expect(undone.components).toEqual(initial.components);
  expect(undone.settings.showGrid).toBe(moved.settings.showGrid);
  await expect(page.locator('#redoBtn')).toHaveAttribute('title',/^Redo move 2 components /);
  await edit.click();
  await page.locator('#redoMenuBtn').click();
  expect((await saved(page)).components).toEqual(moved.components);
  await shape(page).click();
  await edit.click();
  await page.locator('#cutBtn').click();
  await expect(page.locator('#undoBtn')).toHaveAttribute('title',/^Undo cut component /);
  expect((await saved(page)).messageFlows).toEqual([]);
  await page.locator('#undoBtn').click();
  expect((await saved(page)).messageFlows).toEqual(moved.messageFlows);
  await page.reload();
  await expect(page.locator('#undoBtn')).toBeDisabled();
  await expect(page.locator('#redoBtn')).toBeDisabled();
});

test('typing, a no-op and rapid speed changes avoid repeated document serialization and writes',async({page})=>{
  await page.addInitScript(()=>{
    const stringify=JSON.stringify,write=Storage.prototype.setItem,put=IDBObjectStore.prototype.put;
    window.counts={serialized:0,written:0};
    IDBObjectStore.prototype.put=function(value,key){
      if(this.name==='documents' && key==='current')window.counts.written++;
      return put.call(this,value,key);
    };
    JSON.stringify=function(value,...rest){
      if(value?.components && value.messageFlows)window.counts.serialized++;
      return stringify(value,...rest);
    };
    Storage.prototype.setItem=function(key,value){
      if(key==='event-flow-designer-state-v1')window.counts.written++;
      return write.call(this,key,value);
    };
  });
  await seed(page);
  const counts=()=>page.evaluate(()=>window.counts);
  const reset=()=>page.evaluate(()=>{window.counts={serialized:0,written:0};});
  const name=page.locator('#propName');
  await shape(page).click();
  await reset();
  await name.fill('');
  await name.pressSequentially('Updated component');
  await name.press('Tab');
  expect((await saved(page)).components[0].name).toBe('Updated component');
  expect(await counts()).toEqual({serialized:1,written:1});
  await page.locator('#undoBtn').click();
  expect((await saved(page)).components[0].name).toBe('Web UI');
  await reset();
  await shape(page).click();
  await name.fill('Temporary');
  await name.fill('Web UI');
  await name.press('Tab');
  await expect(page.locator('#redoBtn')).toHaveAttribute('title',/^Redo rename component /);
  expect(await counts()).toEqual({serialized:0,written:0});
  await page.locator('#speedSelect').evaluate(input=>{
    for(let i=0;i<81;i++){
      input.selectedIndex=i%input.options.length;
      input.dispatchEvent(new Event('input',{bubbles:true}));
    }
    input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  expect((await saved(page)).settings.playbackRate).toBe(4);
  expect(await counts()).toEqual({serialized:1,written:1});
  await page.locator('#redoBtn').click();
  const redone=await saved(page);
  expect(redone.settings.playbackRate).toBe(4);
  expect(redone.components[0].name).toBe('Updated component');
});

test('leaving a property via the canvas commits it before changing selection',async({page})=>{
  const initial=await seed(page);
  await shape(page).click();
  await page.locator('#propName').fill('Revised');
  await shape(page,'service').click();
  await page.keyboard.press('ArrowDown');
  await page.locator('#undoBtn').click();
  const renamed=await saved(page);
  expect(renamed.components[0].name).toBe('Revised');
  expect(renamed.components[1]).toEqual(initial.components[1]);
  await page.locator('#undoBtn').click();
  expect((await saved(page)).components).toEqual(initial.components);
});

test('invalid sizes, cancelled text and colour previews leave later undo operations clean',async({page})=>{
  const initial=await seed(page);
  await shape(page).click();
  await page.locator('#propName').fill('Temporary');
  await page.keyboard.press('Escape');
  await expect(page.locator('#propName')).toHaveValue('Web UI');
  await page.locator('.inspectorAdvanced summary').filter({hasText:'Layout'}).click();
  const width=page.locator('#propWidth');
  await width.fill('200');
  await width.fill('');
  await width.press('Tab');
  await expect(width).toHaveValue('180');
  await page.locator('.flowLabelGroup[data-id=request]').click();
  await page.locator('#propertiesTab').click();
  await page.locator('#propertiesPanel [data-color=color]').click();
  await page.locator('[data-swatch="#dc2626"]').first().click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#undoBtn')).toHaveAttribute('title',/^Undo import diagram /);
  await shape(page).click();
  await page.locator('#propertiesPanel [data-color=fillColor]').click();
  await page.locator('[data-swatch="#dc2626"]').first().click();
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await expect(page.locator('#undoBtn')).toHaveAttribute('title',/^Undo change fill colour /);
  const updated=await saved(page);
  expect(updated.components[0]).toEqual({...initial.components[0],fillColor:'#dc2626'});
  expect(updated.messageFlows).toEqual(initial.messageFlows);
  await page.locator('#undoBtn').click();
  expect((await saved(page)).components).toEqual(initial.components);
});

test('a delayed write saves the committed version during a step preview',async({page})=>{
  const initial=await seed(page);
  await page.evaluate(()=>{
    const request=navigator.locks.request.bind(navigator.locks);
    navigator.locks.request=(name,options,write)=>request(name,options,async lock=>{
      await new Promise(resolve=>{window.allowWrite=resolve;});
      return write(lock);
    });
  });
  await shape(page).click();
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(()=>!!window.allowWrite);
  await page.locator('#flowTab').click();
  await page.locator('.flowItem').first().locator('[data-action=edit-flow]').click();
  await page.getByRole('dialog').getByLabel('Message',{exact:true}).fill('Uncommitted draft');
  await page.evaluate(()=>window.allowWrite());
  const written=await saved(page);
  expect(written.components[0].y).toBe(initial.components[0].y+1);
  expect(written.messageFlows[0].messageText).toBe(initial.messageFlows[0].messageText);
  expect(written.messageFlows[0].controlPoint.y).toBe(initial.messageFlows[0].controlPoint.y+1);
  await page.keyboard.press('Escape');
  await expect(page.locator('#undoBtn')).toHaveAttribute('title',/^Undo move component /);
});

test('a held label move commits once, Escape restores the preview and a later save leaves it intact',async({page})=>{
  const initial=await seed(page);
  const label=page.locator('.flowLabelGroup[data-id=request]');
  await label.focus();
  await page.keyboard.down('ArrowDown');
  await page.keyboard.down('ArrowDown');
  await page.keyboard.down('ArrowDown');
  expect((await saved(page)).messageFlows).toEqual(initial.messageFlows);
  await page.keyboard.up('ArrowDown');
  const moved=await saved(page);
  expect(moved.messageFlows[0].labelOffset).toBeDefined();
  await page.keyboard.down('ArrowLeft');
  await page.keyboard.press('Escape');
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.press('Control+z');
  expect((await saved(page)).messageFlows).toEqual(initial.messageFlows);
  await page.keyboard.press('Control+y');
  expect((await saved(page)).messageFlows).toEqual(moved.messageFlows);
});

test('cancelling a bend restores geometry without leaking it to the next history entry',async({page})=>{
  const initial=await seed(page);
  await page.locator('.flowLabelGroup[data-id=request]').click();
  const bend=page.locator('.flowBendHandle');
  const box=await bend.boundingBox();
  const x=box.x+box.width/2,y=box.y+box.height/2;
  for(const cancel of [true,false]){
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+50,y+30,{steps:5});
    if(cancel)await page.keyboard.press('Escape');
    await page.mouse.up();
    if(cancel){
      await expect(bend).toHaveAttribute('cx',String(initial.messageFlows[0].controlPoint.x));
      await expect(page.locator('#undoBtn')).toHaveAttribute('title',/^Undo import diagram /);
    }
  }
  expect((await saved(page)).messageFlows[0].controlPoint).not.toEqual(initial.messageFlows[0].controlPoint);
  await expect(page.locator('#undoBtn')).toHaveAttribute('title',/^Undo adjust connection bend /);
  await page.locator('#undoBtn').click();
  expect((await saved(page)).messageFlows).toEqual(initial.messageFlows);
});
