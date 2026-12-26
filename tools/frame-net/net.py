import torch,torch.nn as nn,torch.nn.functional as F
def cb(i,o,s=1,g=1): return nn.Sequential(nn.Conv2d(i,o,3,s,1,groups=g,bias=False),nn.BatchNorm2d(o),nn.ReLU(inplace=True))
class IR(nn.Module):       # inverted residual with a wide 5x5 look
    def __init__(s,c,e=3,k=5,d=1):
        super().__init__(); h=c*e; s.f=nn.Sequential(nn.Conv2d(c,h,1,bias=False),nn.BatchNorm2d(h),nn.ReLU(inplace=True),nn.Conv2d(h,h,k,1,(k//2)*d,groups=h,dilation=d,bias=False),nn.BatchNorm2d(h),nn.ReLU(inplace=True),nn.Conv2d(h,c,1,bias=False),nn.BatchNorm2d(c))
    def forward(s,x): return x+s.f(x)
class Net(nn.Module):
    def __init__(s,c=(8,20,40,72,96)):
        super().__init__(); a,b,d,e,f=c
        s.i=cb(3,a); s.d1=cb(a,b,2); s.b1=cb(b,b); s.d2=cb(b,d,2); s.b2=nn.Sequential(IR(d,2),IR(d,2)); s.d3=cb(d,e,2); s.b3=nn.Sequential(IR(e),IR(e),IR(e)); s.d4=cb(e,f,2); s.b4=nn.Sequential(IR(f),IR(f,d=2),IR(f,d=3),IR(f))
        s.u3=nn.Conv2d(f,e,1); s.c3=IR(e); s.u2=nn.Conv2d(e,d,1); s.c2=IR(d,2); s.u1=nn.Conv2d(d,b,1); s.c1=cb(b,b); s.u0=nn.Conv2d(b,a,1); s.c0=cb(a,a); s.o=nn.Conv2d(a,2,1); s.k=nn.Sequential(nn.Linear(f+e,48),nn.ReLU(),nn.Linear(48,5))
    def forward(s,x):
        up=lambda t:F.interpolate(t,scale_factor=2,mode='bilinear',align_corners=False)
        x0=s.i(x); x1=s.b1(s.d1(x0)); x2=s.b2(s.d2(x1)); x3=s.b3(s.d3(x2)); x4=s.b4(s.d4(x3))
        y=s.c3(x3+up(s.u3(x4))); g=torch.cat([x4.mean((2,3)),y.mean((2,3))],1); y=s.c2(x2+up(s.u2(y))); y=s.c1(x1+up(s.u1(y))); y=s.c0(x0+up(s.u0(y))); return s.o(y),s.k(g)
if __name__=='__main__':
    import time; torch.set_num_threads(1); n=Net(); print(sum(p.numel() for p in n.parameters())); x=torch.randn(8,3,240,352)
    from torch.utils.flop_counter import FlopCounterMode
    n.eval()
    with FlopCounterMode(display=False) as f: n(x[:1])
    print(f.get_total_flops()/2e6,'MMac'); n.train()
    for mf in (0,1):
        m=n.to(memory_format=torch.channels_last) if mf else n; z=x.to(memory_format=torch.channels_last) if mf else x
        for _ in range(2): t=time.time(); a,b=m(z); (a.mean()+b.mean()).backward(); print(mf,(time.time()-t)/8,'s/img 1 thread (cpu shared)')
