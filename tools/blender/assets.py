"""Builds every 3D model in the game and exports them to src/assets/models/assets.json (glTF JSON).

    blender -b --factory-startup -P tools/blender/assets.py [-- --preview out.png]

Each asset is a root object named after it (the game looks them up by name). Materials are plain colours;
the game merges each asset into one vertex-coloured mesh for instancing. Material names starting with
'glow' stay emissive, 'Jacket'/'Accent'/'Hat' are recoloured per character.
"""
import bpy, sys, os, math, random
from mathutils import Vector, Matrix, Euler
sys.path.append(os.path.dirname(__file__))
from kit import M, Part, empty, clear_scene, export_glb, TAU  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
clear_scene()

# ---------------------------------------------------------------- palette
SNOW = M('Snow', '#f3f7ff', 0.9)
PINE = [M('PineA', '#2e8050', 0.85), M('PineB', '#226540', 0.85), M('PineC', '#2c6f63', 0.85)]
BARK = M('Bark', '#6e4a32', 0.9)
ROCK = M('Rock', '#8f95a6', 0.9)
ROCKD = M('RockDark', '#6a7080', 0.9)
SAND = M('Sand', '#efb57c', 0.9)
RUST = M('Rust', '#cf6a3f', 0.9)
CLAY = M('Clay', '#9e472f', 0.9)
CREAM = M('Cream', '#f6dcb4', 0.9)
ICE = M('Ice', '#a9ddff', 0.25)
GCRY = M('glowCrystal', '#62e6ff', 0.2, emit=1.2)
GCRYP = M('glowCrystalPink', '#c79bff', 0.2, emit=1.2)
WOOD = M('Wood', '#8e5c3b', 0.85)
WOODD = M('WoodDark', '#5b3a26', 0.85)
STONE = M('Stone', '#a39b8e', 0.9)
GWIN = M('glowWindow', '#ffd27e', 0.5, emit=2.0)
GLAMP = M('glowLamp', '#ffc35a', 0.5, emit=3.0)
RED = M('Red', '#e8383d', 0.5)
WHITE = M('White', '#ffffff', 0.6)
BLACK = M('Black', '#1c1e26', 0.6)
ORANGE = M('Orange', '#ff8a1c', 0.55)
YELLOW = M('Yellow', '#ffd43b', 0.55)
BLUE = M('Blue', '#2f7bff', 0.5)
GREEN = M('Green', '#35c46a', 0.6)
GOLD = M('Gold', '#f4c13d', 0.3, metal=0.8)
STEEL = M('Steel', '#b7bfcc', 0.35, metal=0.7)
SKIN = M('Skin', '#f2c6a2', 0.7)
JACKET = M('Jacket', '#ffffff', 0.6)
PANTS = M('Pants', '#30364a', 0.75)
ACCENT = M('Accent', '#ffffff', 0.4)
HAT = M('Hat', '#ffffff', 0.85)
GLOVE = M('Glove', '#262a35', 0.8)
BOOT = M('Boot', '#2a2f3c', 0.5)
LENS = M('Lens', '#ffae3d', 0.15, metal=0.7)
HORN = M('Horn', '#efe3c4', 0.6)
PINK = M('Pink', '#ff9fb4', 0.7)
CARROT = M('Carrot', '#ff7a1a', 0.6)
COAL = M('Coal', '#202020', 0.9)
TRUSS = M('Truss', '#d9dde6', 0.4, metal=0.5)

assets = []


def asset(name):
    ob = empty(name)
    assets.append(ob)
    return ob


# ---------------------------------------------------------------- trees
def pine(name, h, r, tiers, snow, seed, mat, tall=1.0):
    rnd = random.Random(seed)
    root = asset(name)
    p = Part()
    p.cyl(BARK, (0, 0, -0.3), (0, 0, h * 0.2), r * 0.12, r * 0.08, seg=7)
    for i in range(tiers):
        t = i / tiers
        z0 = h * (0.13 + 0.74 * t)
        tr = r * (1 - 0.7 * t) * rnd.uniform(0.94, 1.05)
        th = h * 0.34 * (1 - 0.3 * t) * tall
        rot = rnd.uniform(0, TAU)
        n = 7 if i < tiers - 1 else 6
        p.star_cone(mat, (0, 0, z0), tr, th, n=n, rot=rot, zig=0.32, droop=th * 0.16, rnd=rnd, cap=False)
        if snow > 0:
            sh = th * snow
            sr = tr * (sh / th) * 1.28
            p.star_cone(SNOW, (0, 0, z0 + th - sh + th * 0.06), sr, sh * 0.98, n=n, rot=rot, zig=0.28, droop=sh * 0.22, rnd=rnd, cap=False)
    p.build(name + '_mesh', root)
    return root


pine('pine_a', 8.0, 2.6, 4, 0.42, 1, PINE[0])
pine('pine_b', 11.0, 2.9, 5, 0.38, 2, PINE[1], tall=0.95)
pine('pine_c', 5.5, 2.4, 3, 0.5, 3, PINE[2])
pine('pine_snow', 7.5, 2.7, 4, 0.78, 4, PINE[1])


def dead_tree(name, seed):
    rnd = random.Random(seed)
    root = asset(name)
    p = Part()
    p.cyl(WOODD, (0, 0, -0.3), (0.2, 0, 4.5), 0.28, 0.1, seg=7)
    for k in range(6):
        z = rnd.uniform(1.6, 4.0)
        a = rnd.uniform(0, TAU)
        L = rnd.uniform(1.0, 2.0) * (1.2 - z / 6)
        b = (math.cos(a) * L, math.sin(a) * L, z + L * 0.7)
        p.cyl(WOODD, (0.07 * z / 4.5, 0, z), b, 0.09, 0.03, seg=5)
    p.build(name + '_mesh', root)


dead_tree('dead_tree', 5)


def bush(name, seed, mat):
    root = asset(name)
    p = Part()
    vs = p.ico(mat, (0, 0, 0.35), 1.0, sub=1, scale=(1.2, 1.0, 0.7), jitter=0.25, seed=seed)
    for v in vs:
        pass
    p.bm.normal_update()
    for f in p.bm.faces:
        if f.normal.z > 0.6:
            f.material_index = p.mi(SNOW)
    p.build(name + '_mesh', root)


bush('bush', 9, M('Juniper', '#4f6b3a', 0.9))


# ---------------------------------------------------------------- rocks
def rock(name, size, seed, mat, snow=True, squash=0.7, sub=2, jitter=0.3):
    root = asset(name)
    p = Part()
    vs = p.ico(mat, (0, 0, 0), size, sub=sub, scale=(1.15, 0.95, squash), jitter=jitter, seed=seed)
    for v in vs:
        if v.co.z < -0.25 * size:
            v.co.z = -0.25 * size - (v.co.z + 0.25 * size) * 0.2
    p.bm.normal_update()
    if snow:
        for f in p.bm.faces:
            if f.normal.z > 0.5:
                f.material_index = p.mi(SNOW)
    p.build(name + '_mesh', root)


rock('rock_a', 1.6, 1, ROCK)
rock('rock_b', 2.4, 2, ROCKD, squash=0.55)
rock('rock_c', 1.1, 3, ROCK, squash=0.9, sub=1)
rock('boulder_red', 2.0, 4, RUST, squash=0.7)


def hoodoo(name, seed, h):
    """A banded sandstone spire: irregular stacked drums, a wider cap rock, snow on top."""
    rnd = random.Random(seed)
    root = asset(name)
    p = Part()
    bands = [CLAY, RUST, SAND, CREAM, RUST, SAND, CLAY, RUST]
    n = 7
    z = -0.5
    for i in range(n):
        t = i / (n - 1)
        bh = h / n * rnd.uniform(0.8, 1.2)
        r0 = (1.7 - 0.8 * t) * rnd.uniform(0.9, 1.1)
        r1 = r0 * rnd.uniform(0.82, 1.0)
        if i == n - 2:
            r1 *= 0.75
        if i == n - 1:
            r0, r1 = r0 * 1.6, r0 * 1.45
        vs = p.cyl(bands[i % len(bands)], (0, 0, z), (0, 0, z + bh), r0, r1, seg=9)
        for v in vs:
            a = math.atan2(v.co.y, v.co.x)
            k = 1 + 0.12 * math.sin(a * 3 + seed + i * 1.7) + 0.06 * math.sin(a * 5 + i)
            v.co.x *= k
            v.co.y *= k
        z += bh
    p.ico(SNOW, (0, 0, z + 0.05), 1, sub=1, scale=(1.75 * 1.0, 1.6, 0.35), jitter=0.15, seed=seed)
    p.build(name + '_mesh', root)


hoodoo('hoodoo_a', 1, 9)
hoodoo('hoodoo_b', 2, 14)


def mesa(name, seed):
    """A wide layered rock butte for the canyon skyline."""
    rnd = random.Random(seed)
    root = asset(name)
    p = Part()
    z = 0
    cols = [CLAY, RUST, SAND, RUST, CREAM]
    for i, c in enumerate(cols):
        bh = rnd.uniform(3, 5)
        r = 14 - i * 1.2
        p.ico(c, (0, 0, z + bh / 2), 1, sub=2, scale=(r, r * 0.8, bh * 0.6), jitter=0.08, seed=seed * 5 + i)
        z += bh * 0.92
    p.ico(SNOW, (0, 0, z + 0.2), 1, sub=2, scale=(8.8, 7, 0.8), jitter=0.1, seed=seed)
    p.build(name + '_mesh', root)


mesa('mesa', 3)


# ---------------------------------------------------------------- ice
def crystal(name, seed, glow, n=5, size=1.0):
    rnd = random.Random(seed)
    root = asset(name)
    p = Part()
    for k in range(n):
        r = rnd.uniform(0.25, 0.45) * size
        h = rnd.uniform(1.0, 2.6) * size * (1.4 if k == 0 else 1)
        tilt = (0, 0) if k == 0 else (rnd.uniform(-0.6, 0.6), rnd.uniform(-0.6, 0.6))
        off = (0, 0, -0.2) if k == 0 else (rnd.uniform(-0.5, 0.5) * size, rnd.uniform(-0.5, 0.5) * size, -0.2)
        p.prism(glow if k % 2 == 0 else ICE, off, r, h, r * 1.3, seg=6, tilt=tilt, rot=rnd.uniform(0, 1))
    p.build(name + '_mesh', root)


crystal('crystal_a', 1, GCRY)
crystal('crystal_b', 2, GCRYP, n=4)
crystal('crystal_big', 3, GCRY, n=7, size=2.4)


def stalagmite(name, seed, down=False):
    rnd = random.Random(seed)
    root = asset(name)
    p = Part()
    for k in range(4):
        r = rnd.uniform(0.3, 0.7) * (1.5 if k == 0 else 1)
        h = rnd.uniform(2.5, 5) * (1.6 if k == 0 else 1)
        x, y = (0, 0) if k == 0 else (rnd.uniform(-0.9, 0.9), rnd.uniform(-0.9, 0.9))
        a, b = (x, y, -0.2), (x * 1.1, y * 1.1, h)
        if down:
            a, b = (x, y, 0.2), (x * 1.1, y * 1.1, -h)
        p.cyl(ICE, a, b, r, 0.02, seg=7)
    p.build(name + '_mesh', root)


stalagmite('stalagmite', 1)
stalagmite('icicles', 2, down=True)


# ---------------------------------------------------------------- buildings
def chalet(name, seed, w=6.0, d=5.0, h=3.2, wall=WOOD):
    rnd = random.Random(seed)
    root = asset(name)
    p = Part()
    p.box(STONE, (0, 0, 0.4), (w + 0.3, d + 0.3, 1.2))
    p.box(wall, (0, 0, 1.0 + h / 2), (w, d, h))
    rh = w * 0.42
    top = 1.0 + h
    # gable ends
    for s in (-1, 1):
        bm = p.bm
        y = s * d / 2
        v = [bm.verts.new((-w / 2, y, top)), bm.verts.new((w / 2, y, top)), bm.verts.new((0, y, top + rh))]
        f = bm.faces.new(v if s < 0 else list(reversed(v)))
        f.material_index = p.mi(wall)
    # roof slabs with snow
    ang = math.atan2(rh, w / 2)
    L = math.hypot(w / 2, rh) + 0.9
    for s in (-1, 1):
        cx = s * (w / 4 + 0.05)
        R = Euler((0, s * ang, 0))
        p.box(WOODD, (cx, 0, top + rh / 2 + 0.12), (L, d + 1.4, 0.22), rot=R)
        off = Vector((0, 0, 0.3))
        off.rotate(R)
        p.box(SNOW, (cx + off.x, 0, top + rh / 2 + 0.12 + off.z), (L * 1.02, d + 1.5, 0.38), rot=R)
    # windows and door
    for x in (-w * 0.28, w * 0.28):
        p.box(GWIN, (x, -d / 2 - 0.02, 1.0 + h * 0.55), (0.9, 0.08, 1.0))
        p.box(WOODD, (x, -d / 2 - 0.06, 1.0 + h * 0.55 - 0.6), (1.2, 0.2, 0.15))
    for y in (-d * 0.22, d * 0.22):
        p.box(GWIN, (w / 2 + 0.02, y, 1.0 + h * 0.55), (0.08, 0.8, 0.9))
    p.box(GWIN, (0, -d / 2 - 0.02, top + rh * 0.35), (0.7, 0.08, 0.7))
    p.box(WOODD, (0, -d / 2 - 0.03, 1.0 + 1.0), (1.0, 0.1, 2.0))
    p.box(STONE, (w * 0.25, d * 0.15, top + rh * 0.8), (0.7, 0.7, 2.0))
    p.box(SNOW, (w * 0.25, d * 0.15, top + rh * 0.8 + 1.05), (0.85, 0.85, 0.2))
    p.build(name + '_mesh', root, flat_angle=30)


chalet('chalet', 1)
chalet('chalet_tall', 2, w=5.0, d=5.5, h=5.5, wall=M('WoodRed', '#a8463a', 0.85))


def igloo(name):
    root = asset(name)
    p = Part()
    vs = p.ico(SNOW, (0, 0, 0), 2.6, sub=2, scale=(1, 1, 0.85))
    for v in vs:
        if v.co.z < 0:
            v.co.z = 0
    p.capsule(SNOW, (0, -2.3, 0.6), (0, -3.2, 0.6), 0.85, seg=10, rings=6)
    p.box(GWIN, (0, -3.95, 0.55), (0.9, 0.1, 1.0))
    p.build(name + '_mesh', root)


igloo('igloo')


def observatory(name):
    root = asset(name)
    p = Part()
    p.cyl(WHITE, (0, 0, -1), (0, 0, 5), 5, 5, seg=24)
    vs = p.sphere(STEEL, (0, 0, 5), 5.2, seg=24, rings=12)
    for v in vs:
        if v.co.z < 5:
            v.co.z = 5
    p.box(BLACK, (0, -3.6, 8.2), (1.4, 3.2, 3.5), rot=Euler((0.6, 0, 0)))
    p.box(GWIN, (0, -5.05, 2.2), (2.0, 0.1, 2.6))
    p.cyl(SNOW, (0, 0, 4.9), (0, 0, 5.4), 5.4, 5.4, seg=24)
    p.build(name + '_mesh', root, flat_angle=40)


observatory('observatory')


# ---------------------------------------------------------------- props
def lantern(name):
    root = asset(name)
    p = Part()
    p.cyl(WOODD, (0, 0, -0.3), (0, 0, 3.0), 0.09, 0.08, seg=6)
    p.cyl(WOODD, (0, 0, 2.9), (0.7, 0, 2.9), 0.05, seg=5)
    p.box(BLACK, (0.7, 0, 2.55), (0.36, 0.36, 0.06))
    p.box(BLACK, (0.7, 0, 2.15), (0.42, 0.42, 0.06))
    p.box(GLAMP, (0.7, 0, 2.35), (0.3, 0.3, 0.36))
    p.cyl(BLACK, (0.7, 0, 2.58), (0.7, 0, 2.9), 0.02, seg=4)
    p.build(name + '_mesh', root)


lantern('lantern')


def torch(name):
    root = asset(name)
    p = Part()
    p.cyl(WOODD, (0, 0, -0.3), (0, 0, 1.8), 0.06, 0.05, seg=6)
    p.cyl(BLACK, (0, 0, 1.8), (0, 0, 2.05), 0.08, 0.14, seg=8)
    p.ico(GLAMP, (0, 0, 2.25), 0.18, sub=1, scale=(1, 1, 1.6))
    p.build(name + '_mesh', root)


torch('torch')


def flag(name):
    root = asset(name)
    p = Part()
    p.cyl(STEEL, (0, 0, -0.3), (0, 0, 4.0), 0.04, seg=6)
    bm = p.bm
    v = [bm.verts.new((0, 0, 3.95)), bm.verts.new((0, 0, 2.95)), bm.verts.new((0, 1.5, 3.4))]
    f = bm.faces.new(v)
    f.material_index = p.mi(WHITE)
    v2 = [bm.verts.new((0.01, 0, 3.95)), bm.verts.new((0.01, 1.5, 3.4)), bm.verts.new((0.01, 0, 2.95))]
    f2 = bm.faces.new(v2)
    f2.material_index = p.mi(WHITE)
    p.build(name + '_mesh', root)


flag('flag')


def sign_chevron(name):
    """Hairpin warning board: chevrons point to the right (+X); the game mirrors it for left turns."""
    root = asset(name)
    p = Part()
    for x in (-1.1, 1.1):
        p.cyl(STEEL, (x, 0.05, -0.3), (x, 0.05, 1.3), 0.06, seg=6)
    p.box(BLACK, (0, 0, 1.75), (2.9, 0.12, 1.05))
    p.box(WHITE, (0, 0.02, 1.75), (3.05, 0.1, 1.2))
    for k in range(3):
        x = -0.85 + k * 0.85
        for s in (-1, 1):
            p.box(ORANGE, (x, -0.07, 1.75 + s * 0.2), (0.62, 0.05, 0.2), rot=Euler((0, s * 0.65, 0)))
    p.build(name + '_mesh', root, flat_angle=30)


sign_chevron('sign_chevron')


def gate_arch(name, word, mat_a, mat_b, span=1.0):
    """Inflatable arch over the track, span 2 (scaled to the track width in the game), banner with a word."""
    root = asset(name)
    p = Part()
    R, r = 1.0, 0.09
    n = 18
    for k in range(n):
        a0, a1 = math.pi * k / n, math.pi * (k + 1) / n
        A = (math.cos(a0) * R, 0, math.sin(a0) * R * 0.75 - 0.05)
        B = (math.cos(a1) * R, 0, math.sin(a1) * R * 0.75 - 0.05)
        p.cyl(mat_a if k % 2 == 0 else mat_b, A, B, r, seg=10)
    p.build(name + '_tube', root, smooth=True)
    q = Part()
    if word:
        q.box(mat_a, (0, 0, 0.5), (0.84, 0.04, 0.17))
        q.cyl(STEEL, (-0.3, 0, 0.58), (-0.3, 0, 0.7), 0.006, seg=4)
        q.cyl(STEEL, (0.3, 0, 0.58), (0.3, 0, 0.7), 0.006, seg=4)
        q.text(WHITE, word, (0, -0.03, 0.5), size=0.12, depth=0.008)
        q.text(WHITE, word, (0, 0.03, 0.5), size=0.12, depth=0.008, rot=Matrix.Rotation(math.pi / 2, 4, 'X') @ Matrix.Rotation(math.pi, 4, 'Z'))
    else:
        q.box(mat_a, (0, 0, 0.74), (0.02, 0.02, 0.02))
    q.build(name + '_banner', root, flat_angle=30)


gate_arch('finish_arch', 'FINISH', M('ArchRed', '#e8383d', 0.45), WHITE)
gate_arch('start_arch', 'START', M('ArchBlue', '#2f7bff', 0.45), WHITE)
gate_arch('zone_arch', '', M('ArchGold', '#ffb52e', 0.45), WHITE)


def checker_banner(name):
    root = asset(name)
    p = Part()
    n, m = 16, 2
    for i in range(n):
        for j in range(m):
            p.box(BLACK if (i + j) % 2 else WHITE, (-1 + (i + 0.5) * 2 / n, 0, (j + 0.5) * 0.125), (2 / n, 0.02, 0.125))
    p.build(name + '_mesh', root)


checker_banner('checker')


def itembox_q(name):
    root = asset(name)
    p = Part()
    p.text(M('glowQ', '#ffffff', 0.3, emit=1.5), '?', (0, 0, 0), size=1.0, depth=0.12)
    p.build(name + '_mesh', root, flat_angle=40)


itembox_q('itembox_q')


def snowman(name):
    root = asset(name)
    p = Part()
    p.sphere(SNOW, (0, 0, 0.6), 0.75)
    p.sphere(SNOW, (0, 0, 1.55), 0.55)
    p.sphere(SNOW, (0, 0, 2.25), 0.4)
    p.cyl(CARROT, (0, -0.35, 2.28), (0, -0.75, 2.3), 0.07, 0.01, seg=8)
    for x in (-0.13, 0.13):
        p.sphere(COAL, (x, -0.34, 2.4), 0.05, seg=8, rings=6)
    for z in (1.4, 1.65, 0.9):
        p.sphere(COAL, (0, -0.55 if z > 1 else -0.74, z), 0.05, seg=8, rings=6)
    p.cyl(BLACK, (0, 0, 2.55), (0, 0, 2.95), 0.3, seg=14)
    p.cyl(BLACK, (0, 0, 2.55), (0, 0, 2.6), 0.48, seg=14)
    p.cyl(RED, (0, 0, 2.6), (0, 0, 2.68), 0.31, seg=14)
    for s in (-1, 1):
        p.cyl(WOODD, (s * 0.45, 0, 1.6), (s * 1.2, 0, 2.1), 0.035, 0.02, seg=5)
    p.cyl(RED, (0, 0, 1.92), (0, 0, 2.05), 0.45, 0.4, seg=14)
    p.build(name + '_mesh', root, smooth=True)


snowman('snowman')


def spectator(name, coat, hat, cheer, seed):
    rnd = random.Random(seed)
    root = asset(name)
    p = Part()
    coat_m = M('Coat' + name, coat, 0.7)
    hat_m = M('Beanie' + name, hat, 0.8)
    p.capsule(PANTS, (-0.12, 0, 0.75), (-0.12, 0, 0.1), 0.1, seg=6, rings=4)
    p.capsule(PANTS, (0.12, 0, 0.75), (0.12, 0, 0.1), 0.1, seg=6, rings=4)
    p.sphere(coat_m, (0, 0, 1.15), 0.33, seg=8, rings=6, scale=(1, 0.8, 1.25))
    p.sphere(SKIN, (0, 0, 1.75), 0.22, seg=6, rings=4)
    vs = p.sphere(hat_m, (0, 0, 1.8), 0.235, seg=6, rings=4)
    for v in vs:
        if v.co.z < 1.8:
            v.co.z = 1.8
    p.sphere(WHITE, (0, 0, 2.06), 0.08, seg=6, rings=4)
    for s in (-1, 1):
        if cheer:
            p.capsule(coat_m, (s * 0.3, 0, 1.38), (s * 0.48, -0.05, 1.95), 0.08, seg=6, rings=4)
        else:
            p.capsule(coat_m, (s * 0.3, 0, 1.35), (s * 0.36, -0.1, 0.85), 0.08, seg=6, rings=4)
    p.build(name + '_mesh', root, smooth=True)


spectator('fan_a', '#e8383d', '#ffd43b', True, 1)
spectator('fan_b', '#2f7bff', '#ffffff', False, 2)
spectator('fan_c', '#35c46a', '#e8383d', True, 3)
spectator('fan_d', '#a65cff', '#ff8a1c', False, 4)


def trestle(name):
    """Wooden bridge support, 1 m tall unit (scaled in Z by the game), 4 m wide."""
    root = asset(name)
    p = Part()
    for x in (-1.8, 1.8):
        p.box(WOODD, (x, 0, 0.5), (0.35, 0.35, 1.0))
    for z in (0.25, 0.75):
        p.box(WOOD, (0, 0, z), (3.9, 0.2, 0.06))
    p.box(WOOD, (0, 0.05, 0.5), (4.6, 0.12, 0.08), rot=Euler((0, 0.21, 0)))
    p.box(WOOD, (0, -0.05, 0.5), (4.6, 0.12, 0.08), rot=Euler((0, -0.21, 0)))
    p.build(name + '_mesh', root)


trestle('trestle')


def lift_tower(name):
    root = asset(name)
    p = Part()
    p.cyl(TRUSS, (0, 0, -1), (0, 0, 12), 0.45, 0.3, seg=8)
    p.box(TRUSS, (0, 0, 12.2), (6, 0.35, 0.35))
    for x in (-2.8, 2.8):
        p.cyl(BLACK, (x, 0, 12.0), (x, 0, 11.4), 0.18, seg=8)
    p.box(YELLOW, (0, 0, 11.4), (0.9, 0.9, 0.5))
    p.build(name + '_mesh', root, flat_angle=40)


lift_tower('lift_tower')


def gondola(name, col):
    root = asset(name)
    p = Part()
    m = M('Gondola' + name, col, 0.4)
    p.cyl(STEEL, (0, 0, 2.6), (0, 0, 4.2), 0.05, seg=6)
    p.box(m, (0, 0, 1.25), (1.6, 1.6, 1.9))
    p.box(M('glass', '#9fe0ff', 0.1, metal=0.3), (0, -0.81, 1.5), (1.3, 0.04, 0.9))
    p.box(M('glass', '#9fe0ff', 0.1, metal=0.3), (0, 0.81, 1.5), (1.3, 0.04, 0.9))
    p.box(SNOW, (0, 0, 2.27), (1.7, 1.7, 0.18))
    p.build(name + '_mesh', root, flat_angle=40)


gondola('gondola', '#e8383d')


def kicker_board(name):
    """The painted lip board placed at every jump: a striped beam, 2 m wide unit."""
    root = asset(name)
    p = Part()
    n = 8
    for i in range(n):
        p.box(ORANGE if i % 2 == 0 else BLACK, (-1 + (i + 0.5) * 2 / n, 0, 0.08), (2 / n, 0.3, 0.16))
    p.build(name + '_mesh', root)


kicker_board('kicker_board')


def tent(name, col):
    root = asset(name)
    p = Part()
    m = M('Tent' + name, col, 0.7)
    for x in (-1.4, 1.4):
        for y in (-1.4, 1.4):
            p.cyl(STEEL, (x, y, -0.2), (x, y, 2.2), 0.05, seg=5)
    bm = p.bm
    top = bm.verts.new((0, 0, 3.4))
    corners = [bm.verts.new((x, y, 2.2)) for x, y in ((-1.6, -1.6), (1.6, -1.6), (1.6, 1.6), (-1.6, 1.6))]
    for k in range(4):
        f = bm.faces.new((corners[k], corners[(k + 1) % 4], top))
        f.material_index = p.mi(m if k % 2 == 0 else WHITE)
    p.box(m, (0, -1.6, 2.05), (3.2, 0.05, 0.3))
    p.build(name + '_mesh', root, flat_angle=30)


tent('tent_red', '#e8383d')
tent('tent_blue', '#2f7bff')


def rocket_item(name):
    root = asset(name)
    p = Part()
    p.cyl(RED, (0, 0, -0.5), (0, 0, 0.45), 0.22, seg=16)
    p.cyl(WHITE, (0, 0, 0.45), (0, 0, 0.9), 0.22, 0.0, seg=16)
    for k in range(3):
        a = k / 3 * TAU
        p.box(YELLOW, (math.cos(a) * 0.3, math.sin(a) * 0.3, -0.35), (0.3, 0.04, 0.35), rot=Euler((0, 0, a)))
    p.cyl(M('glowFlame', '#ffb22e', 0.5, emit=3), (0, 0, -0.5), (0, 0, -1.05), 0.17, 0.02, seg=12)
    p.build(name + '_mesh', root, smooth=True)


rocket_item('rocket')


# ---------------------------------------------------------------- the skier
def skier():
    """Jointed skier rig: the game poses it procedurally. Pivots sit at the joints; front is -Y."""
    root = asset('skier')
    for s, nm in ((-1, 'L'), (1, 'R')):
        p = Part()
        bm = p.bm
        n = 16
        L0, L1 = 0.72, -0.98
        prev = None
        for i in range(n + 1):
            y = L0 + (L1 - L0) * i / n
            lift = max(0.0, (-y - 0.68) / 0.3) ** 2 * 0.11
            ring = [bm.verts.new((x, y, z + lift)) for x, z in ((-0.055, 0), (0.055, 0), (0.055, 0.03), (-0.055, 0.03))]
            if prev:
                for k in range(4):
                    f = bm.faces.new((prev[k], prev[(k + 1) % 4], ring[(k + 1) % 4], ring[k]))
                    f.material_index = p.mi(ACCENT if k == 2 else BLACK)
            else:
                f = bm.faces.new(list(reversed(ring)))
                f.material_index = p.mi(BLACK)
            prev = ring
        f = bm.faces.new(prev)
        f.material_index = p.mi(BLACK)
        p.box(BLACK, (0, -0.02, 0.06), (0.09, 0.32, 0.06))
        p.build('ski' + nm, root, loc=(s * 0.12, 0, 0), flat_angle=50)
    pel = Part()
    pel.sphere(PANTS, (0, 0, 0), 0.2, scale=(1.05, 0.8, 0.75))
    pelvis = pel.build('pelvis', root, loc=(0, 0, 0.66), smooth=True)
    for s, nm in ((-1, 'L'), (1, 'R')):
        th = Part()
        th.capsule(PANTS, (0, 0, 0), (0, 0, -0.31), 0.095)
        thigh = th.build('thigh' + nm, pelvis, loc=(s * 0.11, 0, -0.03), smooth=True)
        sh = Part()
        sh.capsule(PANTS, (0, 0, 0), (0, 0, -0.22), 0.085)
        sh.sphere(BOOT, (0, -0.04, -0.25), 0.11, scale=(0.8, 1.5, 0.9))
        sh.box(BOOT, (0, -0.03, -0.3), (0.16, 0.34, 0.06))
        sh.build('shin' + nm, thigh, loc=(0, 0, -0.31), smooth=True)
    to = Part()
    to.sphere(JACKET, (0, 0, 0.22), 0.27, scale=(1.05, 0.82, 1.0))
    to.box(ACCENT, (0, -0.215, 0.22), (0.07, 0.03, 0.4))
    to.cyl(JACKET, (0, 0, 0.42), (0, 0, 0.5), 0.12, 0.13, seg=12)
    to.sphere(ACCENT, (0, 0.2, 0.26), 0.17, scale=(1.0, 0.6, 1.1))
    torso = to.build('torso', pelvis, loc=(0, 0, 0.08), smooth=True)
    hd = Part()
    hd.sphere(SKIN, (0, 0, 0.22), 0.185, seg=14, rings=10)
    vs = hd.sphere(ACCENT, (0, 0.015, 0.25), 0.215, seg=14, rings=10)
    for v in vs:
        rel = v.co - Vector((0, 0.015, 0.25))
        if rel.z < 0.0 and rel.y < 0.05:
            v.co.z = 0.25 + max(rel.z, -0.02 + rel.y * 0.4)
        if rel.z < -0.02 and rel.y >= 0.05:
            v.co.z = max(v.co.z, 0.25 - 0.14)
    hd.sphere(WHITE, (0, -0.15, 0.24), 0.1, scale=(1.75, 0.55, 0.75))
    hd.sphere(LENS, (0, -0.175, 0.24), 0.09, scale=(1.7, 0.45, 0.62))
    hd.sphere(SKIN, (0, -0.19, 0.14), 0.035, seg=10, rings=8)
    head = hd.build('head', torso, loc=(0, 0, 0.47), smooth=True)
    head.scale = (1.4, 1.4, 1.4)
    for s, nm in ((-1, 'L'), (1, 'R')):
        ar = Part()
        ar.capsule(JACKET, (0, 0, 0), (s * 0.04, -0.02, -0.2), 0.085)
        ar.capsule(JACKET, (s * 0.04, -0.02, -0.2), (s * 0.05, -0.17, -0.3), 0.075)
        ar.sphere(GLOVE, (s * 0.05, -0.2, -0.33), 0.085)
        arm = ar.build('arm' + nm, torso, loc=(s * 0.27, 0, 0.36), smooth=True)
        po = Part()
        po.cyl(STEEL, (0, 0, 0.06), (0, 0.15, -0.85), 0.015, seg=6)
        po.cyl(BLACK, (0, 0, 0.1), (0, 0.01, -0.06), 0.028, seg=6)
        po.cyl(BLACK, (0, 0.135, -0.76), (0, 0.137, -0.78), 0.06, seg=10)
        po.build('pole' + nm, arm, loc=(s * 0.05, -0.2, -0.33), smooth=False)

    # Hats, in head space (head pivot at the neck; helmet centre at z 0.25, radius 0.215).
    def hat(nm, fn):
        r = asset('hat_' + nm)
        p = Part()
        fn(p)
        p.build('hat_' + nm + '_mesh', r, smooth=True)

    def pompom(p):
        vs = p.sphere(HAT, (0, 0.01, 0.27), 0.235, seg=18, rings=12)
        for v in vs:
            if v.co.z < 0.27:
                v.co.z = 0.27
        p.cyl(WHITE, (0, 0.01, 0.25), (0, 0.01, 0.32), 0.24, seg=18)
        p.sphere(WHITE, (0, 0.02, 0.53), 0.085, seg=12, rings=8)

    def horns(p):
        for s in (-1, 1):
            pts = [(s * (0.19 + 0.09 * t + 0.05 * t * t), 0.0, 0.33 + 0.18 * t - 0.02 * t * t) for t in [i / 5 for i in range(6)]]
            for i in range(5):
                p.cyl(HORN, pts[i], pts[i + 1], 0.055 * (1 - i / 5) + 0.01, 0.055 * (1 - (i + 1) / 5) + 0.005, seg=10)
        p.cyl(GOLD, (0, 0.015, 0.31), (0, 0.015, 0.35), 0.222, seg=20, cap=False)

    def bear(p):
        for s in (-1, 1):
            p.sphere(HAT, (s * 0.15, 0.02, 0.43), 0.075, scale=(1, 0.6, 1))
            p.sphere(PINK, (s * 0.15, -0.02, 0.43), 0.045, scale=(1, 0.4, 1))

    def cat(p):
        for s in (-1, 1):
            p.cyl(HAT, (s * 0.12, 0.02, 0.38), (s * 0.17, 0.02, 0.56), 0.075, 0.005, seg=3)

    def mohawk(p):
        for k in range(6):
            y = -0.16 + k * 0.065
            z = 0.44 + 0.02 * math.sin(k / 5 * math.pi)
            p.cyl(HAT, (0, y, z - 0.03), (0, y + 0.04, z + 0.16 - abs(k - 2.5) * 0.015), 0.035, 0.004, seg=4)

    def antlers(p):
        for s in (-1, 1):
            base = Vector((s * 0.13, 0.03, 0.42))
            tip = base + Vector((s * 0.12, 0.05, 0.22))
            p.cyl(WOODD, base, tip, 0.025, 0.015, seg=6)
            for t, dz in ((0.45, 0.09), (0.8, 0.07)):
                b = base.lerp(tip, t)
                p.cyl(WOODD, b, b + Vector((s * -0.02, -0.04, dz)), 0.015, 0.008, seg=5)
        p.sphere(RED, (0, -0.205, 0.14), 0.035, seg=10, rings=8)

    hat('pompom', pompom)
    hat('horns', horns)
    hat('bear', bear)
    hat('cat', cat)
    hat('mohawk', mohawk)
    hat('antlers', antlers)


skier()

# ---------------------------------------------------------------- export (+ optional preview sheet)
out = os.path.join(ROOT, 'src', 'assets', 'models', 'assets.json')
export_glb(out)
print('EXPORTED', out, len(assets), 'assets')

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if '--preview' in argv:
    path = argv[argv.index('--preview') + 1]
    only = argv[argv.index('--only') + 1].split(',') if '--only' in argv else None
    shown = [a for a in assets if only is None or a.name in only]
    for a in assets:
        if a not in shown:
            a.location = (0, 0, -500)
            for c in a.children_recursive:
                c.hide_render = True
    cols = 8 if only is None else min(len(shown), 4)
    sp = 9.0 if only is None else 1.6
    for i, a in enumerate(shown):
        a.location = ((i % cols) * sp, (i // cols) * sp, 0)
        if only is None:
            if a.name.startswith('hat_'):
                a.location.z += 1.5
                a.scale = (4, 4, 4)
            if a.name == 'skier':
                a.scale = (3, 3, 3)
            if a.name in ('finish_arch', 'start_arch', 'zone_arch', 'checker'):
                a.scale = (4, 4, 4)
            if a.name in ('observatory', 'mesa'):
                a.scale = (0.5, 0.5, 0.5)
            if a.name in ('itembox_q', 'rocket'):
                a.location.z += 1.5
                a.scale = (2, 2, 2)
            if a.name == 'trestle':
                a.scale = (1, 1, 6)
        elif a.name.startswith('hat_'):
            a.location.z += 1.5
    rows = (len(shown) + cols - 1) // cols
    sc = bpy.context.scene
    bpy.ops.mesh.primitive_plane_add(size=400, location=(30, 30, -0.02))
    bpy.context.active_object.data.materials.append(M('Ground', '#dfe8f5', 0.9))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    cx, cy = (cols - 1) * sp / 2, (rows - 1) * sp / 2
    if only is None:
        cam.location = (cx, cy - 62, 52)
        cam.rotation_euler = (math.radians(50), 0, 0)
        cam.data.lens = 28
    else:
        dist = max(cols, rows) * sp * 1.25 + 1.5
        cam.location = (cx - dist * 0.35, cy - dist, 1.6 + dist * 0.35)
        cam.rotation_euler = (math.radians(74), 0, math.radians(-19))
        cam.data.lens = 50
    sc.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(40), math.radians(15), math.radians(-30))
    sc.collection.objects.link(sun)
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.7, 0.95, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    sc.world = w
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 24
    sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = (1800, 1250) if only is None else (1200, 800)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('PREVIEW', path)
