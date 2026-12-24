# compare final 3D contour (centred, normalised by width) with the true new shape; mm on a 50 mm lens
import json,sys,numpy as np
sys.argv=['x','app_syn2.json']; 
def prep(P,flip):
    P=np.array(P,float); 
    if flip: P[:,1]*=-1
    c=(P.max(0)+P.min(0))/2; P=P-c; return P/np.ptp(P[:,0])*50
def dist(P,Q):
    A=Q;B=np.roll(Q,-1,0);d=B-A;t=np.clip(((P[:,None]-A)*d).sum(-1)/np.maximum((d*d).sum(-1),1e-9),0,1);return np.hypot(*np.moveaxis(P[:,None]-(A+t[...,None]*d),-1,0)).min(1)
def cmp(pts,truth,ky):
    a=prep(pts,True); a[:,1]*=1; b=np.array(truth); b=prep(b,False); 
    sc=[]
    for m in (1,-1):
        for r in np.radians(np.arange(-8,8.1,.5)):
            q=b*[m,1]; q=q@np.array([[np.cos(r),-np.sin(r)],[np.sin(r),np.cos(r)]]); q=prep(q,False); q[:,1]*=np.ptp(a[:,1])/np.ptp(q[:,1]); d=np.r_[dist(a,q),dist(q,a)]; sc.append((d.mean(),np.percentile(d,98)))
    return min(sc)
if __name__=='__main__':
    o=json.load(open('app_syn2.json')); o.update(json.load(open('app_f.json'))); e=json.load(open('syn2/expect.json')); v={}
    try: v={k[:-4]:r for k,r in json.load(open('v115_syn2.json')).items()}
    except Exception as x: print(x)
    n=[0,0]; T=[[],[]]
    for k in e:
        row=[]
        for j,r in enumerate((v.get(k),o.get(k))):
            if not r or not r.get('ok'): row.append('fail'); continue
            s=cmp(r['p3'] if j==0 else r['pts'],e[k][0],1); row.append('%.2f/%.2f'%s); T[j].append(s); n[j]+=s[1]<=1.2
        print('%-28s v115 %-10s new %-10s'%(k,*row))
    print('good',n,'of',len(e),[np.mean(t,0).round(2) if t else 0 for t in T])
