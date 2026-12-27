# Extract every shot of an EDL at native frame rate (1080x1920 JPEG 4:4:4) with exact source timestamps.
# usage: xshots.py <edl.json> <framesdir> [shot ids...]
# EDL shot: {id, src, in, t0, t1, speed, rot?}  -> source range [in, in + (t1-t0)*speed]
import sys, json, subprocess, os, re
E = json.load(open(sys.argv[1])); OUT = sys.argv[2]; only = sys.argv[3:]
for s in E['shots']:
    if only and s['id'] not in only: continue
    a = s['in']; b = s['in'] + (s['t1'] - s['t0']) * s.get('speed', 1.0)
    a0 = max(0.0, a - 0.12); dur = (b - a0) + 0.15
    od = os.path.join(OUT, s['id']); os.makedirs(od, exist_ok=True)
    for f in os.listdir(od): os.remove(os.path.join(od, f))
    rot = {'cw': 'transpose=1,', 'ccw': 'transpose=2,'}.get(s.get('rot', ''), '')
    vf = rot + 'hqdn3d=1.4:1.4:3:3,scale=1080:1920:flags=lanczos,unsharp=5:5:0.35:5:5:0,format=yuvj444p,showinfo'
    cmd = ['nice', '-n', '5', 'ffmpeg', '-v', 'info', '-y', '-ss', '%.3f' % a0, '-i', s['src'], '-t', '%.3f' % dur,
           '-vf', vf, '-q:v', '2', '-fps_mode', 'passthrough', os.path.join(od, '%04d.jpg')]
    r = subprocess.run(cmd, capture_output=True, text=True)
    ts = [a0 + float(m) for m in re.findall(r'pts_time:([-0-9.]+)', r.stderr)]
    n = len([f for f in os.listdir(od) if f.endswith('.jpg')])
    if n != len(ts) or n == 0: print('WARN', s['id'], n, len(ts), r.stderr[-400:])
    json.dump(dict(t=ts[:n]), open(os.path.join(od, 'times.json'), 'w'))
    print(s['id'], 'src %.2f-%.2f' % (a, b), 'frames', n, 'first %.3f last %.3f' % (ts[0], ts[n - 1]) if n else '', flush=True)
