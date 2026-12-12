#!/bin/bash
V=/root/.claude/uploads/aa7d5bfc-f60e-56cd-9fdd-cd79ce1487ac/2e029d8d-1000201457.mp4
S=/tmp/claude-0/s/508744731057/scratchpad; O=$S/clip/foot2; mkdir -p $O
G="crop=720:1280:0:140,fps=30,hqdn3d=1.5:1.5:3:3,scale=1080:1920:flags=lanczos,unsharp=5:5:0.5:5:5:0,eq=contrast=1.05:saturation=1.06"
shot(){ # name start frames
  mkdir -p $O/$1; rm -f $O/$1/*.jpg
  nice -n 15 ffmpeg -v error -y -ss $2 -i $V -vf "$G" -frames:v $3 -q:v 3 $O/$1/%03d.jpg
  echo "$1 $(ls $O/$1 | wc -l)"; }
shot crowdbeam 11.75 18; shot flash 3.30 19
shot tables 39.10 21;   shot whisky 78.20 20
shot concert 46.90 38
shot dance 31.70 15;    shot armsup 87.30 15; shot teal 61.90 15
shot selfie 20.90 25
shot sign 54.10 12;     shot smile 67.90 12;  shot purple 73.70 12
shot sfa 11.75 65;      shot sfb 87.00 36
# moving polaroids (258x268 inner, rendered 2x)
pol(){ mkdir -p $O/$1; rm -f $O/$1/*.jpg
  nice -n 15 ffmpeg -v error -y -ss $2 -i $V -vf "crop=720:748:0:$((140+$3)),fps=30,hqdn3d=1.5:1.5:3:3,scale=516:536:flags=lanczos,eq=contrast=1.06:saturation=1.08" -frames:v 144 -q:v 3 $O/$1/%03d.jpg
  echo "$1 $(ls $O/$1 | wc -l)"; }
pol pol1 15.0 300; pol pol2 84.3 250; pol pol3 77.4 450
# red-glass background montage, cut on the timeline boundaries (35.2 s)
B=$S/clip/bgv2; mkdir -p $B; rm -f $B/*.jpg
SEGS="5.0:3.0 8.0:2.6 38.8:4.2 43.0:1.27 45.0:4.8 49.8:1.5 64.0:4.6 68.6:0.83 15.0:4.2 19.2:1.2 80.0:7.0"
fc=""; n=0; for sg in $SEGS; do a=${sg%%:*}; d=${sg##*:}; fc="$fc[0:v]trim=start=$a:duration=$d,setpts=PTS-STARTPTS,fps=30[s$n];"; n=$((n+1)); done
cc=""; for i in $(seq 0 $((n-1))); do cc="$cc[s$i]"; done
nice -n 15 ffmpeg -v error -y -i $V -filter_complex "${fc}${cc}concat=n=$n:v=1:a=0,crop=720:1280:0:140,scale=1080:1920,gblur=sigma=5,eq=gamma=1.3:contrast=1.08,colorchannelmixer=rr=.6:rg=.6:rb=.4:gr=.12:gg=.14:gb=.10:br=.06:bg=.08:bb=.08[v]" -map "[v]" -frames:v 1056 -q:v 3 $B/%04d.jpg
echo "bgv2 $(ls $B | wc -l)"
