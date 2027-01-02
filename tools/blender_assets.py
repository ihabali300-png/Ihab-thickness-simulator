# Builds assets/studio.hdr (studio environment) and assets/hardware.glb (hinge barrel, nose pad).
# Run: python3 tools/blender_assets.py   (needs: pip install bpy)
import bpy, math, os
from mathutils import Vector
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
B = lambda x, y, z: Vector((x, -z, y))          # three.js (Y up) → Blender (Z up)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def studio():
    reset(); sc = bpy.context.scene
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes['Background']
    geo = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    rng = nt.nodes.new('ShaderNodeMapRange'); ramp = nt.nodes.new('ShaderNodeValToRGB')
    rng.inputs['From Min'].default_value = -1; rng.inputs['From Max'].default_value = 1
    nt.links.new(geo.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], rng.inputs['Value'])
    nt.links.new(rng.outputs[0], ramp.inputs[0]); nt.links.new(ramp.outputs[0], bg.inputs['Color'])
    e = ramp.color_ramp.elements
    e[0].position = 0.0; e[0].color = (0.22, 0.21, 0.20, 1); e[1].position = 1.0; e[1].color = (0.55, 0.57, 0.60, 1)
    m = e.new(0.48); m.color = (0.09, 0.095, 0.10, 1)
    m = e.new(0.66); m.color = (0.30, 0.31, 0.33, 1)
    def box(pos, w_, h_, strength, color=(1, 1, 1)):   # softbox facing the origin
        bpy.ops.mesh.primitive_plane_add(size=1); o = bpy.context.object
        o.location = B(*pos); o.scale = (w_, h_, 1)
        o.rotation_euler = (-o.location).to_track_quat('Z', 'Y').to_euler()
        mt = bpy.data.materials.new('l'); mt.use_nodes = True; n = mt.node_tree
        em = n.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*color, 1); em.inputs['Strength'].default_value = strength
        n.links.new(em.outputs[0], n.nodes['Material Output'].inputs['Surface']); o.data.materials.append(mt)
    box((2.5, 5.0, 5.0), 5.0, 2.6, 5.0)                      # main softbox, front top
    box((-7.0, 1.0, 2.0), 1.1, 6.5, 3.2, (0.90, 0.94, 1.0))  # left strip
    box((7.0, 0.8, -0.5), 0.8, 6.0, 2.6, (1.0, 0.95, 0.88))  # right strip
    box((0.0, 6.0, -5.0), 6.0, 1.2, 3.0)                     # back top, edge highlight
    box((-3.0, 0.2, 7.5), 0.6, 2.4, 1.4)                     # small front accent
    cam = bpy.data.cameras.new('c'); cam.type = 'PANO'; cam.panorama_type = 'EQUIRECTANGULAR'
    co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    co.rotation_euler = (math.radians(90), 0, math.radians(-90))     # centre of the image = +X
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.use_denoising = False
    sc.render.resolution_x = 512; sc.render.resolution_y = 256
    sc.render.image_settings.file_format = 'HDR'; sc.render.filepath = os.path.join(OUT, 'studio.hdr')
    bpy.ops.render.render(write_still=True)

def obj(name, verts, faces, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata([B(*v) for v in verts], [], faces); me.update()
    for p in me.polygons: p.use_smooth = smooth
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o

def lathe(profile, seg=28, axis_y=True):
    verts, faces = [], []
    for r, y in profile:
        for i in range(seg):
            a = 2 * math.pi * i / seg; verts.append((r * math.cos(a), y, -r * math.sin(a)))
    for j in range(len(profile) - 1):
        for i in range(seg):
            a = j * seg + i; b = j * seg + (i + 1) % seg; faces.append((a, b, b + seg, a + seg))
    return verts, faces

def hinge():                       # radius 1, height 4: five knuckles and a slotted screw head
    prof = [(0, -2.05)]
    y = -2.0
    for _ in range(5):
        prof += [(0.86, y), (1.0, y + 0.07), (1.0, y + 0.65), (0.86, y + 0.72), (0.62, y + 0.74), (0.62, y + 0.80)]; y += 0.8
    prof += [(0.72, 2.02), (0.72, 2.2), (0.6, 2.3), (0.0, 2.34)]
    o = obj('hinge', *lathe(prof), smooth=False)
    slot = obj('slot', [(x, y_, z) for y_ in (2.22, 2.6) for x, z in ((-0.8, -0.11), (0.8, -0.11), (0.8, 0.11), (-0.8, 0.11))],
               [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], False)
    md = o.modifiers.new('s', 'BOOLEAN'); md.object = slot; md.operation = 'DIFFERENCE'
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='s')
    bpy.data.objects.remove(slot)

def nose_pad():                    # oval silicone pad 4.6 × 9.4 × 1.5 mm, narrower at the top, domed toward the nose
    seg, rings, verts, faces = 40, [], [], []
    for t in range(0, 17):
        ph = -math.pi / 2 + math.pi * t / 16; c, s = math.cos(ph), math.sin(ph)
        for i in range(seg):
            a = 2 * math.pi * i / seg; sx, sy = math.cos(a), math.sin(a)
            rad = abs(c) ** 0.55                       # flat faces, round rim
            x = 2.3 * sx * rad * (1 - 0.18 * max(0, sy)); yy = 4.7 * sy * rad
            z = (0.55 if s > 0 else 0.95) * math.copysign(abs(s) ** 0.9, s)
            verts.append((x, yy, z))
    for j in range(16):
        for i in range(seg):
            a = j * seg + i; b = j * seg + (i + 1) % seg; faces.append((a, b, b + seg, a + seg))
    obj('pad', verts, faces)
    v, f = lathe([(0, 0.35), (1.0, 0.4), (0.95, 0.75), (0.55, 0.95), (0, 1.0)], 24)   # metal insert on the arm side
    obj('padcore', [(x, -z * 1.7 + 1.6, y) for x, y, z in v], f)

def mount():                       # rimless drill mount, faces +Z: washer, domed screw head, slot (radius 1.4)
    prof = [(0, -0.05), (1.4, 0.0), (1.4, 0.22), (1.2, 0.34), (0.98, 0.36), (0.98, 0.72), (0.82, 0.92), (0.45, 1.02), (0.0, 1.05)]
    v, f = lathe(prof, 28)
    o = obj('mount', [(x, -z, y) for x, y, z in v], f, smooth=False)
    slot = obj('slot', [(x, y, z) for z in (0.75, 1.4) for x, y in ((-1.1, -0.13), (1.1, -0.13), (1.1, 0.13), (-1.1, 0.13))],
               [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], False)
    md = o.modifiers.new('s', 'BOOLEAN'); md.object = slot; md.operation = 'DIFFERENCE'
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='s')
    bpy.data.objects.remove(slot)

# ---- rimless set, measured on a real frame (Spectus Benjamin 50-18-140, parts photographed one by one on the tablet rulers, 2 Jan 2027) ----
# local axes of every part: x = away from the nose (pads: towards the nose), y = up, z = forward. mm
def sweep(name, path, secs, n=24, p=2.3, cap=True):     # path: points; secs: (width across, height) at every point; superellipse section, height always upright
    P = [Vector(q) for q in path]; verts, faces = [], []; up = Vector((0, 1, 0))
    for i, c in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized(); side = t.cross(up); side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0)); u = side.cross(t).normalized(); w, h = secs[i]
        for k in range(n):
            a = 2 * math.pi * k / n; ca, sa = math.cos(a), math.sin(a)
            verts.append(tuple(c + side * (w / 2 * math.copysign(abs(ca) ** (2 / p), ca)) + u * (h / 2 * math.copysign(abs(sa) ** (2 / p), sa))))
    for i in range(len(P) - 1):
        for k in range(n):
            a = i * n + k; b = i * n + (k + 1) % n; faces.append((a, b, b + n, a + n))
    if cap: faces += [tuple(range(n - 1, -1, -1)), tuple(range((len(P) - 1) * n, len(P) * n))]
    return obj(name, verts, faces)

def spline(keys, step):         # Catmull-Rom through (x, y, z, w, h), even steps, with rounded ends when r0 / r1 are given
    K = [keys[0]] + list(keys) + [keys[-1]]; out = []
    for i in range(1, len(K) - 2):
        a, b, c, d = K[i - 1:i + 3]; L = math.dist(b[:3], c[:3]); m = max(1, round(L / step))
        for j in range(m):
            t = j / m; out.append([0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3) for q in range(5)])
    out.append(list(keys[-1])); return out

def rounded(K, r0=0, r1=0):     # soft ends: the section shrinks on a quarter circle over the last r mm
    d = [0]
    for a, b in zip(K, K[1:]): d.append(d[-1] + math.dist(a[:3], b[:3]))
    T = d[-1]; o = []
    def at(s):
        for i in range(len(d) - 1):
            if d[i + 1] >= s: break
        f = (s - d[i]) / max(1e-9, d[i + 1] - d[i]); return [K[i][q] + (K[i + 1][q] - K[i][q]) * f for q in range(5)]
    S = sorted(set([r0 * (1 - math.cos(j / 7 * math.pi / 2)) for j in range(8)] * (r0 > 0) + [T - r1 * (1 - math.cos(j / 7 * math.pi / 2)) for j in range(8)] * (r1 > 0) + [v for v in d if r0 < v < T - r1] + ([0] if not r0 else []) + ([T] if not r1 else [])))
    for s in S:
        q = at(s); k = 1
        if r0 and s < r0: k = math.sqrt(max(0.0009, 1 - (1 - s / r0) ** 2))
        if r1 and s > T - r1: k = math.sqrt(max(0.0009, 1 - (1 - (T - s) / r1) ** 2))
        o.append([*q[:3], q[3] * k, q[4] * k])
    return o

def part(name, keys, step=0.6, r0=0, r1=0, **kw):
    K = rounded(spline(keys, step), r0, r1); return sweep(name, [q[:3] for q in K], [q[3:] for q in K], **kw)

def boxy(name, sx, sy, sz, at, bevel, seg=4):
    v = [(at[0] + x * sx / 2, at[1] + y * sy / 2, at[2] + z * sz / 2) for z in (-1, 1) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    o = obj(name, v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    md = o.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = seg; md.limit_method = 'NONE'
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='b'); return o

def screw(r, h, seg=26):        # small slotted head, axis +y, sitting on y = 0
    v, f = lathe([(r, -0.05), (r, h * 0.55), (r * 0.9, h * 0.9), (r * 0.72, h), (0, h)], seg); o = obj('sc', v, f, smooth=False)
    sl = obj('slot', [(x, y, z) for y in (h * 0.45, h + 0.5) for x, z in ((-r * 1.1, -r * 0.13), (r * 1.1, -r * 0.13), (r * 1.1, r * 0.13), (-r * 1.1, r * 0.13))], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], False)
    md = o.modifiers.new('s', 'BOOLEAN'); md.object = sl; md.operation = 'DIFFERENCE'; bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='s'); bpy.data.objects.remove(sl); return o

def join(name, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); o = bpy.context.object; o.name = name; o.data.name = name; return o

def move(o, v): o.data.transform(__import__('mathutils').Matrix.Translation(B(*v))); return o
def turn(o, ang, axis): o.data.transform(__import__('mathutils').Matrix.Rotation(ang, 4, B(*axis))); return o

def rimless():
    HX, HZ = 5.6, -9.6                                   # hinge pin, from the point where the bar crosses the lens edge
    bar = part('bar', [(-7.1, 0, 0.75, 1.42, 1.72), (-4, 0, 0.75, 1.42, 1.72), (-1, 0, 0.75, 1.42, 1.72), (0.7, 0, 0.66, 1.42, 1.74), (2.5, 0, -0.5, 1.42, 1.78), (4.0, 0, -2.6, 1.42, 1.85), (5.1, 0, -5.4, 1.5, 2.05), (5.5, 0, -7.6, 1.9, 2.4), (HX, 0, HZ + 0.6, 2.3, 2.6)], 0.45, r0=0.7)
    k = []
    for y0, y1 in ((-1.45, -0.56), (-0.5, 0.5), (0.56, 1.45)):
        v, f = lathe([(0, y0), (1.1, y0), (1.2, y0), (1.29, y0 + 0.03), (1.35, y0 + 0.09), (1.38, y0 + 0.17), (1.38, y0 + 0.22), (1.38, y1 - 0.22), (1.38, y1 - 0.17), (1.35, y1 - 0.09), (1.29, y1 - 0.03), (1.2, y1), (1.1, y1), (0, y1)], 32); k.append(move(obj('kn', v, f, smooth=True), (HX, 0, HZ)))
    join('rl_end', [bar, *k])
    a = move(screw(0.92, 0.26), (HX, 1.44, HZ)); b = move(turn(screw(0.92, 0.26), math.pi, (1, 0, 0)), (HX, -1.44, HZ)); join('rl_screw', [a, b])
    part('rl_temple', [(0.05, 0, -0.5, 2.3, 2.5), (0.05, 0, -2.2, 2.2, 2.5), (0, 0, -5, 1.75, 2.25), (0, 0, -9, 1.2, 1.95), (0, 0, -14, 1.0, 1.8), (0, 0, -36, 0.95, 1.7), (0, 0, -64, 0.95, 1.65)], 1.3)
    keys = [(0, 0, -62, 2.25, 3.0), (0, 0, -70, 2.35, 3.2), (0, 0, -80, 2.45, 3.45), (0, -0.3, -88, 2.5, 3.6)]
    y, z, an = -0.3, -88.0, 0.04                          # the bend behind the ear, then a nearly straight drop
    for i in range(12):
        an = min(0.68, an + 0.085); y -= 4 * math.sin(an); z -= 4 * math.cos(an); keys.append((0, y, z, 2.5 - 0.03 * i, 3.7 + 0.085 * i))
    part('rl_sleeve', keys, 1.6, r0=0.35, r1=1.7, n=26, p=2.5)
    # clear double plug behind the lens, two pins through it
    c = []
    for x in (-1.42, 1.42):
        v, f = lathe([(0, 0), (1.3, 0), (1.3, 0.95), (1.16, 1.3), (0.9, 1.45), (0.62, 1.45), (0.62, 1.2), (0, 1.2)], 28); c.append(obj('cl', [(vx + x, vz, -vy) for vx, vy, vz in v], f))
    c.append(boxy('cb', 2.9, 2.0, 1.05, (0, 0, -0.52), 0.25)); join('rl_clip', c)
    prof = [(0, 0)]
    for i in range(6): prof += [(0.42, i / 6 + 0.01), (0.56, i / 6 + 0.05), (0.56, i / 6 + 0.11), (0.42, i / 6 + 0.15)]
    prof += [(0.5, 1.0), (0, 1.0)]; v, f = lathe(prof, 20); obj('rl_pin', [(x, z, -y_) for x, y_, z in v], f)   # 1 long, stretched to the lens
    # nose pad: soft oval, its face looks along +x; a stiff plate inside; the clamp box with its screw
    seg, rings, verts, faces = 44, 18, [], []
    for t in range(rings + 1):
        ph = -math.pi / 2 + math.pi * t / rings; co, si = math.cos(ph), math.sin(ph); rad = abs(co) ** 0.5
        for i in range(seg):
            a = 2 * math.pi * i / seg; sx, sy = math.cos(a), math.sin(a); w = 3.3 * (1 - 0.2 * max(0, sy) ** 1.5)
            yy = 6.4 * sy * rad; verts.append(((1.05 if si > 0 else 0.8) * math.copysign(abs(si) ** 0.85, si) - 0.028 * yy * yy * 0.35 * (1 if si > 0 else 0.6), yy, w * sx * rad))
    for j in range(rings):
        for i in range(seg):
            a = j * seg + i; b_ = j * seg + (i + 1) % seg; faces.append((a, b_, b_ + seg, a + seg))
    obj('rl_pad', verts, faces)
    boxy('rl_plate', 0.5, 5.6, 2.5, (-0.25, 0.4, 0), 0.22, 3)
    bx = boxy('bx', 2.3, 2.7, 2.5, (0, 0, 0), 0.55, 5); st = boxy('st', 1.2, 1.5, 1.4, (1.3, 0, 0), 0.25, 3); join('rl_box', [bx, st])
    move(turn(screw(0.62, 0.22), math.pi / 2, (1, 0, 0)), (-0.1, 0, 1.22)).name = 'rl_boxscrew'

def hardware():
    reset(); hinge(); nose_pad(); mount(); rimless()
    for o in bpy.context.scene.collection.objects: o.data.name = o.name
    for o in bpy.context.scene.collection.objects:
        bpy.context.view_layer.objects.active = o; o.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.remove_doubles(threshold=0.001); bpy.ops.mesh.normals_make_consistent(inside=False)
        bpy.ops.object.mode_set(mode='OBJECT'); o.select_set(False)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'hardware.glb'), export_format='GLB', export_materials='NONE', export_yup=True)

import sys
if 'hardware' not in sys.argv: studio()
hardware()
