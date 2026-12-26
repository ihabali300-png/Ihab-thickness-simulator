import sys,numpy as np,cv2,os
cv2.setNumThreads(1)
from gen3 import make,W,H
a,b,out=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]
n=b-a; X=np.zeros((n,H,W,3),np.uint8); Y=np.zeros((n,H,W,2),np.uint8); T=np.zeros(n,np.uint8)
for i in range(n):
    s=a+i
    while True:
        try: im,A,B,t=make(s); break
        except Exception as e: s+=10**7
    X[i]=im; Y[i,...,0]=np.round(A*255); Y[i,...,1]=np.round(B*255); T[i]=t
np.savez(out,X=X,Y=Y,T=T)
