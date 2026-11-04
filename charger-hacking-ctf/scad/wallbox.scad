// Wallbox: back shell, front cover (+decal, LED bar), Type 2 socket, glands,
// hinges, standoffs, type plate.   World coordinates unless noted.

SOCKET_PINS = [          // [x, y, hole diameter] relative to the socket centre
  [-18,  9, 10],         // L1
  [  0, 16, 10],         // L2
  [ 18,  9, 10],         // L3
  [-12,-11, 10],         // N
  [ 12,-11, 10],         // PE
  [ -6,  1, 6.5],        // CP
  [  6,  1, 6.5]         // PP
];

// --------------------------------------------------------------- shell ------
module shell() {
  difference() {
    hull() {   // outer, 6 mm chamfer on the back edge
      translate([0, BOX_CY, 6]) linear_extrude(SHELL_D - 6) rrect2d(BOX_W, BOX_H, 14);
      translate([0, BOX_CY, 0]) linear_extrude(0.01) rrect2d(BOX_W - 12, BOX_H - 12, 8);
    }
    translate([0, BOX_CY, 6]) linear_extrude(SHELL_D) rrect2d(BOX_W - 12, BOX_H - 12, 8);
  }
}

module hinge() {          // two hinge knuckles on the left seam
  for (y = [BOX_CY - 150, BOX_CY + 150])
    translate([-127, y - 15, SHELL_D]) rotate([-90, 0, 0]) cylinder(d = 10, h = 30, $fn = 20);
}

module glands() {
  // mains conduit gland, left wall (axis -x)
  translate([-130, 1336, 55]) rotate([0, -90, 0]) { cylinder(d = 32, h = 5, $fn = 6); cylinder(d = 24, h = 14, $fn = 28); }
  // matching boss on the DIN enclosure's right wall (axis +x)
  translate([-300, 1336, 52]) rotate([0, 90, 0]) { cylinder(d = 32, h = 5, $fn = 6); cylinder(d = 24, h = 10, $fn = 28); }
  // network cable gland, bottom wall (axis -y)
  translate([70, 1050, 48]) rotate([90, 0, 0]) { cylinder(d = 20, h = 4, $fn = 6); cylinder(d = 15, h = 8, $fn = 24); }
}

module standoffs_ctrl() {
  for (h = CB_HOLES) {
    x = CTRL_PIV[0] + h[0];
    y = CTRL_PIV[1] + h[1];
    // stacked: standoffs over the power PCB stand on it, the others on the back wall
    on_pwr = abs(x - PWR_PIV[0]) < PB_W / 2 && abs(y - PWR_PIV[1]) < PB_H / 2;
    z0 = on_pwr ? PWR_PIV[2] + PB_T : 6;
    translate([x, y, z0]) cylinder(d = 6, h = CTRL_PIV[2] - z0, $fn = 6);
  }
}
module standoffs_pwr() {
  for (h = PB_HOLES)
    translate([PWR_PIV[0] + h[0], PWR_PIV[1] + h[1], 6]) cylinder(d = 7, h = PWR_PIV[2] - 6, $fn = 16);
}

// --------------------------------------------------------------- socket -----
module socket_body() {
  translate([SOCKET_C[0], SOCKET_C[1], 0]) difference() {
    translate([0, 0, 6]) linear_extrude(127) dshape(44, 34);
    translate([0, 0, 100]) linear_extrude(40) dshape(38, 29);                 // cavity
    for (c = SOCKET_PINS) translate([c[0], c[1], 86]) cylinder(d = c[2], h = 20, $fn = 20);   // contact wells
  }
}
module socket_trim() {
  translate([SOCKET_C[0], SOCKET_C[1], 130]) linear_extrude(5)
    difference() { circle(r = 48.5, $fn = 64); dshape(38, 29); }
}
module socket_contacts() {
  translate([SOCKET_C[0], SOCKET_C[1], 0])
    for (c = SOCKET_PINS) translate([c[0], c[1], 88]) cylinder(d = c[2] - 2.4, h = 7, $fn = 16);
}

// ---------------------------------------------------------- type plate ------
module type_plate() {      // sticker on the right-hand side wall
  translate([BOX_X1, TP_Y0, TP_Z0]) cube([0.5, TP_H, TP_W]);
}

// --------------------------------------------------------------- cover ------
// local frame: origin on the hinge axis (x = -130, y = 1250, z = 96)
module cover() {
  translate([130, 0, 0]) difference() {
    hull() {
      linear_extrude(COVER_D - 3) rrect2d(BOX_W, BOX_H, 14);
      translate([0, 0, COVER_D - 1]) linear_extrude(1) rrect2d(BOX_W - 4, BOX_H - 4, 12);
    }
    translate([0, 0, -1]) linear_extrude(COVER_D - 3 + 1) rrect2d(BOX_W - 6, BOX_H - 6, 11);   // hollow, 3 mm walls
    translate([SOCKET_C[0], SOCKET_C[1] - BOX_CY, COVER_D - 6]) linear_extrude(10) circle(r = 50, $fn = 64);
    translate([LEDBAR_C[0], LEDBAR_C[1] - BOX_CY, COVER_D - 6]) linear_extrude(10) rrect2d(LEDBAR_W + 2, LEDBAR_H, 3.9);
  }
}

module cover_decal() {     // 0.5 mm overlay carrying front_decal.png
  translate([130, 0, COVER_D]) linear_extrude(0.5)
    difference() {
      rrect2d(DECAL_W, DECAL_H, 12);
      translate([SOCKET_C[0], SOCKET_C[1] - BOX_CY]) circle(r = 50, $fn = 64);
      translate([LEDBAR_C[0], LEDBAR_C[1] - BOX_CY]) rrect2d(LEDBAR_W + 2, LEDBAR_H, 3.9);
    }
}

module led_bar() {
  translate([130 + LEDBAR_C[0], LEDBAR_C[1] - BOX_CY, COVER_D - 1.6]) linear_extrude(1.5)
    rrect2d(LEDBAR_W, LEDBAR_H - 1.5, 3.2);
}
