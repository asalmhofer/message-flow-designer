import {test,expect} from '@playwright/test';
import {diagram} from '../fixtures/diagram.js';
import {saved} from './autosaveHelpers.js';

function sample(){
  const data=diagram();
  data.components[0].shape='roundedRectangle';
  Object.assign(data.settings,{animationMode:'auto',loopAnimation:false,timingDefaults:{travelMs:1000,arrivalMs:500,processingMs:1000}});
  const [a,b]=data.messageFlows;
  a.animationTiming={processingMs:300,delayMs:500,checkpoint:true};
  b.actionText='Authorize payment';
  data.messageFlows.push({...b,id:'finish',sequenceNumber:3,timing:'afterPrevious',messageText:'Finish order',animationTiming:{arrivalMs:0,processingMs:0}});
  return data;
}
async function seed(page,data=sample()){
  await page.goto('/');
  await page.locator('#importInput').setInputFiles({name:'Timeline.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await expect(page.locator('.flowItem')).toHaveCount(data.messageFlows.length);
  await saved(page);
}
async function clock(page){
  await page.clock.install({time:new Date(2026,1,1)});
  await page.clock.pauseAt(new Date(2026,1,1,0,0,5));
}
const seek=page=>page.getByRole('slider',{name:'Animation position',exact:true});
const expand=page=>page.getByRole('button',{name:'Expand timeline'}).click();
const at=async(page,selector,fraction)=>{
  const box=await page.locator(selector).boundingBox();
  return {x:box.x+box.width*fraction,y:box.y+box.height/2};
};
async function clickTime(page,fraction){
  const {x,y}=await at(page,'#timeRuler',fraction);
  await page.mouse.click(x,y);
}

for(const presentation of [false,true]){
  test('live rate changes preserve position, range and diagram time in '+(presentation?'presentation':'editor'),async({page})=>{
    await seed(page);
    if(presentation)await page.click('#presentationBtn');
    const speed=page.getByRole('combobox',{name:'Playback speed',exact:true});
    await expect(speed).toHaveValue('1');
    await expect(speed.locator('option')).toHaveText(['0.25×','0.5×','0.75×','1×','1.25×','1.5×','2×','3×','4×']);
    await expand(page);
    const end=page.locator('#rangeOut'),left=page.locator('#timeRemaining');
    await end.fill('1.5');
    await end.press('Enter');
    await expect(left).toHaveText('00:01.5 left');
    await clock(page);
    await page.click('#startBtn');
    await page.clock.runFor(400);
    const position=await seek(page).getAttribute('aria-valuenow');
    await speed.selectOption('2');
    await expect(seek(page)).toHaveAttribute('aria-valuenow',position);
    await expect(left).toHaveText('00:00.6 left');
    await page.clock.runFor(200);
    const after=Number(await seek(page).getAttribute('aria-valuenow'));
    expect(after).toBeCloseTo(.8,1);
    await page.click('#startBtn');
    await speed.selectOption('0.5');
    await page.clock.runFor(3000);
    await expect(seek(page)).toHaveAttribute('aria-valuenow',String(after));
    await expect(end).toHaveValue('1.5');
    await expect(page.locator('#totalTime')).toHaveText(presentation?'00:03.0':'00:04.0');
    await page.click('#startBtn');
    await page.clock.runFor(1500);
    await expect(page.locator('#playbackPhase')).toHaveText('End of range');
    await expect(left).toHaveText('00:00.0 left');
  });
}

test('scrub across parallel phases and rewind while keeping playback and diagram state consistent',async({page})=>{
  await seed(page);
  const initial=await saved(page);
  await expect(page.locator('#liveTimeline')).toBeHidden();
  await expect(page.locator('#totalTime')).toHaveText('00:04.0');
  await expect(page.locator('#miniMarkers i')).toHaveCount(2);
  await expand(page);
  await expect(page.locator('.messageLane')).toHaveCount(3);
  await expect(page.locator('.timePhase.waiting')).toHaveText('Waiting · 0.7 s');
  await expect(page.locator('.timePhase.processing')).toHaveCount(2);
  await expect(page.locator('.timeCheckpoint')).toHaveCount(1);
  const start=await at(page,'#timeRuler',.05),finish=await at(page,'#timeRuler',.55);
  await page.mouse.move(start.x,start.y);
  await page.mouse.down();
  await expect(page.locator('.messageToken')).toHaveCount(2);
  await page.mouse.move(finish.x,finish.y+40,{steps:10});
  await expect(page.locator('#playbackPhase')).toHaveText('Paused · Processing');
  await expect(page.locator('.processingCallout')).toHaveCount(1);
  await expect(page.locator('.processingCallout')).toContainText('Authorize payment');
  await page.mouse.up();
  await clickTime(page,.4);
  await expect(page.locator('.processingCallout')).toHaveCount(2);
  await clickTime(page,.37);
  await expect(page.locator('.arrivalPulse')).toHaveCount(0);
  await clickTime(page,.28);
  await expect(page.locator('.arrivalPulse')).toHaveCount(2);
  await clickTime(page,.025);
  await expect(page.locator('.departureCue')).toHaveCount(2);
  await clickTime(page,.68);
  await expect(page.locator('#playbackPhase')).toHaveText('Paused · Delay');
  await page.getByRole('button',{name:'Jump to message 3 · Finish order'}).click();
  await expect(seek(page)).toHaveAttribute('aria-valuenow','3');
  await expect(page.locator('#timeRemaining')).toHaveText('00:01.0 left');
  await expect(page.locator('.flowItem[data-playback-state=completed]')).toHaveCount(2);
  await seek(page).press('Home');
  await expect(page.locator('.flowItem[data-playback-state=completed]')).toHaveCount(0);
  await seek(page).press('ArrowRight');
  await expect(page.locator('#elapsedTime')).toHaveText('00:00.1');
  await page.click('#stopBtn');
  await expect(page.locator('#elapsedTime')).toHaveText('00:00.0');
  expect(await saved(page)).toEqual(initial);
});

test('editor ranges stop at the out point even with presentation Loop saved',async({page})=>{
  const data=sample();data.settings.loopAnimation=true;
  await seed(page,data);
  await expand(page);
  await clock(page);
  await page.fill('#rangeOut','1.5');
  await page.locator('#rangeOut').press('Enter');
  await expect(page.locator('#rangeLoop')).toHaveCount(0);
  await expect(page.locator('#loopAnimation')).toBeHidden();
  await page.click('#startBtn');
  await page.clock.runFor(3500);
  await expect(page.locator('#playbackPhase')).toHaveText('End of range');
  await expect(seek(page)).toHaveAttribute('aria-valuenow','1.5');
});

test('presentation Loop repeats the selected range and leaves Replay and checkpoints intact',async({page})=>{
  const data=sample();data.settings.showProcessingActionInPresentation=true;
  await seed(page,data);
  await page.click('#presentationBtn');
  await expand(page);
  await clock(page);
  await seek(page).press('Shift+ArrowRight');
  await page.click('#markIn');
  await expect(page.locator('#rangeIn')).toHaveValue('1.0');
  await page.locator('#rangeOut').fill('2.5');
  await page.locator('#rangeOut').press('Enter');
  await expect(page.locator('#compactPlayback')).toHaveClass(/hasRange/);
  await expect(page.locator('#loopAnimation')).toHaveAttribute('title','Repeat the selected range');
  await page.click('#loopAnimation');
  await expect(page.locator('#loopAnimation')).toHaveAttribute('aria-pressed','true');
  await page.click('#startBtn');
  await page.clock.runFor(3350);
  await expect(page.locator('#playbackPhase')).toHaveText('Received');
  await expect(page.locator('#elapsedTime')).toHaveText('00:01.3');
  await page.click('#loopAnimation');
  await page.clock.runFor(1500);
  await expect(page.locator('#playbackPhase')).toHaveText('End of range');
  await expect(seek(page)).toHaveAttribute('aria-valuenow','2.5');
  await page.getByRole('button',{name:'Replay',exact:true}).click();
  await page.clock.runFor(220);
  await expect(page.locator('#elapsedTime')).toHaveText('00:01.2');
  await page.click('#rangeReset');
  await page.clock.runFor(2200);
  await expect(page.locator('#playbackPhase')).toHaveText('Press Play to continue');
  await expect(seek(page)).toHaveAttribute('aria-valuenow','3');
  await page.click('#startBtn');
  await page.clock.runFor(1100);
  await expect(page.locator('#playbackPhase')).toHaveText('Finished');
  await expect(page.locator('#timeRemaining')).toHaveText('00:00.0 left');
});

test('presentation scrubs update the heading, pictures and zoomed tracks with processing hidden',async({page})=>{
  await seed(page);
  await page.click('#presentationBtn');
  await page.click('#presentationDetailsBtn');
  await expand(page);
  await expect(page.locator('.timePhase.processing')).toHaveCount(0);
  await expect(page.locator('#totalTime')).toHaveText('00:03.0');
  await page.click('#timelinePlus');
  await expect(page.locator('#timelineFit')).toHaveText('2×');
  const scroller=page.locator('#trackScroll');
  expect(await scroller.evaluate(el=>el.scrollWidth/el.clientWidth)).toBeCloseTo(2,1);
  await page.locator('#timeRuler').press('End');
  await expect(page.locator('#presentationMessage')).toHaveText('Finish order');
  await expect(page.locator('#presentationImagePreview')).toBeHidden();
  expect(await scroller.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
  await page.locator('#timeRuler').press('Home');
  await expect(page.locator('#presentationMessage')).toHaveText('Submit order | Accepted');
  await expect(page.locator('#presentationImagePreview img')).toHaveCount(1);
  await page.click('#timelineFit');
  await expect(page.locator('#timelineFit')).toHaveText('Fit');
  await page.click('#timelineToggle');
  await expect(page.locator('#liveTimeline')).toBeHidden();
  const marker=page.locator('#miniMarkers i').last();
  await marker.click();
  await expect(page.locator('#presentationMessage')).toHaveText('Finish order');
  await expect(page.locator('#elapsedTime')).toHaveText('00:02.0');
  await seek(page).press('ArrowLeft');
  await expect(page.locator('#playbackPhase')).toHaveText('Paused · Delay');
});

test('dragging the compact playhead while playing pauses, updates the zoomed track and resumes from that frame',async({page})=>{
  const data=sample();
  for(let i=4;i<=32;i++)data.messageFlows.push({...data.messageFlows[2],id:'f'+i,sequenceNumber:i});
  await seed(page,data);
  await expand(page);
  await page.click('#timelinePlus');
  await page.click('#timelinePlus');
  const scroller=page.locator('#trackScroll');
  await expect(page.locator('.timeMessage')).toHaveCount(32);
  expect(await page.locator('#miniMarkers i').count()).toBeLessThan(31);
  await clock(page);
  await page.click('#startBtn');
  await page.clock.runFor(270);
  const start=await at(page,'.timeRail',.01),end=await at(page,'.timeRail',.85);
  await page.mouse.move(start.x,start.y);
  await page.mouse.down();
  await page.mouse.move(end.x,end.y-15,{steps:4});
  expect(await scroller.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
  await page.mouse.up();
  await expect(page.locator('#playbackPhase')).toHaveText('Paused · Sending');
  const time=()=>seek(page).evaluate(el=>Number(el.getAttribute('aria-valuenow')));
  const current=await time();
  expect(Math.abs(current-33*.85)).toBeLessThan(.25);
  await page.clock.runFor(1500);
  expect(await time()).toEqual(current);
  await seek(page).press('Space');
  await page.clock.runFor(300);
  expect(await time()).toBeCloseTo(current+.3,1);
});

test('changing scenarios clears the temporary range and uses the new duration, including empty scenarios',async({page})=>{
  await seed(page);
  await expand(page);
  await page.locator('#rangeIn').fill('0.4');
  await page.locator('#rangeIn').press('Enter');
  await page.click('#timelinePlus');
  await page.click('#scenarioOptions');
  await page.click('[data-scenario=duplicate]');
  await page.click('#confirmScenario');
  await expect(page.locator('#rangeReset')).toBeDisabled();
  await expect(page.locator('#rangeIn')).toHaveValue('0.0');
  await expect(page.locator('#timelineFit')).toHaveText('Fit');
  await page.click('#newScenario');
  await page.click('#confirmScenario');
  await expect(page.locator('#timelineToggle')).toBeDisabled();
  await expect(page.locator('#liveTimeline')).toBeHidden();
  await expect(page.locator('#totalTime')).toHaveText('00:00.0');
});
