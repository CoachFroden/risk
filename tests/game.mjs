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

// Mobile game controls use the same engine; camera and target selection do not require map dragging.
let mobileClass=false,viewBox='';
browserContext.matchMedia=()=>({matches:true});
browserContext.document.body={classList:{toggle(name,on){if(name==='mobile-game')mobileClass=on;}}};
Object.assign(element('viewport'),{clientWidth:390,clientHeight:250,getBoundingClientRect(){return {width:390,height:250,left:0,top:0};}});
element('map').querySelector=selector=>selector==='svg'?{setAttribute(name,value){if(name==='viewBox')viewBox=value;}}:null;
await click('resume-local');
assert.equal(mobileClass,true);
const mobileMarkup=()=>element('panel').innerHTML.split('<div class="mobile-controls">')[1];
assert.match(mobileMarkup(),/id="mobileSource"/);
assert.match(mobileMarkup(),/id="mobileTarget"/);
const worldWidth=Number(viewBox.split(' ')[2]);
assert.ok(worldWidth>=1600);
const change=(id,value)=>element('panel').handlers.change({target:{id,value:String(value)}});
change('mobileSource',sourceRegion);
assert.match(mobileMarkup(),new RegExp('value="'+targetRegion.id+'"'));
change('mobileTarget',targetRegion.id);
assert.match(mobileMarkup(),/data-action="attack" >⚔ Kast terningene/);
assert.ok(Number(viewBox.split(' ')[2])<worldWidth,'Selected source and target should zoom into view');
element('fit').onclick();
assert.equal(Number(viewBox.split(' ')[2]),worldWidth);
element('mapRegion').handlers.change({target:{value:'2'}});
assert.ok(Number(viewBox.split(' ')[2])<worldWidth,'Continent zoom should show a smaller map area');
element('plus').onclick();
assert.ok(Number(viewBox.split(' ')[2])<worldWidth);
await click('fortifyPhase');
assert.match(mobileMarkup(),/data-action="backToAttack"/);
change('mobileSource',sourceRegion);
const friendly=map.regions[sourceRegion].neighbors.find(i=>legacy.lands[i].owner===0);
assert.notEqual(friendly,undefined);
change('mobileTarget',friendly);
assert.match(mobileMarkup(),/data-action="fortify" >Bekreft flytting/);
await click('backToAttack');
assert.match(mobileMarkup(),/data-action="attack"/);
assert.equal(JSON.parse(saved.get('nordhavn-local-world42')).phase,'attack');
console.log('Mobile source and target selection, focus, map reset, continent zoom, and reversible phase: passed.');

// Roll overlay: exact engine results, five three-dimensional dice, correct pip
// layout and orientations, input lock, skip animation and dismiss.
const rollFixture=structuredClone(legacy);
rollFixture.status='playing';rollFixture.winner=null;rollFixture.phase='attack';
rollFixture.lands[targetRegion.id].armies=2;rollFixture.last=null;
saved.set('nordhavn-local-world42',JSON.stringify(rollFixture));
browserContext.matchMedia=q=>({matches:!q.includes('prefers-reduced-motion')});
const overlayClasses=new Set(['hidden']);
element('rollOverlay').classList={add:x=>overlayClasses.add(x),remove:x=>overlayClasses.delete(x)};
let scheduled=new Map(),timerId=0;
browserContext.setTimeout=(fn,ms)=>{scheduled.set(++timerId,{fn,ms});return timerId;};
browserContext.clearTimeout=id=>scheduled.delete(id);
await click('resume-local');
change('mobileSource',sourceRegion);change('mobileTarget',targetRegion.id);
change('mobileDice',3);
let forced=[5,3,1,4,2];browserContext.crypto={getRandomValues(buffer){buffer.fill(forced.shift()??0);return buffer;}};
await click('attack');
let rolled=JSON.parse(saved.get('nordhavn-local-world42'));
assert.deepEqual(rolled.last.ad,[6,4,2]);
assert.deepEqual(rolled.last.dd,[5,3]);
assert.equal(rolled.last.al,0);
assert.equal(rolled.last.dl,2);
assert.ok(rolled.last.serial>0);
assert.equal(rolled.last.captured,true);
assert.equal(overlayClasses.has('hidden'),false);
assert.equal(overlayClasses.has('rolling'),true);
assert.equal(element('rollContinue').textContent,'Vis resultat');
let rollMarkup=element('rollStage').innerHTML;
assert.equal((rollMarkup.match(/class="die-3d /g)||[]).length,5);
assert.equal((rollMarkup.match(/class="die-face"/g)||[]).length,30);
assert.deepEqual(Array.from(rollMarkup.matchAll(/class="die-3d (attack|defense)"[^>]*data-value="(\d)"/g),m=>[m[1],Number(m[2])]),[['attack',6],['attack',4],['attack',2],['defense',5],['defense',3]]);
assert.match(rollMarkup,/data-value="6" style="--rx:0deg;--ry:180deg"/);
assert.match(rollMarkup,/data-value="2" style="--rx:-90deg;--ry:0deg"/);
assert.match(rollMarkup,/data-value="3" style="--rx:0deg;--ry:-90deg"/);
assert.match(rollMarkup,/2 mistet/);
assert.match(rollMarkup,/erobret!/);
await click('fortifyPhase');
assert.equal(JSON.parse(saved.get('nordhavn-local-world42')).phase,'attack','Gameplay blocked while the dice are in view');
element('rollContinue').onclick();
assert.equal(overlayClasses.has('rolling'),false);
assert.equal(element('rollContinue').textContent,'Fortsett');
assert.match(element('rollStatus').textContent,/Angrep 6, 4, 2. Forsvar 5, 3/);
assert.ok([...scheduled.values()].some(t=>t.ms===2400));
element('rollContinue').onclick();
assert.equal(overlayClasses.has('hidden'),true);
await click('fortifyPhase');
assert.equal(JSON.parse(saved.get('nordhavn-local-world42')).phase,'fortify');
assert.match(element('panel').innerHTML,/class="dice attack"[^>]*data-value="6"/);
console.log('3D dice: actual engine results, six faces per die, pip values, animation dismissal and action lock: passed.');

// A second online client animates only a newly received roll, not an old
// battle on reconnect or the same roll when later troops are moved.
const onlineElems={},onlineSaved=new Map([['nordhavn-room-world42',JSON.stringify({room:'123456',key:'observer'})]]);
const onlineElement=id=>onlineElems[id]??={innerHTML:'',textContent:'',style:{},dataset:{},handlers:{},addEventListener(type,fn){this.handlers[type]=fn},classList:{add(){},remove(){},toggle(){}}};
const onlineClasses=new Set(['hidden']);onlineElement('rollOverlay').classList={add:x=>onlineClasses.add(x),remove:x=>onlineClasses.delete(x)};
let onlinePoll,remote={...structuredClone(rollFixture),me:1,turn:0,last:null};
let onlineContext={...browserContext,
 matchMedia:()=>({matches:false}),
 document:{hidden:false,getElementById:onlineElement,addEventListener(){}},
 localStorage:{getItem:k=>onlineSaved.get(k)||null,setItem:(k,v)=>onlineSaved.set(k,v)},
 fetch:async()=>({ok:true,json:async()=>({state:structuredClone(remote)})}),
 setInterval:fn=>{onlinePoll=fn},setTimeout(){},clearTimeout(){}
};
vm.createContext(onlineContext);vm.runInContext(client,onlineContext);
await onlineElement('panel').handlers.click({target:{closest:()=>({dataset:{action:'resume'}})}});
assert.equal(onlineClasses.has('hidden'),true);
remote={...structuredClone(rolled),me:1,turn:0};
await onlinePoll();
assert.equal(onlineClasses.has('hidden'),false);
assert.match(onlineElement('rollStage').innerHTML,/data-value="6"/);
onlineElement('rollContinue').onclick();onlineElement('rollContinue').onclick();
assert.equal(onlineClasses.has('hidden'),true);
remote.lands[sourceRegion].armies--;remote.lands[targetRegion.id].armies++;
await onlinePoll();
assert.equal(onlineClasses.has('hidden'),true,'Same roll must not animate again after troop movement');
console.log('Online observer: newly received rolls animate exactly once: passed.');
