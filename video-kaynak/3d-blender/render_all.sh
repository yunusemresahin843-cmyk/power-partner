#!/bin/bash
cd /tmp/claude-0/s/508744731057/scratchpad/blend
for m in flip turn in; do
  ../bvenv/bin/python scene.py $m final_$m --pct 75 --samples 16 --thr .06 $EXTRA 2>&1 | grep --line-buffered -E "FRAME|Traceback|Error:" | grep --line-buffered -v EGL | sed -u "s/^/$m /" >> progress.log
done
echo ALLDONE >> progress.log
