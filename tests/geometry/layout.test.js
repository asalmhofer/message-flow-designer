import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/model/elementCatalog.js';
import '../../src/canvas/selectionLayout.js';

const layout=globalThis.MessageFlowSelectionLayout, elements=globalThis.MessageFlowElements;
const box=(id,x,y,width,height)=>({id,shape:'rectangle',x,y,width,height});
const boxes=()=>[box('a',20,10,90,50),box('b',215,155,150,90),box('c',460,344,120,70)];
const rect=c=>[c.x,c.y,c.width,c.height];
const identity=v=>v;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' differs from '+b);
function begin(items,ids=items.map(c=>c.id),flows=[]){
  return layout.begin(layout.targets(items,ids),items,flows,elements.descendants(ids,items,true));
}

test('aligns either edge or the mean centre on one axis, keeping dimensions and the other axis',()=>{
  for(const [command,pos,size,fraction,line] of [
    ['left','x','width',0,20],['right','x','width',1,580],['centre','x','width',.5,(65+290+520)/3],
    ['top','y','height',0,10],['bottom','y','height',1,414],['middle','y','height',.5,(35+200+379)/3]
  ]){
    const items=boxes(),before=boxes(),gesture=begin(items);
    gesture.apply(command);
    items.forEach((c,i)=>{
      near(c[pos]+c[size]*fraction,line);
      assert.deepEqual({...c,[pos]:before[i][pos]},before[i]);
    });
    assert.equal(gesture.changed(),true);
    begin(items).apply(command);
    gesture.cancel();
    assert.deepEqual(items,before);
    assert.equal(gesture.changed(),false);
  }
});

test('distributes mixed sizes by clear gap or centre interval while leaving both ends fixed',()=>{
  for(const [pos,size,axis] of [['x','width','x'],['y','height','y']]){
    for(const mode of ['gaps','centres']){
      const items=boxes();
      items.splice(2,0,box('d',326,200,76,51));
      const before=structuredClone(items);
      begin(items,['d','c','a','b']).apply(mode+'-'+axis);
      const intervals=items.slice(1).map((b,i)=>{
        const a=items[i];
        return mode==='gaps'?b[pos]-a[pos]-a[size]:b[pos]+b[size]/2-a[pos]-a[size]/2;
      });
      intervals.forEach(value=>near(value,intervals[0]));
      assert.deepEqual(items[0],before[0]);
      assert.deepEqual(items.at(-1),before.at(-1));
      const repeat=begin(items);
      repeat.apply(mode+'-'+axis);
      assert.equal(repeat.changed(),false);
    }
  }
});

test('crowded selections fail without moving components, and zero gaps are allowed',()=>{
  const items=boxes();
  items[2].x=240;
  const gesture=begin(items);
  assert.match(gesture.apply('gaps-x'),/farther apart/);
  assert.equal(gesture.changed(),false);
  items[2].x=260;
  begin(items).apply('gaps-x');
  assert.equal(items[1].x,110);
});

test('matches only requested dimensions to the first selected item in click order',()=>{
  for(const dimension of ['width','height','both']){
    const items=boxes();
    begin(items,['b','a','c']).apply('match-'+dimension);
    boxes().forEach((b,i)=>assert.deepEqual(rect(items[i]),[b.x,b.y,
      dimension==='height'?b.width:150,dimension==='width'?b.height:90]));
  }
});

test('resizing from the north-west keeps the opposite corner fixed, snaps once and respects UML minima',()=>{
  const items=[box('a',0,0,100,100),{...box('b',200,100,200,100),shape:'umlComponent'}];
  const gesture=begin(items);
  gesture.resize('nw',-192,-99,n=>Math.round(n/20)*20);
  assert.deepEqual(items.map(rect),[[-200,-100,150,150],[100,50,300,150]]);
  gesture.resize('nw',500,600,identity);
  assert.deepEqual(items.map(rect),[[140,40,65,80],[270,120,130,80]]);
  gesture.resize('nw',0,0,identity);
  assert.equal(gesture.changed(),false);
  gesture.resize('e',50000,0,identity);
  assert.equal(items[1].width,4000);
  assert.equal(items[0].height,100);
});

test('package contents scale once, attachments keep their size and only internal bends scale',()=>{
  const items=[{...box('package',10,20,300,200),shape:'package'},box('child',50,50,100,60),
    {...box('port',0,0,14,14),shape:'umlPort',ownerId:'child',attachment:{side:'right',ratio:.5}},
    {...box('api',0,0,40,40),shape:'providedInterface',ownerId:'port',attachment:{side:'right',ratio:.5}},
    box('other',410,120,100,100),box('outside',630,100,100,80),
    {...box('otherPort',0,0,14,14),shape:'umlPort',ownerId:'outside',attachment:{side:'left',ratio:.5}}];
  elements.sync(items);
  const ids=['port','child','other','package','api','otherPort'];
  const flows=['other','otherPort'].map(targetComponentId=>({sourceComponentId:'api',targetComponentId,controlPoint:{x:310,y:50}}));
  const before=structuredClone(items),oldFlows=structuredClone(flows);
  assert.deepEqual(layout.targets(items,ids).map(c=>c.id),['other','package']);
  const gesture=begin(items,ids,flows);
  gesture.resize('se',500,200,identity);
  assert.deepEqual(rect(items[1]),[90,80,200,120]);
  assert.deepEqual(rect(items[2]),[283,133,14,14]);
  assert.deepEqual(rect(items[3]),[307,120,40,40]);
  assert.deepEqual(flows[0].controlPoint,{x:610,y:80});
  assert.deepEqual(flows[1],oldFlows[1]);
  assert.deepEqual(items.slice(5),before.slice(5));
  gesture.cancel();
  assert.deepEqual(items,before);
  assert.deepEqual(flows,oldFlows);
  gesture.apply('right');
  assert.deepEqual(rect(items[1]),[250,50,100,60]);
  assert.deepEqual(rect(items[2]),[343,73,14,14]);
});
