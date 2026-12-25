import { readFileSync, writeFileSync } from 'node:fs';
const p=new URL('../worker/index.js',import.meta.url);
const map=JSON.parse(readFileSync(new URL('../map/world42.json',import.meta.url),'utf8'));
const code=readFileSync(p,'utf8');
if(!code.startsWith('const MAP='))throw new Error('Fant ikke kartdata');
writeFileSync(p,'const MAP='+JSON.stringify(map)+';\n'+code.slice(code.indexOf('\n')+1));
