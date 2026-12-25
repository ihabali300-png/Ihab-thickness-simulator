import json,sys,base64,cv2,numpy as np
o=json.load(open(sys.argv[1]));C=[]
for n,r in o.items():
  c=r['crop'];im=np.frombuffer(base64.b64decode(c['d']),np.uint8).reshape(c['h'],c['w'],4)[...,2::-1].copy();k=900/c['w'];im=cv2.resize(im,None,fx=k,fy=k)
  for S,col in((r['outer'],(60,146,251)),(r['outlines'],(94,197,34))):
    for P in S: cv2.polylines(im,[np.round((np.array(P)+.5)*k*16).astype(np.int32)],True,col,2,cv2.LINE_AA,4)
  cv2.putText(im,n,(10,30),0,.8,(0,0,255),2);C.append(cv2.copyMakeBorder(im[:460],0,max(0,460-im.shape[0]),0,0,cv2.BORDER_CONSTANT))
if len(C)%2:C.append(C[0]*0)
cv2.imwrite(sys.argv[2],np.vstack([np.hstack(C[i:i+2]) for i in range(0,len(C),2)]))
