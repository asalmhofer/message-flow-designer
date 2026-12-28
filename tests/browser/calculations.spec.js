import {test,expect} from '@playwright/test';
import {diagram} from '../fixtures/diagram.js';
import {saved} from './autosaveHelpers.js';

function sample(){
  const data=diagram();
  data.components[0].shape='roundedRectangle';
  data.messageFlows[0].hiddenInDrawingMode=false;
  data.settings.animationSpeed=1;
  return data;
}

async function load(page,data){
  await page.locator('#importInput').setInputFiles({
    name:'Calculations.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))
  });
  await expect(page.locator('.flowItem').first().locator('.flowName')).toHaveText(data.messageFlows[0].messageText);
  await saved(page);
}

test('editor redraws and live playback reuse calculations until an edit changes their inputs',async({page})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  // Count real callbacks at the module boundary without production instrumentation.
  await page.addInitScript(()=>{
    window.counts={groupFlows:0,measureLabel:0,layoutLabels:0,buildPath:0};
    Object.defineProperty(window,'MessageFlowCalculations',{set(module){
      Object.defineProperty(window,'MessageFlowCalculations',{value:{
        create(callbacks){
          const counted={};
          for(const [key,callback] of Object.entries(callbacks)){
            counted[key]=(...args)=>{window.counts[key]++;return callback(...args);};
          }
          return module.create(counted);
        }
      }});
    },configurable:true});
  });
  await page.clock.install();
  await page.goto('/');
  await load(page,sample());
  const counts=()=>page.evaluate(()=>window.counts);
  const initial=await counts();
  expect(initial.buildPath).toBe(2);
  expect(initial.measureLabel).toBe(2);
  expect(initial.layoutLabels).toBeGreaterThan(0);
  expect(initial.groupFlows).toBeGreaterThan(0);
  await page.evaluate(()=>{for(let i=0;i<5;i++)window.dispatchEvent(new Event('resize'));});
  await page.locator('#startBtn').click();
  await expect(page.locator('.messageToken')).toHaveCount(2);
  await page.clock.runFor(450);
  await page.locator('#stopBtn').click();
  expect(await counts()).toEqual(initial);
  const path=page.locator('#path-request'),original=await path.getAttribute('d');
  await page.locator('.componentGroup[data-id=web] .componentShape').click();
  await page.keyboard.press('Shift+ArrowDown');
  await expect(path).not.toHaveAttribute('d',original);
  expect(await counts()).toEqual({...initial,buildPath:initial.buildPath+2,layoutLabels:initial.layoutLabels+1});
  await page.locator('#undoBtn').click();
  await expect(path).toHaveAttribute('d',original);
  expect(errors).toEqual([]);
});

test('direct-open imports with reused IDs, popup edits, cancellation and history refresh cached data',async({page})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(new URL('../../index.html',import.meta.url).href);
  const data=sample();
  await load(page,data);
  const path=page.locator('#path-request'),original=await path.getAttribute('d');
  const label=page.locator('.flowLabel[data-id=request]');
  const timeline=page.locator('#presentationTimeline .timelineMessage');
  await expect(timeline).toHaveCount(1);
  data.components[1].x+=80;
  data.messageFlows[0].messageText='Another request';
  data.messageFlows[1].timing='afterPrevious';
  await load(page,data);
  await expect(label).toHaveText('Another request');
  await expect(timeline).toHaveCount(2);
  await expect(path).not.toHaveAttribute('d',original);
  const updated=await path.getAttribute('d');
  await page.locator('.flowItem[data-flow-id=response] [data-action=edit-flow]').click();
  await page.locator('#flowEditorBody [data-edit=timing]').selectOption('withPrevious');
  await expect(timeline).toHaveCount(1);
  await page.locator('#cancelFlowEditorBtn').click();
  await expect(timeline).toHaveCount(2);
  await page.locator('#undoBtn').click();
  await expect(path).toHaveAttribute('d',original);
  await expect(label).toHaveText('Submit order');
  await expect(timeline).toHaveCount(1);
  await page.locator('#redoBtn').click();
  await expect(path).toHaveAttribute('d',updated);
  await expect(label).toHaveText('Another request');
  await expect(timeline).toHaveCount(2);
  expect(errors).toEqual([]);
});
