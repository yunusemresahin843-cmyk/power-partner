# Score party clips: per 0.25 s sample -> luma, colourfulness, global camera shift, residual (people) motion; audio RMS.
# usage: analyze.py <outdir> <worker> <nworkers> <files...>
import cv2, numpy as np, subprocess, json, sys, os
OD, WK, NW = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); files = sys.argv[4:]
os.makedirs(OD, exist_ok=True)
SW, SH, FPS = 144, 256, 4
def probe(f):
    out = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', f], capture_output=True, text=True).stdout
    j = json.loads(out); st = j['streams'][0]; return float(j['format']['duration']), st['width'], st['height']
for k, f in enumerate(files):
    if k % NW != WK: continue
    name = os.path.basename(f).rsplit('.', 1)[0]; oj = f'{OD}/{name}.json'
    if os.path.exists(oj): continue
    dur, w, h = probe(f)
    vert = h > w
    sw, sh = (SW, SH) if vert else (SH, SW)
    p = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-vf', f'fps={FPS},scale={sw}:{sh}:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True)
    fr = np.frombuffer(p.stdout, np.uint8)
    n = len(fr) // (sw * sh * 3); fr = fr[:n * sw * sh * 3].reshape(n, sh, sw, 3)
    luma, colf, cam, res = [], [], [], []
    prev = None
    for i in range(n):
        im = fr[i].astype(np.float32)
        g = im @ np.array([0.299, 0.587, 0.114], np.float32)
        luma.append(float(g.mean()))
        rg = im[..., 0] - im[..., 1]; yb = 0.5 * (im[..., 0] + im[..., 1]) - im[..., 2]
        colf.append(float(np.sqrt(rg.std() ** 2 + yb.std() ** 2) + 0.3 * np.sqrt(rg.mean() ** 2 + yb.mean() ** 2)))
        if prev is not None:
            (dx, dy), _ = cv2.phaseCorrelate(prev, g)
            M = np.float32([[1, 0, dx], [0, 1, dy]])
            warped = cv2.warpAffine(prev, M, (sw, sh), borderMode=cv2.BORDER_REFLECT)
            r = np.abs(g - warped)[8:-8, 8:-8]
            cam.append(float(np.hypot(dx, dy))); res.append(float(r.mean()))
        else:
            cam.append(0.0); res.append(0.0)
        prev = g
    # audio loudness per 0.25 s
    pa = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], capture_output=True)
    au = np.frombuffer(pa.stdout, np.int16).astype(np.float32) / 32768
    hop = 2000; rms = [float(20 * np.log10(np.sqrt(np.mean(au[i:i + hop] ** 2)) + 1e-6)) for i in range(0, max(0, len(au) - hop), hop)]
    # thumbnails: 8 evenly spaced
    idx = np.linspace(0, n - 1, 8).astype(int) if n else []
    strip = np.hstack([fr[i] for i in idx])[..., ::-1] if n else np.zeros((sh, sw, 3), np.uint8)
    cv2.imwrite(f'{OD}/{name}_strip.jpg', strip, [cv2.IMWRITE_JPEG_QUALITY, 85])
    json.dump(dict(name=name, dur=dur, w=w, h=h, fps=FPS, luma=luma, colf=colf, cam=cam, res=res, rms=rms), open(oj, 'w'))
    print('done', name, round(dur, 1), 's', flush=True)
