import asyncio,sys,os
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--use-gl=swiftshader","--enable-webgl"]); c=await b.new_context(viewport={'width':412,'height':900},device_scale_factor=2.5,service_workers='block'); pg=await c.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:errs.append(m.text) if m.type in('warning','error') and 'front' in m.text else None)
    NM="/home/claude/testenv/node_modules/"
    async def route(r):
      u=r.request.url
      await r.fulfill(path=NM+("three/"+u.split("three@0.160.0/")[1] if "three@0.160.0" in u else "tesseract.js/dist/tesseract.min.js"),content_type="application/javascript")
    await pg.route("**/cdn.jsdelivr.net/**",route)
    await pg.goto("http://localhost:8766/index.html?apk=1"); await pg.wait_for_function("window.__runTabletFile",timeout=60000)
    await pg.evaluate("document.querySelector('[data-m=mFrame]').click()"); await pg.wait_for_timeout(1000)
    if sys.argv[1]=='presets':
      ks=await pg.evaluate("[...new Set([...document.querySelectorAll('[data-sh]')].map(x=>x.dataset.sh))]"); print(ks)
      await pg.evaluate("document.querySelector('.views button[data-view=front]').click()")
      for fr in ('Plastic',):
        for k in ks:
          await pg.evaluate("k=>document.querySelector(`[data-sh=\"${k}\"]`).click()",k); await pg.wait_for_timeout(2500); print(k,await pg.evaluate("[window.__frontFail||0,window.__frontWhy,Math.round(window.__rebuildMs)]"))
          await pg.screenshot(path=f's3d_{k}_front.png',clip={'x':20,'y':130,'width':372,'height':200})
    else:
      for f in sys.argv[2:]:
        await pg.goto("http://localhost:8766/index.html?apk=1"); await pg.wait_for_function("window.__runTabletFile",timeout=60000); await pg.evaluate("document.querySelector('[data-m=mFrame]').click()"); await pg.wait_for_timeout(1000)

        if not await pg.query_selector('#framePhoto'): print('no input')
        await pg.set_input_files('#framePhoto',f)
        try: await pg.wait_for_function("window.__cardRes",timeout=90000)
        except Exception as e: print(os.path.basename(f),'timeout'); continue
        await pg.wait_for_timeout(3000); n=os.path.basename(f)[:-4]; print(n,await pg.evaluate("[JSON.stringify(window.__cardRes),window.__frontFail||0,window.__frontWhy,Math.round(window.__rebuildMs)]"),flush=True)
        import json; json.dump(await pg.evaluate('window.__frontDbg||null'),open('fd.json','w'))
        for v in ('front','iso'):
          await pg.evaluate("v=>document.querySelector('.views button[data-view='+v+']').click()",v); await pg.wait_for_timeout(5000); await pg.screenshot(path=f's3d_{n}_{v}.png',clip={'x':20,'y':130,'width':372,'height':200})
    print('ERR',errs[:4]); await b.close()
asyncio.run(main())
