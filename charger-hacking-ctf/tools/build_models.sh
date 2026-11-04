#!/usr/bin/env bash
# Build assets/models/charger.glb from scad/charger.scad
#   1. export the shared layout table (ECHO) -> build/layout.json
#   2. export one STL per part -> build/stl/<part>.stl   (parallel, skips up-to-date parts)
#   3. merge all STLs into one GLB (tools/stl2glb.py)
#
#   tools/build_models.sh            incremental
#   FORCE=1 tools/build_models.sh    rebuild every part
#   tools/build_models.sh shell cover   rebuild only the named parts (then re-merge)
set -euo pipefail
cd "$(dirname "$0")/.."

SCAD=scad/charger.scad
mkdir -p build/stl assets/models

echo "[1/3] layout table"
openscad -o build/stl/_layout_probe.stl -D 'part="layout"' "$SCAD" 2> build/layout.echo
rm -f build/stl/_layout_probe.stl
python3 tools/scadlayout.py build/layout.echo build/layout.json

echo "[2/3] STL parts"
if [ "$#" -gt 0 ]; then
  PARTS="$*"; FORCE=1
else
  PARTS=$(python3 -c "import json;print(' '.join(p['name'] for p in json.load(open('build/layout.json'))['parts']))")
fi
export SCAD FORCE=${FORCE:-0}
newest_scad=$(ls -t scad/*.scad | head -1)
build_one() {
  p="$1"
  out="build/stl/$p.stl"
  if [ "$FORCE" != "1" ] && [ -s "$out" ] && [ "$out" -nt "$newest_scad" ]; then
    echo "  = $p (up to date)"; return 0
  fi
  start=$(date +%s)
  if openscad -o "$out" -D "part=\"$p\"" "$SCAD" 2> "build/stl/$p.log"; then
    echo "  + $p ($(( $(date +%s) - start ))s)"
  else
    echo "  ! $p FAILED, see build/stl/$p.log" >&2; return 1
  fi
}
export -f build_one
printf '%s\n' $PARTS | xargs -P "$(nproc)" -I{} bash -c 'build_one {}'

echo "[3/3] GLB"
python3 tools/stl2glb.py --layout build/layout.json --stl build/stl --out assets/models/charger.glb
