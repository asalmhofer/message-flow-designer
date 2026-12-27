import {test,expect} from '@playwright/test';
import {diagram} from '../fixtures/diagram.js';
import {saved} from './autosaveHelpers.js';

const direct=new URL('../../index.html',import.meta.url).href;
const bar=page=>page.locator('#selectionToolbar');
const tool=(page,id)=>bar(page).locator('[data-tool="'+id+'"]');
const panel=page=>page.locator('#selectionPopover');
const shape=(page,id)=>page.locator('.componentGroup[data-id="'+id+'"] .componentShape').first();
const label=(page,id)=>page.locator('.flowLabelGroup[data-id="'+id+'"]');
const style={borderColor:'#134cb8',borderWidth:3,borderStyle:'dashed',fillColor:'#dbeafe',fontSize:18,textColor:'#123580',textAlign:'right'};
function fixture(){
  const data=diagram();
  Object.assign(data.settings,{zoom:1,panX:0,panY:0,snapToGrid:false,flowPanelWidth:340});
  Object.assign(data.components[0],{shape:'roundedRectangle',width:144,height:80,x:132,y:202,...style});
  Object.assign(data.components[1],{x:380,y:342,name:'Payment API'});
  data.components.push({id:'db',name:'Database',shape:'cylinder',x:664,y:202,width:144,height:80,fillColor:'#fdf2d5'});
  data.messageFlows[1].targetComponentId='db';
  data.messageFlows[0].hiddenInDrawingMode=false;
  return data;
}
async function seed(page,data=fixture(),address='/'){
  await page.goto(address);
  await page.locator('#importInput').setInputFiles({
    name:'Toolbar.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))
  });
  await expect(page.locator('.componentGroup')).toHaveCount(data.components.length);
  return saved(page);
}
async function colour(page,action,hex){
  await tool(page,action).click();
  await page.getByRole('button',{name:'Use '+hex,exact:true}).click();
  await page.getByRole('button',{name:'Done',exact:true}).click();
}
test.beforeEach(({page})=>{
  page._selectionErrors=[];
  page.on('pageerror',error=>page._selectionErrors.push(error.message));
});
test.afterEach(({page})=>expect(page._selectionErrors).toEqual([]));

test('component actions share the colour preview, duplicate, and connect commands',async({page})=>{
  const before=await seed(page);
  await shape(page,'web').click();
  await expect(bar(page)).toHaveAttribute('data-kind','component');
  await tool(page,'fill').click();
  await page.locator('[data-swatch="#f3e8ff"]').click();
  await expect(shape(page,'web')).toHaveAttribute('fill','#f3e8ff');
  await page.keyboard.press('Escape');
  expect((await saved(page)).components).toEqual(before.components);
  await expect(shape(page,'web')).toHaveAttribute('fill',style.fillColor);
  await colour(page,'border','#0d9488');
  expect((await saved(page)).components[0].borderColor).toBe('#0d9488');
  await tool(page,'duplicate').click();
  await expect(page.locator('.componentGroup')).toHaveCount(4);
  await page.keyboard.press('Control+z');
  await shape(page,'web').click();
  await tool(page,'connect').click();
  await expect(bar(page)).toBeHidden();
  await shape(page,'db').click();
  expect((await saved(page)).messageFlows[2]).toMatchObject({sourceComponentId:'web',targetComponentId:'db'});
});

test('Connect chooses the facing port and can add a new neighbour from empty space',async({page})=>{
  await seed(page);
  await shape(page,'db').click();
  await tool(page,'connect').click();
  await shape(page,'web').hover();
  const preview=await page.locator('.connectionDraftPreview').getAttribute('d');
  await shape(page,'web').click();
  const link=(await saved(page)).messageFlows.at(-1);
  expect(link.sourcePortId).toMatch(/^left/);
  expect(link.targetPortId).toMatch(/^right/);
  await expect(page.locator('#path-'+link.id)).toHaveAttribute('d',preview);
  await shape(page,'web').click();
  await tool(page,'connect').click();
  await page.locator('#diagram').click({position:{x:205,y:433}});
  await expect(page.getByRole('dialog',{name:'Add connected component'})).toBeVisible();
  await expect(page.getByRole('searchbox')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.inlineEditor')).toBeFocused();
  await page.locator('.inlineEditor').fill('New neighbour');
  await page.keyboard.press('Enter');
  const result=await saved(page);
  expect(result.components.at(-1)).toMatchObject({...style,name:'New neighbour',width:144,height:80});
  expect(result.messageFlows.at(-1).sourcePortId).toMatch(/^bottom/);
});

test('one click paints exactly one compatible target and one undo restores it',async({page})=>{
  const before=await seed(page);
  await shape(page,'web').click();
  await tool(page,'paint').click();
  await label(page,'response').click();
  await expect(tool(page,'paint')).toHaveAttribute('aria-pressed','true');
  await shape(page,'service').click();
  await expect(tool(page,'paint')).toHaveAttribute('aria-pressed','false');
  const after=await saved(page);
  expect(after.components[1]).toMatchObject({...style,name:'Payment API',x:380,y:342,width:180,height:80});
  expect(after.messageFlows).toEqual(before.messageFlows);
  await shape(page,'db').click();
  expect((await saved(page)).components[2]).toEqual(before.components[2]);
  await page.keyboard.press('Control+z');
  expect((await saved(page)).components).toEqual(before.components);
  await page.keyboard.press('Control+y');
  expect((await saved(page)).components).toEqual(after.components);
});

test('double-click keeps the painter active until Escape when opened from disk',async({page})=>{
  await seed(page,fixture(),direct);
  await shape(page,'web').click();
  await tool(page,'paint').dblclick();
  await shape(page,'service').click();
  await shape(page,'db').click();
  await expect(tool(page,'paint')).toHaveAttribute('aria-pressed','true');
  await page.keyboard.press('Escape');
  await expect(tool(page,'paint')).toHaveAttribute('aria-pressed','false');
  const painted=await saved(page);
  expect(painted.components[1]).toMatchObject(style);
  expect(painted.components[2]).toMatchObject({...style,shape:'cylinder',name:'Database'});
  await page.reload();
  await expect(shape(page,'db')).toHaveAttribute('fill',style.fillColor);
  await expect(page.locator('#canvasWrap')).not.toHaveAttribute('data-painter','component');
});

test('formatting shortcuts apply to a selection without overwriting the component clipboard',async({page})=>{
  const before=await seed(page);
  await shape(page,'db').click();
  await page.keyboard.press('Control+c');
  await shape(page,'web').click();
  await page.keyboard.press('Control+Shift+c');
  await shape(page,'service').click();
  await shape(page,'db').click({modifiers:['Control']});
  await page.keyboard.press('Control+Shift+v');
  const after=await saved(page);
  expect(after.components[1]).toMatchObject(style);
  expect(after.components[2]).toMatchObject(style);
  await page.keyboard.press('Control+Shift+v');
  await page.keyboard.press('Control+z');
  expect((await saved(page)).components).toEqual(before.components);
  await page.keyboard.press('Control+v');
  const pasted=await saved(page);
  expect(pasted.components).toHaveLength(4);
  expect(pasted.components[3]).toMatchObject({shape:'cylinder',fillColor:'#fdf2d5'});
});

test('More offers keyboard navigation and matching paste targets',async({page})=>{
  await seed(page);
  const paste=panel(page).locator('[data-tool=pasteFormat]');
  await shape(page,'web').click();
  await tool(page,'more').click();
  await expect(paste).toBeDisabled();
  await page.keyboard.press('ArrowDown');
  await expect(panel(page).locator('[data-tool=text]')).toBeFocused();
  await panel(page).locator('[data-tool=copyFormat]').click();
  await label(page,'response').click();
  await tool(page,'more').click();
  await expect(paste).toBeDisabled();
  await page.keyboard.press('Escape');
  await shape(page,'db').click();
  await tool(page,'more').click();
  await paste.click();
  expect((await saved(page)).components[2]).toMatchObject(style);
});

test('multi-selection toolbar uses the first size reference, alignment, gaps and mixed colours',async({page})=>{
  await seed(page);
  await shape(page,'web').click();
  await shape(page,'service').click({modifiers:['Control']});
  await expect(tool(page,'distribute')).toBeDisabled();
  await shape(page,'db').click({modifiers:['Control']});
  await expect(bar(page)).toHaveAttribute('data-kind','multi');
  await expect(tool(page,'fill').locator('.mixed')).toHaveCount(1);
  await colour(page,'fill','#ffedd5');
  for(const [section,action] of [['match','match-width'],['align','top'],['distribute','gaps-x']]){
    await tool(page,section).click();
    await panel(page).locator('[data-layout="'+action+'"]').click();
    await expect(panel(page)).toBeHidden();
  }
  const after=await saved(page);
  expect(after.components.map(c=>c.x)).toEqual([132,398,664]);
  for(const c of after.components)expect(c).toMatchObject({y:202,width:144,fillColor:'#ffedd5'});
});

test('connection actions and painting a hidden step preserve route and processing',async({page})=>{
  const data=fixture();
  data.messageFlows[0].hiddenInDrawingMode=true;
  const before=await seed(page,data);
  await label(page,'response').click();
  await tool(page,'edit').click();
  await expect(page.locator('#flowEditorModal')).toBeVisible();
  await expect(bar(page)).toBeHidden();
  await page.keyboard.press('Escape');
  await colour(page,'line','#7c3aed');
  for(const [toolName,value] of [['lineStyle','dotted'],['thickness','4']]){
    await tool(page,'style').click();
    await panel(page).locator('[data-tool="'+toolName+'"][data-value="'+value+'"]').click();
  }
  await tool(page,'paint').click();
  await page.locator('.flowItem[data-flow-id=request] .flowRoute').click();
  const after=await saved(page);
  const {style:painted,...request}=after.messageFlows[0];
  expect(painted).toMatchObject({color:'#7c3aed',thickness:4,lineStyle:'dotted'});
  const expected={...before.messageFlows[0]};
  delete expected.style;
  expect(request).toEqual(expected);
  await expect(page.locator('#path-request')).toHaveCount(0);
  await tool(page,'visibility').click();
  await expect(page.locator('#path-request')).toHaveCount(1);
  await tool(page,'visibility').click();
  await expect(page.locator('#path-request')).toHaveCount(0);
  await tool(page,'delete').click();
  await expect(page.locator('.flowItem')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(page.locator('.flowItem')).toHaveCount(2);
});

test('toolbar and More stay within a small canvas, hide during drag and stay out of presentations',async({page})=>{
  await page.setViewportSize({width:980,height:650});
  const data=fixture();
  Object.assign(data.components[0],{x:72,y:4});
  await seed(page,data);
  const web=shape(page,'web');
  await web.click();
  await tool(page,'paint').click();
  const hint=await page.locator('#drawingHint').boundingBox();
  expect(hint.y+hint.height).toBeLessThan((await page.locator('#animationBar').boundingBox()).y);
  await page.keyboard.press('Escape');
  await tool(page,'more').click();
  for(const item of [bar(page),panel(page)]){
    const bounds=await page.locator('#canvasWrap').boundingBox();
    const box=await item.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(bounds.x);
    expect(box.y).toBeGreaterThanOrEqual(bounds.y);
    expect(box.x+box.width).toBeLessThanOrEqual(bounds.x+bounds.width);
    expect(box.y+box.height).toBeLessThanOrEqual(bounds.y+bounds.height);
  }
  await page.keyboard.press('Escape');
  await expect(tool(page,'more')).toBeFocused();
  const box=await web.boundingBox();
  await page.mouse.move(box.x+60,box.y+55);
  await page.mouse.down();
  await page.mouse.move(box.x+90,box.y+120,{steps:4});
  await expect(bar(page)).toBeHidden();
  await page.mouse.up();
  await expect(bar(page)).toBeVisible();
  await page.getByRole('button',{name:'Start presentation mode',exact:true}).click();
  await expect(bar(page)).toBeHidden();
});
