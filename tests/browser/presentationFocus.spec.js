import {test,expect} from '@playwright/test';
import {diagram} from '../fixtures/diagram.js';
import {saved} from './autosaveHelpers.js';
import {openExport} from './exportHelpers.js';

async function seed(page,settings,ledgerX=890){
  const data=diagram();
  data.components[0].shape='roundedRectangle';
  data.components.push({...data.components[1],x:ledgerX,y:410,id:'ledger',shape:'cylinder',name:'Ledger'},
    {...data.components[1],x:1590,y:500,id:'archive',name:'Archive'});
  data.messageFlows.push({...data.messageFlows[1],id:'write',sequenceNumber:3,targetComponentId:'ledger',timing:'afterPrevious',messageText:'Write'},
    {...data.messageFlows[1],id:'copy',sequenceNumber:4,sourceComponentId:'ledger',targetComponentId:'archive',timing:'afterPrevious',messageText:'Copy'});
  Object.assign(data.settings,{animationMode:'auto',loopAnimation:false,timingDefaults:{travelMs:1500,arrivalMs:500}});
  data.settings.presentationFocus=settings;
  await page.goto('/');
  await page.locator('#importInput').setInputFiles({name:'Focus.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await expect(page.locator('.flowItem')).toHaveCount(4);
}
const view=page=>page.locator('#viewport').getAttribute('transform');
const menu=page=>page.locator('#openFocus').click();
const component=(page,id)=>page.locator('.componentGroup[data-id="'+id+'"]');
const step=(page,key='Shift+ArrowRight')=>page.locator('#timeSeek').press(key);
async function openFocus(page){
  if(!await page.locator('#openFocus').isVisible())await page.click('#presentationBtn');
  await menu(page);
}
const inactive=page=>page.locator('#focusInactive');
const zoom=page=>page.locator('#focusMaxZoomValue');
const background=page=>page.locator('#focusBackgroundValue');
const choice=(page,name)=>page.locator('#focusMode input[value="'+name+'"]');
const choose=(page,name)=>choice(page,name).check();

test('only relevant options appear in each mode and edits survive switching and reload',async({page})=>{
  await seed(page);
  await openFocus(page);
  const mode=page.locator('#focusMode');
  await expect(mode.getByRole('radio')).toHaveCount(5);
  await expect(choice(page,'overview')).toBeChecked();
  await expect(page.locator('#focusCamera')).toBeHidden();
  await expect(background(page)).toBeHidden();
  await expect(page.locator('#focusHighlight')).toHaveCount(0);
  await expect(inactive(page)).toHaveAccessibleName('Show inactive connections');
  await inactive(page).uncheck();
  await choose(page,'spotlight');
  await expect(page.locator('#focusCamera')).toBeHidden();
  await expect(inactive(page)).toBeChecked();
  await background(page).fill('100');
  await expect(choice(page,'spotlight')).toBeChecked();
  await choose(page,'reveal');
  await expect(inactive(page)).toHaveAccessibleName('Show previously revealed connections');
  await expect(background(page)).toBeHidden();
  await inactive(page).uncheck();
  await choose(page,'trace');
  await expect(inactive(page)).toHaveAccessibleName('Show future connections');
  await expect(inactive(page)).toBeChecked();
  await expect(page.locator('#focusCamera')).toBeHidden();
  await expect(background(page)).toBeHidden();
  await choose(page,'follow');
  await expect(inactive(page)).toBeHidden();
  await expect(zoom(page)).toHaveValue('150');
  await expect(background(page)).toHaveValue('25');
  await zoom(page).fill('137');
  await background(page).fill('53');
  await page.getByRole('radio',{name:'Wide'}).check();
  await page.getByRole('radio',{name:'Quick'}).check();
  await expect(choice(page,'follow')).toBeChecked();
  const stored=(await saved(page)).settings.presentationFocus;
  expect(stored).toMatchObject({mode:'follow',byMode:{follow:{maxZoom:1.37,background:53,movement:'quick',framing:'wide'}}});
  await page.reload();
  await openFocus(page);
  await expect(choice(page,'follow')).toBeChecked();
  await expect(page.getByRole('radio',{name:'Wide'})).toBeChecked();
  await expect(page.getByRole('radio',{name:'Quick'})).toBeChecked();
  await expect(zoom(page)).toHaveValue('137');
  await expect(background(page)).toHaveValue('53');
  await choose(page,'spotlight');
  await expect(background(page)).toHaveValue('100');
  await choose(page,'overview');
  await expect(inactive(page)).not.toBeChecked();
  await choose(page,'reveal');
  await expect(inactive(page)).not.toBeChecked();
  await page.locator('#displayOptions summary').click();
  await expect(page.locator('#focusPanel')).toBeHidden();
  await expect(page.locator('#focusSummary')).toHaveText('Progressive reveal');
  await expect(page.locator('#showProcessingActionInPresentation')).toBeVisible();
  await expect(page.locator('#showTokenMessageInPresentation')).toBeVisible();
});

test('mode changes add or remove gold outlines while preserving transfer and arrival cues',async({page})=>{
  await seed(page,{mode:'overview',byMode:{
    spotlight:{highlight:false},follow:{highlight:false},reveal:{highlight:true},trace:{highlight:true}
  }});
  await page.locator('#presentationBtn').click();
  await step(page,'ArrowRight');
  await openFocus(page);
  for(const [name,count] of [['spotlight',2],['reveal',0],['follow',2],['trace',0],['overview',0]]){
    await choose(page,name);
    await expect(page.locator('.focusOutline')).toHaveCount(count);
    await expect(page.locator('.messageToken')).toHaveCount(2);
    await expect(page.locator('.departureCue')).toHaveCount(2);
    await expect(page.locator('.activeConnectionOverlay')).toHaveCount(2);
    await expect(page.getByRole('checkbox',{name:'Highlight active components'})).toHaveCount(0);
  }
  await menu(page);
  await step(page);
  for(let i=0;i<4;i++)await step(page,'ArrowRight');
  await openFocus(page);
  for(const name of ['reveal','trace']){
    await choose(page,name);
    await expect(page.locator('.focusOutline')).toHaveCount(0);
    await expect(page.locator('.arrivalPulse')).toHaveCount(2);
  }
});

test('one-percent changes update the live camera and background before releasing the slider',async({page})=>{
  await seed(page);
  await page.locator('#presentationBtn').click();
  await openFocus(page);
  await choose(page,'follow');
  const slider=page.locator('#focusMaxZoom'),display=page.locator('#presentationZoomValue');
  await slider.press('ArrowRight');
  await expect(zoom(page)).toHaveValue('151');
  await expect(display).toHaveText('151%');
  await zoom(page).fill('128');
  await zoom(page).press('ArrowDown');
  await expect(slider).toHaveValue('127');
  await expect(display).toHaveText('127%');
  const box=await slider.boundingBox();
  await page.mouse.move(box.x+box.width*.3,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width*.4,box.y+box.height/2,{steps:4});
  const preview=await slider.inputValue();
  expect(Number(preview)).toBeGreaterThan(127);
  await expect(display).toHaveText(preview+'%');
  await page.mouse.up();
  await zoom(page).fill('9');
  await zoom(page).press('Enter');
  await expect(slider).toHaveValue('10');
  await expect(display).toHaveText('10%');
  await zoom(page).fill('500');
  await zoom(page).press('Enter');
  await expect(zoom(page)).toHaveValue('320');
  expect(parseInt(await display.textContent())).toBeLessThan(320);
  await zoom(page).fill('145.8');
  await zoom(page).press('Tab');
  await expect(slider).toHaveValue('146');
  await background(page).fill('0');
  await expect(component(page,'ledger')).toBeHidden();
  await expect(page.locator('#path-write')).toBeHidden();
  await page.locator('#focusBackground').press('ArrowRight');
  await expect(background(page)).toHaveValue('1');
  await expect(component(page,'ledger')).toHaveCSS('opacity','0.01');
  await background(page).fill('100');
  await expect(component(page,'ledger')).toHaveCSS('opacity','1');
  await expect(choice(page,'follow')).toBeChecked();
});

test('spotlight, reveal and trace apply distinct connection rules on rewind and leave the editor intact',async({page})=>{
  await seed(page);
  const initial=await view(page);
  await openFocus(page);
  await choose(page,'spotlight');
  await background(page).fill('43');
  await menu(page);
  await expect(page.locator('.focusOutline')).toHaveCount(2);
  await expect(component(page,'ledger')).toHaveCSS('opacity','0.43');
  await openFocus(page);
  await choose(page,'reveal');
  await inactive(page).uncheck();
  await menu(page);
  await expect(component(page,'ledger')).toBeHidden();
  await expect(page.locator('#path-write')).toBeHidden();
  await step(page);
  await step(page);
  await expect(component(page,'ledger')).toBeVisible();
  await expect(component(page,'archive')).toBeHidden();
  await expect(page.locator('#path-request')).toBeHidden();
  await expect(page.locator('#path-write')).toHaveClass(/active/);
  await openFocus(page);
  await inactive(page).check();
  await expect(page.locator('#path-request')).toBeVisible();
  await expect(page.locator('#path-copy')).toBeHidden();
  await choose(page,'trace');
  await expect(component(page,'archive')).toBeVisible();
  await expect(page.locator('#path-copy')).toBeVisible();
  await inactive(page).uncheck();
  await expect(page.locator('#path-copy')).toBeHidden();
  await expect(page.locator('.focusTrace')).toHaveCount(2);
  await expect(page.locator('#path-request')).toBeVisible();
  await menu(page);
  await step(page,'Home');
  await expect(page.locator('.focusTrace')).toHaveCount(0);
  await page.locator('#presentationBtn').click();
  expect(await view(page)).toBe(initial);
  await expect(component(page,'ledger')).toBeVisible();
  await expect(page.locator('.focusOutline,.focusTrace,.focusHidden')).toHaveCount(0);
});

test('an older combination keeps all effects until an explicit mode choice',async({page})=>{
  const legacy={follow:true,reveal:true,trace:true,highlight:true,maxZoom:1.5};
  await seed(page,legacy);
  await page.locator('#presentationBtn').click();
  await step(page);
  await step(page);
  await openFocus(page);
  await expect(page.locator('#focusHint')).toContainText('earlier effects');
  await expect(page.locator('#focusAppearance')).toBeHidden();
  await expect(page.locator('.focusTrace')).toHaveCount(2);
  await expect(component(page,'archive')).toBeHidden();
  expect((await saved(page)).settings.presentationFocus).toEqual(legacy);
  await choose(page,'overview');
  await expect(page.locator('.focusTrace')).toHaveCount(0);
  await expect(component(page,'archive')).toBeVisible();
  expect((await saved(page)).settings.presentationFocus.mode).toBe('overview');
});

test('follow interpolates at the playhead, honours manual navigation and restores the editor viewport',async({page})=>{
  await seed(page);
  const editor=await view(page);
  await page.locator('#presentationBtn').click();
  const whole=await view(page);
  await openFocus(page);
  await choose(page,'follow');
  await zoom(page).fill('100');
  await expect(page.locator('#presentationZoomValue')).toHaveText('100%');
  await page.getByRole('radio',{name:'Tight'}).check();
  await menu(page);
  const start=await view(page);
  expect(start).not.toBe(whole);
  await step(page);
  await step(page);
  await step(page,'ArrowRight');
  const intermediate=await view(page);
  expect(intermediate).not.toBe(start);
  await step(page);
  expect(await view(page)).not.toBe(intermediate);
  await step(page,'Shift+ArrowLeft');
  expect(await view(page)).toBe(intermediate);
  await page.locator('#presentationZoomInBtn').click();
  const manual=await view(page);
  await expect(page.locator('#presentationFitBtn')).toHaveAttribute('aria-pressed','false');
  await step(page);
  await step(page);
  await page.locator('#presentationDetailsBtn').click();
  expect(await view(page)).toBe(manual);
  await page.locator('#presentationFitBtn').click();
  await expect(page.locator('#presentationFitBtn')).toHaveAttribute('aria-pressed','true');
  await step(page);
  expect(await view(page)).not.toBe(manual);
  const box=await component(page,'archive').boundingBox();
  const canvas=await page.locator('#diagram').boundingBox();
  expect(box.x+box.width).toBeLessThan(canvas.x+canvas.width);
  expect((await saved(page)).settings).toMatchObject({zoom:.82,panX:28,panY:34});
  await page.locator('#presentationBtn').click();
  expect(await view(page)).toBe(editor);
});

test('a large change in zoom keeps the moving token and label readable and on screen',async({page})=>{
  await seed(page,{follow:true,highlight:true},11000);
  await page.locator('#presentationBtn').click();
  await page.clock.install({time:new Date(2026,1,1)});
  await page.clock.pauseAt(new Date(2026,1,1,0,0,5,120));
  await page.locator('#startBtn').click();
  await page.clock.runFor(2000);
  const canvas=await page.locator('#diagram').boundingBox();
  for(let i=0;i<7;i++){
    const [dot,label]=await page.locator('.messageToken circle,.messageToken .tokenLabel').evaluateAll(
      nodes=>nodes.map(node=>node.getBoundingClientRect().toJSON()));
    expect(dot.width).toBeGreaterThan(12);
    expect(dot.width).toBeLessThan(20);
    expect(label.width).toBeLessThan(155);
    for(const box of [dot,label]){
      expect(box.x).toBeGreaterThan(canvas.x);
      expect(box.x+box.width).toBeLessThan(canvas.x+canvas.width);
      expect(box.y).toBeGreaterThan(canvas.y);
      expect(box.y+box.height).toBeLessThan(canvas.y+canvas.height);
    }
    await page.clock.runFor(80);
  }
});

test('reduced motion cuts directly to the new framing and allows a manual drag override',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await seed(page,{follow:true});
  await page.locator('#presentationBtn').click();
  const start=await view(page);
  await step(page);
  await step(page);
  const second=await view(page);
  expect(second).not.toBe(start);
  await step(page);
  expect(await view(page)).toBe(second);
  const box=await page.locator('#diagram').boundingBox();
  await page.mouse.move(box.x+200,box.y+200);
  await page.mouse.down();
  await page.mouse.move(box.x+300,box.y+200,{steps:4});
  await page.mouse.up();
  const manual=await view(page);
  expect(manual).not.toBe(second);
  await step(page);
  expect(await view(page)).toBe(manual);
  await openFocus(page);
  for(const name of ['Instant','Quick','Smooth'])await expect(page.getByRole('radio',{name})).toBeDisabled();
  await expect(page.getByRole('radio',{name:'Instant'})).toBeChecked();
  await page.emulateMedia({reducedMotion:'no-preference'});
  await expect(page.getByRole('radio',{name:'Smooth'})).toBeEnabled();
  await expect(page.getByRole('radio',{name:'Smooth'})).toBeChecked();
});

async function captureRenderer(page){
  await page.evaluate(()=>{
    const {create}=window.MessageFlowExportRenderer;
    window.MessageFlowExportRenderer={create(...args){return window.detached=create(...args);}};
  });
  return async t=>{
    await expect(page.locator('#exportStatus')).toHaveText('Ready to export');
    return page.evaluate(time=>{
      const svg=new DOMParser().parseFromString(window.detached.svgAt(time),'image/svg+xml');
      return {view:svg.querySelector('g[transform]').getAttribute('transform'),
        outlines:svg.querySelectorAll('.focusOutline').length,
        tokens:svg.querySelectorAll('.exportToken').length,
        pulses:svg.querySelectorAll('.exportPulse').length,
        trace:svg.querySelectorAll('path[stroke="#138279"]').length,
        components:svg.querySelectorAll('.componentGroup').length,copy:!!svg.querySelector('#path-copy'),
        request:!!svg.querySelector('#path-request'),
        opacities:Array.from(svg.querySelectorAll('.componentGroup'),group=>group.parentElement.getAttribute('opacity'))};
    },t);
  };
}

for(const format of ['GIF','Video'])test(format+' uses the selected mode and its stored zoom, visibility and connection settings',async({page})=>{
  await seed(page);
  const frame=await captureRenderer(page);
  await openFocus(page);
  await choose(page,'follow');
  await zoom(page).fill('113');
  await background(page).fill('37');
  await page.click('#presentationBtn');
  await openExport(page,format);
  await expect(page.locator('#exportInactive')).toBeHidden();
  const first=await frame(0);
  expect(first).toMatchObject({outlines:2,tokens:2,pulses:2});
  expect(first.view).toContain('scale(1.13)');
  expect(first.opacities).toEqual(['1','1','0.37','0.37']);
  await page.locator('#exportFocus').uncheck();
  await expect(page.locator('#exportInactive')).toBeVisible();
  await page.locator('#exportClose').click();
  for(const mode of ['trace','reveal','spotlight','overview']){
    await openFocus(page);
    await choose(page,mode);
    await inactive(page).uncheck();
    await page.click('#presentationBtn');
    await openExport(page,format);
    const trace=mode==='trace',reveal=mode==='reveal',outlines=mode==='spotlight'?2:0;
    expect(await frame(0)).toMatchObject({outlines,tokens:2,pulses:2});
    expect(await frame(1.5)).toMatchObject({outlines,tokens:2,pulses:2});
    const label=trace?'Show future connections':reveal?'Show previously revealed connections':'Show inactive connections';
    await expect(page.locator('#exportInactive')).toHaveAccessibleName(label);
    await expect(page.locator('#exportInactive')).not.toBeChecked();
    expect(await frame(2.2)).toMatchObject({copy:false,request:trace,trace:trace?2:0});
    await page.locator('#exportInactive').check();
    expect(await frame(2.2)).toMatchObject({copy:!reveal,request:true});
    await page.locator('#exportClose').click();
    expect((await saved(page)).settings.presentationFocus.byMode[mode].inactive).toBe(false);
  }
});

for(const format of ['GIF','Video'])test(format+' frames use earlier combinations with independent fixed framing and opt-out',async({page})=>{
  await seed(page,{follow:true,trace:true,reveal:true,highlight:true});
  const frame=await captureRenderer(page);
  await openExport(page,format);
  await expect(page.locator('#exportFocus')).toBeChecked();
  const start=await frame(0),middle=await frame(2.2),end=await frame(6);
  expect(start).toMatchObject({components:2,copy:false,trace:0,outlines:2});
  expect(middle).toMatchObject({components:3,copy:false,trace:2,outlines:2});
  expect(end).toMatchObject({components:4,copy:true,trace:4});
  expect(middle.view).not.toBe(start.view);
  expect(middle.view).not.toBe((await frame(3)).view);
  expect(await frame(0)).toEqual(start);
  await page.locator('#exportFraming').selectOption('viewport');
  await expect(page.locator('#exportFocusHint')).toBeVisible();
  expect((await frame(0)).view).toBe((await frame(3)).view);
  await page.locator('#exportFocus').uncheck();
  expect(await frame(0)).toMatchObject({components:4,outlines:0,copy:true});
  await page.locator('#exportFocus').check();
  await page.locator('#exportFraming').selectOption('fit');
  await page.locator('#exportRange').selectOption('range');
  await page.locator('#exportFrom').selectOption('1');
  expect(await frame(0)).toMatchObject({components:2,copy:false,trace:0,outlines:2});
  expect((await frame(0)).view).toBe((await frame(1)).view);
  await page.getByRole('button',{name:'SVG',exact:true}).click();
  expect(await frame(0)).toMatchObject({components:4,outlines:0});
  await expect(page.locator('#exportFocusField')).toBeHidden();
});
