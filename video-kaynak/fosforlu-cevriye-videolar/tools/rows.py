# Multi-clip review sheet: one row of N frames per clip (with timestamps), label column.
# usage: rows.py <out.jpg> <N> <clip[:rot]> ...   rot in {cw,ccw}
import cv2, numpy as np, subprocess, json, sys, os
out, N = sys.argv[1], int(sys.argv[2]); rows = []
for spec in sys.argv[3:]:
    f, rot = (spec.split(':') + [''])[:2]
    j = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'json', f], capture_output=True, text=True).stdout)
    dur = float(j['format']['duration']); ims = []
    for t in np.linspace(0.2, dur - 0.3, N):
        p = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{t:.2f}', '-i', f, '-frames:v', '1', '-vf', 'scale=-2:288' if rot == '' else 'scale=288:-2', '-f', 'image2pipe', '-vcodec', 'png', '-'], capture_output=True)
        im = cv2.imdecode(np.frombuffer(p.stdout, np.uint8), cv2.IMREAD_COLOR)
        if im is None: continue
        if rot == 'cw': im = cv2.rotate(im, cv2.ROTATE_90_CLOCKWISE)
        if rot == 'ccw': im = cv2.rotate(im, cv2.ROTATE_90_COUNTERCLOCKWISE)
        if im.shape[0] != 288: im = cv2.resize(im, (int(im.shape[1] * 288 / im.shape[0]), 288), interpolation=cv2.INTER_AREA)
        cv2.putText(im, f'{t:.1f}', (4, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 255, 255), 2); ims.append(im)
    row = np.hstack(ims); lab = np.zeros((288, 150, 3), np.uint8)
    n = os.path.basename(f).replace('DJI_', '').replace('_D.lrf', '').replace('_D.mp4', '')
    cv2.putText(lab, n[:8], (4, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 255, 255), 2); cv2.putText(lab, n[15:], (4, 60), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 255, 255), 2)
    cv2.putText(lab, f'{dur:.0f}s', (4, 90), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1)
    rows.append(np.hstack([lab, row]))
W = max(r.shape[1] for r in rows)
rows = [np.hstack([r, np.zeros((288, W - r.shape[1], 3), np.uint8)]) for r in rows]
cv2.imwrite(out, np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 80])
