#!/usr/bin/env python3
"""Parse the ECHO lines printed by `openscad -D 'part="layout"' scad/charger.scad`
into a JSON layout document (build/layout.json).

usage: scadlayout.py <openscad-stderr.txt> <layout.json>

Record types (see scad/layout.scad, module emit_layout):
  BOARD  id, w, h, thickness, px_per_mm
  ROW    board, kind, id, [params...] (, extra)
  GROUP  name, [pivot xyz mm]
  PART   name, group, material, crease_deg
  ANCHOR group, name, [xyz mm], [size xyz mm or 0,0,0]
  PICK   partId, [part names]
"""
import json
import re
import sys


def parse_echo(text):
    recs = []
    for line in text.splitlines():
        m = re.match(r'^ECHO: (.*)$', line.strip())
        if not m:
            continue
        body = m.group(1)
        try:
            recs.append(json.loads('[' + body + ']'))
        except json.JSONDecodeError:
            # OpenSCAD prints "true"/"false"/"undef" bare; ignore unparsable noise
            continue
    return recs


def build_layout(recs):
    out = {"boards": {}, "rows": {}, "groups": {}, "parts": [], "anchors": {}, "pick": {}}
    for r in recs:
        t = r[0]
        if t == "BOARD":
            _, bid, w, h, th, px = r
            out["boards"][bid] = {"w": w, "h": h, "t": th, "pxPerMm": px,
                                  "texW": round(w * px), "texH": round(h * px)}
            out["rows"].setdefault(bid, [])
        elif t == "ROW":
            _, board, kind, rid, params = r[:5]
            row = {"kind": kind, "id": rid, "p": params}
            if len(r) > 5:
                row["extra"] = r[5]
            out["rows"].setdefault(board, []).append(row)
        elif t == "GROUP":
            out["groups"][r[1]] = r[2]
        elif t == "PART":
            out["parts"].append({"name": r[1], "group": r[2], "material": r[3], "crease": r[4]})
        elif t == "ANCHOR":
            _, grp, name, pos, size = r
            a = {"group": grp, "pos": pos}
            if any(size):
                a["size"] = size
            out["anchors"][grp + ":" + name] = a
        elif t == "PICK":
            out["pick"][r[1]] = r[2]
    return out


def main():
    src, dst = sys.argv[1], sys.argv[2]
    with open(src, "r", errors="replace") as f:
        layout = build_layout(parse_echo(f.read()))
    with open(dst, "w") as f:
        json.dump(layout, f, indent=1)
    print(f"layout: {len(layout['parts'])} parts, {len(layout['anchors'])} anchors, "
          f"{sum(len(v) for v in layout['rows'].values())} rows -> {dst}")


if __name__ == "__main__":
    main()
