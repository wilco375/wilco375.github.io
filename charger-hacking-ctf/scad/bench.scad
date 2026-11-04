// DIN breaker enclosure, network tap, workbench and bench tools.

// ------------------------------------------------------ DIN enclosure ------
DIN_C = [-410, 1250];                      // centre (x, y)
DIN_W = 220; DIN_H = 280; DIN_D = 100;

module din_box() {
  difference() {
    translate([DIN_C[0], DIN_C[1], 0]) linear_extrude(DIN_D) rrect2d(DIN_W, DIN_H, 8);
    translate([DIN_C[0], DIN_C[1], 5]) linear_extrude(DIN_D) rrect2d(DIN_W - 10, DIN_H - 10, 5);
  }
}
module din_rail()  { translate([-505, 1232.5, 5]) cube([190, 35, 7.5]); }
module breaker_body() { translate([-495, 1195, 12.5]) cube([80, 110, 50.5]); }
module breaker_aux() {
  for (x0 = [-405, -377, -349]) translate([x0, 1205, 12.5]) cube([25, 90, 44]);
}
module breaker_aux_tog() {
  for (x0 = [-405, -377, -349]) translate([x0 + 7.5, 1254, 56]) cube([10, 16, 9]);
}
// lever: local frame = pivot (x = -455, y = 1250, z = 63); modelled horizontal,
// JS rotates it about x (-35 deg = ON/up, +35 deg = OFF/down)
module breaker_lever() {
  translate([-15, 0, 0]) rotate([0, 90, 0]) cylinder(d = 18, h = 30, $fn = 24);
  translate([-10, -5, 0]) cube([20, 10, 46]);
  translate([-14, -8, 40]) cube([28, 16, 20]);
}

// -------------------------------------------------------- network tap -------
module net_switch() { translate([250, 1020, 0]) cube([160, 42, 60]); }
module net_ports() {
  for (i = [0:4]) translate([276 + i*20 - 7.5, 1038 - 5.5, 59.5]) cube([15, 11, 1]);
}
module net_leds() {
  for (i = [0:4]) translate([276 + i*20 - 1.5, 1053, 59.6]) cube([3, 2, 0.8]);
}

// ----------------------------------------------------------- workbench ------
module bench_top()  { translate([-700, 860, 420]) cube([1400, 40, 680]); }
module bench_mat()  { translate([0, 900, 790]) rotate([-90, 0, 0]) linear_extrude(BENCH_Y - 900) rrect2d(1240, 560, 10); }
module bench_legs() {
  for (x = [-640, 640]) for (z = [455, 1065]) translate([x - 25, 0, z - 25]) cube([50, 860, 50]);
  for (z = [455, 1065]) translate([-665, 200, z - 15]) cube([1330, 30, 30]);
  for (x = [-640, 640]) translate([x - 15, 200, 455]) cube([30, 30, 610]);
}

// ------------------------------------------------------ USB-UART adapter ----
// local frame: origin = board bottom centre, y up
module adapter_board()  { rotate([-90, 0, 0]) linear_extrude(1.6) rrect2d(70, 26, 2.5); }
module adapter_chips() {
  translate([4, 1.6, -3]) cube([5, 0.9, 5]);
  translate([14, 1.6, 4]) cube([3, 0.9, 2]);
  translate([14, 1.6, -6]) cube([3, 0.9, 2]);
  translate([-10, 1.6, 5]) cube([3, 1.6, 2]);
}
module adapter_metal()  { translate([-47, 0.2, -6]) cube([14, 4.5, 12]); }       // USB-A shell
module adapter_header() { translate([28 - 2.5, 1.6, -10.4]) cube([5, 2.5, 20.8]); }
module adapter_pins()   {
  for (i = [0:3]) translate([28 - 0.6, 1.6, -7.62 + i*5.08 - 0.6]) cube([1.2, 11, 1.2]);
}

// --------------------------------------------------------- bench PSU --------
// local frame: origin = bottom centre, front face at z = +80
module psu_body() {
  translate([-60, 3, -80]) cube([120, 69, 160]);
  for (x = [-48, 48]) for (z = [-62, 62]) translate([x, 0, z]) cylinder(d = 14, h = 3.2, $fn = 20);
}
module psu_face()    { translate([-58, 5, 80]) cube([116, 65, 1]); }
module psu_display() { translate([-48, 42, 81]) cube([60, 20, 0.5]); }
module psu_knob()    { translate([36, 26, 81]) cylinder(d = 22, h = 12, $fn = 32); }
module psu_switch()  { translate([33, 46, 81]) cube([14, 10, 5]); }
module psu_jack(i) {
  x = i == 0 ? -27 : -7;
  translate([x, 15, 81]) { cylinder(d = 13, h = 3, $fn = 24); cylinder(d = 8, h = 7, $fn = 20); }
}

// ----------------------------------------------------------- laptop ---------
// local frame: origin = hinge line, bottom centre; base z 0..230 (user side = +z)
module lid_tf() { translate([0, 16, 3]) rotate([-15, 0, 0]) children(); }
module laptop_base() {
  rotate([-90, 0, 0]) linear_extrude(16) translate([0, -115]) rrect2d(330, 230, 10);
}
module laptop_keys() {
  translate([0, 16, 0]) on_xz(1.4) {
    for (r = [0:4]) for (c = [0:14]) translate([-133 + c*19, -(48 + r*19 + 8)]) square([16, 16], center = true);
    translate([0, -190]) square([100, 56], center = true);
  }
}
module laptop_lid()   { lid_tf() translate([-165, 0, 0]) cube([330, 215, 5]); }
module laptop_bezel() { lid_tf() translate([-165, 0, 5]) cube([330, 215, 2.2]); }
module laptop_glass() { lid_tf() translate([-155, 10, 7.2]) cube([310, 195, 0.4]); }
