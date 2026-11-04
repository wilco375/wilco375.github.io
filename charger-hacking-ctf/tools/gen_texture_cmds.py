#!/usr/bin/env python3
"""
Generate PhotoCraft command batches (JSON lists of {"id","params"} steps) for the
Operation Blackout textures from build/layout.json.  This script only EMITS command
JSON - every pixel is drawn by PhotoCraft (feed each chunk to the MCP command_batch).
Primitives are drawn with paint.stroke (round hard brush, anti-aliased; dots, polylines,
dotted rows via brush spacing, filled polygons) on one pixel layer per style class,
type with type.create, finishing with layer styles / noise / clouds.

usage:  python3 tools/gen_texture_cmds.py ctrl|power|decal|plate [chunk_bytes] [skip_prefixes,..]
output: build/photocraft/<tex>_<nn>.json   (+ lint report on stdout)
"""
import json, math, os, random, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LAY = json.load(open(os.path.join(ROOT, 'build', 'layout.json')))
OUT = os.path.join(ROOT, 'build', 'photocraft')

SILK = '#f4f4ee'
FONT = 'Roboto Condensed'
CAP = 0.711          # cap height / em of Roboto Condensed (1 pt == 1 px in these documents)
Z_TRACE, Z_AU, Z_HOLE, Z_AG, Z_SILK, Z_DECOR = 10, 20, 30, 40, 50, 60
GOLD, SILVER, DARK = '#d9b64e', '#c8ccc9', '#0a0e0c'
SHADOW = [("layer.layerStyle.dropShadow", {"color": "#031a0c", "opacity": 70, "distance": 0, "size": 2, "blend": "multiply"})]


def rnd(v):
    if isinstance(v, float):
        v = round(v, 1)
        return int(v) if v == int(v) else v
    if isinstance(v, (list, tuple)):
        return [rnd(x) for x in v]
    if isinstance(v, dict):
        return {k: (round(x, 4) if k == 'spacing' else (round(x, 3) if k == 'opacity' else rnd(x))) for k, x in v.items()}
    return v


class Doc:
    def __init__(self, name, W, H, pxmm):
        self.name, self.W, self.H, self.k = name, W, H, pxmm
        self.steps, self.warn, self.layers = [], [], {}
        self.skip = ()

    def X(self, x): return (x + self.W / 2 / self.k) * self.k
    def Y(self, y): return (self.H / 2 / self.k - y) * self.k
    def P(self, p): return [self.X(p[0]), self.Y(p[1])]

    def cmd(self, id, **params):
        self.steps.append({"id": id, "params": rnd(params)})

    # ---- pixel layers (one per style class) -------------------------------------
    def L(self, name, z, fill=None, width=None, color=None, spacing=None, opacity=None, style=None):
        if name not in self.layers:
            self.layers[name] = dict(z=z, fill=fill, width=width, color=color, spacing=spacing,
                                     opacity=opacity, style=style, items=[], order=z * 1000 + len(self.layers))
        return self.layers[name]

    def poly(self, name, pts, closed=False):            # px points
        self.layers[name]['items'].append(('poly', [list(p) for p in pts], closed))

    def rectpx(self, name, x0, y0, x1, y1):
        self.poly(name, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], True)

    def rect(self, name, cx, cy, w, h):                  # mm
        self.rectpx(name, self.X(cx - w / 2), self.Y(cy + h / 2), self.X(cx + w / 2), self.Y(cy - h / 2))

    def line_mm(self, name, pts):
        self.poly(name, [self.P(p) for p in pts])

    def dot(self, name, cx, cy):
        self.layers[name]['items'].append(('dot', self.P((cx, cy))))

    def row(self, name, p0, p1):                          # px, dotted row
        self.layers[name]['items'].append(('row', list(p0), list(p1)))

    def circle(self, name, cx, cy, r, n=40):              # mm, polygonised ring (stroke layers)
        pts = [[self.X(cx + r * math.cos(2 * math.pi * i / n)), self.Y(cy + r * math.sin(2 * math.pi * i / n))] for i in range(n)]
        self.poly(name, pts, True)

    def flush(self):
        for name, d in sorted(self.layers.items(), key=lambda kv: kv[1]['order']):
            if not d['items'] or d.get('done') or name.startswith(self.skip):
                continue
            self.cmd("layer.new.layer", name=name)
            for it in d['items']:
                if it[0] == 'dot':
                    self.cmd("paint.stroke", points=[it[1]], size=d['width'], color=d['color'])
                elif it[0] == 'row':
                    self.cmd("paint.stroke", points=[it[1], it[2]], size=d['width'], color=d['color'], spacing=d['spacing'])
                else:
                    pts = it[1] + ([it[1][0]] if it[2] else [])
                    if d['fill']:
                        self.cmd("paint.stroke", points=pts, fill=True, size=1, color=d['fill'])
                    else:
                        self.cmd("paint.stroke", points=pts, size=d['width'], color=d['color'])
            if d['opacity'] is not None:
                self.cmd("layer.setProps", opacity=d['opacity'])
            for st in (d['style'] or []):
                self.cmd(st[0], **st[1])
            d['done'] = True

    def text(self, txt, x, cy, cap, align='left', color=SILK, font=FONT, style='SemiBold', name=None, tracking=None, size=None):
        """x, cy in px (cy = vertical centre of the cap height), cap in px"""
        sz = size if size else cap / CAP
        p = {"x": x, "y": cy + cap / 2, "text": txt, "font": font, "fontStyle": style, "size": sz,
             "color": color, "align": align, "name": name or txt}
        if tracking is not None:
            p["tracking"] = tracking
        self.cmd("type.create", **p)

    def write(self, chunk_bytes=9000):
        os.makedirs(OUT, exist_ok=True)
        for f in os.listdir(OUT):
            if f.startswith(self.name + '_') and f.endswith('.json'):
                os.remove(os.path.join(OUT, f))
        chunks, cur, size = [], [], 0
        for s in self.steps:
            js = json.dumps(s, separators=(',', ':'))
            if cur and size + len(js) > chunk_bytes:
                chunks.append(cur); cur, size = [], 0
            cur.append(s); size += len(js) + 1
        if cur:
            chunks.append(cur)
        for i, c in enumerate(chunks):
            fn = os.path.join(OUT, '%s_%02d.json' % (self.name, i + 1))
            with open(fn, 'w') as fh:
                json.dump(c, fh, separators=(',', ':'))
            print('wrote', fn, len(c), 'steps', os.path.getsize(fn), 'bytes')
        for w in self.warn:
            print('WARN', w)


skip_layer_id = 0


def label_box(text, x, y, size, align):
    em = size / CAP
    w = len(text) * 0.45 * em
    x0 = x - w / 2 if align == 'center' else (x - w if align == 'right' else x)
    return (x0, y - size / 2, x0 + w, y + size / 2)


def seg_hits_box(p, q, hw, box, margin=0.5):
    x0, y0, x1, y1 = box[0] - margin - hw, box[1] - margin - hw, box[2] + margin + hw, box[3] + margin + hw
    n = max(2, int(math.dist(p, q) / 0.2))
    for i in range(n + 1):
        t = i / n
        x, y = p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t
        if x0 <= x <= x1 and y0 <= y <= y1:
            return True
    return False


def lint(doc, labels, traces):
    boxes = [(t, label_box(t, x, y, s, a)) for (t, x, y, s, a) in labels]
    for (nm, pts, hw) in traces:
        for (t, b) in boxes:
            for i in range(len(pts) - 1):
                if seg_hits_box(pts[i], pts[i + 1], hw, b):
                    doc.warn.append('trace %s crosses label "%s" near %s' % (nm, t, pts[i]))
                    break


# ---- footprint helpers (board mm) -----------------------------------------------
def au_ring(d, cx, cy, D, hole=None):
    d.L('au_d%d' % D, Z_AU, width=D, color=GOLD, style=SHADOW)
    d.dot('au_d%d' % D, cx, cy)
    if hole:
        d.L('hole_d%d' % hole, Z_HOLE, width=hole, color=DARK)
        d.dot('hole_d%d' % hole, cx, cy)


def au_rect(d, cx, cy, w, h):
    d.L('au_rect', Z_AU, fill=GOLD, style=SHADOW)
    d.rect('au_rect', cx, cy, w, h)


def ag_rect(d, cx, cy, w, h):
    d.L('ag_rect', Z_AG, fill=SILVER)
    d.rect('ag_rect', cx, cy, w, h)


def silk_rect(d, cx, cy, w, h):
    d.L('silk', Z_SILK, width=3, color=SILK)
    d.rect('silk', cx, cy, w, h)


def silk_line(d, pts):
    d.L('silk', Z_SILK, width=3, color=SILK)
    d.line_mm('silk', pts)


def silk_dot(d, cx, cy, D=14):
    d.L('silk_d%d' % D, Z_SILK, width=D, color=SILK)
    d.dot('silk_d%d' % D, cx, cy)


def silk_fill_poly(d, pts_mm):
    d.L('silk_fill', Z_SILK, fill=SILK)
    d.poly('silk_fill', [d.P(p) for p in pts_mm], True)


def silk_tri(d, cx, cy, s, pointing='right'):
    r = s / 2
    pts = {'right': [(cx - r, cy + r), (cx + r, cy), (cx - r, cy - r)],
           'left': [(cx + r, cy + r), (cx - r, cy), (cx + r, cy - r)],
           'up': [(cx - r, cy - r), (cx, cy + r), (cx + r, cy - r)],
           'down': [(cx - r, cy + r), (cx, cy - r), (cx + r, cy + r)]}[pointing]
    silk_fill_poly(d, pts)


def via(d, cx, cy):
    d.L('au_d11', Z_AU, width=11, color=GOLD)
    d.dot('au_d11', cx, cy)
    d.L('hole_d4', Z_HOLE, width=4, color=DARK)
    d.dot('hole_d4', cx, cy)


def smd_fp(d, x, y, rot):
    for s in (-1, 1):
        if rot == 0:
            au_rect(d, x + s * 1.05, y, 1.0, 1.5)
        else:
            au_rect(d, x, y + s * 1.05, 1.5, 1.0)


def bga_rows(d, cx, cy, w, h, inset=1.8):
    nx, ny = int((w - 2 * inset) / 1.0), int((h - 2 * inset) / 1.0)
    x0 = cx - nx / 2.0
    d.L('bga_balls', Z_AG, width=5, color=SILVER, spacing=2.0)
    for j in range(ny + 1):
        y = d.Y(cy + ny / 2.0 - j)
        d.row('bga_balls', (d.X(x0), y), (d.X(x0 + nx) + 1, y))


def qr_block(d, x0, y0, n, cell, seed):
    rng = random.Random(seed)
    g = [[rng.random() < 0.5 for _ in range(n)] for _ in range(n)]
    for (ox, oy) in ((0, 0), (n - 3, 0), (0, n - 3)):
        for i in range(3):
            for j in range(3):
                g[oy + j][ox + i] = not (i == 1 and j == 1)
        # quiet cells around finder
    for j in range(n):
        i = 0
        while i < n:
            if g[j][i]:
                k = i
                while k + 1 < n and g[j][k + 1]:
                    k += 1
                d.L('silk_fill', Z_SILK, fill=SILK)
                d.rect('silk_fill', x0 + (i + k + 1) / 2.0 * cell, y0 - (j + 0.5) * cell, (k - i + 1) * cell - 0.1, cell - 0.1)
                i = k + 1
            else:
                i += 1


def build_ctrl(skip):
    d = Doc('ctrl', 1600, 1100, 10)
    d.skip = skip
    rows = LAY['rows']['ctrl']
    comps = [r for r in rows if r['kind'] == 'comp']
    pins = {r['id']: r['p'] for r in rows if r['kind'] == 'pin'}
    labels = [(r['id'], r['p'][0], r['p'][1], r['p'][2], r['extra']) for r in rows if r['kind'] == 'label']

    # ---- (already drawn as shape layers in the first pass: mask clouds, edge strip, copper traces, grain)
    TR = '#2f8f52'
    traces = []

    def T(layer, pts):
        traces.append((layer, pts))
    for i, y in enumerate(range(0, 20, 2)):
        T('tr_sig', [(-46, y), (-44.5, y), (-43.9, y + 0.7), (-41.9, y + 0.7), (-41.3, y), (-32, y)] if i % 2 else [(-46, y), (-32, y)])
    for y in (2, 10, 18):
        T('tr_sig', [(-62, y), (-66, y)])
    T('tr_pwr', [(-68, 19.5), (-68, 0)])
    for i, x in enumerate(range(-24, -10, 2)):
        T('tr_sig', [(x, -19), (x, -16), (x + 0.8, -15.2), (x + 0.8, -11.8), (x, -11), (x, -8)] if i % 2 else [(x, -19), (x, -8)])
    T('tr_sig', [(-4, -3), (16, -3), (16, -16), (23, -16)])
    T('tr_sig', [(-4, -5), (14, -5), (14, -18), (23, -18)])
    T('tr_sig', [(-4, -7), (12, -7), (12, -20), (23, -20)])
    T('tr_sig', [(23, -22), (21, -22), (21, -37), (25, -37)])
    T('tr_sig', [(23, -23.2), (19.8, -23.2), (19.8, -39), (25, -39)])
    T('tr_sig', [(23, -24.4), (18.6, -24.4), (18.6, -41), (25, -41)])
    T('tr_sig', [(39, -36), (48.43, -36)])
    T('tr_sig', [(39, -38.54), (49.45, -38.54)])
    T('tr_sig', [(39, -40.5), (44.5, -40.5), (44.5, -41.5)])
    T('tr_sig', [(-37.8, -24), (-34, -24), (-34, -9), (-31, -9)])
    T('tr_sig', [(-46.2, -24), (-48.5, -24), (-48.5, -12), (-52, -9)])
    T('tr_sig', [(-30, -48.7), (-30, -11)])
    T('tr_sig', [(-28, -48.7), (-28, -8.5)])
    T('tr_sig', [(-33, -48.7), (-33, -31), (-31, -29)])
    T('tr_pwr', [(-8.4, -48.7), (-8.4, -8.5)])
    T('tr_pwr2', [(62, 8), (22, 8), (22, 26)])
    T('tr_pwr2', [(26, 30), (34, 30), (34, 28), (48, 28), (48, 20.76), (62, 20.76)])
    T('tr_pwr', [(18, 30), (2.5, 30), (2.5, -4)])
    for y in (16, 10, 4, -2):
        T('tr_sig', [(0, y), (2.5, y)])
    T('tr_pwr', [(62, 2.92), (52, 2.92)])
    T('tr_sig', [(-6, 20), (-6, 41.5), (50.5, 41.5), (50.5, 30.92), (62, 30.92)])
    T('tr_sig', [(-4.5, 20), (-4.5, 38.5), (49, 38.5), (49, 25.84), (62, 25.84)])
    T('tr_pwr', [(62, 36), (57, 36)])
    T('tr_sig', [(-71.8, -44), (-71.8, -38), (-64, -38), (-64, -3)])
    T('tr_sig', [(-71.8, -50), (-76.5, -50), (-76.5, -36), (-66.5, -36), (-66.5, -3)])
    T('tr_sig', [(-68.2, -44), (-68.2, -40.5)])
    for x in (-8, -2, 4):
        T('tr_sig', [(x - 1.05, 40), (x - 1.05, 38.2)])
    if not skip:
        d.cmd("layer.new.layer", name="mask_clouds", mode="Soft Light", opacity=0.1)
        d.cmd("filter.render.clouds", seed=11, foreground="#000000", background="#ffffff")
        d.cmd("layer.new.layer", name="mask_clouds2", mode="Overlay", opacity=0.05)
        d.cmd("filter.render.clouds", seed=5, foreground="#000000", background="#ffffff")
        d.L('edge_strip', Z_TRACE - 5, width=8, color='#3d9a5b', opacity=0.8)
        d.poly('edge_strip', [(4, 4), (1596, 4), (1596, 1096), (4, 1096)], True)
        for lay, wd, col in (('tr_sig', 3, TR), ('tr_pwr', 8, '#378f4a'), ('tr_pwr2', 14, '#3a9250')):
            d.L(lay, Z_TRACE, width=wd, color=col, style=SHADOW)
        for lay, pts in traces:
            d.line_mm(lay, pts)
        d.flush()
        d.cmd("layer.new.layer", name="mask_grain", mode="Overlay", opacity=0.30, fillNeutral=True)
        d.cmd("filter.noise.addNoise", amount=16, distribution="gaussian", monochromatic=True, seed=3)
    else:
        d.cmd("layer.select", layer=42)

    # ---------------- footprints ----------------------------------------------------------
    for r in comps:
        cid, (cx, cy, w, h, hh), st = r['id'], r['p'], r['extra']
        if st == 'bga':
            silk_rect(d, cx, cy, w + 0.8, h + 0.8)
            silk_dot(d, cx - w / 2 - 1.3, cy + h / 2 + 0.2)
            bga_rows(d, cx, cy, w, h)
        elif st == 'qfn':
            pitch = 1.0 if w >= 10 else 0.8
            pl, pw = (1.4, 0.5) if w >= 10 else (1.2, 0.45)
            dist = w / 2 + 0.55 - pl / 2
            for i in range(8):
                o = (i - 3.5) * pitch
                ag_rect(d, cx - dist, cy + o, pl, pw)
                ag_rect(d, cx + dist, cy + o, pl, pw)
                ag_rect(d, cx + o, cy - dist, pw, pl)
                ag_rect(d, cx + o, cy + dist, pw, pl)
            ag_rect(d, cx, cy, w * 0.5, h * 0.5)
            hx, hy = w / 2 + 1.8, h / 2 + 1.8                      # outline, open on the edge facing the label
            L_, R_, T_, B_ = cx - hx, cx + hx, cy + hy, cy - hy
            if cid == 'U4':      # label below -> no bottom edge
                silk_line(d, [(L_, B_), (L_, T_), (R_, T_), (R_, B_)])
            else:                # U5: label above -> no top edge
                silk_line(d, [(L_, T_), (L_, B_), (R_, B_), (R_, T_)])
            silk_dot(d, cx - w / 2 - 1.2, cy + h / 2 + 1.2)
        elif st == 'soic':
            for i in range(7):
                o = (i - 3) * 1.78
                ag_rect(d, cx + o, cy + h / 2 + 0.1, 0.9, 2.0)
                ag_rect(d, cx + o, cy - h / 2 - 0.1, 0.9, 2.0)
            silk_rect(d, cx, cy, w + 1.6, h + 3.4)
            silk_dot(d, cx - w / 2 - 0.2, cy + h / 2 + 2.6, 12)
        elif st == 'xtal':
            for s in (-1, 1):
                au_rect(d, cx + s * 4.2, cy, 2.4, 3.6)
            silk_rect(d, cx, cy, w + 1.0, h + 1.2)
        elif st == 'ind':
            for s in (-1, 1):
                au_rect(d, cx + s * 1.9, cy, 1.8, 4.0)
            silk_rect(d, cx, cy, w + 0.8, h + 0.8)
        elif st == 'elco':
            for s in (-1, 1):
                au_rect(d, cx + s * 3.6, cy, 2.2, 2.6)
            d.L('silk', Z_SILK, width=3, color=SILK)
            d.circle('silk', cx, cy, w / 2 + 0.5)
            silk_line(d, [(cx - w / 2 - 1.6, cy + w / 2 - 0.5), (cx - w / 2 - 1.6, cy + w / 2 + 1.2)])
            silk_line(d, [(cx - w / 2 - 2.5, cy + w / 2 + 0.35), (cx - w / 2 - 0.7, cy + w / 2 + 0.35)])
            silk_fill_poly(d, [(cx - w / 2 - 0.5, cy + 3.2), (cx - w / 2 + 1.1, cy + 3.2), (cx - w / 2 + 1.1, cy - 3.2), (cx - w / 2 - 0.5, cy - 3.2)])
        elif st == 'rj45':
            for i in range(8):
                au_ring(d, cx + (i - 3.5) * 2.04, cy + (8.0 if i % 2 == 0 else 5.46), 14, 8)
            for (x, y) in ((-6.6, 8.0), (-6.6, 5.46), (6.6, 8.0), (6.6, 5.46)):
                au_ring(d, cx + x, cy + y, 12, 7)
            for s in (-1, 1):
                au_ring(d, cx + s * 7.2, cy - 4.5, 24, 16)
            silk_rect(d, cx, cy, w + 0.4, h + 0.4)
            silk_dot(d, cx - w / 2 + 1.2, cy + h / 2 - 1.2, 12)
        elif st == 'hdr_w' and cid == 'J3':
            for i in range(15):
                x = cx + (i - 7) * 2.54
                for y in (cy + 1.27, cy - 1.27):
                    if i == 0 and y < cy:
                        au_rect(d, x, y, 1.8, 1.8)
                        d.L('hole_d10', Z_HOLE, width=10, color=DARK)
                        d.dot('hole_d10', x, y)
                    else:
                        au_ring(d, x, y, 18, 10)
            silk_rect(d, cx, cy, w + 0.8, h + 0.8)
            silk_tri(d, cx - w / 2 - 1.4, cy - 1.27, 1.4, 'right')
        elif st == 'hdr_w':      # J7
            for k in ('J7.0', 'J7.1'):
                au_ring(d, pins[k][0], pins[k][1], 26, 13)
            silk_rect(d, cx, cy, 9.6, h + 0.8)
            silk_tri(d, cx - 3.4, pins['J7.0'][1], 1.3, 'right')
        elif st == 'hdr_k':
            for i in range(4):
                p = pins['J4.%d' % i]
                au_ring(d, p[0], p[1], 26, 13)
            silk_rect(d, cx, cy + 0.2, 9.6, h + 0.6)
            silk_tri(d, cx - 3.4, pins['J4.0'][1], 1.3, 'right')
        elif st == 'led':
            for s in (-1, 1):
                au_rect(d, cx + s * 1.9, cy, 1.5, 2.2)
            silk_rect(d, cx, cy, w + 0.8, h + 0.8)
            silk_line(d, [(cx + 0.9, cy - 1.0), (cx + 0.9, cy + 1.0)])
            silk_tri(d, cx - 0.5, cy, 1.0, 'right')
    silk_rect(d, 52, -40.6, 22, 27.6)          # RJ45 area box (jack + caption)
    for r in rows:
        if r['kind'] == 'smd':
            smd_fp(d, r['p'][0], r['p'][1], int(r['p'][4]))
        elif r['kind'] == 'hole':
            au_ring(d, r['p'][0], r['p'][1], 44, int(r['p'][2] * 10))
    for (x, y) in [(44, 41.5), (30, 38.5), (-20, -12), (36, 8)]:
        au_ring(d, x, y, 15)
    for (x, y) in [(57, 36), (52, 2.92), (2.5, 32), (2.5, -6), (12, -4), (-30, -30), (-8.4, -30), (-64, -20),
                   (-66.5, -22), (22, 18), (14, -12), (49, 33), (-34, -16), (-68, 8), (-44, 8)]:
        via(d, x, y)
    # decorative silk: logo mark, QR-like block
    d.L('silk', Z_SILK, width=3, color=SILK)
    d.circle('silk', -9, 49, 3.2)
    silk_fill_poly(d, [(-8.2, 51.4), (-10.6, 48.6), (-9.2, 48.6), (-9.8, 46.6), (-7.4, 49.6), (-8.8, 49.6)])
    qr_block(d, 38.0, 53.0, 9, 0.9, 7)
    d.flush()

    # ---------------- text ------------------------------------------------------------------
    for (t, x, y, s, a) in labels:
        if t.startswith('VOLTARIS'):
            d.text(t, d.X(x), d.Y(y), s * 10, a, style='Bold', tracking=60)
        else:
            d.text(t, d.X(x), d.Y(y), s * 10, a)
    d.text('Made in NL', d.X(-3.5), d.Y(52.2), 22, 'left')
    d.text('VCB-200 rev C 2024-11', d.X(-3.5), d.Y(47.0), 18, 'left')
    d.text('CE', d.X(28), d.Y(49), 30, 'center', style='Bold', tracking=120)
    lint(d, labels + [('Made in NL', -3.5, 52.2, 2.2, 'left'), ('VCB-200 rev C 2024-11', -3.5, 47.0, 1.8, 'left')],
         [(l, pts, 0.15 if l == 'tr_sig' else (0.4 if l == 'tr_pwr' else 0.7)) for l, pts in traces])
    return d




# =========================== POWER BOARD ===========================================
CU, CU_HI, CU_EDGE = '#b9a36e', '#dcc992', '#5a4b2a'


def dotted(d, name, z, color, dia, pitch_mm, x0, x1, y, style=None):
    """row of discs dia px at pitch_mm from x0..x1 (mm) on line y (mm)"""
    d.L(name, z, width=dia, color=color, spacing=pitch_mm * d.k / dia, style=style)
    d.row(name, (d.X(x0), d.Y(y)), (d.X(x1) + 1, d.Y(y)))


def ellipse_pts(d, cx, cy, rx, ry, n=48):
    return [[d.X(cx + rx * math.cos(2 * math.pi * i / n)), d.Y(cy + ry * math.sin(2 * math.pi * i / n))] for i in range(n)]


def build_power(skip):
    d = Doc('power', 2000, 1400, 10)
    d.skip = skip
    rows = LAY['rows']['power']
    comps = {r['id'] + ('' if r['id'] not in ('C1',) else ''): r for r in rows if r['kind'] == 'comp'}
    pins = {r['id']: r['p'] for r in rows if r['kind'] == 'pin'}
    labels = [(r['id'], r['p'][0], r['p'][1], r['p'][2], r['extra']) for r in rows if r['kind'] == 'label']
    warn = [r for r in rows if r['kind'] == 'warn'][0]['p']
    traces = []

    def T(layer, pts):
        traces.append((layer, pts))

    # --- HV tinned-copper traces: TB1 -> CT1..3 -> K1 -> output pads ----------------
    T('hv', [(-78, 50), (-78, 44), (-72, 44), (-72, 30), (-76, 26), (-76, 8), (-67, -1), (-67, -12.5)])           # L1
    T('hv', [(-62, 50), (-62, 44), (-56, 44), (-56, 30), (-46, 20), (-46, 8), (-53, 1), (-53, -12.5)])           # L2
    T('hv', [(-46, 50), (-46, 44), (-40, 44), (-40, 30), (-38.5, 30)])                                            # L3 (to via hop)
    T('hv', [(-31.5, 30), (-16, 30), (-16, 8), (-25, -1), (-25, -12.5)])                                          # L3 (after hop)
    T('hv', [(-30, 50), (-30, 44), (-35, 39), (-35, 5), (-39, 1), (-39, -12.5)])                                  # N
    T('pe', [(-14, 50), (-14, 44), (-3.5, 44), (-3.5, 22)])                                                       # PE strip
    T('hv2', [(-67, -47.5), (-68.5, -56.5)])                                                                         # K1 outputs
    T('hv2', [(-53, -47.5), (-53, -48.9), (-63, -48.9), (-63, -56.5)])
    T('hv2', [(-39, -47.5), (-39, -48.9), (-28.8, -48.9), (-28.8, -56.5)])
    T('hv2', [(-25, -47.5), (-23.5, -56.5)])
    T('hv', [(47, 26.5), (24, 26.5), (24, 12.5)])                                                                  # PSU AC in -> RV1
    T('hv', [(53, 26), (53, 16.5), (44, 16.5), (44, 3.5), (24, 3.5)])
    T('hv', [(84, 26), (84, -6), (73, -6)])                                                                        # PSU DC out -> C1
    T('hv', [(90, 26), (90, -12), (63, -12), (63, -6)])
    # ground strip along the bottom edge, tied to the mounting holes
    T('pe', [(-93, -63), (-93, -67.5), (93, -67.5), (93, -63)])
    # --- signal traces (under mask) --------------------------------------------------
    T('sig', [(2.5, 61.7), (2.5, -17.5), (-3, -21)])
    T('sig', [(2.5, -17.5), (15, -17.5), (15, -21)])
    T('sig', [(35.3, 61.7), (35.3, 52), (43.5, 52)])
    T('sig', [(37.8, 61.7), (37.8, 50), (43.5, 50)])
    T('sig', [(37.8, 64.3), (37.8, 67.5), (68.1, 67.5), (68.1, 62)])
    T('sig', [(71.9, 62), (71.9, 64.5)])
    T('sig', [(-38.5, 30), (-31.5, 30)])                                                                           # under N (via hop)
    T('sig', [(0, 40), (6, 40)])
    T('sig', [(6, 40), (12, 44)])
    T('sig', [(30, 20), (38, 20)])
    T('sig', [(-8, 6), (-8, 0)])
    T('sig', [(2, 6), (2, -4)])
    for lay, wd, col, z, st in (('sig', 3, '#2b7075', Z_TRACE, SHADOW),):
        pass

    # --- solder mask base: dark teal (document background), clouds, edge strip ---------
    if not skip:
        d.cmd("layer.new.layer", name="mask_clouds", mode="Soft Light", opacity=0.1)
        d.cmd("filter.render.clouds", seed=21, foreground="#000000", background="#ffffff")
        d.L('edge_strip', Z_TRACE - 5, width=8, color='#2c7075', opacity=0.8)
        d.poly('edge_strip', [(4, 4), (1996, 4), (1996, 1396), (4, 1396)], True)
        d.L('sig', Z_TRACE, width=3, color='#2b7075', style=[("layer.layerStyle.dropShadow", {"color": "#021416", "opacity": 70, "distance": 0, "size": 2, "blend": "multiply"})])
        d.L('hv', Z_TRACE + 2, width=32, color=CU, style=[("layer.layerStyle.dropShadow", {"color": "#050a08", "opacity": 85, "distance": 0, "size": 3, "blend": "multiply"})])
        d.L('hv2', Z_TRACE + 2, width=24, color=CU, style=[("layer.layerStyle.dropShadow", {"color": "#050a08", "opacity": 85, "distance": 0, "size": 3, "blend": "multiply"})])
        d.L('pe', Z_TRACE + 2, width=25, color=CU, style=[("layer.layerStyle.dropShadow", {"color": "#050a08", "opacity": 85, "distance": 0, "size": 3, "blend": "multiply"})])
        d.L('hv_hi', Z_TRACE + 3, width=9, color=CU_HI, opacity=0.55)
        for lay, pts in traces:
            if lay == 'sig':
                d.line_mm('sig', pts)
        # creepage slots (milled): light rim then dark slot
        d.L('slot_rim', Z_TRACE + 1, width=19, color='#2f7a80')
        d.L('slot', Z_TRACE + 1, width=12, color='#020607')
        for (x0, y0, x1, y1) in ((37, 29, 37, 40), (12, 30, 28, 30), (8, -8, 24, -8)):
            d.line_mm('slot_rim', [(x0, y0), (x1, y1)])
            d.line_mm('slot', [(x0, y0), (x1, y1)])
        for lay, pts in traces:
            if lay in ('hv', 'hv2', 'pe'):
                d.line_mm(lay, pts)
                if lay in ('hv', 'hv2'):
                    d.line_mm('hv_hi', pts)
        d.flush()
        d.cmd("layer.new.layer", name="mask_grain", mode="Overlay", opacity=0.28, fillNeutral=True)
        d.cmd("filter.noise.addNoise", amount=16, distribution="gaussian", monochromatic=True, seed=9)
    else:
        d.cmd("layer.select", layer=skip_layer_id)

    # ------------------------- footprints (pads + silk) ---------------------------------
    c = {r['id'] + '#' + str(i): r for i, r in enumerate(rows) if r['kind'] == 'comp'}
    for r in rows:
        if r['kind'] != 'comp':
            continue
        cid, (cx, cy, w, h, hh), st = r['id'], r['p'], r['extra']
        if st == 'terminal':
            silk_rect(d, cx, cy, w + 0.8, h + 0.8)
            dotted(d, 'au_d52', Z_AU, GOLD, 52, 16, -78, -14, 50, SHADOW)
            dotted(d, 'hole_d26', Z_HOLE, DARK, 26, 16, -78, -14, 50)
            for x in (-70, -54, -38, -22):
                silk_line(d, [(x, cy - h / 2 + 0.4), (x, cy + h / 2 - 0.4)])
            silk_tri(d, -84.5, 50, 2.0, 'right')
        elif st == 'ct':
            silk_rect(d, cx, cy, w + 0.6, h + 0.6)
            d.L('silk', Z_SILK, width=3, color=SILK)
            d.poly('silk', ellipse_pts(d, cx, cy, w / 2 - 0.3, h / 2 - 0.3), True)
            for sx in (-9, 9):
                for sy in (-2.2, 2.2):
                    au_ring(d, cx + sx, cy + sy, 17, 9)
        elif st == 'contactor':
            silk_rect(d, cx, cy, w + 0.8, h + 0.8)
            for yy in (-12.5, -47.5):
                dotted(d, 'au_d52', Z_AU, GOLD, 52, 14, -67, -25, yy, SHADOW)
                dotted(d, 'hole_d26', Z_HOLE, DARK, 26, 14, -67, -25, yy)
            for yy in (-26, -34):
                au_ring(d, cx - 27, yy, 24, 13)
            silk_tri(d, cx - w / 2 - 1.8, -12.5, 1.6, 'right')
        elif st == 'relay':
            silk_rect(d, cx, cy, w + 0.8, h + 0.8)
            for sx in (-3, 3):
                au_ring(d, cx + sx, cy + 9, 24, 13)
            for sx in (-5, 0, 5):
                au_ring(d, cx + sx, cy - 8.5, 24, 13)
            silk_dot(d, cx - w / 2 - 1.4, cy + h / 2 + 0.4, 12)
        elif st == 'psumod':
            silk_rect(d, cx, cy, w + 0.8, h + 0.8)
            for (x, y) in ((47, 26.5), (53, 26), (84, 26), (90, 26)):
                au_ring(d, x, y, 30, 16)
            silk_dot(d, cx - w / 2 - 1.4, cy + h / 2 - 0.4, 12)
        elif st == 'elco':
            d.L('silk', Z_SILK, width=3, color=SILK)
            d.circle('silk', cx, cy, w / 2 + 0.5)
            d.circle('silk', cx, cy, w / 2 - 1.2)
            for sx in (-5, 5):
                au_ring(d, cx + sx, cy, 32, 18)
            silk_line(d, [(cx - 13, cy + 8.2), (cx - 13, cy + 10.2)])
            silk_line(d, [(cx - 14, cy + 9.2), (cx - 12, cy + 9.2)])
            silk_fill_poly(d, [(cx - 1.2, cy + 11.3), (cx + 1.2, cy + 11.3), (cx + 1.2, cy - 11.3), (cx - 1.2, cy - 11.3)]) if False else None
        elif st == 'varistor':
            d.L('silk', Z_SILK, width=3, color=SILK)
            rr_ = (w / 2 + 0.3) * d.k            # circle with a gap at the bottom where the RV1 caption sits
            d.poly('silk', [[d.X(cx) + rr_ * math.cos(math.radians(a)), d.Y(cy) + rr_ * math.sin(math.radians(a))] for a in [105 + 330 * i / 48 for i in range(49)]])
            for sy in (-4.5, 4.5):
                au_ring(d, cx, cy + sy, 28, 15)
        elif st == 'hdr_w' and cid == 'J2':
            for yy in (cy + 1.27, cy - 1.27):
                dotted(d, 'au_d18', Z_AU, GOLD, 18, 2.54, cx - 17.78, cx + 17.78, yy, SHADOW)
                dotted(d, 'hole_d10', Z_HOLE, DARK, 10, 2.54, cx - 17.78, cx + 17.78, yy)
            silk_rect(d, cx, cy, w + 0.8, h + 0.8)
            silk_tri(d, cx - w / 2 - 1.4, cy - 1.27, 1.4, 'right')
        elif st == 'led':
            for s in (-1, 1):
                au_rect(d, cx + s * 1.9, cy, 1.5, 2.2)
            silk_rect(d, cx, cy, w + 0.8, h + 0.8)
            silk_line(d, [(cx + 0.9, cy - 1.0), (cx + 0.9, cy + 1.0)])
    for r in rows:
        if r['kind'] == 'smd':
            smd_fp(d, r['p'][0], r['p'][1], int(r['p'][4]))
        elif r['kind'] == 'hole':
            au_ring(d, r['p'][0], r['p'][1], 60, int(r['p'][2] * 10))
    # K1 output pads, vias and the L3 via hop
    for (x, y) in ((-68.5, -56.5), (-63, -56.5), (-28.8, -56.5), (-23.5, -56.5)):
        au_ring(d, x, y, 34, 16)
    for (x, y) in ((-38.5, 30), (-31.5, 30)):
        au_ring(d, x, y, 46, 22)
    for (x, y) in ((2.5, 30), (2.5, 10), (2.5, -12), (-3.5, 30), (-3.5, 26), (-80, -67.5), (-60, -67.5), (-40, -67.5),
                   (-20, -67.5), (0, -67.5), (20, -67.5), (40, -67.5), (60, -67.5), (80, -67.5), (24, 19), (44, 10)):
        au_ring(d, x, y, 15, 6)
    # warning block: yellow triangle, black border, bolt, yellow strip with text
    wx, wy, ww, wh = warn
    ax, ay = d.X(wx), d.Y(wy + wh / 2 - 1.5)          # apex
    by_ = d.Y(wy + wh / 2 - 24.5)                      # base y
    hwid = 12.5 * d.k
    tri = [(ax, ay), (ax + hwid, by_), (ax - hwid, by_)]
    d.L('warn_yel', Z_DECOR, fill='#f2c200')
    d.poly('warn_yel', tri, True)
    d.rectpx('warn_yel', d.X(wx - 16.5), d.Y(wy - 9.2), d.X(wx + 16.5), d.Y(wy - 16.2))
    d.L('warn_blk', Z_DECOR + 1, width=13, color='#111111')
    d.poly('warn_blk', [(ax, ay + 7), (ax + hwid - 11, by_ - 5), (ax - hwid + 11, by_ - 5)], True)
    d.L('warn_blk_edge', Z_DECOR + 1, width=9, color='#111111')
    d.poly('warn_blk_edge', [list(p) for p in tri], True)
    d.L('warn_blk2', Z_DECOR + 1, width=5, color='#111111')
    d.rectpx('warn_blk2', d.X(wx - 16.5), d.Y(wy - 9.2), d.X(wx + 16.5), d.Y(wy - 16.2))
    d.L('warn_bolt', Z_DECOR + 2, fill='#111111')
    d.poly('warn_bolt', [d.P(p) for p in [(wx + 1.8, wy + 8.4), (wx - 3.2, wy - 0.8), (wx - 0.3, wy - 0.8), (wx - 2.4, wy - 7.4), (wx + 3.6, wy + 2.4), (wx + 0.7, wy + 2.4), (wx + 3.4, wy + 8.4)]], True)
    # decor: logo + serial
    d.L('silk', Z_SILK, width=3, color=SILK)
    d.circle('silk', 28, -58, 3.4)
    silk_fill_poly(d, [(29.0, -55.4), (26.4, -58.4), (27.9, -58.4), (27.2, -60.6), (29.8, -57.4), (28.3, -57.4)])
    silk_rect(d, 38, -58.5, 7, 7) if False else None
    d.flush()

    # ------------------------------- text ---------------------------------------------------
    for (t, x, y, s, a) in labels:
        if t.startswith('VPB-22'):
            d.text(t, d.X(x), d.Y(y), s * 10, a, style='Bold', tracking=60)
        else:
            d.text(t, d.X(x), d.Y(y), s * 10, a)
    d.text('DANGER 400 VAC', d.X(wx), d.Y(wy - 12.7), 30, 'center', color='#111111', style='Bold', tracking=40)
    d.text('Made in NL', d.X(33), d.Y(-56.5), 22, 'left')
    d.text('VPB-22 rev B 2024-09', d.X(33), d.Y(-61.5), 18, 'left')
    lint(d, labels + [('DANGER 400 VAC', wx, wy - 12.7, 3.0, 'center')],
         [(l, pts, {'sig': 0.15, 'hv': 1.6, 'hv2': 1.2, 'pe': 1.25}[l]) for l, pts in traces])
    return d



# =========================== FRONT COVER DECAL =====================================
def arc_pts(cx, cy, r, a0, a1, n=14):
    return [[cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy - r * math.sin(math.radians(a0 + (a1 - a0) * i / n))] for i in range(n + 1)]


def build_decal(skip):
    d = Doc('decal', 1024, 1584, 4)
    TEAL, GRAPH, GREY = '#00a6c8', '#2a2f36', '#6b7580'
    px = lambda wx, wy: ((wx + 128) * 4, (1448 - wy) * 4)          # world mm -> decal px
    sx, sy = px(0, 1118)                                             # socket centre (512,1320)
    rx, ry = px(78, 1250)                                            # RFID centre (824,792)
    # ---- subtle design lines (never inside r=204px of the socket hole, never over text / LED slot) ----
    for nm, r, w, op in (('ring_a', 210, 4, 0.30), ('ring_b', 240, 3, 0.14), ('ring_c', 276, 3, 0.09)):
        d.L(nm, Z_TRACE, width=w, color=GRAPH, opacity=op)
        d.poly(nm, [[sx + r * math.cos(2 * math.pi * i / 90), sy + r * math.sin(2 * math.pi * i / 90)] for i in range(91)])
    for nm, dy, op in (('chev_a', 0, 0.12), ('chev_b', 30, 0.08), ('chev_c', 60, 0.05)):
        d.L(nm, Z_TRACE, width=3, color=GRAPH, opacity=op)
        d.poly(nm, [[212, 1100 + dy], [512, 950 + dy], [812, 1100 + dy]])
    d.L('diag_grey', Z_TRACE, width=3, color=GRAPH, opacity=0.10)
    d.poly('diag_grey', [[0, 980], [324, 1584]])
    d.poly('diag_grey', [[1024, 980], [700, 1584]])
    d.L('diag_teal', Z_TRACE, width=3, color=TEAL, opacity=0.75)
    d.poly('diag_teal', [[28, 980], [352, 1584]])
    d.poly('diag_teal', [[996, 980], [672, 1584]])
    d.L('base_teal', Z_TRACE, width=3, color=TEAL, opacity=0.55)
    d.poly('base_teal', [[150, 1530], [874, 1530]])
    # ---- accent under the wordmark: teal bar broken by a lightning bolt ----
    d.L('bar_teal', Z_DECOR, fill=TEAL)
    d.rectpx('bar_teal', 372, 246, 478, 254)
    d.rectpx('bar_teal', 546, 246, 652, 254)
    d.poly('bar_teal', [[520, 226], [498, 254], [511, 254], [504, 278], [528, 246], [515, 246], [522, 226]], True)
    # ---- RFID / contactless symbol in a thin ring ----
    d.L('rfid_ring', Z_DECOR, width=4, color=GREY, opacity=0.75)
    d.poly('rfid_ring', [[rx + 72 * math.cos(2 * math.pi * i / 72), ry + 72 * math.sin(2 * math.pi * i / 72)] for i in range(73)])
    d.L('rfid_arcs', Z_DECOR, width=7, color=TEAL)
    for r_ in (14, 30, 46, 62):
        d.poly('rfid_arcs', arc_pts(rx - 32, ry, r_, -42, 42))
    d.L('rfid_dot', Z_DECOR, width=14, color=TEAL)
    d.layers['rfid_dot']['items'].append(('dot', [rx - 32, ry]))
    d.flush()
    # ---- text (centre alignment compensated for the trailing tracking) ----
    d.cmd("type.create", x=523, y=216, text="VOLTARIS", font="Exo 2", fontStyle="ExtraBold", size=126, color=GRAPH, align="center", tracking=150, name="wordmark")
    d.cmd("type.create", x=514, y=320, text="HomeCharge AC22", font="Exo 2", fontStyle="Medium", size=45, color=GREY, align="center", tracking=100, name="product")
    d.cmd("type.create", x=rx + 5, y=898, text="RFID", font="Exo 2", fontStyle="Medium", size=25, color=GREY, align="center", tracking=400, name="rfid caption")
    d.cmd("layer.setProps", opacity=0.6)
    return d



# =========================== RATING PLATE ===========================================
def rrect_pts(x0, y0, x1, y1, r, n=8):
    pts = []
    for (cx, cy, a0) in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append([cx + r * math.cos(a), cy + r * math.sin(a)])
    pts.append(pts[0])
    return pts


def build_plate(skip):
    d = Doc('plate', 1344, 896, 16)
    INK, MUTE, TEAL = '#14161a', '#5f656c', '#00a6c8'
    # paper with a faint diagonal gradient, then the dark inset border
    d.cmd("layer.new.layer", name="paper")
    d.cmd("paint.gradient", **{"from": [0, 0], "to": [1344, 896], "colors": ["#f6f7f4", "#e8e9e3"], "style": "linear", "dither": False})
    d.L('border', Z_TRACE, width=5, color='#2b2e33')
    d.poly('border', rrect_pts(10, 10, 1334, 886, 26))
    d.L('border_in', Z_TRACE, width=2, color='#2b2e33', opacity=0.5)
    d.poly('border_in', rrect_pts(24, 24, 1320, 872, 16))
    # dividers
    d.L('rules', Z_TRACE, width=3, color='#2b2e33', opacity=0.8)
    d.poly('rules', [[56, 226], [1288, 226]])
    d.poly('rules', [[56, 652], [1288, 652]])
    # lightning bolt next to the wordmark
    d.L('bolt', Z_DECOR, fill=TEAL)
    d.poly('bolt', [[96, 58], [60, 112], [80, 112], [66, 148], [104, 92], [84, 92], [100, 58], [96, 58]], True)
    # IP box
    d.L('ip_box', Z_DECOR, width=5, color=INK)
    d.poly('ip_box', rrect_pts(56, 528, 252, 624, 16))
    # CE mark: ring segment C + E from bars
    d.L('ce', Z_DECOR, fill=INK)
    cx_, cy_, ro, ri = 122, 756, 64, 42
    outer = [[cx_ + ro * math.cos(math.radians(a)), cy_ - ro * math.sin(math.radians(a))] for a in [48 + (312 - 48) * i / 40 for i in range(41)]]
    inner = [[cx_ + ri * math.cos(math.radians(a)), cy_ - ri * math.sin(math.radians(a))] for a in [312 - (312 - 48) * i / 40 for i in range(41)]]
    d.poly('ce', outer + inner, True)
    d.rectpx('ce', 192, 694, 210, 818)
    d.rectpx('ce', 192, 694, 256, 712)
    d.rectpx('ce', 192, 746, 246, 764)
    d.rectpx('ce', 192, 800, 256, 818)
    # WEEE crossed-out wheelie bin
    d.L('weee', Z_DECOR, fill=INK)
    d.rectpx('weee', 1176, 700, 1244, 712)
    d.rectpx('weee', 1198, 692, 1222, 700)
    d.poly('weee', [[1182, 718], [1238, 718], [1232, 790], [1188, 790]], True)
    d.rectpx('weee', 1160, 832, 1262, 846)
    d.L('weee_w', Z_DECOR, width=16, color=INK)
    d.layers['weee_w']['items'].append(('dot', [1196, 800]))
    d.layers['weee_w']['items'].append(('dot', [1226, 800]))
    d.L('weee_x', Z_DECOR + 1, width=9, color=INK)
    d.poly('weee_x', [[1156, 686], [1266, 818]])
    d.poly('weee_x', [[1266, 686], [1156, 818]])
    # 2D code (top right, dot-matrix style: runs of dots) and linear barcode (right of the S/N)
    rng = random.Random(4217)
    n, cell, x0, y0 = 13, 10, 1158, 52
    g = [[rng.random() < 0.5 for _ in range(n)] for _ in range(n)]
    for i in range(n):
        g[n - 1][i] = True        # solid L finder
        g[i][0] = True
        g[0][i] = (i % 2 == 0)    # alternating clock tracks
        g[i][n - 1] = (i % 2 == 0)
    d.L('code2d', Z_DECOR, width=8, color=INK, spacing=cell / 8.0)
    for j in range(n):
        i = 0
        while i < n:
            if g[j][i]:
                k = i
                while k + 1 < n and g[j][k + 1]:
                    k += 1
                yy = y0 + j * cell + cell / 2
                d.row('code2d', (x0 + i * cell + cell / 2, yy), (x0 + k * cell + cell / 2 + 1, yy))
                i = k + 1
            else:
                i += 1
    d.L('code1d', Z_DECOR, fill=INK)
    x = 930
    rng2 = random.Random(22)
    while x < 1286:
        w = rng2.choice([3, 3, 5, 8, 11])
        if x + w > 1288:
            break
        d.rectpx('code1d', x, 336, x + w, 412)
        x += w + rng2.choice([3, 5, 5, 8])
    d.flush()
    # ---- text -------------------------------------------------------------------------------
    d.cmd("type.create", x=116, y=128, text="VOLTARIS", font="Exo 2", fontStyle="ExtraBold", size=96, color=INK, align="left", tracking=120, name="VOLTARIS")
    d.cmd("type.create", x=56, y=198, text="Voltaris HomeCharge AC22", font=FONT, fontStyle="Medium", size=60, color=INK, align="left", name="Voltaris HomeCharge AC22")
    for (txt, base, pre) in (("Model VLT-AC22-3P", 312, 5), ("S/N VLT22-2024-004217", 400, 3)):
        d.cmd("type.create", x=56, y=base, text=txt, font=FONT, fontStyle="Bold", size=80, color=INK, align="left", name=txt)
        d.cmd("type.setStyle", range=[0, pre], fontStyle="Medium", color=MUTE)
    d.cmd("type.create", x=56, y=484, text="230/400 V AC 3~ 50 Hz", font=FONT, fontStyle="Medium", size=66, color=INK, align="left", name="230/400 V AC 3~ 50 Hz")
    d.cmd("type.create", x=770, y=486, text="32 A", font=FONT, fontStyle="Bold", size=88, color=INK, align="left", name="32 A")
    d.cmd("type.create", x=1004, y=486, text="22 kW", font=FONT, fontStyle="Bold", size=88, color=INK, align="left", name="22 kW")
    d.cmd("type.create", x=154, y=602, text="IP54", font=FONT, fontStyle="Bold", size=80, color=INK, align="center", name="IP54")
    d.cmd("type.create", x=292, y=738, text="Type 2 / IEC 62196-2 / Mode 3", font=FONT, fontStyle="Medium", size=60, color=INK, align="left", name="Type 2 / IEC 62196-2 / Mode 3")
    d.cmd("type.create", x=292, y=816, text="Made in NL", font=FONT, fontStyle="Medium", size=60, color=INK, align="left", name="Made in NL")
    return d


if __name__ == '__main__':
    which = sys.argv[1]
    cb = int(sys.argv[2]) if len(sys.argv) > 2 else 9000
    skip = tuple(sys.argv[3].split(',')) if len(sys.argv) > 3 else ()
    skip_layer_id = int(sys.argv[4]) if len(sys.argv) > 4 else 0
    doc = {'ctrl': build_ctrl, 'power': build_power, 'decal': build_decal, 'plate': build_plate}[which](skip)
    doc.write(cb)
