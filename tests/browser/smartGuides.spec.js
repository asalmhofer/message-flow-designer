import {test,expect} from '@playwright/test';
import {diagram} from '../fixtures/diagram.js';
import {saved,savedText} from './autosaveHelpers.js';

const direct=new URL('../../index.html',import.meta.url).href;
const shape=(page,id)=>page.locator('.componentGroup[data-id="'+id+'"] .componentShape').first();
const overlay=page=>page.locator('.smartGuides');
const guide=(page,kind,axis)=>page.locator('[data-guide="'+kind+'"][data-axis="'+axis+'"]');
const positions=data=>data.components.map(c=>[c.x,c.y]);
function fixture(){
  const data=diagram();
  Object.assign(data.settings,{zoom:1,panX:0,panY:0,snapToGrid:true,flowPanelWidth:300});
  Object.assign(data.components[0],{shape:'roundedRectangle',width:144,height:80,x:132,y:202});
  Object.assign(data.components[1],{x:380,y:342,width:180,height:80});
  data.components.push({id:'db',name:'Database',shape:'rectangle',x:664,y:202,width:144,height:80});
  return data;
}
async function seed(page,data=fixture(),address='/'){
  await page.goto(address);
  await page.locator('#importInput').setInputFiles({
    name:'Guides.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))
  });
  await expect(page.locator('.componentGroup')).toHaveCount(data.components.length);
  return saved(page);
}
async function drag(page,locator,dx,dy){
  const b=await locator.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+dx,y+dy,{steps:5});
}
async function toggle(page,id){
  await page.getByLabel('View options',{exact:true}).click();
  await page.locator(id).click();
  return saved(page);
}
test('smart guides take priority over grid, clear on release and never enter a snapshot or SVG',async({page})=>{
  const before=await seed(page);
  const service=shape(page,'service'),stored=await savedText(page);
  await drag(page,service,4,-137);
  await expect(service).toHaveAttribute('x','380');
  await expect(service).toHaveAttribute('y','202');
  await expect(guide(page,'centre','y')).toBeVisible();
  const gaps=guide(page,'gap','x');
  await expect(gaps.locator('text')).toHaveText(['104','104']);
  const message=await page.locator('.flowLabelBackground').boundingBox();
  for(const badge of await gaps.locator('rect').all()){
    const b=await badge.boundingBox();
    expect(b.y+b.height<message.y||b.y>message.y+message.height||b.x>message.x+message.width||b.x+b.width<message.x).toBe(true);
  }
  expect(await savedText(page)).toBe(stored);
  const svg=await page.locator('#diagram').evaluate(node=>globalThis.MessageFlowImageExport.serializeSvg(node).text);
  expect(svg).not.toMatch(/smartGuides|data-guide/);
  await page.keyboard.down('Alt');
  await expect(overlay(page)).toHaveCount(0);
  await expect(service).toHaveAttribute('x','384');
  await expect(service).toHaveAttribute('y','205');
  await page.keyboard.up('Alt');
  await expect(service).toHaveAttribute('y','202');
  await page.mouse.up();
  await expect(overlay(page)).toHaveCount(0);
  const after=await saved(page);
  expect(positions(after)[1]).toEqual([380,202]);
  expect(after.ui).not.toHaveProperty('guides');
  await page.keyboard.press('Control+z');
  expect(positions(await saved(page))).toEqual(positions(before));
  await page.keyboard.press('Control+Shift+z');
  expect(positions(await saved(page))).toEqual(positions(after));
  await page.locator('#presentationBtn').click();
  await expect(overlay(page)).toHaveCount(0);
  await expect(page.locator('#smartGuidesBtn')).toBeHidden();
});

test('direct-file View controls are independent, persist on reload and Alt also bypasses grid alone',async({page})=>{
  await seed(page,fixture(),direct);
  await expect(page.locator('#smartGuidesBtn')).toHaveAttribute('aria-pressed','true');
  const off=await toggle(page,'#smartGuidesBtn');
  expect(off.settings).toMatchObject({smartGuides:false,snapToGrid:true});
  await page.reload();
  await expect(page.locator('#smartGuidesBtn')).toHaveAttribute('aria-pressed','false');
  const service=shape(page,'service');
  await drag(page,service,4,-137);
  await expect(service).toHaveAttribute('y','216');
  await expect(overlay(page)).toHaveCount(0);
  await page.keyboard.down('Alt');
  await page.mouse.up();
  await page.keyboard.up('Alt');
  expect(positions(await saved(page))[1]).toEqual([384,205]);
  await toggle(page,'#snapBtn');
  const on=await toggle(page,'#smartGuidesBtn');
  expect(on.settings).toMatchObject({smartGuides:true,snapToGrid:false});
  await drag(page,service,-6,-5);
  await expect(service).toHaveAttribute('y','202');
  await expect(guide(page,'gap','x')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(overlay(page)).toHaveCount(0);
  expect(positions(await saved(page))).toEqual(positions(on));
  await drag(page,service,-6,-5);
  await page.mouse.up();
  await page.keyboard.press('Control+z');
  expect((await saved(page)).settings).toMatchObject({smartGuides:true,snapToGrid:false});
});

test('matching width and height show during corner resize, cancel safely and commit together',async({page})=>{
  const data=fixture();
  data.components[2].height=106;
  const before=await seed(page,data);
  const service=shape(page,'service');
  await service.click();
  const handle=page.locator('.resizeHandle[data-handle="se"]');
  for(const cancel of [true,false]){
    await drag(page,handle,-32,23);
    await expect(guide(page,'size','x').locator('text')).toHaveText(['W 144','W 144']);
    await expect(guide(page,'size','y').locator('text')).toHaveText(['H 106','H 106']);
    await page.keyboard.down('Alt');
    await expect(service).toHaveAttribute('width','148');
    await expect(service).toHaveAttribute('height','103');
    await expect(overlay(page)).toHaveCount(0);
    await page.keyboard.up('Alt');
    if(cancel)await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(overlay(page)).toHaveCount(0);
    if(cancel)expect((await saved(page)).components).toEqual(before.components);
  }
  expect((await saved(page)).components[1]).toMatchObject({x:380,y:342,width:144,height:106});
  await page.keyboard.press('Control+z');
  expect((await saved(page)).components).toEqual(before.components);
});

test('group moves and shared frame resizes use the outer bounds at fractional zoom',async({page})=>{
  const data=fixture();
  Object.assign(data.settings,{zoom:.75,snapToGrid:false});
  Object.assign(data.components[0],{x:100,y:100,width:120});
  Object.assign(data.components[1],{x:300,y:100,width:120});
  Object.assign(data.components[2],{x:510,y:300,width:400});
  const before=await seed(page,data);
  await shape(page,'web').click();
  await shape(page,'service').click({modifiers:['Control']});
  await drag(page,shape(page,'web'),71,20);
  await expect(guide(page,'edge','x')).toBeVisible();
  await page.mouse.up();
  const moved=await saved(page);
  expect(moved.components.slice(0,2).map(c=>c.x)).toEqual([190,390]);
  expect(moved.messageFlows[0].controlPoint.x).toBe(440);
  await drag(page,page.locator('.selectionFrame [data-handle="e"]'),57,0);
  await expect(guide(page,'size','x').locator('text')).toHaveText(['W 400','W 400']);
  await page.mouse.up();
  const resized=await saved(page);
  expect(resized.components.slice(0,2).map(c=>c.width)).toEqual([150,150]);
  expect(resized.components[2]).toEqual(before.components[2]);
  await page.keyboard.press('Control+z');
  expect((await saved(page)).components).toEqual(moved.components);
});

test('copy-drag snaps to the original and window blur removes the preview',async({page})=>{
  const before=await seed(page);
  await page.keyboard.down('Control');
  await drag(page,shape(page,'web'),3,156);
  await expect(guide(page,'centre','x')).toBeVisible();
  await page.mouse.up();
  await page.keyboard.up('Control');
  const copied=await saved(page);
  expect(copied.components.at(-1).x).toBe(132);
  await page.keyboard.press('Control+z');
  for(const event of ['blur','pointercancel','lostpointercapture']){
    await drag(page,shape(page,'service'),4,-137);
    await expect(overlay(page)).toBeVisible();
    if(event==='blur')await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
    else await page.locator('#diagram').dispatchEvent(event,{pointerId:1});
    await expect(overlay(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(shape(page,'service')).toHaveAttribute('y','342');
    expect((await saved(page)).components).toEqual(before.components);
  }
});
