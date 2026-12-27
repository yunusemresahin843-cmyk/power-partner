#!/bin/bash
# 4:5 feed version of the effects video: composite (4 workers) -> encode
cd "$(dirname "$0")/.."
for w in 0 1 2 3; do V3FMT=45 ../bvenv/bin/python -I tools/v3comp.py $w 4 > out45/v3_w$w.log 2>&1 & done
wait
n=$(ls out45/v3 | wc -l); echo "frames $n"
./tools/enc.sh out45/v3 aud/m246.wav final/v3_45_sesli.mp4 final/v3_45_sessiz.mp4 > out45/enc_v3.log 2>&1 && echo ALLDONE
