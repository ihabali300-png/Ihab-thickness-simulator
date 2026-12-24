# New lens shapes with the REAL photo's edge, glare, metal and stripes: only the lens outline is changed.
import json,cv2,numpy as np,sys,glob,os
RW,RH,PPM=1060,712,4
SRC='/mnt/user-data/outputs/tab'; truth=json.load(open('truth.json')); quad=json.load(open('quads.json'))
def sup(a,b,n,th): return (np.abs(np.cos(th)/a)**n+np.abs(np.sin(th)/b)**n)**(-1/n)
def poly(V,th): # radial fn of a polygon (local: +x temporal, +y down)
    V=np.array(V,float); r=np.full(th.shape,1e9)
    for i in range(len(V)):
        p,q=V[i],V[(i+1)%len(V)]; n=np.array([q[1]-p[1],p[0]-q[0]]); n/=np.linalg.norm(n); d=n@p
        if d<0: n,d=-n,-d
        c=n[0]*np.cos(th)+n[1]*np.sin(th); r=np.minimum(r,np.where(c>1e-3,d/np.maximum(c,1e-3),1e9))
    return r
def rnd(r,k): # round corners
    n=len(r); g=np.exp(-.5*(np.arange(-n//2,n//2)/k)**2); g/=g.sum(); return np.real(np.fft.ifft(np.fft.fft(r)*np.fft.fft(np.fft.ifftshift(g))))
TH=np.linspace(0,2*np.pi,720,endpoint=False)
def shapes():
    c,sn=np.cos(TH),np.sin(TH); S={}
    S['oval']=sup(27,17.5,2.1,TH)
    S['octagon']=rnd(poly([(-24,-8),(-13,-19),(13,-19),(25,-9),(25,8),(13,19),(-13,19),(-24,8)],TH),2)
    S['drop']=rnd(poly([(-21,-16),(5,-21),(25,-15),(28,-2),(20,16),(8,23),(-6,20),(-19,4)],TH),12)
    S['trapeze']=rnd(poly([(-25,-15),(27,-17),(21,15),(-17,16)],TH),4)
    S['geo']=rnd(poly([(-23,-12),(0,-21),(24,-13),(27,6),(6,20),(-20,13)],TH),2.5)
    S['bigsq']=rnd(sup(28,24,3.4,TH),3)
    return S
def warp(name,rt,src,out,seed):
    rng=np.random.default_rng(seed); im=cv2.imread(src); H,W=im.shape[:2]; k=min(1,2400/max(H,W)); im=cv2.resize(im,None,fx=k,fy=k,interpolation=cv2.INTER_AREA); H,W=im.shape[:2]
    pg=np.float32([[0,0],[265,0],[265,178],[0,178]]); s=8; M=cv2.getPerspectiveTransform(pg*s,np.float32(quad[name])); w,h=265*s,178*s
    R=cv2.warpPerspective(im,M,(w,h),flags=cv2.WARP_INVERSE_MAP|cv2.INTER_CUBIC).astype(np.float32)
    # stripes (6px@4 -> 12px@8) + slow light stay where they are
    bg=cv2.blur(R,(57,57)); hp=np.clip(R-bg,-70,70); v=cv2.blur(hp,(1,31)); st=np.median(np.stack([np.roll(v,d,1) for d in (-48,-36,-24,-12,12,24,36,48)]),0) if 'white' not in name else 0*v
    base=bg+st; res=R-base
    yy,xx=np.mgrid[0:h,0:w].astype(np.float32); mx,my=xx.copy(),yy.copy(); exp=[]; scale=1.955*s
    T=truth[name]
    for li,P in enumerate(T):
        P=np.array(P)*s/PPM; c=(P.min(0)+P.max(0))/2; other=np.array(T[1-li])*s/PPM; oc=(other.min(0)+other.max(0))/2; e=c-oc; e/=np.linalg.norm(e); f=np.array([-e[1],e[0]]); f=f if f[1]>0 else -f
        L=np.stack([(P-c)@e,(P-c)@f],1); th=np.unwrap(np.arctan2(L[:,1],L[:,0])); rr=np.hypot(*L.T); o=np.argsort(th%(2*np.pi)); rs=np.interp(TH,(th%(2*np.pi))[o],rr[o],period=2*np.pi)
        t=rt*scale; # keep nasal hinge where it is: shift new shape so its nasal extreme matches
        q=np.stack([t*np.cos(TH),t*np.sin(TH)],1); sh=np.array([L[:,0].min()-q[:,0].min(),0]); sh[1]=(L[:,1].min()+L[:,1].max())/2-(q[:,1].min()+q[:,1].max())/2
        c2=c+sh[0]*e+sh[1]*f; exp.append(((c2+q[:,:1]*e+q[:,1:]*f)*PPM/s).tolist())
        X=(xx-c2[0])*e[0]+(yy-c2[1])*e[1]; Y=(xx-c2[0])*f[0]+(yy-c2[1])*f[1]; rho=np.hypot(X,Y); a=np.arctan2(Y,X)%(2*np.pi); I=(a/(2*np.pi)*720); Tt=np.interp(I,np.arange(721),np.append(t,t[0])); Ss=np.interp(I,np.arange(721),np.append(rs,rs[0]))
        # inside: scale; around the edge: pure shift (keeps edge thickness); far: fade out
        d=rho-Tt; g=np.where(d<0,np.clip(1+d/(.55*Tt),0,1),np.clip(1-d/(.9*Tt),0,1)); g=g*g*(3-2*g); rr2=np.maximum(rho+(Ss-Tt)*g,0); wt=np.clip(1-d/(.9*Tt),0,1)
        side=((xx-(c+oc)[0]/2)*e[0]+(yy-(c+oc)[1]/2)*e[1])>0
        sx=c[0]+rr2*(np.cos(a)*e[0]+np.sin(a)*f[0]); sy=c[1]+rr2*(np.cos(a)*e[1]+np.sin(a)*f[1]); ww=np.clip((1-d/(.9*Tt))*2.2,0,1); ww=ww*ww*(3-2*ww)
        mx=np.where(side,xx+(sx-xx)*ww,mx); my=np.where(side,yy+(sy-yy)*ww,my)
    N=base+cv2.remap(res,mx.astype(np.float32),my.astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT)
    m=np.zeros((h,w),np.float32); m[60:-60,60:-60]=1; m=cv2.blur(m,(41,41)); 
    B=cv2.warpPerspective(np.clip(N,0,255),M,(W,H),flags=cv2.INTER_CUBIC); mm=cv2.warpPerspective(m,M,(W,H))[...,None]; O=im*(1-mm)+B*mm
    # another photographer: a little different angle, exposure, focus and noise
    j=rng.uniform(-.032,.032,(4,2))*[W,H]; c0=np.float32([[0,0],[W,0],[W,H],[0,H]]); G=cv2.getPerspectiveTransform(c0,(c0*.94+np.float32([W,H])*.03+j).astype(np.float32)); O=cv2.warpPerspective(O.astype(np.float32),G,(W,H),borderMode=cv2.BORDER_REPLICATE)
    O=cv2.GaussianBlur(O,(0,0),rng.uniform(.4,1.3)); O=255*(np.clip(O,0,255)/255)**rng.uniform(.8,1.25)*rng.uniform(.8,1.08)+rng.normal(0,rng.uniform(1,3),O.shape)
    O=np.clip(O,0,255).astype(np.uint8); O=np.rot90(O,seed%4 if seed%5==0 and seed%2 else 0); cv2.imwrite(out,O,[1,88]); return exp
if __name__=='__main__':
    os.makedirs('syn2',exist_ok=True); E={}; names=sys.argv[1:] or list(truth); i=0
    for sn,rt in shapes().items():
        for n in names[i%3::3] if len(names)>4 else names:
            src=f'{SRC}/{n}.jpg'; k=f'{sn}__{n}'; E[k]=warp(n,rt,src,f'syn2/{k}.jpg',hash(k)%9999 if 0 else (len(E)*11+501)); print(k,flush=True)
        i+=1
    json.dump(E,open('syn2/expect.json','w'))
