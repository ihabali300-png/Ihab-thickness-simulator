# the pixels exactly as the app sees them (Chrome decode + resize)
import asyncio,sys,base64,os,cv2,numpy as np
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path="/usr/bin/google-chrome"); pg=await b.new_page(); await pg.goto('about:blank')
    for f in sys.argv[1:]:
      d=base64.b64encode(open(f,'rb').read()).decode()
      r=await pg.evaluate("""async d=>{const i=new Image();i.src='data:image/jpeg;base64,'+d;await i.decode();const k=Math.min(1,2400/Math.max(i.naturalWidth,i.naturalHeight));const c=document.createElement('canvas');c.width=Math.round(i.naturalWidth*k);c.height=Math.round(i.naturalHeight*k);const g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(i,0,0,c.width,c.height);return c.toDataURL('image/png').split(',')[1]}""",d)
      im=cv2.imdecode(np.frombuffer(base64.b64decode(r),np.uint8),1); n='ch_'+os.path.basename(f)[:-4]; cv2.cvtColor(im,cv2.COLOR_BGR2RGBA).tofile(f'raw/{n}.rgba'); open(f'raw/{n}.txt','w').write(f'{im.shape[1]} {im.shape[0]}')
    await b.close()
asyncio.run(main())
