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
const ap=(H,x,y)=>{ const d=H[6]*x+H[7]*y+1; return [(H[0]*x+H[1]*y+H[2])/d,(H[3]*x+H[4]*y+H[5])/d]; };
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
  return {pages:uniq,peaks:pk,all:res};
}

/* ---- 2) flat, straightened view of the page ---- */
export function rectify(g,W,H,Hm,x0=0,y0=0,w=RW,h=RH,ppm=PPM){ const o=new Float32Array(w*h); for(let y=0;y<h;y++) for(let x=0;x<w;x++){ const p=ap(Hm,(x+x0)/ppm,(y+y0)/ppm); const v=bil(g,W,H,clamp(p[0],0,W-1.01),clamp(p[1],0,H-1.01)); o[y*w+x]=v; } return o; }

/* ---- 3) line evidence in 16 directions (a lens edge = a long thin line, dark or bright) ---- */
export const OPT={mr:3,md:6,pv:1.3,br:18,rs:2.5,rh:6,brim:0,gap:9,lm:.72,inn:1,i0:5,i1:44,ic:.93,im:.85,is:14,bl:44,bk:.012,bx:.2};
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

/* where the lit screen ends (black bezel), in page mm: gives the real size whatever zoom the PDF is shown at */
export function screenWidth(g,W,H,Hm){ const side=sg=>{ const v=[]; for(let y=4;y<=174;y+=4){ const pr=[]; for(let d=-8;d<=60;d+=.5){ const p=ap(Hm,sg<0?-16-d:281+d,y); pr.push(bil(g,W,H,p[0],p[1])); }
    let hit=null; for(let i=6;i<pr.length-6;i++){ let a=0,b=0; for(let k=1;k<=5;k++){ a+=pr[i-k]; b+=pr[i+k]; } a/=5;b/=5; if(!(a===a&&b===b)) break; if(b<a*.5&&a-b>35&&pr[i-6]>a*.6){ let m=i,ms=0; for(let j=i-3;j<=i+6;j++){ const q=pr[j-1]-pr[j+1]; if(q>ms){ms=q;m=j;} } hit=-8+m*.5; break; } } if(hit!==null) v.push(hit); }
    v.sort((a,b)=>a-b); if(v.length<9) return null; const m=v[v.length>>1]; return {m,n:v.filter(x=>Math.abs(x-m)<2).length}; };
  let l=side(-1),r=side(1); if(l&&l.n<8) l=null; if(r&&r.n<8) r=null; if(!l||!r){ const o=l||r; return o?{w:297+2*o.m,one:1}:null; } return l&&r&&l.n>7&&r.n>7?{w:297+l.m+r.m,l:l.m,r:r.m,nl:l.n,nr:r.n}:null; }

/* ---- 8) photo -> outline ---- */
const okPage=p=>p.J>.8&&p.min>.6;
function findTilted(g,W,H){ for(const dg of [4,-4,8,-8]){ const c=Math.cos(dg*Math.PI/180),s=Math.sin(dg*Math.PI/180),r=new Float32Array(W*H),X=W/2,Y=H/2; // phone held a little twisted
    for(let y=0;y<H;y++) for(let x=0;x<W;x++){ const u=X+c*(x-X)-s*(y-Y),v=Y+s*(x-X)+c*(y-Y); const q=bil(g,W,H,u,v); r[y*W+x]=q===q?q:0; }
    const P=findPages(r,W,H,2).pages.filter(okPage); if(P.length) return P.map(p=>{ const q=p.q.map(([x,y])=>[X+c*(x-X)-s*(y-Y),Y+s*(x-X)+c*(y-Y)]); return {...p,q,H:homography([[0,0],[PAGE.W,0],[PAGE.W,PAGE.H],[0,PAGE.H]],q)}; }); }
  return []; }
export function rimWidth(r,w,h,F,P0,lit){ const P=resample(P0,120),n=P.length, out=[]; // how thick the dark band outside the opening is, px (4 px = 1 page mm)
  for(let i=0;i<n;i++){ const a=P[(i+n-2)%n],b=P[(i+2)%n],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1,nx=(b[1]-a[1])/l,ny=-(b[0]-a[0])/l; let s=[]; for(const f of F){ let d=0,br=0,last=0; for(let o=-2;o<70;o++){ const p=place(f,P[i][0]+nx*o,P[i][1]+ny*o); const v=samp(r,w,h,p[0],p[1])/lit; if(v<.72&&!(br>=3&&o>17)){ last=o; br=0; } else if(o>2&&++br>=OPT.gap) break; } s.push(Math.max(0,last+1)); } out.push([P[i][1],Math.min(...s)]); }
  const med=v=>{ v=v.map(x=>x[1]).sort((a,b)=>a-b); return v[v.length>>1]||0; }, y=out.map(o=>o[0]), y0=Math.min(...y),y1=Math.max(...y),m=(y0+y1)/2; return {all:med(out),top:med(out.filter(o=>o[0]<y0+(y1-y0)*.25)),bot:med(out.filter(o=>o[0]>y1-(y1-y0)*.25))}; }
export function traceRect(L,b0){ const ax=mirrorAxis(L,RW,RH), b=b0||locate(L,RW,RH,ax); return {L,ax,b}; }
function finish(o){ const L=o.L, fi=fine(L,RW,RH,frames(o.ax,o.b.d,o.b.y),o.b); const base=fi.r; let inner=0; if(OPT.inn){ const q=innerLoop(L,RW,RH,fi.F,fi.P); if(OPT.dbg) console.log('   inner',q.gap.toFixed(1),q.spread.toFixed(1),q.r.mean.toFixed(2),q.r.cov.toFixed(2),'vs',base.mean.toFixed(2),base.cov.toFixed(2)); if(q.r.cov>OPT.ic&&q.r.mean>base.mean*OPT.im&&q.spread<OPT.is){ fi.F=q.F; fi.P=q.P; fi.r=q.r; inner=q.gap; } } let po=polish(L,RW,RH,fi.F,fi.P); fi.F=fi.F.map(f=>icp(L,RW,RH,f,po.P)); po=polish(L,RW,RH,fi.F,po.P); return {F:fi.F,P:po.P,conf:po.conf,r:fi.r,ax:o.ax,L,inner}; }
export function trace(g,W,H,tilt=true,mode='auto'){ let pages=findPages(g,W,H).pages.filter(okPage); if(!pages.length&&tilt) pages=findTilted(g,W,H); if(!pages.length) return {ok:false,reason:'page'};
  const pre=pages.map(p=>{ const r=rectify(g,W,H,p.H), m=erodeDark(null,r,null,RW,RH); let n=0; for(let i=0;i<m.length;i++) n+=m[i]; return {p,r,n}; }).sort((a,b)=>b.n-a.n);
  const run=mk=>{ let best=null; for(const c of pre){ if(best&&c.n<pre[0].n*.25&&pre[0].n>3000) break; if(c.n<600&&pre[0].n>3000) continue; const t=traceRect(mk(c.r)); if(!best||t.b.gain>best.t.b.gain) best={...c,t}; } if(!best) return null; if(OPT.dbg) console.log('   locate mean',best.t.b.mean.toFixed(2),best.t.b.cov.toFixed(2)); if(best.t.L.signed&&mode==='auto'&&best.t.b.mean<OPT.lm) return null; const o=finish(best.t), so=[]; for(let i=3000;i<best.r.length;i+=211) so.push(best.r[i]); so.sort((a,b)=>a-b); const wd=rimWidth(best.r,RW,RH,o.F,o.P,so[Math.floor(so.length*.8)]); return {ok:true,page:best.p,rect:best.r,...o,wd,n:best.n}; };
  const none={ok:false,reason:'frame'}, kind=o=>o.wd.top>=8&&o.wd.bot<=6?'half':o.wd.all<=6?'rimless':o.wd.all<19?'metal':'plastic';
  const mix=()=>{ const o=run(r=>{ const a=rimMaps(r,RW,RH), b=lineMaps(r,RW,RH); return {...a,line:b.maps,mask0:b.mask}; }); if(o) o.kind=o.wd.top>=8&&o.wd.bot<=7?'half':o.wd.all<=6?(o.inner>8?'plastic':'half'):o.wd.all<19?'metal':'plastic'; return o; };
  const less=()=>{ const o=run(r=>lineMaps(r,RW,RH)); return o?{...o,kind:o.inner>5?(o.inner<17?'metal':'plastic'):'rimless'}:none; };
  if(mode==='rimless') return less();
  let o=run(r=>rimMaps(r,RW,RH)); if(!o){ if(mode!=='auto') return none; if(pre[0].n>30000){ const q=mix(); if(q&&q.r.mean>=.85&&q.r.cov>.95) return q; const z=less(); return q&&(!z.ok||q.r.mean>z.r.mean+.05)?q:z; } return less(); } o.kind=kind(o);
  const sure=o.r.mean>.85&&o.r.cov>.95;       // a rim (or a thick dark lens edge) goes all the way round; a clear lens edge does not
  if(!sure&&pre[0].n>30000){ const q=mix(); if(q&&q.r.mean>o.r.mean) return q; }
  if(!sure){ const q=less(); if(q.ok&&(o.kind==='rimless'||q.r.mean>o.r.mean+.04)&&(mode==='auto'||q.r.mean>o.r.mean+.04)) return q; }
  if(o.kind==='half'||o.kind==='rimless'){ OPT.brim=1; const po=polish(o.L,RW,RH,o.F,o.P); OPT.brim=0; o.P=po.P; o.conf=po.conf; }
  if(o.kind==='rimless'&&mode==='rim') o.kind='metal';
  if(o.kind==='rimless'){ const n=o.P.length, d=o.wd.all-.5; o.P=o.P.map((p,i)=>{ const a=o.P[(i+n-2)%n],b=o.P[(i+2)%n],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1; return [p[0]+(b[1]-a[1])/l*d,p[1]-(b[0]-a[0])/l*d]; }); }   // no rim: the lens ends at the outer side of its dark edge
  return o; }

/* ---- 9) everything the app needs, from an RGBA photo ---- */
const K_A = .00669, K_B = 1.045, DBL_ADD = .8, W_DEF = 290;   // frame lies ~a few mm above the glass and slightly tilted: measured on 12 photos with ruler sizes
export function measure(rgba, W, H, { turns = true, mode = 'auto' } = {}){
  let g=toGray(rgba,W,H), turn=0, o=trace(g,W,H,turns,mode);
  if(!o.ok&&o.reason==='page'&&turns){ // photo saved sideways
    let b=null; for(const t of [1,3]){ const q=new Float32Array(W*H); for(let y=0;y<H;y++) for(let x=0;x<W;x++){ const X=t===1?H-1-y:y, Y=t===1?x:W-1-x; q[Y*H+X]=g[y*W+x]; } const r=trace(q,H,W,true,mode); if(r.ok){ const up=hingeUp(r); if(!b||up>b.up) b={r,t,q,up}; } }
    if(b){ o=b.r; g=b.q; turn=b.t; const c=new Uint8ClampedArray(rgba.length); for(let y=0;y<H;y++) for(let x=0;x<W;x++){ const X=turn===1?H-1-y:y, Y=turn===1?x:W-1-x, i=(y*W+x)*4,j=(Y*H+X)*4; c[j]=rgba[i];c[j+1]=rgba[i+1];c[j+2]=rgba[i+2];c[j+3]=255; } rgba=c; [W,H]=[H,W]; } }
  if(!o.ok) return o;
  const T=o.F.map(f=>o.P.map(([x,y])=>place(f,x,y))), cx=P=>P.reduce((s,p)=>s+p[0],0)/P.length, cen=T.map(centroid);
  let e=[cen[0][0]-cen[1][0],cen[0][1]-cen[1][1]]; const el=Math.hypot(...e); e=[e[0]/el,e[1]/el]; const f=[-e[1],e[0]]; // e: left -> right lens
  // both lenses in frame axes, left one mirrored, then averaged point by point (same parameter on both)
  const loc=T.map((P,k)=>P.map(p=>[(k?-1:1)*(p[0]*e[0]+p[1]*e[1]),p[0]*f[0]+p[1]*f[1]])), box=P=>{ let a=1e9,b=-1e9,c=1e9,d=-1e9; for(const [x,y] of P){ if(x<a)a=x;if(x>b)b=x;if(y<c)c=y;if(y>d)d=y; } return [a,b,c,d]; };
  const B=loc.map(box), mean=loc[0].map((p,i)=>[(p[0]-(B[0][0]+B[0][1])/2+loc[1][i][0]-(B[1][0]+B[1][1])/2)/2,(p[1]-(B[0][2]+B[0][3])/2+loc[1][i][1]-(B[1][2]+B[1][3])/2)/2]);
  let P=resample(mean,180); const b=box(P), w=b[1]-b[0], h=(b[3]-b[2])*K_B, pts=P.map(([x,y])=>[x-(b[0]+b[1])/2,-(y-(b[2]+b[3])/2)*K_B]);
  const gap=B[0][0]+B[1][0], sw=screenWidth(g,W,H,o.page.H), Ws=sw?sw.w:W_DEF, k=1/(Ws*K_A*PPM), bev={rimless:0,half:.5}[o.kind]??1, A=w*k+bev, Bm=h*k+bev;   // the lens sits ~0.5 mm inside the rim groove on every side
  let corners=0; { const Q=resample(P,120),n=120,t=Q.map((p,i)=>{ const a=Q[(i+n-4)%n],c=Q[(i+4)%n]; let d=Math.atan2(c[1]-p[1],c[0]-p[0])-Math.atan2(p[1]-a[1],p[0]-a[0]); while(d>Math.PI)d-=2*Math.PI; while(d<-Math.PI)d+=2*Math.PI; return Math.abs(d); }); for(let i=0;i<n;i++) if(t[i]>.42&&t[i]>=Math.max(...[-4,-3,-2,-1,1,2,3,4].map(z=>t[(i+z+n)%n]))) corners++; }
  // colour crop of the straightened page for the preview
  const all=T.flat(), bb=box(all), px=(bb[1]-bb[0])*.06, py=(bb[3]-bb[2])*.16, x0=Math.max(0,Math.round(bb[0]-px)), y0=Math.max(0,Math.round(bb[2]-py)), cw=Math.min(RW,Math.round(bb[1]+px))-x0, ch=Math.min(RH,Math.round(bb[3]+py))-y0, img=new Uint8ClampedArray(cw*ch*4);
  for(let y=0;y<ch;y++) for(let x=0;x<cw;x++){ const p=ap(o.page.H,(x+x0)/PPM,(y+y0)/PPM), i=(clamp(Math.round(p[1]),0,H-1)*W+clamp(Math.round(p[0]),0,W-1))*4, j=(y*cw+x)*4; img[j]=rgba[i];img[j+1]=rgba[i+1];img[j+2]=rgba[i+2];img[j+3]=255; }
  const conf=o.r.mean; return { ok:true, pts, corners, A, bOverA:Bm/A, dblOverA:(gap*k-bev+DBL_ADD)/A, kind:o.kind, rimMM:o.wd.all*k, scaleSeen:!!sw, rot:Math.atan2(e[1],e[0]), conf, cov:o.r.cov, weak:conf<.55||o.r.cov<.8,
    outlines:T.map(P=>P.map(p=>[p[0]-x0,p[1]-y0])), crop:{ w:cw, h:ch, data:img }, page:o.page.q, turn }; }
function hingeUp(o){ let s=0; for(const f of o.F){ let xm=-1e9,y0=1e9,y1=-1e9; for(const [x,y] of o.P){ if(x>xm)xm=x; if(y<y0)y0=y; if(y>y1)y1=y; } let n=0,v=0; for(let y=y0;y<=y1;y+=2) for(let x=xm-16;x<=xm+16;x+=2){ const q=place(f,x,y),i=Math.round(q[1])*RW+Math.round(q[0]); if(o.L.mask[i]){n++;v+=y;} } if(n) s+=(y0+y1)/2-v/n; } return s; }
