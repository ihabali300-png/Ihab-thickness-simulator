# Run the app on synthetic Blender photos and score against exact ground truth.  usage: tsyn.py OUTFILE s0000 s0001 ...
import asyncio, sys, json, math
import numpy as np
from shapely.geometry import Polygon, Point
from playwright.async_api import async_playwright
NM = "/home/claude/testenv/node_modules/"; import os; SRC = os.environ.get("SRC", "/home/claude/blend/out/")
def score(gt, mm, res):
    out = {'kind': gt['kind'], 'zone': gt['zone'], 'A_gt': gt['A'], 'B_gt': gt['B'], 'D_gt': gt['DBL']}
    if res: out.update({'A': res.get('A'), 'B': res.get('B'), 'D': res.get('D'), 'via': res.get('via', 'q')})
    if not mm: return out
    I = np.array(mm['inner']); O = np.array(mm['outer']); c = I.mean(0)
    L = min(gt['lenses'], key=lambda l: np.linalg.norm(np.array(l['inner']).mean(0) - c))
    lens = Polygon(L['inner']).buffer(0.5); outer = Polygon(L['outer'])
    excl = [Polygon(gt['bridge']).buffer(2.5)] + [Polygon(e).buffer(2.5) for e in gt['endpieces']]
    di = [lens.exterior.distance(Point(p)) for p in I]
    do, so = [], []
    for p in O:
        q = Point(p)
        if any(e.contains(q) for e in excl): continue
        d = outer.exterior.distance(q); do.append(d); so.append(1 if outer.contains(q) else -1)   # +1 = app edge inside the true edge (too thin)
    out.update({'inner_mm': float(np.mean(di)), 'outer_mm': float(np.mean(do)) if do else None, 'outer_p90': float(np.percentile(do, 90)) if do else None,
                'outer_bias': float(np.mean(np.array(do) * -np.array(so))) if do else None})   # bias >0 = too wide
    return out
async def main():
    res_all = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-gl=swiftshader", "--enable-webgl"])
        for n in sys.argv[2:]:
            gt = json.load(open(SRC + n + '.json'))
            pg = await (await b.new_context(service_workers="block", viewport={'width': 412, 'height': 900})).new_page()
            async def route(r):
                u = r.request.url
                if "three@0.160.0" in u: await r.fulfill(path=NM + "three/" + u.split("three@0.160.0/")[1], content_type="application/javascript")
                else: await r.fulfill(path=NM + "tesseract.js/dist/tesseract.min.js", content_type="application/javascript")
            await pg.route("**/cdn.jsdelivr.net/**", route); await pg.add_init_script("self.__wantMM=1;" + os.environ.get("INIT", ""))
            await pg.goto("http://localhost:" + os.environ.get("PORT", "8766") + "/index.html?apk=1"); await pg.wait_for_timeout(1500)
            await pg.evaluate("()=>{ const t=[...document.querySelectorAll('.sw-tab')].find(e=>e.dataset.g==='photo'); if(!document.getElementById('cardMeasure')) t.click(); }")
            await pg.evaluate("document.getElementById('cardMeasure').click()")
            await (await pg.query_selector('#cgFile')).set_input_files(SRC + n + '.jpg')
            r = None
            for _ in range(300):
                await pg.wait_for_timeout(500)
                if await pg.query_selector('#ccOk'): await pg.evaluate("document.getElementById('ccOk').click()")
                r = await pg.evaluate("window.__cardRes||null")
                if r or await pg.query_selector('#atCv'): break
            o = await pg.evaluate('window.__ovl && window.__ovl()')
            if o: open(f'/tmp/ts/ov_{n}.jpg', 'wb').write(__import__('base64').b64decode(o.split(',')[1]))
            mm = await pg.evaluate('window.__ovlMM||null') if r else None
            s = score(gt, mm, r); s['n'] = n; s['isOuter'] = await pg.evaluate('window.__isOuter||null'); s['dbg'] = await pg.evaluate('window.__dblMat||null'); res_all.append(s)
            print(json.dumps({k: (round(v, 2) if isinstance(v, float) else v) for k, v in s.items()}), flush=True)
            await pg.context.close()
        await b.close()
    with open(sys.argv[1], 'a') as f:
        for s in res_all: f.write(json.dumps(s) + '\n')
asyncio.run(main())
