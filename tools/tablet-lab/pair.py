import json,sys,base64,cv2,numpy as np
q=json.load(open(sys.argv[1]));C=[]
for n in sys.argv[3:]:
  p=cv2.imdecode(np.frombuffer(base64.b64decode(q[n]['preview'].split(',')[1]),np.uint8),1); s=cv2.imread(f's3d_{n}.png'); h=300
  f=lambda i:cv2.copyMakeBorder(i,0,max(0,h-i.shape[0]),0,max(0,640-i.shape[1]),cv2.BORDER_CONSTANT)[:h,:640]
  p=cv2.resize(p,(640,int(p.shape[0]*640/p.shape[1]))); s=cv2.resize(s,None,fx=300/s.shape[0],fy=300/s.shape[0]); C.append(np.hstack([f(p),f(s)[:,:430]]))
while len(C)%2: C.append(C[0]*0)
cv2.imwrite(sys.argv[2],np.vstack([np.hstack(C[i:i+2]) for i in range(0,len(C),2)]))
