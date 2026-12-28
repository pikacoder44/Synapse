"""Home page artwork. Needs Blender 4.5 and ImageMagick; neither is a project dependency.

1. mkdir /tmp/synapse-art, and put a static cut of public/fonts/anybody.woff2 there as anybody.ttf
   (fontTools instancer, wght 850, wdth 100). Only the podium numbers use it.
2. blender -b --factory-startup -P scripts/artwork/scenes.py -- hero,scale 1 80
   Arguments: scene names, size factor, samples. 0.4 and 20 give a draft in seconds.
   Scenes: hero, scale, scale_m, color, reflex, podium, cats (all ten categories).
3. magick /tmp/synapse-art/<name>.png -quality 82 -define webp:method=6 public/assets/home/<name>.webp
   (hero-m is hero at 900 px wide; categories are 640 px).
"""
import sys, os; sys.path.insert(0, os.path.dirname(__file__))
from kit import *
import bpy, math
args = sys.argv[sys.argv.index('--')+1:]; names, K, SPP = args[0].split(','), float(args[1]), int(args[2])
R = lambda n, w, h, **k: render(n, int(w*K), int(h*K), samples=SPP, **k)

def button(loc, r=1., cap=PAPER, base=INK, press=0., rot=(0, 0, 0)):
    root = bpy.data.objects.new('btn', None); bpy.context.scene.collection.objects.link(root)
    a = lathe(rounded([(0, 0), (1.5*r, 0), (1.34*r, .5*r), (1.02*r, .5*r), (1.02*r, .3*r), (0, .3*r)], .07*r), base, rough=.35, coat=.4)
    b = lathe(rounded([(0, .2*r), (.97*r, .2*r), (.97*r, (.86-press)*r), (0, (1.0-press)*r)], .2*r, 14), cap, rough=.3, coat=.6)
    a.parent = b.parent = root; return place(root, loc, rot)

def key_art(floor=INK):
    reset(); world('#c9c6c2', .16)
    cyc('#0c0d10', depth=40, height=60, radius=20, front=60, width=120, rough=.42, base='#2a2a2b')
    ring(24, 4.7, (1.15, .98, 1.5), loc=(2.3, 4.2, 4.9), rot=(90, 0, -14), bevel=.09, rough=.4, coat=.3)
    figure('giraffe', 5.5, TANG, loc=(2.2, 1.0, 0), turn=-16, depth=.62, bevel=.008)
    figure('human', 1.75, PAPER, loc=(-1.9, -.6, 0), turn=-24, depth=.34)
    button((5.35, -1.9, 0), 1.0, cap=PAPER, base=LIME)
    figure('rabbit', 1.35, LIME, loc=(5.4, -1.9, .99), turn=-20, depth=.3)
    light((-9, -11, 13), (2, 2, 2.5), 4200, 5, '#fff1dc')
    light((13, -3, 9), (4, 1, 2), 1500, 4, '#dfe9ff')
    light((3, 13, 12), (2.3, 4, 5), 1500, 7)

def hero():
    key_art(); camera((1.4, -26, 2.5), (2.0, 0, 4.55), lens=62); R('hero', 1800, 1500)

def scale_set(m):
    reset(); world('#ffe9cf', .55); cyc('#ffa02e', depth=9, rough=.9)
    x = 0 if m else 2.2
    figure('brachiosaurus', 9.2, '#ec7c17', loc=(x+3.4, 6.8, 0), turn=12, depth=.8, bevel=.006)
    figure('giraffe', 5.5, INK, loc=(x+.3, .4, 0), turn=-16, depth=.62, bevel=.008, coat=0)
    figure('human', 1.75, PAPER, loc=(x-2.5, -1.0, 0), turn=-22, depth=.34)
    figure('penguin', 1.0, INK, loc=(x-3.6 if not m else x+2.75, -1.6, 0), turn=16, depth=.26)
    if not m: figure('double-decker', 4.4, '#dd3222', loc=(x+4.6, 1.6, 0), turn=-16, depth=2.3, bevel=.006)
    light((-10, -9, 14), (0, 1, 2), 2700, 3, '#fff6e6'); light((10, -12, 6), (2, 0, 2), 450, 8)
def scale():
    scale_set(False); camera((.7, -20, 2.7), (.9, 0, 3.3), lens=57); R('scale', 1600, 1300)
def scale_m():
    scale_set(True); camera((.1, -21, 2.9), (-.05, 0, 3.95), lens=60); R('scale-m', 900, 1300)

def color():
    reset(); world('#ffffff', .8); cyc('#cfcfcf', depth=14, front=30, height=40, rough=.9)
    n = 24
    for i in range(n):
        a = 2*math.pi*i/n - math.pi*.62; h = .7+3.4*(i/(n-1))
        box((1.35, .74, h), hue(i, n, .8, .96), (3.15*math.cos(a), 3.15*math.sin(a), h/2), (0, 0, math.degrees(a)), bevel=.05, rough=.42, coat=.25)
    light((-9, -7, 13), (0, 0, 1), 2600, 3); light((9, -9, 7), (0, 0, 1), 500, 8)
    camera((0, -17.5, 11.5), (0.1, .1, 3.35), lens=45); R('color', 900, 1500)

def reflex():
    reset(); world('#f4ffd8', .75); cyc(LIME, depth=9, height=40, rough=.85)
    button((0, 0, 0), 1.9, cap=PAPER, base=INK)
    figure('rabbit', 3.0, INK, loc=(.25, 0, 1.88), turn=-18, depth=.55)
    light((-9, -9, 13), (0, 0, 2), 3000, 3, '#fffbe8'); light((10, -10, 6), (0, 0, 2), 600, 8)
    camera((0, -19, 5.4), (0, 0, 3.35), lens=52); R('reflex', 900, 1500)

def podium():
    reset(); world('#c9c6c2', .2); cyc('#15171b', depth=30, height=50, radius=16, front=40, width=90, rough=.5, base='#2f3032')
    for x, h, c, t in ((0, 3.0, TANG, '1'), (-2.75, 2.1, PAPER, '2'), (2.75, 1.45, '#3a3f4a', '3')):
        box((2.6, 2.6, h), c, (x, 0, h/2), bevel=.07, rough=.42, coat=.3)
        text(t, 1.35, INK if t != '3' else PAPER, (x, -1.3, h-1.24), depth=.05, rough=.4)
    p = [(0, 0), (.78, 0), (.78, .26), (.5, .34), (.17, .62), (.17, .98), (.55, 1.2), (.98, 1.75), (1.08, 2.55), (.98, 2.55), (.88, 1.8), (.45, 1.34), (0, 1.26)]
    lathe(rounded(p, .06), '#ffb441', loc=(0, 0, 3.0), rough=.22, coat=.5, metal=.85)
    for s in (-1, 1):
        bpy.ops.mesh.primitive_torus_add(major_radius=.46, minor_radius=.085, major_segments=64, minor_segments=20); o = bpy.context.object
        o.scale = (1, 1.15, 1); [setattr(q, 'use_smooth', True) for q in o.data.polygons]; o.data.materials.append(mat('#ffb441', .22, .5, .85)); place(o, (s*1.12, 0, 5.0), (90, 0, 0))
    light((-8, -10, 12), (0, 0, 2.6), 2300, 4, '#fff1dc'); light((10, -4, 8), (1, 0, 2), 900, 4, '#dfe9ff'); light((0, 9, 11), (0, 0, 4), 900, 6)
    camera((0, -19, 4.4), (0, 0, 2.95), lens=58); R('podium', 1300, 1100)

# One little set per ScaleGuess category: (backdrop, [(id, height, colour, x, y, turn, depth)])
SETS = {
 'animals': ('#ffa02e', [('elephant', 2.5, INK, -.35, .4, -18, .7), ('flamingo', 1.55, CORAL, 1.5, -.7, 14, .22)]),
 'vehicles': (BLUE, [('double-decker', 2.35, CORAL, .75, .5, -20, 1.1), ('bicycle', 1.15, PAPER, -1.0, -.7, 12, .14)]),
 'architecture': ('#e9dfcb', [('eiffel-tower', 3.3, INK, .45, .6, -12, .34), ('windmill', 1.6, CORAL, -1.15, -.5, 16, .3)]),
 'cosmic': ('#1d2230', [('saturn', 2.9, TANG, .1, .5, -16, .4), ('moon', .95, PAPER, -1.45, -.7, 14, .3)]),
 'food': (CORAL, [('pineapple', 2.8, '#ffc23d', .45, .4, -14, .5), ('donut', 1.25, PAPER, -1.15, -.6, 16, .36)]),
 'sports': (LIME, [('basketball-hoop', 3.1, INK, .55, .5, -14, .26), ('basketball', 1.0, TANG, -1.0, -.6, 14, .4)]),
 'nature': ('#2f9d78', [('saguaro', 3.0, LIME, .55, .4, -14, .5), ('sunflower', 1.8, '#ffc23d', -1.1, -.5, 14, .24)]),
 'technology': (CYAN, [('desk-lamp', 2.8, INK, .45, .4, -16, .34), ('game-controller', 1.0, PAPER, -1.0, -.8, 14, .3)]),
 'everyday': ('#dcdcdc', [('guitar', 3.2, CORAL, .7, .4, -16, .3), ('coffee-mug', 1.15, BLUE, -.95, -.6, 14, .5)]),
 'pop-culture': ('#ffcf3f', [('godzilla', 3.0, '#2f9d78', .35, .5, -16, .5), ('mario', 1.15, CORAL, -1.35, -.8, 14, .24)]),
}
def cats():
    for name, (bg, items) in SETS.items():
        reset(); world('#ffffff', .62); cyc(bg, depth=6, rough=.9)
        for id, h, c, x, y, t, d in items: figure(id, h, c, loc=(x, y, 0), turn=t, depth=d)
        light((-7, -8, 10), (0, 0, 1.4), 1450, 2.4, '#fff6e8'); light((8, -9, 5), (0, 0, 1.4), 350, 7)
        camera((0, -14, 3.4), (0, 0, 1.42), lens=100); R('cat-'+name, 720, 720)

for n in names: globals()[n]()
