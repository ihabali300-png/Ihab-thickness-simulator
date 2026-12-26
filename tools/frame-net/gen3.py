"""Endless varied glasses on the lit tablet page, at the size the network sees (352x240, 3 page-px each).
Everything is random on purpose: shape, rim, material, light, pads, temples, dirt. Labels are the truth, not a trace:
 A = lens openings (also under pads / glare), B = whole front filled (openings + rim + bridge + endpieces, no pads, no temples)."""
import numpy as np, cv2, json, os
W,H=384,240; S=2; PX=1.955*4/3           # net px per real mm
LAB='/home/claude/lab/'
_pg=[cv2.imread(LAB+f'pad-{i}.png') for i in (1,2)]
def _page(i,sc):   # page at net scale * sc ; L-box origin is page px 0,0 -> ruler box 265x178 mm = 1060x712 px
    im=_pg[i]; h,w=im.shape[:2]; k=w/297.; x0,y0=4.5*k,16*k; return cv2.resize(im[int(y0):int(y0+180*k),int(x0):int(x0+288*k)],(int(384*sc),int(240*sc)),interpolation=cv2.INTER_AREA)
PAGES=[_page(i,S) for i in (0,1)]
try:
    R=json.load(open(LAB+'R.json')); REAL=[]
    for v in R.values():
        for c in (v if isinstance(v,list) else v.get('contour',[])):
            c=np.array(c,float)
            if c.ndim==2 and len(c)>20: REAL.append(c)
except Exception: REAL=[]
def smooth_noise(rng,h,w,cell,oct=1):
    o=np.zeros((h,w),np.float32); a=1.
    for k in range(oct):
        c=max(2,cell/2**k); g=rng.standard_normal((int(h/c)+3,int(w/c)+3)).astype(np.float32); o+=a*cv2.resize(g,(w,h),interpolation=cv2.INTER_CUBIC); a*=.5
    return o
def periodic(rng,n,terms,amp):
    t=np.linspace(0,2*np.pi,n,endpoint=False); o=np.zeros(n)
    for k in range(1,terms+1): o+=rng.normal()*np.cos(k*t+rng.uniform(0,6.28))/k**.7
    return amp*o
TH=np.linspace(0,2*np.pi,360,endpoint=False)
def lens_shape(rng):      # mm, x>0 temple side, y up
    fam=rng.random(); A=rng.uniform(42,60); c,s=np.cos(TH),np.sin(TH)
    if fam<.62:
        B=A*rng.uniform(.55,.98); e=np.where(c>=0,np.where(s>=0,rng.uniform(1.9,6),rng.uniform(1.8,4.5)),np.where(s>=0,rng.uniform(1.8,5),rng.uniform(1.7,3.5))); e=cv2.GaussianBlur(np.r_[e,e,e].astype(np.float32)[None],(0,0),14)[0][360:720]
        r=((np.abs(c)/(A/2))**e+(np.abs(s)/(B/2))**e)**(-1/e); P=np.c_[r*c,r*s]; ny=P[:,1]/(B/2)
        P[:,0]*=1+rng.uniform(-.03,.2)*ny*(1 if rng.random()<.8 else -.3); P[:,1]+=rng.uniform(-.14,.14)*P[:,0]*np.clip(ny,0,1); P[:,0]+=rng.uniform(-.05,.09)*(ny**2)*A/2*np.where(ny<0,1,.3); 
        if rng.random()<.5: P*=(1+periodic(rng,360,4,.012))[:,None]
    elif fam<.8:          # polygons with round corners
        n=rng.integers(4,9); a=np.sort(np.linspace(0,2*np.pi,n,endpoint=False)+rng.uniform(-.25,.25,n)*2*np.pi/n)+rng.uniform(0,6.28); V=np.c_[np.cos(a),np.sin(a)*rng.uniform(.7,.95)]*A/2*rng.uniform(.95,1.08,(n,1)); m=np.zeros((400,400),np.uint8); cv2.fillPoly(m,[np.round((V*4+200)*16).astype(np.int32)],255,cv2.LINE_AA,4); rr=rng.uniform(2.5,9)*4
        d=cv2.distanceTransform((m>127).astype(np.uint8),cv2.DIST_L2,5); m2=(d>rr).astype(np.uint8); d2=cv2.distanceTransform(1-m2,cv2.DIST_L2,5); cs,_=cv2.findContours((d2<rr).astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
        if not cs: return lens_shape(rng)
        P=(max(cs,key=len)[:,0].astype(float)-200)/4; P=smooth_closed(P,6)
    elif fam<.9 or not REAL:   # aviator / butterfly / cat eye
        B=A*rng.uniform(.75,.95); r0=np.ones(360); x=c*A/2; y=s*B/2; d=rng.uniform(.1,.3); x=x*(1+d*np.sin(TH)*1.0)+rng.uniform(0,4)*np.clip(-s,0,1); y=y+rng.uniform(-.05,.18)*x*np.clip(s,0,1); k=rng.uniform(2,3.2); q=(np.abs(c)**k+np.abs(s)**k)**(-1/k); P=np.c_[x*q,y*q]
    else:
        P=REAL[rng.integers(len(REAL))].copy(); P-=(P.max(0)+P.min(0))/2; P*=A/np.ptp(P[:,0]); P[:,1]*=-1; P[:,0]*=1 if rng.random()<.5 else -1; P=smooth_closed(resample(P,360),3); P[:,1]*=rng.uniform(.85,1.12)
    P=resample(P,360); P-=(P.max(0)+P.min(0))/2; return P*[A/np.ptp(P[:,0]),A/np.ptp(P[:,0])]
def smooth_closed(P,s): return np.c_[tuple(cv2.GaussianBlur(np.r_[P[:,i],P[:,i],P[:,i]].astype(np.float32)[None],(0,0),s)[0][len(P):2*len(P)] for i in (0,1))].astype(float)
def resample(P,n):
    Q=np.r_[P,P[:1]]; d=np.r_[0,np.cumsum(np.hypot(*np.diff(Q,axis=0).T))]; t=np.linspace(0,d[-1],n,endpoint=False); return np.c_[np.interp(t,d,Q[:,0]),np.interp(t,d,Q[:,1])]
def smin(a,b,k): h=np.maximum(k-np.abs(a-b),0)/k; return np.minimum(a,b)-h*h*k*.25
def line_profile(d,rng,noise,wide):   # thin border line; sign and strength wander along the edge as in cast acetate
    o=np.zeros_like(d)
    for _ in range(rng.integers(1,4)): c=rng.uniform(0,wide); w=rng.uniform(.1,.38); o+=np.exp(-((d-c)/w)**2)*(rng.uniform(-.55,.25)+rng.uniform(.05,.4)*noise[rng.integers(len(noise))])
    return o
def make(seed,kind=None):
    rng=np.random.default_rng(seed); w,h=W*S,H*S; k=PX*S*rng.uniform(.88,1.12)
    kind=kind or rng.choice(['crystal','clear','plastic','metal','half','rimless','empty'],p=[.2,.1,.13,.16,.09,.3,.02]); 
    P=lens_shape(rng); A,B=np.ptp(P,axis=0); D=rng.uniform(13,24); 
    lim=(w-(4 if rng.random()<.5 else 24)*S)/((2*A+D+14)); k=min(k,lim)
    ph=np.radians(rng.normal(0,3)); cx,cy=w/2+rng.normal(0,8*S),h/2+rng.normal(0,14*S); cr,sr=np.cos(ph),np.sin(ph)
    yy,xx=np.mgrid[0:h,0:w].astype(np.float32); X=((xx-cx)*cr+(yy-cy)*sr)/k; Y=-(-(xx-cx)*sr+(yy-cy)*cr)/k   # mm, frame axes
    persp=1+rng.normal(0,.012)*X/50+rng.normal(0,.012)*Y/30; X=X*persp; Y=Y*persp
    # page
    pg=PAGES[rng.integers(2)].astype(np.float32); im=np.zeros((h,w,3),np.float32); ph_,pw_=min(h,pg.shape[0]),min(w,pg.shape[1]); im[:]=235; im[:ph_,:pw_]=pg[:ph_,:pw_]; im/=255.
    if rng.random()<.5: im=1-(1-im)*rng.uniform(.3,1.3)
    base=np.array([1,1,1])*rng.uniform(.55,1)*(1+rng.normal(0,.035,3)); lit=1+.05*rng.normal()*(xx/w-.5)*2+.06*rng.normal()*(yy/h-.5)*2-rng.uniform(0,.2)*(((xx/w-.5)**2+(yy/h-.5)**2)*2); im=im*lit[...,None]
    if kind=='empty': return finish(im*base,rng),np.zeros((H,W),np.float32),np.zeros((H,W),np.float32),4
    um=np.abs(X)-(A+D)/2; sg=np.sign(X)      # lens-local x, + = temple
    # distance to the opening (mm, <0 inside), one lens is enough: mirrored
    def sdf(Q):   # raster in mm grid then remap (fast, smooth)
        g=6; ox,oy=45,42; m=np.zeros((oy*2*g,ox*2*g),np.uint8); cv2.fillPoly(m,[np.round((Q*[1,-1]+[ox,oy])*g*16).astype(np.int32)],255,cv2.LINE_AA,4); b=(m>127).astype(np.uint8); d=cv2.distanceTransform(1-b,cv2.DIST_L2,5)-cv2.distanceTransform(b,cv2.DIST_L2,5); d=cv2.GaussianBlur(d,(0,0),1.)/g
        return cv2.remap(d,((um+ox)*g).astype(np.float32),((oy-Y)*g).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)+np.maximum(np.maximum(np.abs(um)-44,np.abs(Y)-41),0)
    d=sdf(P); ang=np.arctan2(Y,um)
    # rim width round the lens
    if kind in('crystal','clear','plastic'):
        base_w=rng.choice([rng.uniform(1.2,2.6),rng.uniform(2.2,4.2),rng.uniform(4,6.5)],p=[.35,.45,.2]); f=lambda a,b: rng.uniform(a,b)
        kn=np.array([f(.7,1.8),f(.7,1.9),f(.7,1.6),f(.7,2.2),f(.6,1.4),f(.5,1.2),f(.5,1.1),f(.5,1.3)])*base_w   # E,NE,N,NW,W,SW,S,SE
    elif kind=='metal': base_w=rng.uniform(.7,2.1); kn=np.full(8,base_w)*rng.uniform(.92,1.1,8)
    elif kind=='half': base_w=rng.uniform(1.4,3.6); kn=np.array([1.,1.1,1,1.1,1,.05,.05,.05])*base_w
    else: base_w=0; kn=np.full(8,-.6)
    tk=np.linspace(-np.pi,np.pi,721); a8=np.radians([0,45,90,135,180,225,270,315]); wv=np.interp(tk%(2*np.pi),np.r_[a8,2*np.pi],np.r_[kn,kn[0]]); wv=cv2.GaussianBlur(np.r_[wv,wv,wv].astype(np.float32)[None],(0,0),rng.uniform(18,45) if kind!='half' else 6)[0][721:1442]
    wr=np.interp(ang.ravel(),tk,wv).reshape(ang.shape).astype(np.float32)
    if kind=='half': wr=np.where(d<0,wr,wr)
    body=d-wr
    # bridge
    thin=kind in('metal','half','rimless'); x_in=D/2; by=B*rng.uniform(.02,.34); bh=rng.uniform(1.2,2.6) if thin else rng.uniform(2.5,8.5); arch=rng.uniform(-.5,3); u=np.abs(X)/(x_in+1.5); top=by+bh/2+arch*(1-u**2)-rng.uniform(-1,2.5)*u**2; bot=by-bh/2+arch*rng.uniform(.3,1.5)*(1-u**rng.uniform(1.5,4))-rng.uniform(0,3)*u**3
    br=np.maximum(np.maximum(Y-top,bot-Y),np.abs(X)-(x_in+rng.uniform(1.,2.5)))
    double=thin and rng.random()<.2
    if double: by2=by+rng.uniform(5,8); br=np.minimum(br,np.maximum(np.abs(Y-by2-1.0*(1-u**2))-bh*.4,np.abs(X)-(x_in+4)))
    # endpiece
    x_o=A/2+max(0,wv[360])-.8; ew=rng.uniform(2.5,9) ; eh=(rng.uniform(1.5,3.5) if thin else rng.uniform(4,10)); ey=B*rng.uniform(.05,.4); x1=x_o+ew; tilt=rng.uniform(-.25,.35); yy2=Y-ey-tilt*(um-x_o); ta=eh/2*(1+rng.uniform(-.25,.5)*np.clip(1-(um-x_o)/ew,0,1)); r_=min(1.2,eh*.3); qx=np.maximum(x_o-3-um,um-x1)+r_; qy=np.abs(yy2)-ta+r_; ep=np.hypot(np.maximum(qx,0),np.maximum(qy,0))+np.minimum(np.maximum(qx,qy),0)-r_
    ks=(rng.uniform(.5,1.5) if thin else rng.uniform(1.5,7))
    front=smin(smin(body,br,ks),ep,ks) if kind!='rimless' else np.minimum(br,np.maximum(ep,-(d+rng.uniform(3,5))))
    fill=np.minimum(front,d) if kind!='rimless' else np.minimum(front,d)
    if kind=='half': fill=np.minimum(fill,d-.25)
    cov=lambda f:np.clip(.5-f*k,0,1)
    mA=cov(d); mB=np.maximum(cov(fill),mA); 
    if kind=='rimless': mRim=cov(front)
    else: mRim=np.clip(cov(front)*(1-mA),0,1)
    noise=[np.clip(smooth_noise(rng,h//2,w//2,rng.uniform(8,40)*S/2),-2,2) for _ in range(4)]; noise=[cv2.resize(n,(w,h)) for n in noise]
    # temples behind
    def temple(im):
        for side in (1,-1):
            if rng.random()<.12: continue
            a0=np.array([x1-rng.uniform(0,2.5),ey+tilt*ew]); dr=np.radians(rng.uniform(-75,40)) if rng.random()<.75 else np.radians(rng.uniform(150,215)); L=rng.uniform(6,60); wt0,wt1=rng.uniform(1.5,9),rng.uniform(1.2,7); px,py=(X*side-(A+D)/2)-a0[0],Y-a0[1]; t=px*np.cos(dr)+py*np.sin(dr); nn=-px*np.sin(dr)+py*np.cos(dr); wt=(wt0+(wt1-wt0)*np.clip(t/L,0,1))/2; ds=np.maximum(np.abs(nn)-wt,np.maximum(-t,t-L)); ds=np.where(X*side>0,ds,99); m=cov(ds)
            if kind in('crystal','clear'): 
                tt=rng.uniform(.6,1.02)*np.array(1+rng.normal(0,.05,3)); f=1+(tt-1); ln=line_profile(-ds,rng,noise,.6); im=im*(1-m[...,None]*(1-f*(1+ln[...,None])))
                if rng.random()<.6: hc=cov(np.hypot(t-rng.uniform(0,2),nn)-rng.uniform(.6,1.8)); hcol=np.array([[.25,.5,.65],[.15,.15,.15],[.6,.6,.6]][rng.integers(3)]); im=im*(1-hc[...,None])+hc[...,None]*hcol
            else:
                col=np.array(rng.uniform(.03,.45))*(1+rng.normal(0,.15,3)); im=im*(1-m[...,None])+m[...,None]*np.clip(col+.25*np.exp(-((nn/(wt+.1)-rng.uniform(-.5,.5))/.25)**2)[...,None],0,1)
        return im
    im=temple(im)
    # lens
    tint=1-np.abs(rng.normal(0,.05,3))-rng.uniform(0,.08); 
    if rng.random()<.45: tint=tint*np.array([.93,1,.985])**rng.uniform(0,2.2)
    if rng.random()<.04: tint=tint*rng.uniform(.4,.85)
    has=rng.random()<.93
    if has: im=im*(1-mA[...,None]*(1-tint)); 
    # material
    dn=np.where(front<0,-front,0)      # depth from the outer edge
    if kind in('crystal','clear'):
        t0=rng.uniform(.86,1.04) if kind=='crystal' else rng.uniform(.3,.9); hue=1+rng.normal(0,.015 if kind=='crystal' else .16,3); hue/=hue.max(); T=t0*hue; body_t=T[None,None]*(1+(.05*noise[0]*rng.uniform(0,1.3))[...,None])
        im=im*(1-mRim[...,None]*(1-body_t)); 
        e_out=line_profile(-front,rng,noise,rng.uniform(.3,1.3)); e_in=line_profile(d,rng,noise,rng.uniform(.4,1.8)); weak=np.clip(1+rng.uniform(0,.9)*noise[1],.1,2); im=im*(1+(mRim*(e_out+e_in)*weak*rng.uniform(.5,1.4))[...,None])
        if rng.random()<.6: im=im+ (mRim*np.clip(noise[2]-rng.uniform(.5,1.4),0,1)*rng.uniform(.1,.6)*np.exp(-((d/np.maximum(wr,.5)-rng.uniform(.1,.9))/rng.uniform(.12,.4))**2))[...,None]
        if rng.random()<.22:   # dark on top, fading to clear
            y0_=rng.uniform(-.4,.35)*B; f_=1/(1+np.exp(-(Y-y0_)/rng.uniform(1.5,7))); dk=np.clip(rng.uniform(.05,.6)*(1+rng.normal(0,.3,3)),.02,.9); im=im*(1-(mRim*f_)[...,None]*(1-dk))
        if rng.random()<.35:   # heavy black line where the top edge meets the light sideways
            f_=np.clip((Y-rng.uniform(-.2,.4)*B)/6,0,1)*np.clip(.75+.5*noise[3],0,1); q_=rng.uniform(.15,.8); im=im*(1-(mRim*f_*np.exp(-((front+q_)/rng.uniform(.25,.7))**2))[...,None]*rng.uniform(.35,.95))
    elif kind=='plastic':
        col=np.clip(rng.uniform(.02,.4)*(1+rng.normal(0,.3,3)),.01,.7); c=np.broadcast_to(col,im.shape).copy()
        if rng.random()<.25: col2=np.clip(rng.uniform(.05,.75)*(1+rng.normal(0,.4,3)),.01,.9); f_=1/(1+np.exp(-(Y-rng.uniform(-.4,.4)*B)/rng.uniform(.4,6))); c=c*f_[...,None]+col2*(1-f_[...,None])
        if rng.random()<.2: sp=smooth_noise(rng,h,w,rng.uniform(3,7)*S/2); c=c+np.clip(sp-1.6,0,1)[...,None]*rng.uniform(.4,1)
        if rng.random()<.3: c=c*(1+np.clip(noise[0]+noise[3],-1.2,2.5)*rng.uniform(.3,.9))[...,None]*[.7,.9,1.2]
        hl=np.exp(-((d/np.maximum(wr,.5)-rng.uniform(.1,.9))/rng.uniform(.06,.3))**2)*np.clip(noise[1]+rng.uniform(-1,.6),0,1)*rng.uniform(0,.8); im=im*(1-mRim[...,None])+mRim[...,None]*np.clip(c+hl[...,None],0,1.2)
    else:
        col=np.array([[.1,.1,.1],[.35,.36,.38],[.6,.6,.62],[.3,.5,.65],[.35,.45,.6],[.05,.05,.05]][rng.integers(6)])*rng.uniform(.6,1.3); dd=(-front); wloc=max(base_w,1.2); im=im*1.; col=col*(1+np.clip(noise[2],-1,1.6)[...,None]*rng.uniform(0,.8)); hl=np.exp(-((dd/wloc-rng.uniform(.15,.6))/rng.uniform(.1,.3))**2)*np.clip(noise[1]*.6+rng.uniform(-.3,.9),0,1.2)*rng.uniform(.1,.8); im=im*(1-mRim[...,None])+mRim[...,None]*np.clip(col+hl[...,None],0,1.3)
    if has or kind in('rimless','half'):   # the lens' own edge
        strong=1. if kind in('rimless','half') else rng.uniform(0,.35); e=line_profile(-d+(rng.uniform(-.3,.2) if strong<1 else 0),rng,noise,1.3 if strong==1 else .5); im=im*(1+(np.clip(cov(d-.3),0,1)*e*strong)[...,None])
        if strong==1: im=im*(1-(np.exp(-((d+.25)/rng.uniform(.18,.4))**2)*rng.uniform(.15,.6)*np.clip(1+.6*noise[3],.15,1.6))[...,None])
    # drilled clips on a rimless lens: little clear plates with two screws
    if kind=='rimless' and rng.random()<.8:
        cw,ch=rng.uniform(3.5,7),rng.uniform(1.4,2.8); hd=rng.random()<.5
        for side in (1,-1):
            for ex_,ey_,sg_ in ((-A/2+cw/2+rng.uniform(-1,.8),by-rng.uniform(0,1.6),1),(A/2-cw/2+rng.uniform(-.8,1),ey,-1)):
                lx,ly=(X*side-(A+D)/2)-ex_,Y-ey_; q=np.maximum(np.abs(lx)-cw/2,np.abs(ly)-ch/2); q=np.where(X*side>0,q,9); m=cov(q); im=im*(1-m[...,None]*rng.uniform(.05,.35))*(1-(np.exp(-(q/.25)**2)*rng.uniform(.2,.7))[...,None])
                for t in (-.27,.27): b_=cov(np.hypot(lx-t*cw,ly)-rng.uniform(.4,.85)); b_=np.where(X*side>0,b_,0); im=im*(1-b_[...,None]*rng.uniform(.4,.95))
                if hd: b_=cov(np.maximum(np.abs(lx+sg_*cw*.2)-cw*.5,np.abs(ly)-ch*.28)); b_=np.where(X*side>0,b_,0); im=im*(1-b_[...,None])+b_[...,None]*np.clip(col*1.2,0,1)
    # pads on long wire arms coming down from the bridge, close to the lens edge or over it
    arms=thin and rng.random()<.72
    if arms:
        x0_=-A/2-rng.uniform(.0,.55)*D/2; y0_=by-rng.uniform(-.5,1.); x3=-A/2-rng.uniform(-2.5,4.5); y3=by-rng.uniform(6,17); bx_=x0_+rng.uniform(-2.5,3); by_=y0_-rng.uniform(1,5); tt=np.linspace(0,1,14)[:,None]; Q=(1-tt)**2*[x0_,y0_]+2*tt*(1-tt)*[bx_,by_]+tt**2*[x3,y3]; th=rng.uniform(.3,.75); ac=np.clip(col*rng.uniform(.6,1.2),0,1); pra,prb=rng.uniform(1.,2.2),rng.uniform(4.5,8); poff=rng.uniform(-3.5,.5); pan=np.radians(rng.uniform(-5,25)); clr=rng.random()<.75; boxy=rng.random()<.6
        for side in (1,-1):
            lx=X*side-(A+D)/2; dq=np.full(X.shape,99.,np.float32)
            for p_,q_ in zip(Q[:-1],Q[1:]): v_=q_-p_; t_=np.clip(((lx-p_[0])*v_[0]+(Y-p_[1])*v_[1])/(v_@v_),0,1); dq=np.minimum(dq,np.hypot(lx-p_[0]-v_[0]*t_,Y-p_[1]-v_[1]*t_))
            m=np.where(X*side>-1,cov(dq-th),0); im=im*(1-m[...,None])+m[...,None]*np.clip(ac+.5*np.exp(-((dq-th*.2)/.2)**2)[...,None]*rng.uniform(0,1),0,1)
            qx,qy=lx-x3-poff,Y-y3+rng.uniform(-1,2); a=qx*np.cos(pan)+qy*np.sin(pan); b=-qx*np.sin(pan)+qy*np.cos(pan); e=(np.sqrt((a/pra)**2+(b/prb)**2)-1)*pra; e=np.where(X*side>0,e,99); m=cov(e)
            if clr: im=im*(1-m[...,None]*rng.uniform(.02,.3))*(1+(m*(line_profile(-e,rng,noise,.6)+.2*noise[0]))[...,None])+(m*np.clip(noise[2]-.3,0,1)*rng.uniform(0,.35))[...,None]
            else: im=im*(1-m[...,None]*rng.uniform(.3,.9))
            if boxy: m=np.where(X*side>0,cov(np.maximum(np.abs(lx-x3)-1.1,np.abs(Y-y3)-1.1)),0); im=im*(1-m[...,None])+m[...,None]*ac*.8
    # pads: silicone on arms, or moulded into the acetate
    if not arms and rng.random()<.72:
        for side in (1,-1):
            pu=-A/2-rng.uniform(-1.5,3.); pv=-B*rng.uniform(-.02,.25); qx,qy=(X*side-(A+D)/2)-pu,Y-pv; an=np.radians(rng.uniform(5,28)); a=qx*np.cos(an)+qy*np.sin(an); b=-qx*np.sin(an)+qy*np.cos(an); ra,rb=rng.uniform(1.,2.8),rng.uniform(4,8.5); e=(np.sqrt((a/ra)**2+(b/rb)**2)-1)*min(ra,rb); e=np.where(X*side>0,e,99); m=cov(e)
            if kind in('crystal','clear') and rng.random()<.55 or thin and rng.random()<.6: im=im*(1-m[...,None]*rng.uniform(.02,.25))*(1+(m*(line_profile(-e,rng,noise,.7)+.12*noise[0]*rng.uniform(0,1.5)))[...,None])
            else: dk=rng.uniform(.08,.6); im=im*(1-m[...,None]*(1-dk)*np.clip(1+.4*noise[2]*rng.uniform(0,1),0,1)[...,None])
            if thin:
                q=cov(np.maximum(np.abs(b-1-.25*(a))-.45,np.maximum(-a-3.5,a-1))); q=np.where(X*side>0,q,0); im=im*(1-q[...,None]*.7)
    # room light, dirt, print on the demo lens
    for _ in range(rng.integers(0,6)):
        side=rng.choice([1,-1]); gx,gy=side*((A+D)/2+rng.uniform(-.45,.45)*A),rng.uniform(-.45,.45)*B; ra,rb=rng.uniform(.3,5),rng.uniform(.3,4); an=rng.uniform(0,3.1); a=(X-gx)*np.cos(an)+(Y-gy)*np.sin(an); b=-(X-gx)*np.sin(an)+(Y-gy)*np.cos(an); g=np.exp(-((a/ra)**2+(b/rb)**2)**rng.uniform(1,2.5)); im=im+(g*rng.uniform(-.08,.7)*(mA if rng.random()<.7 else 1))[...,None]*np.array([1,.97,.92])**rng.uniform(-1,1)
    if rng.random()<.5: im=im+(np.clip(noise[2]-.6,0,1)*mA*rng.uniform(-.06,.12))[...,None]
    if rng.random()<.35:
        for _ in range(rng.integers(1,3)): p1=rng.uniform([0,0],[w,h]); p2=p1+rng.normal(0,60*S,2); l=np.zeros((h,w),np.float32); cv2.line(l,tuple(int(v) for v in p1),tuple(int(v) for v in p2),1.,int(rng.integers(1,10)*S)); l=cv2.GaussianBlur(l,(0,0),rng.uniform(1,8)*S); im=im+(l*rng.uniform(-.1,.35))[...,None]
    if rng.random()<.25: im=im*(1-(np.exp(-np.maximum(fill,0)/rng.uniform(1,5))*(1-mB)*rng.uniform(.02,.15))[...,None])
    ty={'crystal':0,'clear':0,'plastic':0,'metal':1,'half':2,'rimless':3}[kind]
    ds=lambda m:cv2.resize(m.astype(np.float32),(W,H),interpolation=cv2.INTER_AREA)
    return finish(im*base,rng),ds(mA),ds(mB),ty
def finish(im,rng):
    h,w=im.shape[:2]; im=im+rng.normal(0,.01)*smooth_noise(rng,h//4,w//4,20).repeat(4,0).repeat(4,1)[:h,:w,None]; im=cv2.GaussianBlur(np.clip(im,0,1.35).astype(np.float32),(0,0),rng.uniform(.35,1.5)*S*.7); im=np.clip(im,0,1.02)
    im=cv2.resize(im,(W,H),interpolation=cv2.INTER_AREA); im=im**rng.uniform(.8,1.25); im=im+rng.normal(0,rng.uniform(.002,.02),im.shape); im=np.clip(im*255,0,255).astype(np.uint8)
    if rng.random()<.5: im=cv2.imdecode(cv2.imencode('.jpg',im,[1,int(rng.integers(45,95))])[1],1)
    if rng.random()<.4: im=cv2.addWeighted(im,1.6,cv2.GaussianBlur(im,(0,0),1),-.6,0)
    return im
if __name__=='__main__':
    import time; t=time.time(); C=[]
    for i in range(24):
        im,a,b,ty=make(i+950000,'rimless' if i%3==0 else 'metal' if i%3==1 else None); q=im.copy(); cs,_=cv2.findContours((b>.5).astype(np.uint8),0,1); q2=q.copy(); cv2.drawContours(q2,cs,-1,(0,140,255),1); cs,_=cv2.findContours((a>.5).astype(np.uint8),0,1); cv2.drawContours(q2,cs,-1,(0,200,0),1); C.append(np.hstack([q,q2]))
    print((time.time()-t)/24,'s each'); cv2.imwrite('g.jpg',np.vstack([np.hstack(C[i:i+3]) for i in range(0,24,3)]))
