import {test,expect} from '@playwright/test';
import {diagram} from '../fixtures/diagram.js';
import {openExport} from './exportHelpers.js';

test('pause, scrub and restart in export preview leave live playback paused in place',async({page})=>{
  const data=diagram();
  await page.goto('/');
  await page.locator('#importInput').setInputFiles({name:'Preview.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await expect(page.locator('.flowItem')).toHaveCount(2);
  await page.clock.install({time:new Date(2026,1,1)});
  await page.clock.pauseAt(new Date(2026,1,1,0,0,5,120));
  await page.locator('#startBtn').click();
  await page.clock.runFor(448);
  await page.locator('#startBtn').click();
  const token=page.locator('.messageToken circle').first();
  const before=await token.getAttribute('cx');
  await openExport(page,'GIF');
  const scrub=page.locator('#exportScrub'),play=page.locator('#exportPreviewPlay');
  await scrub.fill('0.4');
  await play.click();
  await page.clock.runFor(160);
  await play.click();
  const paused=await scrub.inputValue();
  expect(Number(paused)).toBeGreaterThan(.4);
  await page.clock.runFor(1000);
  expect(await scrub.inputValue()).toBe(paused);
  const end=Number(await scrub.getAttribute('max'));
  await scrub.fill((end-.001).toFixed(3));
  await play.click();
  await page.clock.runFor(32);
  await expect(play).toHaveAccessibleName('Play export preview');
  await expect(scrub).toHaveValue(String(end));
  await play.click();
  await page.clock.runFor(64);
  expect(Number(await scrub.inputValue())).toBeLessThan(.1);
  await page.locator('#exportClose').click();
  await page.clock.runFor(3000);
  await expect(page.locator('#playbackPhase')).toHaveText('Paused · Sending');
  await expect(token).toHaveAttribute('cx',before);
});

for(const [presentation,processing,format] of [[false,true,'GIF'],[true,true,'Video'],[true,false,'GIF']]){
  const mode=presentation?'presentation':'editor';
  test(`${mode} and ${format} preview agree on rendered cues and token positions with processing ${processing}`,async({page})=>{
    const data=diagram();
    data.components[0].shape='roundedRectangle';
    data.messageFlows.push({...data.messageFlows[1],id:'finish',sequenceNumber:3,timing:'afterPrevious',messageText:'Finish'});
    Object.assign(data.settings,{animationSpeed:100,loopAnimation:false,showProcessingActionInPresentation:processing});
    await page.goto('/');
    await page.locator('#importInput').setInputFiles({name:'Timing.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await expect(page.locator('.flowItem')).toHaveCount(3);
    if(presentation)await page.locator('#presentationBtn').click();
    // Capture the same detached renderer used for preview and encoding, then
    // close the dialog before exercising the real live controls.
    await page.evaluate(()=>{
      const {create}=window.MessageFlowExportRenderer;
      window.MessageFlowExportRenderer={create(...args){
        window.detached=create(...args);
        return window.detached;
      }};
    });
    if(presentation){
      await page.locator('#playbackOptions > summary').click();
      await page.locator('#exportPresentationBtn').click();
      await page.getByRole('button',{name:format,exact:true}).click();
    }else{
      await openExport(page,format);
      await page.locator('#exportComposition').selectOption('presentation');
    }
    await expect(page.locator('#exportStatus')).toHaveText('Ready to export');
    await page.locator('#exportClose').click();
    // Align the test clock with the 16 ms frames delivered by Playwright.
    await page.clock.install({time:new Date(2026,1,1)});
    await page.clock.pauseAt(new Date(2026,1,1,0,0,5,120));
    await page.locator('#startBtn').click();
    const points=processing?[48,272,624,1040,1552,2368,2848,3888,4224]:[48,272,624,1040,1472,1856,2432];
    let last=0;
    for(const time of points){
      await page.clock.runFor(time-last);
      last=time;
      const {actual,expected}=await page.evaluate(ms=>{
        const svg=new DOMParser().parseFromString(window.detached.svgAt(ms/1000),'image/svg+xml');
        const attrs=(doc,selector,...keys)=>Array.from(doc.querySelectorAll(selector),node=>
          keys.map(key=>Math.round(Number(node.getAttribute(key))*10000)/10000));
        const status=document.querySelector('#playbackPhase').textContent;
        const actual={status,tokens:attrs(document,'.messageToken circle','cx','cy'),
          pulses:attrs(document,'.arrivalPulse,.departureCue','opacity'),
          bars:attrs(document,'.processingProgress','width'),
          traces:attrs(document,'.messageTrace','stroke-dashoffset')};
        const expected={status:svg.querySelector('text[x="1163"]').textContent,
          tokens:attrs(svg,'.exportToken','cx','cy'),pulses:attrs(svg,'.exportPulse','opacity'),
          bars:attrs(svg,'rect[fill="#c98718"]','width'),traces:attrs(svg,'.exportTrace','stroke-dashoffset')};
        return {actual,expected};
      },time);
      expect(actual,`frame at ${time} ms`).toEqual(expected);
    }
  });
}
