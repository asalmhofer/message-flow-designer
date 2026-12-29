import {test,expect} from '@playwright/test';
import {diagram} from '../fixtures/diagram.js';
import {saved} from './autosaveHelpers.js';
import {openExport,exportFile} from './exportHelpers.js';
import {readFile} from 'node:fs/promises';

async function seed(page,data){
  await page.goto('/');
  await page.locator('#importInput').setInputFiles({name:'Timing.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await expect(page.locator('.flowItem')).toHaveCount(data.messageFlows.length);
  await saved(page);
}
function timed(){
  const data=diagram();
  data.components[0].shape='roundedRectangle';
  Object.assign(data.settings,{loopAnimation:false,timingDefaults:{travelMs:400,arrivalMs:100,delayMs:200}});
  data.messageFlows[0].animationTiming={processingMs:300,checkpoint:true};
  data.messageFlows[1].animationTiming={processingMs:700,checkpoint:true};
  data.messageFlows.push({...data.messageFlows[1],timing:'afterPrevious',id:'finish',sequenceNumber:3,
    animationTiming:{travelMs:800,arrivalMs:0,processingMs:0,delayMs:0}});
  return data;
}
async function edit(page){
  await page.getByRole('button',{name:'Edit step 1',exact:true}).click();
  await page.locator('.animationTiming summary').click();
  return page.locator('.animationTiming');
}
async function defaults(page){
  await page.locator('#scenarioOptions').click();
  await page.locator('[data-scenario=timing]').click();
  return page.locator('#scenarioTiming');
}
const field=(panel,name)=>panel.locator('[data-duration='+name+'Ms]');

const boundary=(panel,pair)=>panel.getByRole('slider',{name:pair+' boundary'});
async function grab(page,panel,pair){
  const handle=boundary(panel,pair);
  await handle.scrollIntoViewIfNeeded();
  const box=await handle.boundingBox(),track=await panel.locator('.timingTrack').boundingBox();
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  return fraction=>page.mouse.move(x+track.width*fraction,y-40,{steps:4});
}

test('automatic and built-in timings use tenths before editing, after reset and on save',async({page})=>{
  const data=diagram();
  data.messageFlows.splice(1);
  await seed(page,data);
  const panel=await defaults(page);
  const travel=field(panel,'travel'),arrival=field(panel,'arrival');
  await expect(travel).toHaveAttribute('placeholder','1.6');
  await expect(arrival).toHaveAttribute('placeholder','0.7');
  await expect(travel).toHaveAttribute('min','0.1');
  await expect(travel).toHaveAttribute('step','0.1');
  await travel.press('ArrowDown');
  await expect(travel).toHaveValue('1.5');
  await panel.getByRole('button',{name:'Increase arrival duration by 0.1 seconds'}).click();
  await expect(arrival).toHaveValue('0.8');
  await arrival.fill('0.65');
  await expect(panel.locator('[data-preview-step]')).toBeDisabled();
  await page.locator('#confirmScenario').click();
  await expect(arrival).toBeFocused();
  await panel.locator('[data-reset-timing]').click();
  await expect(arrival).toHaveAttribute('placeholder','0.7');
  await expect(arrival).toHaveValue('');
  await page.locator('#cancelScenario').click();

  const editor=await edit(page);
  await expect(editor.locator('.timingClock')).toHaveText('3.2 s');
  await expect(field(editor,'travel')).toHaveAttribute('placeholder','1.6');
  await boundary(editor,'Travel / Arrival').press('ArrowRight');
  await expect(field(editor,'travel')).toHaveValue('1.7');
  await expect(field(editor,'arrival')).toHaveValue('0.6');
  await field(editor,'processing').fill('0.125');
  await expect(editor.locator('.durationState').nth(2)).toHaveText('Use 0.1 s steps');
  await page.locator('#okFlowEditorBtn').click();
  await expect(field(editor,'processing')).toBeFocused();
  await field(editor,'processing').fill('0.3');
  await page.locator('#okFlowEditorBtn').click();
  expect((await saved(page)).messageFlows[0].animationTiming).toEqual({travelMs:1700,arrivalMs:600,processingMs:300});
});

test('dragging a boundary shifts tenths live, preserves the total and saves one undoable edit',async({page})=>{
  const data=diagram();
  data.messageFlows.splice(1);
  data.settings.timingDefaults={travelMs:1200,arrivalMs:650,processingMs:900,delayMs:250};
  await seed(page,data);
  const editor=await edit(page);
  await editor.locator('[data-preview-step]').click();
  const move=await grab(page,editor,'Travel / Arrival');
  await move(.11);
  await expect(editor.locator('[data-preview-step]')).toHaveText('Preview step');
  await expect(field(editor,'travel')).toHaveValue('1.5');
  await expect(field(editor,'arrival')).toHaveValue('0.4');
  await expect(editor.locator('.timingAdjustment')).toHaveText('Travel 1.5 s · Arrival 0.4 s');
  await expect(editor.locator('.timingClock')).toHaveText('3.1 s');
  await expect(boundary(editor,'Travel / Arrival')).toHaveAttribute('aria-valuenow','1.5');
  await move(0);
  await expect(field(editor,'travel')).toHaveValue('');
  await expect(field(editor,'arrival')).toHaveValue('');
  await move(-.1);
  await page.mouse.up();
  await expect(field(editor,'processing')).toHaveValue('');
  await expect(field(editor,'delay')).toHaveValue('');
  await page.locator('#okFlowEditorBtn').click();
  expect((await saved(page)).messageFlows[0].animationTiming).toEqual({travelMs:900,arrivalMs:1000});
  await page.keyboard.press('Control+z');
  expect((await saved(page)).messageFlows[0].animationTiming).toBeUndefined();
});

test('Escape restores the exact draft, skipped phases stay off and keyboard edits respect limits',async({page})=>{
  const data=diagram();
  data.messageFlows.splice(1);
  data.messageFlows[0].animationTiming={arrivalMs:0,processingMs:750,checkpoint:true};
  data.settings.timingDefaults={travelMs:1250};
  await seed(page,data);
  const editor=await edit(page);
  const handle=boundary(editor,'Travel / Processing');
  await expect(editor.getByRole('slider')).toHaveCount(1);
  const move=await grab(page,editor,'Travel / Processing');
  await move(-.2);
  await expect(field(editor,'processing')).toHaveValue('1.2');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(handle).toBeFocused();
  await expect(field(editor,'travel')).toHaveValue('');
  await expect(field(editor,'processing')).toHaveValue('0.8');
  await handle.press('ArrowRight');
  await expect(field(editor,'travel')).toHaveValue('1.4');
  await expect(field(editor,'processing')).toHaveValue('0.7');
  await expect(editor.locator('.timingReadout')).toContainText('Editor 2.1 s + pause · Presentation 1.4 s + pause');
  await handle.press('End');
  await expect(field(editor,'processing')).toHaveValue('0.1');
  await handle.press('Home');
  await expect(field(editor,'travel')).toHaveValue('0.1');
  await expect(field(editor,'arrival')).toHaveValue('0.0');
  await expect(editor.locator('[data-checkpoint]')).toBeChecked();
  await field(editor,'travel').fill('0');
  await expect(editor.getByRole('slider')).toHaveCount(0);
  await page.locator('#cancelFlowEditorBtn').click();
  expect((await saved(page)).messageFlows[0].animationTiming).toEqual(data.messageFlows[0].animationTiming);
});

test('shared timing stops at other messages and leaves shorter individual actions untouched',async({page})=>{
  const data=timed();
  data.messageFlows[1].animationTiming.travelMs=315;
  data.messageFlows[1].animationTiming.arrivalMs=119;
  data.messageFlows[0].animationTiming.travelMs=500;
  data.messageFlows[0].animationTiming.arrivalMs=400;
  await seed(page,data);
  const editor=await edit(page);
  await expect(boundary(editor,'Arrival / Processing')).toHaveAttribute('aria-disabled','true');
  await expect(boundary(editor,'Processing / Delay')).toHaveAttribute('aria-disabled','true');
  const move=await grab(page,editor,'Travel / Arrival');
  await move(-.3);
  await expect(field(editor,'travel')).toHaveValue('0.3');
  await expect(field(editor,'arrival')).toHaveValue('0.6');
  await move(.35);
  await page.mouse.up();
  await expect(field(editor,'travel')).toHaveValue('0.8');
  await expect(field(editor,'arrival')).toHaveValue('0.1');
  await expect(editor.locator('.timingReadout')).toContainText('Group · Editor 1.8 s + pause');
  await page.locator('#okFlowEditorBtn').click();
  const {messageFlows}=await saved(page);
  expect(messageFlows[0].animationTiming).toEqual({travelMs:800,arrivalMs:100,processingMs:300,checkpoint:true});
  expect(messageFlows[1].animationTiming).toEqual(data.messageFlows[1].animationTiming);
});

test('scenario dividers handle narrow segments, cancellation and the maximum duration',async({page})=>{
  const data=diagram();
  data.settings.timingDefaults={travelMs:1000,arrivalMs:100,processingMs:900,delayMs:100};
  await seed(page,data);
  await page.setViewportSize({width:390,height:815});
  const panel=await defaults(page);
  const move=await grab(page,panel,'Arrival / Processing');
  await move(.14);
  await expect(field(panel,'arrival')).toHaveValue('0.4');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(field(panel,'arrival')).toHaveValue('0.1');
  await field(panel,'travel').fill('599.9');
  await field(panel,'arrival').fill('0.5');
  const handle=boundary(panel,'Travel / Arrival');
  await handle.press('End');
  await expect(field(panel,'travel')).toHaveValue('600.0');
  await expect(field(panel,'arrival')).toHaveValue('0.4');
  await expect(handle).toHaveAttribute('aria-valuemax','600');
  await page.locator('#confirmScenario').click();
  expect((await saved(page)).settings.timingDefaults).toEqual({travelMs:600000,arrivalMs:400,processingMs:900,delayMs:100});
});

test('spinners start on tenths for older values and reset a single field without changing other settings',async({page})=>{
  const data=timed();
  data.messageFlows[0].animationTiming.arrivalMs=650;
  await seed(page,data);
  const panel=await defaults(page);
  await panel.getByRole('button',{name:'Increase travel duration by 0.1 seconds'}).click();
  await expect(field(panel,'travel')).toHaveValue('0.5');
  await panel.getByRole('button',{name:'Reset travel duration'}).click();
  await expect(field(panel,'travel')).toHaveValue('');
  await expect(panel.locator('.durationState').first()).toHaveText('Automatic');
  await page.locator('#cancelScenario').click();
  await page.locator('.flowItem').first().locator('.flowRoute').click();
  await page.getByRole('tab',{name:'Properties',exact:true}).click();
  await expect(page.locator('#propertiesPanel [data-duration],#propertiesPanel [data-preview-step]')).toHaveCount(0);
  await page.locator('#editSelectedFlow').click();
  const editor=page.locator('.animationTiming');
  await editor.locator('summary').click();
  const travel=field(editor,'travel'),arrival=field(editor,'arrival');
  await expect(travel).toHaveAttribute('placeholder','0.4');
  await expect(arrival).toHaveValue('0.7');
  await arrival.press('ArrowUp');
  await expect(arrival).toHaveValue('0.8');
  await arrival.press('ArrowDown');
  await expect(arrival).toHaveValue('0.7');
  await travel.hover();
  await travel.dispatchEvent('wheel',{deltaY:-100});
  await expect(travel).toHaveValue('');
  await travel.focus();
  await page.mouse.wheel(0,-100);
  await expect(travel).toHaveValue('0.5');
  await editor.getByRole('button',{name:'Decrease travel duration by 0.1 seconds'}).click();
  await expect(travel).toHaveValue('0.4');
  await editor.getByRole('button',{name:'Reset travel duration'}).click();
  await expect(travel).toHaveValue('');
  await expect(editor.locator('.durationState').first()).toHaveText('Scenario default');
  await field(editor,'delay').fill('0.1234');
  await expect(editor.locator('[data-preview-step]')).toBeDisabled();
  await page.locator('#okFlowEditorBtn').click();
  await expect(field(editor,'delay')).toBeFocused();
  await field(editor,'delay').fill('0');
  await expect(editor.locator('.durationState').last()).toContainText('Off');
  await page.locator('#okFlowEditorBtn').click();
  expect((await saved(page)).messageFlows[0].animationTiming).toEqual({arrivalMs:700,processingMs:300,delayMs:0,checkpoint:true});
});

test('miniature and proportional segments follow the current draft and support keyboard focus',async({page})=>{
  const data=timed();
  data.components[1].shape='cylinder';
  await seed(page,data);
  const editor=await edit(page),studio=editor.locator('.timingStudio');
  await expect(studio.locator('.timingSource')).toHaveText('Web UI');
  await expect(studio.locator('.timingTarget path.componentShape')).toHaveAttribute('fill','#dcfce7');
  await expect(studio.locator('.timingTarget')).toHaveText('Service');
  await expect(studio.locator('.timingMessage')).toHaveText('Submit order');
  const track=studio.locator('.timingTrack'),travel=track.locator('[data-phase=transfer]');
  const ratio=async()=> (await travel.boundingBox()).width/(await track.boundingBox()).width;
  expect(await ratio()).toBeCloseTo(400/1400,3);
  await travel.hover();
  await expect(studio).toHaveAttribute('data-highlight','transfer');
  await travel.click();
  await expect(field(editor,'travel')).toBeFocused();
  await field(editor,'travel').fill('1.0');
  expect(await ratio()).toBeCloseTo(.5,3);
  await page.locator('#flowEditorBody [data-edit=messageText]').fill('<Draft> & Retry');
  await expect(studio.locator('.timingMessage')).toHaveText('<Draft> & Retry');
  await page.locator('#flowEditorBody [data-edit=targetComponentId]').selectOption('web');
  await expect(studio.locator('.timingTarget')).toHaveText('Web UI');
  await expect(field(editor,'travel')).toHaveValue('1.0');
  await page.locator('#cancelFlowEditorBtn').click();
  expect((await saved(page)).messageFlows[0].targetComponentId).toBe('service');
});

test('miniature preview follows live group timing, honors shorter actions and stays separate from playback',async({page})=>{
  await seed(page,timed());
  const before=await saved(page);
  const editor=await edit(page),studio=editor.locator('.timingStudio');
  const preview=studio.locator('[data-preview-step]');
  await page.clock.install({time:new Date(2026,1,1)});
  await page.clock.pauseAt(new Date(2026,1,1,0,0,5));
  await preview.click();
  const token=studio.locator('.timingDot'),start=(await token.boundingBox()).x;
  await page.clock.runFor(250);
  expect((await token.boundingBox()).x).toBeGreaterThan(start);
  await expect(studio).toHaveAttribute('data-playing','transfer');
  await page.clock.runFor(200);
  await expect(studio).toHaveAttribute('data-playing','arrived');
  await page.clock.runFor(150);
  await expect(studio).toHaveAttribute('data-playing','processing');
  const width=(await studio.locator('.timingWork span').boundingBox()).width;
  await page.clock.runFor(115);
  expect((await studio.locator('.timingWork span').boundingBox()).width).toBeGreaterThan(width);
  await page.clock.runFor(190);
  await expect(studio.locator('.timingStatus')).toHaveText('Waiting for group');
  await page.clock.runFor(350);
  await expect(studio).toHaveAttribute('data-playing','delay');
  await page.clock.runFor(210);
  await expect(studio.locator('.timingStatus')).toHaveText('Presenter pause');
  await expect(preview).toHaveText('Preview step');
  await expect(page.locator('#playbackLayer > *')).toHaveCount(0);
  await preview.click();
  await field(editor,'delay').fill('0.9');
  await expect(preview).toHaveText('Preview step');
  await preview.click();
  await editor.locator('summary').click();
  await expect(studio).toHaveAttribute('data-playing','');
  await editor.locator('summary').click();
  await preview.click();
  await page.locator('#cancelFlowEditorBtn').click();
  await page.clock.runFor(4000);
  await expect(studio).toHaveAttribute('data-playing','');
  expect(await saved(page)).toEqual(before);
});

test('timing popups fit narrow screens, skip disabled phases and respect reduced motion',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  const data=diagram();
  data.messageFlows.splice(1);
  data.messageFlows[0].animationTiming={travelMs:450,arrivalMs:0,processingMs:0,delayMs:0};
  data.components[0].name='Long component name '.repeat(5);
  data.components[1].shape='umlComponent';
  await seed(page,data);
  const editor=await edit(page),studio=editor.locator('.timingStudio');
  await expect(studio.locator('.timingTrack button:visible')).toHaveCount(1);
  await expect(studio.getByRole('slider')).toHaveCount(0);
  for(const width of [600,410,360]){
    await page.setViewportSize({width,height:760});
    expect(await page.locator('#flowEditorBody').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    expect(await studio.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  }
  await page.clock.install({time:new Date(2026,1,1)});
  await page.clock.pauseAt(new Date(2026,1,1,0,0,5));
  await studio.locator('[data-preview-step]').click();
  const token=studio.locator('.timingDot'),start=(await token.boundingBox()).x;
  await page.clock.runFor(300);
  expect((await token.boundingBox()).x).toBe(start);
  await page.clock.runFor(230);
  await expect(studio.locator('.timingStatus')).toHaveText('Finished');
});

test('custom timing validates before save, cancels cleanly, persists, resets and undoes',async({page})=>{
  const data=diagram();
  data.messageFlows[1].timing='afterPrevious';
  await seed(page,data);
  const panel=await defaults(page);
  await field(panel,'travel').fill('1.2');
  await field(panel,'delay').fill('0.2');
  await page.locator('#confirmScenario').click();
  await expect(page.locator('#scenarioDuration')).toHaveText('6 s');
  expect((await saved(page)).settings.timingDefaults).toEqual({travelMs:1200,delayMs:200});
  const editor=await edit(page);
  await expect(field(editor,'travel')).toHaveAttribute('placeholder','1.2');
  await field(editor,'travel').fill('0');
  await page.locator('#okFlowEditorBtn').click();
  await expect(field(editor,'travel')).toBeFocused();
  await field(editor,'travel').fill('0.8');
  await field(editor,'arrival').fill('0');
  await field(editor,'processing').fill('2.5');
  await field(editor,'delay').fill('0.5');
  await editor.locator('[data-checkpoint]').check();
  await expect(editor.locator('.timingReadout')).toContainText('Editor 3.8 s + pause · Presentation 1.3 s + pause');
  await page.locator('#okFlowEditorBtn').click();
  const custom={travelMs:800,arrivalMs:0,processingMs:2500,delayMs:500,checkpoint:true};
  expect((await saved(page)).messageFlows[0].animationTiming).toEqual(custom);
  await page.reload();
  await expect(page.locator('#scenarioDuration')).toHaveText('6.8 s + pause');
  await expect(page.locator('.stepDuration').first()).toHaveText('3.8 s + pause');
  await edit(page);
  await editor.locator('[data-reset-timing]').click();
  await page.locator('#cancelFlowEditorBtn').click();
  await expect(page.locator('#scenarioDuration')).toHaveText('6.8 s + pause');
  await edit(page);
  await editor.locator('[data-reset-timing]').click();
  await page.locator('#okFlowEditorBtn').click();
  expect((await saved(page)).messageFlows[0].animationTiming).toBeUndefined();
  await page.keyboard.press('Control+z');
  await expect(page.locator('#scenarioDuration')).toHaveText('6.8 s + pause');
  const json=JSON.parse(await readFile(await (await exportFile(page,'JSON')).path(),'utf8'));
  expect(json.messageFlows[0].animationTiming).toEqual(custom);
  await defaults(page);
  await panel.locator('[data-reset-timing]').click();
  await page.locator('#confirmScenario').click();
  expect((await saved(page)).settings.timingDefaults).toBeUndefined();
  await page.keyboard.press('Control+z');
  await expect(page.locator('#scenarioDuration')).toHaveText('6.8 s + pause');
});

test('scenario defaults stay independent and automatic travel stays in diagram time',async({page})=>{
  await seed(page,timed());
  await page.locator('#scenarioOptions').click();
  await page.locator('[data-scenario=duplicate]').click();
  await page.locator('#confirmScenario').click();
  const panel=await defaults(page);
  await field(panel,'travel').fill('');
  await page.locator('#confirmScenario').click();
  const total=page.locator('#scenarioDuration'),initial=await total.textContent();
  await page.locator('#speedSelect').selectOption('2');
  await expect(total).toHaveText(initial);
  await page.locator('#scenarioSelect').selectOption({index:0});
  await expect(total).toHaveText('2.2 s + pause');
  const state=await saved(page);
  expect(state.scenarios[0].playback.timingDefaults.travelMs).toBe(400);
  expect(state.scenarios[1].playback.timingDefaults.travelMs).toBeUndefined();
  expect(state.scenarios.map(s=>s.playback.playbackRate)).toEqual([1,2]);
  await page.reload();
  await expect(total).toHaveText('2.2 s + pause');
});

for(const presentation of [false,true]){
  test('parallel processing, delay and presenter confirmation in '+(presentation?'presentation':'editor'),async({page})=>{
    await seed(page,timed());
    await expect(page.locator('#scenarioDuration')).toHaveText('2.2 s + pause');
    if(presentation)await page.locator('#presentationBtn').click();
    await page.clock.install({time:new Date(2026,1,1)});
    await page.clock.pauseAt(new Date(2026,1,1,0,0,5));
    const phase=page.locator('#playbackPhase');
    await page.locator('#startBtn').click();
    await page.clock.runFor(250);
    await expect(page.locator('.messageToken')).toHaveCount(2);
    await page.clock.runFor(330);
    if(!presentation){
      await expect(page.locator('.processingCallout')).toHaveCount(2);
      const widths=await page.locator('.processingProgress').evaluateAll(nodes=>nodes.map(n=>Number(n.getAttribute('width'))));
      expect(widths[0]).toBeGreaterThan(widths[1]);
      await page.clock.runFor(400);
      await expect(page.locator('.processingCallout')).toHaveCount(1);
      await expect(page.locator('.processingCallout')).toHaveAttribute('data-flow-id','response');
      await expect(page.locator('.flowItem[data-flow-id=request] .flowTiming')).toHaveText('Completed');
      await page.clock.runFor(300);
    }
    await expect(page.locator('.processingCallout')).toHaveCount(0);
    await expect(phase).toHaveText('Delay');
    await page.clock.runFor(5000);
    await expect(phase).toHaveText('Press Play to continue');
    await expect(page.locator('#startBtn')).toHaveAccessibleName('Continue playback');
    if(presentation)await page.keyboard.press('ArrowRight');
    else await page.locator('#startBtn').click();
    await expect(phase).toHaveText('Sending');
    await expect(page.locator('.messageToken')).toHaveCount(1);
    await page.clock.runFor(900);
    await expect(phase).toHaveText('Finished');
  });
}

for(const format of ['GIF','Video']){
  test(format+' preview and download scale step times independently of checkpoint holds and live speed',async({page})=>{
    await seed(page,timed());
    await page.selectOption('#speedSelect','0.5');
    await openExport(page,format);
    const scrub=page.locator('#exportScrub');
    await expect(page.locator('#exportSpeed')).toHaveValue('0.5');
    await expect(scrub).toHaveAttribute('max','6');
    await page.selectOption('#exportSpeed','1');
    await expect(scrub).toHaveAttribute('max','4.5');
    await page.locator('#exportProcessing').check();
    await expect(scrub).toHaveAttribute('max','5.2');
    await page.locator('.exportAdvanced').filter({hasText:'Timing and motion'}).locator('summary').click();
    await page.locator('#exportCheckpointHold').selectOption('5');
    await expect(scrub).toHaveAttribute('max','8.2');
    await page.locator('#exportCheckpointHold').selectOption('0');
    await expect(scrub).toHaveAttribute('max','3.2');
    await page.locator('#exportRange').selectOption('range');
    await page.locator('#exportThrough').selectOption('0');
    await page.locator('#exportCheckpointHold').selectOption('1');
    await page.locator('#exportHold').selectOption('0');
    await page.locator('#exportFps').selectOption('10');
    await page.locator('#exportSize').selectOption('640');
    await expect(scrub).toHaveAttribute('max','2.4');
    await page.selectOption('#exportSpeed','2');
    await expect(scrub).toHaveAttribute('max','1.7');
    await expect(page.locator('#exportSummary')).toContainText('1.7 seconds');
    await expect(page.locator('#exportTime')).toHaveText('0:00.0 / 0:01.7');
    await expect(page.locator('#exportStatus')).toHaveText('Ready to export');
    const pending=page.waitForEvent('download');
    await page.locator('#exportStart').click();
    const file=await pending;
    expect(await file.failure()).toBeNull();
    const duration=await page.evaluate(async format=>{
      if(format==='Video'){
        const video=document.getElementById('exportResultVideo');
        if(!video.readyState)await new Promise(resolve=>video.onloadedmetadata=resolve);
        return video.duration;
      }
      const data=await (await fetch(document.getElementById('exportDownload').href)).arrayBuffer();
      const decoder=new ImageDecoder({data,type:'image/gif'});
      await decoder.tracks.ready;
      await decoder.completed;
      let total=0;
      for(let i=0;i<decoder.tracks.selectedTrack.frameCount;i++){
        const {image}=await decoder.decode({frameIndex:i});
        total+=image.duration;
        image.close();
      }
      decoder.close();
      return total/1e6;
    },format);
    expect(duration).toBeCloseTo(1.7,1);
    await page.locator('#exportClose').click();
    await expect(page.locator('#speedSelect')).toHaveValue('0.5');
    await expect(page.locator('#scenarioDuration')).toHaveText('2.2 s + pause');
  });
}
