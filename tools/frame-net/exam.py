"""score a checkpoint (or onnx) on the exam photos it never saw: contour error in real mm, 98% of points"""
import json,sys,numpy as np,cv2,torch
from net import Net
LAB='/home/claude/lab/'; meta=json.load(open('exam.json')); N=len(meta); X=np.fromfile('exam2.bin',np.uint8).reshape(N,240,384,3)
E={}
for f in ['ch1_e','ch2_e','ch3_e','ch4_e','ch5_e']: E.update({k:(f[2],v) for k,v in json.load(open(LAB+f+'.json')).items()})
def predict(ck):
    n=Net(); n.load_state_dict(torch.load(ck)['ema']); n.eval(); out=[];ks=[]
    with torch.no_grad():
        for i in range(0,N,8): o,k=n(((torch.from_numpy(X[i:i+8]).float()-140)/70).permute(0,3,1,2)); out.append(o.numpy()); ks.append(k.softmax(1).numpy())
    return np.concatenate(out),np.concatenate(ks)
def contours(l,mn=300):
    u=cv2.resize(l,None,fx=4,fy=4,interpolation=cv2.INTER_CUBIC); cs,_=cv2.findContours((u>0).astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); return [(c[:,0]+.5)/4-.5 for c in cs if cv2.contourArea(c)>mn*16]
def near(P,Q):
    A=Q; B=np.roll(Q,-1,0); v=B-A; t=np.clip(((P[:,None]-A)*v).sum(2)/((v*v).sum(1)+1e-9),0,1); return np.hypot(*(P[:,None]-A-v*t[...,None]).transpose(2,0,1)).min(1)
if __name__=='__main__':
    torch.set_num_threads(2); o,k=predict(sys.argv[1]); nm=['plastic','metal','half','rimless','empty']; S={}; T={}
    for i,m in enumerate(meta):
        if m['n'] not in E: 
            print(m['n'],nm[k[i].argmax()],k[i].max().round(2),[len(contours(o[i,j])) for j in(0,1)]) if '-v' in sys.argv else 0; continue
        g,e=E[m['n']]; H=np.append(m['H'],1.)[:9].reshape(3,3); Hi=np.linalg.inv(H); C=contours(o[i,0]); bad=[]
        for q in e['contour']:
            q=np.array(q,float); z=np.c_[q,np.ones(len(q))]@Hi.T; q=(z[:,:2]/z[:,2:])*4; q=(q+[46,0]-1)/3; s=e['A']/np.ptp(q[:,0])
            if not C: bad.append(99); continue
            c=min(C,key=lambda c:np.hypot(*(c.mean(0)-q.mean(0)))); bad.append(np.percentile(near(c[::3],q)*s,98))
        S.setdefault(g,[]).append(max(bad)); t=e['type'].replace('clear','plastic'); T.setdefault(g,[]).append(nm[k[i].argmax()]==t)
        if '-v' in sys.argv: print(m['n'],e['type'],nm[k[i].argmax()],np.round(bad,2))
    for g in sorted(S): print('exam',g,'opening<=1mm',sum(np.array(S[g])<=1),'/',len(S[g]),'median p98',np.median(S[g]).round(2),'type',sum(T[g]))
