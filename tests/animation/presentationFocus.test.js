import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/animation/presentationFocus.js';
import '../../src/storage/diagramDocument.js';
import {diagram} from '../fixtures/diagram.js';

const focus=globalThis.MessageFlowPresentationFocus;
const normalize=globalThis.MessageFlowDocuments.normalizeDiagram;
const {components,messageFlows}=diagram();
const lookup=new Map([...components,{id:'port',ownerId:'service'},{id:'socket',ownerId:'port'},
  {id:'db',x:900,y:320,width:140,height:110}].map(c=>[c.id,c]));
const write={id:'write',sourceComponentId:'socket',targetComponentId:'db'};
const all=[...messageFlows,write];

const selected=name=>focus.resolve({presentationFocus:{mode:name}});

test('old diagrams default to Overview and preserve saved combinations until a mode is chosen',()=>{
  const data=diagram();
  assert.equal(normalize(data).settings.presentationFocus,undefined);
  assert.equal(focus.resolve(data.settings).mode,'overview');
  for(const name of Object.keys(focus.modes)){
    const {mode,...effects}=selected(name);
    assert.equal(mode,name);
    assert.equal(focus.resolve({presentationFocus:effects}).mode,name);
  }
  const old={trace:true,reveal:true,follow:true,background:40,maxZoom:2};
  data.settings.presentationFocus=old;
  data.settings.showInactiveConnectionsInPresentation=false;
  const settings=normalize(data).settings;
  assert.deepEqual(settings.presentationFocus,old);
  const saved=focus.resolve(settings);
  assert.equal(saved.mode,null);
  assert.equal(saved.trace && saved.reveal && saved.follow,true);
  assert.equal(saved.inactive,false);
  const presentationFocus=focus.update(settings,'follow');
  assert.equal(focus.resolve({presentationFocus}).maxZoom,2);
  assert.equal(focus.resolve({presentationFocus}).trace,false);
  assert.deepEqual(settings.presentationFocus,old);
});

test('only Spotlight and Follow outline participants, regardless of earlier highlight switches',()=>{
  const byMode={};
  for(const mode of Object.keys(focus.modes)){
    const expected=mode==='spotlight' || mode==='follow';
    byMode[mode]={highlight:!expected};
    assert.equal(selected(mode).highlight,expected);
    const settings=normalize({...diagram(),settings:{presentationFocus:{mode,byMode}}}).settings;
    assert.equal(focus.resolve(settings).highlight,expected);
    assert.equal(Object.hasOwn(focus.modes[mode].options,'highlight'),false);
  }
  const updated=focus.update({presentationFocus:{mode:'trace',byMode}},'spotlight',{background:43});
  for(const options of Object.values(updated.byMode))assert.equal(Object.hasOwn(options,'highlight'),false);
  assert.equal(updated.byMode.spotlight.background,43);
  for(const [effects,expected] of [
    [{background:40,highlight:false},true],[{follow:true,highlight:false},true],
    [{reveal:true,highlight:true},false],[{trace:true,highlight:true},false],
    [{trace:true,reveal:true,highlight:true},true],[{trace:true,follow:true,highlight:false},false]
  ])assert.equal(focus.resolve({presentationFocus:effects}).highlight,expected);
});

test('each mode keeps its own options when switching',()=>{
  const data=diagram();
  function change(mode,options){
    data.settings.presentationFocus=focus.update(data.settings,mode,options);
    return focus.resolve(normalize(JSON.parse(JSON.stringify(data))).settings);
  }
  assert.equal(change('spotlight',{background:100,inactive:false}).mode,'spotlight');
  assert.equal(change('follow',{maxZoom:1.13,background:0,movement:'quick',framing:'wide'}).inactive,true);
  assert.equal(change('reveal',{inactive:false}).highlight,false);
  assert.equal(change('trace').inactive,true);
  assert.equal(change('spotlight').inactive,false);
  assert.equal(change('spotlight').background,100);
  assert.equal(change('follow').background,0);
  assert.equal(change('follow').maxZoom,1.13);
  assert.equal(change('follow').framing,'wide');
  assert.equal(change('follow').movement,'quick');
  assert.equal(change('reveal').inactive,false);
  assert.equal(change('overview').inactive,true);
});

test('whole percentages round-trip and invalid settings are rejected, including inactive modes',()=>{
  const data=diagram();
  for(let percent=10;percent<=320;percent++){
    const options={maxZoom:percent/100,background:percent%101};
    data.settings.presentationFocus={mode:'follow',byMode:{follow:options}};
    assert.deepEqual(normalize(data).settings.presentationFocus.byMode.follow,options);
  }
  for(const value of [null,[],{follow:1},{background:-1},{background:101},{background:42.5},
    {highlight:'true'},{reveal:null},{trace:[]},{movement:'jump'},{framing:'stretch'},
    {maxZoom:.09},{maxZoom:3.21},{maxZoom:1.234},{maxZoom:'1'},{mode:'custom'},{byMode:[]},
    {mode:'trace',byMode:{follow:{maxZoom:0}}},{byMode:{reveal:{inactive:1}}},{byMode:{unknown:{}}}]){
    assert.throws(()=>normalize({...data,settings:{presentationFocus:value}}),/presentation focus/i);
  }
});

test('one simultaneous group includes all senders, receivers and owners of attached ports',()=>{
  const scene=focus.scene(selected('spotlight'),lookup,all,[write,messageFlows[0]],[]);
  for(const c of lookup.values())assert.deepEqual(scene.component(c),{opacity:1,highlight:true});
  assert.equal(scene.connection('response'),'inactive');
  assert.equal(scene.connection('write'),'active');
});

test('reveal, annotations and trace follow the sampled history, including rewind and final hold',()=>{
  const settings=focus.resolve({presentationFocus:{reveal:true,trace:true,background:40}});
  const frame=(flows,ids,finished=false)=>focus.scene(settings,lookup,all,flows,ids,finished);
  const note={shape:'umlComment',annotatedElementId:'db'};
  const first=frame(messageFlows,[]);
  assert.equal(first.component(note).opacity,0);
  assert.equal(first.component(lookup.get('db')).opacity,0);
  assert.equal(first.connection('write'),'hidden');
  const next=frame([write],new Set(['request','response']));
  assert.equal(next.component(note).opacity,.4);
  assert.equal(next.component(lookup.get('web')).opacity,.4);
  assert.equal(next.connection('response'),'trace');
  const end=frame([write],all.map(f=>f.id),true);
  assert.equal(end.connection('write'),'trace');
  assert.equal(frame(messageFlows,[]).connection('write'),'hidden');
  assert.equal(focus.scene(settings,lookup,all,[],[]),null);
  assert.equal(focus.scene(selected('overview'),lookup,all,[write],[]),null);
});

const area={x:32,y:150,width:840,height:510};
const entries=[{index:4,flows:messageFlows},{index:5,flows:[{...write,sourceComponentId:'service'}]}];
const camera=(options={},items=entries)=>focus.camera({...selected('follow'),...options},
  items,area,lookup,id=>lookup.get(id),()=>null);
const sample=(camera,progress,reduced=false,completed=['request'])=>camera.at({
  index:5,progress,phase:'transfer',completed},1500,reduced);

test('camera respects jump starts, zoom caps, curve and simultaneous bounds, framing and reduced motion',()=>{
  const normal=camera(),wide=camera({framing:'wide'}),tight=camera({framing:'tight'});
  const target=sample(normal,1);
  assert.ok(sample(wide,1).zoom<sample(tight,1).zoom);
  assert.ok(sample(camera({maxZoom:1}),1).zoom<=1);
  assert.deepEqual(sample(normal,0,true),target);
  assert.deepEqual(sample(normal,0,false,[]),target);
  assert.deepEqual(sample(camera({movement:'instant'}),0),target);
  const curve={x:500,y:-500,width:700,height:700};
  const scene=focus.camera(selected('follow'),[{index:5,flows:[messageFlows[0],entries[1].flows[0]]}],
    area,lookup,id=>lookup.get(id),()=>curve);
  const {zoom,panX,panY}=sample(scene,1);
  for(const box of [curve,lookup.get('web'),lookup.get('db')]){
    assert.ok(box.x*zoom+panX>=area.x && (box.x+box.width)*zoom+panX<=area.x+area.width);
    assert.ok(box.y*zoom+panY>=area.y && (box.y+box.height)*zoom+panY<=area.y+area.height);
  }
});

test('a follow transition is repeatable and stays still between nearby messages',()=>{
  const normal=camera(),start=sample(normal,0),middle=sample(normal,.1),end=sample(normal,1);
  assert.ok(start.panX>middle.panX && middle.panX>end.panX);
  assert.deepEqual(sample(normal,.1),middle);
  assert.ok(sample(camera({movement:'quick'}),.1).panX<middle.panX);
  const same=camera({},[entries[0],{index:5,flows:[messageFlows[1]]}]);
  assert.deepEqual(sample(same,0),sample(same,.5));
  const disconnected=camera({},[entries[0],{index:5,flows:[{...write,sourceComponentId:'db',targetComponentId:'service'}]}]);
  const {zoom,panX}=sample(disconnected,0);
  assert.ok(1040*zoom+panX<=area.x+area.width);
});
