#!/bin/bash
# waits for a running flip render, then: turn -> 'in' frames the reels needs -> remaining 'in' frames (resumable)
cd /tmp/claude-0/s/508744731057/scratchpad/blend
while pgrep -f "scene.py flip" >/dev/null; do sleep 5; done
REELS="1,4,7,9,12,15,18,20,23,26,29,32,34,37,40,43,45,48,51,54,57,59,62,65,68,70,73,76,79,82,84,87,90,93,95,98,101"
missing(){ # mode, candidate list -> comma list of frames not on disk
  local out=""; for i in $(echo $2 | tr ',' ' '); do [ -f final_$1/$(printf %04d $i).png ] || out="$out$i,"; done; echo ${out%,}; }
run(){ local fr=$(missing $1 $2); [ -z "$fr" ] && { echo "$1 nothing to do" >> progress.log; return; }
  ../bvenv/bin/python scene.py $1 final_$1 --frames $fr --pct 75 --samples 16 --thr .06 2>&1 | grep --line-buffered -E "FRAME|Traceback|Error:" | grep --line-buffered -v EGL | sed -u "s/^/$1 /" >> progress.log; }
run flip $(seq -s, 1 27)
run turn $(seq -s, 1 11)
run in $REELS
echo REELS_READY >> progress.log
run in $(seq -s, 1 123)
echo ALLDONE >> progress.log
