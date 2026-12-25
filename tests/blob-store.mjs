import assert from 'node:assert/strict';
import {createBlobRoomStore} from '../server/blob-room-store.js';
import app from '../worker/index.js';
class BlobPreconditionFailedError extends Error {
  constructor(){super('Precondition failed');this.name='BlobPreconditionFailedError'}
}
const rows=new Map();let serial=0;
const sdk={
  BlobPreconditionFailedError,
  async put(path,state,opts){
    assert.equal(opts.access,'private');
    const old=rows.get(path);
    if(old&&!opts.allowOverwrite)throw Error('Blob already exists');
    if(opts.ifMatch&&old?.etag!==opts.ifMatch)throw new BlobPreconditionFailedError();
    const etag='"'+(++serial)+'"';
    rows.set(path,{etag,state});
    return {etag};
  },
  async get(path,opts){
    assert.equal(opts.useCache,false);assert.equal(opts.access,'private');
    const row=rows.get(path);if(!row)return null;
    return {statusCode:200,stream:new Response(row.state).body,blob:{etag:row.etag}};
  }
};
const R=createBlobRoomStore(sdk);
assert.equal(await R.get('123456'),null);
assert.equal(await R.create('123456','{"a":1}'),true);
assert.equal(await R.create('123456','{"a":2}'),false);
let first=await R.get('123456');
assert.equal(first.state,'{"a":1}');
assert.equal(await R.update('123456','{"a":3}',first.version),true);
assert.equal(await R.update('123456','{"a":4}',first.version),false);
assert.equal((await R.get('123456')).state,'{"a":3}');
const ask=async(path,body,key='')=>{let request=new Request('https://local.invalid/api/'+path,{method:body?'POST':'GET',headers:{'content-type':'application/json','x-player-key':key},body:body?JSON.stringify(body):undefined});let res=await app.fetch(request,{ROOMS:R});return [res.status,await res.json()]};
let [status,a]=await ask('create',{name:'Spiller A'});assert.equal(status,200);
let [bs,b]=await ask(a.code,{type:'join',name:'Spiller B'});assert.equal(bs,200);
assert.equal((await ask(a.code,undefined,'wrongkey'))[0],403);
let [ss,s]=await ask(a.code,{type:'start'},a.key);assert.equal(ss,200);assert.equal(s.state.lands.length,42);
assert.equal((await ask(a.code,undefined,b.key))[1].state.lands.length,42);
let who=s.state.turn===0?a:b;
let from=s.state.lands.findIndex(t=>t.owner===s.state.turn);
let [rs]=await ask(a.code,{type:'reinforce',a:from,n:s.state.reserve},who.key);assert.equal(rs,200);
assert.equal((await ask(a.code,undefined,b.key))[1].state.phase,'attack');
const missing=await app.fetch(new Request('https://local.invalid/api/create',{method:'POST',body:'{"name":"Test"}'}),{});
assert.equal(missing.status,503);
let oldReq=new Request('https://local.invalid/api/index?room=create',{method:'POST',body:'{"name":"Test"}',headers:{'content-type':'application/json'}});
let rewritten=new Request('https://local.invalid/api/create',oldReq);
assert.deepEqual(await rewritten.json(),{name:'Test'});
console.log('Vercel storage adapter: private access, ETag conflicts, two-client play and absent storage handling passed.');
