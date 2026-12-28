import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/model/elementCatalog.js';
import '../../src/canvas/connections.js';

const connections=globalThis.MessageFlowConnections;

test('a UML port resolves its own dynamic anchor on each side and updates after moving',()=>{
  const component={id:'port',shape:'umlPort',x:10,y:20,width:14,height:14,attachment:{}};
  const target={id:'service',x:500,y:80,width:200,height:100};
  for(const [side,x,y] of [['right',24,27],['bottom',17,34],['left',10,27],['top',17,20]]){
    component.attachment.side=side;
    const sourcePortId=connections.nearestPortId(component,target);
    assert.equal(sourcePortId,side+':0.500');
    const path=connections.buildConnectionPath({sourcePortId,targetPortId:'left50'},component,target);
    assert.deepEqual(path.sourcePoint,{x,y});
    assert.deepEqual(path.targetPoint,{x:500,y:130});
    assert.doesNotMatch(path.d,/NaN/);
  }
});

test('reconnecting the same endpoint is a no-op, and changing the target preserves the source',()=>{
  const flow={sourceComponentId:'a',sourcePortId:'right50',targetComponentId:'b',targetPortId:'top50'};
  assert.equal(connections.reconnect(flow,'target',{componentId:'b',portId:'top50'}),false);
  assert.equal(connections.reconnect(flow,'target',{componentId:'c',portId:'left50'}),true);
  assert.deepEqual(flow,{sourceComponentId:'a',sourcePortId:'right50',targetComponentId:'c',targetPortId:'left50'});
});
