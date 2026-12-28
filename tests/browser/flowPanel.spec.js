import {test,expect} from '@playwright/test';
import {diagram} from '../fixtures/diagram.js';
import {saved,savedText} from './autosaveHelpers.js';

const direct=new URL('../../index.html',import.meta.url).href;
const row=(page,id)=>page.locator('#flowList .flowItem[data-flow-id="'+id+'"]');
const list=page=>page.locator('#flowList .flowItem');
const group=page=>page.locator('#flowList .parallelGroup').first();
const numbers=page=>page.locator('#flowList .seqBadge');
const order=async page=>(await saved(page)).messageFlows.map(f=>f.id);
const search=page=>page.getByRole('searchbox',{name:'Search flow steps'});
const dialog=page=>page.locator('#flowEditorModal');
const mode=(page,name)=>page.getByRole('button',{name:name+' view',exact:true});
const original=['m0','m1','m2','m3','m4','m5'];

function fixture(){
  const data=diagram();
  data.settings.flowPanelWidth=390;
  data.components[0].shape='roundedRectangle';
  data.components.push({id:'pay',shape:'umlComponent',name:'Payments',x:200,y:420,width:166,height:80},{id:'stock',shape:'umlComponent',name:'Inventory',x:550,y:420,width:160,height:80});
  data.components[1].name='Order API';
  data.messageFlows=['Submit order','Validate payment','Reserve stock','Confirm order','Record confirmation','Send receipt'].map((messageText,i)=>({
   ...data.messageFlows[0],messageText,sequenceNumber:i+1,id:'m'+i,timing:i===2?'withPrevious':'afterPrevious',hiddenInDrawingMode:i===1,
   sourceComponentId:['web','service','service','pay','stock','service'][i],targetComponentId:['service','pay','stock','service','service','web'][i],actionText:['Create order','Authorise credit card','Check inventory','Mark paid','Update availability','Display confirmation'][i]
  }));
  data.messageFlows[1].style={color:'#0d9488',thickness:4,lineStyle:'dashed',textOpacity:.56};
  data.messageFlows[1].labelOffset={x:-10,y:32};
  return data;
}
async function seed(page,data=fixture(),address='/'){
  await page.goto(address);
  await page.locator('#importInput').setInputFiles({
    name:'Flow panel.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))
  });
  await expect(list(page)).toHaveCount(data.messageFlows.length);
  return saved(page);
}

test.beforeEach(({page})=>{
  page._flowPanelErrors=[];
  page.on('pageerror',error=>page._flowPanelErrors.push(error.message));
});
test.afterEach(({page})=>expect(page._flowPanelErrors).toEqual([]));

test('compact view persists on this device and keeps full step controls accessible',async({page})=>{
  const data=fixture();
  data.settings.flowPanelWidth=280;
  await seed(page,data,direct);
  const before=await savedText(page);
  const first=row(page,'m0');
  const detailed=await first.boundingBox();
  await mode(page,'Compact').click();
  expect((await first.boundingBox()).height).toBeLessThan(detailed.height*.7);
  await expect(first.locator('.flowRoute')).toHaveText('Web UI → Order API');
  await expect(first.locator('[data-action=edit-flow]')).toBeVisible();
  await expect(first.locator('[data-action=toggle-connector-visibility]')).toBeVisible();
  for(const selector of ['#flowTools','.flowPanelBody','.flowItem .flowSummary']){
    expect(await page.locator(selector).evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth+1))).toBe(true);
  }
  expect(await savedText(page)).toBe(before);
  await page.reload();
  await expect(mode(page,'Compact')).toHaveAttribute('aria-pressed','true');
  await first.locator('.expandStep').click();
  await expect(first.locator('.stepReadout')).toContainText('Create order');
  await expect(first.locator('[data-action=duplicate-flow]')).toBeVisible();
  await mode(page,'Detailed').click();
  await expect(first.locator('.flowTiming')).toHaveText('First message');
  await expect(first.locator('.stepReadout')).toContainText('Create order');
});

test('the Flow toolbar offers just search and view controls, preserving grouping and playback',async({page})=>{
  await seed(page);
  const before=await savedText(page);
  await expect(page.locator('#flowTools').getByRole('combobox')).toHaveCount(0);
  await expect(page.locator('#flowTools').getByRole('button')).toHaveCount(2);
  await group(page).locator('.flowGroupToggle').click();
  await expect(row(page,'m1')).toBeHidden();
  for(const [query,steps] of [['  VaLIdate ',['2']],['Web UI',['1','6']],['credit card',['2']],['Inventory',['3','5']]]){
    await search(page).fill(query);
    await expect(numbers(page)).toHaveText(steps);
  }
  await search(page).fill('reserve');
  await expect(numbers(page)).toHaveText(['3']);
  await expect(row(page,'m2')).toBeVisible();
  await expect(group(page).locator('.flowGroupToggle')).toContainText('1 of 2');
  await search(page).fill('credit card');
  await expect(numbers(page)).toHaveText(['2']);
  await expect(page.locator('#flowResults')).toContainText('1 of 6');
  await search(page).fill('no such message');
  await expect(page.locator('.flowEmpty')).toContainText('No matching steps');
  await page.getByRole('button',{name:'Clear search'}).click();
  await expect(search(page)).toBeFocused();
  await expect(row(page,'m1')).toBeHidden();
  await expect(list(page)).toHaveCount(6);
  await search(page).fill('Payments');
  await expect(numbers(page)).toHaveText(['2','4']);
  expect(await savedText(page)).toBe(before);
  await page.getByRole('button',{name:'Start presentation mode',exact:true}).click();
  await expect(page.locator('.timelineMessage')).toHaveCount(5);
  await expect(page.locator('#flowTools')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(numbers(page)).toHaveText(['2','4']);
});

test('a partial list disables pointer, keyboard, detail and editor reordering',async({page})=>{
  await seed(page);
  await search(page).fill('Payments');
  const first=row(page,'m1');
  await expect(first.locator('.flowDragHandle')).toBeDisabled();
  await expect(group(page).locator('.flowGroupGrip')).toBeDisabled();
  await expect(page.locator('.flowInsert')).toHaveCount(0);
  await first.locator('.expandStep').click();
  await expect(first.locator('[data-action=move-up]')).toBeDisabled();
  await expect(first.locator('[data-action=move-down]')).toBeDisabled();
  await first.locator('[data-action=edit-flow]').click();
  await dialog(page).getByText('Routing and step order').click();
  await expect(dialog(page).locator('[data-action=step-order-up]')).toBeDisabled();
  await expect(dialog(page).locator('[data-action=step-order-down]')).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Clear search'}).click();
  await expect(first.locator('.flowDragHandle')).toBeEnabled();
  await expect(group(page).locator('.flowGroupGrip')).toBeEnabled();
  expect(await order(page)).toEqual(original);
});

test('duplicate copies message, visibility, route, label style and processing in a single undo',async({page})=>{
  const before=await seed(page);
  await row(page,'m1').locator('[data-action=duplicate-flow]').click();
  const flows=(await saved(page)).messageFlows;
  expect(flows).toHaveLength(7);
  expect(flows[3].id).not.toBe('m1');
  expect(flows[3]).toEqual({...before.messageFlows[1],sequenceNumber:4,id:flows[3].id});
  await expect(group(page).locator('.flowItem')).toHaveCount(2);
  await expect(row(page,flows[3].id)).toHaveClass(/selected/);
  await page.keyboard.press('Control+z');
  expect((await saved(page)).messageFlows).toEqual(before.messageFlows);
  await page.keyboard.press('Control+y');
  expect((await saved(page)).messageFlows).toEqual(flows);
  await mode(page,'Compact').click();
  await row(page,'m2').locator('.expandStep').click();
  await row(page,'m2').locator('[data-action=duplicate-flow]').click();
  await expect(group(page).locator('.flowItem')).toHaveCount(3);
  const copy=(await saved(page)).messageFlows[3];
  expect(copy).toEqual({...before.messageFlows[2],id:copy.id,sequenceNumber:4});
});

test('insertion previews the right position, rolls back on Escape and commits exactly once',async({page})=>{
  const before=await seed(page);
  const text=await savedText(page);
  const between=page.locator('[data-insert-after=m1]');
  await between.focus();
  await expect(between.locator('svg')).toHaveCSS('opacity','1');
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).locator('[data-edit=timing]')).toHaveValue('withPrevious');
  await dialog(page).locator('[data-edit=messageText]').fill('In parallel');
  await expect(group(page).locator('.flowItem')).toHaveCount(3);
  expect(await savedText(page)).toBe(text);
  await page.keyboard.press('Escape');
  await expect(between).toBeFocused();
  expect(await savedText(page)).toBe(text);
  await expect(list(page)).toHaveCount(6);
  await page.locator('[data-insert-after=m2]').hover();
  await page.locator('[data-insert-after=m2]').click();
  await expect(dialog(page).locator('[data-edit=timing]')).toHaveValue('afterPrevious');
  await dialog(page).locator('[data-edit=messageText]').fill('Record payment');
  await dialog(page).locator('[data-edit=sourceComponentId]').selectOption('service');
  await dialog(page).locator('[data-edit=targetComponentId]').selectOption('pay');
  await dialog(page).locator('[data-edit=actionText]').fill('Ledger entry');
  await dialog(page).getByRole('button',{name:'Add step',exact:true}).click();
  const inserted=(await saved(page)).messageFlows;
  expect(inserted[3]).toMatchObject({sequenceNumber:4,sourceComponentId:'service',targetComponentId:'pay',
    timing:'afterPrevious',messageText:'Record payment',actionText:'Ledger entry'});
  expect(inserted.filter((_,i)=>i!==3).map(f=>f.id)).toEqual(original);
  await page.keyboard.press('Control+z');
  expect((await saved(page)).messageFlows).toEqual(before.messageFlows);
  await page.keyboard.press('Control+y');
  expect((await saved(page)).messageFlows).toEqual(inserted);
});

test('Add step can start a flow and cancel an append without leaking a draft',async({page})=>{
  const data=fixture();
  data.messageFlows=[];
  await seed(page,data);
  await page.locator('#addStepBtn').click();
  await expect(dialog(page).locator('[data-edit=timing]')).toBeDisabled();
  await dialog(page).locator('[data-edit=messageText]').fill('Initial message');
  await page.locator('#okFlowEditorBtn').click();
  const first=await saved(page);
  expect(first.messageFlows[0]).toMatchObject({messageText:'Initial message',sequenceNumber:1,sourceComponentId:'web',targetComponentId:'service'});
  await page.locator('#addStepBtn').click();
  await expect(dialog(page).locator('[data-edit=sourceComponentId]')).toHaveValue('service');
  await page.locator('#cancelFlowEditorBtn').click();
  expect((await saved(page)).messageFlows).toEqual(first.messageFlows);
  await page.keyboard.press('Control+z');
  await expect(list(page)).toHaveCount(0);
});

for(const folded of [false,true])test('dragging a '+(folded?'collapsed':'visible')+' group previews a complete block and preserves its members',async({page})=>{
  const before=await seed(page);
  await mode(page,'Compact').click();
  if(folded)await group(page).locator('.flowGroupToggle').click();
  const grip=group(page).locator('.flowGroupGrip');
  const start=await grip.boundingBox(),end=await row(page,'m3').boundingBox();
  const drag=async()=>{
    await page.mouse.move(start.x+8,start.y+8);
    await page.mouse.down();
    await page.mouse.move(end.x+90,end.y+end.height-4,{steps:10});
  };
  await drag();
  await expect(page.locator('.flowFloatingCard.parallelGroup')).toBeVisible();
  await expect(page.locator('.flowFloatingCard .groupRange')).toHaveText('3–4');
  await expect(group(page)).toHaveClass(/flowDropSlot/);
  await expect(list(page).nth(1)).toHaveAttribute('data-flow-id','m3');
  expect((await saved(page)).messageFlows).toEqual(before.messageFlows);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await order(page)).toEqual(original);
  await expect(page.locator('.flowFloatingCard')).toHaveCount(0);
  await drag();
  await page.mouse.up();
  expect(await order(page)).toEqual(['m0','m3','m1','m2','m4','m5']);
  await expect(group(page).locator('.flowGroupToggle')).toHaveAttribute('aria-expanded',String(!folded));
  await expect(grip).toBeFocused();
  expect((await saved(page)).messageFlows.map(f=>f.timing)).toEqual(['afterPrevious','afterPrevious','afterPrevious','withPrevious','afterPrevious','afterPrevious']);
  await page.keyboard.press('Control+z');
  expect((await saved(page)).messageFlows).toEqual(before.messageFlows);
});

test('keyboard group moves cross a neighbouring group in one action and survive a reload',async({page})=>{
  const data=fixture();
  data.messageFlows[4].timing='withPrevious';
  await seed(page,data);
  const grip=page.locator('[data-group-id=m1] .flowGroupGrip');
  await grip.press('Alt+ArrowDown');
  expect(await order(page)).toEqual(['m0','m3','m4','m1','m2','m5']);
  await expect(grip).toBeFocused();
  await expect(page.locator('.flowGroupGrip')).toHaveCount(2);
  await grip.press('Alt+ArrowUp');
  expect(await order(page)).toEqual(original);
  await grip.press('Alt+ArrowUp');
  expect(await order(page)).toEqual(['m1','m2','m0','m3','m4','m5']);
  await page.reload();
  await expect(list(page).first()).toHaveAttribute('data-flow-id','m1');
  await expect(group(page).locator('.groupRange')).toHaveText('1–2');
});
