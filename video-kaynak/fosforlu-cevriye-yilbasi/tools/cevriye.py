# Builds the dotted, extruded "CEVRİYE" wordmark as SVG geometry (JSON) from Titan One outlines.
import json, sys, math
import numpy as np
from fontTools.ttLib import TTFont
from fontTools.pens.basePen import BasePen
from shapely.geometry import Polygon, LineString, Point
from shapely.ops import unary_union
from shapely import affinity

# usage: cevriye.py <font.woff2> <out.json> <cfg json: {"axes":{...},"E":..,"D":..,"SP":..,"R":..,"track":..}>
from fontTools.varLib import instancer
FONT = sys.argv[1]; OUT = sys.argv[2]; CFG = json.loads(sys.argv[3])
f0 = TTFont(FONT)
if CFG.get('axes') and 'fvar' in f0:
    f0 = instancer.instantiateVariableFont(f0, CFG['axes'])
fonts = [f0]

class FlatPen(BasePen):
    def __init__(self, gs):
        super().__init__(gs); self.rings = []; self.cur = []
    def _moveTo(self, p): self.cur = [p]
    def _lineTo(self, p): self.cur.append(p)
    def _curveToOne(self, p1, p2, p3):
        p0 = self.cur[-1]
        for t in np.linspace(0, 1, 14)[1:]:
            mt = 1 - t
            self.cur.append((mt**3*p0[0] + 3*mt*mt*t*p1[0] + 3*mt*t*t*p2[0] + t**3*p3[0],
                             mt**3*p0[1] + 3*mt*mt*t*p1[1] + 3*mt*t*t*p2[1] + t**3*p3[1]))
    def _qCurveToOne(self, p1, p2):
        p0 = self.cur[-1]
        for t in np.linspace(0, 1, 10)[1:]:
            mt = 1 - t
            self.cur.append((mt*mt*p0[0] + 2*mt*t*p1[0] + t*t*p2[0], mt*mt*p0[1] + 2*mt*t*p1[1] + t*t*p2[1]))
    def _closePath(self):
        if len(self.cur) > 2: self.rings.append(self.cur)
        self.cur = []
    _endPath = _closePath

def glyph(ch):
    for f in fonts:
        cmap = f.getBestCmap()
        if ord(ch) in cmap:
            gn = cmap[ord(ch)]; gs = f.getGlyphSet(); pen = FlatPen(gs); gs[gn].draw(pen)
            adv = f['hmtx'][gn][0]
            geom = None
            for r in pen.rings:
                p = Polygon(r).buffer(0)
                geom = p if geom is None else geom.symmetric_difference(p)
            return geom, adv, f['head'].unitsPerEm
    raise KeyError(ch)

text = 'CEVRİYE'
track = CFG.get('track', -10)  # font units
x = 0; parts = []
capRef = None
for ch in text:
    if ch == 'İ':
        g, adv, upm = glyph('I')
        g = affinity.scale(g, 1, -1, origin=(0, 0))
        bx0, by0, bx1, by1 = g.bounds          # by0 = -capHeight
        ch_ = -by0
        ISTEM, IGAP, IDOT = CFG.get('istem', 0.72), CFG.get('igap', 0.07), CFG.get('idot', 0.5)
        stem = affinity.scale(g, 1, ISTEM, origin=(0, 0))   # shorten the stem, keep baseline
        sw = bx1 - bx0
        rr = sw * IDOT
        dot = Point((bx0 + bx1) / 2, -ch_ * ISTEM - IGAP * ch_ - rr).buffer(rr, quad_segs=24)
        g = unary_union([stem, dot])
    else:
        g, adv, upm = glyph(ch)
        # flip y (font y-up -> svg y-down)
        g = affinity.scale(g, 1, -1, origin=(0, 0))
    parts.append(affinity.translate(g, x, 0))
    x += adv + track
capH = -parts[0].bounds[1]  # cap height measured on 'C'
E = CFG.get('E', 0.05) * capH        # outward expansion (inflated look)
D = CFG.get('D', 0.13) * capH         # dot row inset from expanded edge
SP = CFG.get('SP', 0.14) * capH       # dot spacing
R = CFG.get('R', 0.03) * capH         # dot radius
EXT = (CFG.get('ex', 0.04) * capH, CFG.get('ey', 0.065) * capH)  # extrusion vector (down-right)
ISTEM, IGAP, IDOT = CFG.get('istem', 0.72), CFG.get('igap', 0.07), CFG.get('idot', 0.5)

letters = []
for i, g in enumerate(parts):
    ge = g.buffer(E, join_style=1, quad_segs=16)
    letters.append(ge)

def ring_points(ring, sp):
    ls = LineString(ring.coords)
    n = max(3, int(round(ls.length / sp)))
    return [ls.interpolate(k * ls.length / n) for k in range(n)]

dots = []
for i, ge in enumerate(letters):
    ins = ge.buffer(-D, join_style=1, quad_segs=16)
    geoms = getattr(ins, 'geoms', [ins])
    for gg in geoms:
        if gg.is_empty: continue
        if gg.area < (0.02 * capH) ** 2 * 3:   # tiny islands (e.g. tittle) -> one dot at centroid
            c = gg.centroid; dots.append((i, c.x, c.y)); continue
        if min(gg.bounds[2]-gg.bounds[0], gg.bounds[3]-gg.bounds[1]) < SP * 0.9:
            # very thin inset (narrow parts) -> place dots along its long axis
            c = gg.centroid; dots.append((i, c.x, c.y)); continue
        for ring in [gg.exterior] + list(gg.interiors):
            for p in ring_points(ring, SP):
                dots.append((i, p.x, p.y))

def path_d(geom):
    out = []
    for g in getattr(geom, 'geoms', [geom]):
        for ring in [g.exterior] + list(g.interiors):
            c = list(ring.coords)
            out.append('M' + ' L'.join(f'{px:.1f} {py:.1f}' for px, py in c) + 'Z')
    return ' '.join(out)

face = unary_union(letters)
ext_parts = [affinity.translate(face, EXT[0] * t, EXT[1] * t) for t in np.linspace(0, 1, 16)]
extr = unary_union(ext_parts)
minx, miny, maxx, maxy = extr.bounds
ext_per = [path_d(unary_union([affinity.translate(l, EXT[0] * t, EXT[1] * t) for t in np.linspace(0, 1, 16)])) for l in letters]
data = dict(viewBox=[minx, miny, maxx - minx, maxy - miny], capH=capH, extrusionPer=ext_per,
            face=[path_d(l) for l in letters], extrusion=path_d(extr),
            dots=[[i, round(px, 1), round(py, 1)] for i, px, py in dots], r=R,
            letterBounds=[l.bounds for l in letters])
json.dump(data, open(OUT, 'w'))
print('capH', capH, 'width', maxx - minx, 'height', maxy - miny, 'dots', len(dots))
