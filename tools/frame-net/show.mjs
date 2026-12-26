// node show.mjs model.onnx out.json names…  -> full app result per photo
import fs from 'fs'; import {load} from './netrun.mjs'; import * as T from '/tmp/src/ai/tablet-trace.js'; const run=await load(process.argv[2]), out={}, R='/home/claude/lab/raw/';
for(const n of process.argv.slice(4)){ const [W,H]=fs.readFileSync(R+n+'.txt','utf8').split(' ').map(Number), t=Date.now(); let r; try{ r=await T.measureNet(new Uint8ClampedArray(fs.readFileSync(R+n+'.rgba')),W,H,{},run); }catch(e){ console.log(n,e.stack.split('\n').slice(0,3).join(' ')); continue; } if(!r.ok){ console.log(n,r); continue; }
 console.log(n,r.kind,'A',r.A.toFixed(1),'B',(r.A*r.bOverA).toFixed(1),'D',(r.A*r.dblOverA).toFixed(1),'conf',r.conf.toFixed(2),'rim',r.front?.w.toFixed(1),'line',r.front?.line?.length,'lum',r.front?.lum.map(v=>v.toFixed(2)).join(),Date.now()-t,'ms'); out[n]={...r,crop:{w:r.crop.w,h:r.crop.h,d:Buffer.from(r.crop.data).toString('base64')}}; }
fs.writeFileSync(process.argv[3],JSON.stringify(out));
