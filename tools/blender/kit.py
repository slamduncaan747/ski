"""Shared helpers for the Blender asset scripts: materials, bmesh primitives and export.

Every model is built from code so it can be regenerated and tweaked:
    blender -b --factory-startup -P tools/blender/assets.py
Conventions: Blender is Z-up; a model's front faces -Y, which is +Z in the game (glTF converts).
"""
import bpy, bmesh, math, random
from mathutils import Vector, Matrix, noise

TAU = math.tau


def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c)


_MATS = {}


def M(name, hexc, rough=0.75, metal=0.0, emit=0.0, alpha=1.0):
    """A plain Principled material. Names starting with 'glow' are emissive in the game too."""
    if name in _MATS:
        return _MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    col = srgb(hexc)
    p.inputs['Base Color'].default_value = (*col, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if emit > 0:
        p.inputs['Emission Color'].default_value = (*col, 1)
        p.inputs['Emission Strength'].default_value = emit
    if alpha < 1:
        p.inputs['Alpha'].default_value = alpha
        m.blend_method = 'BLEND'
    m.diffuse_color = (*col, 1)
    _MATS[name] = m
    return m


class Part:
    """A bmesh being built, with a material list; faces get the index of the material they were added with."""

    def __init__(self):
        self.bm = bmesh.new()
        self.mats = []

    def mi(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def _tag(self, verts, mat):
        i = self.mi(mat)
        fs = {f for v in verts for f in v.link_faces}
        for f in fs:
            f.material_index = i
        return list(verts)

    def sphere(self, mat, c, r, seg=12, rings=8, scale=(1, 1, 1), rot=None):
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=seg, v_segments=rings, radius=1)
        vs = res['verts']
        R = rot.to_matrix() if rot is not None else Matrix.Identity(3)
        for v in vs:
            p = Vector((v.co.x * scale[0] * r, v.co.y * scale[1] * r, v.co.z * scale[2] * r))
            v.co = R @ p + Vector(c)
        return self._tag(vs, mat)

    def ico(self, mat, c, r, sub=2, scale=(1, 1, 1), jitter=0.0, seed=0, freq=1.3):
        res = bmesh.ops.create_icosphere(self.bm, subdivisions=sub, radius=1)
        vs = res['verts']
        off = Vector((seed * 7.31, seed * 3.17, seed * 1.91))
        for v in vs:
            n = noise.noise(v.co * freq + off) if jitter else 0
            p = v.co * (1 + jitter * n)
            v.co = Vector((p.x * scale[0] * r, p.y * scale[1] * r, p.z * scale[2] * r)) + Vector(c)
        return self._tag(vs, mat)

    def box(self, mat, c, size, rot=None):
        res = bmesh.ops.create_cube(self.bm, size=1)
        vs = res['verts']
        R = rot.to_matrix() if rot is not None else Matrix.Identity(3)
        for v in vs:
            p = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
            v.co = R @ p + Vector(c)
        return self._tag(vs, mat)

    def cyl(self, mat, a, b, r1, r2=None, seg=10, cap=True):
        """A (possibly tapered) cylinder from point a to point b."""
        a, b = Vector(a), Vector(b)
        d = b - a
        L = d.length
        r2 = r1 if r2 is None else r2
        res = bmesh.ops.create_cone(self.bm, cap_ends=cap, cap_tris=False, segments=seg, radius1=r1, radius2=max(r2, 1e-4), depth=L)
        vs = res['verts']
        q = Vector((0, 0, 1)).rotation_difference(d.normalized())
        for v in vs:
            v.co = q @ (v.co + Vector((0, 0, L / 2))) + a
        return self._tag(vs, mat)

    def capsule(self, mat, a, b, r, seg=10, rings=6):
        a, b = Vector(a), Vector(b)
        d = b - a
        L = d.length
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=seg, v_segments=rings, radius=r)
        vs = res['verts']
        q = Vector((0, 0, -1)).rotation_difference(d.normalized()) if L > 1e-6 else None
        for v in vs:
            if v.co.z < -1e-5:
                v.co.z -= L
            if q is not None:
                v.co = q @ v.co
            v.co += a
        return self._tag(vs, mat)

    def star_cone(self, mat, base, r, h, n=8, rot=0.0, zig=0.0, droop=0.0, rnd=None, cap=True):
        """A cone whose base is a star: n tips at radius r drooping down, n valleys pulled in (pine tiers, snow caps)."""
        bm = self.bm
        base = Vector(base)
        apex = bm.verts.new(base + Vector((0, 0, h)))
        ring = []
        m = n * 2 if zig else n
        for k in range(m):
            a = rot + k / m * TAU
            tip = (k % 2 == 0) or not zig
            rr = r if tip else r * (1 - zig)
            if rnd and tip:
                rr *= rnd.uniform(0.9, 1.08)
            z = -droop if tip else 0.0
            ring.append(bm.verts.new(base + Vector((math.cos(a) * rr, math.sin(a) * rr, z))))
        fs = [bm.faces.new((ring[k], ring[(k + 1) % m], apex)) for k in range(m)]
        if cap:
            fs.append(bm.faces.new(list(reversed(ring))))
        i = self.mi(mat)
        for f in fs:
            f.material_index = i
        return ring + [apex]

    def prism(self, mat, base, r, h, tip, seg=6, tilt=(0, 0), rot=0.0):
        """A crystal: an n-gon prism with a pointed tip, tilted."""
        bm = self.bm
        R = Matrix.Rotation(tilt[0], 3, 'X') @ Matrix.Rotation(tilt[1], 3, 'Y') @ Matrix.Rotation(rot, 3, 'Z')
        base = Vector(base)
        lo, hi = [], []
        for k in range(seg):
            a = k / seg * TAU
            p = Vector((math.cos(a) * r, math.sin(a) * r, 0))
            lo.append(bm.verts.new(R @ p + base))
            hi.append(bm.verts.new(R @ (p + Vector((0, 0, h))) + base))
        apex = bm.verts.new(R @ Vector((0, 0, h + tip)) + base)
        fs = []
        for k in range(seg):
            j = (k + 1) % seg
            fs.append(bm.faces.new((lo[k], lo[j], hi[j], hi[k])))
            fs.append(bm.faces.new((hi[k], hi[j], apex)))
        fs.append(bm.faces.new(list(reversed(lo))))
        i = self.mi(mat)
        for f in fs:
            f.material_index = i
        return lo + hi + [apex]

    def text(self, mat, body, c, size=1.0, depth=0.05, rot=None, bevel=0.0):
        cu = bpy.data.curves.new('txt', 'FONT')
        cu.body = body
        cu.size = size
        cu.extrude = depth
        cu.bevel_depth = bevel
        cu.resolution_u = 2
        cu.align_x = 'CENTER'
        cu.align_y = 'CENTER'
        ob = bpy.data.objects.new('txt', cu)
        bpy.context.collection.objects.link(ob)
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        bpy.data.objects.remove(ob)
        R = rot if rot is not None else Matrix.Rotation(math.pi / 2, 4, 'X')
        me.transform(Matrix.Translation(Vector(c)) @ R)
        n0 = len(self.bm.verts)
        self.bm.from_mesh(me)
        self.bm.verts.ensure_lookup_table()
        vs = self.bm.verts[n0:]
        bpy.data.meshes.remove(me)
        return self._tag(vs, mat)

    def build(self, name, parent=None, loc=(0, 0, 0), smooth=False, flat_angle=None, subsurf=0, bevel=0.0):
        bm = self.bm
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        for m in self.mats:
            me.materials.append(m)
        for p in me.polygons:
            p.use_smooth = smooth
        if flat_angle is not None:
            me.use_auto_smooth = True
            me.auto_smooth_angle = math.radians(flat_angle)
            for p in me.polygons:
                p.use_smooth = True
        ob = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(ob)
        if parent is not None:
            ob.parent = parent
        ob.location = loc
        if bevel:
            b = ob.modifiers.new('bevel', 'BEVEL')
            b.width = bevel
            b.segments = 2
            b.limit_method = 'ANGLE'
        if subsurf:
            s = ob.modifiers.new('sub', 'SUBSURF')
            s.levels = subsurf
            s.render_levels = subsurf
        return ob


def empty(name, parent=None, loc=(0, 0, 0)):
    ob = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(ob)
    ob.parent = parent
    ob.location = loc
    return ob


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _MATS.clear()


def export_glb(path):
    """Export the scene as glTF. A path ending in .json gets plain glTF JSON with the binary buffer
    embedded as base64 (served anywhere that serves JSON); anything else gets a .glb."""
    import os, tempfile
    glb = path if not path.endswith('.json') else os.path.join(tempfile.gettempdir(), 'assets_export.glb')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_apply=True, export_yup=True,
                              export_materials='EXPORT', export_cameras=False, export_lights=False,
                              export_texcoords=False, export_normals=True, use_visible=False)
    if glb != path:
        glb_to_json(glb, path)


def glb_to_json(glb, out):
    """Unpack a .glb into one glTF JSON file whose buffer is a base64 data URI."""
    import base64, json, struct
    data = open(glb, 'rb').read()
    magic, _ver, _len = struct.unpack_from('<4sII', data, 0)
    assert magic == b'glTF', 'not a glb'
    off, doc, binc = 12, None, b''
    while off < len(data):
        clen, ctype = struct.unpack_from('<II', data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            doc = json.loads(chunk.decode('utf-8'))
        elif ctype == 0x004E4942:
            binc = chunk
        off += 8 + clen
    doc['buffers'] = [{'byteLength': len(binc), 'uri': 'data:application/octet-stream;base64,' + base64.b64encode(binc).decode('ascii')}]
    with open(out, 'w') as f:
        json.dump(doc, f, separators=(',', ':'))
