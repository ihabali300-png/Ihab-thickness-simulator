import json, sys, numpy as np
R=[json.loads(l) for l in open(sys.argv[1])]
def show(rows, tag):
    ok=[r for r in rows if r.get('A')]
    eA=[abs(r['A']-r['A_gt']) for r in ok]; eB=[abs(r['B']-r['B_gt']) for r in ok]; eD=[abs(r['D']-r['D_gt']) for r in ok if r.get('D')]
    inn=[r['inner_mm'] for r in ok if r.get('inner_mm') is not None]; out=[r['outer_mm'] for r in ok if r.get('outer_mm') is not None]; bias=[r['outer_bias'] for r in ok if r.get('outer_bias') is not None]
    f=lambda a: f"{np.mean(a):.2f}" if a else '-'
    print(f"{tag:12s} n={len(rows)} auto={len(ok)} |A|={f(eA)} A<=1.5:{sum(e<=1.5 for e in eA)} |B|={f(eB)} |DBL|={f(eD)} inner={f(inn)} outer={f(out)} bias={f(bias)}")
show(R,'ALL')
for k in ['clear','tint','dark','color']: show([r for r in R if r['kind']==k], k)
for z in ['dark','light']: show([r for r in R if r['zone']==z], 'zone '+z)
