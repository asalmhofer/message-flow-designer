import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {diagram} from '../fixtures/diagram.js';
import {saved,savedText} from './autosaveHelpers.js';
import {openExport,exportFile} from './exportHelpers.js';

const direct=new URL('../../index.html',import.meta.url).href;
const picker=page=>page.getByRole('combobox',{name:'Presentation scenario'});
const preview=page=>page.locator('#exportScenario');
const options=page=>page.locator('#displayOptions summary').click();
function fixture(){
  const {components,messageFlows,settings}=diagram();
  components[0].shape='roundedRectangle';
  messageFlows[0].hiddenInDrawingMode=false;
  const alternative={...messageFlows[1],id:'decline',messageText:'Card rejected',actionText:'Choose a new card',
    sequenceNumber:1,timing:'afterPrevious',processingImageDataUrl:messageFlows[0].processingImageDataUrl};
  return {components,settings:{...settings,animationSpeed:100,animationMode:'step',showScenarioNameInPresentation:true},
    activeScenarioId:'ok',scenarios:[
      {id:'ok',name:'Successful order',messageFlows},
      {id:'no',name:'Payment declined',messageFlows:[alternative],playback:{animationSpeed:72,playbackRate:.5,showProcessingActionInPresentation:true}},
      {id:'empty',name:'Refund',messageFlows:[]},
      {id:'invalid',name:'Timeout',messageFlows:[{...alternative,id:'retry',messageText:''}]}
    ]};
}
async function seed(page,data=fixture(),address='/'){
  await page.goto(address);
  await page.locator('#importInput').setInputFiles({
    name:'Orders.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))
  });
  await expect(page.locator('.flowItem')).toHaveCount(2);
  return saved(page);
}
test.beforeEach(({page})=>{
  page._scenarioErrors=[];
  page.on('pageerror',error=>page._scenarioErrors.push(error.message));
});
test.afterEach(({page})=>expect(page._scenarioErrors).toEqual([]));

test('presenter switches mid-transfer, retains zoom and panel, resets progress and uses the selected settings',async({page})=>{
  const original=await seed(page);
  await page.click('#presentationBtn');
  await page.click('#presentationDetailsBtn');
  await page.click('#presentationFlowTab');
  await page.click('#presentationZoomInBtn');
  const view=await page.locator('#viewport').getAttribute('transform');
  await expect(page.locator('#presentationMessage')).toHaveText('Submit order | Accepted');
  await page.clock.install({time:new Date(2026,1,1)});
  await page.clock.pauseAt(new Date(2026,1,1,0,0,5));
  await page.click('#nextMessageBtn');
  await page.clock.runFor(250);
  await expect(page.locator('.messageToken')).toHaveCount(2);
  await picker(page).selectOption('no');
  await page.clock.runFor(3500);
  await expect(page.locator('.messageToken')).toHaveCount(0);
  await expect(page.locator('#playbackPhase')).toHaveText('Ready');
  await expect(page.locator('#presentationScenarioHeading')).toHaveText('Payment declined');
  await expect(page.locator('#presentationMessage')).toHaveText('Card rejected');
  await expect(page.locator('#presentationFlowPanel')).toBeVisible();
  await expect(page.locator('.timelineMessage')).toHaveCount(1);
  await expect(page.locator('.timelineMessage')).toHaveAttribute('aria-current','step');
  await expect(page.locator('#viewport')).toHaveAttribute('transform',view);
  await expect(page.locator('#speedSelect')).toHaveValue('0.5');
  await expect(page.locator('#showProcessingActionInPresentation')).toBeChecked();
  await page.keyboard.press('ArrowRight');
  await page.clock.runFor(2000);
  await expect(page.locator('#playbackPhase')).toHaveText('Sending');
  await page.clock.runFor(1900);
  await expect(page.locator('#playbackPhase')).toHaveText('Processing');
  await picker(page).selectOption('empty');
  await expect(page.locator('.processingCallout')).toHaveCount(0);
  await expect(page.locator('#startBtn')).toBeDisabled();
  await expect(page.locator('#presentationMessage')).toHaveText('No steps in this scenario');
  await picker(page).selectOption('ok');
  await expect(page.locator('#speedSelect')).toHaveValue('1');
  await expect(page.locator('#showProcessingActionInPresentation')).not.toBeChecked();
  await page.click('#nextMessageBtn');
  await page.clock.runFor(675);
  await expect(page.locator('#playbackPhase')).toHaveText('Finished');
  await picker(page).selectOption('no');
  await page.click('#presentationBtn');
  await expect(page.locator('#scenarioSelect')).toHaveValue('no');
  const data=await saved(page);
  expect(data.components).toEqual(original.components);
  expect(data.settings.zoom).toBe(original.settings.zoom);
  expect(data.activeScenarioId).toBe('no');
  await expect(page.locator('#undoBtn')).toHaveAttribute('title',/^Undo import diagram /);
});

test('legacy presets, heading choice and per-scenario preferences persist through JSON, reload and redo',async({page})=>{
  const data=fixture();
  data.settings.animationSpeed='slow';
  delete data.scenarios[1].playback;
  await seed(page,data,direct);
  await page.click('#presentationBtn');
  await expect(page.locator('#speedSelect')).toHaveValue('1');
  await page.locator('#speedSelect').selectOption('1.5');
  await options(page);
  await page.check('#showProcessingActionInPresentation');
  await page.uncheck('#showScenarioNameInPresentation');
  await options(page);
  await expect(page.locator('#presentationScenarioHeading')).toBeHidden();
  await picker(page).selectOption('no');
  await expect(page.locator('#speedSelect')).toHaveValue('1');
  await expect(page.locator('#showProcessingActionInPresentation')).not.toBeChecked();
  await page.click('#presentationBtn');
  await page.click('#newScenario');
  await page.click('#confirmScenario');
  await page.click('#undoBtn');
  await page.selectOption('#scenarioSelect','ok');
  await expect(page.locator('#redoBtn')).toBeEnabled();
  await page.click('#redoBtn');
  await page.click('#undoBtn');
  await saved(page);
  await page.reload();
  await expect(page.locator('#scenarioSelect')).toHaveValue('no');
  await page.selectOption('#scenarioSelect','ok');
  await expect(page.locator('#speedSelect')).toHaveValue('1.5');
  await expect(page.locator('#showProcessingActionInPresentation')).toBeChecked();
  await expect(page.locator('#showScenarioNameInPresentation')).not.toBeChecked();
  const download=await exportFile(page,'JSON');
  const exported=JSON.parse(await readFile(await download.path(),'utf8'));
  expect(exported.scenarios[0].playback).toEqual({animationSpeed:25,playbackRate:1.5,showProcessingActionInPresentation:true});
  expect(exported.scenarios[1].playback).toEqual({animationSpeed:25,playbackRate:1,showProcessingActionInPresentation:false});
  expect(exported.scenarios[1].messageFlows[0].processingImageDataUrl).toBe(data.scenarios[1].messageFlows[0].processingImageDataUrl);
  expect(exported.settings.showScenarioNameInPresentation).toBe(false);
  await page.locator('#importInput').setInputFiles(await download.path());
  await expect(page.locator('#scenarioSelect')).toHaveValue('ok');
  expect((await saved(page)).scenarios).toEqual(exported.scenarios);
});

test('check scenarios distinguishes empty and invalid flows and can open the affected one',async({page})=>{
  await seed(page);
  await page.click('#validateBtn');
  await expect(page.locator('#scenarioCheckSummary')).toHaveText('2 of 4 scenarios ready to play');
  await expect(page.locator('#scenarioCheckList section span')).toHaveText(['Ready','Ready','Empty','Needs attention']);
  await expect(page.locator('#scenarioCheckList section').last()).toContainText('Flow 1 has no message text');
  await page.getByRole('button',{name:'Open scenario Timeout'}).click();
  await expect(page.locator('#scenarioSelect')).toHaveValue('invalid');
  let error='';
  page.once('dialog',async dialog=>{error=dialog.message();await dialog.dismiss();});
  await page.click('#startBtn');
  expect(error).toContain('Timeout');
  await page.selectOption('#scenarioSelect','ok');
  await page.click('#startBtn');
  await expect(page.locator('#playbackPhase')).toHaveText('Sending');
});

test('scenario-only media selection resets range and result, updates the heading and never changes the editor',async({page})=>{
  await seed(page);
  const original=await savedText(page);
  await openExport(page,'GIF');
  await expect(preview(page)).toHaveValue('ok');
  await page.selectOption('#exportRange','range');
  await expect(page.locator('#exportFrom option')).toHaveText(['1 + 2. Submit order + Accepted']);
  await preview(page).selectOption('no');
  await expect(page.locator('#exportRange')).toHaveValue('all');
  await expect(page.locator('#exportFrom option')).toHaveText(['1. Card rejected']);
  await expect(page.locator('#exportProcessing')).toBeChecked();
  await expect(page.locator('#exportSpeed')).toHaveValue('0.5');
  await expect(page.locator('#exportFilename')).toHaveValue('Orders - Payment declined');
  await page.click('[data-export-format=svg]');
  await page.selectOption('#exportComposition','presentation');
  await expect(page.locator('#exportStatus')).toHaveText('Ready to export');
  const pending=page.waitForEvent('download');
  await page.click('#exportStart');
  const download=await pending;
  expect(download.suggestedFilename()).toBe('Orders - Payment declined.svg');
  const svg=await readFile(await download.path(),'utf8');
  expect(svg).toContain('Payment declined');
  expect(svg).toContain('Card rejected');
  expect(svg).toContain('Choose a new card');
  expect(svg).not.toContain('Submit order');
  await page.fill('#exportFilename','My file');
  await preview(page).selectOption('ok');
  await expect(page.locator('#exportDownload')).toBeHidden();
  await expect(page.locator('#exportFilename')).toHaveValue('My file');
  await page.click('[data-export-format=video]');
  await preview(page).selectOption('empty');
  await expect(page.locator('[data-export-format=png]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('[data-export-format=video]')).toBeDisabled();
  await expect(page.locator('[data-export-format=gif]')).toBeDisabled();
  await expect(page.locator('#exportScenarioIssue')).toContainText('No message flows');
  await preview(page).selectOption('invalid');
  await expect(page.locator('#exportScenarioIssue')).toContainText('no message text');
  await preview(page).selectOption('ok');
  await expect(page.locator('[data-export-format=gif]')).toBeEnabled();
  await page.click('#exportClose');
  expect(await savedText(page)).toBe(original);
});

test('the example keeps both outcomes on one layout with a compact optional heading',async({page})=>{
  await page.goto('/');
  await page.click('#emptyExampleBtn');
  const data=await saved(page);
  expect(data.scenarios.map(s=>s.name)).toEqual(['Successful order','Payment declined']);
  expect(data.scenarios[1].messageFlows.map(f=>f.messageText).slice(-3)).toEqual(['Payment Declined','Release Stock','Order Rejected']);
  await page.setViewportSize({width:425,height:740});
  await page.click('#presentationBtn');
  const header=page.locator('.toolbar');
  await expect(header).toHaveCSS('height','80px');
  await expect(page.locator('#presentationScenarioHeading')).toBeVisible();
  await picker(page).selectOption({label:'Payment declined'});
  await expect(page.locator('#presentationScenarioHeading')).toHaveText('Payment declined');
  expect(await header.evaluate(el=>el.clientWidth>=el.scrollWidth)).toBe(true);
  await options(page);
  await page.uncheck('#showScenarioNameInPresentation');
  await options(page);
  await expect(page.locator('#presentationScenarioHeading')).toBeHidden();
  await expect(header).toHaveCSS('height','80px');
});

for(const format of ['PNG','GIF','Video'])test(format+' exports a presentation from File without switching the live scenario',async({page})=>{
  const data=fixture();
  data.scenarios[1].playback={animationSpeed:100,showProcessingActionInPresentation:false};
  await seed(page,data);
  await openExport(page,format);
  await page.selectOption('#exportComposition','presentation');
  await page.selectOption('#exportSize','640');
  await expect(page.locator('#exportStatus')).toHaveText('Ready to export');
  const before=await page.locator('#exportPreview').evaluate(canvas=>canvas.toDataURL());
  await preview(page).selectOption('no');
  await expect(page.locator('#exportStatus')).toHaveText('Ready to export');
  expect(await page.locator('#exportPreview').evaluate((canvas,original)=>canvas.toDataURL()!==original,before)).toBe(true);
  await expect(page.locator('#exportFrom option')).toHaveText('1. Card rejected');
  const pending=page.waitForEvent('download');
  await page.click('#exportStart');
  const download=await pending;
  expect(download.suggestedFilename()).toMatch(/^Orders - Payment declined\.(png|gif|mp4|webm)$/);
  const bytes=await readFile(await download.path());
  if(format==='PNG')expect(bytes.toString('ascii',1,4)).toBe('PNG');
  else if(format==='GIF')expect(bytes.toString('ascii',0,3)).toBe('GIF');
  else expect(bytes.length).toBeGreaterThan(1024);
  await page.click('#exportClose');
  await page.click('#presentationBtn');
  await expect(picker(page)).toHaveValue('ok');
  await expect(page.locator('#presentationMessage')).toHaveText('Submit order | Accepted');
  expect((await saved(page)).activeScenarioId).toBe('ok');
});
