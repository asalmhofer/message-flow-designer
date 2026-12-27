import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/model/elementCatalog.js';
import '../../src/canvas/selectionLayout.js';
import '../../src/canvas/smartGuides.js';
import '../../src/storage/diagramDocument.js';
import {diagram} from '../fixtures/diagram.js';
import {defaultPreferences} from '../../src/config/defaults.js';

const {begin}=globalThis.MessageFlowSmartGuides;
const box=(x,y,width=100,height=64)=>({x,y,width,height});
const grid=n=>Math.round(n/24)*24;
const identity=n=>n;
const transpose=({x,y,width,height})=>box(y,x,height,width);
function move(proposed,refs,zoom=1,fallback=identity){
  const matcher=begin(proposed,refs,new Set(),null,zoom);
  const snap=matcher.snapper(0,0,fallback);
  const actual={...proposed,x:snap(proposed.x,'x'),y:snap(proposed.y,'y')};
  return {...actual,guides:matcher.describe(actual)};
}

test('aligns either edge, opposing edges and centres with grid fallback per axis',()=>{
  const ref=box(103,218,156,98);
  for(const [x,expected,kind] of [[106,103,'edge'],[155,159,'edge'],[262,259,'edge'],[0,3,'edge'],[126,131,'centre']]){
    const result=move(box(x,31),[ref],1,grid);
    assert.deepEqual([result.x,result.y],[expected,24]);
    assert.deepEqual(result.guides.map(g=>g.kind),[kind]);
  }
  assert.equal(move(box(106,31),[ref,box(107,380)]).x,107);
  assert.equal(move(box(105,238),[ref]).y,235);
});

test('the five pixel threshold stays constant across zoom levels and ignores moving members and attachments',()=>{
  for(const zoom of [.2,.5,.82,1,1.8,3.2]){
    const ref=box(150,300);
    assert.equal(move(box(150+4.9/zoom,0),[ref],zoom).x,150);
    assert.deepEqual(move(box(150+5.1/zoom,0),[ref],zoom).guides,[]);
  }
  const matcher=begin(box(100,50),[{...box(102,50),id:'copy'},{...box(101,50),ownerId:'ref'}],new Set(['copy']),null,1);
  assert.equal(matcher.snapper(0,0,grid)(100,'x'),96);
  assert.deepEqual(matcher.describe(box(102,50)),[]);
});

test('equal spacing works between neighbours and on either end of a mixed-size row or column',()=>{
  const row=[box(40,100,92),box(180,100,155),box(383,100,116)];
  for(const vertical of [false,true]){
    const axis=vertical?'y':'x',items=vertical?row.map(transpose):row;
    items.forEach(item=>{
      const result=move({...item,[axis]:item[axis]+4},items.filter(c=>c!==item));
      assert.equal(result[axis],item[axis]);
      const gaps=result.guides.find(g=>g.kind==='gap');
      assert.equal(gaps.axis,axis);
      assert.deepEqual(gaps.pairs,[[132,180],[335,383]]);
      assert.ok(result.guides.some(g=>g.kind==='centre'&&g.axis!==axis));
    });
  }
  assert.ok(!move(row[1],[row[0],{...row[2],y:380}]).guides.some(g=>g.kind==='gap'));
  assert.ok(!move(row[1],[row[0],row[2],box(140,90,25)]).guides.some(g=>g.kind==='gap'));
});

test('all resize directions match dimensions, preserve fixed edges and respect constraints',()=>{
  for(const handle of ['n','e','s','w','ne','nw','se','sw']){
    const c={id:'a',shape:'rectangle',...box(100,100)},other=box(410,320,140,96);
    const members=new Set(['a']),items=[c,other];
    const layout=globalThis.MessageFlowSelectionLayout.begin([c],items,[],members);
    const matcher=begin(layout.frame,items,members,handle,1);
    const dx=handle.includes('w')?-37:37,dy=handle.includes('n')?-36:36;
    layout.resize(handle,dx,dy,matcher.snapper(dx,dy,grid));
    assert.deepEqual([c.x,c.y,c.width,c.height],[handle.includes('w')?60:100,handle.includes('n')?68:100,
      /[we]/.test(handle)?140:100,/[ns]/.test(handle)?96:64]);
    assert.equal(matcher.describe(c).filter(g=>g.kind==='size').length,handle.length);
    layout.cancel();
    assert.equal(layout.changed(),false);
  }
  const c={id:'x',shape:'rectangle',...box(0,0)},members=new Set(['x']);
  const layout=globalThis.MessageFlowSelectionLayout.begin([c],[c],[],members);
  const matcher=begin(layout.frame,[box(210,240,54)],members,'e',1);
  layout.resize('e',-43,0,matcher.snapper(-43,0,identity));
  assert.equal(c.width,60);
  assert.deepEqual(matcher.describe(c),[]);
});

test('resizing matches centre lines and equal gaps using the moving edge',()=>{
  const frame=box(180,100,100),left=box(40,100,92),right=box(383,100,116);
  const matcher=begin(frame,[left,right],new Set(),'e',1);
  assert.equal(matcher.snapper(52,0,grid)(152,'x'),155);
  const west=begin(box(210,100,125),[left,right],new Set(),'w',1);
  assert.equal(west.snapper(-27,0,grid)(152,'x'),155);
  const centre=begin(frame,[box(220,300,80)],new Set(),'e',1);
  assert.equal(centre.snapper(63,0,grid)(163,'x'),160);
});

test('smart guides default on and accept a boolean setting in existing JSON',()=>{
  assert.equal(defaultPreferences().smartGuides,true);
  const data=diagram(),normalize=globalThis.MessageFlowDocuments.normalizeDiagram;
  data.settings.smartGuides=false;
  assert.equal(normalize(data).settings.smartGuides,false);
  data.settings.smartGuides='false';
  assert.throws(()=>normalize(data),/smartGuides/);
});
