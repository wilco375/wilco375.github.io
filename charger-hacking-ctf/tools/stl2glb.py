#!/usr/bin/env python3
"""Merge the per-part STL files exported by OpenSCAD into ONE binary glTF.

  python3 tools/stl2glb.py [--layout build/layout.json] [--stl build/stl]
                           [--out assets/models/charger.glb]

* one node + one mesh per part (names from scad/layout.scad PARTS)
* node translation = group pivot (metres); vertices are stored relative to it
  (so the JS side can re-parent parts of the same `extras.group` under one Group)
* one named material per material id (baseColor / metallic / roughness / emissive)
* crease-angle smoothed normals (per part angle), planar UVs projected along the
  dominant normal axis, normalised to the part's bounding box (glTF convention:
  v grows downwards, i.e. v = 1 - v_up; image is NOT mirrored when seen from outside)
* anchors / groups / pick map are written to scene.extras (metres)

Only python3 stdlib + numpy are required.
"""
import argparse
import json
import math
import os
import re
import struct
import sys

import numpy as np

# ------------------------------------------------------------------ materials
# name: (sRGB hex, metallic, roughness, emissive hex or None, emissive strength)
MATERIALS = {
    "shellDark":      ("#30333a", 0.0, 0.55, None, 0),
    "hingeDark":      ("#3b3e44", 0.3, 0.45, None, 0),
    "glandDark":      ("#222428", 0.0, 0.6,  None, 0),
    "brass":          ("#b8933c", 0.9, 0.35, None, 0),
    "nylon":          ("#e9e7e0", 0.0, 0.5,  None, 0),
    "socketBlack":    ("#18191b", 0.0, 0.6,  None, 0),
    "socketTrim":     ("#8d9298", 0.85, 0.3, None, 0),
    "metalSilver":    ("#c5c8cd", 0.9, 0.3,  None, 0),
    "typePlate":      ("#ffffff", 0.0, 0.55, None, 0),
    "coverWhite":     ("#e8eaec", 0.0, 0.35, None, 0),
    "decal":          ("#ffffff", 0.0, 0.4,  None, 0),
    "ledLens":        ("#d9e2e6", 0.0, 0.25, None, 0),
    "pcbControl":     ("#ffffff", 0.0, 0.45, None, 0),
    "pcbPower":       ("#ffffff", 0.0, 0.45, None, 0),
    "icBlack":        ("#121314", 0.0, 0.5,  None, 0),
    "ceramic":        ("#b89c6e", 0.0, 0.6,  None, 0),
    "capBlue":        ("#1c3b7c", 0.0, 0.5,  None, 0),
    "whiteConn":      ("#e8e3d3", 0.0, 0.5,  None, 0),
    "blackPlastic":   ("#151617", 0.0, 0.55, None, 0),
    "gold":           ("#d6b13a", 1.0, 0.25, None, 0),
    "ledGreen":       ("#1d7a30", 0.0, 0.3,  "#3fe05a", 0.0),
    "ledAmber":       ("#8a5a10", 0.0, 0.3,  "#ffb020", 0.0),
    "ledRed":         ("#7a1515", 0.0, 0.3,  "#ff3030", 0.0),
    "portBlack":      ("#08090a", 0.0, 0.8,  None, 0),
    "terminalBlue":   ("#2062c0", 0.0, 0.5,  None, 0),
    "contactor":      ("#3b4048", 0.0, 0.5,  None, 0),
    "relayBlue":      ("#1f50a8", 0.0, 0.45, None, 0),
    "ctCoil":         ("#8a5226", 0.0, 0.7,  None, 0),
    "psuModule":      ("#2a2f38", 0.0, 0.5,  None, 0),
    "varistor":       ("#d96b20", 0.0, 0.5,  None, 0),
    "dinBoxGrey":     ("#c9cbcd", 0.0, 0.5,  None, 0),
    "breakerGrey":    ("#d9dadc", 0.0, 0.45, None, 0),
    "breakerDark":    ("#3b3d41", 0.0, 0.5,  None, 0),
    "leverOrange":    ("#ea7418", 0.0, 0.4,  None, 0),
    "switchBody":     ("#25282c", 0.0, 0.5,  None, 0),
    "ledGreenStatic": ("#2fbf50", 0.0, 0.3,  "#36d35a", 0.9),
    "benchWood":      ("#b98b56", 0.0, 0.7,  None, 0),
    "benchMat":       ("#2e3a36", 0.0, 0.9,  None, 0),
    "steelDark":      ("#3b3e44", 0.7, 0.45, None, 0),
    "adapterPurple":  ("#5c2a88", 0.0, 0.45, None, 0),
    "psuBox":         ("#3c4759", 0.2, 0.5,  None, 0),
    "psuFace":        ("#aeb4bc", 0.5, 0.4,  None, 0),
    "screenGlass":    ("#06080b", 0.0, 0.1,  None, 0),
    "jackRed":        ("#d11a1a", 0.0, 0.4,  None, 0),
    "jackBlack":      ("#111214", 0.0, 0.4,  None, 0),
    "laptopAlu":      ("#b9bdc3", 0.9, 0.35, None, 0),
    "laptopBlack":    ("#0e0f10", 0.0, 0.5,  None, 0),
}
DEFAULT_MAT = ("#ff00ff", 0.0, 0.5, None, 0)


def srgb_to_linear(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def hex_to_linear(h):
    h = h.lstrip("#")
    rgb = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return [float(x) for x in srgb_to_linear(rgb)]


# ------------------------------------------------------------------ STL input
def read_stl(path):
    with open(path, "rb") as f:
        data = f.read()
    if data[:5].lower() == b"solid" and b"facet" in data[:400]:
        nums = re.findall(rb"vertex\s+(\S+)\s+(\S+)\s+(\S+)", data)
        v = np.array(nums, dtype=np.float64).reshape(-1, 3, 3) if nums else np.zeros((0, 3, 3))
        return v
    n = struct.unpack("<I", data[80:84])[0]
    rec = np.frombuffer(data, dtype=np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]),
                        count=n, offset=84)
    return rec["v"].astype(np.float64)


# ------------------------------------------------------- mesh processing -----
def process_part(tris_mm, pivot_mm, crease_deg):
    """Returns positions(float32,Nx3 m), normals(float32), uvs(float32), indices(uint32)."""
    # Grouped parts are modelled relative to their group pivot already (world parts have pivot 0),
    # so the STL coordinates are used as-is; pivot_mm only goes into the node translation.
    t = tris_mm.astype(np.float64) * 0.001                                 # metres, relative to pivot
    # drop degenerate triangles
    e1 = t[:, 1] - t[:, 0]
    e2 = t[:, 2] - t[:, 0]
    cr = np.cross(e1, e2)
    area2 = np.linalg.norm(cr, axis=1)
    keep = area2 > 1e-14
    t, cr, area2 = t[keep], cr[keep], area2[keep]
    nf = cr / area2[:, None]
    ntri = len(t)

    # weld positions (1e-7 m = 0.1 um grid)
    corners = t.reshape(-1, 3)
    key = np.round(corners * 1e7).astype(np.int64)
    _, pid = np.unique(key, axis=0, return_inverse=True)
    pid = pid.reshape(-1)
    fn_c = np.repeat(nf, 3, axis=0)                  # face normal per corner
    w_c = np.repeat(area2, 3)                        # weight per corner

    # crease-angle smoothing
    cos_c = math.cos(math.radians(crease_deg))
    order = np.argsort(pid, kind="stable")
    spid = pid[order]
    starts = np.searchsorted(spid, np.arange(spid[-1] + 1))
    counts = np.diff(np.append(starts, len(spid)))
    gstart = starts[pid]
    gcount = counts[pid]
    acc = np.zeros_like(fn_c)
    for k in range(int(counts.max())):
        valid = k < gcount
        j = order[np.minimum(gstart + k, len(order) - 1)]
        dot = np.einsum("ij,ij->i", fn_c, fn_c[j])
        m = valid & (dot >= cos_c)
        acc += np.where(m[:, None], (w_c[j])[:, None] * fn_c[j], 0.0)
    ln = np.linalg.norm(acc, axis=1)
    ln[ln == 0] = 1
    nrm = acc / ln[:, None]

    # planar UVs along the dominant normal axis (bbox normalised)
    lo = corners.min(axis=0)
    hi = corners.max(axis=0)
    ext = np.maximum(hi - lo, 1e-9)
    ax = np.argmax(np.abs(nrm), axis=1)
    sg = np.where(nrm[np.arange(len(nrm)), ax] >= 0, 1, -1)
    code = ax * 2 + (sg < 0)                         # 0:+x 1:-x 2:+y 3:-y 4:+z 5:-z

    def unit(axis, sign):
        v = (corners[:, axis] - lo[axis]) / ext[axis]
        return v if sign > 0 else 1.0 - v

    u = np.zeros(len(corners))
    vup = np.zeros(len(corners))
    # +x: u=-z v=+y   -x: u=+z v=+y   +y: u=+x v=-z   -y: u=+x v=+z   +z: u=+x v=+y   -z: u=-x v=+y
    spec = {0: ((2, -1), (1, +1)), 1: ((2, +1), (1, +1)),
            2: ((0, +1), (2, -1)), 3: ((0, +1), (2, +1)),
            4: ((0, +1), (1, +1)), 5: ((0, -1), (1, +1))}
    for c, ((ua, us), (va, vs)) in spec.items():
        m = code == c
        if m.any():
            u[m] = unit(ua, us)[m]
            vup[m] = unit(va, vs)[m]
    uv = np.stack([u, 1.0 - vup], axis=1)

    # vertex dedupe on (position id, quantised normal, uv-projection code)
    qn = np.round(nrm * 255).astype(np.int64)
    vkey = np.column_stack([pid, qn, code])
    _, first, inv = np.unique(vkey, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    pos = corners[first].astype(np.float32)
    nor = (qn[first] / 255.0)
    nl = np.linalg.norm(nor, axis=1)
    nl[nl == 0] = 1
    nor = (nor / nl[:, None]).astype(np.float32)
    uvs = uv[first].astype(np.float32)
    idx = inv.reshape(-1, 3).astype(np.uint32)
    return pos, nor, uvs, idx.reshape(-1), ntri


# ---------------------------------------------------------------- GLB writer
class GlbBuilder:
    def __init__(self):
        self.bin = bytearray()
        self.views = []
        self.accessors = []
        self.meshes = []
        self.nodes = []
        self.materials = []
        self.mat_index = {}

    def _pad(self):
        while len(self.bin) % 4:
            self.bin.append(0)

    def add_view(self, data, target):
        self._pad()
        off = len(self.bin)
        self.bin += data
        self.views.append({"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target})
        return len(self.views) - 1

    def add_accessor(self, view, ctype, count, atype, mn=None, mx=None, normalized=False):
        a = {"bufferView": view, "componentType": ctype, "count": int(count), "type": atype}
        if mn is not None:
            a["min"] = [float(x) for x in mn]
            a["max"] = [float(x) for x in mx]
        if normalized:
            a["normalized"] = True
        self.accessors.append(a)
        return len(self.accessors) - 1

    def material(self, name):
        if name in self.mat_index:
            return self.mat_index[name]
        hexc, met, rough, emis, estr = MATERIALS.get(name, DEFAULT_MAT)
        if name not in MATERIALS:
            print(f"  warning: material '{name}' not defined, using magenta", file=sys.stderr)
        col = hex_to_linear(hexc) + [1.0]
        m = {"name": name, "pbrMetallicRoughness": {"baseColorFactor": col, "metallicFactor": met,
                                                     "roughnessFactor": rough}}
        if emis:
            m["emissiveFactor"] = [float(x * estr) for x in hex_to_linear(emis)]
            m["extras"] = {"emissiveColor": emis}
        self.materials.append(m)
        self.mat_index[name] = len(self.materials) - 1
        return self.mat_index[name]

    def add_part(self, name, group, material, pivot_mm, pos, nor, uv, idx):
        vp = self.add_view(pos.tobytes(), 34962)
        vn = self.add_view(nor.tobytes(), 34962)
        uv16 = np.clip(np.round(np.clip(uv, 0, 1) * 65535), 0, 65535).astype("<u2")
        vu = self.add_view(uv16.tobytes(), 34962)
        if len(pos) < 65535:
            ib = idx.astype("<u2").tobytes()
            ictype = 5123
        else:
            ib = idx.astype("<u4").tobytes()
            ictype = 5125
        vi = self.add_view(ib, 34963)
        a_p = self.add_accessor(vp, 5126, len(pos), "VEC3", pos.min(axis=0), pos.max(axis=0))
        a_n = self.add_accessor(vn, 5126, len(nor), "VEC3")
        a_u = self.add_accessor(vu, 5123, len(uv), "VEC2", normalized=True)
        a_i = self.add_accessor(vi, ictype, len(idx), "SCALAR")
        self.meshes.append({"name": name, "primitives": [{
            "attributes": {"POSITION": a_p, "NORMAL": a_n, "TEXCOORD_0": a_u},
            "indices": a_i, "material": self.material(material), "mode": 4}]})
        self.nodes.append({"name": name, "mesh": len(self.meshes) - 1,
                           "translation": [float(c) * 0.001 for c in pivot_mm],
                           "extras": {"group": group, "material": material, "part": name}})

    def write(self, path, extras):
        self._pad()
        gltf = {
            "asset": {"version": "2.0", "generator": "Operation Blackout stl2glb.py"},
            "scene": 0,
            "scenes": [{"name": "charger", "nodes": list(range(len(self.nodes))), "extras": extras}],
            "nodes": self.nodes, "meshes": self.meshes, "materials": self.materials,
            "accessors": self.accessors, "bufferViews": self.views,
            "buffers": [{"byteLength": len(self.bin)}],
        }
        js = json.dumps(gltf, separators=(",", ":")).encode()
        while len(js) % 4:
            js += b" "
        binb = bytes(self.bin)
        total = 12 + 8 + len(js) + 8 + len(binb)
        with open(path, "wb") as f:
            f.write(struct.pack("<4sII", b"glTF", 2, total))
            f.write(struct.pack("<I4s", len(js), b"JSON"))
            f.write(js)
            f.write(struct.pack("<I4s", len(binb), b"BIN\x00"))
            f.write(binb)
        return total


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--layout", default="build/layout.json")
    ap.add_argument("--stl", default="build/stl")
    ap.add_argument("--out", default="assets/models/charger.glb")
    a = ap.parse_args()

    layout = json.load(open(a.layout))
    groups = layout["groups"]
    gb = GlbBuilder()
    total_tris = 0
    total_verts = 0
    print(f"{'part':16s} {'tris':>7s} {'verts':>7s}  material")
    for p in layout["parts"]:
        path = os.path.join(a.stl, p["name"] + ".stl")
        if not os.path.exists(path):
            print(f"  MISSING {path}", file=sys.stderr)
            continue
        tris = read_stl(path)
        if len(tris) == 0:
            print(f"  EMPTY   {path}", file=sys.stderr)
            continue
        pivot = groups[p["group"]]
        pos, nor, uv, idx, ntri = process_part(tris, pivot, p["crease"])
        gb.add_part(p["name"], p["group"], p["material"], pivot, pos, nor, uv, idx)
        total_tris += len(idx) // 3
        total_verts += len(pos)
        print(f"{p['name']:16s} {len(idx)//3:7d} {len(pos):7d}  {p['material']}")

    def m(v):  # mm -> m
        return [float(x) * 0.001 for x in v]
    anchors = {}
    for k, v in layout["anchors"].items():
        e = {"group": v["group"], "pos": m(v["pos"])}
        if "size" in v:
            e["size"] = m(v["size"])
        anchors[k] = e
    extras = {"units": "m", "anchors": anchors,
              "groups": {k: m(v) for k, v in groups.items()},
              "pick": layout["pick"]}
    os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
    size = gb.write(a.out, extras)
    print(f"\n{a.out}: {size/1024:.0f} KiB, {total_tris} triangles, {total_verts} vertices, "
          f"{len(gb.nodes)} nodes, {len(gb.materials)} materials")


if __name__ == "__main__":
    main()
