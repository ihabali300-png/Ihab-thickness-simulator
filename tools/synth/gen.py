# Synthetic "frame on the IHAB mat v3" photos with exact ground truth (inner opening, outer rim, A/B/DBL).
# Run: bvenv/bin/python gen.py OUTDIR START COUNT
import bpy, bmesh, math, random, json, sys, os
import numpy as np
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
from shapely.geometry import Polygon, box
from shapely.ops import unary_union
from shapely import affinity

OUT, START, COUNT = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
os.makedirs(OUT, exist_ok=True)
HERE = os.path.dirname(os.path.abspath(__file__))
PW, PH = 297.0, 210.0
ZONES = {'dark': (148.5, 55.75), 'light': (148.5, 154.5)}

def W(px, py, z=0.0):  # page mm (y down) -> world
    return (px, -py, z)

# ---------- shapes ----------
def lens_opening(A, B, rng):
    n = rng.uniform(2.2, 5.0)                       # roundness (2 = ellipse, 5 = rounded rect)
    th = np.linspace(0, 2 * np.pi, 360, endpoint=False)
    c, s = np.cos(th), np.sin(th)
    x = np.sign(c) * np.abs(c) ** (2 / n); y = np.sign(s) * np.abs(s) ** (2 / n)
    # asymmetries: flatter top, cut nasal-bottom, lifted temporal-top (cat-eye), D-shape bottom
    top = rng.uniform(0.0, 0.25); y = np.where(y > 0, y * (1 - top * (1 - np.abs(x) ** 2)), y)
    nb = rng.uniform(0.0, 0.25); m = (x < 0) & (y < 0); x = np.where(m, x * (1 - nb * np.abs(y)), x)
    ce = rng.uniform(-0.05, 0.18); y = y + ce * np.clip(x, 0, 1) ** 2 * np.clip(y + 0.3, 0, 1.3)
    bt = rng.uniform(0.0, 0.2); y = np.where(y < 0, y * (1 - bt * np.abs(x) ** 3), y)
    x = (x - (x.max() + x.min()) / 2) / (x.max() - x.min()) * A
    y = (y - (y.max() + y.min()) / 2) / (y.max() - y.min()) * B
    return np.stack([x, y], 1)          # x>0 = temporal side, y up

def normals(P):
    t = np.roll(P, -2, 0) - np.roll(P, 2, 0); nrm = np.stack([t[:, 1], -t[:, 0]], 1)
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9
    c = P.mean(0); flip = ((P - c) * nrm).sum(1) < 0; nrm[flip] *= -1
    return nrm

def rim_widths(P, rng):
    ws, wt, wb = rng.uniform(1.8, 5.0), rng.uniform(2.2, 6.5), rng.uniform(1.4, 4.5)
    ang = np.arctan2(P[:, 1], P[:, 0]); s = np.sin(ang)
    w = ws + (wt - ws) * np.clip(s, 0, 1) ** 1.5 + (wb - ws) * np.clip(-s, 0, 1) ** 1.5
    return w

def offset(P, w):
    Q = P + normals(P) * w[:, None]
    poly = Polygon(Q).buffer(0)
    if poly.geom_type != 'Polygon': poly = max(poly.geoms, key=lambda g: g.area)
    return poly.buffer(0.4, join_style=1).buffer(-0.4, join_style=1)

# ---------- blender helpers ----------
def mesh_from_poly(name, poly, z0, z1, mat):
    bm = bmesh.new(); edges = []
    rings = [list(poly.exterior.coords)[:-1]] + [list(r.coords)[:-1] for r in poly.interiors]
    for r in rings:
        vs = [bm.verts.new((x, y, z0)) for x, y in r]
        for i in range(len(vs)): edges.append(bm.edges.new((vs[i], vs[(i + 1) % len(vs)])))
    bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=edges)
    for f in bm.faces: f.normal_update()
    ret = bmesh.ops.extrude_face_region(bm, geom=list(bm.faces))
    for v in [e for e in ret['geom'] if isinstance(e, bmesh.types.BMVert)]: v.co.z = z1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); ob.data.materials.append(mat)
    for p in me.polygons: p.use_smooth = False
    bev = ob.modifiers.new('bev', 'BEVEL'); bev.width = 0.35; bev.segments = 2; bev.limit_method = 'ANGLE'
    return ob

def principled(name, **kw):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    for k, v in kw.items():
        key = {'base': 'Base Color', 'rough': 'Roughness', 'trans': 'Transmission Weight', 'ior': 'IOR', 'coat': 'Coat Weight', 'alpha': 'Alpha', 'spec': 'Specular IOR Level'}[k]
        b.inputs[key].default_value = (*v, 1) if k == 'base' else v
    return m

def shadow_pass(m, t):   # caustics are off → let shadow rays pass through glass/clear plastic (fraction t)
    nt = m.node_tree; b = nt.nodes['Principled BSDF']; out = nt.nodes['Material Output']
    lp = nt.nodes.new('ShaderNodeLightPath'); tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mix = nt.nodes.new('ShaderNodeMixShader')
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = t
    nt.links.new(lp.outputs['Is Shadow Ray'], mul.inputs[0]); nt.links.new(mul.outputs[0], mix.inputs[0])
    nt.links.new(b.outputs[0], mix.inputs[1]); nt.links.new(tr.outputs[0], mix.inputs[2]); nt.links.new(mix.outputs[0], out.inputs['Surface'])
    return m

def frame_material(kind, rng):
    if kind == 'clear':
        t = rng.uniform(0.9, 1.0); return shadow_pass(principled('clear', base=(t, t, min(1, t + 0.02)), rough=rng.uniform(0.0, 0.08), trans=1.0, ior=1.49), rng.uniform(0.6, 0.85))
    if kind == 'tint':
        c = rng.choice([(0.55, 0.38, 0.28), (0.45, 0.45, 0.48), (0.75, 0.55, 0.55), (0.5, 0.42, 0.3), (0.35, 0.4, 0.55)])
        return shadow_pass(principled('tint', base=c, rough=rng.uniform(0.05, 0.25), trans=rng.uniform(0.6, 0.95), ior=1.49, coat=0.4), rng.uniform(0.4, 0.7))
    if kind == 'dark':
        v = rng.uniform(0.004, 0.03); return principled('dark', base=(v, v, v * rng.uniform(1, 1.6)), rough=rng.uniform(0.2, 0.45), coat=rng.uniform(0.0, 0.3), spec=0.25)
    c = [rng.uniform(0.05, 0.6) for _ in range(3)]
    return principled('color', base=tuple(c), rough=rng.uniform(0.15, 0.4), coat=0.5)

def paper_material():
    m = bpy.data.materials.new('paper'); m.use_nodes = True; nt = m.node_tree
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = bpy.data.images.load(os.path.join(HERE, 'mat3.png')); tex.interpolation = 'Cubic'
    b = nt.nodes['Principled BSDF']; nt.links.new(tex.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.75
    return m

def plane(name, x0, y0, x1, y1, z, mat, uv=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [], [(0, 1, 2, 3)])
    if uv:
        me.uv_layers.new(); d = me.uv_layers[0].data
        for i, (u, v) in enumerate([(0, 1), (1, 1), (1, 0), (0, 0)]): d[i].uv = (u, v)
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); ob.data.materials.append(mat); return ob

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
    sc.cycles.samples = 28; sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 10; sc.cycles.transmission_bounces = 10; sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False
    sc.unit_settings.scale_length = 0.001
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.exposure = 1.3
    return sc

# ---------- one sample ----------
def make(idx):
    rng = random.Random(1000 + idx); nrng = np.random.default_rng(1000 + idx)
    sc = reset()
    kind = rng.choices(['clear', 'tint', 'dark', 'color'], [0.4, 0.2, 0.3, 0.1])[0]
    zone = ('dark' if kind in ('clear', 'tint') else 'light') if rng.random() > 0.15 else rng.choice(['dark', 'light'])
    A = rng.uniform(44, 57); B = rng.uniform(33, 48); DBL = rng.uniform(14, 22)
    Aop, Bop = A - 1.0, B - 1.0                     # visible opening = lens minus the groove (app adds 1 mm back)
    P = lens_opening(Aop, Bop, rng); w = rim_widths(P, rng)
    rim = offset(P, w); gapop = DBL + 1.0
    cxR = gapop / 2 + Aop / 2                       # lens centres (frame coords, x right)
    def place(Q, side): return np.stack([side * Q[:, 0] + side * cxR, Q[:, 1]], 1)
    Ls = [place(P, 1), place(P, -1)]
    rims = [Polygon(np.stack([s * np.array(rim.exterior.coords)[:, 0] + s * cxR, np.array(rim.exterior.coords)[:, 1]], 1)) for s in (1, -1)]
    topy = P[:, 1].max(); bh = rng.uniform(3.0, 7.0); by = rng.uniform(0.35, 0.8) * topy
    bridge = box(-gapop / 2 - 4, by - bh / 2, gapop / 2 + 4, by + bh / 2)
    ey0, ey1 = rng.uniform(0.1, 0.45) * topy, rng.uniform(0.6, 0.95) * topy; ext = rng.uniform(2.5, 6.5)
    eps = []
    for s in (1, -1):
        xo = (np.array(rims[0 if s == 1 else 1].exterior.coords)[:, 0] * s).max()
        eps.append(box(min(s * (xo - 3), s * (xo + ext)), ey0, max(s * (xo - 3), s * (xo + ext)), ey1))
    front = unary_union(rims + [bridge] + eps).buffer(0.6, join_style=1).buffer(-0.6, join_style=1)
    for L in Ls: front = front.difference(Polygon(L))
    # place on the mat: centre in the zone, small jitter/rotation
    zx, zy = ZONES[zone]; fx = zx + rng.uniform(-10, 10); fy = zy + rng.uniform(-5, 5); rot = rng.uniform(-4, 4)
    def to_page(g):   # frame coords (y up, mm) -> page (y down)
        g = affinity.rotate(g, rot, origin=(0, 0)); g = affinity.scale(g, 1, -1, origin=(0, 0)); return affinity.translate(g, fx, fy)
    def pts_page(Q): return np.array(to_page(Polygon(Q)).exterior.coords)[:-1]
    def to_world(g): return affinity.scale(g, 1, -1, origin=(0, 0))
    depth = rng.uniform(3.0, 5.5)
    fm = frame_material(kind, rng)
    mesh_from_poly('front', to_world(to_page(front)), 0.05, depth, fm)
    lm = bpy.data.materials.new('lens'); lm.use_nodes = True; nt = lm.node_tree; nt.nodes.remove(nt.nodes['Principled BSDF'])
    tr_ = nt.nodes.new('ShaderNodeBsdfTransparent'); gl = nt.nodes.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = 0.02
    fr = nt.nodes.new('ShaderNodeFresnel'); fr.inputs['IOR'].default_value = 1.5; mx = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(fr.outputs[0], mx.inputs[0]); nt.links.new(tr_.outputs[0], mx.inputs[1]); nt.links.new(gl.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], nt.nodes['Material Output'].inputs['Surface'])   # thin flat lens: see-through + reflections
    for L in Ls:
        lp = Polygon(L).buffer(0.5)
        mesh_from_poly('lens', to_world(to_page(lp)), depth * 0.3, depth * 0.3 + rng.uniform(1.4, 2.4), lm)
    # temples: from each endpiece, going outward then lying away (rising off the paper)
    tm = fm if rng.random() < 0.8 else frame_material(rng.choice(['dark', 'color', 'clear']), rng)
    for e, s in zip(eps, (1, -1)):
        x0 = e.bounds[2] if s == 1 else e.bounds[0]; yc = (ey0 + ey1) / 2
        ang = math.radians(rng.uniform(-100, -60)) if s == 1 else math.radians(rng.uniform(-120, -80) - 0)
        dx, dy = math.cos(ang), math.sin(ang); dx = abs(dx) * s * rng.uniform(0.2, 1.0)
        L = rng.uniform(110, 140); tw = rng.uniform(3.5, 6)
        nl = math.hypot(dx, dy); ux, uy = dx / nl, dy / nl; px, py = -uy * tw / 2, ux * tw / 2
        tp = Polygon([(x0 + px, yc + py), (x0 + ux * L + px, yc + uy * L + py), (x0 + ux * L - px, yc + uy * L - py), (x0 - px, yc - py)]).buffer(0)
        mesh_from_poly('temple', to_world(to_page(tp)), depth + 2, depth + 5, tm)
    # paper + table
    plane('paper', 0, 0, PW, -PH, 0, paper_material())
    tcol = rng.choice([(0.55, 0.4, 0.28), (0.85, 0.85, 0.85), (0.08, 0.2, 0.12), (0.3, 0.3, 0.32)])
    plane('table', -600, 600, 900, -800, -0.2, principled('table', base=tcol, rough=0.6), uv=False)
    # lights: big soft ceiling + a few downlights (give the glare spots seen in the photos)
    world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = rng.uniform(0.7, 1.3)   # ceiling = soft even light
    def area(loc, size, energy):
        ld = bpy.data.lights.new('a', 'AREA'); ld.shape = 'DISK'; ld.size = size; ld.energy = energy
        o = bpy.data.objects.new('a', ld); o.location = loc; bpy.context.collection.objects.link(o)
        o.rotation_euler = (Vector((148, -105, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    for _ in range(rng.randint(2, 4)):   # store downlights: shadows + the small glare spots on the lenses
        area((148 + rng.uniform(-700, 700), -105 + rng.uniform(-700, 700), rng.uniform(1600, 2600)), rng.uniform(15, 40), rng.uniform(1.5e6, 4e6))
    # camera (phone): above the mat, small tilt, any roll; all 4 markers in view
    cd = bpy.data.cameras.new('cam'); cd.lens = 26; cd.sensor_width = 36; cd.clip_start = 10; cd.clip_end = 5000
    cam = bpy.data.objects.new('cam', cd); bpy.context.collection.objects.link(cam); sc.camera = cam
    portrait = rng.random() < 0.75
    sc.render.resolution_x, sc.render.resolution_y = (1500, 2000) if portrait else (2000, 1500)
    tgt = Vector((148.5 + rng.uniform(-15, 15), -105 + rng.uniform(-12, 12), 0)); roll = rng.uniform(0, 2 * math.pi)
    tilt = math.radians(rng.uniform(0, 9)); taz = rng.uniform(0, 2 * math.pi)
    corners = [Vector(W(x, y)) for x, y in [(0, 0), (PW, 0), (PW, PH), (0, PH)]]
    for dist in np.arange(rng.uniform(220, 300), 700, 10):
        d = Vector((math.sin(tilt) * math.cos(taz), math.sin(tilt) * math.sin(taz), math.cos(tilt)))
        cam.location = tgt + d * dist
        q = (tgt - cam.location).to_track_quat('-Z', 'Y'); cam.rotation_euler = q.to_euler(); cam.rotation_euler.rotate_axis('Z', roll)
        bpy.context.view_layer.update()
        if all(0.03 < c.x < 0.97 and 0.03 < c.y < 0.97 for c in [world_to_camera_view(sc, cam, k) for k in corners]): break
    name = f's{idx:04d}'
    sc.render.filepath = os.path.join(OUT, name + '.jpg'); sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 90
    bpy.ops.render.render(write_still=True)
    # ground truth in page mm (y down). Excluded angles = where bridge / endpiece join the rim.
    gt = {'kind': kind, 'zone': zone, 'A': A, 'B': B, 'DBL': DBL, 'lenses': []}
    for Lq, rp in zip(Ls, rims):
        inner = pts_page(Lq); outer = np.array(to_page(rp).exterior.coords)[:-1]
        gt['lenses'].append({'inner': inner.round(3).tolist(), 'outer': outer.round(3).tolist()})
    gt['bridge'] = np.array(to_page(bridge).exterior.coords).round(2).tolist()
    gt['endpieces'] = [np.array(to_page(e).exterior.coords).round(2).tolist() for e in eps]
    json.dump(gt, open(os.path.join(OUT, name + '.json'), 'w'))

for i in range(START, START + COUNT):
    make(i); print('done', i, flush=True)
