#!/bin/bash
# Renders both champagne bottles (L = key light from the right / centre side, R = mirrored) and crops them for the reels HTML.
# Needs Python with the `bpy` module (pip install bpy) - set PY to that interpreter.
cd "$(dirname "$0")"
PY=${PY:-python3}
$PY labels.py
for sd in L R; do $PY bottle.py $sd final_$sd.png --pct 75 --samples 160 --thr .012 --lm .05 2>&1 | grep -E "DONE|Error|Traceback"; done
$PY prep.py final_%s.png .. 1180   # -> bottle_L.png / bottle_R.png (copy next to index-v7.html)
echo BOTTLES_DONE
