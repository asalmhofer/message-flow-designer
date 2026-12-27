import {test,expect} from '@playwright/test';
import {diagram} from '../fixtures/diagram.js';
import {saved,savedText} from './autosaveHelpers.js';

const direct=new URL('../../index.html',import.meta.url).href;
const shape=(page,id)=>page.locator('.componentGroup[data-id="'+id+'"] .componentShape').first();
const control=(page,action)=>page.locator('#propertiesPanel [data-layout="'+action+'"]');
const geometry=data=>data.components.map(c=>[c.x,c.y,c.width,c.height]);
function fixture(){
  const data=diagram();
  data.components[0].shape='roundedRectangle';
  Object.assign(data.settings,{zoom:1,panX:0,panY:0,snapToGrid:false});
  return data;
}
async function seed(page,data=fixture(),url='/'){
  await page.goto(url);
  await page.locator('#importInput').setInputFiles({
    name:'Layout.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))
  });
  await expect(page.locator('.componentGroup')).toHaveCount(data.components.length);
  return saved(page);
}
async function dragHandle(page,handle,dx,dy){
  const box=await page.locator('.selectionFrame [data-handle="'+handle+'"]').boundingBox();
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+dx,y+dy,{steps:5});
}

test('click order identifies the size reference and both layout entry points support undo',async({page})=>{
  const data=fixture();
  Object.assign(data.components[1],{x:340,y:230,width:140,height:96,name:'API <gateway>'});
  data.components.push({id:'db',name:'Database',shape:'rectangle',x:700,y:310,width:90,height:66});
  const before=await seed(page,data);
  await shape(page,'service').click();
  await shape(page,'web').click({modifiers:['Control']});
  await expect(control(page,'gaps-x')).toBeDisabled();
  await expect(page.locator('#propertiesPanel .sizeReference strong')).toHaveText('API <gateway>');
  await expect(page.locator('.componentGroup[data-id="service"] .sizeAnchor')).toHaveCount(1);
  await shape(page,'db').click({modifiers:['Control']});
  await expect(control(page,'gaps-x')).toBeEnabled();
  await page.getByLabel('Align menu',{exact:true}).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.componentGroup.selected')).toHaveCount(3);
  await page.getByLabel('Align menu',{exact:true}).click();
  await page.locator('#layoutMenu [data-layout="top"]').click();
  await expect(page.locator('#layoutMenu')).toBeHidden();
  const aligned=await saved(page);
  expect(aligned.components.map(c=>c.y)).toEqual([120,120,120]);
  await control(page,'gaps-x').click();
  const spaced=await saved(page);
  expect(geometry(spaced)).toEqual([[100,120,180,80],[420,120,140,96],[700,120,90,66]]);
  await control(page,'match-both').click();
  const matched=await saved(page);
  expect(geometry(matched)).toEqual([[100,120,140,96],[420,120,140,96],[700,120,140,96]]);
  expect(matched.components.map(c=>c.fillColor)).toEqual(before.components.map(c=>c.fillColor));
  await control(page,'match-both').click();
  await page.keyboard.press('Control+z');
  expect(geometry(await saved(page))).toEqual(geometry(spaced));
  await expect(page.locator('#flowPane')).toBeVisible();
  await page.keyboard.press('Control+z');
  expect(geometry(await saved(page))).toEqual(geometry(aligned));
  await page.keyboard.press('Control+z');
  expect(geometry(await saved(page))).toEqual(geometry(before));
});

test('one frame scales sizes, positions and bends from disk with no export artifacts',async({page})=>{
  const data=fixture();
  Object.assign(data.components[1],{x:420,y:240});
  data.messageFlows[0].labelOffset={x:7,y:3};
  const before=await seed(page,data,direct);
  await page.keyboard.press('Control+a');
  await expect(control(page,'match-both')).toBeVisible();
  await expect(page.locator('.resizeHandle')).toHaveCount(8);
  await expect(page.locator('.selectionFrame .resizeHandle')).toHaveCount(8);
  const svg=await page.locator('#diagram').evaluate(node=>globalThis.MessageFlowImageExport.serializeSvg(node).text);
  expect(svg).not.toMatch(/selectionFrame|resizeHandle|sizeAnchor|componentSelectionOutline/);
  const stored=await savedText(page);
  await dragHandle(page,'se',125,100);
  await expect(shape(page,'service')).toHaveAttribute('width','225');
  await expect(page.locator('#propertiesPanel .sizeReference')).toContainText('225 × 120 px');
  expect(await savedText(page)).toBe(stored);
  await page.mouse.up();
  const resized=await saved(page);
  expect(geometry(resized)).toEqual([[100,120,225,120],[500,300,225,120]]);
  expect(resized.messageFlows[0].controlPoint).toEqual({x:412.5,y:30});
  expect(resized.messageFlows[0].labelOffset).toEqual({x:7,y:3});
  await page.keyboard.press('Control+z');
  expect(geometry(await saved(page))).toEqual(geometry(before));
  expect((await saved(page)).messageFlows).toEqual(before.messageFlows);
  await page.keyboard.press('Control+Shift+z');
  expect(geometry(await saved(page))).toEqual(geometry(resized));
  await page.reload();
  await expect(shape(page,'service')).toHaveAttribute('x','500');
  await page.keyboard.press('Control+a');
  await page.locator('#presentationBtn').click();
  await expect(page.locator('.selectionFrame')).toHaveCount(0);
  await expect(page.locator('#selectionTools')).toBeHidden();
});

test('box selection supports cancelling a resize and precise horizontal resizing at fractional zoom',async({page})=>{
  const data=fixture();
  data.settings.zoom=.8;
  await seed(page,data);
  const canvas=await page.locator('#diagram').boundingBox();
  await page.mouse.move(canvas.x+84,canvas.y+70);
  await page.mouse.down();
  await page.mouse.move(canvas.x+580,canvas.y+260);
  await page.mouse.up();
  await expect(control(page,'centre')).toBeVisible();
  const before=await savedText(page);
  for(const cancel of ['Escape','blur']){
    await dragHandle(page,'e',100,24);
    await expect(shape(page,'service')).not.toHaveAttribute('width','180');
    if(cancel==='Escape')await page.keyboard.press('Escape');
    else await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
    await page.mouse.up();
    await expect(shape(page,'service')).toHaveAttribute('width','180');
    expect(await savedText(page)).toBe(before);
  }
  await dragHandle(page,'e',80,35);
  await page.mouse.up();
  const resized=await saved(page);
  expect(resized.components[1].width).toBeCloseTo(180*680/580);
  expect(resized.components[1].height).toBe(80);
  expect(resized.components[1].y).toBe(120);
  await page.keyboard.press('Escape');
  await shape(page,'service').click();
  expect(await page.locator('#propWidth').evaluate(node=>node.checkValidity())).toBe(true);
});

test('insufficient room reports the issue and leaves the selection and autosave alone',async({page})=>{
  const data=fixture();
  data.components.push({id:'third',name:'Third',shape:'rectangle',x:320,y:290,width:270,height:100});
  await seed(page,data);
  await page.keyboard.press('Control+a');
  const before=await savedText(page);
  await control(page,'gaps-x').click();
  await expect(page.locator('#toast')).toContainText('farther apart');
  await expect(page.locator('.componentGroup.selected')).toHaveCount(3);
  expect(await savedText(page)).toBe(before);
});
