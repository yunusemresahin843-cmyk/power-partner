#!/bin/bash
# usage: enc.sh <frames dir> <audio wav> <out_sesli.mp4> <out_sessiz.mp4>
set -e
ffmpeg -v error -y -framerate 30 -i "$1/%05d.jpg" -i "$2" -map 0:v -map 1:a \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -preset slow -crf 19 -maxrate 22M -bufsize 44M \
  -profile:v high -level 4.2 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv \
  -c:a aac -b:a 256k -ar 48000 -movflags +faststart -shortest "$3"
ffmpeg -v error -y -i "$3" -map 0:v -c copy -movflags +faststart "$4"
ls -la "$3" "$4"
