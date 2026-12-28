import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/storage/autosave.js';

function setup(locks){
  const writes=[],statuses=[];
  let conflict=false;
  const repository={
    save:value=>writes.push(value),
    resume:value=>writes.push({resume:value}),
    checkForConflict:busy=>{if(busy)conflict=true;return conflict;},
    conflicted:()=>conflict
  };
  const queue=globalThis.MessageFlowAutosave.create({
    repository,key:'diagram',locks,onStatus:result=>statuses.push(result)
  });
  return {queue,writes,statuses,repository};
}

test('rapid changes save once, explicit save checks conflicts, and deferred saves can be flushed',async()=>{
  const {queue,writes,statuses,repository}=setup();
  const document={version:3};
  queue.schedule({version:1});
  queue.schedule({version:2});
  queue.schedule(document);
  assert.equal(statuses.at(-1).pending,true);
  await Promise.resolve();
  assert.deepEqual(writes,[document]);
  queue.schedule(document,{explicit:true});
  await queue.flush();
  assert.equal(statuses.at(-1).explicit,true);
  assert.deepEqual(writes,[document]);
  queue.schedule({version:4},{defer:true});
  queue.schedule({version:5},{defer:true});
  await Promise.resolve();
  assert.equal(writes.length,1);
  await queue.flush();
  assert.deepEqual(writes.at(-1),{version:5});
  repository.checkForConflict(true);
  queue.schedule({version:6});
  await queue.flush();
  assert.equal(writes.length,2);
});

test('one lock writes the most recent version and preserves explicit recovery intent',async()=>{
  let release,calls=0;
  const {queue,writes,statuses}=setup({request:(key,options,callback)=>{
    calls++;
    assert.equal(key,'diagram');
    assert.equal(options.ifAvailable,true);
    return new Promise(resolve=>{release=()=>resolve(callback({}));});
  }});
  queue.schedule(1,{resume:true,explicit:true});
  const saving=queue.flush();
  queue.schedule(2);
  queue.schedule(3);
  assert.equal(writes.length,0);
  release();
  await saving;
  assert.equal(calls,1);
  assert.deepEqual(writes,[{resume:3}]);
  assert.deepEqual(statuses.at(-1),{pending:false,success:true,explicit:true});
});

test('a database transaction keeps the save pending and coalesces later edits until completion',async()=>{
  const {queue,writes,statuses,repository}=setup();
  let release;
  repository.save=value=>{
    writes.push(value);
    if(value===1)return new Promise(resolve=>{release=resolve;});
  };
  queue.schedule(1);
  const first=queue.flush();
  queue.schedule(2);
  queue.schedule(3);
  await Promise.resolve();
  assert.deepEqual(writes,[1]);
  assert.equal(statuses.at(-1).pending,true);
  release();
  await first;
  assert.deepEqual(writes,[1,3]);
  assert.equal(statuses.at(-1).success,true);
  assert.equal(statuses.at(-1).pending,false);
});

test('a busy writer pauses saves without attempting an unlocked write',async()=>{
  const {queue,writes,repository,statuses}=setup({request:(_,options,callback)=>callback(null)});
  queue.schedule(1);
  await queue.flush();
  queue.schedule(2);
  assert.ok(repository.conflicted());
  assert.equal(writes.length,0);
  assert.equal(statuses.at(-1).pending,false);
});

test('lock failure preserves the next edit, and storage failure permits retry of the same version',async()=>{
  let reject,calls=0;
  const {queue,writes,statuses,repository}=setup({request:(_,options,callback)=>{
    if(calls++===0)return new Promise((resolve,fail)=>{reject=fail;});
    return callback({});
  }});
  queue.schedule(1);
  const saving=queue.flush();
  queue.schedule(2);
  reject(new Error('lock failure'));
  await saving;
  assert.deepEqual(writes,[2]);
  assert.equal(statuses.find(s=>s.error).error.message,'lock failure');
  const save=repository.save;
  repository.save=()=>{throw new Error('quota');};
  queue.schedule(3,{explicit:true});
  await queue.flush();
  assert.equal(statuses.at(-1).error.message,'quota');
  assert.equal(statuses.at(-1).explicit,true);
  repository.save=save;
  queue.schedule(3);
  await queue.flush();
  assert.deepEqual(writes,[2,3]);
  assert.equal(statuses.at(-1).success,true);
});
