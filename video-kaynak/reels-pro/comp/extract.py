# extract every shot's source frames (native frame rate) at 1080x1920, with exact source timestamps
import sys, json, subprocess, os, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import remap
D = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'edl.json')))
OUT = '/tmp/claude-0/s/508744731057/scratchpad/pro/frames'
only = sys.argv[1:]
for s in D['shots']:
    if only and s['id'] not in only: continue
    a, b = remap.src_range(s, D['P']); src = remap.SRC[s['src']]
    a0 = max(0, a - 0.25); dur = (b - a0) + 0.30
    od = os.path.join(OUT, s['id']); os.makedirs(od, exist_ok=True)
    for f in os.listdir(od): os.remove(os.path.join(od, f))
    vf = src['crop'] + 'hqdn3d=1.2:1.2:2.5:2.5,scale=1080:1920:flags=lanczos,unsharp=5:5:0.45:5:5:0,showinfo'
    cmd = ['nice', '-n', '10', 'ffmpeg', '-v', 'info', '-y', '-ss', '%.3f' % a0, '-i', src['path'], '-t', '%.3f' % dur,
           '-vf', vf, '-q:v', '2', '-vsync', '0', os.path.join(od, '%04d.jpg')]
    r = subprocess.run(cmd, capture_output=True, text=True)
    ts = [a0 + float(m) for m in re.findall(r'pts_time:([-0-9.]+)', r.stderr)]
    n = len([f for f in os.listdir(od) if f.endswith('.jpg')])
    if n != len(ts): print('WARN count', s['id'], n, len(ts))
    json.dump(dict(t=ts[:n]), open(os.path.join(od, 'times.json'), 'w'))
    print(s['id'], 'src %.2f-%.2f' % (a, b), 'frames', n, 'first %.3f last %.3f' % (ts[0], ts[n - 1]), flush=True)
