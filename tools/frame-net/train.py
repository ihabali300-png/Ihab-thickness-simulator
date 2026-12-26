import torch,numpy as np,time,sys,glob,os,random,copy
import torch.nn.functional as F
from net import Net
torch.set_num_threads(2); ck=sys.argv[1]; EP=float(sys.argv[2]); LR=float(sys.argv[3]); init=sys.argv[4] if len(sys.argv)>4 else None
files=sorted(glob.glob(os.environ.get('D','d')+'/*.npz')); val=[f for f in files if f.endswith('/s23.npz')]; tr=[f for f in files if f not in val]
n=Net(); 
if init: n.load_state_dict(torch.load(init)['ema'])
n=n.to(memory_format=torch.channels_last); ema=copy.deepcopy(n); BS=12; tot=int(EP*len(tr)*500/BS); opt=torch.optim.AdamW(n.parameters(),1e-3,weight_decay=2e-3); it=0; t0=time.time(); run=[]
V=np.load(val[0]); vx,vy,vt=V['X'][:120],V['Y'][:120],V['T'][:120]
def inp(x): return ((torch.from_numpy(x).float()-140)/70).permute(0,3,1,2).contiguous(memory_format=torch.channels_last)
def loss(o,k,y,t):
    w=1+4*(F.max_pool2d(y,7,1,3)+F.max_pool2d(-y,7,1,3)).clamp(0,1); b=(F.binary_cross_entropy_with_logits(o,y,reduction='none')*w).mean(); p=o.sigmoid(); d=1-(2*(p*y).sum((2,3))+50)/(p.sum((2,3))+y.sum((2,3))+50); return b+.5*d.mean()+.05*F.cross_entropy(k,t,label_smoothing=.05)
def evalv(m):
    m.eval(); e=[]; ac=0
    with torch.no_grad():
        for i in range(0,120,12):
            o,k=m(inp(vx[i:i+12])); p=(o>0).numpy(); y=vy[i:i+12].transpose(0,3,1,2)>127; e.append(((p&y).sum((2,3))+1)/((p|y).sum((2,3))+1)); ac+=(k.argmax(1).numpy()==vt[i:i+12]).sum()
    e=np.concatenate(e); m.train(); return e.mean(0).round(4),np.percentile(e,10,0).round(3),ac/120
def save(): torch.save({'ema':ema.state_dict(),'n':n.state_dict(),'it':it},ck)
while it<tot:
    random.shuffle(tr)
    for j in range(0,len(tr),2):
        D=[np.load(f) for f in tr[j:j+2]]; X=np.concatenate([d['X'] for d in D]); Y=np.concatenate([d['Y'] for d in D]); T=np.concatenate([d['T'] for d in D]).astype(np.int64); P=np.random.permutation(len(X))
        for i in range(0,len(P)-BS+1,BS):
            if it>=tot: break
            q=P[i:i+BS]; x=X[q].copy(); y=Y[q]
            if random.random()<.5: x=x[:,:,::-1].copy(); y=y[:,:,::-1].copy()
            g=np.random.rand(BS)<.12
            if g.any(): x[g]=np.round(x[g].mean(3,keepdims=True)).astype(np.uint8)
            lr=LR*min(1,(it+1)/150)*(.5+.5*np.cos(np.pi*it/tot))+1e-5
            for a in opt.param_groups: a['lr']=lr
            o,k=n(inp(x)); l=loss(o,k,torch.from_numpy(y.copy()).float().permute(0,3,1,2)/255,torch.from_numpy(T[q])); opt.zero_grad(set_to_none=True); l.backward(); torch.nn.utils.clip_grad_norm_(n.parameters(),2.); opt.step(); it+=1; run.append(l.item())
            with torch.no_grad():
                dc=min(.998,it/(it+20)); 
                for a,b in zip(ema.state_dict().values(),n.state_dict().values()):
                    if a.dtype.is_floating_point: a.lerp_(b,1-dc)
                    else: a.copy_(b)
            if it%100==0: print(it,tot,round(np.mean(run[-100:]),4),round(time.time()-t0),'s',flush=True)
            if it%500==0: print('  VAL',*evalv(ema),flush=True); save()
save(); print('VAL',*evalv(ema),'done',flush=True)
