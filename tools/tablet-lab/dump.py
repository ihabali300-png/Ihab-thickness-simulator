import sys,cv2,numpy as np,os
os.makedirs('raw',exist_ok=True)
for f in sys.argv[1:]:
  im=cv2.imread(f); h,w=im.shape[:2]; k=min(1,2400/max(h,w))
  if k<1: im=cv2.resize(im,None,fx=k,fy=k,interpolation=cv2.INTER_AREA)
  n=os.path.basename(f)[:-4]; cv2.cvtColor(im,cv2.COLOR_BGR2RGBA).tofile(f'raw/{n}.rgba'); open(f'raw/{n}.txt','w').write(f'{im.shape[1]} {im.shape[0]}')
