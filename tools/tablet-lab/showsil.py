import json,sys,cv2,numpy as np
o=json.load(open(sys.argv[1]));C=[]
for n in sys.argv[3:]:
  if n not in o: continue
  r=np.fromfile(f'raw/{n}.rect',np.float32).reshape(712,1060);im=cv2.cvtColor(np.clip(r*1.2,0,255).astype(np.uint8),cv2.COLOR_GRAY2BGR); im=cv2.resize(im,None,fx=1.4,fy=1.4)
  for P in o[n]: cv2.polylines(im,[np.round(np.array(P)*16*1.4).astype(np.int32)],True,(0,200,0),1,cv2.LINE_AA,4)
  for P in o[n+'@']:
    for i in range(len(P)):
      a,b=P[i],P[(i+1)%len(P)]; cv2.line(im,tuple(int(v*1.4*16) for v in a),tuple(int(v*1.4*16) for v in b),(0,120,255) if not o[n+'!'][i] else (255,0,255),2,cv2.LINE_AA,4)
  br,ep,(x0,x1,y0,y1,half),F=o[n+'B']; hy=(y1-y0)/2;cy=(y0+y1)/2
  f0,f1=[np.array([f['ox'],f['oy']]) for f in F]; m=(f0+f1)/2; ax=(f0-f1)/np.hypot(*(f0-f1)); ay=np.array([-ax[1],ax[0]])
  if br:
    for sg in (1,-1):
      for j in (1,2): cv2.polylines(im,[np.round(np.array([m+ax*p[0]*half*sg+ay*(cy-p[j]*hy) for p in br['prof']])*22.4).astype(np.int32)],False,(255,0,0),2,cv2.LINE_AA,4)
  if ep:
    for f in F:
      ex,ey,og=np.array(f['ex']),np.array(f['ey']),np.array([f['ox'],f['oy']]); xt=(x0+x1)/2+ep['tip']*(x1-x0)/2; xa=x1+ep['rim']*(x1-x0)
      cv2.polylines(im,[np.round(np.array([og+ex*x+ey*(cy-t*hy) for x,t in ((xa,ep['top']),(xt,ep['top']),(xt,ep['bot']),(xa,ep['bot']))])*22.4).astype(np.int32)],True,(200,200,0),2,cv2.LINE_AA,4)
  a=np.array(sum(o[n],[]))*1.4; y0,y1=int(max(0,a[:,1].min()-60)),int(a[:,1].max()+60); im=im[y0:y1]; cv2.putText(im,n,(20,40),0,1.1,(0,0,255),2); C.append(cv2.copyMakeBorder(im,0,max(0,560-im.shape[0]),0,0,cv2.BORDER_CONSTANT)[:560])
while len(C)%2: C.append(C[0]*0)
cv2.imwrite(sys.argv[2],np.vstack([np.hstack(C[i:i+2]) for i in range(0,len(C),2)]))
