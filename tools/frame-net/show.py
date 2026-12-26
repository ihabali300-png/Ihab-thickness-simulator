import json,sys,base64,numpy as np,cv2
D=json.load(open(sys.argv[1])); L=[]
for n,r in D.items():
    c=r['crop']; im=np.frombuffer(base64.b64decode(c['d']),np.uint8).reshape(c['h'],c['w'],4)[...,2::-1].copy(); q=cv2.resize(im,None,fx=2,fy=2)
    for S,col in((r['outer'],(60,146,251)),(r['outlines'],(94,197,34))):
        for o in S: cv2.polylines(q,[np.round((np.array(o)+.5)*2*8).astype(np.int32)],True,col,2,cv2.LINE_AA,3)
    q=cv2.resize(q,(760,int(q.shape[0]*760/q.shape[1])),interpolation=cv2.INTER_AREA); q=cv2.copyMakeBorder(q[:400],0,max(0,400-q.shape[0]),0,0,cv2.BORDER_CONSTANT); cv2.putText(q,f"{n[3:]} {r['kind']}",(6,392),0,.6,(255,255,255),2); L.append(q)
k=int(sys.argv[3]) if len(sys.argv)>3 else 3
while len(L)%k: L.append(np.zeros_like(L[0]))
cv2.imwrite(sys.argv[2],np.vstack([np.hstack(L[i:i+k]) for i in range(0,len(L),k)]))
