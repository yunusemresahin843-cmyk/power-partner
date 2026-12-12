# Photoreal champagne bottle (dark green glass, gold foil, Liverpool Concert label) - product-shot render
# usage: python bottle.py SIDE OUT.png [--pct 100] [--samples 256]   SIDE=L (key light from +x) | R (mirrored)
import bpy, bmesh, math, sys, os, argparse
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument('side'); ap.add_argument('out')
ap.add_argument('--pct', type=int, default=100); ap.add_argument('--samples', type=int, default=256)
ap.add_argument('--thr', type=float, default=.01); ap.add_argument('--threads', type=int, default=0)
ap.add_argument('--exp', type=float, default=0.); ap.add_argument('--look', default='AgX - Punchy')
ap.add_argument('--blend', default=None); ap.add_argument('--res', default='600x1800')
ap.add_argument('--cam', default='front'); ap.add_argument('--lm', type=float, default=.12); ap.add_argument('--dens', type=float, default=650); ap.add_argument('--back', type=float, default=5); ap.add_argument('--front', type=float, default=120)
A = ap.parse_args(sys.argv[1:])

bpy.ops.wm.read_factory_settings(use_empty=True)
D = bpy.data; SC = bpy.context.scene
MX = -1. if A.side == 'R' else 1.
mm = .001

# ------------------------------------------------------------------ geometry helpers
def catmull(pts, n=8):
    P = [pts[0]] + list(pts) + [pts[-1]]; out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(n):
            t = k / n; t2 = t * t; t3 = t2 * t
            out.append(tuple(.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2
                                   + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3) for j in range(2)))
    out.append(tuple(pts[-1])); return out

def lathe(name, prof, seg=160, phi0=-math.pi, phi1=math.pi, vpar=None, weld=True, mat=None):
    """prof: [(r,z)] metres bottom->top. phi=0 faces the camera (-y). UV u=phi, v=vpar or normalised index."""
    ncol = seg + 1; verts = []; faces = []
    for (r, z) in prof:
        for j in range(ncol):
            ph = phi0 + (phi1 - phi0) * j / seg
            verts.append((r * math.sin(ph), -r * math.cos(ph), z))
    nr = len(prof)
    for i in range(nr - 1):
        for j in range(seg):
            a = i * ncol + j; faces.append((a, a + 1, a + ncol + 1, a + ncol))
    me = D.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    if vpar is None: vpar = [i / (nr - 1) for i in range(nr)]
    uvl = me.uv_layers.new(name='UV')
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index; i, j = divmod(vi, ncol)
            uvl.data[li].uv = (j / seg, vpar[i])
    if weld:
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-7)
        bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    ob = D.objects.new(name, me); SC.collection.objects.link(ob)
    if mat: me.materials.append(mat)
    return ob

def solidify(ob, th, off=-1., rim=True):
    md = ob.modifiers.new('solid', 'SOLIDIFY'); md.thickness = th; md.offset = off
    md.use_even_offset = True; md.use_quality_normals = True; md.use_rim = rim
    return md

# ------------------------------------------------------------------ profile (mm)
GL = [(0, 29.0), (7, 28.0), (14, 24.5), (21, 18.0), (27, 10.5), (32, 4.6), (35.6, 1.6), (38.2, .25), (40.0, 0),
      (42.0, .55), (43.6, 2.0), (44.6, 4.6), (45.0, 8.5), (45.05, 20), (45.05, 60), (44.95, 120), (44.75, 158),
      (44.2, 172), (42.9, 185), (40.6, 197), (37.3, 208), (33.2, 218), (28.8, 227), (24.7, 235.5), (21.0, 243.5),
      (18.1, 251), (16.2, 258), (15.0, 265), (14.3, 273), (13.85, 281), (13.6, 287.2), (14.1, 288.4), (14.7, 289.6),
      (14.85, 293.5), (14.5, 295.8), (13.4, 297.2), (11.0, 297.9), (5.0, 298.0), (0, 298.0)]
gl = [(r * mm, z * mm) for (r, z) in catmull(GL, 8)]
gl[0] = (0., gl[0][1])

def r_at(z):  # radius of the outer glass at height z (body/neck region, monotone part)
    pts = [p for p in gl if p[1] > 8 * mm]
    for a, b in zip(pts, pts[1:]):
        if a[1] <= z <= b[1] and b[1] > a[1]:
            k = (z - a[1]) / (b[1] - a[1]); return a[0] + (b[0] - a[0]) * k
    return pts[-1][0]

# ------------------------------------------------------------------ materials
def nmat(name):
    m = D.materials.new(name)
    try: m.use_nodes = True
    except Exception: pass
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    return m, nt, nt.nodes.new('ShaderNodeOutputMaterial')

def noise(nt, vec, scale, detail=6., rough=.55, dist=0.):
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
    n.inputs['Distortion'].default_value = dist; nt.links.new(vec, n.inputs['Vector']); return n

def maprange(nt, src, a, b, c, d):
    r = nt.nodes.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = a; r.inputs['From Max'].default_value = b
    r.inputs['To Min'].default_value = c; r.inputs['To Max'].default_value = d; nt.links.new(src, r.inputs['Value']); return r

def bump(nt, height, strength, distance, normal=None):
    b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = strength; b.inputs['Distance'].default_value = distance
    nt.links.new(height, b.inputs['Height'])
    if normal is not None: nt.links.new(normal, b.inputs['Normal'])
    return b

def glass_mat():
    m, nt, out = nmat('glass'); tc = nt.nodes.new('ShaderNodeTexCoord')
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (1, 1, 1, 1); b.inputs['Transmission Weight'].default_value = 1
    b.inputs['IOR'].default_value = 1.52
    nz = noise(nt, tc.outputs['Object'], 9., 4); r = maprange(nt, nz.outputs['Fac'], .35, .65, .006, .03)
    nt.links.new(r.outputs['Result'], b.inputs['Roughness'])
    wav = noise(nt, tc.outputs['Object'], 4.5, 2, .5)          # very gentle waviness of blown glass
    bp = bump(nt, wav.outputs['Fac'], .035, .002); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    nt.links.new(b.outputs[0], out.inputs['Surface'])
    va = nt.nodes.new('ShaderNodeVolumeAbsorption'); va.inputs['Color'].default_value = (.022, .36, .07, 1)
    va.inputs['Density'].default_value = A.dens; nt.links.new(va.outputs[0], out.inputs['Volume'])
    return m

def liquid_mat():
    m, nt, out = nmat('liquid'); b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (1, 1, 1, 1); b.inputs['Transmission Weight'].default_value = 1
    b.inputs['IOR'].default_value = 1.34; b.inputs['Roughness'].default_value = 0
    nt.links.new(b.outputs[0], out.inputs['Surface'])
    va = nt.nodes.new('ShaderNodeVolumeAbsorption'); va.inputs['Color'].default_value = (.93, .8, .42, 1)
    va.inputs['Density'].default_value = 7; nt.links.new(va.outputs[0], out.inputs['Volume'])
    return m

def foil_mat():
    m, nt, out = nmat('foil'); tc = nt.nodes.new('ShaderNodeTexCoord')
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (.9, .6, .21, 1); b.inputs['Metallic'].default_value = 1
    nr = noise(nt, tc.outputs['Object'], 140., 5); rr = maprange(nt, nr.outputs['Fac'], .3, .7, .24, .36)
    nt.links.new(rr.outputs['Result'], b.inputs['Roughness'])
    fine = noise(nt, tc.outputs['Object'], 520., 12, .62, .35)
    big = noise(nt, tc.outputs['Object'], 55., 3, .5, .2)
    b0 = bump(nt, big.outputs['Fac'], .035, .0004)
    b1 = bump(nt, fine.outputs['Fac'], .1, .00025, b0.outputs['Normal'])
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (300, 300, 38)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    vo = nt.nodes.new('ShaderNodeTexVoronoi'); vo.feature = 'DISTANCE_TO_EDGE'
    nt.links.new(mp.outputs['Vector'], vo.inputs['Vector'])
    cr = maprange(nt, vo.outputs['Distance'], 0., .09, 0., 1.)
    b2 = bump(nt, cr.outputs['Result'], .2, .0003, b1.outputs['Normal'])
    mp2 = nt.nodes.new('ShaderNodeMapping'); mp2.inputs['Scale'].default_value = (210, 210, 150)
    nt.links.new(tc.outputs['Object'], mp2.inputs['Vector'])
    vo2 = nt.nodes.new('ShaderNodeTexVoronoi'); vo2.feature = 'DISTANCE_TO_EDGE'
    nt.links.new(mp2.outputs['Vector'], vo2.inputs['Vector'])
    cr2 = maprange(nt, vo2.outputs['Distance'], 0., .06, 0., 1.)
    b3 = bump(nt, cr2.outputs['Result'], .1, .0002, b2.outputs['Normal'])
    nt.links.new(b3.outputs['Normal'], b.inputs['Normal'])
    nt.links.new(b.outputs[0], out.inputs['Surface']); return m

def print_mat(name, img, mask, gold_rough=.4):
    m, nt, out = nmat(name); uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'UV'
    tc = nt.nodes.new('ShaderNodeTexCoord')
    ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = D.images.load(os.path.join(HERE, img)); ti.interpolation = 'Cubic'
    tm = nt.nodes.new('ShaderNodeTexImage'); tm.image = D.images.load(os.path.join(HERE, mask)); tm.interpolation = 'Cubic'
    tm.image.colorspace_settings.name = 'Non-Color'
    for t in (ti, tm): nt.links.new(uv.outputs['UV'], t.inputs['Vector'])
    b = nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(ti.outputs['Color'], b.inputs['Base Color'])
    met = maprange(nt, tm.outputs['Color'], 0, 1, 0, .88); nt.links.new(met.outputs['Result'], b.inputs['Metallic'])
    ro = maprange(nt, tm.outputs['Color'], 0, 1, .62, gold_rough); nt.links.new(ro.outputs['Result'], b.inputs['Roughness'])
    b.inputs['Specular IOR Level'].default_value = .2
    paper = noise(nt, tc.outputs['Object'], 900., 8, .7)
    b1 = bump(nt, paper.outputs['Fac'], .06, .0001)
    b2 = bump(nt, tm.outputs['Color'], .55, .00022, b1.outputs['Normal'])
    nt.links.new(b2.outputs['Normal'], b.inputs['Normal'])
    nt.links.new(b.outputs[0], out.inputs['Surface']); return m

# ------------------------------------------------------------------ objects
glass = lathe('glass', gl, mat=glass_mat()); solidify(glass, 4.6 * mm, -1.)

# liquid: inner surface offset ~5 mm, filled up to the neck (hidden under the foil)
def offset_profile(prof, d):
    out = []
    for i in range(len(prof)):
        a = prof[max(0, i - 1)]; b = prof[min(len(prof) - 1, i + 1)]
        tx, tz = b[0] - a[0], b[1] - a[1]; L = math.hypot(tx, tz) or 1
        nx, nz = tz / L, -tx / L        # outward normal (profile goes bottom->top)
        out.append((prof[i][0] - nx * d, prof[i][1] - nz * d))
    return out
inner = [p for p in offset_profile(gl, 5.0 * mm) if p[0] > 0]
inner = [p for p in inner if p[1] < 262 * mm]
lp = [(0., inner[0][1])] + inner + [(inner[-1][0] * .5, inner[-1][1] + .3 * mm), (0., inner[-1][1] + .3 * mm)]
liq = lathe('liquid', lp, seg=96, mat=liquid_mat())

# gold foil capsule: hugs neck from the shoulder up, then wraps the cork/muselet
FB = 199 * mm
fp = [(r + .45 * mm, z) for (r, z) in gl if FB <= z <= 293.5 * mm and r > 13 * mm]
fp = [(r_at(FB) + .45 * mm, FB)] + fp
CAP = [(15.4, 295.5), (15.9, 300.0), (16.1, 305.0), (16.0, 310.0), (15.4, 314.5), (13.6, 318.2), (10.0, 320.4), (5.0, 321.3), (0, 321.5)]
fp += [(r * mm, z * mm) for (r, z) in catmull(CAP, 5)]
foil = lathe('foil', fp, seg=180, mat=foil_mat()); solidify(foil, .22 * mm, -1.)

# neck band (black/gold ribbon around the foil)
z0, z1 = 255 * mm, 266.5 * mm
nb = [(r_at(z0 + (z1 - z0) * k / 12) + .75 * mm, z0 + (z1 - z0) * k / 12) for k in range(13)]
band = lathe('band', nb, seg=180, vpar=[k / 12 for k in range(13)], mat=print_mat('band', 'neck.png', 'neck_mask.png', .36))
solidify(band, .18 * mm, -1.)

# front label on the body
LW, LH, LZ = 86 * mm, 70.5 * mm, 88 * mm
rl = r_at(LZ) + .3 * mm; a = LW / rl
rows = 24; lpz = [LZ - LH / 2 + LH * k / rows for k in range(rows + 1)]
lab = lathe('label', [(r_at(z) + .3 * mm, z) for z in lpz], seg=96, phi0=-a / 2, phi1=a / 2,
            vpar=[k / rows for k in range(rows + 1)], weld=False, mat=print_mat('label', 'label.png', 'label_mask.png', .42))
solidify(lab, .2 * mm, -1.)

# ------------------------------------------------------------------ lights (product studio)
def softbox(name, loc, size, power, color=(1, 1, 1), target=(0, 0, .165), fall=.42):
    """mesh emitter with soft (smoothstep) falloff towards its edges - reads like a real diffused softbox in reflections"""
    w, h = size
    me = D.meshes.new(name); me.from_pydata([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [], [(0, 1, 2, 3)])
    uvl = me.uv_layers.new(name='UV')
    for li, uv in zip(me.polygons[0].loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))): uvl.data[li].uv = uv
    m, nt, out = nmat(name + 'M'); uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'UV'
    sp = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(uvn.outputs['UV'], sp.inputs['Vector'])
    fs = []
    for ax in ('X', 'Y'):
        ma = nt.nodes.new('ShaderNodeMath'); ma.operation = 'MULTIPLY_ADD'; ma.inputs[1].default_value = 2; ma.inputs[2].default_value = -1
        nt.links.new(sp.outputs[ax], ma.inputs[0])
        ab = nt.nodes.new('ShaderNodeMath'); ab.operation = 'ABSOLUTE'; nt.links.new(ma.outputs[0], ab.inputs[0])
        mr = nt.nodes.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'
        mr.inputs['From Min'].default_value = 1; mr.inputs['From Max'].default_value = 1 - fall
        nt.links.new(ab.outputs[0], mr.inputs['Value']); fs.append(mr)
    mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; nt.links.new(fs[0].outputs['Result'], mu.inputs[0]); nt.links.new(fs[1].outputs['Result'], mu.inputs[1])
    mu2 = nt.nodes.new('ShaderNodeMath'); mu2.operation = 'MULTIPLY'; mu2.inputs[1].default_value = power * A.lm / (w * h) * 1.7
    nt.links.new(mu.outputs[0], mu2.inputs[0])
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*color, 1); nt.links.new(mu2.outputs[0], em.inputs['Strength'])
    nt.links.new(em.outputs[0], out.inputs['Surface']); me.materials.append(m)
    o = D.objects.new(name, me); SC.collection.objects.link(o); o.location = loc
    d = Vector(target) - Vector(loc); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    o.visible_camera = False; o.visible_shadow = False
    return o
area = softbox

def pol(ang, dist, z):  # angle around the bottle measured from the camera direction (-y), + towards +x
    a = math.radians(ang); return (MX * dist * math.sin(a), -dist * math.cos(a), z)

area('rimKey', pol(112, .62, .19), (.11, 1.05), 115, (1., .93, .84))          # centre side: hard bright edge line
area('rimRed', pol(-118, .66, .17), (.13, 1.0), 75, (1., .16, .10))           # outer side: club red edge
area('front', pol(-30, 1.25, .22), (.42, 1.25), A.front, (1., .95, .9))            # label / broad body highlight
area('top', (0, -.12, .78), (.55, .35), 85, (1., .9, .78), target=(0, 0, .24))  # shoulders + foil top
area('kick', pol(64, .9, .07), (.22, .6), 55, (1., .6, .3))               # warm low kicker on the body
area('back', (0, .75, .06), (.55, .5), A.back, (.8, 1., .8), target=(0, 0, .12))

w = D.worlds.new('w'); SC.world = w; w.use_nodes = True; wn = w.node_tree
bg = wn.nodes['Background']; tc = wn.nodes.new('ShaderNodeTexCoord'); sep = wn.nodes.new('ShaderNodeSeparateXYZ')
wn.links.new(tc.outputs['Generated'], sep.inputs['Vector'])
cr = wn.nodes.new('ShaderNodeValToRGB'); wn.links.new(sep.outputs['Z'], cr.inputs['Fac'])
cr.color_ramp.elements[0].position = .35; cr.color_ramp.elements[0].color = (.0015, .001, .001, 1)
cr.color_ramp.elements[1].position = .6; cr.color_ramp.elements[1].color = (.012, .008, .008, 1)
wn.links.new(cr.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 1

# ------------------------------------------------------------------ camera
cd = D.cameras.new('cam'); cam = D.objects.new('cam', cd); SC.collection.objects.link(cam); SC.camera = cam
cd.lens = 135; cd.sensor_fit = 'VERTICAL'; cd.sensor_height = 24
if A.cam == 'front':
    cam.location = (0, -1.935, .162); cam.rotation_euler = (math.radians(90), 0, 0)
else:  # three-quarter test view
    cam.location = (1.2, -1.5, .5); d = Vector((0, 0, .16)) - cam.location; cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

# ------------------------------------------------------------------ render
rw, rh = map(int, A.res.split('x'))
r = SC.render; r.engine = 'CYCLES'; r.resolution_x = rw; r.resolution_y = rh; r.resolution_percentage = A.pct
r.film_transparent = True; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'
r.image_settings.color_depth = '16'
cy = SC.cycles; cy.device = 'CPU'; cy.samples = A.samples; cy.use_adaptive_sampling = True; cy.adaptive_threshold = A.thr
cy.max_bounces = 24; cy.transmission_bounces = 24; cy.glossy_bounces = 8; cy.diffuse_bounces = 3
cy.volume_bounces = 2; cy.transparent_max_bounces = 8; cy.caustics_reflective = False; cy.caustics_refractive = False
cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
cy.denoising_prefilter = 'ACCURATE'
try: cy.denoising_quality = 'HIGH'
except Exception: pass
if A.threads: r.threads_mode = 'FIXED'; r.threads = A.threads
SC.view_settings.view_transform = 'AgX'; SC.view_settings.look = A.look; SC.view_settings.exposure = A.exp
if A.blend: bpy.ops.wm.save_as_mainfile(filepath=A.blend)
r.filepath = A.out
import time; t0 = time.time()
bpy.ops.render.render(write_still=True)
print('DONE %.1fs' % (time.time() - t0))
