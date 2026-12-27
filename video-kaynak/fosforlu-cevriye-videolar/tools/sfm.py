# Camera solve for one shot with COLMAP (pycolmap): sample frames, SIFT, sequential matching, incremental mapping.
# usage: sfm.py <video> <t0> <t1> <workdir> [sample_fps=15] [width=540]
# writes <workdir>/solve.json: {fps, t0, W,H (full-res), f, cx, cy, k, frames:[{t, q(wxyz cam_from_world), tvec}], pts:[[x,y,z,r,g,b,n]]}
import sys, os, json, subprocess, shutil, time
import numpy as np, pycolmap
vid, t0, t1, wd = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), sys.argv[4]
sfps = float(sys.argv[5]) if len(sys.argv) > 5 else 15.0; SW = int(sys.argv[6]) if len(sys.argv) > 6 else 540
FFULL = float(sys.argv[7]) if len(sys.argv) > 7 else 1040.0   # focal (px) at the 1080-wide full frame; DJI Pocket 20mm-eq lens
REFINE = int(sys.argv[8]) if len(sys.argv) > 8 else 0
img = os.path.join(wd, 'img'); shutil.rmtree(wd, ignore_errors=True); os.makedirs(img)
T = time.time()
subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{t0:.3f}', '-i', vid, '-t', f'{t1 - t0:.3f}', '-vf', f'fps={sfps},scale={SW}:-2:flags=area',
                '-q:v', '2', os.path.join(img, '%05d.jpg')], check=True)
names = sorted(os.listdir(img)); print('frames', len(names), f'{time.time() - T:.1f}s', flush=True)
db = os.path.join(wd, 'db.db')
eo = pycolmap.FeatureExtractionOptions(); eo.num_threads = 4; eo.use_gpu = False; eo.max_image_size = 2000
eo.sift.max_num_features = 6000
ro = pycolmap.ImageReaderOptions(); ro.camera_model = 'SIMPLE_RADIAL'
fs = FFULL * SW / 1080.0; SH = int(round(SW * 1920 / 1080 / 2)) * 2
ro.camera_params = f'{fs:.3f},{SW / 2:.3f},{SH / 2:.3f},0'
pycolmap.extract_features(db, img, camera_mode=pycolmap.CameraMode.SINGLE, reader_options=ro, extraction_options=eo, device=pycolmap.Device.cpu)
print('features', f'{time.time() - T:.1f}s', flush=True)
po = pycolmap.SequentialPairingOptions(); po.overlap = 14; po.quadratic_overlap = True; po.loop_detection = False
mo = pycolmap.FeatureMatchingOptions(); mo.use_gpu = False; mo.num_threads = 4
pycolmap.match_sequential(db, matching_options=mo, pairing_options=po, device=pycolmap.Device.cpu)
print('matched', f'{time.time() - T:.1f}s', flush=True)
op = pycolmap.IncrementalPipelineOptions(); op.num_threads = 4; op.multiple_models = False
op.ba_refine_focal_length = bool(REFINE); op.ba_refine_extra_params = bool(REFINE); op.ba_refine_principal_point = False
out = os.path.join(wd, 'sparse'); os.makedirs(out)
maps = pycolmap.incremental_mapping(db, img, out, op)
print('mapped', f'{time.time() - T:.1f}s', {k: m.num_reg_images() for k, m in maps.items()}, flush=True)
rec = max(maps.values(), key=lambda m: m.num_reg_images())
cam = list(rec.cameras.values())[0]; p = list(cam.params)  # SIMPLE_RADIAL: f, cx, cy, k
probe = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', vid], capture_output=True, text=True).stdout)['streams'][0]
s = probe['width'] / cam.width
fr = []
for im in rec.images.values():
    if not im.has_pose: continue
    k = int(os.path.splitext(im.name)[0]) - 1
    cfw = im.cam_from_world() if callable(im.cam_from_world) else im.cam_from_world
    q = np.array(cfw.rotation.quat)  # xyzw
    fr.append(dict(t=t0 + k / sfps, q=[float(q[3]), float(q[0]), float(q[1]), float(q[2])], tvec=[float(v) for v in cfw.translation]))
fr.sort(key=lambda d: d['t'])
pts = [[*map(float, pt.xyz), *map(int, pt.color), int(pt.track.length())] for pt in rec.points3D.values()]
json.dump(dict(fps=sfps, t0=t0, t1=t1, W=probe['width'], H=probe['height'], f=p[0] * s, cx=p[1] * s, cy=p[2] * s, k=p[3], n_img=len(names),
               frames=fr, pts=pts), open(os.path.join(wd, 'solve.json'), 'w'))
errs = [pt.error for pt in rec.points3D.values()]
print('mean reproj err %.3f px (sample scale)' % float(np.mean(errs)))
print('registered', len(fr), '/', len(names), 'points', len(pts), 'f(full)=%.1f' % (p[0] * s), 'k=%.4f' % p[3], f'{time.time() - T:.1f}s')
