import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/model/elementCatalog.js';
import '../../src/model/formatting.js';

const formatting=globalThis.MessageFlowFormatting;

test('component formatting is an independent snapshot of just the appearance',()=>{
  const values={
    fillColor:'#234567',fillOpacity:0,borderColor:'#efefef',borderWidth:0,borderStyle:'dashed',
    borderOpacity:.7,textColor:'#123456',textOpacity:0,fontSize:21,fontWeight:700,textAlign:'right'
  };
  const source={id:'a',shape:'rectangle',name:'Source',width:100,height:140,...values};
  const format=formatting.copy(source);
  source.fillOpacity=1;
  assert.deepEqual(format,{kind:'component',values});
  const targets=[
    {id:'b',shape:'umlPort',name:'Port',x:33,y:30,ownerId:'c',attachment:{side:'right',offset:.2}},
    {id:'c',shape:'umlClass',width:220,height:85,details:'name',stereotype:'service',fontSize:12}
  ];
  const expected=targets.map(c=>({...c,...values}));
  assert.equal(formatting.apply(format,targets),true);
  assert.deepEqual(targets,expected);
  assert.equal(formatting.apply(format,targets),false);
  const flow={id:'link'};
  assert.equal(formatting.apply(format,[],flow),false);
  assert.deepEqual(flow,{id:'link'});
});

test('legacy defaults transfer across shapes and identical appearances require no change',()=>{
  const text=formatting.copy({shape:'text'});
  assert.equal(text.values.fillColor,'transparent');
  assert.equal(text.values.borderWidth,0);
  assert.equal(text.values.fontSize,18);
  const box={shape:'package'};
  assert.equal(formatting.componentAppearance(box).fillOpacity,.38);
  assert.equal(formatting.componentAppearance(box).textAlign,'left');
  assert.equal(formatting.apply(text,[box]),true);
  assert.deepEqual(formatting.componentAppearance(box),text.values);
  const link={id:'x'};
  assert.equal(formatting.apply(formatting.copy(null,{}),[],link),false);
  assert.deepEqual(link,{id:'x'});
  assert.equal(formatting.copy(null,null),null);
});

test('connection formatting keeps geometry, hidden state, timing and unrelated style fields',()=>{
  const values={color:'#556677',opacity:0,lineStyle:'dotted',thickness:3,textColor:'#334455',textOpacity:.4};
  const format=formatting.copy(null,{style:{...values,extra:'source'},connectionStyle:'straight'});
  const target={id:'b',messageText:'Callback',timing:'withPrevious',hiddenInDrawingMode:true,
    sourceComponentId:'src',targetComponentId:'dst',connectionStyle:'arc',controlPoint:{x:16,y:26},
    labelOffset:{x:4,y:9},actionText:'Update',style:{extra:'target',thickness:2}};
  const before=structuredClone(target);
  assert.equal(formatting.apply(format,[],target),true);
  assert.deepEqual(target,{...before,style:{extra:'target',...values}});
  assert.equal(formatting.apply(format,[],target),false);
  const component={shape:'text'};
  assert.equal(formatting.apply(format,[component]),false);
  assert.deepEqual(component,{shape:'text'});
});
