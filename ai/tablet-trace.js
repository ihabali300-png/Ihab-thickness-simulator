// 📱 Rimless lens outline from a photo on the backlight page (backlight-pad.pdf).
// Pure JS: no OpenCV, no AI model, no per-shape rules. A lens = the best closed thin line around a centre, traced on both mirrored lenses together.
// Any change here must be re-tested on shapes it was NOT tuned on (docs/RIMLESS-PLAN.md §14).
export const PAGE = { W:265, H:178 };        // L-corner box of backlight-pad.pdf (mm on the page)
const PPM = 4, RW = PAGE.W*PPM, RH = PAGE.H*PPM;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;

export function toGray(rgba,W,H){ const g=new Float32Array(W*H); for(let i=0,j=0;i<g.length;i++,j+=4) g[i]=.299*rgba[j]+.587*rgba[j+1]+.114*rgba[j+2]; return g; }
export function boxBlur(src,W,H,rx,ry){
  const t=new Float32Array(W*H), o=new Float32Array(W*H);
  for(let y=0;y<H;y++){ const r=y*W; let s=0; for(let k=-rx;k<=rx;k++) s+=src[r+clamp(k,0,W-1)];
    for(let x=0;x<W;x++){ t[r+x]=s/(2*rx+1); s+=src[r+Math.min(W-1,x+rx+1)]-src[r+Math.max(0,x-rx)]; } }
  for(let x=0;x<W;x++){ let s=0; for(let k=-ry;k<=ry;k++) s+=t[clamp(k,0,H-1)*W+x];
    for(let y=0;y<H;y++){ o[y*W+x]=s/(2*ry+1); s+=t[Math.min(H-1,y+ry+1)*W+x]-t[Math.max(0,y-ry)*W+x]; } }
  return o;
}
// 4-point homography (page -> image)
export function homography(src,dst){
  const A=[],b=[]; for(let i=0;i<4;i++){ const [x,y]=src[i],[u,v]=dst[i];
    A.push([x,y,1,0,0,0,-u*x,-u*y]); b.push(u); A.push([0,0,0,x,y,1,-v*x,-v*y]); b.push(v); }
  for(let c=0;c<8;c++){ let p=c; for(let r=c+1;r<8;r++) if(Math.abs(A[r][c])>Math.abs(A[p][c])) p=r;
    [A[c],A[p]]=[A[p],A[c]]; [b[c],b[p]]=[b[p],b[c]]; if(Math.abs(A[c][c])<1e-12) return null;
    for(let r=0;r<8;r++) if(r!==c){ const f=A[r][c]/A[c][c]; for(let k=c;k<8;k++) A[r][k]-=f*A[c][k]; b[r]-=f*b[c]; } }
  return b.map((v,i)=>v/A[i][i]).concat(1);
}
export const ap=(H,x,y)=>{ const d=H[6]*x+H[7]*y+1; return [(H[0]*x+H[1]*y+H[2])/d,(H[3]*x+H[4]*y+H[5])/d]; };
const bil=(g,W,H,x,y)=>{ if(x<0||y<0||x>=W-1||y>=H-1) return NaN; const a=x|0,b=y|0,u=x-a,v=y-b,i=b*W+a; return (g[i]*(1-u)+g[i+1]*u)*(1-v)+(g[i+W]*(1-u)+g[i+W+1]*u)*v; };

/* ---- 1) lock onto the page: L marks propose, the printed rulers confirm ---- */
export function findPages(g,W,H,loose=1){
  const s=Math.max(W,H)/1800, off=Math.max(3,Math.round(4*s)), arm=Math.round(17*s);
  const hd=new Float32Array(W*H), vd=new Float32Array(W*H);  // dark dip of a horizontal / vertical line
  for(let y=off+1;y<H-off-1;y++) for(let x=off+1;x<W-off-1;x++){ const i=y*W+x, c=g[i];
    const a=Math.min(g[i-off*W],g[i+off*W])-c, b=Math.min(g[i-off],g[i+off])-c;
    hd[i]=a>4?Math.min(a,45):0; vd[i]=b>4?Math.min(b,45):0; }
  // tolerate a small rotation: max over +-2 px across the line
  const tol=2,hm=new Float32Array(W*H),vm=new Float32Array(W*H);
  for(let y=tol;y<H-tol;y++) for(let x=tol;x<W-tol;x++){ const i=y*W+x; let a=0,b=0; for(let k=-tol;k<=tol;k++){ if(hd[i+k*W]>a)a=hd[i+k*W]; if(vd[i+k]>b)b=vd[i+k]; } hm[i]=a; vm[i]=b; }
  const cumH=new Float64Array(W*H), cumV=new Float64Array(W*H);
  for(let y=0;y<H;y++) for(let x=0;x<W;x++){ const i=y*W+x; cumH[i]=hm[i]+(x?cumH[i-1]:0); cumV[i]=vm[i]+(y?cumV[i-W]:0); }
  const hs=(x,y,d)=>{ const a=d>0?x:x-arm,b=d>0?x+arm:x; return (cumH[y*W+b]-cumH[y*W+a])/arm; };
  const vs=(x,y,d)=>{ const a=d>0?y:y-arm,b=d>0?y+arm:y; return (cumV[b*W+x]-cumV[a*W+x])/arm; };
  const types=[[1,1],[-1,1],[-1,-1],[1,-1]], pk=types.map(([sx,sy])=>{
    const R=[]; const m=arm+3;
    for(let y=m;y<H-m;y++) for(let x=m;x<W-m;x++){
      const a=hs(x,y,sx); if(a<7) continue; const b=vs(x,y,sy); if(b<7) continue;
      const past=hs(x-sx*3,y,-sx)+vs(x,y-sy*3,-sy);            // an L ends at the corner, a cross / ruler does not
      const v=Math.min(a,b)-.55*past; if(v>5) R.push([v,x,y]); }
    R.sort((p,q)=>q[0]-p[0]); const K=[]; const rr=10*s;
    for(const c of R){ if(K.every(p=>Math.abs(p[1]-c[1])>rr||Math.abs(p[2]-c[2])>rr)) K.push(c); if(K.length>=26) break; }
    return K; });
  // ruler evidence for a page->image homography: 5/10 mm ticks of the top & bottom rulers
  const ruler=Hm=>{ let tot=0,n=0; const per=[];
    for(const top of [1,0]){ const vals=[]; 
      for(let mm=-120;mm<=120;mm+=.5){ let q=0,c=0; for(const dep of [6.6,7.2,7.8]){ // depth below the page edge where only 5/10 mm ticks reach
          const py=top?dep-16:178+16-dep; const p=ap(Hm,132.5+mm,py), v=bil(g,W,H,p[0],p[1]); if(v===v){q+=v;c++;} }
        vals.push(c?q/c:NaN); }
      let on=0,offv=0,no=0,nf=0,va=0; const hp=vals.map((v,i)=>{ let s2=0,c=0; for(let k=-5;k<=5;k++){ const z=vals[i+k]; if(z===z&&z!==undefined){s2+=z;c++;} } return c>6&&v===v?v-s2/c:NaN; });
      hp.forEach((v,i)=>{ if(v!==v) return; va+=v*v; const k=(i%10); if(k===0){on+=v;no++;} else if(k>=2&&k<=8){offv+=v;nf++;} });
      if(no<25){ per.push(0); continue; } const sd=Math.sqrt(va/(no+nf)+.5); const z=(offv/nf-on/no)/sd; per.push(z); tot+=z; n++; }
    return {z:n?tot/n:0,per,n}; };
  const out=[], ASP=PAGE.W/PAGE.H;
  const snap=(t,x,y,r)=>{ let b=null; const [sx,sy]=types[t]; for(let yy=Math.round(y-r);yy<=y+r;yy++) for(let xx=Math.round(x-r);xx<=x+r;xx++){ if(xx<arm+4||yy<arm+4||xx>=W-arm-4||yy>=H-arm-4) continue;
      const v=Math.min(hs(xx,yy,sx),vs(xx,yy,sy))-.55*(hs(xx-sx*3,yy,-sx)+vs(xx,yy-sy*3,-sy))-Math.hypot(xx-x,yy-y)*.12; if(!b||v>b[0]) b=[v,xx,yy]; } return b; };
  const edges=[[0,1],[3,2],[0,3],[1,2]];
  for(const [ia,ib] of edges){ const hor=ia+ib!==3||ia===3?(ia===0&&ib===1)||(ia===3):false;
    for(const A of pk[ia]) for(const B of pk[ib]){
      const dx=B[1]-A[1],dy=B[2]-A[2],L=Math.hypot(dx,dy); let q=[null,null,null,null]; q[ia]=A;q[ib]=B;
      if(hor){ if(dx<W*.35||Math.abs(dy)>dx*.13) continue; const h=L/ASP,nx=-dy/L*h,ny=dx/L*h,sg=ia===0?1:-1; const r=L*.035*loose;
        const c1=snap(ia===0?3:0,A[1]+sg*nx,A[2]+sg*ny,r), c2=snap(ia===0?2:1,B[1]+sg*nx,B[2]+sg*ny,r); if(!c1||!c2) continue; q[ia===0?3:0]=c1;q[ia===0?2:1]=c2; }
      else { if(dy<W*.22||Math.abs(dx)>dy*.13) continue; const w=L*ASP,nx=dy/L*w,ny=-dx/L*w,sg=ia===0?1:-1; const r=L*.05*loose;
        const c1=snap(ia===0?1:0,A[1]+sg*nx,A[2]+sg*ny,r), c2=snap(ia===0?2:3,B[1]+sg*nx,B[2]+sg*ny,r); if(!c1||!c2) continue; q[ia===0?1:0]=c1;q[ia===0?2:3]=c2; }
      const min=Math.min(...q.map(c=>c[0])), sum=q.reduce((s2,c)=>s2+Math.min(25,Math.max(-5,c[0])),0); if(sum<28) continue;
      out.push({q:q.map(c=>[c[1],c[2]]),sum,min}); } }
  out.sort((a,b)=>b.sum-a.sum); const seen=[],res=[];
  for(const o of out){ if(seen.some(s2=>s2.every((p,i)=>Math.hypot(p[0]-o.q[i][0],p[1]-o.q[i][1])<6*s))) continue; seen.push(o.q);
    const Hm=homography([[0,0],[PAGE.W,0],[PAGE.W,PAGE.H],[0,PAGE.H]],o.q); if(!Hm) continue; const R=ruler(Hm); o.H=Hm;o.rz=R.z;o.per=R.per; res.push(o); if(seen.length>220) break; }
  // print check: every ruler tick (5/10 mm, four sides) and every L arm must be dark exactly where the PDF has it
  const box=[[0,0],[PAGE.W,0],[PAGE.W,PAGE.H],[0,PAGE.H]], bl=boxBlur(g,W,H,1,1), ct=[], arms=[];
  for(let mm=-140;mm<=140;mm+=5) for(const y of [-9,183+4]) for(const d of [-.4,.4]) ct.push([132.5+mm,y+d,2.2,0,y<0?0:1]);
  for(let mm=10;mm<=200;mm+=5) for(const x of [-9,265+9]) for(const d of [-.4,.4]) ct.push([x+d,mm-16,0,2.2,x<0?2:3]);
  for(const [x,y,sx,sy,k] of [[0,0,1,1,0],[265,0,-1,1,1],[265,178,-1,-1,2],[0,178,1,-1,3]]) for(let t=1;t<=7;t+=1.5) arms.push([x+sx*t,y,0,1.3,k],[x,y+sy*t,1.3,0,k]);
  const con=(Hm,c)=>{ const p=ap(Hm,c[0],c[1]),a=ap(Hm,c[0]+c[2],c[1]+c[3]),b=ap(Hm,c[0]-c[2],c[1]-c[3]); const v=bil(bl,W,H,p[0],p[1]),x=bil(bl,W,H,a[0],a[1]),y=bil(bl,W,H,b[0],b[1]); return v===v&&x===x&&y===y?Math.min(x,y)-v:NaN; };
  const judge=q=>{ const Hm=homography(box,q); if(!Hm) return {J:-9}; const s1=[0,0,0,0],n1=[0,0,0,0],s2=[0,0,0,0]; for(const c of ct){ const v=con(Hm,c); if(v===v){ s1[c[4]]+=clamp(v/7,-1,1); n1[c[4]]++; } } for(const c of arms){ const v=con(Hm,c); s2[c[4]]+=v===v?clamp(v/9,-1,1)/10:0; }
    const r=s1.map((v,i)=>v/Math.max(18,n1[i])).sort((a,b)=>b-a); const rul=(r[0]+r[1]+r[2]*.6)/2.6, l=(s2[0]+s2[1]+s2[2]+s2[3])/4; return {J:.55*rul+.45*l,rul,l,lm:Math.min(...s2),H:Hm}; };
  const cand=[]; for(const o of res.sort((a,b)=>(b.rz*20+b.sum*.5)-(a.rz*20+a.sum*.5)).slice(0,30)){ cand.push(o.q); for(let i=0;i<4;i++){ const a=o.q[(i+1)%4],b=o.q[(i+2)%4],c=o.q[(i+3)%4]; const p=snap(i,a[0]+c[0]-b[0],a[1]+c[1]-b[1],Math.hypot(a[0]-b[0],a[1]-b[1])*.045); if(p&&p[0]>4){ const q=o.q.slice(); q[i]=[p[1],p[2]]; cand.push(q); } } }
  let js=cand.map(q=>({q,...judge(q)})).sort((a,b)=>b.J-a.J).slice(0,14);
  js=js.map(o=>{ let q=o.q.map(p=>p.slice()), b=o; for(const st of [5,2.5,1.2,.6].map(v=>v*s)) for(let it=0;it<5;it++){ let im=false; for(let i=0;i<4;i++) for(const [dx,dy] of [[st,0],[-st,0],[0,st],[0,-st]]){ const z=q.map(p=>p.slice()); z[i][0]+=dx; z[i][1]+=dy; const v=judge(z); if(v.J>b.J+1e-4){ b=v; q=z; im=true; } } if(!im) break; } return {...b,q,rz:b.J,sum:0,min:b.lm,per:[b.rul,b.l]}; }).sort((a,b)=>b.J-a.J);
  res.length=0; res.push(...js);
  const uniq=[]; for(const o of res){ if(uniq.every(u=>{ let m=0; for(let i=0;i<4;i++) m+=Math.hypot(u.q[i][0]-o.q[i][0],u.q[i][1]-o.q[i][1]); return m/4>W*.06; })) uniq.push(o); if(uniq.length>=4) break; }
  // the PDF is a scroll of two pages: a frame lying over the corner marks hides its own page, but the neighbour gives its place away
  if(uniq.length&&uniq[0].J>.8&&uniq[0].min>.6){ const a=uniq[0]; for(const dir of [1,-1]){ let b=null; for(const pit of [212,214,216,218,220]){ const y=dir*pit, q=[[0,y],[265,y],[265,y+178],[0,y+178]].map(p=>ap(a.H,p[0],p[1])); if(q.filter(p=>p[0]<0||p[1]<0||p[0]>=W||p[1]>=H).length>1) continue; const v=judge(q); if(v.J>-5&&(!b||v.J>b.J)) b={...v,q}; }
      if(!b||uniq.some(u=>u!==a&&u.J>.8&&u.min>.6&&u.q.reduce((t,p,i)=>t+Math.hypot(p[0]-b.q[i][0],p[1]-b.q[i][1]),0)/4<W*.08)) continue;
      let q=b.q; for(const st of [6,3,1.5,.7].map(v=>v*s)) for(let it=0;it<6;it++){ let im=false; const tr=z=>{ const v=judge(z); if(v.J>b.J+1e-4){ b={...v,q:z}; q=z; im=true; } };
        for(const [dx,dy] of [[st,0],[-st,0],[0,st],[0,-st]]){ tr(q.map(p=>[p[0]+dx,p[1]+dy])); for(let i=0;i<4;i++) tr(q.map((p,j)=>j===i?[p[0]+dx,p[1]+dy]:p)); } if(!im) break; }
      if(b.J>.42) uniq.push({...b,min:b.lm,guess:1,per:[b.rul,b.l]}); } }
  return {pages:uniq,peaks:pk,all:res};
}

/* ---- 2) flat, straightened view of the page ---- */
export function rectify(g,W,H,Hm,x0=0,y0=0,w=RW,h=RH,ppm=PPM){ const o=new Float32Array(w*h); for(let y=0;y<h;y++) for(let x=0;x<w;x++){ const p=ap(Hm,(x+x0)/ppm,(y+y0)/ppm); const v=bil(g,W,H,clamp(p[0],0,W-1.01),clamp(p[1],0,H-1.01)); o[y*w+x]=v; } return o; }

/* ---- 3) line evidence in 16 directions (a lens edge = a long thin line, dark or bright) ---- */
export const OPT={nl:30,ns:60,bm:11,tc:5,tn:.4,sj:12,tm:5,ek:2,eo:.35,em:4,dip:-.003,dipT:-.018,fmv:2.2,fl:18,fo:45,fs:.15,fr:1.5,fi:18,ln:.014,eb:6.4,t0:.045,t1:.14,eg:3,mc:6000,mr:3,md:6,pv:1.3,br:18,rs:2.5,rh:6,brim:0,gap:9,lm:.72,inn:1,i0:5,i1:44,ic:.93,im:.85,is:14,bl:44,bk:.012,bx:.2};
const ND=16, E0=.33;   // evidence is 0..1; a path must average more than E0 to be worth drawing
// direction index 0..ND-1 plus sign: signed maps (full-rim frames) know which side is the lens
const dsg=z=>{ const k=((Math.round(z/(Math.PI/ND))%(2*ND))+2*ND)%(2*ND); return k>=ND?[k-ND,-1]:[k,1]; };
const hand=f=>f.ex[0]*f.ey[1]-f.ex[1]*f.ey[0]<0?-1:1;
/* full-rim frames: the lens opening is where bright screen turns into dark rim, going outwards */
export function rimMaps(r,w,h){
  const big=boxBlur(r,w,h,40,40); const so=[]; for(let i=3000;i<w*h;i+=211) so.push(r[i]); so.sort((a,b)=>a-b); const lit=so[Math.floor(so.length*.8)];
  const bg=boxBlur(r,w,h,14,14), hp=new Float32Array(w*h); for(let i=0;i<hp.length;i++) hp[i]=clamp(r[i]-bg[i],-60,40);
  const vs=boxBlur(hp,w,h,0,7), q=new Float32Array(w*h), ks=[-24,-18,-12,-6,6,12,18,24], a=new Float32Array(8);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){ let n=0; for(const k of ks){ const xx=x+k; if(xx>=0&&xx<w){ const v=vs[y*w+xx]; let j=n++; while(j&&a[j-1]>v){a[j]=a[j-1];j--;} a[j]=v; } } const i=y*w+x, lv=Math.max(big[i],lit*.55); q[i]=clamp((r[i]-clamp((a[(n-1)>>1]+a[n>>1])/2,-25,25))/lv,0,1.15); }
  const maps=[], half=OPT.rh; for(let d=0;d<ND;d++){ const t=d*Math.PI/ND,c=Math.cos(t),s=Math.sin(t),nx=-s,ny=c,m=new Float32Array(w*h), I=[],O=[]; for(let k=-half;k<=half;k+=1.5) for(const o of [1.8,3.4]){ I.push(Math.round(s*k+ny*o)*w+Math.round(c*k+nx*o)); O.push(Math.round(s*k-ny*o)*w+Math.round(c*k-nx*o)); }
    const A=Int32Array.from(I),B=Int32Array.from(O),n=A.length; const DP=[],DM=[]; for(const k of [-4,0,4]) for(const o of [8,12]){ DP.push(Math.round(s*k+ny*o)*w+Math.round(c*k+nx*o)); DM.push(Math.round(s*k-ny*o)*w+Math.round(c*k-nx*o)); } const nd=DP.length; for(let y=14;y<h-14;y++) for(let x=14,i=y*w+14;x<w-14;x++,i++){ let v=0; for(let k=0;k<n;k++) v+=q[i+A[k]]-q[i+B[k]]; v/=n; let u=v<0?-v:v; if(u>=.07){ const G=v>0?DP:DM, X=v>0?B:A; let dp=0,ou=0; for(let k=0;k<nd;k++) dp+=q[i+G[k]]; for(let k=0;k<n;k++) ou+=q[i+X[k]]; const u2=dp/nd-ou/n; if(u2<u) u=u2; } m[i]=u<.07?0:(v<0?-1:1)*Math.min(1,(u-.07)/.3); }
    maps.push(m); }
  return {maps,mask:erodeDark(null,r,null,w,h),signed:true,q}; }
export function lineMaps(r,w,h,{stripes=true}={}){
  const bg=boxBlur(r,w,h,14,14), hp=new Float32Array(w*h); for(let i=0;i<hp.length;i++) hp[i]=clamp(r[i]-bg[i],-60,40);
  let stripe=0;
  if(stripes){ // printed 1.5 mm stripes = exactly 6 px here: remove whatever repeats sideways, a lens edge does not repeat
    const vs=boxBlur(hp,w,h,0,7), per=new Float32Array(w*h), ks=[-24,-18,-12,-6,6,12,18,24], a=new Float32Array(8);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){ let n=0; for(const k of ks){ const xx=x+k; if(xx>=0&&xx<w){ const v=vs[y*w+xx]; let j=n++; while(j&&a[j-1]>v){a[j]=a[j-1];j--;} a[j]=v; } } per[y*w+x]=(a[(n-1)>>1]+a[n>>1])/2; }
    let s=0; for(let i=0;i<hp.length;i++){ s+=per[i]*per[i]; hp[i]-=per[i]; } stripe=Math.sqrt(s/hp.length);
  }
  // thick dark things (metal, pads, temples) are not lens edges
  const er=erodeDark(hp,r,bg,w,h);
  const half=9, side=3.2, maps=[];
  for(let d=0;d<ND;d++){ const t=d*Math.PI/ND, c=Math.cos(t), s=Math.sin(t), nx=-s, ny=c, m=new Float32Array(w*h);
    const oc=[],o1=[],o2=[]; for(let k=-half;k<=half;k+=1.5){ const X=c*k,Y=s*k; oc.push(Math.round(Y)*w+Math.round(X)); o1.push(Math.round(Y+ny*side)*w+Math.round(X+nx*side)); o2.push(Math.round(Y-ny*side)*w+Math.round(X-nx*side)); }
    const n=oc.length, Oc=Int32Array.from(oc),O1=Int32Array.from(o1),O2=Int32Array.from(o2);
    for(let y=14;y<h-14;y++) for(let x=14,i=y*w+14;x<w-14;x++,i++){ let C=0,A=0,B=0; for(let k=0;k<n;k++){ C+=hp[i+Oc[k]]*2; A+=hp[i+O1[k]]; B+=hp[i+O2[k]]; }
      const da=A-C/2, db=B-C/2; let v=Math.min(da,db); if(v<0){ v=Math.min(-da,-db); v=v>0?v*.7:0; } m[i]=v/n; }
    maps.push(m); }
  // noise unit, so that nothing depends on brightness
  const sm=[]; for(let i=5000;i<w*h;i+=97) sm.push(maps[(i%ND)][i]); sm.sort((a,b)=>a-b); const nz=Math.max(.5,sm[Math.floor(sm.length*.9)]);
  for(const m of maps) for(let i=0;i<m.length;i++){ const v=m[i]/nz; m[i]=er[i]?E0:v<1?0:(v-1)/(v+1.5); }
  return {maps,hp,mask:er,nz,stripe};
}
function erodeDark(hp,r,bg,w,h){ const d=new Uint8Array(w*h); // "thick": a 7x7 px (~0.9 mm) block that is entirely dark
  const big=boxBlur(r,w,h,40,40); const dk=new Float32Array(w*h); for(let i=0;i<dk.length;i++) dk[i]=r[i]<big[i]-22?1:0;
  const R=OPT.mr,f=boxBlur(dk,w,h,R,R); const core=new Float32Array(w*h); for(let i=0;i<f.length;i++) core[i]=f[i]>.93?1:0;
  const D=OPT.md,g=boxBlur(core,w,h,D,D); for(let i=0;i<g.length;i++) d[i]=g[i]>.9/((2*D+1)**2)?1:0; return d; }

/* ---- 4) mirror axis of the glasses ---- */
export function mirrorAxis(L,w,h){ const ds=4,W2=w/ds|0,H2=h/ds|0,e=new Float32Array(W2*H2);
  for(let y=0;y<H2;y++) for(let x=0;x<W2;x++){ let m=0; for(let yy=0;yy<ds;yy+=1) for(let xx=0;xx<ds;xx+=1){ const i=(y*ds+yy)*w+x*ds+xx; for(let d=0;d<ND;d+=2) { const v=Math.abs(L.maps[d][i]); if(v>m) m=v; } } e[y*W2+x]=m; }
  let b=boxBlur(e,W2,H2,1,1); const cx=W2/2, cy=H2/2; let best=null;
  const run=(ax,phi,st)=>{ const c=Math.cos(2*phi), s=Math.sin(2*phi); let sc=0,na=0,nb=0; for(let y=6;y<H2-6;y+=st) for(let x=6;x<ax-4;x+=st){ const dx=x-ax,dy=y-cy, X=ax-c*dx-s*dy, Y=cy-s*dx+c*dy; const v=b[y*W2+x]; const xi=Math.round(X),yi=Math.round(Y); if(xi<4||yi<4||xi>=W2-4||yi>=H2-4) continue; const u=b[yi*W2+xi]; sc+=v*u; na+=v*v; nb+=u*u; } return sc/Math.sqrt(na*nb+1); };
  for(let p=-7;p<=7;p+=1) for(let ax=cx-W2*.17;ax<=cx+W2*.17;ax+=2){ const v=run(ax,p*Math.PI/180,2); if(!best||v>best[0]) best=[v,ax,p]; }
  const b0=best.slice(); for(let p=b0[2]-1;p<=b0[2]+1;p+=.25) for(let ax=b0[1]-2;ax<=b0[1]+2;ax+=.5){ const v=run(ax,p*Math.PI/180,1); if(v>best[0]||best===b0) best=[v,ax,p]; }
  return {score:best[0],x:best[1]*ds+1.5,y:cy*ds+1.5,phi:best[2]*Math.PI/180}; }

/* ---- 5) the lens = the best closed loop around a centre (circular dynamic programming) ---- */
// lens k: +1 right, -1 left (mirrored). Local coords: +x = away from the nose, +y = down
export function ringEvidence(L,w,h,fr,NA,us,q){ // fr: list of {ox,oy,ex:[x,y],ey:[x,y]}
  const NU=us.length, E=fr.map(()=>new Float32Array(NA*NU*ND)); 
  fr.forEach((f,k)=>{ const mir=f.ex[0]*f.ey[1]-f.ex[1]*f.ey[0]<0, base=Math.atan2(f.ex[1],f.ex[0]); const e=E[k];
    // local direction d -> image direction
    const map=[],sgn=[]; for(let d=0;d<ND;d++){ const t=d*Math.PI/ND, vx=Math.cos(t)*f.ex[0]+Math.sin(t)*f.ey[0], vy=Math.cos(t)*f.ex[1]+Math.sin(t)*f.ey[1]; const [dd,ss]=dsg(Math.atan2(vy,vx)); map.push(dd); sgn.push(L.signed?ss*hand(f):1); }
    for(let a=0;a<NA;a++){ const t=a/NA*2*Math.PI, ux=Math.cos(t), uy=Math.sin(t)*q; for(let j=0;j<NU;j++){ const X=f.ox+us[j]*(ux*f.ex[0]+uy*f.ey[0]), Y=f.oy+us[j]*(ux*f.ex[1]+uy*f.ey[1]); const xi=Math.round(X), yi=Math.round(Y); const o=(a*NU+j)*ND; if(xi<14||yi<14||xi>=w-14||yi>=h-14){ e[o]=-9; continue; } const i=yi*w+xi; for(let d=0;d<ND;d++) { let v=L.maps[map[d]][i]*sgn[d]; if(L.line){ const u=L.line[map[d]][i]; if(u>Math.abs(v)&&!L.mask0[i]) v=u+10; } e[o+d]=v; } } } });
  E.signed=L.signed; return E; }
export function closedLoop(E,NA,us,q,{km=6,pk=.01,pc=.05,pv=.6,prior=null,e0=E0}={}){ const NU=us.length,K=2*km+1,du=Math.log(us[1]/us[0]),dth=2*Math.PI/NA;
  // direction index of the path tangent for (angle, slope)
  const len=new Float32Array(NA*K), dir=new Uint8Array(NA*K), dsn=new Int8Array(NA*K).fill(1); for(let a=0;a<NA;a++){ const t=(a+.5)*dth; for(let k=0;k<K;k++){ const s=(k-km)*du/dth; const tx=s*Math.cos(t)-Math.sin(t), ty=(s*Math.sin(t)+Math.cos(t))*q; len[a*K+k]=Math.hypot(tx,ty)*90/NA/100*4; const [dd,ss]=dsg(Math.atan2(ty,tx)); dir[a*K+k]=dd; if(E.signed) dsn[a*K+k]=ss; } }
  const laps=2,S=NA*laps; let cur=new Float32Array(NU*K), nx=new Float32Array(NU*K); const bk=new Int8Array(S*NU*K); const nL=E.length;
  for(let s=0;s<S;s++){ const a=s%NA; for(let j=0;j<NU;j++){ const o=(a*NU+j)*ND; for(let k=0;k<K;k++){ const pj=j-(k-km); if(pj<0||pj>=NU){ nx[j*K+k]=-1e9; continue; }
        let b=-1e9,bi=km; const r=pj*K; for(let p=Math.max(0,k-3);p<=Math.min(K-1,k+3);p++){ const z=k-p, v=cur[r+p]-(z>0?pv*(z>1?z:.35):-pc*z); if(v>b){b=v;bi=p;} }
        let e=0; const d=dir[a*K+k], g=dsn[a*K+k]; for(let l=0;l<nL;l++) { let v=E[l][o]<-5?0:E[l][o+d]; v=v>5?v-10:v*g; if(v>0) e+=v; } 
        nx[j*K+k]=b+(e/nL-e0)*len[a*K+k]*us[j]-pk*Math.abs(k-km)+(prior?prior[a*NU+j]:0); bk[(s*NU+j)*K+k]=bi; } }
    [cur,nx]=[nx,cur]; }
  let gain=0; let bi=0; for(let i=1;i<NU*K;i++) if(cur[i]>cur[bi]) bi=i; let j=bi/K|0,k=bi%K; const path=new Float32Array(NA), ev=new Float32Array(NA);
  for(let s=S-1;s>=NA;s--){ const a=s%NA; path[a]=j; const o=(a*NU+j)*ND,d=dir[a*K+k],g=dsn[a*K+k]; let e=0; for(let l=0;l<nL;l++) { let v=E[l][o]<-5?0:E[l][o+d]; v=v>5?v-10:v*g; if(v>0) e+=v; } ev[a]=e/nL; gain+=(e/nL-e0)*len[a*K+k]*us[j]-pk*Math.abs(k-km); const p=bk[(s*NU+j)*K+k]; j-=k-km; k=p; }
  let m=0; for(const v of ev) m+=v; let cov=0; for(const v of ev) if(v>.4) cov++; return {gain,r:Array.from(path,v=>us[Math.round(v)]),mean:m/NA,cov:cov/NA,ev,q}; }
const logs=(a,b,n)=>Array.from({length:n},(_,i)=>a*Math.pow(b/a,i/(n-1)));
export function frames(ax,d,yy){ const c=Math.cos(ax.phi),s=Math.sin(ax.phi); const X=[c,s],Y=[-s,c]; const P=(u,v)=>[ax.x+u*X[0]+v*Y[0],ax.y+u*X[1]+v*Y[1]]; const a=P(d,yy),b=P(-d,yy);
  return [{ox:a[0],oy:a[1],ex:X,ey:Y},{ox:b[0],oy:b[1],ex:[-X[0],-X[1]],ey:Y}]; }
export function locate(L,w,h,ax){ const NA=90,us=logs(55,290,64),q=.78; let best=null; const all=[];
  for(let d=190;d<=330;d+=20) for(let y=-200;y<=200;y+=24){ const E=ringEvidence(L,w,h,frames(ax,d,y),NA,us,q); const o=closedLoop(E,NA,us,q,{km:4,pk:.01,pc:.04,pv:.5}); o.d=d;o.y=y; all.push(o); if(!best||o.gain>best.gain) best=o; }
  return best; }
export function innerLoop(L,w,h,F,P0,cur){ // is there a second closed edge just inside this one? then that is the lens opening, and this was the outside of a clear or shiny rim
  const NA=180,us=logs(45,290,140),q=.78; const c=centroid(P0), G=F.map(f=>{ const p=place(f,c[0],c[1]); return {...f,ox:p[0],oy:p[1]}; }), rr=new Float32Array(NA); const P=P0.map(p=>[p[0]-c[0],(p[1]-c[1])/q]);
  for(let a=0;a<NA;a++){ const t=a/NA*2*Math.PI,cx=Math.cos(t),cy=Math.sin(t); for(let i=0;i<P.length;i++){ const [x1,y1]=P[i],[x2,y2]=P[(i+1)%P.length],s1=x1*cy-y1*cx,s2=x2*cy-y2*cx; if(s1*s2<=0&&s1!==s2){ const f=s1/(s1-s2),r=(x1+(x2-x1)*f)*cx+(y1+(y2-y1)*f)*cy; if(r>rr[a]) rr[a]=r; } } }
  const E=ringEvidence(L,w,h,G,NA,us,q), pr=new Float32Array(NA*us.length); for(let a=0;a<NA;a++) for(let j=0;j<us.length;j++){ const d=rr[a]-us[j]; pr[a*us.length+j]=d<OPT.i0||d>OPT.i1?-3:0; }
  const r=closedLoop(E,NA,us,q,{km:7,pk:.004,pc:.03,pv:OPT.pv,prior:pr}), ds=r.r.map((v,a)=>rr[a]-v).sort((a,b)=>a-b); return {F:G,P:loopPts(r),r,spread:ds[Math.floor(NA*.85)]-ds[Math.floor(NA*.15)],gap:ds[NA>>1]}; }
export const loopPts=o=>o.r.map((r,a)=>{ const t=a/o.r.length*2*Math.PI; return [r*Math.cos(t),r*Math.sin(t)*o.q]; });

/* ---- 6) fine joint pass ---- */
const samp=(m,w,h,x,y)=>{ if(x<1||y<1||x>=w-2||y>=h-2) return 0; const a=x|0,b=y|0,u=x-a,v=y-b,i=b*w+a; return (m[i]*(1-u)+m[i+1]*u)*(1-v)+(m[i+w]*(1-u)+m[i+w+1]*u)*v; };
const sampD=(L,w,h,f,tx,ty,x,y,D)=>{ const v=samp(L.maps[D[0]],w,h,x,y); if(!L.signed) return v; const u=Math.max(0,v*D[1]*hand(f)); if(!L.line) return u; const i=Math.round(y)*w+Math.round(x); return L.mask0[i]?u:Math.max(u,samp(L.line[D[0]],w,h,x,y)*.98); };
const place=(f,x,y)=>[f.ox+x*f.ex[0]+y*f.ey[0], f.oy+x*f.ex[1]+y*f.ey[1]];
export function pathScore(L,w,h,f,P){ let s=0,n=P.length; for(let i=0;i<n;i+=1){ const a=P[i],b=P[(i+1)%n]; const p=place(f,(a[0]+b[0])/2,(a[1]+b[1])/2), dx=b[0]-a[0], dy=b[1]-a[1]; const tx=dx*f.ex[0]+dy*f.ey[0], ty=dx*f.ex[1]+dy*f.ey[1]; s+=sampD(L,w,h,f,0,0,p[0],p[1],dsg(Math.atan2(ty,tx)))*Math.hypot(dx,dy); } return s; }
export function alignFrame(L,w,h,f0,P,steps=[6,3,1.5,.7]){ // small affine fit of one lens to the shared outline (absorbs perspective / a raised side)
  let f={...f0,ex:f0.ex.slice(),ey:f0.ey.slice()}, best=pathScore(L,w,h,f,P); const R=120;
  for(const st of steps) for(let it=0;it<6;it++){ let imp=false;
    for(const [k,i] of [['ox'],['oy'],['ex',0],['ex',1],['ey',0],['ey',1]]) for(const sg of [1,-1]){ const g={...f,ex:f.ex.slice(),ey:f.ey.slice()}; if(i===undefined) g[k]+=sg*st; else { g[k][i]+=sg*st/R; if(Math.abs(g[k][i]-f0[k][i])>.09) continue; } const v=pathScore(L,w,h,g,P); if(v>best+1e-6){best=v;f=g;imp=true;} }
    if(!imp) break; }
  return {f,score:best}; }
export function resample(P,n){ const c=[0]; for(let i=0;i<P.length;i++){ const a=P[i],b=P[(i+1)%P.length]; c.push(c[i]+Math.hypot(b[0]-a[0],b[1]-a[1])); } const T=c[P.length],o=[]; let j=0; for(let k=0;k<n;k++){ const d=k*T/n; while(c[j+1]<d) j++; const f=(d-c[j])/Math.max(1e-9,c[j+1]-c[j]),a=P[j],b=P[(j+1)%P.length]; o.push([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f]); } return o; }
const centroid=P=>{ let A=0,x=0,y=0; for(let i=0;i<P.length;i++){ const [a,b]=P[i],[c,d]=P[(i+1)%P.length],k=a*d-c*b; A+=k;x+=(a+c)*k;y+=(b+d)*k; } return [x/(3*A),y/(3*A)]; };
export function fine(L,w,h,fr,o,pv=OPT.pv){ let P=loopPts(o), F=fr, r=null;
  for(let it=0;it<3;it++){ F=F.map(f=>icp(L,w,h,alignFrame(L,w,h,f,resample(P,120)).f,P));
    const c=centroid(P); F=F.map(f=>{ const p=place(f,c[0],c[1]); return {...f,ox:p[0],oy:p[1]}; });
    const NA=180,us=logs(55,290,130),q=.78,E=ringEvidence(L,w,h,F,NA,us,q); r=closedLoop(E,NA,us,q,{km:7,pk:.004,pc:.03,pv}); P=loopPts(r); }
  return {F,P,r}; }

export function icp(L,w,h,f0,P0,wins=[8,6,4,3,2]){ // least-squares affine of one lens: every edge point votes
  let f={...f0,ex:f0.ex.slice(),ey:f0.ey.slice()}; const P=resample(P0,200),n=P.length,R=110;
  for(const Rw of wins){ const M=Array.from({length:6},()=>new Float64Array(7));
    for(let i=0;i<n;i++){ const a=place(f,...P[(i+n-2)%n]),b=place(f,...P[(i+2)%n]),c=place(f,...P[i]); const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1,nx=dy/l,ny=-dx/l; const D=dsg(Math.atan2(dy,dx));
      let bs=.42,bo=null; for(let o=-Rw;o<=Rw;o+=.5){ const v=sampD(L,w,h,f,0,0,c[0]+nx*o,c[1]+ny*o,D)-Math.abs(o)*.015; if(v>bs){bs=v;bo=o;} } if(bo===null) continue;
      const X=P[i][0]/R,Y=P[i][1]/R,r=[nx,ny,nx*X,ny*X,nx*Y,ny*Y]; for(let p=0;p<6;p++){ for(let q=0;q<6;q++) M[p][q]+=bs*r[p]*r[q]; M[p][6]+=bs*r[p]*bo; } }
    for(let p=0;p<6;p++) M[p][p]+=p<2?.5:4; // stay near the rigid mirror pose unless the edge says otherwise
    for(let c=0;c<6;c++){ for(let r=0;r<6;r++) if(r!==c){ const k=M[r][c]/M[c][c]; for(let q=c;q<7;q++) M[r][q]-=k*M[c][q]; } } const x=M.map((r,i)=>r[6]/r[i]);
    const g={...f,ox:f.ox+x[0],oy:f.oy+x[1],ex:[f.ex[0]+x[2]/R,f.ex[1]+x[3]/R],ey:[f.ey[0]+x[4]/R,f.ey[1]+x[5]/R]}; if([0,1].some(i=>Math.abs(g.ex[i]-f0.ex[i])>.12||Math.abs(g.ey[i]-f0.ey[i])>.12)) break;
    if(pathScore(L,w,h,g,P)>=pathScore(L,w,h,f,P)*.97) f=g; }
  return pathScore(L,w,h,f,P)>pathScore(L,w,h,f0,P)?f:f0; }

/* ---- 7) clean-up: slits, sub-pixel snap, corner-keeping smoothing ---- */
export function dropSlits(P,step=2){ // a lens edge never runs in and back out again: a long detour between two close points is hardware / a shadow
  const T=P.reduce((s,a,i)=>{const b=P[(i+1)%P.length];return s+Math.hypot(b[0]-a[0],b[1]-a[1]);},0), n=Math.round(T/step); let Q=resample(P,n);
  for(let g=0;g<6;g++){ let best=null; const m=Q.length, mx=Math.round(m*.16);
    for(let i=0;i<m;i++) for(let k=4;k<=mx;k++){ const a=Q[i],b=Q[(i+k)%m],c=Math.hypot(a[0]-b[0],a[1]-b[1]),arc=k*step; if(arc>1.75*c+3){ const v=arc/(c+2); if(!best||v>best[0]) best=[v,i,k]; } }
    if(!best) break; const [,i,k]=best, R=[]; for(let j=k;j<m;j++) R.push(Q[(i+j)%m]); R.push(Q[i]); Q=resample(R,Math.round(m)); }
  return Q; }
function smoothClosed(M,w,lam,iters=8){ // min sum w|p-m|^2 + lam*rho(second difference): straight runs stay straight, real corners stay corners
  const n=M.length; let P=M.map(p=>p.slice()); const lw=new Float64Array(n).fill(1);
  for(let it=0;it<iters;it++){ 
    for(const ax of [0,1]){ // conjugate gradient on the circular system
      const A=v=>{ const o=new Float64Array(n), d=new Float64Array(n); for(let i=0;i<n;i++) d[i]=lam*lw[i]*(v[(i+n-1)%n]-2*v[i]+v[(i+1)%n]); for(let i=0;i<n;i++) o[i]=w[i]*v[i]+d[(i+n-1)%n]-2*d[i]+d[(i+1)%n]; return o; };
      let x=Float64Array.from(P,p=>p[ax]); const b=M.map((p,i)=>w[i]*p[ax]); let Ax=A(x), r=b.map((v,i)=>v-Ax[i]), p=r.slice(), rs=r.reduce((s,v)=>s+v*v,0);
      for(let k=0;k<160&&rs>1e-5;k++){ const Ap=A(p); let pa=0; for(let i=0;i<n;i++) pa+=p[i]*Ap[i]; const al=rs/pa; let rn=0; for(let i=0;i<n;i++){ x[i]+=al*p[i]; r[i]-=al*Ap[i]; rn+=r[i]*r[i]; } const be=rn/rs; rs=rn; for(let i=0;i<n;i++) p[i]=r[i]+be*p[i]; }
      for(let i=0;i<n;i++) P[i][ax]=x[i]; }
    for(let i=0;i<n;i++){ const a=P[(i+n-1)%n],b=P[i],c=P[(i+1)%n]; const d=Math.hypot(a[0]-2*b[0]+c[0],a[1]-2*b[1]+c[1]); lw[i]=1/(1+(d/.35)**2); } }
  return P; }
export function polish(L,w,h,F,P0){ let P=dropSlits(P0), conf=null;
  for(let it=0;it<3;it++){ P=resample(P,240); const n=P.length, R=[7,5,3][it], M=[], W=[];
    const N=P.map((p,i)=>{ const a=P[(i+n-3)%n],b=P[(i+3)%n],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1; return [dy/l,-dx/l,dx/l,dy/l]; });
    const prof=P.map((p,i)=>{ const v=new Float32Array(2*R*2+1); const [nx,ny,tx,ty]=N[i]; for(const f of F){ const X=tx*f.ex[0]+ty*f.ey[0],Y=tx*f.ex[1]+ty*f.ey[1]; const D=dsg(Math.atan2(Y,X)); for(let k=0;k<v.length;k++){ const o=(k-2*R)/2, q=place(f,p[0]+nx*o,p[1]+ny*o); v[k]+=sampD(L,w,h,f,0,0,q[0],q[1],D)/F.length; } } return v; });
    for(let i=0;i<n;i++){ const v=prof[i]; let b=2*R,bs=-1; for(let k=1;k<v.length-1;k++){ const s=v[k]-Math.abs(k-2*R)*.012; if(s>bs){bs=s;b=k;} } const y0=v[b-1],y1=v[b],y2=v[b+1],de=y0-2*y1+y2; const off=(b-2*R+(de<-1e-4?clamp((y0-y2)/(2*de),-.5,.5):0))/2; const good=y1>.42;
      M.push(good?[P[i][0]+N[i][0]*off,P[i][1]+N[i][1]*off]:P[i].slice()); W.push(good?Math.min(1,(y1-.36)*2.2):.004); }
    conf=W; P=smoothClosed(M,W,L.signed?[2,2,OPT.rs][it]:[3,6,8][it]); if(it<2) P=dropSlits(P); }
  if(!L.signed||OPT.brim) P=bridgeHardware(L,w,h,F,P); return {P,conf}; }

/* where a screw, clip or pad covers the edge, a wiggle is not lens: bridge it with the curve its two sides point to */
export function bridgeHardware(L,w,h,F,P0){ let P=resample(P0,240); const n=P.length, big=OPT._m===L?OPT._b:boxBlur(Float32Array.from(L.mask),w,h,OPT.br,OPT.br); OPT._m=L; OPT._b=big;
  const near=P.map(p=>F.some(f=>{ const q=place(f,p[0],p[1]),x=Math.round(q[0]),y=Math.round(q[1]); return x>0&&y>0&&x<w&&y<h&&big[y*w+x]>.002; }));
  const used=new Uint8Array(n);
  for(let g=0;g<6;g++){ const ang=P.map((p,i)=>{ const b=P[(i+1)%n]; return Math.atan2(b[1]-p[1],b[0]-p[0]); }), k=ang.map((a,i)=>{ let d=ang[(i+1)%n]-a; while(d>Math.PI)d-=2*Math.PI; while(d<-Math.PI)d+=2*Math.PI; return d; });
    let best=null; for(let i=0;i<n;i++){ let a=0,s2=0,c=0; for(let m=1;m<=OPT.bl;m++){ const q=(i+m)%n; a+=Math.abs(k[(i+m-1)%n]); s2+=k[(i+m-1)%n]; if(near[q]) c++; if(m<5||c<m*.4) continue; const ex=a-Math.abs(s2), v=ex-m*OPT.bk; if(ex>OPT.bx&&Math.abs(s2)<1.7&&(!best||v>best[0])) best=[v,i,m]; } }
    if(!best||best[0]<=0) break; const [,i,m]=best, A=P[i], B=P[(i+m)%n], T=(u,v)=>{ const l=Math.hypot(v[0]-u[0],v[1]-u[1])||1; return [(v[0]-u[0])/l,(v[1]-u[1])/l]; };
    const D=Math.hypot(B[0]-A[0],B[1]-A[1]), ta=T(P[(i+n-4)%n],A), tb=T(B,P[(i+m+4)%n]); for(let j=1;j<m;j++){ const t=j/m,t2=t*t,t3=t2*t,h1=2*t3-3*t2+1,h2=t3-2*t2+t,h3=-2*t3+3*t2,h4=t3-t2; P[(i+j)%n]=[0,1].map(z=>h1*A[z]+h2*D*ta[z]+h3*B[z]+h4*D*tb[z]); } }
  return smoothClosed(P,P.map(()=>1),2,4); }

/* ---- 7b) the front of the frame itself: how far the material goes outside each point of the opening, the bridge, the end pieces and the colour ---- */
function destripe(r,w,h){ const bg=boxBlur(r,w,h,14,14),hp=new Float32Array(w*h); for(let i=0;i<hp.length;i++) hp[i]=clamp(r[i]-bg[i],-60,40); const vs=boxBlur(hp,w,h,0,7),ks=[-24,-18,-12,-6,6,12,18,24],a=new Float32Array(8),q=new Float32Array(w*h);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){ let n=0; for(const k of ks){ const xx=x+k; if(xx>=0&&xx<w){ const v=vs[y*w+xx]; let j=n++; while(j&&a[j-1]>v){a[j]=a[j-1];j--;} a[j]=v; } } q[y*w+x]=r[y*w+x]-(a[n-2]-a[1]<12?clamp((a[(n-1)>>1]+a[n>>1])/2,-12,12):0); } return q; }
function plane(q,w,h,keep){ // smooth page brightness (2nd order), glasses and lamp streaks trimmed away
  const pts=[]; for(let y=40;y<h-40;y+=7) for(let x=40;x<w-40;x+=7) if(keep(x,y)) pts.push([x/w-.5,y/h-.5,q[y*w+x],1]); let c=null; const f=p=>[1,p[0],p[1],p[0]*p[0],p[0]*p[1],p[1]*p[1]];
  for(let it=0;it<6;it++){ const M=Array.from({length:6},()=>new Float64Array(7)); for(const p of pts) if(p[3]){ const v=f(p); for(let a=0;a<6;a++){ for(let b=0;b<6;b++) M[a][b]+=v[a]*v[b]; M[a][6]+=v[a]*p[2]; } } for(let a=0;a<6;a++) M[a][a]+=a>2?2:.01;
    for(let k=0;k<6;k++) for(let r=0;r<6;r++) if(r!==k){ const z=M[r][k]/M[k][k]; for(let b=k;b<7;b++) M[r][b]-=z*M[k][b]; } c=M.map((r,i)=>r[6]/r[i]);
    const e=pts.map(p=>Math.abs(p[2]-f(p).reduce((s,v,i)=>s+v*c[i],0))), s=e.slice().sort((a,b)=>a-b)[e.length*.6|0]; pts.forEach((p,i)=>p[3]=e[i]<Math.max(3,s*2.2)?1:0); }
  return (x,y)=>{ const v=f([x/w-.5,y/h-.5]); let s=0; for(let i=0;i<6;i++) s+=v[i]*c[i]; return Math.max(20,s); }; }
export function silhouette(r,w,h,F,P0){
  const q=destripe(r,w,h), N=180, P=resample(P0,N), T=F.map(f=>P.map(p=>place(f,p[0],p[1]))), all=T.flat(); let bx=[1e9,-1e9,1e9,-1e9]; for(const [x,y] of all){ bx[0]=Math.min(bx[0],x);bx[1]=Math.max(bx[1],x);bx[2]=Math.min(bx[2],y);bx[3]=Math.max(bx[3],y); }
  const bg=plane(q,w,h,(x,y)=>x<bx[0]-110||x>bx[1]+110||y<bx[2]-45||y>bx[3]+45), dev=(x,y)=>{ if(x<2||y<2||x>w-3||y>h-3) return NaN; return samp(q,w,h,x,y)/bg(x,y)-1; };
  const MX=72, nrm=P.map((p,i)=>{ const a=P[(i+N-3)%N],b=P[(i+3)%N],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1; return [(b[1]-a[1])/l,-(b[0]-a[0])/l]; });
  const gap=Math.abs((F[0].ox-F[1].ox)*F[0].ex[0]+(F[0].oy-F[1].oy)*F[0].ex[1])/2, xs=P.map(p=>p[0]), ys=P.map(p=>p[1]), x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys), half=gap+x0;   // half = half the bridge, px
  const res=F.map(f=>{ const D=P.map((p,i)=>{ const v=new Float32Array(MX+1); for(let o=0;o<=MX;o++){ const X=p[0]+nrm[i][0]*o; if(gap+X<1){ v[o]=NaN; continue; } const z=place(f,X,p[1]+nrm[i][1]*o); v[o]=dev(z[0],z[1]); } return v; });
    // local page level just outside (slow room reflections)
    const ref=D.map(v=>{ const s=[]; for(let o=40;o<=MX;o++) if(v[o]===v[o]) s.push(v[o]); s.sort((a,b)=>a-b); return s.length>12?s[s.length*.6|0]:NaN; }); const lv=ref.map((_,i)=>{ const s=[]; for(let k=-14;k<=14;k++){ const z=ref[(i+k+N)%N]; if(z===z) s.push(z); } s.sort((a,b)=>a-b); return s.length?clamp(s[s.length*.6|0],-.12,.12):0; });
    const ct=D.map((v,i)=>{ const z=[]; for(let o=3;o<=12;o++) z.push(Math.abs(v[o]-lv[i])); return z.sort((a,b)=>a-b)[5]; }).filter(z=>z===z).sort((a,b)=>a-b), ns=[]; D.forEach((v,i)=>{ for(let o=50;o<=MX;o+=3) if(v[o]===v[o]) ns.push(Math.abs(v[o]-lv[i])); }); ns.sort((a,b)=>a-b);
    const tau=clamp(Math.max((ns[ns.length*.5|0]||.02)*1.5,(ct[N*.5|0]||0)*.4),OPT.t0,OPT.t1);
    // best end of material on each ray, neighbours agree (circular DP)
    const V=D.map((v,i)=>v.map((_,o)=>{ let t=0,c=0; for(let k=-2;k<=2;k++){ const z=D[(i+k+N)%N][o]; if(z===z){ t+=z; c++; } } return c?t/c-lv[i]:NaN; }));
    const S=V.map(v=>{ const s=new Float32Array(MX+1); let c=0; for(let o=0;o<=MX;o++){ const d=v[o]===v[o]?Math.min(.3,Math.abs(v[o])):0; c+=o<2?0:d-tau; s[o]=v[o]===v[o]?c:c-.5; }
      for(let o=3;o<MX-4;o++){ let p=0,q=0; for(let k=1;k<=3;k++){ p+=Math.abs(v[o-k+1]); q+=Math.abs(v[o+k+1]); } if(p===p&&q===q) s[o]+=clamp((p-q)/3,-.2,.2)*OPT.eg; } return s; });
    // a crystal rim is no darker than the page: only its two thin border lines show. Reward the outermost line, charge for lines left outside
    if(OPT.ek){ const Rg=V.map((v,i)=>{ const g=new Float32Array(MX+1), m=o=>{ let t=0,c=0; for(const j of [-2,0,2]){ const z=V[(i+j+N)%N][o]; if(z===z){t+=z;c++;} } return c?t/c:NaN; }; for(let o=4;o<=MX-5;o++){ const h=m(o)-(m(o-4)+m(o-3)+m(o+4)+m(o+5))/4; g[o]=h===h?Math.abs(h):0; } return g.map((_,o)=>o&&o<MX?(g[o-1]+2*g[o]+g[o+1])/4:g[o]); });
      const far=[],top=[]; Rg.forEach((g,i)=>{ for(let o=52;o<MX-5;o+=3) if(V[i][o]===V[i][o]) far.push(g[o]); let b=0; for(let o=6;o<60;o++) b=Math.max(b,g[o]); top.push(b); }); far.sort((a,b)=>a-b); top.sort((a,b)=>a-b); const n0=Math.max(.006,(far[far.length*.5|0]||0)*2), rf=Math.max(.02,(top[N*.4|0]||0)-n0);
      S.forEach((s,i)=>{ const g=Rg[i].map(v=>clamp((v-n0)/rf,0,1)); let c=0; for(let o=MX;o>=0;o--){ s[o]+=OPT.ek*g[o]-OPT.eo*Math.min(c,OPT.em); if(o+4<=MX) c+=g[o+4]; } }); }
    return {D,S,lv,tau}; });
  const S=P.map((_,i)=>{ const s=new Float32Array(MX+1); for(let o=0;o<=MX;o++) s[o]=(res[0].S[i][o]+res[1].S[i][o])/2; return s; });
  const free=S.map(s=>{ let b=0; for(let o=1;o<=MX;o++) if(s[o]>s[b]) b=o; return b; });
  const dp=(skip,S1=S)=>{ let cur=new Float32Array(MX+1); const bk=[]; for(let t=0;t<2*N;t++){ const i=t%N,nx=new Float32Array(MX+1),b=new Int16Array(MX+1); for(let o=0;o<=MX;o++){ let bv=-1e9,bi=o; for(let k=-4;k<=4;k++){ const p=o+k; if(p<0||p>MX) continue; const v=cur[p]-Math.abs(k)*.05-(Math.abs(k)>1?(Math.abs(k)-1)*.08:0); if(v>bv){bv=v;bi=p;} } nx[o]=bv+(skip[i]?-.002*o:S1[i][o]); b[o]=bi; } bk.push(b); cur=nx; } let o=0; for(let j=1;j<=MX;j++) if(cur[j]>cur[o]) o=j; const out=new Array(N); for(let t=2*N-1;t>=N;t--){ out[t%N]=o; o=bk[t][o]; } return out; };
  // bridge and end piece grow out of the rim: there the rim's own edge is hidden, bridge the gap from its two sides
  const none=new Uint8Array(N), W0=dp(none), md=W0.slice().sort((a,b)=>a-b), base=md[N*.4|0], skip=new Uint8Array(N);
  for(let i=0;i<N;i++){ const wn=[]; if(OPT.sj) for(let k=-24;k<=24;k++) wn.push(W0[(i+k+N)%N]); wn.sort((a,b)=>a-b); const far=OPT.sj?Math.max(free[i],W0[i])>Math.max(wn[wn.length*.4|0]+OPT.sj,base*1.25+6,20):Math.max(free[i],W0[i])>Math.max(base*1.9+6,24), side=Math.abs(nrm[i][0])>.35; if(far&&side) for(let k=-2;k<=2;k++) skip[(i+k+N)%N]=1; }
  let wd=dp(skip); // a temple lying beside the rim sits differently on each side: where the two lenses disagree at the temple, the nearer edge is the rim
  if(OPT.tm){ const wa=dp(none,res[0].S),wb=dp(none,res[1].S); let c=0; wd=wd.map((v,i)=>{ if(nrm[i][0]<.3) return v; const m=Math.min(wa[i],wb[i]); if(Math.abs(wa[i]-wb[i])>OPT.tm&&m<v&&m>Math.max(4,base*.45)){ skip[i]=0; return m; } return v; }); }
  { let s=-1; for(let i=0;i<N;i++) if(!skip[i]&&skip[(i+1)%N]){ let k=1; while(skip[(i+k)%N]&&k<N) k++; const a=[],b=[]; for(let z=0;z<4;z++){ a.push(wd[(i-z+N)%N]); b.push(wd[(i+k+z)%N]); } const A=Math.min(...a),B=Math.min(...b); for(let z=1;z<k;z++) wd[(i+z)%N]=A+(B-A)*z/k; } }
  // beside the temple the rim runs evenly from its upper to its lower corner; anything standing out there is the endpiece or the temple itself
  if(OPT.tc){ let i0=-1,len=0; for(let i=0;i<N;i++) if(nrm[i][0]>OPT.tn&&nrm[(i+N-1)%N][0]<=OPT.tn){ let k=0; while(k<N&&nrm[(i+k)%N][0]>OPT.tn) k++; if(k>len){ len=k; i0=i; } } if(len>8){ const av=j=>{ const z=[]; for(let k=-2;k<=2;k++) z.push(wd[(j+k+N)%N]); return z.sort((a,b)=>a-b)[2]; }, A=av(i0-1+N),B=av(i0+len); for(let k=0;k<len;k++){ const t=(k+1)/(len+1),v=A+(B-A)*t,i=(i0+k)%N; if(wd[i]>v+OPT.tc) wd[i]=v+OPT.tc*.5; } } }
  wd=wd.map((_,i)=>{ let s=0,c=0; for(let k=-3;k<=3;k++){ const g=4-Math.abs(k); s+=wd[(i+k+N)%N]*g; c+=g; } return s/c; });
  return {P,wd,skip,free,res,q,bg,x0,x1,y0,y1,half,gap,dev,nrm,base}; }

export function front(o,rgba,W,H){ // everything the 3D needs to look like the photographed front (px of the straight page; heights in half lens heights, y up)
  const s=silhouette(o.rect,RW,RH,o.F,o.P), {P,wd,skip,q,bg,x0,x1,y0,y1,half,res}=s, N=P.length, [f0,f1]=o.F, X=f0.ex, Y=f0.ey, hy=(y1-y0)/2, cy=(y0+y1)/2, tau=Math.min(res[0].tau,res[1].tau), lv=(res[0].lv.reduce((a,b)=>a+b,0)+res[1].lv.reduce((a,b)=>a+b,0))/(2*N);
  const mid=[(f0.ox+f1.ox)/2,(f0.oy+f1.oy)/2], dx=f0.ox-f1.ox,dy=f0.oy-f1.oy,dl=Math.hypot(dx,dy)||1,ax=[dx/dl,dy/dl],ay=[-ax[1],ax[0]], dv=(x,y)=>x<2||y<2||x>RW-3||y>RH-3?NaN:samp(q,RW,RH,x,y)/bg(x,y)-1;
  const med=v=>{ v=v.slice().sort((a,b)=>a-b); return v.length?v[v.length>>1]:0; };
  const band=(at,a,b)=>{ const far=[]; for(let y=Math.round(y0-60);y<=y1+40;y+=4){ const v=at(y); if(v===v) far.push(v); } const rf=clamp(med(far),lv-.12,lv+.12); let c=0,s0=a,bs=0,r=null; for(let y=a;y<=b;y++){ const v=at(y), d=(v===v?Math.min(.3,Math.abs(v-rf)):0)-tau; if(c<=0){ c=0; s0=y; } c+=d; if(c>bs){ bs=c; r=[s0,y]; } } return r&&r[1]-r[0]>=3?r:null; };
  const nas=med(P.map((p,i)=>[p,i]).filter(([p,i])=>s.nrm[i][0]<-.6).map(([p,i])=>wd[i])), lim=Math.max(6,half-nas*.8);
  const col=[]; for(let u=0;u<=lim;u+=2){ const t=[]; for(const g of u?[1,-1]:[1]) for(const j of [-1,1]) { const r=band(y=>dv(mid[0]+ax[0]*(u*g+j)+ay[0]*y,mid[1]+ax[1]*(u*g+j)+ay[1]*y),Math.round(y0-6),Math.round(y0+(y1-y0)*.72)); if(r) t.push(r); } col.push(t.length>=2||(!u&&t.length)?[u,med(t.map(r=>r[0])),med(t.map(r=>r[1]))]:null); }
  let bridge=null; const ok=col.filter(Boolean); if(ok.length>col.length*.7&&ok.length>3){ const m=ok.map((c,i)=>{ const w=ok.slice(Math.max(0,i-3),i+4); return [c[0],med(w.map(z=>z[1])),med(w.map(z=>z[2]))]; }); // running down into the nose pads is rim, not bridge
      for(let i=1;i<m.length;i++){ m[i][1]=clamp(m[i][1],m[i-1][1]-3,m[i-1][1]+3); m[i][2]=clamp(m[i][2],m[i-1][2]-3,m[i-1][2]+4); }
      const prof=[]; for(let k=0;k<=8;k++){ const u=lim*k/8; let b=m[0]; for(const z of m) if(Math.abs(z[0]-u)<Math.abs(b[0]-u)) b=z; prof.push([u/half,-(b[1]-cy)/hy,-(b[2]-cy)/hy]); }
      bridge={prof,px:med(m.slice(0,Math.ceil(m.length*.6)).map(z=>z[2]-z[1]))}; }
  const eps=o.F.map(f=>{ const tw=med(P.map((p,i)=>i).filter(i=>s.nrm[i][0]>.75).map(i=>wd[i])), at=(xx)=>band(y=>{ const z=place(f,xx,y); return dv(z[0],z[1]); },Math.round(y0-8),Math.round(y0+(y1-y0)*.75)); const c0=x1+tw+4, t=[at(c0),at(c0+2),at(c0+4)].filter(Boolean); if(t.length<2) return null; let xt=c0; for(let xx=c0;xx<c0+60;xx+=2){ if(!at(xx)) break; xt=xx; } return {a:med(t.map(z=>z[0])),b:med(t.map(z=>z[1])),xt,tw}; }).filter(Boolean).sort((a,b)=>(a.b-a.a)-(b.b-b.a))[0];
  const Wl=x1-x0, ep=eps?{top:-(eps.a-cy)/hy,bot:-(eps.b-cy)/hy,ext:(eps.xt-x1-eps.tw)/Wl,rim:eps.tw/Wl,full:(eps.xt-x1)/Wl,tip:(eps.xt-(x0+x1)/2)/(Wl/2)}:null;
  // colour, as a share of the lit page's own white
  const wh=[[],[],[]]; const px=(x,y)=>{ const p=ap(o.page.H,x/PPM,y/PPM), i=(clamp(Math.round(p[1]),0,H-1)*W+clamp(Math.round(p[0]),0,W-1))*4; return [rgba[i],rgba[i+1],rgba[i+2]]; };
  for(const f of o.F) for(let x=-60;x<=60;x+=12) for(const y of [y0-55,y0-70,y1+50,y1+65]){ const z=place(f,x,y); if(z[0]<20||z[1]<20||z[0]>RW-20||z[1]>RH-20) continue; const c=px(z[0],z[1]), b=bg(z[0],z[1]); for(let k=0;k<3;k++) wh[k].push(c[k]/b); }
  const w3=wh.map(med), cs=[[],[],[]], lum=[]; for(const f of o.F) for(let i=0;i<N;i++) if(!skip[i]&&wd[i]>4) for(const t of [.35,.5,.65]){ const z=place(f,P[i][0]+s.nrm[i][0]*wd[i]*t,P[i][1]+s.nrm[i][1]*wd[i]*t); if(z[0]<8||z[1]<8||z[0]>RW-8||z[1]>RH-8) continue; const c=px(z[0],z[1]), b=bg(z[0],z[1])*(1+lv), v=c.map((q2,k)=>q2/(b*(w3[k]||1))); v.forEach((q2,k)=>cs[k].push(q2)); lum.push(.3*v[0]+.59*v[1]+.11*v[2]); }
  lum.sort((a,b)=>a-b);
  // see-through bridge: follow its top and bottom border lines (smooth, both sides alike) instead of its darkness
  if(lum.length&&lum[lum.length>>1]>.5){ const ya=Math.round(y0-14), yb=Math.round(y0+(y1-y0)*.62), nY=yb-ya+1, us=[]; for(let u=3;u<=lim;u+=2) us.push(u);
    const at=(u,y)=>{ let t=0; for(const g of [1,-1]) for(const j of [-1,0,1]){ const v=dv(mid[0]+ax[0]*(u*g+j)+ay[0]*y,mid[1]+ax[1]*(u*g+j)+ay[1]*y); t+=v===v?v:0; } return t/6; };
    const E=us.map(u=>{ const v=Array.from({length:nY+8},(_,i)=>at(u,ya+i-4)), e=new Float32Array(nY); for(let i=0;i<nY;i++){ const k=i+4, ln=Math.abs(v[k]-(v[k-4]+v[k-3]+v[k+3]+v[k+4])/4), st=Math.abs((v[k+1]+v[k+2])-(v[k-1]+v[k-2]))/2; e[i]=Math.max(ln,st*.8); } return e; }), all2=E.flatMap(e=>Array.from(e)).sort((a,b)=>a-b), nz=all2[all2.length*.4|0]*1.8, tp=Math.max(.02,all2[all2.length*.93|0]-nz), G=E.map(e=>e.map(v=>clamp((v-nz)/tp,0,1)));
    // one path for the top, one for the bottom, at least 1.2 mm apart
    const road=(cost,sl)=>{ let cur=cost[0].slice(); const bk=[]; for(let c=1;c<us.length;c++){ const nx=new Float32Array(nY).fill(-1e9),b=new Int16Array(nY); for(let y=0;y<nY;y++) for(let k=-3;k<=3;k++){ const p=y+k; if(p<0||p>=nY) continue; const v=cur[p]-Math.abs(k)*sl; if(v>nx[y]){nx[y]=v;b[y]=p;} } for(let y=0;y<nY;y++) nx[y]+=cost[c][y]; bk.push(b); cur=nx; } let y=0; for(let i=1;i<nY;i++) if(cur[i]>cur[y]) y=i; const out=[y]; for(let c=bk.length-1;c>=0;c--){ y=bk[c][y]; out.unshift(y); } return {out,sc:out.reduce((a,y2,c)=>a+G[c][y2],0)/us.length}; };
    const top=road(G.map(g=>{ const o=new Float32Array(nY); let c=0; for(let y=0;y<nY;y++){ o[y]=g[y]-.35*Math.min(c,2); if(y>=3) c+=g[y-3]; } return o; }),.12), bot=road(G.map((g,c)=>{ const o=new Float32Array(nY).fill(-9), t=top.out[c]+Math.round(OPT.bm); for(let y=t;y<nY&&y<t+50;y++) o[y]=g[y]-.004*(y-t); return o; }),.1);
    if(OPT.dbg) console.log('   lines bridge',top.sc.toFixed(2),bot.sc.toFixed(2),top.out.join(','),'|',bot.out.join(',')); if(top.sc>.45&&bot.sc>.4){ const sm=v=>v.map((_,i)=>{ let t=0,c=0; for(let k=-3;k<=3;k++) if(v[Math.abs(i+k)]!==undefined&&i+k<v.length){ t+=v[Math.abs(i+k)]*(4-Math.abs(k)); c+=4-Math.abs(k); } return t/c; }), tt=sm(top.out), bb=sm(bot.out), prof=[]; for(let k=0;k<=8;k++){ const u=lim*k/8, i=clamp(Math.round((u-3)/2),0,us.length-1); prof.push([u/half,-(tt[i]+ya-cy)/hy,-(bb[i]+ya-cy)/hy]); } bridge={prof,px:med(bb.slice(0,Math.ceil(bb.length*.6)).map((b,i)=>b-tt[i]))}; } }
  if(ep&&lum.length&&lum[lum.length>>1]>.5&&(ep.top-ep.bot)*hy<40) ep.bot=ep.top-40/hy;   // a clear endpiece shows only part of itself; none is slimmer than 5 mm
  const good=P.map((_,i)=>i).filter(i=>!skip[i]).map(i=>wd[i]); return {s,bridge,ep,rgb:cs.map(med),lum:lum.length?[.2,.5,.8].map(t=>lum[lum.length*t|0]):[0,0,0],w:med(good),wTop:med(P.map((p,i)=>i).filter(i=>!skip[i]&&P[i][1]<y0+hy*.6).map(i=>wd[i])),wBot:med(P.map((p,i)=>i).filter(i=>!skip[i]&&P[i][1]>y1-hy*.6).map(i=>wd[i]))}; }

/* where the lit screen ends (black bezel), in page mm: gives the real size whatever zoom the PDF is shown at */
export function screenWidth(g,W,H,Hm){ const side=sg=>{ const v=[]; for(let y=4;y<=174;y+=4){ const pr=[]; for(let d=-8;d<=60;d+=.5){ const p=ap(Hm,sg<0?-16-d:281+d,y); pr.push(bil(g,W,H,p[0],p[1])); }
    let hit=null; for(let i=6;i<pr.length-6;i++){ let a=0,b=0; for(let k=1;k<=5;k++){ a+=pr[i-k]; b+=pr[i+k]; } a/=5;b/=5; if(!(a===a&&b===b)) break; if(b<a*.5&&a-b>35&&pr[i-6]>a*.6){ let m=i,ms=0; for(let j=i-3;j<=i+6;j++){ const q=pr[j-1]-pr[j+1]; if(q>ms){ms=q;m=j;} } hit=-8+m*.5; break; } } if(hit!==null) v.push(hit); }
    v.sort((a,b)=>a-b); if(v.length<9) return null; const m=v[v.length>>1]; return {m,n:v.filter(x=>Math.abs(x-m)<2).length}; };
  let l=side(-1),r=side(1); if(l&&l.n<8) l=null; if(r&&r.n<8) r=null; if(!l||!r){ const o=l||r; return o?{w:297+2*o.m,one:1}:null; } return l&&r&&l.n>7&&r.n>7?{w:297+l.m+r.m,l:l.m,r:r.m,nl:l.n,nr:r.n}:null; }

/* how much on the page is not page: an empty sheet gives under 2 000, any pair of glasses over 30 000 */
export function content(r,w,h){ const bg=boxBlur(r,w,h,14,14),hp=new Float32Array(w*h); for(let i=0;i<hp.length;i++) hp[i]=r[i]-bg[i]; const vs=boxBlur(hp,w,h,0,7),ks=[-24,-18,-12,-6,6,12,18,24],a=new Float32Array(8),so=[]; for(let i=3000;i<w*h;i+=211) so.push(r[i]); so.sort((p,q)=>p-q); const lit=so[Math.floor(so.length*.7)]; let c=0;
  for(let y=36;y<h-36;y+=2) for(let x=36;x<w-36;x+=2){ if(Math.abs(x-w/2)<30&&Math.abs(y-h/2)<30) continue; let n=0; for(const k of ks){ const v=vs[y*w+x+k]; let j=n++; while(j&&a[j-1]>v){a[j]=a[j-1];j--;} a[j]=v; } if(Math.abs(hp[y*w+x]-(a[3]+a[4])/2)>lit*.05) c++; } return c*4; }

/* ---- 8) photo -> outline ---- */
const okPage=p=>p.guess||p.J>.8&&p.min>.6;
function findTilted(g,W,H,beat){ for(const dg of [4,-4,8,-8]){ beat&&beat("tilt"); const c=Math.cos(dg*Math.PI/180),s=Math.sin(dg*Math.PI/180),r=new Float32Array(W*H),X=W/2,Y=H/2; // phone held a little twisted
    for(let y=0;y<H;y++) for(let x=0;x<W;x++){ const u=X+c*(x-X)-s*(y-Y),v=Y+s*(x-X)+c*(y-Y); const q=bil(g,W,H,u,v); r[y*W+x]=q===q?q:0; }
    const P=findPages(r,W,H,2).pages.filter(okPage); if(P.length) return P.map(p=>{ const q=p.q.map(([x,y])=>[X+c*(x-X)-s*(y-Y),Y+s*(x-X)+c*(y-Y)]); return {...p,q,H:homography([[0,0],[PAGE.W,0],[PAGE.W,PAGE.H],[0,PAGE.H]],q)}; }); }
  return []; }
export function rimWidth(r,w,h,F,P0,lit){ const P=resample(P0,120),n=P.length, out=[]; // how thick the dark band outside the opening is, px (4 px = 1 page mm)
  for(let i=0;i<n;i++){ const a=P[(i+n-2)%n],b=P[(i+2)%n],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1,nx=(b[1]-a[1])/l,ny=-(b[0]-a[0])/l; let s=[]; for(const f of F){ let d=0,br=0,last=0; for(let o=-2;o<70;o++){ const p=place(f,P[i][0]+nx*o,P[i][1]+ny*o); const v=samp(r,w,h,p[0],p[1])/lit; if(v<.72&&!(br>=3&&o>17)){ last=o; br=0; } else if(o>2&&++br>=OPT.gap) break; } s.push(Math.max(0,last+1)); } out.push([P[i][1],Math.min(...s)]); }
  const med=v=>{ v=v.map(x=>x[1]).sort((a,b)=>a-b); return v[v.length>>1]||0; }, y=out.map(o=>o[0]), y0=Math.min(...y),y1=Math.max(...y),m=(y0+y1)/2; return {all:med(out),top:med(out.filter(o=>o[0]<y0+(y1-y0)*.25)),bot:med(out.filter(o=>o[0]>y1-(y1-y0)*.25))}; }
export function traceRect(L,b0){ const ax=mirrorAxis(L,RW,RH), b=b0||locate(L,RW,RH,ax); return {L,ax,b}; }
function finish(o){ const L=o.L, fi=fine(L,RW,RH,frames(o.ax,o.b.d,o.b.y),o.b); const base=fi.r; let inner=0; if(OPT.inn){ const q=innerLoop(L,RW,RH,fi.F,fi.P); if(OPT.dbg) console.log('   inner',q.gap.toFixed(1),q.spread.toFixed(1),q.r.mean.toFixed(2),q.r.cov.toFixed(2),'vs',base.mean.toFixed(2),base.cov.toFixed(2)); if(q.r.cov>OPT.ic&&q.r.mean>base.mean*OPT.im&&q.spread<OPT.is){ fi.F=q.F; fi.P=q.P; fi.r=q.r; inner=q.gap; } } let po=polish(L,RW,RH,fi.F,fi.P); fi.F=fi.F.map(f=>icp(L,RW,RH,f,po.P)); po=polish(L,RW,RH,fi.F,po.P); return {F:fi.F,P:po.P,conf:po.conf,r:fi.r,ax:o.ax,L,inner}; }
export function trace(g,W,H,tilt=true,mode='auto'){ const all=findPages(g,W,H).pages; let pages=all.filter(okPage); if(!pages.length&&tilt) pages=findTilted(g,W,H); if(!pages.length) pages=all.filter(p=>p.J>.65&&p.per[0]>.75).slice(0,1); if(!pages.length) return {ok:false,reason:'page'};
  const pre=pages.map(p=>{ const r=rectify(g,W,H,p.H), m=erodeDark(null,r,null,RW,RH); let n=0; for(let i=0;i<m.length;i++) n+=m[i]; return {p,r,n,c:content(r,RW,RH)}; }).filter((c,i,l)=>c.c>=OPT.mc&&c.c>=.2*Math.max(...l.map(z=>z.c))).sort((a,b)=>b.n-a.n);
  if(!pre.length) return {ok:false,reason:'frame'};
  let low=false, soft=null; const run=mk=>{ low=false; let best=null; for(const c of pre){ if(best&&c.n<pre[0].n*.25&&pre[0].n>3000) break; if(c.n<600&&pre[0].n>3000) continue; const t=traceRect(mk(c.r)); if(!best||t.b.gain>best.t.b.gain) best={...c,t}; } if(!best) return null; if(OPT.dbg) console.log('   locate mean',best.t.b.mean.toFixed(2),best.t.b.cov.toFixed(2)); if(best.t.L.signed&&mode==='auto'&&best.t.b.mean<OPT.lm&&!(low=best.t.b.mean>.6)) return null; const o=finish(best.t), so=[]; for(let i=3000;i<best.r.length;i+=211) so.push(best.r[i]); so.sort((a,b)=>a-b); const wd=rimWidth(best.r,RW,RH,o.F,o.P,so[Math.floor(so.length*.8)]); return {ok:true,page:best.p,rect:best.r,...o,wd,n:best.n}; };
  const none={ok:false,reason:'frame'}, kind=o=>o.wd.top>=8&&o.wd.bot<=6?'half':o.wd.all<=6?'rimless':o.wd.all<19?'metal':'plastic';
  const mix=()=>{ const o=run(r=>{ const a=rimMaps(r,RW,RH), b=lineMaps(r,RW,RH); return {...a,line:b.maps,mask0:b.mask}; }); if(o) o.kind=o.wd.top>=8&&o.wd.bot<=7?'half':o.wd.all<=6?(o.inner>8?'plastic':'half'):o.wd.all<19?'metal':'plastic'; return o; };
  const less0=()=>{ const o=run(r=>lineMaps(r,RW,RH)); return o?{...o,kind:o.inner>5?(o.inner<17?'metal':'plastic'):'rimless'}:none; };
  // a see-through frame has two outlines of equal strength and the line tracer may hop between them: if an even band of material goes all round the rim tracer's loop, that loop is the opening
  // same idea without a rim trace: lean inwards from the line loop, then ask for the band of material outside it
  const lean=z=>{ const NA=180,us=logs(45,290,140),q=.78; let F=z.F,P=z.P,r=null; for(let it=0;it<4;it++){ const c=centroid(P); F=F.map(f=>{ const p=place(f,c[0],c[1]); return {...f,ox:p[0],oy:p[1]}; }); P=P.map(p=>[p[0]-c[0],p[1]-c[1]]); const rr=new Float32Array(NA); for(let a=0;a<NA;a++){ const t=a/NA*2*Math.PI,cx=Math.cos(t),cy=Math.sin(t); for(let i=0;i<P.length;i++){ const x1=P[i][0],y1=P[i][1]/q,b=P[(i+1)%P.length],x2=b[0],y2=b[1]/q,s1=x1*cy-y1*cx,s2=x2*cy-y2*cx; if(s1*s2<=0&&s1!==s2){ const f=s1/(s1-s2),v=(x1+(x2-x1)*f)*cx+(y1+(y2-y1)*f)*cy; if(v>rr[a]) rr[a]=v; } } }
      const pr=new Float32Array(NA*us.length); for(let a=0;a<NA;a++) for(let j=0;j<us.length;j++) pr[a*us.length+j]=(us[j]>rr[a]+6||us[j]<rr[a]-(it>2?12:48))?-3:-OPT.ln*(us[j]-60); r=closedLoop(ringEvidence(z.L,RW,RH,F,NA,us,q),NA,us,q,{km:7,pk:.004,pc:.03,pv:OPT.pv,prior:pr}); P=loopPts(r); F=F.map(f=>icp(z.L,RW,RH,f,P)); }
    const po=polish(z.L,RW,RH,F,P); return {...z,F,P:po.P,conf:po.conf,r,kind:'plastic'}; };
  const even=o=>{ const w=silhouette(o.rect,RW,RH,o.F,o.P).wd.slice().sort((a,b)=>a-b); if(OPT.dbg) console.log('   band',o.r.mean.toFixed(2),o.r.cov.toFixed(2),w[27].toFixed(1),w[90].toFixed(1),w[153].toFixed(1)); o.kind=w[90]>11?'plastic':'metal'; return w[90]>OPT.eb&&w[27]>(w[90]>11?2:5)&&w[153]<w[90]*2.4&&o.r.cov>.75; };
  const less=()=>{ const z=less1(); if(mode==='rimless'||!z.ok||z.kind!=='rimless') return z; const o=lean(z); return even(o)?o:z; };
  const less1=()=>{ const z=less0(); if(mode!=='auto'||!z.ok||!soft||soft.r.cov<.93||soft.r.mean<z.r.mean-.05) return z; const s=silhouette(soft.rect,RW,RH,soft.F,soft.P), w=s.wd.slice().sort((a,b)=>a-b); if(OPT.dbg) console.log('   soft',soft.r.mean.toFixed(2),soft.r.cov.toFixed(2),'vs',z.r.mean.toFixed(2),'band',w[27].toFixed(1),w[90].toFixed(1),w[153].toFixed(1)); return w[27]>11&&w[153]<w[27]*2.2?{...soft,kind:'plastic'}:z; };
  if(mode==='rimless') return less();
  // a half rim must show its bar: clips and pads of a rimless frame can look like one to the mixed tracer
  const barred=o=>{ const s=silhouette(o.rect,RW,RH,o.F,o.P), y=s.P.map(p=>p[1]), y0=Math.min(...y), y1=Math.max(...y), w=s.wd.filter((_,i)=>!s.skip[i]&&y[i]<y0+(y1-y0)*.3).sort((a,b)=>a-b); if(OPT.dbg) console.log('   bar',w[w.length>>1]); return (w[w.length>>1]||0)>=9; };
  let o=run(r=>rimMaps(r,RW,RH)); if(o&&low){ soft=o; o=null; } if(!o){ if(mode!=='auto') return none; if(pre[0].n>30000){ let q=mix(); if(q&&q.kind==='half'&&!barred(q)) q=null; if(q&&q.r.mean>=.85&&q.r.cov>.95) return q; const z=less(); return q&&(!z.ok||q.r.mean>z.r.mean+.05)?q:z; } return less(); } o.kind=kind(o);
  const sure=o.r.mean>.85&&o.r.cov>.95;       // a rim (or a thick dark lens edge) goes all the way round; a clear lens edge does not
  if(!sure&&pre[0].n>30000){ const q=mix(); if(q&&q.r.mean>o.r.mean&&(q.kind!=='half'||barred(q))) return q; }
  if(!sure){ const q=less(); if(q.ok&&(o.kind==='rimless'||q.r.mean>o.r.mean+.04)&&(mode==='auto'||q.r.mean>o.r.mean+.04)) return q; }
  if(o.kind==='half'||o.kind==='rimless'){ OPT.brim=1; const po=polish(o.L,RW,RH,o.F,o.P); OPT.brim=0; o.P=po.P; o.conf=po.conf; }
  if(o.kind==='rimless'&&mode==='rim') o.kind='metal';
  if(o.kind==='rimless'){ const n=o.P.length, d=o.wd.all-.5; o.P=o.P.map((p,i)=>{ const a=o.P[(i+n-2)%n],b=o.P[(i+2)%n],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1; return [p[0]+(b[1]-a[1])/l*d,p[1]-(b[0]-a[0])/l*d]; }); }   // no rim: the lens ends at the outer side of its dark edge
  return o; }

/* ---- 8b) fairing: frames are drawn from straight runs and arcs, so the bend of the line must not flutter. Smallest change of curvature that still explains the photo;
   short disagreements (pads, clips, glare) are outvoted, long ones and real corners stay. P: closed outline, u = px per real mm ---- */
export function fair(P0,u,{lam=OPT.fl,sig=OPT.fs,even=0,its=OPT.fi}={}){ const N=180; let P=resample(P0,N); const A=P.map(p=>p.slice());
  const len=Q=>Q.reduce((s,p,i)=>s+Math.hypot(Q[(i+1)%N][0]-p[0],Q[(i+1)%N][1]-p[1]),0);
  const near=(p)=>{ let b=1e9,q=null; for(let i=0;i<N;i++){ const a=A[i],c=A[(i+1)%N],vx=c[0]-a[0],vy=c[1]-a[1],t=clamp(((p[0]-a[0])*vx+(p[1]-a[1])*vy)/(vx*vx+vy*vy||1),0,1),x=a[0]+vx*t,y=a[1]+vy*t,d=(p[0]-x)**2+(p[1]-y)**2; if(d<b){b=d;q=[x,y];} } return q; };
  for(let it=0;it<its;it++){ const h=len(P)/N/u, nr=P.map((p,i)=>{ const a=P[(i+N-1)%N],b=P[(i+1)%N],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1; return [(b[1]-a[1])/l,-(b[0]-a[0])/l]; });
    const e=P.map((p,i)=>{ const q=near(p); return ((q[0]-p[0])*nr[i][0]+(q[1]-p[1])*nr[i][1])/u; });
    const k=P.map((p,i)=>{ const a=P[(i+N-1)%N],b=P[(i+1)%N]; let t=Math.atan2(b[1]-p[1],b[0]-p[0])-Math.atan2(p[1]-a[1],p[0]-a[0]); while(t>Math.PI)t-=2*Math.PI; while(t<-Math.PI)t+=2*Math.PI; return t/h; });
    const s0=nr[0][0]*(P[0][0]-centroid(P)[0])+nr[0][1]*(P[0][1]-centroid(P)[1])>0?1:-1, area=P.reduce((s,p,i)=>{const b=P[(i+1)%N];return s+p[0]*b[1]-p[1]*b[0];},0), sg=area>0?1:-1;
    // turning k changes by -sg*d'' when the points move d along nr
    const M=Array.from({length:N},()=>new Float64Array(N)), r=new Float64Array(N);
    for(let i=0;i<N;i++){ const w=h/(sig*sig)/(1+(e[i]/(OPT.fr*sig))**2)**1.5; M[i][i]+=w; r[i]+=w*e[i]; M[i][i]+=.5; }
    const eps=even||.004+.05*Math.pow(.6,it), c=-1/(h*h); // d(k_i)=c'(d_{i-1}-2d_i+d_{i+1})
    for(let i=0;i<N;i++){ const j=(i+1)%N, g=k[j]-k[i], w=lam/(even||Math.sqrt(g*g+eps*eps)), id=[(i+N-1)%N,i,j,(i+2)%N], cf=[-1,3,-3,1].map(v=>v*c); for(let a=0;a<4;a++){ for(let b=0;b<4;b++) M[id[a]][id[b]]+=w*cf[a]*cf[b]; r[id[a]]-=w*cf[a]*g*1; } }
    for(let i=0;i<N;i++){ const p=M[i][i]; for(let q=i+1;q<N;q++){ const f=M[q][i]/p; if(!f) continue; for(let z=i;z<N;z++) M[q][z]-=f*M[i][z]; r[q]-=f*r[i]; } }
    const d=new Float64Array(N); for(let i=N-1;i>=0;i--){ let s=r[i]; for(let z=i+1;z<N;z++) s-=M[i][z]*d[z]; d[i]=s/M[i][i]; }
    P=resample(P.map((p,i)=>{ const v=clamp(d[i],-1,1)*u; return [p[0]+nr[i][0]*v,p[1]+nr[i][1]*v]; }),N); }
  return P; }
/* ---- 8c) Ihab's rule: the temple side reads clean, the nose side is where pads and glare push the line about. When the nose side dips inwards and the temple side does not,
   take the temple side's curve over the same heights, flip it, and tilt / bend it until it joins the good line above and below ---- */
const bend=(P,u)=>{ const n=P.length, ar=P.reduce((s,p,i)=>{const q=P[(i+1)%n];return s+p[0]*q[1]-q[0]*p[1];},0)>0?1:-1, z=2; return P.map((p,i)=>{ const a=P[(i+n-z)%n],b=P[(i+z)%n]; let t=Math.atan2(b[1]-p[1],b[0]-p[0])-Math.atan2(p[1]-a[1],p[0]-a[0]); while(t>Math.PI)t-=2*Math.PI; while(t<-Math.PI)t+=2*Math.PI; return ar*t/((Math.hypot(b[0]-p[0],b[1]-p[1])+Math.hypot(p[0]-a[0],p[1]-a[1]))/2)*u; }); };
export function flipNasal(P0,u){ // P0: faired outline, x>0 = temple side; u = px per mm
  const N=180; let P=resample(P0,N), k=bend(P,u); const ys=P.map(p=>p[1]),xs=P.map(p=>p[0]),y0=Math.min(...ys),y1=Math.max(...ys),xm=(Math.min(...xs)+Math.max(...xs))/2,h=len2(P)/N/u;
  const nose=i=>P[i][0]<xm&&P[i][1]>y0+(y1-y0)*.22&&P[i][1]<y0+(y1-y0)*.97, side=i=>P[i][0]>xm&&P[i][1]>y0+(y1-y0)*.3&&P[i][1]<y0+(y1-y0)*.97;
  let m=-1; for(let i=0;i<N;i++) if(nose(i)&&k[i]<OPT.dip&&(m<0||k[i]<k[m])) m=i; if(m<0||k[m]>OPT.dipT) return null; const tk=Math.min(...P.map((_,i)=>side(i)?k[i]:9)); if(tk<OPT.dip) return null;
  // the wave runs from the bump above the dip to the bump below it
  const span=d=>{ let b=m; for(let s=1;s*h<16;s++){ const i=(m+d*s+N*9)%N; if(k[i]>k[b]) b=i; else if(k[b]>.012&&k[i]<k[b]*.6) break; } let i=b; for(let s=1;s*h<5&&k[(i+d+N)%N]>.022;s++) i=(i+d+N)%N; return (i+d*Math.round(1.5/h)+N*9)%N; };
  const A=span(-1),B=span(1),n=(B-A+N)%N; if(n*h<5||n*h>34) return null;
  const a=P[A],b=P[B], at=y=>{ let r=null; for(let i=0;i<N;i++){ const p=P[i],q=P[(i+1)%N]; if((p[1]-y)*(q[1]-y)<=0&&p[1]!==q[1]){ const x=p[0]+(q[0]-p[0])*(y-p[1])/(q[1]-p[1]); if(!r||x>r.x) r={x,t:i+(y-p[1])/(q[1]-p[1])}; } } return r; };
  const ylim=y=>Math.min(y,y1-(y1-y0)*.015), ra=at(ylim(a[1])),rb=at(ylim(b[1])); if(!ra||!rb) return null; let d=rb.t-ra.t; if(d>N/2)d-=N; if(d<-N/2)d+=N; if(Math.abs(d)<4) return null;
  const pt=t=>{ t=((t%N)+N)%N; const i=Math.floor(t),f=t-i,p=P[i],q=P[(i+1)%N]; return [-(p[0]+(q[0]-p[0])*f),p[1]+(q[1]-p[1])*f]; }, Q=[]; for(let i=0;i<=n;i++) Q.push(pt(ra.t+d*i/n));
  // move, turn, scale: ends on a and b
  const v=[Q[n][0]-Q[0][0],Q[n][1]-Q[0][1]],w=[b[0]-a[0],b[1]-a[1]],vv=v[0]**2+v[1]**2,c=(v[0]*w[0]+v[1]*w[1])/vv,s=(v[0]*w[1]-v[1]*w[0])/vv, o=Q[0].slice(); const R=Q.map(q=>{ const x=q[0]-o[0],y=q[1]-o[1]; return [a[0]+c*x-s*y,a[1]+s*x+c*y]; });
  // bend: same direction as the good line at both ends
  const dir=(p,q)=>Math.atan2(q[1]-p[1],q[0]-p[0]), wr=t=>{ while(t>Math.PI)t-=2*Math.PI; while(t<-Math.PI)t+=2*Math.PI; return t; }, e0=wr(dir(P[(A+N-2)%N],P[A])-dir(R[0],R[1])), e1=wr(dir(P[B],P[(B+2)%N])-dir(R[n-1],R[n])), L=Math.hypot(...w), nx=-w[1]/L, ny=w[0]/L;
  if(Math.abs(e0)>.9||Math.abs(e1)>.9) return null;
  const out=P.map(p=>p.slice()); let mv=0; for(let i=1;i<n;i++){ const t=i/n, g=L*(Math.tan(e0)*t*(1-t)**2-Math.tan(e1)*t*t*(1-t)), z=[R[i][0]+nx*g,R[i][1]+ny*g], j=(A+i)%N; let dd=1e9; for(let q=0;q<N;q++) dd=Math.min(dd,Math.hypot(P[q][0]-z[0],P[q][1]-z[1])); mv=Math.max(mv,dd/u); out[j]=z; }
  if(OPT.dbg) console.log('   flip',(n*h).toFixed(1)+'mm','moved',mv.toFixed(2),'dip',k[m].toFixed(3),'turn',e0.toFixed(2),e1.toFixed(2)); if(mv>OPT.fmv) return null;
  const F=fair(out,u,{lam:30}), kf=bend(F,u); let mn=9; F.forEach((p,i)=>{ if(p[0]<xm&&p[1]>y0+(y1-y0)*.22&&p[1]<y0+(y1-y0)*.97) mn=Math.min(mn,kf[i]); }); return mn>k[m]*.5?F:null; }
const len2=P=>P.reduce((s,p,i)=>{const q=P[(i+1)%P.length];return s+Math.hypot(q[0]-p[0],q[1]-p[1]);},0);
/* metal or plastic: how thick the front really is, see-through parts included, and how tall the bridge */
export function kindOf(kind,fr,k){ const w=fr.w*k, b=fr.bridge?fr.bridge.px*k:0; if(kind==='half'&&!(fr.wBot*k>=1.2)) return kind; if(kind==='rimless') return w>=1.5&&(b>3.5&&b<9||w>=2.3)?'plastic':kind; return w>=2.7||b>3.7&&b<9&&w>=1.5?'plastic':'metal'; }
const rimOf=(P,O)=>P.map((p,i)=>{ const n=P.length,a=P[(i+n-2)%n],b=P[(i+2)%n],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1; let nx=(b[1]-a[1])/l,ny=-(b[0]-a[0])/l; const c=centroid(P); if(nx*(p[0]-c[0])+ny*(p[1]-c[1])<0){nx=-nx;ny=-ny;} let t=1e9,m=1e9; for(let j=0;j<O.length;j++){ const q=O[j],r=O[(j+1)%O.length],vx=r[0]-q[0],vy=r[1]-q[1],D=nx*vy-ny*vx; if(Math.abs(D)>1e-9){ const wx=q[0]-p[0],wy=q[1]-p[1],s=(wx*vy-wy*vx)/D,z=(wx*ny-wy*nx)/D; if(s>0&&z>=0&&z<=1&&s<t) t=s; } m=Math.min(m,Math.hypot(q[0]-p[0],q[1]-p[1])); } return t<m*2.5?t:m; });
/* the same cleaning for an outline that came from another reader (mat, plain photo): pts in any unit, rim as shares of the lens width */
export function fairFront(pts, rim, A){ let a=1e9,b=-1e9; for(const p of pts){ a=Math.min(a,p[0]); b=Math.max(b,p[0]); } const w=b-a, S=1000/w, P=pts.map(p=>[p[0]*S,p[1]*S]), F0=fair(P,1000/A), neg=Q=>Q.map(p=>[p[0],-p[1]]), fl=flipNasal(neg(F0),1000/A), F=fl?neg(fl):F0; let R=null;
  if(rim&&rim.length===pts.length){ const n=P.length, ar=P.reduce((s,p,i)=>{const q=P[(i+1)%n];return s+p[0]*q[1]-q[0]*p[1];},0)>0?1:-1, st=Math.max(1,Math.round(n/90)); const O=P.map((p,i)=>{ const c=P[(i+n-st)%n],d=P[(i+st)%n],l=Math.hypot(d[0]-c[0],d[1]-c[1])||1; return [p[0]+ar*(d[1]-c[1])/l*rim[i]*1000,p[1]-ar*(d[0]-c[0])/l*rim[i]*1000]; }); R=rimOf(F,fair(O,1000/A,{lam:OPT.fo})).map(v=>v/1000); }
  return { pts:F.map(p=>[p[0]/S,p[1]/S]), rim:R, flipped:!!fl }; }
/* ---- 9) everything the app needs, from an RGBA photo ---- */
const K_A = .00669, K_B = 1.045, DBL_ADD = .8, W_DEF = 290;   // frame lies ~a few mm above the glass and slightly tilted: measured on 12 photos with ruler sizes
export function measure(rgba, W, H, { turns = true, mode = 'auto' } = {}){
  let g=toGray(rgba,W,H), turn=0, o=trace(g,W,H,turns,mode);
  if(!o.ok&&o.reason==='page'&&turns){ // photo saved sideways
    let b=null; for(const t of [1,3]){ const q=new Float32Array(W*H); for(let y=0;y<H;y++) for(let x=0;x<W;x++){ const X=t===1?H-1-y:y, Y=t===1?x:W-1-x; q[Y*H+X]=g[y*W+x]; } const r=trace(q,H,W,true,mode); if(r.ok){ const up=hingeUp(r); if(!b||up>b.up) b={r,t,q,up}; } }
    if(b){ o=b.r; g=b.q; turn=b.t; const c=new Uint8ClampedArray(rgba.length); for(let y=0;y<H;y++) for(let x=0;x<W;x++){ const X=turn===1?H-1-y:y, Y=turn===1?x:W-1-x, i=(y*W+x)*4,j=(Y*H+X)*4; c[j]=rgba[i];c[j+1]=rgba[i+1];c[j+2]=rgba[i+2];c[j+3]=255; } rgba=c; [W,H]=[H,W]; } }
  if(!o.ok) return o; return dress(o,rgba,g,W,H,turn); }
/* outline + front -> everything the app shows */
function dress(o,rgba,g,W,H,turn){
  const sw=screenWidth(g,W,H,o.page.H), Ws=sw?sw.w:o.seenW||W_DEF, KB=o.apart?1:K_B, k=1/(Ws*K_A*PPM), fr=o.net?netFront(o,1/k):front(o,rgba,W,H); if(!o.net) o.kind=kindOf(o.kind,fr,k);
  // the lines a designer would have drawn: opening and outer edge, both faired
  const Pf=o.net?fr.Pf:fair(o.P,1/k), Po=o.net?Pf:flipNasal(Pf,1/k)||Pf, Oo=o.kind==='rimless'?null:fair(fr.s.P.map((p,i)=>[p[0]+fr.s.nrm[i][0]*fr.s.wd[i],p[1]+fr.s.nrm[i][1]*fr.s.wd[i]]),1/k,{lam:OPT.fo});
  const T=o.F.map(f=>Po.map(([x,y])=>place(f,x,y))), cen=T.map(centroid);
  let e=[cen[0][0]-cen[1][0],cen[0][1]-cen[1][1]]; const el=Math.hypot(...e); e=[e[0]/el,e[1]/el]; const f=[-e[1],e[0]]; // e: left -> right lens
  // both lenses in frame axes, left one mirrored, then averaged point by point (same parameter on both)
  const loc=T.map((P,k)=>P.map(p=>[(k?-1:1)*(p[0]*e[0]+p[1]*e[1]),p[0]*f[0]+p[1]*f[1]])), box=P=>{ let a=1e9,b=-1e9,c=1e9,d=-1e9; for(const [x,y] of P){ if(x<a)a=x;if(x>b)b=x;if(y<c)c=y;if(y>d)d=y; } return [a,b,c,d]; };
  const B=loc.map(box), mean=loc[0].map((p,i)=>[(p[0]-(B[0][0]+B[0][1])/2+loc[1][i][0]-(B[1][0]+B[1][1])/2)/2,(p[1]-(B[0][2]+B[0][3])/2+loc[1][i][1]-(B[1][2]+B[1][3])/2)/2]);
  let P=resample(mean,180); const b=box(P), w=b[1]-b[0], h=(b[3]-b[2])*KB, pts=P.map(([x,y])=>[x-(b[0]+b[1])/2,-(y-(b[2]+b[3])/2)*KB]);
  const gap=B[0][0]+B[1][0], bev={rimless:0,half:.5}[o.kind]??1, A=w*k+bev, Bm=h*k+bev;   // the lens sits ~0.5 mm inside the rim groove on every side
  let corners=0; { const Q=resample(P,120),n=120,t=Q.map((p,i)=>{ const a=Q[(i+n-4)%n],c=Q[(i+4)%n]; let d=Math.atan2(c[1]-p[1],c[0]-p[0])-Math.atan2(p[1]-a[1],p[0]-a[0]); while(d>Math.PI)d-=2*Math.PI; while(d<-Math.PI)d+=2*Math.PI; return Math.abs(d); }); for(let i=0;i<n;i++) if(t[i]>.42&&t[i]>=Math.max(...[-4,-3,-2,-1,1,2,3,4].map(z=>t[(i+z+n)%n]))) corners++; }
  // colour crop of the straightened page for the preview
  const all=T.flat(), bb=box(all), px=(bb[1]-bb[0])*.06, py=(bb[3]-bb[2])*.16, x0=Math.max(0,Math.round(bb[0]-px)), y0=Math.max(0,Math.round(bb[2]-py)), cw=Math.min(RW,Math.round(bb[1]+px))-x0, ch=Math.min(RH,Math.round(bb[3]+py))-y0, img=new Uint8ClampedArray(cw*ch*4);
  for(let y=0;y<ch;y++) for(let x=0;x<cw;x++){ const p=ap(o.page.H,(x+x0)/PPM,(y+y0)/PPM), i=(clamp(Math.round(p[1]),0,H-1)*W+clamp(Math.round(p[0]),0,W-1))*4, j=(y*cw+x)*4; img[j]=rgba[i];img[j+1]=rgba[i+1];img[j+2]=rgba[i+2];img[j+3]=255; }
  const conf=o.r.mean; return { ok:true, pts, corners, A, bOverA:Bm/A, dblOverA:(gap*k-bev+DBL_ADD)/A, kind:o.kind, tint:fr&&fr.tint||null, mount:o.net&&o.kind==='rimless'?{wire:fr.wire,hinge:fr.hinge,rgb:fr.rgb,lum:fr.lum,apart:!!o.apart}:null, front:o.kind==='rimless'?null:{ rim:rimOf(resample(Po,180),Oo).map(v=>v*k/A), w:fr.w*k, wTop:fr.wTop*k, bridge:fr.bridge&&{prof:fr.bridge.prof,mm:fr.bridge.px*k}, ep:fr.ep, rgb:fr.rgb, lum:fr.lum, wire:fr.wire||null, hinge:fr.hinge||null, line:fr.line?fr.line.line.map(([x,y])=>[(x-fr.bx)*k,-(y-fr.by)*k*KB]):null }, rimMM:(o.net?(o.kind==='half'?fr.wTop:fr.w):o.wd.all)*k, by:o.net?'net':'lines', scaleSeen:!!sw, screenW:sw&&!sw.one?sw.w:0, folded:!!o.folded, rot:Math.atan2(e[1],e[0]), conf, cov:o.r.cov, weak:conf<.55||o.r.cov<.8||!!o.faint,
    outlines:T.map(P=>P.map(p=>[p[0]-x0,p[1]-y0])), outer:o.kind==='rimless'?[]:fr.line&&o.kind==='plastic'?[[0,1].flatMap(q=>{ const L=fr.line.line.map(p=>place(o.F[q],p[0],p[1])); return q?L.reverse():L; }).map(z=>[z[0]-x0,z[1]-y0])]:o.F.map(f=>Oo.map(p=>{ const z=place(f,p[0],p[1]); return [z[0]-x0,z[1]-y0]; })), crop:{ w:cw, h:ch, data:img }, page:o.page.q, turn }; }
function hingeUp(o){ let s=0; for(const f of o.F){ let xm=-1e9,y0=1e9,y1=-1e9; for(const [x,y] of o.P){ if(x>xm)xm=x; if(y<y0)y0=y; if(y>y1)y1=y; } let n=0,v=0; for(let y=y0;y<=y1;y+=2) for(let x=xm-16;x<=xm+16;x+=2){ const q=place(f,x,y),i=Math.round(q[1])*RW+Math.round(q[0]); if(o.L.mask[i]){n++;v+=y;} } if(n) s+=(y0+y1)/2-v/n; } return s; }

/* ---- 10) the learned reader (frame-net.js) in front of everything above: page found here, shape read by the network, the line tracer only steps in when the network finds no pair of lenses ---- */
import { netInput, openings, frontLine, rimWidths, wires, hingeAt, apart, notTemple, lensTint, NET } from './frame-net.js';
function netFront(o,u){ // u: page px per real mm
  const Pf=o.kind==='rimless'?pen(o.P,u,...TE.pen):pen(o.P,u), xs=Pf.map(p=>p[0]), ys=Pf.map(p=>p[1]), bx=(Math.min(...xs)+Math.max(...xs))/2, by=(Math.min(...ys)+Math.max(...ys))/2, hw=(Math.max(...xs)-Math.min(...xs))/2, hh=(Math.max(...ys)-Math.min(...ys))/2;
  const rw=rimWidths(o.B,o.F,Pf), line=o.kind==='rimless'?null:frontLine(o.B,o.F,Pf,u,o.kind==='plastic'?.9:.4,rw.wd), med=v=>{ v=v.slice().sort((a,b)=>a-b); return v.length?v[v.length>>1]:0; }, pick=f=>med(rw.wd.filter((_,i)=>!rw.skip[i]&&f(rw.nrm[i])));
  let bridge=null; if(line){ const L=line.line, um=line.um, half=bx-um, nas=pick(n=>n[0]<-.6)||rw.med, lim=Math.max(6,half-hw-nas*.8), mid=L.reduce((b,p,i)=>p[0]>L[b][0]?i:b,0), top=L.slice(0,mid), bot=L.slice(mid).reverse(), yat=(Q,x)=>{ for(let i=1;i<Q.length;i++) if(Q[i][0]>=x){ const t=(x-Q[i-1][0])/(Q[i][0]-Q[i-1][0]||1); return Q[i-1][1]+(Q[i][1]-Q[i-1][1])*Math.max(0,Math.min(1,t)); } return Q[Q.length-1][1]; };
    const prof=[]; for(let k=0;k<=8;k++){ const x=um+lim*k/8; prof.push([lim*k/8/Math.max(1,half-hw),-(yat(top,x)-by)/hh,-(yat(bot,x)-by)/hh]); } bridge={prof,px:L[L.length-1][1]-L[0][1]}; }
  const wire=o.kind!=='plastic'?(o.kind==='rimless'&&o.dark?notTemple(wires(o.B,o.F,Pf,u),o.F,Pf,o.dark):wires(o.B,o.F,Pf,u)).map(w=>w.map(([t,y,r])=>[t,-(y-by)/hh,r/u])):null;
  // colour of the front as a share of the lit page
  const n=NET.W*NET.H, wh=[[],[],[]], c=[[],[],[]], lum=[]; for(let i=0;i<n;i+=1){ const out=o.B[i]<-4&&o.A[i]<-4, inn=o.B[i]>1.5&&o.A[i]<-1.5; if(!out&&!inn||(out&&i%7)) continue; const y=(i/NET.W|0), x=i%NET.W; if(y<8||y>NET.H-9||x<18||x>NET.W-19) continue; const v=[0,1,2].map(q=>o.X[i+q*n]*70+140); (out?wh:c).forEach((l,q)=>l.push(v[q])); }
  const w3=wh.map(med), rgb=c.map((l,q)=>med(l)/(w3[q]||200)).reverse(); for(let i=0;i<c[0].length;i++) lum.push(.3*c[0][i]/(w3[0]||200)+.59*c[1][i]/(w3[1]||200)+.11*c[2][i]/(w3[2]||200)); lum.sort((a,b)=>a-b);
  const hg=o.kind!=='plastic'?hingeAt(o.B,o.F,Pf,u):null, hinge=hg&&{y:-(hg.y-by)/hh,r:hg.r/u}; let tint=lensTint(o.A,o.X,o.F,Pf,w3); if(tint.some(t=>!t)||.3*tint[3][0]+.59*tint[3][1]+.11*tint[3][2]>.8&&.3*tint[0][0]+.59*tint[0][1]+.11*tint[0][2]>.72) tint=null;   // bottom .. top fades come through row by row
  return { Pf, bx, by, line, wire, hinge, tint, bridge, ep:null, rgb, lum:lum.length?[.2,.5,.8].map(t=>lum[lum.length*t|0]):[0,0,0], w:rw.med, wTop:pick(n=>n[1]<-.6)||rw.med, wBot:pick(n=>n[1]>.6), s:{ P:Pf, nrm:rw.nrm, wd:rw.wd } }; }
/* a lens edge bends outwards all the way round. A dent shallower than ~0.35 mm is reading noise (glare, end piece, shadow) and is taken out;
   from there to 0.9 mm it fades in, deeper ones are the frame's real design and stay as they are */
export function calm(P,u){ const n=P.length, cr=(o,a,b)=>(P[a][0]-P[o][0])*(P[b][1]-P[o][1])-(P[a][1]-P[o][1])*(P[b][0]-P[o][0]), ord=P.map((_,i)=>i).sort((a,b)=>P[a][0]-P[b][0]||P[a][1]-P[b][1]), half=l=>{ const h=[]; for(const p of l){ while(h.length>1&&cr(h[h.length-2],h[h.length-1],p)<=0) h.pop(); h.push(p); } h.pop(); return h; };
  const id=[...new Set([...half(ord),...half(ord.slice().reverse())])].sort((a,b)=>a-b), Q=P.map(p=>p.slice()); let hit=false;
  id.forEach((a,k)=>{ const b=id[(k+1)%id.length], m=(b-a+n)%n; if(m<3) return; const A=P[a],B=P[b],l=Math.hypot(B[0]-A[0],B[1]-A[1])||1, nx=-(B[1]-A[1])/l, ny=(B[0]-A[0])/l, d=[]; for(let j=1;j<m;j++){ const p=P[(a+j)%n]; d.push((p[0]-A[0])*nx+(p[1]-A[1])*ny); } const mx=Math.max(...d.map(Math.abs))/u; if(mx<.03) return; const t=Math.max(0,Math.min(1,(mx-.35)/.55)), keep=t*t*(3-2*t); if(keep>=1) return; hit=true; d.forEach((v,j)=>{ const i=(a+j+1)%n; Q[i][0]-=nx*v*(1-keep); Q[i][1]-=ny*v*(1-keep); }); });
  return hit?fair(Q,u,{lam:OPT.nl}):P; }
/* rimless: where a mount, pad arm or folded temple crosses the edge the network guesses. Such places get no say: the curve is carried over them by what both lenses show clearly */
export function seenOnly(r,dark){ const {F,r:RR}=r.rays, N=RR[0].length, M=[],W=[]; const pt=(i,v)=>{ const t=i/N*2*Math.PI; return [v*Math.cos(t),v*Math.sin(t)]; }, near=(f,i,v)=>{ let run=0,top=0,n=0; for(let o=-10;o<=12;o++){ const q=place(f,...pt(i,v+o)); if(dark(q[0],q[1])){ if(!run) n++; run++; top=Math.max(top,run); } else run=0; } return top>5||n>1; };   // the edge itself is one thin dark line; anything thicker, or a second line, is hardware
  const ok=RR.map((v,k)=>{ const h=v.map((z,i)=>!near(F[k],i,z)); return h.map((z,i)=>z&&h[(i+1)%N]&&h[(i+N-1)%N]&&h[(i+2)%N]&&h[(i+N-2)%N]); });
  const gap=i=>{ const v=[]; for(let k=1;k<N/3&&v.length<14;k++) for(const z of [(i+k)%N,(i+N-k)%N]) if(ok[0][z]&&ok[1][z]) v.push(RR[0][z]-RR[1][z]); v.sort((x,y)=>x-y); return v.length?Math.max(-7,Math.min(7,v[v.length>>1])):0; };   // how much the two lenses differ around here (perspective)
  for(let i=0;i<N;i++){ const p=ok[0][i],q=ok[1][i], dl=p!==q?gap(i):0, a=RR[0][i]-(p&&!q?dl/2:0),b=RR[1][i]+(q&&!p?dl/2:0); let v=(a+b)/2,w=.002; if(p&&q){ if(Math.abs(a-b)<7) w=1; else { v=Math.min(a,b); w=.05; } } else if(p){ v=a; w=.5; } else if(q){ v=b; w=.5; } M.push(pt(i,v)); W.push(w); }
  if(W.filter(w=>w>=.5).length<N*.4) return uncover(r.P,r.F,dark,7.8);
  // one wrong reading must not bend the line: points far from a first smooth curve lose their say
  let Q=smoothClosed(M,W,60,10); for(let it=0;it<2;it++){ const w2=W.map((w,i)=>{ const d=Math.hypot(Q[i][0]-M[i][0],Q[i][1]-M[i][1]); return w<.01?w:w/(1+(d/2.5)**4); }); Q=smoothClosed(M,w2,it?8:30,10); } return Q; }
/* a dent where something dark (folded temple, mount, pad) lies over the edge is not the lens: bridge it with the curve its two sides point to. A dent over the plain page is the design and stays */
export function uncover(P0,F,dark,u){ let P=resample(P0,240); const n=P.length, cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  const ord=P.map((_,i)=>i).sort((a,b)=>P[a][0]-P[b][0]||P[a][1]-P[b][1]), half=l=>{ const h=[]; for(const p of l){ while(h.length>1&&cr(P[h[h.length-2]],P[h[h.length-1]],P[p])<=0) h.pop(); h.push(p); } h.pop(); return h; }, id=[...new Set([...half(ord),...half(ord.slice().reverse())])].sort((a,b)=>a-b), Q=P.map(p=>p.slice());
  id.forEach((a,k)=>{ const b=id[(k+1)%id.length], m=(b-a+n)%n; if(m<3) return; const A=P[a],B=P[b],l=Math.hypot(B[0]-A[0],B[1]-A[1])||1,nx=-(B[1]-A[1])/l,ny=(B[0]-A[0])/l; let mx=0,hit=0; for(let j=1;j<m;j++){ const p=P[(a+j)%n], d=(p[0]-A[0])*nx+(p[1]-A[1])*ny; mx=Math.max(mx,Math.abs(d)); let h=false; for(const f of F) for(let t=-.6;t<=1.01&&!h;t+=.2){ const q=place(f,p[0]-nx*d*t,p[1]-ny*d*t); h=dark(q[0],q[1]); } if(h) hit++; }
    if(mx<.3*u||hit<Math.max(2,m*.12)) return;
    // both visible sides carried on: a flat bow over the gap, never outside where the two tangents meet
    const back=(i,d)=>P[(i+d*5+2*n)%n], a0=back(a,-1), b0=back(b,1), ax=A[0]-a0[0],ay=A[1]-a0[1],bx=B[0]-b0[0],by=B[1]-b0[1],D=ax*by-ay*bx; let C=[(A[0]+B[0])/2,(A[1]+B[1])/2]; if(Math.abs(D)>1e-6){ const t=((B[0]-A[0])*by-(B[1]-A[1])*bx)/D, s=((B[0]-A[0])*ay-(B[1]-A[1])*ax)/D; if(t>0&&s>0){ const X=[A[0]+ax*t,A[1]+ay*t], h=Math.abs((X[0]-A[0])*nx+(X[1]-A[1])*ny), k=Math.min(1,l*.16/Math.max(1e-6,h)); C=[C[0]+(X[0]-C[0])*k,C[1]+(X[1]-C[1])*k]; } }
    for(let j=1;j<m;j++){ const t=j/m; Q[(a+j)%n]=[A[0]*(1-t)**2+C[0]*2*t*(1-t)+B[0]*t*t,A[1]*(1-t)**2+C[1]*2*t*(1-t)+B[1]*t*t]; } });
  return Q; }
/* rimless: the edge itself, not the network's guess of it. Around the guess, in a band of ~1.7 mm, the thin line that closes best is followed on both lenses together (their slightly different
   perspective is taken up by an affine each): glare, inner reflections and mounts show on one lens or at one place only, the real edge shows on both. Corners stay as sharp as they are cut */
/* where neither lens shows a line (glare on a corner, a mount), the shortest way would cut the corner off: there the guess keeps its shape and is only moved to meet the seen line at both ends */
function hidden(P,seen,G0,Fg,F){ const n=P.length, e=seen(P).map(v=>Math.max(...v)), dim=e.map((_,i)=>[-1,0,1].reduce((s,k)=>s+e[(i+k+n)%n],0)/3<TE.dim);
  // the guess in the new lens axes (right lens)
  const f=F[0],D=f.ex[0]*f.ey[1]-f.ey[0]*f.ex[1], G=G0.map(p=>{ const q=place(Fg[0],p[0],p[1]),x=q[0]-f.ox,y=q[1]-f.oy; return [(x*f.ey[1]-y*f.ey[0])/D,(y*f.ex[0]-x*f.ex[1])/D]; }), m=G.length;
  const near=p=>{ let b=1e9,k=0; G.forEach((g,i)=>{ const d=(g[0]-p[0])**2+(g[1]-p[1])**2; if(d<b){b=d;k=i;} }); return k; }, out=P.map(p=>p.slice()), dir=(()=>{ const a=near(P[0]),b=near(P[n>>3]); return ((b-a+m)%m)<m/2?1:-1; })();
  for(let i=0;i<n;i++) if(!dim[i]&&dim[(i+1)%n]){ let w=1; while(w<n&&dim[(i+w)%n]) w++; if(w<TE.run||w>n*.3) continue; const A=P[i],e2=(i+w)%n,B=P[e2],a=near(A),b=near(B),c=((b-a)*dir+m*2)%m; if(c>m*.4||c<2) continue; const ga=G[a],gb=G[b];
    for(let k=1;k<w;k++){ const t=k/w,z=a+dir*c*t,z0=Math.floor(z),h=z-z0,p=G[((z0%m)+m)%m],q=G[(((z0+1)%m)+m)%m]; out[(i+k)%n]=[p[0]+(q[0]-p[0])*h+(A[0]-ga[0])*(1-t)+(B[0]-gb[0])*t,p[1]+(q[1]-p[1])*h+(A[1]-ga[1])*(1-t)+(B[1]-gb[1])*t]; } }
  return smoothClosed(out,new Float64Array(n).fill(1),.6,4); }
export const TE={sets:[[14,.55],[14,.9],[10,.55]],out:.0006,near:.0012,na:240,nu:230,dim:.3,run:5,ok:.3,pen:[6,8]};
export function trueEdge(r,P0,g,W,H,beat=()=>{}){
  const L=lineMaps(rectify(g,W,H,r.page.H),RW,RH), q=.78, NA=TE.na, us=logs(60,300,TE.nu), start=resample(P0,240); let best=null;
  const centre=(P,F)=>{ const c=centroid(P); return [P.map(p=>[p[0]-c[0],p[1]-c[1]]),F.map(f=>{ const p=place(f,c[0],c[1]); return {...f,ox:p[0],oy:p[1]}; })]; };
  const first=r.F.map(f=>icp(L,RW,RH,f,start,[10,8,6,4,3]));
  for(const [wide,both] of TE.sets){ beat('edge'); let P=start, F=first, cov=0;   // a thick edge shows two lines side by side: a few ways to follow them, the one that stays on a seen line all the way round wins
    for(let it=0;it<3;it++){ const band=Math.min(wide,[14,9,6][it]); if(it) F=F.map(f=>icp(L,RW,RH,f,P,[6,4,3,2])); [P,F]=centre(P,F);
      const rr=new Float32Array(NA); for(let a=0;a<NA;a++){ const t=a/NA*2*Math.PI,cx=Math.cos(t),cy=Math.sin(t); for(let i=0;i<P.length;i++){ const x1=P[i][0],y1=P[i][1]/q,z=P[(i+1)%P.length],x2=z[0],y2=z[1]/q,s1=x1*cy-y1*cx,s2=x2*cy-y2*cx; if(s1*s2<=0&&s1!==s2){ const f=s1/(s1-s2),v=(x1+(x2-x1)*f)*cx+(y1+(y2-y1)*f)*cy; if(v>rr[a]) rr[a]=v; } } }
      const [a,b]=ringEvidence(L,RW,RH,F,NA,us,q), E=new Float32Array(a.length); for(let i=0;i<a.length;i+=ND){ if(a[i]<-5||b[i]<-5){ const z=a[i]<-5?b:a; for(let d=0;d<ND;d++) E[i+d]=z[i+d]; continue; } for(let d=0;d<ND;d++){ const x=Math.max(0,a[i+d]),y=Math.max(0,b[i+d]); E[i+d]=(x+y)/2*(1-both)+Math.sqrt(x*y)*both; } }
      const pr=new Float32Array(NA*us.length); for(let t=0;t<NA;t++) for(let j=0;j<us.length;j++){ const d=us[j]-rr[t]; pr[t*us.length+j]=Math.abs(d)>band?-3:d*TE.out*4-Math.abs(d)*TE.near*4; }
      const o=closedLoop([E],NA,us,q,{km:9,pk:.003,pc:.02,pv:1,prior:pr,e0:.25}); P=loopPts(o); cov=o.cov; }
    P=polish(L,RW,RH,F,P).P;
    const seen=Q=>{ const n=Q.length; return Q.map((p,i)=>{ const A=Q[(i+n-1)%n],B=Q[(i+1)%n]; return F.map(f=>{ const c=place(f,p[0],p[1]),x=(B[0]-A[0])*f.ex[0]+(B[1]-A[1])*f.ey[0],y=(B[0]-A[0])*f.ex[1]+(B[1]-A[1])*f.ey[1]; return Math.max(0,sampD(L,RW,RH,f,0,0,c[0],c[1],dsg(Math.atan2(y,x)))); }); }); }, score=e=>e.reduce((t,v)=>t+Math.sqrt(v[0]*v[1]),0)/e.length;
    P=hidden(resample(P,240),seen,start,r.F,F); const sc=score(seen(resample(P,240)));
    if(!best||sc>best.sc) best={F,P,cov,sc}; if(sc>.76) break; }   // a clear photo needs only one
  return best; }
/* rimless: the network knows where the lens is but rounds its corners by up to half a millimetre. The photo itself is sharper: along the normal of every point look for the step
   from the lens edge to the lit page, on both lenses; points hidden by hardware, pads or glare keep their neighbours' correction */
export function snapEdge(P0,F,h,g,W,H,u,dark){ const P=fair(P0,u,{lam:4}), n=P.length, c=centroid(P), S=(f,x,y)=>{ const q=place(f,x,y),p=ap(h,q[0]/PPM,q[1]/PPM),X=clamp(p[0],0,W-1.001),Y=clamp(p[1],0,H-1.001),a=X|0,b=Y|0,s=X-a,t=Y-b,i=b*W+a; return (g[i]*(1-s)+g[i+1]*s)*(1-t)+(g[i+W]*(1-s)+g[i+W+1]*s)*t; };
  const nr=P.map((p,i)=>{ const a=P[(i+n-2)%n],b=P[(i+2)%n],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1; let x=(b[1]-a[1])/l,y=-(b[0]-a[0])/l; return x*(p[0]-c[0])+y*(p[1]-c[1])<0?[-x,-y]:[x,y]; });
  const shy=(f,i)=>{ if(!dark) return false; let run=0,top=0,n=0; for(let o=-9;o<=11;o++){ const q=place(f,P[i][0]+nr[i][0]*o,P[i][1]+nr[i][1]*o); if(dark(q[0],q[1])){ if(!run) n++; run++; top=Math.max(top,run); } else run=0; } return top>5||n>1; };   // a thick dark thing crosses here: its edges are not the lens's
  const look=(f,i)=>{ if(shy(f,i)) return null; let bv=0,bo=null; const L=[]; for(let o=-8;o<=10;o+=.25) L.push(S(f,P[i][0]+nr[i][0]*o,P[i][1]+nr[i][1]*o)); for(let k=8;k<L.length-9;k++){ const v=(L[k+5]+L[k+7])/2-(L[k-5]+L[k-3])/2; if(v>bv){ bv=v; bo=-8+k*.25; } } return bv>18?bo:null; };
  const raw=P.map((_,i)=>{ const v=F.map(f=>look(f,i)); if(v[0]===null||v[1]===null) return v[0]??v[1]; return Math.abs(v[0]-v[1])<2.5?(v[0]+v[1])/2:null; });
  const mid=raw.map((v,i)=>{ if(v===null) return null; const w=[]; for(let k=-4;k<=4;k++){ const z=raw[(i+k+n)%n]; if(z!==null) w.push(z); } w.sort((a,b)=>a-b); return w.length>=4&&Math.abs(v-w[w.length>>1])<1.2?v:null; }); if(mid.filter(v=>v!==null).length<n*.45) return P0;
  const Q=P.map((p,i)=>mid[i]===null?null:[p[0]+nr[i][0]*mid[i],p[1]+nr[i][1]*mid[i]]), out=Q.slice();
  for(let i=0;i<n;i++) if(Q[i]&&!Q[(i+1)%n]){ let m=1; while(!Q[(i+m)%n]) m++; const e=(i+m)%n, A=Q[i],B=Q[e], back=(k,d)=>{ for(let z=6;z>2;z--){ const q=Q[(k+d*z+2*n)%n]; if(q) return q; } return null; }, a0=back(i,-1), b0=back(e,1); let C=null;
    // a corner often sits right under the arm that is screwed on it: carry both visible sides on until they meet
    if(a0&&b0&&m<14){ const ax=A[0]-a0[0],ay=A[1]-a0[1],bx=B[0]-b0[0],by=B[1]-b0[1],d=ax*by-ay*bx; if(Math.abs(d)>1e-6){ const t=((B[0]-A[0])*by-(B[1]-A[1])*bx)/d, s2=((B[0]-A[0])*ay-(B[1]-A[1])*ax)/d; if(t>0&&s2>0){ const X=[A[0]+ax*t,A[1]+ay*t], o=(i+(m>>1))%n, far=(X[0]-P[o][0])*nr[o][0]+(X[1]-P[o][1])*nr[o][1]; if(far<1.6*u&&far>-.5*u) C=X; } } }
    for(let k=1;k<m;k++){ const t=k/m, z=(i+k)%n; if(C){ const w=1.6, a=(1-t)*(1-t), b=2*t*(1-t)*w, c2=t*t, q=a+b+c2; out[z]=[(A[0]*a+C[0]*b+B[0]*c2)/q,(A[1]*a+C[1]*b+B[1]*c2)/q]; } else { const v=mid[i]*(1-t)+mid[e]*t; out[z]=[P[z][0]+nr[z][0]*v,P[z][1]+nr[z][1]*v]; } } }
  return out; }
/* the line as it would be cut: few true corners (weak bumps are the reading's, not the frame's), no dents, and the bending swells and fades evenly in between */
export const pen=(P,u,nl=OPT.nl,ns=OPT.ns)=>fair(calm(fair(P,u,{lam:nl}),u),u,{lam:ns,even:.1,its:6,sig:.2});
export async function measureNet(rgba,W,H,o,run,beat=()=>{}){
  const mode=o&&o.mode||'auto', KIND=['plastic','metal','half','rimless'];
  const look=async(px,g,W,H,tilt)=>{ const all=findPages(g,W,H).pages; beat('page'); let pages=all.filter(okPage); if(!pages.length&&tilt) pages=findTilted(g,W,H,beat); if(!pages.length) pages=all.filter(p=>p.J>.65&&p.per[0]>.75).slice(0,1); let best=null;
    for(const p of pages.slice(0,3)){ const X=netInput(px,W,H,p.H), {A,B,K}=await run(X), q=openings(A,mode==='rimless'||mode!=='rim'&&K[3]>Math.max(K[0],K[1],K[2])); if(!q) continue; let s=0; for(let i=0;i<A.length;i+=5) if(A[i]>0) s+=Math.min(4,A[i]); const sc=s/(1+q.dis/6); if(!best||sc>best.sc) best={ok:true,net:true,page:p,X,A,B,K,...q,sc}; }
    return best||(pages.length?{ok:false,reason:'frame'}:{ok:false,reason:'page'}); };
  let g=toGray(rgba,W,H), turn=0, r=await look(rgba,g,W,H,true);
  if(!r.ok&&r.reason==='page'&&(!o||o.turns!==false)){ let b=null; for(const t of [1,3]){ const c=new Uint8ClampedArray(rgba.length); for(let y=0;y<H;y++) for(let x=0;x<W;x++){ const X=t===1?H-1-y:y, Y=t===1?x:W-1-x, i=(y*W+x)*4,j=(Y*H+X)*4; c[j]=rgba[i];c[j+1]=rgba[i+1];c[j+2]=rgba[i+2];c[j+3]=255; } const q=toGray(c,H,W), z=await look(c,q,H,W,false); if(z.ok){ // the bridge sits in the upper half of the lenses
        const f=z.F, m=[(f[0].ox+f[1].ox)/2,(f[0].oy+f[1].oy)/2]; let up=0; for(let v=-150;v<=150;v+=3){ const X=Math.round((m[0]+f[0].ey[0]*v-1-NET.X0)/3), Y=Math.round((m[1]+f[0].ey[1]*v-1)/3); if(X>=0&&Y>=0&&X<NET.W&&Y<NET.H&&z.B[Y*NET.W+X]>0) up-=v; } if(!b||up>b.up) b={z,t,c,q,up}; } }
    if(b){ r=b.z; rgba=b.c; g=b.q; turn=b.t; [W,H]=[H,W]; } }
  if(!r.ok) return r;
  let bi=0,bv=-1e9; KIND.forEach((n,i)=>{ if(mode==='rim'&&n==='rimless'||mode==='rimless'&&n!=='rimless') return; if(r.K[i]>bv){ bv=r.K[i]; bi=i; } }); r.kind=KIND[bi]; if(mode==='auto'&&(r.kind==='metal'||r.kind==='plastic')&&apart(r.B,r.F,r.P)){ r.kind='rimless'; r.apart=true; }
  if(r.kind==='rimless'&&!(o&&o.raw)) { const S=(x,y)=>{ const p=ap(r.page.H,x/PPM,y/PPM); return g[clamp(Math.round(p[1]),0,H-1)*W+clamp(Math.round(p[0]),0,W-1)]; }, lit=(()=>{ const v=[]; for(let y=40;y<RH-40;y+=23) for(let x=40;x<RW-40;x+=23) v.push(S(x,y)); v.sort((a,b)=>a-b); return v[v.length*.6|0]; })(); r.dark=(x,y)=>S(x,y)<lit*.66; const Q=seenOnly(r,r.dark); r.P=uncover(snapEdge(Q,r.F,r.page.H,g,W,H,7.8,r.dark),r.F,r.dark,7.8); const t=trueEdge(r,r.P,g,W,H,beat); if(t.sc>TE.ok){ r.F=t.F; r.P=t.P; } else r.faint=true;
    { const xs=r.P.map(p=>p[0]),ys=r.P.map(p=>p[1]),hw=(Math.max(...xs)-Math.min(...xs))/2,hh=(Math.max(...ys)-Math.min(...ys))/2; let n=0,k=0; for(const f of r.F) for(let y=-.6;y<=.6;y+=.05) for(let x=-.45;x<=.45;x+=.05){ const q=place(f,x*hw,y*hh); k++; if(r.dark(q[0],q[1])) n++; } r.folded=n/k>.035; } }
  r.r={mean:Math.max(.3,1-r.dis/12),cov:1}; r.seenW=o&&o.screenW||0; return dress(r,rgba,g,W,H,turn); }
