# full-rim frames on the lit page (my own DEVELOPMENT set; the exam is made by the other agent)
import cv2,numpy as np,json,os,subprocess,sys
sys.argv=sys.argv[:1]
import importlib.util
def load(p):
    s=open(p).read().split("if __name__")[0]; g={}; exec(s,g); return g
G1,G2=load('synth.py'),load('synth2.py'); SH={**G1['shapes'](),**G2['shapes']()}; TH=G1['TH']
S=8; os.makedirs('rs',exist_ok=True)
if not os.path.exists('pad-1.png'): subprocess.run(['pdftoppm','-r','203.2','-png','/mnt/user-data/outputs/tab/backlight-pad.pdf','pad'])
import glob; PG=[cv2.imread(f) for f in sorted(glob.glob('pad-*.png'))]
def make(name,rt,kind,seed):
    rng=np.random.default_rng(seed); pg=PG[seed%2]; pg=cv2.resize(pg,(297*S,210*S)).astype(np.float32); k=1.955*S  # px per real mm
    b=20*S; H,W=210*S+2*b,297*S+2*b; im=np.zeros((H,W,3),np.float32)+12; im[b:-b,b:-b]=pg; yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
    im[b:-b,b:-b]*=(1-.18*((xx[b:-b,b:-b]/W-.5)**2+(yy[b:-b,b:-b]/H-.5)**2)*2)[...,None]
    q=np.stack([rt*np.cos(TH),rt*np.sin(TH)],1); q-=(q.max(0)+q.min(0))/2; A=np.ptp(q[:,0]); B=np.ptp(q[:,1]); D=rng.uniform(15,21); cx,cy=W/2+rng.uniform(-60,60),H/2+rng.uniform(-90,120); ph=np.radians(rng.uniform(-4,4)); R=np.array([[np.cos(ph),-np.sin(ph)],[np.sin(ph),np.cos(ph)]])
    w={'metal':rng.uniform(.9,1.9),'plastic':rng.uniform(2.2,5.5),'half':1.6,'clear':rng.uniform(1.6,4.2)}[kind]; tr=1.0; col=np.array({'metal':[[40,55,80],[60,60,62],[22,22,24]],'plastic':[[18,18,20],[25,40,70],[60,70,95]],'half':[[25,25,28]]*3,'clear':[[150,150,155],[120,160,190],[185,165,150]]}[kind][seed%3],np.float32)
    T=lambda p:(np.atleast_2d(p)@R.T)*k+[cx,cy]; M=lambda:np.zeros((H,W),np.uint8); fp=lambda m,p,v=255:cv2.fillPoly(m,[np.round(p*16).astype(np.int32)],v,cv2.LINE_AA,4)
    exp=[]; dark=M()
    for sg in (1,-1):
        c=np.array([sg*(A+D)/2,0]); L=q*[sg,1]+c; exp.append(T(L).tolist()); m=M(); fp(m,T(L))
        # rim: distance outside the opening
        dist=cv2.distanceTransform(255-(m>127).astype(np.uint8)*255,cv2.DIST_L2,5)/k; loc=((np.stack([xx,yy],-1)-[cx,cy])@R)/k; ly=loc[...,1]; ww=np.full((H,W),w,np.float32)
        if kind in('plastic','clear'): ww=w*(1+.35*np.clip(-ly/(B/2),-1,1))+BUMP*np.exp(-(((sg*(loc[...,0]-c[0])+A*.36)/(A*.2))**2+((ly+B*.42)/(B*.22))**2))
        if kind=='half': ww=np.where(ly<-B*.12,1.7,.25)
        rim=np.clip((ww-dist)*k+.5,0,1)*(1-m/255.); prof=np.clip(dist/np.maximum(ww,.1),0,1)
        hl=np.exp(-((prof-rng.uniform(.3,.7))/.13)**2)*np.clip(np.sin(np.arctan2(ly,loc[...,0]-c[0])*rng.integers(1,4)+rng.uniform(0,6)),0,1)*(170 if kind=='metal' else 90)
        if kind=='clear':
            t=.95+.045*rng.random(); tint=np.array(col)/np.array(col).max(); im=im*(1-rim[...,None]*(1-t*tint))
            ln=np.exp(-((dist-ww+.15)/.16)**2)*rng.uniform(.12,.4)+np.exp(-((dist-.15)/.15)**2)*rng.uniform(.2,.45); im=im*(1-(ln*(1-m/255.))[...,None]); im=im+(rim*hl/90.*rng.uniform(15,60))[...,None]
        a=0*rim[...,None] if kind=='clear' else rim[...,None]*(.75 if kind=='plastic' and seed%3==2 else 1); im=im*(1-a)+a*(col+hl[...,None]*np.array([.75,.9,1]))
        lens=(m/255.)[...,None]; im=im*(1-lens*.05); 
        # room lamp reflection on the lens
        r0=T(np.array([[sg*(A+D)/2+rng.uniform(-10,10),rng.uniform(-10,10)]]))[0]; g=np.exp(-(((xx-r0[0])/(2.2*k))**2+((yy-r0[1])/(1.2*k))**2)**2)*lens[...,0]; im=im*(1-g[...,None]*.5)+g[...,None]*.5*np.array([255,235,215])
        # pad + arm
        if kind not in('plastic','clear'):
            p=np.array([sg*(D/2-2.5),B*.12]); pp=T(np.array([p]))[0]; el=M(); cv2.ellipse(el,tuple(int(v) for v in pp),(int(2*k),int(4.3*k)),float(np.degrees(ph)+sg*-12),0,360,255,-1,cv2.LINE_AA); el=cv2.GaussianBlur(el,(0,0),1.5)[...,None]/255.; im=im*(1-el*.28)
            pts=T(np.array([[sg*(D/2+.4),-B*.05],[sg*(D/2-1.6),-B*.09],[sg*(D/2-2.4),B*.08]])); cv2.polylines(im,[np.round(pts).astype(np.int32)],False,tuple(float(v)+20 for v in col),int(.8*k),cv2.LINE_AA)
        # end piece + temple seen end-on, partly behind the lens top corner
        x0=q[:,0].max(); e=np.array([[x0-1,-B*.33],[x0+4.5,-B*.36],[x0+4.8,-B*.24],[x0-.5,-B*.22]])*[sg,1]+c; mm=M(); fp(mm,T(e)); mm[m>127]=0; mm=mm[...,None]/255.; im=im*(1-mm)+mm*(col+15)
        t=np.array([[x0+3.2,-B*.3],[x0+rng.uniform(1,6),rng.uniform(-8,30)]])*[sg,1]+c; o=im.copy(); cv2.polylines(o,[np.round(T(t)).astype(np.int32)],False,tuple(float(v)+10 for v in col),int((1.5 if kind not in('plastic','clear') else 3)*k),cv2.LINE_AA); keep=(m>127)[...,None]; im=np.where(keep,im,o)
    br=np.array([[-D/2-.5,-B*.12],[-D/4,-B*.2],[D/4,-B*.2],[D/2+.5,-B*.12]]); o=im.copy(); cv2.polylines(o,[np.round(T(br)).astype(np.int32)],False,tuple(float(v)+12 for v in col),int((1.8 if kind not in('plastic','clear') else 4.5)*k),cv2.LINE_AA); ml=M(); [fp(ml,np.array(e)) for e in exp]; im=np.where((ml>127)[...,None],im,o)
    # camera
    sc=1700/ W; hh=int(H*sc); c0=np.float32([[0,0],[W,0],[W,H],[0,H]]); j=rng.uniform(-22,22,(4,2)); dst=(c0*sc+[50,(2400-hh)/2]+j).astype(np.float32); Hm=cv2.getPerspectiveTransform(c0,dst); O=cv2.warpPerspective(im,Hm,(1800,2400),flags=cv2.INTER_AREA,borderValue=(30,34,40)); O=cv2.GaussianBlur(O,(0,0),rng.uniform(.8,1.7)); O=255*(np.clip(O,0,255)/255)**rng.uniform(.85,1.2)*rng.uniform(.8,1)+rng.normal(0,rng.uniform(1,3),O.shape)
    cv2.imwrite(f'rs/{kind}__{name}.jpg',np.clip(O,0,255).astype(np.uint8),[1,88]); E=[cv2.perspectiveTransform(np.float32([e]),Hm)[0].tolist() for e in exp]; return dict(type=kind,A=A,B=B,DBL=D,w=w,contour=E)

E={}; g=np.random.default_rng(777)
for i in range(20):
    n=g.uniform(2,3.6); a0=g.uniform(22,27); b0=a0*g.uniform(.72,.95); c,sn=np.cos(TH),np.sin(TH); r=(np.abs(c/a0)**n+np.abs(sn/b0)**n)**(-1/n)
    for k in (1,2,3): r=r*(1+g.uniform(-.04,.04)*np.cos(k*TH+g.uniform(0,6.28)))
    BUMP=float(g.uniform(0,3)); nm=f'cry{i:02d}'; e=make(nm,r,'clear',9000+41*i); e['bump']=BUMP; E['ch_'+nm]=e; os.rename(f'rs/clear__{nm}.jpg',f'rs/{nm}.jpg')
json.dump(E,open('ch5_e.json','w'))
