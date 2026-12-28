// Exercise the real direct-open editor in a fresh browser context for each size.
import {chromium} from '@playwright/test';
import {readFile, writeFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';

const {values:{save,baseline}} = parseArgs({options:{save:{type:'string'},baseline:{type:'string'}}});
const median = values => values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];

function diagram(size){
  const columns = Math.ceil(Math.sqrt(size));
  const components = Array.from({length:size}, (_,i)=>({
    id:'c'+i, name:'Service '+(i+1), shape:'roundedRectangle',
    x:40+(i%columns)*360, y:50+Math.floor(i/columns)*190, width:150, height:80
  }));
  const messageFlows = components.map(({id},i)=>({
    id:'f'+i, sourceComponentId:id, targetComponentId:components[(i+1)%size].id,
    sequenceNumber:i+1, messageText:'Message '+(i+1),
    connectionStyle:['arc','angular','straight'][i%3],
    timing:i%5===1?'withPrevious':'afterPrevious'
  }));
  return {components,messageFlows,settings:{zoom:0.6,animationMode:'auto',animationSpeed:1}};
}

async function measure(browser,size){
  const page = await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'no-preference'});
  const errors = [];
  page.on('pageerror',error=>errors.push(error));
  try{
    await page.goto(new URL('../index.html',import.meta.url).href);
    await page.locator('#importInput').setInputFiles({
      name:'Benchmark.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(diagram(size)))
    });
    await page.waitForFunction(n=>document.querySelectorAll('.flowLabelGroup').length===n,size);
    const results = await page.evaluate(async ()=>{
      const frame = ()=>new Promise(resolve=>requestAnimationFrame(resolve));
      const redraws = [], rates = [];
      await document.fonts.ready;
      for(let i=0;i<11;i++){
        await frame();
        const start = performance.now();
        window.dispatchEvent(new Event('resize'));
        document.querySelector('#diagram').getBoundingClientRect();
        if(i>=2) redraws.push(performance.now()-start);
      }
      for(let i=0;i<3;i++){
        document.querySelector('#startBtn').click();
        await frame();
        const start = await frame();
        let now = start, frames = 0;
        const position = ()=>document.querySelector('.messageToken circle')?.getAttribute('cx');
        const initial = position();
        while(now-start < 1200){
          now = await frame();
          frames++;
        }
        if(!initial || !position() || position()===initial) throw Error('Expected a moving token during the sample');
        rates.push(frames*1000/(now-start));
        document.querySelector('#stopBtn').click();
        await frame();
      }
      return {redraws,rates};
    });
    if(errors.length) throw errors[0];
    const round = n=>Math.round(n*10)/10;
    return {size, redrawMs:round(median(results.redraws)), playbackFps:round(median(results.rates))};
  }finally{ await page.close(); }
}

const reference = baseline ? JSON.parse(await readFile(baseline,'utf8')) : null;
const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || undefined});
const results = [];
try{
  console.log('Browser',browser.version(), '· equal component and connection counts');
  for(const size of [10,50,100,250]){
    const row = await measure(browser,size);
    results.push(row);
    console.log(size,'· editor redraw',row.redrawMs,'ms · playback',row.playbackFps,'FPS');
    if(reference){
      const old = reference.find(entry=>entry.size===size);
      if(!(old?.redrawMs>0 && old?.playbackFps>0)) throw Error('Invalid baseline for size '+size);
      if(row.redrawMs>old.redrawMs*1.3+2 || row.playbackFps<old.playbackFps*0.75){
        console.error('Performance regression at size',size,'compared with',old);
        process.exitCode = 1;
      }
    }
  }
  if(save) await writeFile(save,JSON.stringify(results,null,2)+'\n');
}finally{ await browser.close(); }
