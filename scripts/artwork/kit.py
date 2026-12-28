"""Shared parts for the Synapse artwork: solid cut-out figures from the game's own silhouettes, a studio, a camera."""
import bpy, math, colorsys, os
from mathutils import Vector, Matrix
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SIL = os.path.join(ROOT, 'public/silhouettes/')
OUT = os.environ.get('ART_OUT', '/tmp/synapse-art/')
FONT = os.path.join(OUT, 'anybody.ttf')


def lin(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16)/255 for i in (0, 2, 4)]
    return tuple(x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4 for x in c) + (1,)
INK, PAPER, TANG, LIME, GREY = '#101114', '#f3efe6', '#ff9a3c', '#b9ee4b', '#d9d9d9'
CORAL, BLUE, CYAN = '#ff6a55', '#3d86f0', '#4fd0e6'

def reset():
    _m.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module='io_curve_svg')

_m = {}
def mat(color, rough=.5, coat=0., metal=0., emit=0.):
    k = (color, rough, coat, metal, emit)
    if k in _m: return _m[k]
    m = bpy.data.materials.new(str(k)); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    c = lin(color) if isinstance(color, str) else color
    b.inputs['Base Color'].default_value = c; b.inputs['Roughness'].default_value = rough
    b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .15; b.inputs['Metallic'].default_value = metal
    if emit: b.inputs['Emission Color'].default_value = c; b.inputs['Emission Strength'].default_value = emit
    _m[k] = m; return m

def place(o, loc=(0, 0, 0), rot=(0, 0, 0)):
    o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]; return o

def figure(id, height, color, side=None, loc=(0, 0, 0), turn=0, tilt=0, depth=None, bevel=.012, flip=False, rough=.45, coat=.25):
    """The silhouette as a solid slab, standing on z = loc.z. `turn` about the upright axis, degrees."""
    before = set(bpy.data.objects)
    bpy.ops.import_curve.svg(filepath=SIL+id.replace('-', '_')+'.svg')
    new = [o for o in bpy.data.objects if o not in before]
    for c in list(bpy.data.collections):
        if c.name.endswith('.svg'):
            for o in list(c.objects): c.objects.unlink(o); bpy.context.scene.collection.objects.link(o)
            bpy.data.collections.remove(c)
    pts = [p.co for o in new for s in o.data.splines for p in (s.bezier_points if s.type == 'BEZIER' else s.points)]
    x0, x1 = min(p.x for p in pts), max(p.x for p in pts); y0, y1 = min(p.y for p in pts), max(p.y for p in pts)
    k = height/(y1-y0); d = depth if depth is not None else height*.09
    root = bpy.data.objects.new(id, None); bpy.context.scene.collection.objects.link(root)
    M = Matrix.Scale(k, 4) @ Matrix.Translation((-(x0+x1)/2, -y0, 0))
    face, edge = mat(color, rough, coat), mat(side or color, rough, coat)
    for o in new:
        o.data.transform(M)
        for sp in o.data.splines:
            for p in (sp.bezier_points if sp.type == 'BEZIER' else sp.points): p.radius = 1
        o.data.dimensions = '2D'; o.data.fill_mode = 'BOTH'
        o.data.extrude = d/2-bevel*height; o.data.bevel_depth = bevel*height; o.data.bevel_resolution = 3
        o.data.materials.clear(); o.data.materials.append(face)
        o.parent = root; o.rotation_euler = (math.pi/2, 0, 0)
        if flip: o.scale.x = -1
    return place(root, loc, (0, tilt, turn))

def box(size, color, loc=(0, 0, 0), rot=(0, 0, 0), bevel=.03, **k):
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 4
    for p in o.data.polygons: p.use_smooth = True
    n = o.modifiers.new('n', 'WEIGHTED_NORMAL'); n.keep_sharp = False
    o.data.materials.append(mat(color, **k)); return place(o, loc, rot)

def lathe(profile, color, loc=(0, 0, 0), rot=(0, 0, 0), steps=128, **k):
    """Turned solid from [(radius, z), ...]."""
    n = len(profile); v = []; f = []
    for i in range(steps):
        a = 2*math.pi*i/steps
        v += [(r*math.cos(a), r*math.sin(a), z) for r, z in profile]
    for i in range(steps):
        for j in range(n-1):
            a, b = i*n+j, ((i+1) % steps)*n+j; f.append((a, b, b+1, a+1))
    m = bpy.data.meshes.new('lathe'); m.from_pydata(v, [], f); m.update()
    o = bpy.data.objects.new('lathe', m); bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.mesh.normals_make_consistent(); bpy.ops.object.mode_set(mode='OBJECT')
    for p in m.polygons: p.use_smooth = True
    m.materials.append(mat(color, **k)); return place(o, loc, rot)

def rounded(points, r, n=8):
    """Profile with its inner corners rounded by r."""
    out = [points[0]]
    for a, b, c in zip(points, points[1:], points[2:]):
        a, b, c = Vector(a), Vector(b), Vector(c); u, w = (a-b), (c-b); q = min(r, u.length*.49, w.length*.49)
        p, s = b+u.normalized()*q, b+w.normalized()*q
        out += [tuple(p*(1-t)**2+b*2*t*(1-t)+s*t**2) for t in [i/n for i in range(n+1)]]
    return out+[points[-1]]

def text(s, size, color, loc, rot=(90, 0, 0), depth=.04, align='CENTER', **k):
    c = bpy.data.curves.new(s, 'FONT'); c.body = s; c.font = bpy.data.fonts.load(FONT, check_existing=True); c.size = size
    c.extrude = depth; c.bevel_depth = .008*size; c.bevel_resolution = 2; c.align_x = align
    o = bpy.data.objects.new(s, c); bpy.context.scene.collection.objects.link(o); c.materials.append(mat(color, **k)); return place(o, loc, rot)

def hue(i, n, s=.82, v=.95):
    r, g, b = colorsys.hsv_to_rgb(i/n, s, v); return '#%02x%02x%02x' % (round(r*255), round(g*255), round(b*255))

def ring(n, radius, size, loc=(0, 0, 0), rot=(0, 0, 0), **k):
    """Hue wheel of separate blocks, flat in its own XY plane."""
    root = bpy.data.objects.new('ring', None); bpy.context.scene.collection.objects.link(root)
    for i in range(n):
        a = 2*math.pi*i/n
        o = box(size, hue(i, n), (radius*math.cos(a), radius*math.sin(a), 0), (0, 0, math.degrees(a)), **k); o.parent = root
    return place(root, loc, rot)

def cyc(color, depth=6, width=60, front=20, height=30, radius=4, rough=.9, base=None):
    """Seamless studio backdrop curving up behind the set."""
    pr = [(-front, 0)] + [(depth-radius+radius*math.sin(t), radius-radius*math.cos(t)) for t in [i/24*math.pi/2 for i in range(25)]] + [(depth, height)]
    v = [(x, y, z) for y, z in pr for x in (-width, width)]; f = [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(len(pr)-1)]
    m = bpy.data.meshes.new('cyc'); m.from_pydata(v, [], f); [setattr(p, 'use_smooth', True) for p in m.polygons]
    o = bpy.data.objects.new('cyc', m); bpy.context.scene.collection.objects.link(o); m.materials.append(mat(color, rough))
    if base:
        b = m.materials[0].node_tree.nodes['Principled BSDF']; b.inputs['Emission Color'].default_value = lin(base); b.inputs['Emission Strength'].default_value = 1
    return o

def aim(o, at): o.rotation_euler = (Vector(at)-o.location).to_track_quat('-Z', 'Y').to_euler()
def light(loc, at, power, size=3, color='#ffffff', shape='SQUARE'):
    l = bpy.data.lights.new('l', 'AREA'); l.energy = power; l.size = size; l.color = lin(color)[:3]; l.shape = shape
    o = bpy.data.objects.new('l', l); bpy.context.scene.collection.objects.link(o); o.location = loc; aim(o, at); return o
def sun(rot, power, angle=6, color='#ffffff'):
    l = bpy.data.lights.new('s', 'SUN'); l.energy = power; l.angle = math.radians(angle); l.color = lin(color)[:3]
    o = bpy.data.objects.new('s', l); bpy.context.scene.collection.objects.link(o); return place(o, (0, 0, 10), rot)
def world(color, strength):
    w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True
    b = w.node_tree.nodes['Background']; b.inputs[0].default_value = lin(color); b.inputs[1].default_value = strength
def camera(loc, at, lens=60, shift=(0, 0)):
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); bpy.context.scene.collection.objects.link(o); o.location = loc; aim(o, at)
    c.lens = lens; c.shift_x, c.shift_y = shift; c.clip_end = 500; bpy.context.scene.camera = o; return o

def render(name, w, h, samples=96, alpha=False, look='None', exposure=0.):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'
    s.cycles.samples = samples; s.cycles.use_denoising = True; s.cycles.denoiser = 'OPENIMAGEDENOISE'; s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = .02
    s.cycles.max_bounces = 6; s.cycles.sample_clamp_indirect = 6
    s.view_settings.view_transform = 'Khronos PBR Neutral'; s.view_settings.exposure = exposure
    s.render.film_transparent = alpha; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA' if alpha else 'RGB'
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    s.render.filepath = OUT+name+'.png'; bpy.ops.render.render(write_still=True)
