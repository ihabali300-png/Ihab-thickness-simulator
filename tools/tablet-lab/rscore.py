
import json,sys,numpy as np
o=json.load(open(sys.argv[1]));e=json.load(open(sys.argv[2]));bad=[];al=[]
def dist(P,Q):
    A=Q;B=np.roll(Q,-1,0);d=B-A;t=np.clip(((P[:,None]-A)*d).sum(-1)/np.maximum((d*d).sum(-1),1e-9),0,1);return np.hypot(*np.moveaxis(P[:,None]-(A+t[...,None]*d),-1,0)).min(1)
def im(P,H): P=np.array(P)/4; q=np.c_[P,np.ones(len(P))]@np.array(H).reshape(3,3).T; return q[:,:2]/q[:,2:]
for k,v in e.items():
    if k not in o: print('%-26s FAILED'%k); bad.append(k); al.append(99); continue
    m=[]; 
    for P in o[k]:
        P=im(P,(o[k+'#']+[1])[:9]); Q=min((np.array(c) for c in v['contour']),key=lambda q:np.hypot(*(q.mean(0)-P.mean(0)))); mm=v['A']/np.ptp(Q[:,0]); d=np.r_[dist(P,Q),dist(Q,P)]*mm; m.append((d.mean(),np.percentile(d,98)))
    m=np.array(m).max(0); al.append(m[1]); f=m[1]>1.0
    if f: bad.append(k)
    print('%-26s mean %.2f p98 %.2f %s'%(k,*m,'<<<' if f else ''))
al=np.array(al); print('GOOD<=1mm',(al<=1).sum(),'of',len(al),'median',np.median(al).round(2)); json.dump(bad,open('bad.json','w'))
