import asyncio,sys,json,base64,os
from playwright.async_api import async_playwright
VS=os.environ.get('VS','front,iso').split(',')
async def main():
  out,fs=sys.argv[1],sys.argv[2:]; res={}
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--use-gl=swiftshader","--enable-webgl"]); c=await b.new_context(viewport={'width':412,'height':900},device_scale_factor=2.5,service_workers='block'); pg=await c.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    NM="/home/claude/testenv/node_modules/"
    async def route(r):
      u=r.request.url
      await r.fulfill(path=NM+("three/"+u.split("three@0.160.0/")[1] if "three@0.160.0" in u else "tesseract.js/dist/tesseract.min.js"),content_type="application/javascript")
    await pg.route("**/cdn.jsdelivr.net/**",route)
    await pg.goto("http://localhost:8766/index.html?apk=1"); await pg.wait_for_function("window.__runTabletFile",timeout=60000)
    for f in fs:
      d=base64.b64encode(open(f,'rb').read()).decode()
      r=await pg.evaluate("""async d=>{const b=await (await fetch('data:image/jpeg;base64,'+d)).blob();const r=await window.__runTabletFile(new File([b],'a.jpg',{type:'image/jpeg'}),{});r.note=document.getElementById('shNote')?.textContent;return r}""",d)
      for v in VS:
        await pg.evaluate("v=>document.querySelector('.views button[data-view='+v+']').click()",v); await pg.wait_for_timeout(7000); await pg.screenshot(path=f's3d_{os.path.basename(f)[:-4]}_{v}.png',clip={'x':20,'y':130,'width':372,'height':200})
      res[os.path.basename(f)[:-4]]=r; print(os.path.basename(f)[:-4],{k:r.get(k) for k in('ok','A','B','DBL','corners','conf','cov','weak','kind','frame','rimMM','ms','reason')},flush=True)
    print('ERR',errs[:3]); await pg.screenshot(path='app.png'); await b.close()
  json.dump(res,open(out,'w'))
asyncio.run(main())
