// Small helper library. Keep booleans (CGAL) to a minimum: 2D operations
// (offset/difference/union in 2D) + linear_extrude/hull are fast in 2021.01.

FN = 32;          // default circle resolution
$fn = FN;

// rounded rectangle, centred, 2D
module rrect2d(w, h, r) {
  offset(r = r, $fn = 24) square([w - 2*r, h - 2*r], center = true);
}

// axis-aligned box, centred in x/y, sitting on z = z0 (size = [x, y, z])
module cbox(size, z0 = 0) {
  translate([-size[0]/2, -size[1]/2, z0]) cube(size);
}

// box from min corner
module bbox(p0, size) { translate(p0) cube(size); }

// box centred on c
module cen(c, size) { translate(c - size/2) cube(size); }

// cylinder along +z, centred in xy
module cyl(d, h, z0 = 0) { translate([0, 0, z0]) cylinder(d = d, h = h); }

// cylinder lying along x / y axes (base at the origin)
module cyl_x(d, h) { rotate([0, 90, 0]) cylinder(d = d, h = h); }
module cyl_y(d, h) { rotate([-90, 0, 0]) cylinder(d = d, h = h); }

// chamfered rounded slab: footprint w x h radius r, height d, front chamfer c
module chamfer_slab(w, h, r, d, c) {
  hull() {
    linear_extrude(d - c) rrect2d(w, h, r);
    translate([0, 0, d - c]) linear_extrude(c) rrect2d(w - 2*c, h - 2*c, max(r - c, 0.5));
  }
}

// Type 2 socket D-shape (circle with flat top), 2D, radius R, flat chord at y = flat
module dshape(R, flat) {
  intersection() {
    circle(r = R, $fn = 64);
    translate([-R - 1, -R - 1]) square([2*R + 2, R + 1 + flat]);
  }
}

// extrude a 2D child lying in the XZ plane (2D x -> world x, 2D y -> world -z),
// from y = 0 up to y = h
module on_xz(h) { rotate([-90, 0, 0]) linear_extrude(h) children(); }
