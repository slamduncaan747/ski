"""Renders the menu and HUD art with Cycles: a portrait of every character and an icon for every item.

    blender -b --factory-startup -P tools/blender/icons.py [-- --only pip,rocket]

Reads the exported models (run assets.py first) so portraits always match the in-game skier.
Writes transparent PNGs to src/assets/icons/, then converts them to WebP (needs python3-pil).
"""
import bpy, sys, os, math
from mathutils import Euler
sys.path.append(os.path.dirname(__file__))
from kit import M, Part, srgb, clear_scene, TAU  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'src', 'assets', 'icons')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
only = argv[argv.index('--only') + 1].split(',') if '--only' in argv else None

CHARS = [
    ('pip', '#e8383d', '#ffd43b', 'pompom', '#ffd43b'),
    ('bjorn', '#2f7bff', '#f2f2f2', 'horns', '#f2f2f2'),
    ('koda', '#b86a2e', '#6b3d1f', 'bear', '#8a5530'),
    ('mika', '#a65cff', '#ff9fd2', 'cat', '#ff9fd2'),
    ('rex', '#35c46a', '#1c1e26', 'mohawk', '#ff5a3c'),
    ('dasher', '#18b3b3', '#ff5a3c', 'antlers', '#ff5a3c'),
]

clear_scene()
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'src', 'assets', 'models', 'assets.json'))
objs = {o.name: o for o in bpy.data.objects}
sc = bpy.context.scene


def hide_tree(o, hide):
    o.hide_render = hide
    for c in o.children_recursive:
        c.hide_render = hide


roots = [o for o in bpy.data.objects if o.parent is None]
for r in roots:
    hide_tree(r, True)


def setcol(name, hexc):
    m = bpy.data.materials.get(name)
    if m and m.use_nodes:
        m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*srgb(hexc), 1)


# ---------------------------------------------------------------- stage
sc.render.engine = 'CYCLES'
sc.cycles.samples = 64
sc.cycles.use_denoising = False
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = 320
sc.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in sc.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Filmic'
sc.view_settings.look = 'None'
w = bpy.data.worlds.new('w')
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.75, 0.85, 1.0, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 0.9
sc.world = w
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
sun.data.energy = 3.2
sun.rotation_euler = (math.radians(50), math.radians(-20), math.radians(-35))
sc.collection.objects.link(sun)
rim = bpy.data.objects.new('rim', bpy.data.lights.new('rim', 'AREA'))
rim.data.energy = 220
rim.data.size = 2.5
rim.location = (1.8, 2.4, 2.6)
rim.rotation_euler = (math.radians(-55), math.radians(30), 0)
sc.collection.objects.link(rim)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
sc.collection.objects.link(cam)
sc.camera = cam


def aim(loc, target, lens):
    cam.location = loc
    d = (cam.location - __import__('mathutils').Vector(target))
    cam.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    cam.data.lens = lens


def render(name):
    sc.render.filepath = os.path.join(OUT, name + '.png')
    bpy.ops.render.render(write_still=True)
    print('ICON', name)


# ---------------------------------------------------------------- portraits
skier = objs['skier']
head = objs['head']
hats = {n[4:]: objs[n] for n in objs if n.startswith('hat_') and objs[n].parent is None}
for h in hats.values():
    h.parent = head
    h.matrix_parent_inverse.identity()
    h.location = (0, 0, 0)
    h.rotation_euler = (0, 0, 0)
    h.scale = (1, 1, 1)

# A cheerful pose: right arm punching the air, a slight twist and lean.
pose = {
    'armR': (0.2, -2.5, 0.2), 'armL': (0.5, 0.35, 0.0), 'torso': (0.12, 0.0, -0.18), 'head': (-0.05, 0.0, 0.22),
    'thighL': (-0.5, 0, 0), 'thighR': (-0.5, 0, 0), 'shinL': (0.9, 0, 0), 'shinR': (0.9, 0, 0), 'pelvis': (0.25, 0, 0),
}
for n, r in pose.items():
    if n in objs:
        objs[n].rotation_mode = 'XYZ'
        objs[n].rotation_euler = Euler(r)
objs['pelvis'].location.z -= 0.08

VIEW = [tuple(map(float, argv[argv.index('--view') + 1].split(','))), tuple(map(float, argv[argv.index('--view') + 2].split(','))), float(argv[argv.index('--view') + 3])] if '--view' in argv else [(-0.55, -3.0, 1.75), (0.08, 0, 1.4), 70]
for cid, jacket, accent, hat, hatcol in CHARS:
    if only and cid not in only:
        continue
    hide_tree(skier, False)
    for k, h in hats.items():
        hide_tree(h, k != hat)
    setcol('Jacket', jacket)
    setcol('Accent', accent)
    setcol('Hat', hatcol)
    aim(VIEW[0], VIEW[1], VIEW[2])
    render('char_' + cid)
hide_tree(skier, True)

# ---------------------------------------------------------------- item icons
SNOWM = M('IconSnow', '#eef6ff', 0.55)
SHADE = M('IconSnowShade', '#bcd9ff', 0.6)
REDM = M('IconRed', '#ff3a3a', 0.4)
BLK = M('IconBlack', '#15161c', 0.3)
WHT = M('IconWhite', '#ffffff', 0.3)
ICEM = M('IconIce', '#7fd6ff', 0.08, emit=0.25)


def icon_obj(name, build):
    p = Part()
    build(p)
    me = bpy.data.meshes.new(name)
    p.bm.to_mesh(me)
    for m in p.mats:
        me.materials.append(m)
    for poly in me.polygons:
        poly.use_smooth = True
    o = bpy.data.objects.new(name, me)
    sc.collection.objects.link(o)
    return o


def snowball(p):
    p.ico(SNOWM, (0, 0, 0), 0.55, sub=3, jitter=0.07, seed=3, freq=2.2)


def homing(p):
    p.ico(SNOWM, (0, 0, 0), 0.55, sub=3, jitter=0.05, seed=5, freq=2.2)
    p.cyl(REDM, (0, 0, -0.08), (0, 0, 0.08), 0.575, seg=40)
    for s in (-1, 1):
        p.sphere(WHT, (s * 0.17, -0.47, 0.2), 0.11, scale=(1, 0.5, 1.2))
        p.sphere(BLK, (s * 0.15, -0.53, 0.18), 0.055, scale=(1, 0.5, 1.2))
        p.box(BLK, (s * 0.17, -0.5, 0.36), (0.2, 0.05, 0.05), rot=Euler((0, s * 0.45, 0)))


def icepatch(p):
    p.cyl(ICEM, (0, 0, -0.05), (0, 0, 0.0), 0.75, seg=9)
    for k, (x, y, h, r) in enumerate(((0, 0, 0.9, 0.17), (0.25, 0.1, 0.6, 0.12), (-0.24, 0.15, 0.55, 0.12), (0.05, -0.28, 0.45, 0.1))):
        p.cyl(ICEM, (x, y, 0), (x * 1.3, y * 1.3, h), r, 0.0, seg=6)


items = [('item_snowball', snowball, (0.4, 0.2, 0.0)), ('item_homing', homing, (0.25, 0.0, -0.35)), ('item_ice', icepatch, (0.55, 0, 0.3))]
for name, fn, rot in items:
    if only and name[5:] not in only:
        continue
    o = icon_obj(name, fn)
    o.rotation_euler = Euler(rot)
    aim((0, -3.4, 0.4 if name != 'item_ice' else 0.9), (0, 0, 0.0 if name != 'item_ice' else 0.25), 50)
    render(name)
    o.hide_render = True

if not only or 'rocket' in only:
    rk = objs['rocket']
    hide_tree(rk, False)
    rk.location = (0, 0, 0)
    rk.rotation_mode = 'XYZ'
    rk.rotation_euler = Euler((0.0, math.radians(-50), math.radians(10)))
    aim((0, -3.6, 0.2), (0, 0, 0), 50)
    render('item_rocket')
    hide_tree(rk, True)

# Shrink to WebP for the web build.
try:
    import subprocess
    subprocess.run(['python3', '-c', (
        "from PIL import Image; import glob, os\n"
        f"for f in glob.glob('{OUT}/*.png'):\n"
        "    Image.open(f).save(f[:-4] + '.webp', quality=88, method=6); os.remove(f)\n")], check=True)
except Exception as e:  # noqa: BLE001
    print('WEBP conversion skipped:', e)
