# Dense contact sheet for one clip: N frames in a grid with timestamps.  usage: detail.py <video> <out.jpg> [N] [t0] [t1] [rot]
import cv2, numpy as np, subprocess, json, sys
f, out = sys.argv[1], sys.argv[2]; N = int(sys.argv[3]) if len(sys.argv) > 3 else 24
j = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration:stream=width,height', '-select_streams', 'v:0', '-of', 'json', f], capture_output=True, text=True).stdout)
dur = float(j['format']['duration']); w, h = j['streams'][0]['width'], j['streams'][0]['height']
t0 = float(sys.argv[4]) if len(sys.argv) > 4 else 0.0; t1 = float(sys.argv[5]) if len(sys.argv) > 5 else dur - 0.1
rot = sys.argv[6] if len(sys.argv) > 6 else ''
ims = []
for t in np.linspace(t0, t1, N):
    p = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{t:.2f}', '-i', f, '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', '-'], capture_output=True)
    im = cv2.imdecode(np.frombuffer(p.stdout, np.uint8), cv2.IMREAD_COLOR)
    if im is None: continue
    if rot == 'cw': im = cv2.rotate(im, cv2.ROTATE_90_CLOCKWISE)
    if rot == 'ccw': im = cv2.rotate(im, cv2.ROTATE_90_COUNTERCLOCKWISE)
    th = 240 if im.shape[0] > im.shape[1] else 135
    im = cv2.resize(im, (int(im.shape[1] * th / im.shape[0]), th), interpolation=cv2.INTER_AREA)
    cv2.putText(im, f'{t:.1f}', (4, 16), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 255), 1); ims.append(im)
cols = 8 if ims[0].shape[0] > ims[0].shape[1] else 6
rows = [np.hstack(ims[i:i + cols] + [np.zeros_like(ims[0])] * (cols - len(ims[i:i + cols]))) for i in range(0, len(ims), cols)]
cv2.imwrite(out, np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 85])
