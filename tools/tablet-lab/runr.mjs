import fs from 'fs'; import * as T from './t2.mjs'; const [,,of,mode,...names]=process.argv; const out={}; if(process.env.C) Object.assign(T.OPT,JSON.parse(process.env.C));
for(const n of names){const [W,H]=fs.readFileSync(`raw/${n}.txt`,'utf8').split(' ').map(Number);const g=T.toGray(fs.readFileSync(`raw/${n}.rgba`),W,H);const t=Date.now();const o=T.trace(g,W,H,true,mode); if(!o.ok){console.log(n,o.reason);continue;}
 fs.writeFileSync(`raw/${n}.rect`,Buffer.from(o.rect.buffer)); console.log(n.padEnd(34),o.kind,mode,'n',o.n,'w',JSON.stringify(o.wd),'mean',o.r.mean.toFixed(2),'cov',o.r.cov.toFixed(2),Date.now()-t+'ms'); out[n+'#']=o.page.H; out[n]=o.F.map(f=>o.P.map(([x,y])=>[f.ox+x*f.ex[0]+y*f.ey[0],f.oy+x*f.ex[1]+y*f.ey[1]]));}
fs.writeFileSync(of,JSON.stringify(out));
