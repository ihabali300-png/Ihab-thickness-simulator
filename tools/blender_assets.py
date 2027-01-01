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

def hardware():
    reset(); hinge(); nose_pad(); mount()
    for o in bpy.context.scene.collection.objects:
        bpy.context.view_layer.objects.active = o; o.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.remove_doubles(threshold=0.001); bpy.ops.mesh.normals_make_consistent(inside=False)
        bpy.ops.object.mode_set(mode='OBJECT'); o.select_set(False)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'hardware.glb'), export_format='GLB', export_materials='NONE', export_yup=True)

import sys
if 'hardware' not in sys.argv: studio()
hardware()
