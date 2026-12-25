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

// Regression: early victory, reversible phase change, and victory at 42/42.
const {readFile}=await import('node:fs/promises');
const map=JSON.parse(await readFile(new URL('../map/world42.json',import.meta.url),'utf8'));
const targetRegion=map.regions.find(r=>!r.capital&&r.neighbors.some(id=>map.regions[id].capital));
const sourceRegion=targetRegion.neighbors.find(id=>map.regions[id].capital);
const base=JSON.parse(rows.get(code).state);
function fixture(enemyCount){
 const enemies=new Set([targetRegion.id,...map.regions.filter(r=>!r.capital&&r.id!==targetRegion.id&&r.id!==sourceRegion).slice(0,enemyCount-1).map(r=>r.id)]);
 const game={...structuredClone(base),status:'playing',phase:'attack',turn:0,reserve:0,winner:null,last:null,advance:null,log:[],
  lands:map.regions.map(r=>({owner:enemies.has(r.id)?1:0,armies:r.id===sourceRegion?20:r.id===targetRegion.id?1:2}))};
 rows.set(code,{state:JSON.stringify(game),version:rows.get(code).version+1});
 return game;
}
async function guaranteedCapture(){
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'crypto');
 let values=[5,5,5,0];
 Object.defineProperty(globalThis,'crypto',{configurable:true,value:{getRandomValues(buffer){buffer.fill(values.shift()??0);return buffer;}}});
 try{return await call('/api/'+code,{type:'attack',a:sourceRegion,b:targetRegion.id,dice:3},keyA);}
 finally{Object.defineProperty(globalThis,'crypto',descriptor);}
}
fixture(7);
let capture=await guaranteedCapture();
assert.equal(capture.status,200);
assert.equal(capture.data.state.lands.filter(t=>t.owner===0).length,36);
assert.equal(capture.data.state.status,'playing','36 territories and five/six capitals must not be enough');
assert.equal(capture.data.state.winner,null);
assert.ok(capture.data.state.advance);
let before=structuredClone(capture.data.state);
let enter=await call('/api/'+code,{type:'fortifyPhase'},keyA);
assert.equal(enter.data.state.phase,'fortify');
assert.deepEqual(enter.data.state.lands,before.lands);
assert.equal((await call('/api/'+code,{type:'backToAttack'},keyB)).status,400,'Opponent cannot change the phase');
let back=await call('/api/'+code,{type:'backToAttack'},keyA);
assert.equal(back.status,200);
assert.equal(back.data.state.phase,'attack');
assert.deepEqual(back.data.state.lands,before.lands);
assert.deepEqual(back.data.state.advance,before.advance,'Returning must preserve the previous capture and allowed advance');
await call('/api/'+code,{type:'fortifyPhase'},keyA);
let transfer=await call('/api/'+code,{type:'fortify',a:sourceRegion,b:targetRegion.id,n:1},keyA);
assert.equal(transfer.status,200);
assert.equal(transfer.data.state.phase,'end');
assert.equal((await call('/api/'+code,{type:'backToAttack'},keyA)).status,400,'Returning after confirmed troop movement is rejected');
let legacy=fixture(6);
legacy.status='finished';legacy.winner=0;legacy.log=['Spiller A har vunnet felttoget!'];
rows.set(code,{state:JSON.stringify(legacy),version:rows.get(code).version+1});
let reloaded=await call('/api/'+code,null,keyA);
assert.equal(reloaded.data.state.status,'playing');
assert.equal(reloaded.data.state.phase,'attack');
assert.equal(reloaded.data.state.winner,null);
assert.equal(reloaded.data.state.lands.filter(t=>t.owner===0).length,36);
assert.equal((await call('/api/'+code,{type:'fortifyPhase'},keyA)).status,200);
fixture(1);
let finalCapture=await guaranteedCapture();
assert.equal(finalCapture.status,200);
assert.equal(finalCapture.data.state.status,'finished');
assert.equal(finalCapture.data.state.winner,0);
assert.equal(finalCapture.data.state.lands.filter(t=>t.owner===0).length,42);
console.log('Regression: 36/42 not victory, 42/42 victory, old save recovery and reversible attack phase: passed.');

// Browser-local game flow with DOM stubs: the generated client uses the same validated engine.
const vm=await import('node:vm');
const elems={};
const element=id=>elems[id]??=( {
 innerHTML:'',textContent:'',style:{},dataset:{},handlers:{},
 addEventListener(type,fn){this.handlers[type]=fn},classList:{add(){},remove(){},toggle(){}}
});
const saved=new Map([['nordhavn-local-world42',JSON.stringify(legacy)]]);
const browserContext={
 crypto:globalThis.crypto,console,structuredClone,URLSearchParams,URL,
 location:{search:'',href:'https://test.local'},
 localStorage:{getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)},
 document:{hidden:false,getElementById:element,addEventListener(){}},
 setInterval(){},setTimeout(){},clearTimeout(){}
};
vm.createContext(browserContext);
const client=await (await app.fetch(new Request('https://test.local/game.js'),{})).text();
vm.runInContext(client,browserContext);
const click=async action=>element('panel').handlers.click({target:{closest:()=>({dataset:{action}})}});
await click('resume-local');
assert.equal(JSON.parse(saved.get('nordhavn-local-world42')).status,'playing');
assert.match(element('phaseTrack').innerHTML,/data-stage="attack" class="phase-tile current/);
await click('fortifyPhase');
assert.match(element('phaseTrack').innerHTML,/data-stage="fortify" class="phase-tile current/);
assert.match(element('panel').innerHTML,/Tilbake til angrep/);
await click('backToAttack');
assert.match(element('phaseTrack').innerHTML,/data-stage="attack" class="phase-tile current/);
assert.equal(JSON.parse(saved.get('nordhavn-local-world42')).phase,'attack');
console.log('Browser-local phase strip, old victory rescue and back button: passed.');
