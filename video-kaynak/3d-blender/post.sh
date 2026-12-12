#!/bin/bash
# post: 810x1440 render -> 1080x1920 jpg, lanczos + light sharpen + fine film grain
S=/tmp/claude-0/s/508744731057/scratchpad/blend
for m in "$@"; do
  mkdir -p $S/rf/$m; rm -f $S/rf/$m/*.jpg
  ffmpeg -v error -y -framerate 30 -i $S/final_$m/%04d.png -vf "scale=1080:1920:flags=lanczos,unsharp=5:5:0.45:5:5:0,noise=c0s=6:c0f=t+u:c1s=2:c1f=t+u:c2s=2:c2f=t+u" -q:v 2 -start_number 1 $S/rf/$m/%04d.jpg
  echo "$m: $(ls $S/rf/$m | wc -l) frames"
done
if [ -d $S/rf/in ] && [ "$(ls $S/rf/in | wc -l)" = 123 ]; then
  mkdir -p $S/rf/out; rm -f $S/rf/out/*.jpg
  for k in $(seq 1 105); do ln -sf $S/rf/in/$(printf %04d $((124-k))).jpg $S/rf/out/$(printf %04d $k).jpg; done
  echo "out: reversed 105"
fi
