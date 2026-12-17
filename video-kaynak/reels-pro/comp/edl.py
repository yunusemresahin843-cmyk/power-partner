# Edit decision list for the Liverpool Concert weekly promo (pro cut).
# Everything is placed on the song's beat grid: video beat b -> time b*P (video starts at song beat k2).
import json, os
P = 0.396747          # seconds per beat (151.23 bpm)
K0 = 2                # song beat at video t=0
SONG_T0 = 0.216 + K0 * P
FPS = 30
END_B = 76            # last frame (end hit at b72 + ring-out)
def T(b): return round(b * P, 5)

# shot: id, b0, b1, src, tin (source seconds at shot start), speed keys [(b, v)], options
#   grade: house | red ; exp: exposure ; dof: defocus px (keys) ; zoom: (s0, s1) over the shot ; dy: vertical framing offset px
#   punch: zoom-punch amount at shot start ; flash: exposure flash at shot start ; shake: impact shake at shot start
S = []
def shot(id, b0, b1, src, tin, speed=1.0, **o):
    sp = speed if isinstance(speed, list) else [(b0, speed), (b1, speed)]
    S.append(dict(id=id, b0=b0, b1=b1, src=src, tin=tin, speed=sp, **o))

# OPENER  b0-b8 : dark defocused venue, marquee lights up; 8th-note strobe cuts into the drop
shot('O1', 0, 6, 'A', 26.30, 0.5, grade='red', exp=0.5, dof=[(0, 26), (6, 15)], zoom=(1.10, 1.20))
shot('O2', 6, 6.5, 'A', 5.30, 1.0, grade='house', exp=0.85, flash=0.9, dof=[(6, 5), (6.5, 5)], zoom=(1.08, 1.10))
shot('O3', 6.5, 7, 'B', 28.90, 1.0, grade='house', exp=0.85, flash=0.9, dof=[(6.5, 5), (7, 5)], zoom=(1.08, 1.10))
shot('O4', 7, 7.5, 'A', 47.60, 1.0, grade='house', exp=0.62, flash=0.55, dof=[(7, 5), (7.5, 5)], zoom=(1.08, 1.10))
shot('O5', 7.5, 8, 'A', 36.20, 1.0, grade='house', exp=0.85, flash=1.2, dof=[(7.5, 5), (8, 5)], zoom=(1.08, 1.12))
# DROP b8-b12
shot('D1', 8, 10, 'A', 86.55, 1.0, grade='house', exp=1.15, punch=0.16, flash=1.6, shake=1.0, zoom=(1.06, 1.12))
shot('D2', 10, 12, 'A', 83.00, 1.1, grade='house', exp=1.15, punch=0.08, flash=0.8, shake=0.6, zoom=(1.06, 1.10))
# CARSAMBA b12-b24 (box on b16 after the k17 bass gap)
shot('C1', 12, 15, 'A', 60.25, 1.2, grade='house', exp=1.2, zoom=(1.05, 1.11))
shot('C2', 15, 18, 'A', 61.70, [(15, 0.42), (15.94, 0.42), (16.0, 1.9), (16.6, 1.2), (18, 1.2)], grade='house', exp=1.2,
     flash_at=[(16, 0.9)], shake_at=[(16, 0.5)], zoom=(1.12, 1.06))
shot('C3', 18, 20, 'A', 40.40, 1.2, grade='house', exp=1.25, zoom=(1.05, 1.10))
shot('C4', 20, 22, 'A', 44.30, 1.2, grade='house', exp=1.2, zoom=(1.10, 1.05))
shot('C5', 22, 24, 'A', 80.20, 1.2, grade='house', exp=1.15, zoom=(1.05, 1.10))
# CUMA b24-b36 (box on b28)
shot('M1', 24, 27, 'B', 12.10, 1.2, grade='house', exp=1.35, zoom=(1.05, 1.12))
shot('M2', 27, 28, 'A', 33.00, 1.2, grade='house', exp=1.15, zoom=(1.08, 1.10))
shot('M3', 28, 30, 'B', 26.70, 1.2, grade='house', exp=1.3, flash=0.9, shake=0.5, zoom=(1.10, 1.05))
shot('M4', 30, 32, 'B', 9.60, 1.2, grade='house', exp=1.35, zoom=(1.05, 1.10))
shot('M5', 32, 34, 'B', 13.55, 1.2, grade='house', exp=1.35, zoom=(1.06, 1.12))
shot('M6', 34, 36, 'A', 30.90, 1.2, grade='house', exp=1.15, zoom=(1.05, 1.10))
# CUMARTESI b36-b48 : music breaks at k38 -> slow-mo, slam on phrase 2 (b40), box on b44
shot('T1', 36, 40, 'A', 11.95, [(36, 0.5), (39.2, 0.5), (40, 0.9)], grade='red', exp=0.8, dof=[(36, 7), (39.5, 3), (40, 0)], zoom=(1.08, 1.18))
shot('T2', 40, 42, 'A', 58.55, 1.15, grade='house', exp=1.2, punch=0.16, flash=1.5, shake=1.0, zoom=(1.05, 1.10))
shot('T3', 42, 44, 'A', 0.55, 1.25, grade='house', exp=1.4, zoom=(1.06, 1.12))
shot('T4', 44, 46, 'A', 84.20, 1.2, grade='house', exp=1.15, flash=0.9, shake=0.5, zoom=(1.10, 1.05))
shot('T5', 46, 48, 'A', 74.30, 1.15, grade='house', exp=1.1, zoom=(1.05, 1.12))
# PAZAR b48-b60 (box on b52, slow-mo on the k57 gap)
shot('Z1', 48, 51, 'A', 21.90, 1.15, grade='house', exp=1.1, zoom=(1.05, 1.12))
shot('Z2', 51, 52, 'A', 16.20, 1.15, grade='house', exp=1.1, zoom=(1.08, 1.10))
shot('Z3', 52, 55, 'A', 76.90, 1.2, grade='house', exp=1.15, flash=0.9, shake=0.5, zoom=(1.10, 1.05))
shot('Z4', 55, 56, 'A', 72.90, [(55, 0.45), (55.94, 0.45), (56, 1.0)], grade='house', exp=1.0, sat=0.7, zoom=(1.10, 1.14))
shot('Z5', 56, 58, 'A', 18.10, [(56, 1.8), (56.6, 1.2), (58, 1.2)], grade='house', exp=0.9, flash=0.45, zoom=(1.06, 1.10))
shot('Z6', 58, 60, 'A', 69.30, 1.2, grade='house', exp=1.15, zoom=(1.05, 1.10))
# FINAL b60-b76 : defocused slow-mo bed under the logo + week table; end hit b72, ring-out
shot('F1', 60, 76, 'B', 27.80, 0.5, grade='red', exp=0.58, dof=[(60, 4), (61.2, 20), (76, 20)], zoom=(1.30, 1.38), dy=-300)

# transitions between shots (centre beat, kind, duration in seconds)
TR = [
    dict(b=8, kind='zoomthru', dur=0.22),
    dict(b=12, kind='whip', dur=0.24),
    dict(b=24, kind='whip', dur=0.24),
    dict(b=36, kind='dip', dur=0.30),
    dict(b=48, kind='whip', dur=0.24),
    dict(b=60, kind='blurdip', dur=0.40),
]
# extra fx events
FX = [
    dict(b=72, kind='endhit'),
]

def build():
    shots = []
    for s in S:
        s = dict(s); s['t0'] = T(s['b0']); s['t1'] = T(s['b1']); shots.append(s)
    return dict(P=P, K0=K0, SONG_T0=SONG_T0, FPS=FPS, END_B=END_B, DUR=T(END_B), shots=shots,
                tr=[dict(x, t=T(x['b'])) for x in TR], fx=[dict(x, t=T(x['b'])) for x in FX])

if __name__ == '__main__':
    d = build()
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'edl.json')
    json.dump(d, open(out, 'w'), indent=1, ensure_ascii=False)
    # check contiguity
    prev = 0
    for s in d['shots']:
        assert abs(s['b0'] - prev) < 1e-9, (s['id'], s['b0'], prev); prev = s['b1']
    print('shots', len(d['shots']), 'dur', d['DUR'])
