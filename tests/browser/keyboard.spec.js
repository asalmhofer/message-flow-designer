import {test,expect} from '@playwright/test';
import {diagram} from '../fixtures/diagram.js';
import {saved,savedText} from './autosaveHelpers.js';

const direct=new URL('../../index.html',import.meta.url).href;
const shape=(page,id)=>page.locator('.componentGroup[data-id="'+id+'"] .componentShape').first();
const positions=data=>data.components.map(c=>[c.x,c.y]);
function fixture(){
  const data=diagram();
  data.components[0].shape='roundedRectangle';
  data.messageFlows[0].labelOffset={x:4,y:19};
  data.settings.snapToGrid=true;
  return data;
}
async function seed(page,data=fixture(),url='/'){
  await page.goto(url);
  await page.locator('#importInput').setInputFiles({
    name:'Keyboard.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))
  });
  await expect(page.locator('.componentGroup')).toHaveCount(data.components.length);
  return saved(page);
}
async function drag(page,locator,dx,dy){
  const box=await locator.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+dx,y+dy,{steps:5});
  await page.mouse.up();
}

test('held arrows move the whole selection precisely at fractional zoom, with one Undo and one Redo',async({page})=>{
  const before=await seed(page);
  await shape(page,'web').click();
  await shape(page,'service').click({modifiers:['Control']});
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.press('Shift+ArrowUp');
  await expect(shape(page,'service')).toHaveAttribute('x','503');
  expect(positions(await saved(page))).toEqual(positions(before));
  await page.keyboard.up('ArrowRight');
  const moved=await saved(page);
  expect(positions(moved)).toEqual([[103,110],[503,110]]);
  expect(moved.messageFlows[0].controlPoint).toEqual({x:353,y:50});
  expect(moved.messageFlows[0].labelOffset).toEqual({x:4,y:19});
  await page.keyboard.press('Control+z');
  expect(positions(await saved(page))).toEqual(positions(before));
  expect((await saved(page)).messageFlows).toEqual(before.messageFlows);
  await page.keyboard.press('Control+Shift+z');
  expect(positions(await saved(page))).toEqual(positions(moved));
  await page.reload();
  await expect(shape(page,'service')).toHaveAttribute('y','110');
});

test('Escape cancels a held move and window blur commits it without a dangling gesture',async({page})=>{
  await seed(page);
  await shape(page,'service').click();
  const before=await savedText(page);
  await page.keyboard.down('ArrowLeft');
  await page.keyboard.press('Escape');
  await page.keyboard.down('ArrowLeft');
  await page.keyboard.up('ArrowLeft');
  await expect(shape(page,'service')).toHaveAttribute('x','500');
  expect(await savedText(page)).toBe(before);
  await page.keyboard.down('ArrowDown');
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  expect(positions(await saved(page))).toEqual([[100,120],[500,121]]);
  await page.keyboard.up('ArrowDown');
  await page.keyboard.press('Control+z');
  expect(positions(await saved(page))).toEqual([[100,120],[500,120]]);
});

test('Ctrl+D duplicates only internal messages, follows adjusted spacing and preserves timing on disk',async({page})=>{
  const data=fixture();
  data.components.push({id:'outside',shape:'rectangle',name:'Other',x:730,y:280,width:80,height:70});
  data.messageFlows.push({...data.messageFlows[1],id:'external',sequenceNumber:3,targetComponentId:'outside'});
  const before=await seed(page,data,direct);
  await shape(page,'web').click();
  await shape(page,'service').click({modifiers:['Control']});
  await page.keyboard.press('Control+d');
  const first=await saved(page);
  expect(positions(first).slice(3)).toEqual([[128,148],[528,148]]);
  expect(first.messageFlows).toHaveLength(5);
  const copies=first.components.slice(3);
  expect(first.messageFlows[3]).toMatchObject({
    sourceComponentId:copies[0].id,targetComponentId:copies[1].id,sequenceNumber:4,timing:'afterPrevious',
    controlPoint:{x:378,y:88},labelOffset:{x:4,y:19},hiddenInDrawingMode:true,
    processingImageDataUrl:before.messageFlows[0].processingImageDataUrl
  });
  expect(first.messageFlows[4]).toMatchObject({sequenceNumber:5,timing:'withPrevious'});
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Control+d');
  const second=await saved(page);
  expect(positions(second).slice(3)).toEqual([[127,158],[527,158],[154,196],[554,196]]);
  expect(second.components.at(-1).name).toBe('Service copy 2');
  expect(second.messageFlows[5].controlPoint).toEqual({x:404,y:136});
  expect(second.messageFlows.slice(0,3)).toEqual(before.messageFlows);
  await page.keyboard.press('Control+z');
  expect((await saved(page)).components).toHaveLength(5);
  await page.keyboard.press('Control+Shift+z');
  expect((await saved(page)).messageFlows).toEqual(second.messageFlows);
});

test('repeating a drag uses the actual grid position and resets after changing selection',async({page})=>{
  const data=fixture();
  Object.assign(data.settings,{zoom:1,panX:0,panY:0});
  await seed(page,data);
  await shape(page,'web').click();
  await page.keyboard.press('Control+d');
  const copy=(await saved(page)).components.at(-1);
  await drag(page,shape(page,copy.id),92,64);
  const placed=(await saved(page)).components.at(-1);
  expect([placed.x,placed.y]).toEqual([216,216]);
  await page.keyboard.press('Control+d');
  expect(positions(await saved(page)).at(-1)).toEqual([332,312]);
  await shape(page,'service').click();
  await page.keyboard.press('Meta+d');
  expect(positions(await saved(page)).at(-1)).toEqual([528,148]);
});

test('Ctrl-drag establishes spacing for the next duplicate without touching the clipboard',async({page})=>{
  const data=fixture();
  Object.assign(data.settings,{zoom:1,panX:0,panY:0,snapToGrid:false});
  await seed(page,data);
  await shape(page,'service').click();
  await page.keyboard.press('Control+c');
  await page.keyboard.down('Control');
  await drag(page,shape(page,'web'),0,100);
  await page.keyboard.up('Control');
  await page.keyboard.press('Control+d');
  expect(positions(await saved(page)).slice(2)).toEqual([[100,220],[100,320]]);
  await page.keyboard.press('Control+v');
  expect((await saved(page)).components.at(-1).name).toBe('Service');
});

test('packages move with nested attachments and overlapping copies retain their own membership',async({page})=>{
  const data=fixture();
  Object.assign(data.settings,{zoom:1,panX:0,panY:0});
  data.components.unshift({id:'pkg',name:'UI',shape:'package',x:65,y:58,width:300,height:195,zIndex:0});
  data.components.push(
    {id:'port',name:'Port',shape:'umlPort',x:0,y:0,width:14,height:14,ownerId:'web',attachment:{side:'right',ratio:.5}},
    {id:'api',name:'API',shape:'providedInterface',x:0,y:0,width:40,height:40,ownerId:'port',attachment:{side:'right',ratio:.5}}
  );
  const before=await seed(page,data);
  await shape(page,'pkg').click({position:{x:40,y:12}});
  await page.keyboard.press('Shift+ArrowLeft');
  const moved=await saved(page);
  for(const [i,c] of moved.components.entries())expect(c.x).toBe(before.components[i].x-(c.id==='service'?0:10));
  await page.keyboard.press('Control+d');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Control+d');
  const after=await saved(page);
  expect(after.components).toHaveLength(13);
  expect(after.components.slice(0,5)).toEqual(moved.components);
  const [,web,port,api]=after.components.slice(-4);
  expect(port.ownerId).toBe(web.id);
  expect(api.ownerId).toBe(port.id);
  expect(api.y).toBe(moved.components.at(-1).y+58);
  expect(after.messageFlows).toHaveLength(2);
});

test('a port slides on its owner and repeated copies follow the adjusted edge spacing',async({page})=>{
  const data=fixture();
  data.components.push({id:'port',name:'Port',shape:'umlPort',x:0,y:0,width:14,height:14,ownerId:'web',attachment:{side:'top',ratio:.25}});
  const before=await seed(page,data);
  await shape(page,'port').click();
  await page.keyboard.press('Shift+ArrowRight');
  const port=(await saved(page)).components.at(-1);
  expect(port.x).toBeCloseTo(before.components.at(-1).x+10);
  expect(port.y).toBe(before.components.at(-1).y);
  await page.keyboard.press('Control+d');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Control+d');
  const [first,second]=(await saved(page)).components.slice(-2);
  expect(first.ownerId).toBe('web');
  expect(second.ownerId).toBe('web');
  expect(first.x-port.x).toBeCloseTo(180*.12+1);
  expect(second.x-first.x).toBeCloseTo(first.x-port.x);
});

test('the shortcut reference filters by action and key and returns focus on close',async({page})=>{
  await seed(page);
  await shape(page,'web').click();
  const before=await savedText(page);
  await page.keyboard.press('?');
  const dialog=page.getByRole('dialog',{name:'Keyboard shortcuts'});
  const search=dialog.getByRole('searchbox');
  await expect(search).toBeFocused();
  await search.fill('Move 10');
  await expect(dialog.locator('li')).toHaveCount(1);
  await expect(dialog.locator('li')).toContainText('Move selection by 10 px');
  await search.fill('Ctrl + D');
  await expect(dialog.locator('li')).toHaveCount(1);
  await expect(dialog.locator('li')).toContainText('Duplicate');
  await search.fill('nothing like this');
  await expect(dialog.getByText('No matching shortcuts')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('#diagram')).toBeFocused();
  expect(await savedText(page)).toBe(before);
  const edit=page.getByLabel('Edit menu',{exact:true});
  await page.setViewportSize({width:390,height:720});
  await edit.click();
  await expect(page.locator('#shortcutsBtn')).toBeInViewport({ratio:1});
  await page.locator('#shortcutsBtn').click();
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await expect(search).toHaveValue('');
  await expect(dialog.getByText('Presentation',{exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'Close keyboard shortcuts'}).click();
  await expect(edit).toBeFocused();
  await edit.click();
  await page.locator('#duplicateBtn').click();
  await page.keyboard.press('ArrowUp');
  expect(positions(await saved(page)).at(-1)).toEqual([128,147]);
});

test('text inputs, focused labels and presentation navigation keep their own keys',async({page})=>{
  const before=await seed(page);
  await shape(page,'web').click();
  const name=page.locator('#propName');
  await name.focus();
  await page.keyboard.press('End');
  await page.keyboard.press('?');
  await page.keyboard.press('ArrowLeft');
  await name.press('Control+d');
  await expect(name).toHaveValue('Web UI?');
  await expect(page.locator('.shortcutsDialog')).toBeHidden();
  await name.press('Tab');
  const label=page.locator('.flowLabelGroup[data-id="response"]');
  await label.focus();
  await page.keyboard.press('ArrowDown');
  expect((await saved(page)).messageFlows[1].labelOffset).toBeDefined();
  await page.locator('#presentationBtn').click();
  await page.keyboard.press('Control+d');
  await page.keyboard.press('?');
  await expect(page.locator('.shortcutsDialog')).toBeHidden();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  expect(positions(await saved(page))).toEqual(positions(before));
});
