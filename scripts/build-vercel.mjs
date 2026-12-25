// Static frontend from the existing Worker; API handled by Vercel Node Functions.
import {mkdir, rm, writeFile} from 'node:fs/promises';
import worker from '../worker/index.js';
const out = new URL('../dist-vercel/', import.meta.url);
await rm(out,{recursive:true,force:true});
await mkdir(out,{recursive:true});
for(const [route,file] of [['/','index.html'],['/game.js','game.js'],['/sea.webp','sea.webp']]){
 const resp=await worker.fetch(new Request('https://local.invalid'+route),{});
 if(!resp.ok)throw Error('Build failed for '+route);
 await writeFile(new URL(file,out),Buffer.from(await resp.arrayBuffer()));
}
console.log('Vercel build: dist-vercel/index.html, game.js, sea.webp');
