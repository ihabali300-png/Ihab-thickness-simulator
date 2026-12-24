import subprocess as sp, time, json, re, os, urllib.request, websocket
OUT='emu/out'; os.makedirs(OUT,exist_ok=True); LOG=open(OUT+'/log.txt','w'); PK='com.ihab.lenssim'
def say(*a): print(*a,flush=True); print(*a,file=LOG,flush=True)
def adb(*a,t=90):
    try: return sp.run(['adb',*a],capture_output=True,timeout=t).stdout
    except Exception as e: return str(e).encode()
def sh(c,t=90): return adb('shell',c,t=t).decode('utf8','replace').strip()
def push(): sp.run('git add -f emu/out; git -c user.name=emu -c user.email=e@users.noreply.github.com commit -qm wip; git push -q origin HEAD:emu-test',shell=True)
def shot(n): open(f'{OUT}/{n}.png','wb').write(adb('exec-out','screencap','-p'))
def pid(): return sh('pidof '+PK)
def dump():
    sh('uiautomator dump /sdcard/u.xml'); x=sh('cat /sdcard/u.xml'); return re.findall(r'<node [^>]*>',x)
def tap(rx,wait=1.5):
    for n in dump():
        if re.search(rx,n):
            a,b,c,d=map(int,re.findall(r'\d+',re.search(r'bounds="([^"]+)"',n)[1])); sh(f'input tap {(a+c)//2} {(b+d)//2}'); time.sleep(wait); return True
    return False
class Page:
    def __init__(s):
        s.w=None
        for _ in range(12):
            p=pid()
            if p:
                adb('forward','tcp:9222','localabstract:webview_devtools_remote_'+p.split()[0])
                try:
                    j=json.load(urllib.request.urlopen('http://localhost:9222/json',timeout=5)); u=[x for x in j if x['type']=='page'][0]['webSocketDebuggerUrl']; s.w=websocket.create_connection(u,timeout=25,suppress_origin=True); s.i=0; return
                except Exception: pass
            time.sleep(2)
    def ev(s,js):
        s.i+=1; s.w.send(json.dumps({'id':s.i,'method':'Runtime.evaluate','params':{'expression':js,'awaitPromise':True,'returnByValue':True,'userGesture':True}}))
        while True:
            m=json.loads(s.w.recv())
            if m.get('id')==s.i: r=m.get('result',{}); return r.get('result',{}).get('value',r.get('exceptionDetails',{}).get('text'))
def crash(tag):
    l=adb('logcat','-d','-v','brief',t=60).decode('utf8','replace').splitlines()
    k=[x for x in l if re.search(r'FATAL|AndroidRuntime|SecurityException|TransactionTooLarge|onRenderProcessGone|Render process|chromium.*(crash|kill|oom)|lowmemorykiller|Force finishing|has died|'+PK+r'.*(died|crash)',x,re.I)]
    say(f'--- {tag} pid={pid()!r}'); [say('   ',x[:260]) for x in k[-28:]]
def start():
    sh('am force-stop '+PK); adb('logcat','-c'); sh(f'monkey -p {PK} -c android.intent.category.LAUNCHER 1'); time.sleep(6); p=Page()
    T=time.time()
    while time.time()-T<150:
        try:
            if p.ev("!!window.__runTabletFile"): break
        except Exception as e: say('  load',repr(e)[:150],'pid',pid()); p=Page()
        time.sleep(3)
    else: shot('stuck'); crash('stuck'); raise Exception('page did not load')
    say('page v',p.ev("document.documentElement.innerHTML.match(/APP_V = (\\d+)/)?.[1]"),'UA',p.ev('navigator.userAgent')); return p
def camera(name,page_guard):
    p=start()
    if not page_guard: p.ev("HTMLInputElement.prototype.hasAttribute=function(a){return a==='capture'?false:Element.prototype.hasAttribute.call(this,a)};1")
    p.ev("document.getElementById('tabletBtn').click();1"); time.sleep(1); shot(name+'_1modal'); p0=pid()
    try: p.ev("document.getElementById('tabCamIn').click();1")
    except Exception as e: say('cdp',e)
    time.sleep(5); shot(name+'_2after'); say(name,'allow tapped:',tap('permission_allow_foreground_only|While using')); time.sleep(5); shot(name+'_3')
    f=sh("dumpsys activity activities | grep -m1 -E 'topResumedActivity|mResumedActivity'"); say(name,'top:',f,'pid',p0,'->',pid())
    if PK in f and pid()==p0:
        try: p.ev("document.getElementById('tabCamIn')?.click();1")
        except Exception as e: say(e)
        time.sleep(5); f=sh("dumpsys activity activities | grep -m1 -E 'topResumedActivity|mResumedActivity'"); say(name,'top after 2nd:',f)
    if 'camera' in f.lower():
        for k in range(4): tap('text="NEXT"|text="Next"|permission_allow|While using',1)
        tap('shutter_button',5); shot(name+'_4shot'); tap('done_button|content-desc="Done"',8); shot(name+'_5back'); time.sleep(12)
        try: say(name,'note:',p.ev("document.getElementById('shNote')?.textContent"))
        except Exception as e: say('cdp',e)
        say(name,'pid after photo',pid()); shot(name+'_6end')
    crash(name)
def big(name,mp,w,h):
    p=start(); p0=pid()
    r=None
    try: r=p.ev(f"""(async()=>{{const c=new OffscreenCanvas({w},{h});const g=c.getContext('2d');g.fillStyle='#889';g.fillRect(0,0,{w},{h});for(let i=0;i<400;i++){{g.fillStyle='hsl('+i+',60%,50%)';g.fillRect(Math.random()*{w},Math.random()*{h},300,200);}}const b=await c.convertToBlob({{type:'image/jpeg',quality:.9}});const t=performance.now();const r=await window.__runTabletFile(new File([b],'a.jpg',{{type:'image/jpeg'}}),{{}});return JSON.stringify({{mb:b.size/1e6,ms:performance.now()-t,reason:r.reason||r.ok}})}})()""")
    except Exception as e: r='LOST '+repr(e)
    say(name,mp,'MP ->',r,'pid',p0,'->',pid()); crash(name)
sh('settings put global hidden_api_policy 1')
for apk,g,n in [('old',True,'old_apk_new_page'),('new',False,'new_apk_old_page'),('new',True,'new_apk_new_page')]:
    sh('am force-stop '+PK); adb('uninstall',PK); time.sleep(3); say('install',apk,adb('install','-g' if False else '-r',f'apks/{apk}.apk',t=200).decode()[-40:].strip())
    try: camera(n,g)
    except Exception as e: say(n,'TEST ERR',repr(e)); crash(n)
    push()
for n,mp,w,h in [('p12',12,4000,3000),('p50',50,8160,6120)]:
    try: big(n,mp,w,h)
    except Exception as e: say(n,'TEST ERR',repr(e))
say('mem',sh('dumpsys meminfo '+PK+' | grep TOTAL')); LOG.close()
