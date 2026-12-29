import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {diagram} from '../fixtures/diagram.js';
import {saved,stored} from './autosaveHelpers.js';

const direct=new URL('../../index.html',import.meta.url).href;
const select=page=>page.locator('#scenarioSelect');
const rows=page=>page.locator('#flowList .flowItem');
const current=page=>page.locator('#scenarioSelect option:checked');
const shape=(page,id='web')=>page.locator('.componentGroup[data-id="'+id+'"] .componentShape').first();
const load=(page,data)=>page.locator('#importInput').setInputFiles({
  name:'Order.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))
});
async function seed(page,address='/',width=390){
  const data=diagram();
  data.components[0].shape='roundedRectangle';
  data.messageFlows[0].style={color:'#0d9488',thickness:3,lineStyle:'dashed'};
  data.messageFlows[0].labelOffset={x:22,y:-12};
  data.settings.flowPanelWidth=width;
  await page.goto(address);
  await load(page,data);
  await expect(rows(page)).toHaveCount(2);
  return saved(page);
}
async function options(page,action){
  await page.click('#scenarioOptions');
  await page.locator('[data-scenario="'+action+'"]').click();
}
async function duplicate(page){
  await options(page,'duplicate');
  await page.fill('#scenarioName','Rejected');
  await page.click('#confirmScenario');
  await expect(current(page)).toHaveText('Rejected');
  return saved(page);
}

test('legacy flow, unique names, description, cancel, creation and deleting the last alternative',async({page})=>{
  const original=await seed(page);
  expect(original.scenarios).toBeUndefined();
  await expect(current(page)).toHaveText('Default');
  await page.click('#scenarioOptions');
  await expect(page.locator('[data-scenario=delete]')).toBeDisabled();
  await page.locator('[data-scenario=edit]').click();
  await page.fill('#scenarioName',' Successful order ');
  await page.fill('#scenarioNotes','Reserve stock before charging.');
  await page.click('#confirmScenario');
  await expect(current(page)).toHaveText('Successful order');
  await expect(page.locator('#scenarioDescription')).toHaveText('Reserve stock before charging.');
  await page.fill('#flowSearch','Submit');
  await page.click('#newScenario');
  await expect(page.locator('#scenarioName')).toBeFocused();
  await page.fill('#scenarioName','successful ORDER');
  await page.keyboard.press('Enter');
  await expect(page.locator('#scenarioError')).toContainText('already in use');
  await page.fill('#scenarioName','Out of stock');
  await page.keyboard.press('Enter');
  await expect(page.locator('#flowSearch')).toHaveValue('');
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('.componentGroup')).toHaveCount(2);
  await expect(page.locator('#addStepBtn')).toBeEnabled();
  await expect(page.locator('#scenarioDescription')).toBeHidden();
  await options(page,'delete');
  await page.keyboard.press('Escape');
  await expect(current(page)).toHaveText('Out of stock');
  await options(page,'delete');
  await page.click('#confirmScenario');
  await expect(current(page)).toHaveText('Successful order');
  expect((await saved(page)).scenarios[0].messageFlows).toEqual(original.messageFlows);
  await page.click('#undoBtn');
  await expect(current(page)).toHaveText('Out of stock');
  await page.click('#redoBtn');
  await expect(current(page)).toHaveText('Successful order');
  await page.click('#undoBtn');
  await page.click('#undoBtn');
  await page.click('#undoBtn');
  expect((await saved(page)).messageFlows).toEqual(original.messageFlows);
});

test('duplicating and editing steps leaves the original intact across switches, history and reload',async({page})=>{
  const original=await seed(page,direct);
  const copy=await duplicate(page);
  const flow=copy.scenarios[1].messageFlows[0];
  expect(flow).toEqual({...original.messageFlows[0],id:flow.id});
  expect(flow.id).not.toBe(original.messageFlows[0].id);
  expect((await stored(page)).count).toBe(1);
  await page.click('#undoBtn');
  await expect(select(page).locator('option')).toHaveCount(1);
  await page.click('#redoBtn');
  await expect(current(page)).toHaveText('Rejected');
  await page.getByRole('button',{name:'Edit step 1',exact:true}).click();
  await page.getByRole('dialog').getByLabel('Message',{exact:true}).fill('Refuse order');
  await page.click('#okFlowEditorBtn');
  await page.click('#startBtn');
  await expect(page.locator('#stopBtn')).toBeEnabled();
  await select(page).selectOption({label:'Default'});
  await expect(page.locator('#stopBtn')).toBeDisabled();
  await expect(rows(page).first()).toContainText('Submit order');
  const data=await saved(page);
  expect(data.scenarios[0].messageFlows).toEqual(original.messageFlows);
  expect(data.scenarios[1].messageFlows[0].messageText).toBe('Refuse order');
  await page.keyboard.press('Control+z');
  await expect(current(page)).toHaveText('Rejected');
  await expect(rows(page).first()).toContainText('Submit order');
  await page.click('#redoBtn');
  await saved(page);
  await page.reload();
  await expect(current(page)).toHaveText('Rejected');
  await expect(rows(page).first()).toContainText('Refuse order');
  expect((await saved(page)).scenarios).toEqual(data.scenarios);
});

test('copying a member and a filtered group appends independent steps with correct timing at 280px',async({page})=>{
  const original=await seed(page,'/',280);
  await page.click('#newScenario');
  await page.click('#confirmScenario');
  await select(page).selectOption({label:'Default'});
  await rows(page).last().locator('[data-action=toggle-details]').click();
  await page.click('[data-action=copy-step]');
  await expect(page.locator('#scenarioTarget option')).toHaveCount(1);
  await page.click('#confirmScenario');
  await page.fill('#flowSearch','Submit');
  await page.click('[data-action=copy-group]');
  await expect(page.locator('#scenarioHint')).toContainText('all 2 steps');
  await page.click('#confirmScenario');
  const result=await saved(page);
  expect(result.scenarios[0].messageFlows).toEqual(original.messageFlows);
  const steps=result.scenarios[1].messageFlows;
  expect(steps.map(f=>f.timing)).toEqual(['afterPrevious','afterPrevious','withPrevious']);
  expect(steps.map(f=>f.sequenceNumber)).toEqual([1,2,3]);
  expect(steps[1]).toEqual({...original.messageFlows[0],id:steps[1].id,sequenceNumber:2});
  await page.click('#undoBtn');
  expect((await saved(page)).scenarios[1].messageFlows).toHaveLength(1);
  await page.click('#redoBtn');
  await select(page).selectOption({label:'Scenario 2'});
  await expect(rows(page)).toHaveCount(3);
  await expect(page.locator('.parallelGroup .flowItem')).toHaveCount(2);
  await expect(page.locator('#scenarioStats')).toHaveText('3 steps · 1 simultaneous group');
  expect(await page.locator('#flowPane').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
});

test('moving and deleting shared components updates every route, cancelling cut preserves them and undo restores them',async({page})=>{
  await seed(page);
  const before=await duplicate(page);
  await shape(page).click();
  await shape(page,'service').click({modifiers:['Control']});
  await page.keyboard.press('ArrowDown');
  const moved=await saved(page);
  const delta=moved.components[0].y-before.components[0].y;
  expect(delta).toBeGreaterThan(0);
  for(const s of moved.scenarios)expect(s.messageFlows[0].controlPoint.y).toBe(60+delta);
  let warning='';
  page.once('dialog',async dialog=>{warning=dialog.message();await dialog.dismiss();});
  await page.keyboard.press('Control+x');
  expect(warning).toContain('Default — 2 steps');
  expect(warning).toContain('Rejected — 2 steps');
  await expect(page.locator('#pasteBtn')).toBeDisabled();
  expect((await saved(page)).scenarios).toEqual(moved.scenarios);
  page.once('dialog',dialog=>dialog.accept());
  await page.keyboard.press('Delete');
  const empty=await saved(page);
  expect(empty.components).toHaveLength(0);
  expect(empty.scenarios.map(s=>s.messageFlows)).toEqual([[],[]]);
  await page.click('#undoBtn');
  expect((await saved(page)).scenarios).toEqual(moved.scenarios);
  await page.click('#redoBtn');
  expect((await saved(page)).components).toHaveLength(0);
});

test('complete JSON round trip and atomic rejection of broken inactive flows with fallback storage',async({page},info)=>{
  await page.addInitScript(()=>Object.defineProperty(window,'indexedDB',{value:undefined}));
  await seed(page,direct);
  await expect(page.locator('#app')).toHaveAttribute('data-storage','localStorage');
  const original=await duplicate(page);
  const download=page.waitForEvent('download');
  await page.getByLabel('File menu',{exact:true}).click();
  await page.getByRole('button',{name:'Export JSON',exact:true}).click();
  const file=info.outputPath('scenarios.json');
  await (await download).saveAs(file);
  const data=JSON.parse(await readFile(file,'utf8'));
  expect(data.scenarios).toEqual(original.scenarios);
  expect(data.activeScenarioId).toBe(original.activeScenarioId);
  await load(page,diagram());
  await expect(select(page).locator('option')).toHaveCount(1);
  await page.locator('#importInput').setInputFiles(file);
  await expect(current(page)).toHaveText('Rejected');
  expect((await saved(page)).scenarios).toEqual(data.scenarios);
  data.scenarios[0].messageFlows[0].sourceComponentId='missing';
  let message='';
  page.once('dialog',async dialog=>{message=dialog.message();await dialog.dismiss();});
  await load(page,data);
  await expect.poll(()=>message).toContain('Default');
  await page.reload();
  await expect(current(page)).toHaveText('Rejected');
  expect((await saved(page)).scenarios).toEqual(original.scenarios);
});
