import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {diagram} from '../fixtures/diagram.js';
import {openExport} from './exportHelpers.js';
import {savedText} from './autosaveHelpers.js';

async function seed(page,data=diagram(),direct=false){
  await page.goto(direct?new URL('../../index.html',import.meta.url).href:'/');
  await page.locator('#importInput').setInputFiles({
    name:'Media.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))
  });
  await expect(page.locator('.flowItem')).toHaveCount(data.messageFlows.length);
}

async function download(page,info,extension){
  const pending=page.waitForEvent('download');
  await page.locator('#exportStart').click();
  const result=await pending;
  expect(result.suggestedFilename()).toBe('Media.'+extension);
  const file=info.outputPath(result.suggestedFilename());
  await result.saveAs(file);
  return readFile(file);
}

test('invalid animation settings explain the fix and only block applicable exports',async({page},info)=>{
  await seed(page);
  const before=await savedText(page);
  await openExport(page,'GIF');
  const size=page.getByLabel('Message label size in pixels');
  const start=page.locator('#exportStart');
  const fix=page.locator('#exportFix');
  const downloads=[];
  page.on('download',file=>downloads.push(file.suggestedFilename()));
  for(const value of ['','7','97','12.5']){
    await size.fill(value);
    await expect(size).toHaveAttribute('aria-invalid','true');
    await expect(size).toHaveAccessibleDescription('Enter a whole number from 8 to 96 px.');
    await expect(page.locator('#exportTokenLabelSizeError')).toBeVisible();
    await expect(start).toBeDisabled();
  }
  await fix.click();
  await expect(size).toBeFocused();
  await size.press('Enter');
  await expect(start).toBeDisabled();

  for(const format of ['png','svg']){
    await page.locator('[data-export-format="'+format+'"]').click();
    await expect(page.locator('#exportStatus')).toHaveText('Ready to export');
    await expect(fix).toBeHidden();
    await expect(size).toBeDisabled();
    expect(await page.locator('#exportSettings').evaluate(form=>form.checkValidity())).toBe(true);
    const bytes=await download(page,info,format);
    if(format==='png')expect(bytes.subarray(1,4).toString()).toBe('PNG');
    else expect(bytes.toString()).toContain('<svg');
    await expect(size).toBeDisabled();
    await page.locator('[data-export-format="video"]').click();
    await expect(size).toHaveValue('12.5');
    await expect(size).toHaveAttribute('aria-invalid','true');
    await expect(start).toBeDisabled();
  }
  expect(downloads).toEqual(['Media.png','Media.svg']);
  await page.keyboard.press('Escape');
  expect(await savedText(page)).toBe(before);
  await openExport(page,'GIF');
  await expect(size).toHaveValue('24');
});

test('turning off message names permits GIF export with an unfinished label size on file URLs',async({page},info)=>{
  const data=diagram();
  data.settings.animationSpeed=100;
  await seed(page,data,true);
  await openExport(page,'GIF');
  await page.locator('#exportSize').selectOption('640');
  const size=page.locator('#exportTokenLabelSize'),names=page.locator('#exportTokenNames');
  for(const value of ['8','96']){
    await size.fill(value);
    await expect(page.locator('#exportStart')).toBeEnabled();
    await expect(page.locator('#exportTokenLabelSizeError')).toBeHidden();
  }
  await size.fill('');
  await names.uncheck();
  await expect(size).toBeDisabled();
  await expect(page.locator('#exportFix')).toBeHidden();
  await names.check();
  await expect(page.locator('#exportTokenLabelSizeError')).toBeVisible();
  await names.uncheck();
  const bytes=await download(page,info,'gif');
  expect(bytes.subarray(0,6).toString()).toBe('GIF89a');
  await expect(size).toBeDisabled();
});

test('a blank filename blocks export and repeat downloads until corrected',async({page},info)=>{
  await seed(page);
  await openExport(page,'SVG');
  const name=page.getByLabel('Filename',{exact:true});
  await name.fill('   ');
  await expect(page.locator('#exportStart')).toBeDisabled();
  await expect(name).toHaveAccessibleDescription('Enter a filename.');
  await page.locator('#exportFix').click();
  await expect(name).toBeFocused();
  await name.fill('Media');
  await expect(page.locator('#exportFilenameError')).toBeHidden();
  await download(page,info,'svg');
  const again=page.locator('#exportDownload'),url=await again.getAttribute('href');
  await name.fill('');
  await expect(again).not.toHaveAttribute('href');
  await name.fill('Updated');
  await expect(again).toHaveAttribute('href',url);
  const pending=page.waitForEvent('download');
  await again.click();
  expect((await pending).suggestedFilename()).toBe('Updated.svg');
});

function styledDiagram(){
  const data=diagram();
  Object.assign(data.components[0],{
    shape:'roundedRectangle',fillColor:'#0080ff',fillOpacity:.5,
    borderStyle:'dashed',borderColor:'#006400',borderWidth:4,borderOpacity:.75,
    fontSize:20,fontWeight:700,textAlign:'left',textColor:'#5a2080',textOpacity:.8
  });
  data.components[1].borderStyle='none';
  const [hidden,visible]=data.messageFlows;
  hidden.style={color:'#ff0000',thickness:6};
  visible.style={color:'#0000ff',opacity:.5,thickness:4,lineStyle:'dotted',textColor:'#792090',textOpacity:.6};
  visible.labelOffset={x:0,y:-65};
  data.messageFlows.push(
    {...visible,id:'absent',sequenceNumber:3,messageText:'Label only',labelOffset:{x:0,y:65},style:{color:'#ff0000',lineStyle:'none',thickness:6}},
    {...visible,id:'clear',sequenceNumber:4,messageText:'Clear',labelOffset:{x:0,y:120},style:{color:'#ff0000',opacity:0,thickness:6}}
  );
  return data;
}

// Compare the still or first frame at preview size. Scaling and lossy video
// encoding can change individual pixels, particularly around text and edges.
async function comparePreview(page,bytes,mime){
  const stats=await page.locator('#exportPreview').evaluate(async(preview,url)=>{
    const video=url.startsWith('data:video/');
    const image=video?document.createElement('video'):new Image();
    if(video){
      image.muted=true;
      image.preload='auto';
      document.body.appendChild(image);
      await new Promise((resolve,reject)=>{
        // Wait for a decoded frame to reach the video surface before drawing.
        image.onloadeddata=()=>{image.currentTime=.001;};
        image.onseeked=resolve;
        image.onerror=()=>reject(new Error('Cannot decode the first frame'));
        image.src=url;
      });
    }else{
      image.src=url;
      await image.decode();
    }
    const {width,height}=preview;
    const context=new OffscreenCanvas(width,height).getContext('2d');
    context.drawImage(image,0,0,width,height);
    if(video)image.remove();
    const actual=context.getImageData(0,0,width,height).data;
    const expected=preview.getContext('2d').getImageData(0,0,width,height).data;
    let difference=0,red=0,blue=0,fill=0;
    for(let i=0;i<actual.length;i+=4){
      for(let j=i;j<i+4;j++)difference+=Math.abs(actual[j]-expected[j]);
      if(actual[i]>240&&actual[i+1]<30&&actual[i+2]<30)red++;
      if(actual[i+2]===255&&Math.abs(actual[i]-128)<=1){
        if(Math.abs(actual[i+1]-128)<=1)blue++;
        if(Math.abs(actual[i+1]-192)<=1)fill++;
      }
    }
    return {meanError:difference/actual.length,red,blue,fill};
  },'data:'+mime+';base64,'+bytes.toString('base64'));
  const animated=mime==='image/gif'||mime.startsWith('video/');
  expect(stats.meanError).toBeLessThan(animated?4:1);
  if(!animated){
    expect(stats.red).toBe(0);
    expect(stats.blue).toBeGreaterThan(100);
    expect(stats.fill).toBeGreaterThan(1000);
  }
}

for(const format of ['PNG','SVG'])test(format+' matches the preview and omits invisible arrowheads',async({page},info)=>{
  await seed(page,styledDiagram(),format==='SVG');
  await openExport(page,format);
  const bytes=await download(page,info,format.toLowerCase());
  await comparePreview(page,bytes,format==='PNG'?'image/png':'image/svg+xml');
  if(format==='SVG'){
    const svg=bytes.toString();
    expect(svg).not.toContain('Submit order');
    expect(svg).toContain('Label only');
    expect(svg).toContain('Clear');
    expect(svg.match(/<marker /g)).toHaveLength(1);
    expect(svg.match(/id="path-[^"]+"/g)).toEqual(['id="path-response"']);
    expect(svg).toContain('marker-end="url(#export-arrow-1)"');
    expect(svg).toContain('fill="#0000ff" fill-opacity="0.5"');
    expect(svg).toContain('stroke="#0000ff" stroke-width="4" stroke-opacity="0.5"');
    expect(svg).toContain('stroke-dasharray="4 8"');
    expect(svg).toContain('fill="#792090" fill-opacity="0.6"');
    for(const style of ['stroke-dasharray: 16px, 12px','stroke-opacity: 0.75','stroke: rgb(0, 100, 0)',
      'font-size: 20px','font-weight: 700','text-anchor: start','fill: rgb(90, 32, 128)','fill-opacity: 0.8']){
      expect(svg).toContain(style);
    }
  }
});

for(const extension of ['gif','mp4','webm'])test(extension+' first frame matches the styled preview',async({page},info)=>{
  const data=styledDiagram();
  data.settings.animationSpeed=100;
  await seed(page,data);
  const video=extension!=='gif';
  await openExport(page,video?'Video':'GIF');
  await page.locator('#exportSize').selectOption('640');
  await page.locator('#exportRange').selectOption('range');
  await page.locator('#exportThrough').selectOption('0');
  await expect(page.locator('#exportStatus')).toHaveText('Ready to export');
  if(video){
    const offered=await page.locator('#exportVideoFormat option').evaluateAll(nodes=>nodes.map(node=>node.value));
    test.skip(!offered.includes(extension),extension+' encoding unavailable');
    await page.locator('#exportVideoFormat').selectOption(extension);
    await expect(page.locator('#exportStatus')).toHaveText('Ready to export');
  }
  const bytes=await download(page,info,extension);
  await comparePreview(page,bytes,video?'video/'+extension:'image/gif');
});
