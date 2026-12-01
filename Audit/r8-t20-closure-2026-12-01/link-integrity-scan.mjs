import fs from 'node:fs';import path from 'node:path';
const root='dist/client';const files=[];
(function w(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);e.isDirectory()?w(p):e.name.endsWith('.html')&&files.push(p)}})(root);
const clean=files.filter(f=>!/ [0-9]+/.test(f));
const exists=(u)=>{const base=u.split('#')[0].split('?')[0];if(!base||base==='/')return fs.existsSync(path.join(root,'index.html'));
let p=path.join(root,decodeURIComponent(base));if(fs.existsSync(p)&&fs.statSync(p).isDirectory())p=path.join(p,'index.html');
return fs.existsSync(p)||fs.existsSync(p+'.html');};
const broken=[];const seen=new Set();
for(const f of clean){const h=fs.readFileSync(f,'utf8');const from='/'+path.relative(root,f).replace(/index\.html$/,'');
for(const m of h.matchAll(/href="(\/[^"#?]*)/g)){const u=m[1];if(u.startsWith('/_astro')||u.startsWith('/fonts'))continue;if(!exists(u)){const k=u;if(!seen.has(k)){seen.add(k);broken.push({to:u,from:from});}}}}
console.log('pages',clean.length,'distinct broken targets',broken.length);
for(const b of broken)console.log(b.to,'<-',b.from);
