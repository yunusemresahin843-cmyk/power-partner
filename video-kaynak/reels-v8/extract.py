# Reels v8 footage from the venue videos, per tl.json: background chunks (2x, red glass grade, light blur),
# interlude shots (natural grade, read at 2x by the page), polaroid clips (read at 1.5x by the page).
import json, subprocess, os, shutil
from concurrent.futures import ThreadPoolExecutor
S='/tmp/claude-0/s/508744731057/scratchpad'; U='/root/.claude/uploads/aa7d5bfc-f60e-56cd-9fdd-cd79ce1487ac'
SRC={'A':U+'/2e029d8d-1000201457.mp4','B':U+'/221d947f-1000201329.mp4'}
CROP={'A':'crop=720:1280:0:140','B':'crop=720:1280:0:0'}
GR='gblur=sigma=3.2,eq=gamma=1.3:contrast=1.1,colorchannelmixer=rr=.6:rg=.6:rb=.4:gr=.12:gg=.14:gb=.10:br=.06:bg=.08:bb=.08'
G='crop=720:1280:0:140,fps=30,hqdn3d=1.5:1.5:3:3,scale=1080:1920:flags=lanczos,unsharp=5:5:0.5:5:5:0,eq=contrast=1.05:saturation=1.06'
tl=json.load(open(S+'/v8s/tl.json'))
def run(d,args):
    if os.path.isdir(d): shutil.rmtree(d)
    os.makedirs(d); subprocess.run(['nice','-n','10','ffmpeg','-v','error','-y']+args+['-q:v','3',d+'/%03d.jpg'],check=True)
    return d.split('/')[-2]+'/'+d.split('/')[-1], len(os.listdir(d))
jobs=[]
for b in tl['bg']:
    jobs.append((S+'/clip/bgv4/'+b['dir'],['-ss',str(b['a']),'-i',SRC[b['src']],'-vf',
      f"setpts=(PTS-STARTPTS)/2,fps=30,{CROP[b['src']]},scale=1080:1920,setsar=1,{GR}",'-frames:v',str(b['n'])]))
for s in tl['shots']:
    jobs.append((S+'/clip/foot4/'+s['dir'],['-ss',str(s['src']),'-i',SRC['A'],'-vf',G,'-frames:v','80']))
for name,a,off in [('pol1',15.0,300),('pol2',80.9,250),('pol3',77.4,450)]:
    jobs.append((S+'/clip/foot4/'+name,['-ss',str(a),'-i',SRC['A'],'-vf',
      f"crop=720:748:0:{140+off},fps=30,hqdn3d=1.5:1.5:3:3,scale=516:536:flags=lanczos,eq=contrast=1.06:saturation=1.08",'-frames:v','252']))
with ThreadPoolExecutor(3) as ex:
    for r in ex.map(lambda j: run(*j), jobs): print(*r)
