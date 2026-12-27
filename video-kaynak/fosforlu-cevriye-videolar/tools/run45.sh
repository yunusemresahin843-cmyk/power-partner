#!/bin/bash
# 4:5 feed versions of the DJ and Sila poster videos: layers -> composite -> encode
set -e
cd "$(dirname "$0")/.."
PY=../bvenv/bin/python
for k in dj sila; do
  rm -rf lay45/$k out45/$k
  node tools/rl.js $PWD/web/pv.html "k=$k&f=45" lay45/$k 30 0 450 > out45/rl_$k.log 2>&1
done
for k in dj sila; do
  for w in 0 1 2 3; do $PY -I tools/pvcomp.py edl/cfg_${k}45.json $w 4 > out45/${k}_w$w.log 2>&1 & done
  wait
done
mkdir -p final
for k in dj sila; do ./tools/enc.sh out45/$k aud/m15.wav final/${k}45_sesli.mp4 final/${k}45_sessiz.mp4 > out45/enc_$k.log 2>&1; done
echo ALLDONE
