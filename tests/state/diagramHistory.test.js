import test from 'node:test';
import assert from 'node:assert/strict';
import {diagram} from '../fixtures/diagram.js';
import '../../src/state/diagramHistory.js';

const {create}=globalThis.MessageFlowHistory;

test('commits immutable diagram data, restores optional fields and reuses untouched live records',()=>{
  const live=diagram(), initial=diagram(), history=create(live);
  const old=history.document(), other=live.components[1];
  live.components[0].fillOpacity=0;
  delete live.components[0].fillColor;
  live.messageFlows[0].controlPoint.x=404;
  history.commit(live,'edit selection');
  const saved=history.document();
  assert.equal(saved.components[1],old.components[1]);
  assert.equal(saved.messageFlows[1],old.messageFlows[1]);
  assert.ok(Object.isFrozen(saved.messageFlows[0].controlPoint));
  live.messageFlows[0].controlPoint.x=10;
  assert.equal(saved.messageFlows[0].controlPoint.x,404);
  const previous=history.undo(live);
  assert.deepEqual(previous,initial);
  assert.equal(previous.components[1],other);
  const next=history.redo(previous);
  assert.equal(next.messageFlows[0].controlPoint.x,404);
  assert.equal(next.components[0].fillOpacity,0);
  assert.ok(!Object.hasOwn(next.components[0],'fillColor'));
  next.messageFlows[0].controlPoint.x=99;
  assert.equal(history.document().messageFlows[0].controlPoint.x,404);
});

test('one grouped action restores added and deleted rows, properties and exact order in both directions',()=>{
  const live=diagram(),history=create(live);
  live.components.unshift({id:'new',name:'New'});
  live.messageFlows.reverse();
  live.messageFlows[0].timing='afterPrevious';
  const token=history.commit(live,'create component');
  live.components[0].name='Store';
  live.messageFlows.pop();
  history.commit(live,'rename',{join:token});
  assert.equal(history.size,1);
  assert.equal(history.undoLabel,'create component');
  assert.deepEqual(history.undo(),diagram());
  assert.equal(history.undo(),null);
  assert.equal(history.redoLabel,'create component');
  assert.deepEqual(history.redo(),live);
  assert.equal(history.redo(),null);
  live.components[1].x+=20;
  history.commit(live,'move');
  live.components[0].name='Database';
  history.commit(live,'rename',{join:token});
  assert.equal(history.size,3);
  assert.equal(history.undo().components[0].name,'Store');
  assert.equal(history.undoLabel,'move');
});

test('a no-op retains redo, a new branch releases it, and view preferences follow ordinary edits',()=>{
  const live=diagram(),history=create(live);
  live.components[0].x+=40;
  live.settings.diagramTheme='technical';
  history.commit(live,'move');
  live.settings.zoom=2;
  live.settings.smartGuides=false;
  assert.equal(history.preferences(live.settings),true);
  assert.equal(history.preferences(live.settings),false);
  const restored=history.undo();
  assert.deepEqual(restored.settings,{...diagram().settings,zoom:2,smartGuides:false});
  assert.equal(history.commit(restored,'nothing changed'),null);
  assert.equal(history.redoLabel,'move');
  const size=history.estimatedBytes;
  restored.components[1].y=5;
  history.commit(restored,'move down');
  assert.ok(history.estimatedBytes<size);
  assert.equal(history.redo(),null);
  assert.equal(history.size,1);
});

test('replacement restores complete settings and records even for reused IDs',()=>{
  const live=diagram(),history=create(live);
  live.components.reverse();
  live.components[1].name='Different diagram';
  live.settings={zoom:1,diagramFileName:'Other.json'};
  live.messageFlows=[];
  history.commit(live,'import',{replace:true});
  assert.equal(history.commit(live,'import again',{replace:true}),null);
  assert.deepEqual(history.undo(live),diagram());
  assert.deepEqual(history.redo(),live);
});

test('the cost of 40 moves is independent of unchanged image data, even on the edited record',()=>{
  function exercise(image){
    const live=diagram();
    live.messageFlows[0].processingImageDataUrl=image;
    const history=create(live);
    for(let i=0;i<40;i++){
      live.messageFlows[0].controlPoint.x++;
      live.components[0].x++;
      history.commit(live,'move');
    }
    assert.equal(history.size,40);
    for(let i=0;i<40;i++)history.undo();
    assert.equal(history.document().components[0].x,100);
    assert.equal(history.document().messageFlows[0].processingImageDataUrl,image);
    return history.estimatedBytes;
  }
  assert.equal(exercise('a'.repeat(1024*1024)),exercise(''));
});

test('eviction bounds count and estimated memory but retains the most recent oversized operation',()=>{
  const live=diagram(),history=create(live,{limit:2,budget:4096});
  for(let i=0;i<3;i++){
    live.components[0].x++;
    history.commit(live,'move');
  }
  assert.equal(history.size,2);
  assert.equal(history.undo().components[0].x,102);
  assert.equal(history.undo().components[0].x,101);
  assert.equal(history.undo(),null);
  history.redo();
  history.redo();
  live.messageFlows[0].processingImageDataUrl='b'.repeat(20000);
  history.commit(live,'import',{replace:true});
  assert.equal(history.size,1);
  assert.ok(history.estimatedBytes>4096);
  assert.equal(history.undo().components[0].x,103);
  history.redo();
  live.components[0].x++;
  history.commit(live,'move');
  assert.equal(history.size,1);
  assert.ok(history.estimatedBytes<4096);
});
