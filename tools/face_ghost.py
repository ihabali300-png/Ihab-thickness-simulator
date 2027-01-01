# Neutral head for the lens journey (assets/face.glb): MakeHuman base mesh, released as CC0 (2020).
# Cut to the head, scaled so the pupils are 63 mm apart, origin between the eyes, +z forward. Run with Blender's bpy; base.obj from
# github.com/makehumancommunity/makehuman (makehuman/data/3dobjs/base.obj) in /tmp/head.
import bpy, math, json
V=[];G={};g=None
for l in open('/tmp/head/base.obj'):
    if l.startswith('v '): V.append(tuple(map(float,l.split()[1:4])))
    elif l.startswith('g '): g=l[2:].strip()
    elif l.startswith('f '): G.setdefault(g,[]).append([int(t.split('/')[0])-1 for t in l.split()[1:]])
print([k for k in G if 'eye' in k or 'head' in k or 'neck' in k])
def cen(n): I={i for f in G[n] for i in f}; return [sum(V[i][k] for i in I)/len(I) for k in range(3)]
L,R,N=cen('joint-l-eye'),cen('joint-r-eye'),cen('joint-neck'); print(L,R,N)
S=63/abs(L[0]-R[0]); E=[0,(L[1]+R[1])/2,(L[2]+R[2])/2]
T=lambda v:((v[0]-E[0])*S,(v[1]-E[1])*S,(v[2]-E[2])*S)   # mm, origin between the eyes, +z forward
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
def mesh(name,F,keep):
    F=[f for f in F if all(keep(T(V[i])) for i in f)]; I=sorted({i for f in F for i in f}); M={i:k for k,i in enumerate(I)}
    me=bpy.data.meshes.new(name); me.from_pydata([T(V[i]) for i in I],[],[[M[i] for i in f] for f in F]); o=bpy.data.objects.new(name,me); sc.collection.objects.link(o); return o
head=mesh('head',G['body'],lambda p:p[1]>-165 and abs(p[0])<115)
eyes=mesh('eyes',G.get('helper-l-eye',[])+G.get('helper-r-eye',[]),lambda p:True)
for o,lv in ((head,1),(eyes,0)):
    bpy.context.view_layer.objects.active=o
    if lv: m=o.modifiers.new('s','SUBSURF'); m.levels=lv; bpy.ops.object.modifier_apply(modifier='s')
    for p in o.data.polygons: p.use_smooth=True
    xs=[v.co for v in o.data.vertices]; print(o.name,len(xs),len(o.data.polygons),[ (round(min(c[k] for c in xs)),round(max(c[k] for c in xs))) for k in range(3)])
    if o.name=='head':
        d=o.modifiers.new('d','DECIMATE'); d.ratio=.3; bpy.ops.object.modifier_apply(modifier='d'); print('dec',len(o.data.vertices),len(o.data.polygons))
# keep only the outer skin facing forward / sides (drop the mouth cavity behind the lips is invisible anyway)
bpy.ops.export_scene.gltf(filepath='/tmp/head/face.glb',export_format='GLB',export_materials='NONE',export_yup=False,export_texcoords=False,export_normals=True)
