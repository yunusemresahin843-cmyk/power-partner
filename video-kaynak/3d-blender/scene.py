# Photoreal "Liverpool Concert" marquee sign - Blender/Cycles scene + camera moves.
# usage: python scene.py MODE OUTDIR [--frames a-b] [--pct 100] [--samples 48]
import bpy, bmesh, math, sys, os, time, random, argparse
from mathutils import Vector, Matrix, Euler, Quaternion

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument('mode'); ap.add_argument('out')
ap.add_argument('--frames', default=None); ap.add_argument('--pct', type=int, default=100)
ap.add_argument('--samples', type=int, default=48); ap.add_argument('--thr', type=float, default=0.035)
ap.add_argument('--fog', type=int, default=0); ap.add_argument('--exp', type=float, default=-.15); ap.add_argument('--look', default='AgX - Punchy'); ap.add_argument('--mb', type=int, default=1); ap.add_argument('--dq', default='BALANCED'); ap.add_argument('--pf', default='ACCURATE'); ap.add_argument('--glq', default='Medium'); ap.add_argument('--bnc', type=int, default=1); ap.add_argument('--shutter', type=float, default=.5); ap.add_argument('--comp', type=int, default=1); ap.add_argument('--dn', type=int, default=1); ap.add_argument('--haze', type=float, default=.0095); ap.add_argument('--blend', default=None)
A = ap.parse_args(sys.argv[1:])

bpy.ops.wm.read_factory_settings(use_empty=True)
D = bpy.data; C = bpy.context; SC = C.scene
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'

def P(t, a, b): return min(1, max(0, (t - a) / (b - a)))
def lerp(a, b, k): return a + (b - a) * k
def eIO(x): return 4 * x ** 3 if x < .5 else 1 - (-2 * x + 2) ** 3 / 2
def eIn(x): return x ** 3
def eOut(x): return 1 - (1 - x) ** 3
def eSine(x): return .5 - .5 * math.cos(math.pi * x)

def link(o, coll=None):
    (coll or SC.collection).objects.link(o); return o
def new_obj(name, data, coll=None):
    return link(D.objects.new(name, data), coll)

# ---------------------------------------------------------------- materials
def nmat(name):
    m = D.materials.new(name)
    try: m.use_nodes = True
    except Exception: pass
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    return m, nt, out

def principled(name, base, metallic=0., rough=.4, coat=0., coat_rough=.03, rvar=None, rscale=6., bump=0., bscale=40., spec=.5):
    m, nt, out = nmat(name)
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (*base, 1)
    b.inputs['Metallic'].default_value = metallic
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = spec
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = coat_rough
    tc = nt.nodes.new('ShaderNodeTexCoord')
    if rvar:
        nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = rscale; nz.inputs['Detail'].default_value = 6
        nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
        mr = nt.nodes.new('ShaderNodeMapRange')
        mr.inputs['From Min'].default_value = .3; mr.inputs['From Max'].default_value = .7
        mr.inputs['To Min'].default_value = rvar[0]; mr.inputs['To Max'].default_value = rvar[1]
        nt.links.new(nz.outputs['Fac'], mr.inputs['Value']); nt.links.new(mr.outputs['Result'], b.inputs['Roughness'])
    if bump:
        nz2 = nt.nodes.new('ShaderNodeTexNoise'); nz2.inputs['Scale'].default_value = bscale; nz2.inputs['Detail'].default_value = 4
        nt.links.new(tc.outputs['Object'], nz2.inputs['Vector'])
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = .02
        nt.links.new(nz2.outputs['Fac'], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
        if coat: nt.links.new(bp.outputs['Normal'], b.inputs['Coat Normal']) if False else None
    nt.links.new(b.outputs[0], out.inputs['Surface'])
    return m

def emission_mat(name, color, strength):
    m, nt, out = nmat(name)
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*color, 1); e.inputs['Strength'].default_value = strength
    nt.links.new(e.outputs[0], out.inputs['Surface'])
    return m

def bulb_mat(name):
    # frosted incandescent bulb: hot centre, softer rim, glossy glass reflection on top
    m, nt, out = nmat(name)
    bb = nt.nodes.new('ShaderNodeBlackbody'); bb.inputs['Temperature'].default_value = 2550
    val = nt.nodes.new('ShaderNodeValue'); val.name = 'STR'; val.outputs[0].default_value = 30
    lw = nt.nodes.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = .35
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = 1.0; mr.inputs['To Max'].default_value = .28
    nt.links.new(lw.outputs['Facing'], mr.inputs['Value'])
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
    nt.links.new(mr.outputs['Result'], mul.inputs[0]); nt.links.new(val.outputs[0], mul.inputs[1])
    em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(bb.outputs[0], em.inputs['Color']); nt.links.new(mul.outputs[0], em.inputs['Strength'])
    gl = nt.nodes.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = .06
    fr = nt.nodes.new('ShaderNodeFresnel'); fr.inputs['IOR'].default_value = 1.5
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(fr.outputs[0], mix.inputs[0]); nt.links.new(em.outputs[0], mix.inputs[1]); nt.links.new(gl.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
    return m, val

def marble_mat(name, base=(.012, .010, .010), vein=(.07, .06, .055), rough=(.04, .14)):
    m, nt, out = nmat(name)
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = .9; nz.inputs['Detail'].default_value = 8; nz.inputs['Distortion'].default_value = 3.5
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    cr = nt.nodes.new('ShaderNodeValToRGB')
    el = cr.color_ramp.elements
    el[0].position = .47; el[0].color = (*base, 1); el[1].position = .5; el[1].color = (*vein, 1)
    e3 = el.new(.53); e3.color = (*base, 1)
    nt.links.new(nz.outputs['Fac'], cr.inputs['Fac']); nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])
    nz2 = nt.nodes.new('ShaderNodeTexNoise'); nz2.inputs['Scale'].default_value = 3; nz2.inputs['Detail'].default_value = 5
    nt.links.new(tc.outputs['Object'], nz2.inputs['Vector'])
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = .3; mr.inputs['From Max'].default_value = .7
    mr.inputs['To Min'].default_value = rough[0]; mr.inputs['To Max'].default_value = rough[1]
    nt.links.new(nz2.outputs['Fac'], mr.inputs['Value']); nt.links.new(mr.outputs['Result'], b.inputs['Roughness'])
    nt.links.new(b.outputs[0], out.inputs['Surface'])
    return m

def floor_mat(name):
    # wet polished stone tiles: glossy puddles + rougher dry patches, darker grout lines
    m, nt, out = nmat(name)
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    br = nt.nodes.new('ShaderNodeTexBrick'); br.offset = 0.; br.squash = 1.
    br.inputs['Scale'].default_value = .5; br.inputs['Mortar Size'].default_value = .012; br.inputs['Brick Width'].default_value = 1.; br.inputs['Row Height'].default_value = 1.
    br.inputs['Color1'].default_value = (.05, .04, .037, 1); br.inputs['Color2'].default_value = (.035, .028, .026, 1); br.inputs['Mortar'].default_value = (.004, .003, .003, 1)
    nt.links.new(tc.outputs['Object'], br.inputs['Vector'])
    nt.links.new(br.outputs['Color'], b.inputs['Base Color'])
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = .35; nz.inputs['Detail'].default_value = 6; nz.inputs['Roughness'].default_value = .6
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = .44; mr.inputs['From Max'].default_value = .56
    mr.inputs['To Min'].default_value = .02; mr.inputs['To Max'].default_value = .3
    nt.links.new(nz.outputs['Fac'], mr.inputs['Value']); nt.links.new(mr.outputs['Result'], b.inputs['Roughness'])
    nz2 = nt.nodes.new('ShaderNodeTexNoise'); nz2.inputs['Scale'].default_value = 60; nz2.inputs['Detail'].default_value = 3
    nt.links.new(tc.outputs['Object'], nz2.inputs['Vector'])
    bm = nt.nodes.new('ShaderNodeMath'); bm.operation = 'MULTIPLY'
    nt.links.new(nz2.outputs['Fac'], bm.inputs[0]); nt.links.new(mr.outputs['Result'], bm.inputs[1])
    gm = nt.nodes.new('ShaderNodeMath'); gm.operation = 'SUBTRACT'
    nt.links.new(bm.outputs[0], gm.inputs[0]); nt.links.new(br.outputs['Fac'], gm.inputs[1]); bm = gm
    bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .5; bp.inputs['Distance'].default_value = .01
    nt.links.new(bm.outputs[0], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    nt.links.new(b.outputs[0], out.inputs['Surface'])
    return m

def glow_mat(name, color, strength):
    # emission, brighter low in the opening, fading upwards (like light pouring from a hall)
    m, nt, out = nmat(name)
    tc = nt.nodes.new('ShaderNodeTexCoord'); sx = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sx.inputs[0])
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = strength; mr.inputs['To Max'].default_value = strength * .25
    nt.links.new(sx.outputs['Y'], mr.inputs['Value'])
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*color, 1)
    nt.links.new(mr.outputs['Result'], e.inputs['Strength'])
    nt.links.new(e.outputs[0], out.inputs['Surface'])
    return m

def volume_mat(name, density, color=(1, .93, .9), aniso=.55):
    m, nt, out = nmat(name)
    v = nt.nodes.new('ShaderNodeVolumePrincipled')
    v.inputs['Density'].default_value = density; v.inputs['Color'].default_value = (*color, 1); v.inputs['Anisotropy'].default_value = aniso
    nt.links.new(v.outputs[0], out.inputs['Volume'])
    return m

def fog_mat(name, density):
    # low lying stage fog: noise density fading with height (object generated Z)
    m, nt, out = nmat(name)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.6; nz.inputs['Detail'].default_value = 3; nz.inputs['Roughness'].default_value = .55
    nz.name = 'FOGN'
    try: nz.noise_dimensions = '4D'
    except Exception: pass
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    sx = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Generated'], sx.inputs[0])
    hz = nt.nodes.new('ShaderNodeMapRange'); hz.inputs['From Min'].default_value = 0; hz.inputs['From Max'].default_value = 1
    hz.inputs['To Min'].default_value = 1; hz.inputs['To Max'].default_value = 0
    nt.links.new(sx.outputs['Z'], hz.inputs['Value'])
    cn = nt.nodes.new('ShaderNodeMapRange'); cn.inputs['From Min'].default_value = .42; cn.inputs['From Max'].default_value = .7
    nt.links.new(nz.outputs['Fac'], cn.inputs['Value'])
    mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'
    nt.links.new(cn.outputs['Result'], mu.inputs[0]); nt.links.new(hz.outputs['Result'], mu.inputs[1])
    mu2 = nt.nodes.new('ShaderNodeMath'); mu2.operation = 'MULTIPLY'; mu2.inputs[1].default_value = density
    nt.links.new(mu.outputs[0], mu2.inputs[0])
    v = nt.nodes.new('ShaderNodeVolumePrincipled'); v.inputs['Color'].default_value = (1, .95, .93, 1); v.inputs['Anisotropy'].default_value = .3
    nt.links.new(mu2.outputs[0], v.inputs['Density'])
    nt.links.new(v.outputs[0], out.inputs['Volume'])
    return m, nz

M = {}
M['paint'] = principled('paint', (.32, .012, .010), metallic=.55, rough=.3, coat=1, coat_rough=.04, rvar=(.22, .42), rscale=4)
M['panel'] = principled('panel', (.20, .006, .007), metallic=.25, rough=.22, coat=1, coat_rough=.02, rvar=(.14, .3), rscale=3)
M['band'] = principled('band', (.42, .03, .02), metallic=.6, rough=.32, coat=.9, coat_rough=.05, rvar=(.25, .4), rscale=5)
M['chrome'] = principled('chrome', (.93, .92, .91), metallic=1, rough=.06, rvar=(.03, .14), rscale=9)
M['lface'] = principled('lface', (.98, .95, .9), metallic=1, rough=.13, rvar=(.09, .2), rscale=12)
M['lbevel'] = principled('lbevel', (.98, .84, .62), metallic=1, rough=.05, rvar=(.03, .1), rscale=12)
M['black'] = principled('black', (.015, .013, .013), metallic=0, rough=.45)
M['marble'] = principled('granite', (.011, .009, .009), metallic=0, rough=.1, rvar=(.05, .2), rscale=14, spec=.6)
M['brass'] = principled('brass', (.95, .66, .32), metallic=1, rough=.18, rvar=(.12, .3), rscale=8)
M['floor'] = floor_mat('floor')
M['stone'] = principled('stone', (.13, .105, .095), metallic=0, rough=.5, rvar=(.35, .65), rscale=2, bump=.25, bscale=18)
M['wall'] = principled('wall', (.03, .022, .02), rough=.7)
M['glow'] = glow_mat('glow', (1., .07, .02), 2.0)
M['ledred'] = emission_mat('ledred', (1., .05, .015), 6)
M['bulbA'], VAL_A = bulb_mat('bulbA')
M['bulbB'], VAL_B = bulb_mat('bulbB')

# ---------------------------------------------------------------- geometry helpers
def rrect(w, h, r, n=14):
    pts = []
    for (x, y, a0) in [(w/2-r, h/2-r, 0), (-w/2+r, h/2-r, 90), (-w/2+r, -h/2+r, 180), (w/2-r, -h/2+r, 270)]:
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n); pts.append((x + r * math.cos(a), y + r * math.sin(a)))
    return pts

def path_samples(pts, n, offset=0.):
    segs = []; L = 0
    for i in range(len(pts)):
        a = pts[i]; b = pts[(i + 1) % len(pts)]; l = math.dist(a, b); segs.append((a, b, l)); L += l
    out = []
    for k in range(n):
        d = ((k + offset) * L / n) % L; acc = 0; idx = 0
        while acc + segs[idx][2] < d: acc += segs[idx][2]; idx += 1
        a, b, l = segs[idx]; u = (d - acc) / l if l else 0
        out.append((a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u))
    return out, L

def curve_obj(name, loops, extrude=0., bevel=0., bres=3, dims='2D', fill='BOTH', cyclic=True):
    cu = D.curves.new(name, 'CURVE'); cu.dimensions = dims
    if dims == '2D': cu.fill_mode = fill
    else: cu.fill_mode = 'FULL'
    cu.extrude = extrude; cu.bevel_depth = bevel; cu.bevel_resolution = bres
    for loop in loops:
        sp = cu.splines.new('POLY'); sp.points.add(len(loop) - 1)
        for i, (x, y) in enumerate(loop): sp.points[i].co = (x, y, 0, 1)
        sp.use_cyclic_u = cyclic
    return new_obj(name, cu)

def to_mesh(o, mats, assign=None, smooth_angle=35):
    C.view_layer.update()
    dg = C.evaluated_depsgraph_get()
    me = D.meshes.new_from_object(o.evaluated_get(dg))
    mw = o.matrix_world.copy(); name = o.name
    D.objects.remove(o)
    me.materials.clear()
    for m in mats: me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = True
        if assign: p.material_index = assign(p.normal)
    try: me.set_sharp_from_angle(angle=math.radians(smooth_angle))
    except Exception as e: print('sharp', e)
    no = new_obj(name, me); no.matrix_world = mw
    return no

def bm_to_obj(name, bm, mats, smooth=True, angle=35):
    me = D.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    for p in me.polygons: p.use_smooth = smooth
    if smooth:
        try: me.set_sharp_from_angle(angle=math.radians(angle))
        except Exception: pass
    return new_obj(name, me)

def bm_torus(bm, R, r, seg=96, rseg=16, mat=Matrix()):
    vs = []
    for i in range(seg):
        a = 2 * math.pi * i / seg; ring = []
        for j in range(rseg):
            b = 2 * math.pi * j / rseg
            p = Vector(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
            ring.append(bm.verts.new(mat @ p))
        vs.append(ring)
    for i in range(seg):
        for j in range(rseg):
            a, b = vs[i][j], vs[(i + 1) % seg][j]; c, d = vs[(i + 1) % seg][(j + 1) % rseg], vs[i][(j + 1) % rseg]
            bm.faces.new((a, b, c, d))

def bm_cyl(bm, r1, r2, z0, z1, seg=96, mat=Matrix(), bevel=0.):
    geom = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=z1 - z0,
                                 matrix=mat @ Matrix.Translation((0, 0, (z0 + z1) / 2)))
    if bevel:
        vset = set(geom['verts'])
        edges = [e for e in bm.edges if e.verts[0] in vset and e.verts[1] in vset and len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(50)]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=3, affect='EDGES', profile=.5)

def bm_box(bm, sx, sy, sz, center, bevel=0.):
    geom = bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation(center) @ Matrix.Diagonal((sx, sy, sz, 1)))
    if bevel:
        vset = set(geom['verts'])
        edges = [e for e in bm.edges if e.verts[0] in vset and e.verts[1] in vset]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=3, affect='EDGES', profile=.5)

def bm_ring(bm, rin, rout, z0, z1, seg=192):
    rings = []
    for (r, z) in [(rout, z0), (rout, z1), (rin, z1), (rin, z0)]:
        rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)])
    for k in range(4):
        A_, B_ = rings[k], rings[(k + 1) % 4]
        for i in range(seg):
            bm.faces.new((A_[i], A_[(i + 1) % seg], B_[(i + 1) % seg], B_[i]))

# ---------------------------------------------------------------- the sign
W, H, DEP, R = 3.4, 1.75, .34, .36
STAGE_TOP = .54
SIGN_Z = STAGE_TOP + .5 + H / 2          # 1.79
sign = D.objects.new('SIGN', None); link(sign); sign.location = (0, 0, SIGN_Z)
ROTX = Matrix.Rotation(math.radians(90), 4, 'X')

def place(o, y, back=False):
    o.matrix_world = Matrix.Translation((0, y, 0)) @ ((Matrix.Rotation(math.pi, 4, 'Z') @ ROTX) if back else ROTX)
    return o

# body: rounded box; flat faces -> panel material, rest -> paint
body = curve_obj('body', [rrect(W, H, R)], extrude=DEP / 2, bevel=.018, bres=4)
body.matrix_world = ROTX
body = to_mesh(body, [M['paint'], M['panel']], assign=lambda n: 1 if abs(n.z) > .98 else 0)
body.parent = sign

for side, sgn in (('F', -1), ('B', 1)):
    back = sgn > 0
    face_y = sgn * (DEP / 2 + .018)
    band = curve_obj('band' + side, [rrect(W - .07, H - .07, R - .035), rrect(W - .44, H - .44, R - .2)], extrude=.014, bevel=.006, bres=3)
    place(band, face_y + sgn * .02, back); band = to_mesh(band, [M['band']]); band.parent = sign
    for nm, (w_, h_, r_, rad, dy) in {'rimO': (W - .07, H - .07, R - .035, .02, .03), 'rimI': (W - .44, H - .44, R - .2, .016, .03),
                                      'rimE': (W + .02, H + .02, R + .01, .022, -.005)}.items():
        tb = curve_obj(nm + side, [rrect(w_, h_, r_, 18)], bevel=rad, bres=5, dims='3D')
        place(tb, face_y + sgn * dy, back); tb = to_mesh(tb, [M['chrome']]); tb.parent = sign
    # bulbs (two alternating chase groups) + chrome sockets
    pts, L = path_samples(rrect(W - .255, H - .255, R - .12, 24), 52, offset=.5)
    bmA, bmB, bmS = bmesh.new(), bmesh.new(), bmesh.new()
    by = face_y + sgn * .085
    for i, (x, z) in enumerate(pts):
        bm = bmA if i % 2 == 0 else bmB
        bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=8, radius=.036, matrix=Matrix.Translation((x, by, z)))
        rotm = Matrix.Translation((x, face_y + sgn * .045, z)) @ Matrix.Rotation(math.radians(90), 4, 'X')
        bmesh.ops.create_cone(bmS, cap_ends=True, segments=14, radius1=.046, radius2=.04, depth=.03, matrix=rotm)
    bA = bm_to_obj('bulbA' + side, bmA, [M['bulbA']]); bA.parent = sign
    bB = bm_to_obj('bulbB' + side, bmB, [M['bulbB']]); bB.parent = sign
    sk = bm_to_obj('sock' + side, bmS, [M['chrome']]); sk.parent = sign
    for o in (bA, bB): o.visible_shadow = False

# 3D letters (logo font)
FONT = D.fonts.load(os.path.join(HERE, 'PlayfairDisplay-900Italic.ttf'))
LETTERS = []
def letters(txt, target_w, anchor, val, side):
    cu = D.curves.new('t_' + txt, 'FONT'); cu.body = txt; cu.font = FONT; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'
    cu.size = 1; cu.extrude = .032; cu.bevel_depth = .009; cu.bevel_resolution = 3
    o = new_obj('t_' + txt + side, cu)
    C.view_layer.update()
    cu.size = target_w / max(o.dimensions.x, 1e-3)
    o = to_mesh(o, [M['lbevel'], M['lface']], assign=lambda n: 1 if n.z > .9 else 0, smooth_angle=30)
    me = o.data; xs = [v.co.x for v in me.vertices]; ys = [v.co.y for v in me.vertices]
    dz = (val - max(ys)) if anchor == 'top' else (val - min(ys))
    me.transform(Matrix.Translation((-(min(xs) + max(xs)) / 2, dz, 0)))
    print('TEXT', txt, 'w %.2f -> z %.2f..%.2f' % (max(xs) - min(xs), min(ys) + dz, max(ys) + dz))
    sgn = -1 if side == 'F' else 1
    y = sgn * (DEP / 2 + .018 + .041)
    o.matrix_world = Matrix.Translation((0, y, 0)) @ ((Matrix.Rotation(math.pi, 4, 'Z') @ ROTX) if side == 'B' else ROTX)
    o.parent = sign; LETTERS.append(o)
    return o
for side in ('F', 'B'):
    letters('Liverpool', 2.42, 'top', .585, side)
    letters('Concert', 1.86, 'bottom', -.585, side)

# centre pole + pivot (the sign is mounted so it can turn)
bm = bmesh.new()
bm_cyl(bm, .075, .075, STAGE_TOP, SIGN_Z - H / 2 + .02, 48)
bm_cyl(bm, .26, .22, STAGE_TOP, STAGE_TOP + .06, 64, bevel=.012)
bm_cyl(bm, .12, .12, SIGN_Z - H / 2 - .09, SIGN_Z - H / 2 + .01, 48, bevel=.01)
bm_to_obj('pole', bm, [M['chrome']])

# ---------------------------------------------------------------- stage, floor, architecture
bm = bmesh.new()
for i, (r, z0, z1) in enumerate([(3.4, 0, .18), (2.9, .18, .36), (2.4, .36, .54)]):
    bm_cyl(bm, r, r, z0, z1, 192, bevel=.014)
bm_to_obj('stage', bm, [M['marble']], angle=40)
bm = bmesh.new()
for (r, z) in [(3.4 - .025, .18), (2.9 - .025, .36), (2.4 - .025, .54)]:
    bm_torus(bm, r, .009, 192, 8, Matrix.Translation((0, 0, z + .002)))
bm_to_obj('inlay', bm, [M['brass']])
bm = bmesh.new(); bm_torus(bm, 3.47, .018, 192, 8, Matrix.Translation((0, 0, .02)))
led = bm_to_obj('led', bm, [M['ledred']])

bm = bmesh.new(); bmesh.ops.create_circle(bm, cap_ends=True, segments=128, radius=19)
bm_to_obj('floor', bm, [M['floor']], smooth=False)

NCOL, RC, CH = 12, 11.2, 9.2
def column_bm():
    bm = bmesh.new(); seg = 20 * 8; rings = []
    for z in [0.62, 3.2, 6.4, CH - .55]:
        k = z / CH; rr = .5 * (1 - .1 * k ** 1.6)
        ring = []
        for i in range(seg):
            a = 2 * math.pi * i / seg; f = max(0, math.cos(20 * a)) ** .8
            ring.append(bm.verts.new(((rr - .035 * f) * math.cos(a), (rr - .035 * f) * math.sin(a), z)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        for i in range(seg):
            bm.faces.new((rings[k][i], rings[k][(i + 1) % seg], rings[k + 1][(i + 1) % seg], rings[k + 1][i]))
    bm_box(bm, 1.3, 1.3, .34, (0, 0, .17), bevel=.02)
    bm_torus(bm, .53, .085, 64, 12, Matrix.Translation((0, 0, .43)))
    bm_torus(bm, .5, .045, 64, 10, Matrix.Translation((0, 0, .57)))
    bm_torus(bm, .47, .06, 64, 10, Matrix.Translation((0, 0, CH - .55)))
    bm_cyl(bm, .45, .66, CH - .5, CH - .25, 64)
    bm_box(bm, 1.42, 1.42, .25, (0, 0, CH - .125), bevel=.02)
    return bm
cbm = column_bm(); cme = D.meshes.new('column'); cbm.to_mesh(cme); cbm.free()
cme.materials.append(M['stone'])
for p in cme.polygons: p.use_smooth = True
try: cme.set_sharp_from_angle(angle=math.radians(40))
except Exception: pass
for i in range(NCOL):
    a = 2 * math.pi * (i + .5) / NCOL
    o = new_obj('col%d' % i, cme); o.location = (RC * math.sin(a), -RC * math.cos(a), 0); o.rotation_euler.z = a
bm = bmesh.new()
bm_ring(bm, RC - .85, RC + .85, CH, CH + 1.0)
bm_ring(bm, RC - 1.05, RC + 1.05, CH + 1.0, CH + 1.12)
bm_ring(bm, RC - 1.15, RC + 1.15, CH + 1.12, CH + 1.45)
bm_to_obj('entab', bm, [M['stone']], angle=30)
bm = bmesh.new(); bmesh.ops.create_circle(bm, cap_ends=True, segments=128, radius=16, matrix=Matrix.Translation((0, 0, CH + 1.45)))
bm_to_obj('ceiling', bm, [M['wall']], smooth=False)
# outer wall (12-gon) with real arched openings; short lit tunnels behind them (red light pouring in)
RW = 15.0; HW = CH + 1.45; AW, AH, TD = 2.8, 7.0, 2.6
def arch_pts(w, h, n=24):
    pts = [(w / 2, 0)]
    for i in range(n + 1):
        a = math.pi * i / n; pts.append((w / 2 * math.cos(a), h - w / 2 + w / 2 * math.sin(a)))
    pts.append((-w / 2, 0)); return pts
PW = 2 * RW * math.tan(math.pi / NCOL) + .02
ARCH = arch_pts(AW, AH)
for i in range(NCOL):
    a = 2 * math.pi * i / NCOL
    Mw = Matrix.Translation((RW * math.sin(a), -RW * math.cos(a), 0)) @ Matrix.Rotation(a, 4, 'Z') @ ROTX
    pn = curve_obj('wall%d' % i, [[(PW / 2, 0), (PW / 2, HW), (-PW / 2, HW), (-PW / 2, 0)], list(reversed(ARCH))])
    pn.matrix_world = Mw; to_mesh(pn, [M['wall']])
    bm = bmesh.new(); vs0 = [bm.verts.new((x, y, 0)) for x, y in ARCH[1:-1]]; vs1 = [bm.verts.new((x, y, TD)) for x, y in ARCH[1:-1]]
    for k in range(len(vs0) - 1): bm.faces.new((vs0[k], vs0[k + 1], vs1[k + 1], vs1[k]))
    bm.faces.new((vs0[0], vs1[0], vs1[0 + 1], vs0[0 + 1])) if False else None
    for v in bm.verts: v.co = Mw @ v.co
    bm_to_obj('tun%d' % i, bm, [M['stone']], smooth=True, angle=60)
    ar = curve_obj('arch%d' % i, [ARCH]); ar.matrix_world = Mw @ Matrix.Translation((0, 0, TD - .02)); to_mesh(ar, [M['glow']])
    ld = D.lights.new('tl%d' % i, 'AREA'); ld.shape = 'RECTANGLE'; ld.size, ld.size_y = AW * .8, AH * .6; ld.energy = 900; ld.color = (1, .08, .025)
    lo_ = new_obj('tl%d' % i, ld)
    lo_.matrix_world = Mw @ Matrix.Translation((0, AH * .45, TD - .3)) @ Matrix.Rotation(math.pi, 4, 'X') @ Matrix.Rotation(0, 4, 'Z')

# reflection cards (seen only in reflections) -> gives the metal letters & chrome a studio sheen
def card(name, w, h, loc, target, strength):
    m, nt, out = nmat(name)
    tc = nt.nodes.new('ShaderNodeTexCoord'); sx = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Generated'], sx.inputs[0])
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = strength * .15; mr.inputs['To Max'].default_value = strength
    nt.links.new(sx.outputs['Y'], mr.inputs['Value'])
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (1, .9, .8, 1); nt.links.new(mr.outputs['Result'], e.inputs['Strength'])
    nt.links.new(e.outputs[0], out.inputs['Surface'])
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=.5, matrix=Matrix.Diagonal((w, h, 1, 1)))
    o = bm_to_obj(name, bm, [m], smooth=False)
    d = (Vector(target) - Vector(loc)).normalized(); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); o.location = loc
    for k in ('visible_camera', 'visible_diffuse', 'visible_transmission', 'visible_volume_scatter', 'visible_shadow'): setattr(o, k, False)
    try: m.cycles.emission_sampling = 'NONE'
    except Exception: pass
    return o
for s_ in (-1, 1):
    card('cardU%d' % s_, 5.0, 1.6, (0, 6.2 * s_, SIGN_Z + 2.3), (0, 0, SIGN_Z), 3.5)

# ---------------------------------------------------------------- lights
def light(name, typ, energy, color, loc, target=None, size=None, spot=None, blend=.25, radius=.1):
    ld = D.lights.new(name, typ); ld.energy = energy; ld.color = color
    if typ == 'AREA':
        ld.shape = 'RECTANGLE'; ld.size, ld.size_y = size
    elif typ in ('SPOT', 'POINT'):
        ld.shadow_soft_size = radius
    if typ == 'SPOT': ld.spot_size = math.radians(spot); ld.spot_blend = blend
    o = new_obj(name, ld); o.location = loc
    if target is not None:
        d = (Vector(target) - Vector(loc)).normalized(); o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return o

CEN = (0, 0, SIGN_Z)
for s in (-1, 1):
    light('key%d' % s, 'AREA', 600, (1, .86, .72), (1.6 * s, 5.2 * s, 6.2), (0, 0, SIGN_Z), size=(3.2, 1.2))
    light('fill%d' % s, 'AREA', 70, (1, .75, .6), (-3.5 * s, 4.0 * s, 1.0), (0, 0, SIGN_Z), size=(1.5, 1.5))
for i in range(6):   # beams from the gallery converging on the sign
    a = 2 * math.pi * (i + .25) / 6; col = (1, .78, .55) if i % 2 == 0 else (1, .2, .07)
    light('beam%d' % i, 'SPOT', 9000, col, (6.2 * math.sin(a), -6.2 * math.cos(a), CH + .9), (0, 0, SIGN_Z - .3), spot=6.5, blend=.3, radius=.05)
for i in range(NCOL):  # red uplights washing the columns
    a = 2 * math.pi * (i + .5) / NCOL; rr = RC - 1.25
    light('up%d' % i, 'SPOT', 4200, (1, .06, .02), (rr * math.sin(a), -rr * math.cos(a), .08),
          ((RC - .1) * math.sin(a), -(RC - .1) * math.cos(a), 5.0), spot=34, blend=.5, radius=.05)
for s in (-1, 1):
    light('rim%d' % s, 'SPOT', 2500, (1, .1, .03), (0, 5.5 * s, 7.5), (0, 0, SIGN_Z), spot=28, blend=.5, radius=.4)
for i in range(6):   # warm pools on the wet floor around the stage
    a = 2 * math.pi * (i + .5) / 6
    light('pool%d' % i, 'SPOT', 7000, (1, .55, .3), (8.4 * math.sin(a), -8.4 * math.cos(a), CH + .8), (5.2 * math.sin(a), -5.2 * math.cos(a), 0), spot=16, blend=.9, radius=.08)
light('under', 'POINT', 40, (1, .12, .04), (0, 0, .9), radius=.3)

world = D.worlds.new('W'); SC.world = world
try: world.use_nodes = True
except Exception: pass
bgn = [n for n in world.node_tree.nodes if n.type == 'BACKGROUND']
if bgn: bgn[0].inputs['Color'].default_value = (.0004, .0002, .0002, 1)

# haze (homogeneous) + low stage fog (heterogeneous, animated)
bm = bmesh.new(); bm_cyl(bm, 14.9, 14.9, .002, CH + 1.4, 64)
hz = bm_to_obj('haze', bm, [volume_mat('haze', A.haze)], smooth=False) if A.haze > 0 else None
FOGN = None
if A.fog:
    fm, FOGN = fog_mat('fog', .35)
    bm = bmesh.new(); bm_cyl(bm, 8.5, 8.5, .003, .5, 64)
    fg = bm_to_obj('fog', bm, [fm], smooth=False)

# light linking: studio cards + key/fill only light the sign (no stray rectangles on the wet floor)
RECV = D.collections.new('SIGNRECV'); SC.collection.children.link(RECV)
for o in list(SC.objects):
    if o.type == 'MESH' and (o.parent == sign or o.name == 'pole'): RECV.objects.link(o)
METAL = D.collections.new('METALRECV'); SC.collection.children.link(METAL)
for o in list(SC.objects):
    if o.type == 'MESH' and (o in LETTERS or o.name.startswith(('rim', 'sock', 'pole'))): METAL.objects.link(o)
for o in SC.objects:
    if o.name.startswith(('key', 'fill')): o.light_linking.receiver_collection = RECV
    if o.name.startswith('card'): o.light_linking.receiver_collection = METAL
# only the spot beams scatter in the haze (cheaper, and gives the shafts); everything else ignores it
for o in SC.objects:
    if o.type == 'LIGHT' and o.data.type != 'SPOT': o.visible_volume_scatter = False
    if o.type == 'MESH' and any(n in o.name for n in ('bulb', 'arch', 'led')): o.visible_volume_scatter = False
# ---------------------------------------------------------------- render settings
SC.render.engine = 'CYCLES'
cy = SC.cycles; cy.device = 'CPU'
cy.samples = A.samples; cy.use_adaptive_sampling = True; cy.adaptive_threshold = A.thr; cy.adaptive_min_samples = 12
cy.use_denoising = bool(A.dn); cy.denoiser = 'OPENIMAGEDENOISE'; cy.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
cy.denoising_prefilter = A.pf
try: cy.denoising_quality = A.dq
except Exception: pass
cy.use_light_tree = True
cy.max_bounces = 6; cy.diffuse_bounces = 2; cy.glossy_bounces = 3; cy.transmission_bounces = 2; cy.volume_bounces = 0; cy.transparent_max_bounces = 4
if A.bnc: cy.max_bounces = 4; cy.diffuse_bounces = 1; cy.glossy_bounces = 2; cy.transmission_bounces = 1
cy.sample_clamp_direct = 0; cy.sample_clamp_indirect = 6
for k, v in (('blur_glossy', 1.0), ('caustics_reflective', False), ('caustics_refractive', False)):
    try: setattr(cy, k, v)
    except Exception: pass
cy.volume_step_rate = 1.5; cy.volume_max_steps = 256
SC.render.resolution_x, SC.render.resolution_y = 1080, 1920; SC.render.resolution_percentage = A.pct
SC.render.fps = 30
SC.render.use_motion_blur = bool(A.mb); SC.render.motion_blur_shutter = A.shutter
SC.render.use_persistent_data = True
SC.view_settings.view_transform = 'AgX'; SC.view_settings.look = A.look
SC.view_settings.exposure = A.exp
SC.render.image_settings.file_format = 'PNG'; SC.render.image_settings.color_depth = '8'

# compositor: bloom + slight lens dispersion
g = D.node_groups.new('COMP', 'CompositorNodeTree')
g.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
rl = g.nodes.new('CompositorNodeRLayers'); go = g.nodes.new('NodeGroupOutput')
gl = g.nodes.new('CompositorNodeGlare')
gl.inputs['Type'].default_value = 'Bloom'
for k, v in (('Quality', A.glq), ('Threshold', 1.0), ('Strength', .45), ('Size', .75), ('Saturation', 1.0)):
    try: gl.inputs[k].default_value = v
    except Exception as e: print('glare', k, e)
ld = g.nodes.new('CompositorNodeLensdist')
try:
    ld.inputs['Dispersion'].default_value = .012; ld.inputs['Distortion'].default_value = -.006; ld.inputs['Fit'].default_value = True
except Exception as e: print('lens', e)
g.links.new(rl.outputs['Image'], gl.inputs['Image']); g.links.new(gl.outputs['Image'], ld.inputs['Image']); g.links.new(ld.outputs['Image'], go.inputs[0])
SC.compositing_node_group = g
SC.render.use_compositing = bool(A.comp)

# ---------------------------------------------------------------- camera + animation
camd = D.cameras.new('cam'); cam = new_obj('cam', camd); SC.camera = cam
camd.sensor_fit = 'HORIZONTAL'; camd.sensor_width = 36; camd.clip_start = .05; camd.clip_end = 200
camd.dof.use_dof = True; camd.dof.aperture_fstop = 2.8; camd.dof.aperture_blades = 8; camd.dof.aperture_rotation = math.radians(12)
focus = D.objects.new('FOCUS', None); link(focus); camd.dof.focus_object = focus

def shake(t, amp):
    return (amp * (math.sin(t * 2.3 + 1) * .6 + math.sin(t * 5.1 + 2) * .3 + math.sin(t * 9.7) * .1),
            amp * (math.sin(t * 1.7 + 3) * .6 + math.sin(t * 4.3 + 1) * .3 + math.sin(t * 8.9 + 5) * .1))

def pose(mode, t):
    """returns cam_pos, target, lens, sign_rot_deg"""
    srot = 0.
    if mode == 'rin':            # 1.6 s: fast sweeping orbit, then the sign turns to its edge
        k = eIO(P(t, 0, 1.25)); th = lerp(-235, 0, k); Rr = lerp(10.2, 7.0, k); h = lerp(5.8, SIGN_Z, k)
        tz = lerp(1.0, SIGN_Z, k); lens = lerp(30, 60.8, eIO(P(t, .1, 1.25)))
        srot = 90 * eIn(P(t, 1.22, 1.6))
    elif mode == 'flip':         # 0.9 s: edge -> face -> edge in place (page turn)
        th = 0; Rr = 7.0; h = SIGN_Z; tz = SIGN_Z; lens = 60.8
        srot = 90 + 180 * eIO(P(t, .25, .65))
    elif mode == 'in':           # story intro 4.1 s: 360 orbit from high, then push into the sign
        k = eIO(P(t, 0, 3.35)); th = lerp(-360, 0, k); Rr = lerp(10.1, 7.0, k); h = lerp(4.3, SIGN_Z, k)
        tz = lerp(1.45, SIGN_Z, k); lens = lerp(24, 60.8, eIO(P(t, .15, 3.35)))
        pi = eIn(P(t, 3.35, 4.1)); Rr = lerp(Rr, 2.4, pi)
    elif mode == 'turn':         # 0.37 s: frontal, the sign turns from face to edge (into the first page)
        th = 0; Rr = 7.0; h = SIGN_Z; tz = SIGN_Z; lens = 60.8
        srot = 90 * eIn(P(t, 0, .35))
    elif mode == 'look':
        th = 0; Rr = 7.0; h = SIGN_Z; tz = SIGN_Z; lens = 60.8
    elif mode == 'side':
        th = -55; Rr = 7.6; h = SIGN_Z + .6; tz = SIGN_Z; lens = 42
    elif mode == 'wide':
        th = -38; Rr = 9.6; h = 4.4; tz = 1.4; lens = 30
    else:
        raise SystemExit('mode?')
    a = math.radians(th)
    pos = Vector((Rr * math.sin(a), -Rr * math.cos(a), h)); tgt = Vector((0, 0, tz))
    return pos, tgt, lens, srot

NF = {'rin': 48, 'flip': 27, 'turn': 11, 'in': 123, 'look': 1, 'wide': 1, 'side': 1}[A.mode]
prev = None
for f in range(NF):
    t = f / 30.; fr = f + 1
    pos, tgt, lens, srot = pose(A.mode, t)
    d = (tgt - pos).normalized(); q = d.to_track_quat('-Z', 'Y')
    sx, sy = shake(t, .0025 if A.mode != 'flip' else .0012)
    rot = (q.to_matrix().to_4x4() @ Euler((sx, sy, 0)).to_matrix().to_4x4())
    e = rot.to_euler('XYZ', prev) if prev else rot.to_euler('XYZ'); prev = e
    cam.location = pos; cam.rotation_euler = e
    cam.keyframe_insert('location', frame=fr); cam.keyframe_insert('rotation_euler', frame=fr)
    camd.lens = lens; camd.keyframe_insert('lens', frame=fr)
    sign.rotation_euler = (0, 0, math.radians(srot)); sign.keyframe_insert('rotation_euler', frame=fr)
    focus.location = Vector((0, 0, SIGN_Z)) + (pos - Vector((0, 0, SIGN_Z))).normalized() * .2
    focus.keyframe_insert('location', frame=fr)
    # incandescent chase: two groups breathing in counter-phase (thermal lag -> soft)
    c = .5 + .5 * math.sin(t * 7.0)
    VAL_A.outputs[0].default_value = 6 + 30 * c; VAL_A.outputs[0].keyframe_insert('default_value', frame=fr)
    VAL_B.outputs[0].default_value = 6 + 30 * (1 - c); VAL_B.outputs[0].keyframe_insert('default_value', frame=fr)
    if FOGN is not None:
        FOGN.inputs['W'].default_value = t * .12; FOGN.inputs['W'].keyframe_insert('default_value', frame=fr)

if A.blend: bpy.ops.wm.save_as_mainfile(filepath=A.blend)
os.makedirs(A.out, exist_ok=True)
frames = list(range(1, NF + 1))
if A.frames:
    if ',' in A.frames: frames = [int(x) for x in A.frames.split(',') if x]
    else:
        a_, b_ = A.frames.split('-') if '-' in A.frames else (A.frames, A.frames)
        frames = list(range(int(a_), int(b_) + 1))
for fr in frames:
    t0 = time.time(); SC.frame_set(fr)
    SC.render.filepath = os.path.join(A.out, '%04d.png' % fr)
    bpy.ops.render.render(write_still=True)
    print('FRAME', fr, '%.1fs' % (time.time() - t0), flush=True)
