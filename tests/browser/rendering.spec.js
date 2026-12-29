import {test,expect} from '@playwright/test';
import {diagram} from '../fixtures/diagram.js';
import {saved} from './autosaveHelpers.js';

const direct=new URL('../../index.html',import.meta.url).href;
async function seed(page,address='/'){
  const data=diagram();
  data.components[0].shape='roundedRectangle';
  data.messageFlows[0].hiddenInDrawingMode=false;
  data.components.push(...data.components.map(c=>({...c,id:c.id+'2',y:c.y+260})));
  data.messageFlows.push({id:'other',sourceComponentId:'web2',targetComponentId:'service2',
    messageText:'Receipt',sequenceNumber:3,timing:'afterPrevious',connectionStyle:'straight'});
  Object.assign(data.settings,{animationSpeed:50,loopAnimation:false,snapToGrid:false,smartGuides:false});
  await page.goto(address);
  await page.locator('#importInput').setInputFiles({
    name:'Rendering.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))
  });
  await expect(page.locator('.flowItem')).toHaveCount(3);
  await saved(page);
}

// A markup comparison alone would pass if the editor destroyed and recreated
// every element. Keep references and observe writes to the unaffected subtrees.
async function observe(page,selectors){
  await page.evaluate(selectors=>{
    const nodes=selectors.map(selector=>document.querySelector(selector));
    if(nodes.includes(null))throw Error('Missing node '+selectors[nodes.indexOf(null)]);
    const writes=[];
    const observer=new MutationObserver(records=>writes.push(...records.map(r=>r.target.nodeName+':'+r.type)));
    for(const node of nodes)observer.observe(node,{subtree:true,attributes:true,childList:true,characterData:true});
    window.checkLayers=()=>{
      observer.disconnect();
      return {writes,replaced:selectors.filter((selector,i)=>document.querySelector(selector)!==nodes[i])};
    };
  },selectors);
}
async function unchanged(page){
  expect(await page.evaluate(()=>window.checkLayers())).toEqual({writes:[],replaced:[]});
}

test.beforeEach(({page})=>{
  page._renderErrors=[];
  page.on('pageerror',err=>page._renderErrors.push(err.message));
});
test.afterEach(({page})=>expect(page._renderErrors).toEqual([]));

test('drag and undo change the affected geometry while preserving unrelated SVG subtrees',async({page})=>{
  await seed(page,direct);
  const component=page.locator('.componentGroup[data-id=web] .componentShape');
  const box=await component.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
  const path=page.locator('#path-request'),original=await path.getAttribute('d');
  const handle=await path.elementHandle();
  await observe(page,['#gridRect','.componentGroup[data-id=web2]','#path-other',
    '.flowLabelGroup[data-id=other]','.flowItem[data-flow-id=other]','.presentationStep:last-child .timelineMessage']);
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+55,y+25,{steps:5});
  await expect(path).not.toHaveAttribute('d',original);
  expect(await handle.evaluate(node=>node.isConnected)).toBe(true);
  await page.mouse.up();
  await unchanged(page);
  await page.locator('#undoBtn').click();
  await expect(path).toHaveAttribute('d',original);
  expect(await handle.evaluate(node=>node.isConnected)).toBe(true);
});

test('a viewport refresh preserves selected connection handles and presentation details',async({page})=>{
  await page.clock.install();
  await seed(page);
  await page.locator('.flowItem[data-flow-id=request] .flowName').click();
  await expect(page.locator('.flowEndpointHandle')).toHaveCount(2);
  await observe(page,['#selectionLayer','.flowBendHandle','.sourceEndpoint','#path-request']);
  await page.evaluate(()=>window.dispatchEvent(new Event('resize')));
  await unchanged(page);
  await page.locator('#presentationBtn').click();
  await expect(page.locator('.flowEndpointHandle')).toHaveCount(0);
  const active=await page.locator('.timelineMessage').first().elementHandle();
  await observe(page,['#presentationDetails','.storyImage img','.presentationStep:last-child .timelineMessage']);
  await page.locator('#startBtn').click();
  await page.getByRole('button',{name:'Pause animation',exact:true}).click();
  await unchanged(page);
  expect(await active.evaluate(node=>node.isConnected)).toBe(true);
  await expect(page.locator('.timelineMessage').first().locator('.stepProgress')).toHaveAttribute('aria-label','Paused · Sending');
});

test('transfer and processing frames update only live marks and meters',async({page})=>{
  await page.clock.install();
  await seed(page);
  const token=page.locator('.messageToken circle').first();
  const first=page.locator('.flowItem[data-flow-id=request]');
  const idle=['#viewport #componentsLayer','#connectionsLayer','#labelsLayer','#annotationsLayer',
    '.flowItem[data-flow-id=other]','.presentationStep:last-child .timelineMessage'];
  const card=await first.elementHandle();
  const timeline=await page.locator('.timelineMessage').first().elementHandle();
  const label=await page.locator('.flowLabelGroup[data-id=request]').elementHandle();
  await page.locator('#startBtn').click();
  await page.clock.runFor(350);
  const dot=await token.elementHandle(),trace=await page.locator('.messageTrace').first().elementHandle();
  const start=await token.getAttribute('cx');
  await observe(page,idle);
  await page.clock.runFor(420);
  await unchanged(page);
  expect(await token.getAttribute('cx')).not.toBe(start);
  for(const node of [dot,trace,card,timeline])expect(await node.evaluate(n=>n.isConnected)).toBe(true);
  await expect(first.locator('.flowTiming')).toHaveText('Sending');
  await page.clock.runFor(1650);
  await expect(page.locator('#playbackPhase')).toHaveText('Processing');
  const bar=page.locator('.processingProgress').first(),width=await bar.getAttribute('width');
  await observe(page,[...idle,'.processingCallout']);
  await page.clock.runFor(160);
  await unchanged(page);
  expect(Number(await bar.getAttribute('width'))).toBeGreaterThan(Number(width));
  await page.clock.runFor(750);
  await expect(first.locator('.flowTiming')).toHaveText('Completed');
  await expect(page.locator('.flowItem[data-flow-id=other]')).toHaveClass(/activeAnim/);
  await page.locator('#stopBtn').click();
  await expect(first.locator('.flowTiming')).toHaveText('First message');
  await expect(page.locator('.flowItem.activeAnim')).toHaveCount(0);
  await expect(page.locator('#playbackLayer > *')).toHaveCount(0);
  for(const node of [label,card,timeline])expect(await node.evaluate(n=>n.isConnected)).toBe(true);
});

test('search, compact view and folding reconnect progress to the visible cards during playback',async({page})=>{
  await page.clock.install();
  await seed(page);
  await page.locator('.flowGroupToggle').click();
  await page.locator('#startBtn').click();
  await expect(page.locator('.foldedSummary')).toHaveClass(/playing/);
  await page.clock.runFor(250);
  await page.locator('#flowSearch').fill('Accepted');
  await expect(page.locator('.flowItem')).toHaveCount(1);
  await page.locator('[data-flow-view=compact]').click();
  const meter=page.locator('.flowItem .stepProgress');
  const value=Number(await meter.getAttribute('aria-valuenow'));
  expect(value).toBeGreaterThan(0);
  await page.clock.runFor(240);
  expect(Number(await meter.getAttribute('aria-valuenow'))).toBeGreaterThan(value);
  await page.locator('#clearFlowSearch').click();
  await expect(page.locator('.foldedSummary')).toHaveClass(/playing/);
  await page.locator('#stopBtn').click();
  await expect(page.locator('.foldedSummary')).not.toHaveClass(/playing/);
  await expect(page.locator('.flowItem[data-playback-state=idle]')).toHaveCount(3);
});
