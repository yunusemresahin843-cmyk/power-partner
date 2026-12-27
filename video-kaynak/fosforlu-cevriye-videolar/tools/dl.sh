#!/bin/bash
# usage: dl.sh <tsv: id size relpath> <parallel>   (run from the v3 folder)
dl_one() {
  id="$1"; size="$2"; out="$3"
  if [ -f "$out" ] && [ "$(stat -c %s "$out")" = "$size" ]; then echo "skip $out"; return; fi
  for i in 1 2 3 4; do
    curl -sS -L --max-time 1800 -o "$out.part" "https://drive.usercontent.google.com/download?id=$id&export=download&confirm=t" \
      && [ "$(stat -c %s "$out.part")" = "$size" ] && mv "$out.part" "$out" && echo "ok $out" && return
    echo "retry$i $out"; sleep $((i*3))
  done
  echo "FAIL $out"
}
export -f dl_one
tr '\t' ' ' < "$1" | xargs -P "$2" -n 3 bash -c 'dl_one "$0" "$1" "$2"'
