import assert from 'node:assert/strict'
import app from '../worker/index.js'
const rows=new Map()
const DB={prepare(sql){return {bind(...args){return {async run(){if(sql.startsWith('INSERT')){let [code,state]=args;if(rows.has(code))return{meta:{changes:0}};rows.set(code,{state,version:0});return{meta:{changes:1}}}let [state,code,version]=args;if(rows.get(code)?.version!==version)return{meta:{changes:0}};rows.set(code,{state,version:version+1});return{meta:{changes:1}}},async first(){return rows.get(args[0])}}}}}}
async function call(path,body,key){let resp=await app.fetch(new Request('https://test.local'+path,{method:body?'POST':'GET',headers:{'x-player-key':key||'','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),{DB});return {status:resp.status,data:await resp.json()}}
let a=await call('/api/create',{name:'Spiller A'});assert.equal(a.status,200);
let code=a.data.code,keyA=a.data.key;
let b=await call('/api/'+code,{type:'join',name:'Spiller B'});assert.equal(b.status,200);let keyB=b.data.key;assert.notEqual(keyA,keyB);
assert.equal((await call('/api/'+code,null,'badkey')).status,403);
assert.equal((await call('/api/'+code,{type:'start'},keyB)).status,400);
let start=await call('/api/'+code,{type:'start'},keyA);assert.equal(start.status,200);let s=start.data.state;assert.equal(s.lands.length,42);assert.equal(s.players[0].key,undefined);
let k=s.turn===0?keyA:keyB,other=s.turn===0?keyB:keyA,id=s.lands.findIndex(t=>t.owner===s.turn);
assert.equal((await call('/api/'+code,{type:'reinforce',a:id,n:1},other)).status,400);
let placed=await call('/api/'+code,{type:'reinforce',a:id,n:s.reserve},k);assert.equal(placed.status,200);assert.equal(placed.data.state.phase,'attack');
let phase=await call('/api/'+code,{type:'fortifyPhase'},k);assert.equal(phase.data.state.phase,'fortify');
let end=await call('/api/'+code,{type:'end'},k);assert.equal(end.status,200);assert.equal(end.data.state.turn,1-s.turn);assert.equal(end.data.state.phase,'reinforce');
let otherView=await call('/api/'+code,null,other);assert.equal(otherView.data.state.turn,1-s.turn);
console.log('Two independent players, lobby, permissions, server state, turn progression: passed.');
