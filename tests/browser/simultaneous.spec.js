import {test,expect} from '@playwright/test';
import {diagram} from '../fixtures/diagram.js';
import {saved} from './autosaveHelpers.js';
import {openExport} from './exportHelpers.js';

const direct=new URL('../../index.html',import.meta.url).href;
function parallel(style='straight'){
  const data=diagram();
  data.components[0].shape='roundedRectangle';
  Object.assign(data.settings,{animationMode:'step',animationSpeed:50,showProcessingActionInPresentation:true});
  data.messageFlows=['Charge','Log','Charge'].map((messageText,index)=>({
    ...data.messageFlows[0],id:'m'+index,sequenceNumber:index+1,messageText,hiddenInDrawingMode:false,
    connectionStyle:style,timing:index?'withPrevious':'afterPrevious'
  }));
  return data;
}
async function seed(page,data,url='/'){
  await page.goto(url);
  await page.locator('#importInput').setInputFiles({name:'Steps.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await expect(page.locator('.flowItem')).toHaveCount(data.messageFlows.length);
  await saved(page);
}
const sequence=async page=>(await saved(page)).messageFlows.map(f=>[f.sequenceNumber,f.messageText,f.timing]);
const after='afterPrevious',together='withPrevious';
test('moving the first step allows With previous, including undo, redo, reload and paste',async({page})=>{
  const data=parallel();
  data.messageFlows[1].timing=after;
  data.messageFlows[2].messageText='Finish';
  data.messageFlows[2].timing=after;
  await seed(page,data);
  const card=page.locator('[data-flow-id=m0].flowItem');
  await card.locator('[data-action=edit-flow]').click();
  await page.getByText('Routing and step order',{exact:true}).click();
  await page.getByRole('button',{name:'Move step down'}).click();
  await page.locator('[data-edit=timing]').selectOption(together);
  await page.getByRole('button',{name:'Save changes'}).click();
  const result=[[1,'Log',after],[2,'Charge',together],[3,'Finish',after]];
  expect(await sequence(page)).toEqual(result);
  await expect(page.locator('.parallelGroup .flowItem')).toHaveCount(2);
  await page.locator('#undoBtn').click();
  expect(await sequence(page)).toEqual([[1,'Charge',after],[2,'Log',after],[3,'Finish',after]]);
  await page.locator('#redoBtn').click();
  expect(await sequence(page)).toEqual(result);
  await page.reload();
  await expect(card).toHaveAttribute('data-timing',together);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  expect(await sequence(page)).toEqual([...result,[4,'Log',after],[5,'Charge',together],[6,'Finish',after]]);
  await page.locator('#undoBtn').click();
  await card.locator('.flowDragHandle').press('Alt+ArrowDown');
  expect(await sequence(page)).toEqual([[1,'Log',after],[2,'Finish',after],[3,'Charge',together]]);
});

test('import, group leader deletion and component duplication preserve group boundaries',async({page})=>{
  const data=parallel();
  data.messageFlows[1].timing=after;
  data.messageFlows[2].messageText='Send';
  data.messageFlows.push({...data.messageFlows[2],id:'m3',sequenceNumber:4,messageText:'Record'});
  data.messageFlows.reverse();
  await seed(page,data,direct);
  expect(await sequence(page)).toEqual([[1,'Charge',after],[2,'Log',after],[3,'Send',together],[4,'Record',together]]);
  await page.locator('.flowItem[data-flow-id=m1] .flowRoute').click();
  await page.keyboard.press('Delete');
  const remaining=[[1,'Charge',after],[2,'Send',after],[3,'Record',together]];
  expect(await sequence(page)).toEqual(remaining);
  await page.keyboard.press('Control+a');
  await page.locator('.componentGroup').first().locator('.componentShape').click({button:'right'});
  await page.locator('#ctxDuplicate').click();
  expect(await sequence(page)).toEqual([...remaining,[4,'Charge',after],[5,'Send',after],[6,'Record',together]]);
});

function expectSeparated(boxes){
  expect(boxes).toHaveLength(3);
  for(const [i,a] of boxes.entries()){
    for(const b of boxes.slice(0,i)){
      expect(a.x+a.width<=b.x || b.x+b.width<=a.x || a.y+a.height<=b.y || b.y+b.height<=a.y).toBe(true);
    }
  }
}
const boxes=(page,selector)=>page.evaluate(selector=>Array.from(document.querySelectorAll(selector),node=>node.getBoundingClientRect().toJSON()),selector);
for(const style of ['straight','arc','angular']){
  test('parallel '+style+' paths separate dots and labels, preserve endpoints and pause together',async({page})=>{
    const data=parallel(style);
    const present=style!=='angular';
    await seed(page,data,style==='straight'?direct:'/');
    const original=await saved(page);
    if(present) await page.locator('#presentationBtn').click();
    const endpoints=()=>page.evaluate(()=>Array.from(document.querySelectorAll('.flowPath'),path=>
      [0,path.getTotalLength()].map(length=>{const p=path.getPointAtLength(length);return [Math.round(p.x),Math.round(p.y)];})));
    const originalPorts=await endpoints();
    await page.clock.install({time:new Date(2026,1,1)});
    await page.clock.pauseAt(new Date(2026,1,1,0,0,5));
    await page.locator('#nextMessageBtn').click();
    const labelOrder=()=>page.evaluate(()=>Array.from(document.querySelectorAll('.messageToken'))
      .sort((a,b)=>a.querySelector('rect').getBoundingClientRect().y-b.querySelector('rect').getBoundingClientRect().y)
      .map(node=>node.dataset.flowId));
    const initialOrder=await labelOrder();
    expectSeparated(await boxes(page,'.messageToken rect'));
    if(present){
      await expect(page.locator('#presentationMessage')).toHaveText('Charge | Log');
      await expect(page.locator('#presentationRoute')).toHaveText('Web UI → Service');
    }
    await page.clock.runFor(850);
    expect(await endpoints()).toEqual(originalPorts);
    const dots=await boxes(page,'.messageToken circle');
    expectSeparated(dots);
    expectSeparated(await boxes(page,'.messageToken rect'));
    expect(await labelOrder()).toEqual(initialOrder);
    await page.locator('#startBtn').click();
    await page.clock.runFor(3000);
    expect(await boxes(page,'.messageToken circle')).toEqual(dots);
    await page.locator('#startBtn').click();
    await page.clock.runFor(900);
    await expect(page.locator('#playbackPhase')).toHaveText('Received');
    expectSeparated(await boxes(page,'.messageToken rect'));
    expect(await labelOrder()).toEqual(initialOrder);
    const points=await page.locator('.messageToken circle').evaluateAll(nodes=>nodes.map(el=>[Math.round(el.cx.baseVal.value),Math.round(el.cy.baseVal.value)]));
    expect(points).toEqual(originalPorts.map(pair=>pair[1]));
    await page.locator('#stopBtn').click();
    expect((await saved(page)).messageFlows).toEqual(original.messageFlows);
  });
}

for(const format of ['GIF','Video']){
  test(format+' uses the same routes, labels and consolidated header as live playback',async({page})=>{
    await seed(page,parallel());
    // Inspect the exact SVG that the preview and encoders send to rasterization.
    await page.evaluate(()=>{
      const create=window.MessageFlowExportRenderer.create;
      window.MessageFlowExportRenderer={create(...args){
        const renderer=create(...args);
        window.testRenderer=renderer;
        return renderer;
      }};
    });
    await openExport(page,format);
    await page.locator('#exportComposition').selectOption('presentation');
    await page.locator('#exportSize').selectOption('640');
    await expect(page.locator('#exportStatus')).toHaveText('Ready to export');
    const frames=await page.evaluate(()=>{
      const renderer=window.testRenderer;
      const transfer=renderer.timeline.phases[0];
      return [transfer.duration*.54,transfer.end].map(time=>{
        const svg=new DOMParser().parseFromString(renderer.svgAt(time),'image/svg+xml');
        const rects=Array.from(svg.querySelectorAll('.exportTokenLabel'),el=>Object.fromEntries(['x','y','width','height'].map(key=>[key,Number(el.getAttribute(key))])));
        return {rects,dots:Array.from(svg.querySelectorAll('.exportToken'),el=>Number(el.getAttribute('cy'))),
          paths:Array.from(svg.querySelectorAll('.exportActivePath'),node=>node.getAttribute('d')),
          text:Array.from(svg.querySelectorAll('text'),node=>node.textContent)};
      });
    });
    for(const frame of frames){
      expectSeparated(frame.rects);
      expect(frame.text).toContain('Charge | Log');
      expect(frame.text).toContain('Web UI → Service');
      expect(new Set(frame.paths).size).toBe(3);
    }
    expect(new Set(frames[0].dots).size).toBe(3);
    expect(new Set(frames[1].dots).size).toBe(1);
  });
}
