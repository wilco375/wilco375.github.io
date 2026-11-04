// Control PCB (VCB-200 rev C) and power PCB (VPB-22 rev B).
// Local frames: origin = board centre, z = 0 board bottom, board top at z = T.

module board_plate(w, h, t, holes, hole_d) {
  linear_extrude(t) difference() {
    rrect2d(w, h, 3);
    for (p = holes) translate(p) circle(d = hole_d, $fn = 20);
  }
}

// a component box on top of the board given a [id,style,cx,cy,w,h,height] row
module comp_box(c, t, inset = 0) {
  translate([c[2] - c[4]/2 + inset, c[3] - c[5]/2 + inset, t]) cube([c[4] - 2*inset, c[5] - 2*inset, c[6]]);
}
function find_comp(table, id) = [for (c = table) if (c[0] == id) c][0];

module smd_passives(list, t) {
  for (s = list) translate([s[0], s[1], t]) rotate([0, 0, s[2]]) translate([-1, -0.625, 0]) cube([2, 1.25, 0.9]);
}

// ============================================================ control PCB ===
module ctrl_board()  { board_plate(CB_W, CB_H, CB_T, CB_HOLES, CB_HOLE_D); }

module ctrl_ic() {
  for (id = ["U1", "U2", "U3", "U4", "U5", "T1", "L1"]) comp_box(find_comp(CB_COMPS, id), CB_T);
}
module ctrl_metal() {
  comp_box(find_comp(CB_COMPS, "J1"), CB_T);              // RJ45 shell
  comp_box(find_comp(CB_COMPS, "Y1"), CB_T);              // crystal can
}
module ctrl_rj45_port() {
  c = find_comp(CB_COMPS, "J1");
  translate([c[2] - 6, c[3] - c[5]/2 - 0.35, CB_T + 3]) cube([12, 0.5, 7]);
}
module ctrl_smd() { smd_passives(CB_SMD, CB_T); }
module ctrl_cap() {
  c = find_comp(CB_COMPS, "C1");
  translate([c[2], c[3], CB_T]) cylinder(d = c[4], h = c[6], $fn = 28);
}
module ctrl_j3() { comp_box(find_comp(CB_COMPS, "J3"), CB_T); }

module ctrl_j4_body() { comp_box(find_comp(CB_COMPS, "J4"), CB_T); }
module ctrl_j4_pins() {
  for (i = [0:3]) translate([j4_pin(i)[0] - 0.6, j4_pin(i)[1] - 0.6, CB_T]) cube([1.2, 1.2, J4_HOUSING[2] + PIN_H]);
}
module ctrl_j7_body() { comp_box(find_comp(CB_COMPS, "J7"), CB_T); }
module ctrl_j7_pins() {
  for (i = [0:1]) translate([j7_pin(i)[0] - 0.6, j7_pin(i)[1] - 0.6, CB_T]) cube([1.2, 1.2, J7_HOUSING[2] + PIN_H]);
}
module ctrl_screws() {
  for (h = CB_HOLES) translate([h[0], h[1], CB_T]) cylinder(d = 4.4, h = 1.6, $fn = 16);
}
module ctrl_led(i) {
  c = find_comp(CB_COMPS, i == 0 ? "LED1" : "LED2");
  comp_box(c, CB_T);
}

// ============================================================ power PCB =====
module pwr_board()  { board_plate(PB_W, PB_H, PB_T, PB_HOLES, PB_HOLE_D); }

module pwr_terminal() {
  for (i = [0:4]) translate([tb_x(i) - TB_PITCH/2 + 0.3, TB_C[1] - TB_BLOCK[1]/2, PB_T]) cube([TB_PITCH - 0.6, TB_BLOCK[1], TB_BLOCK[2]]);
}
module pwr_metal() {
  // terminal screws
  for (i = [0:4]) {
    translate([tb_x(i), TB_C[1] - 2, PB_T + TB_BLOCK[2]]) {
      cylinder(d = 8, h = 1.4, $fn = 20);
      translate([-3.4, -0.6, 1.2]) cube([6.8, 1.2, 0.6]);
    }
  }
  // contactor screw terminals (top face)
  for (i = [0:3]) for (dy = [12, -12])
    translate([K1_C[0] + (i - 1.5)*14, K1_C[1] + dy, PB_T + K1_SIZE[2]]) cylinder(d = 7, h = 1.4, $fn = 16);
}
module pwr_ct() {
  for (p = CT_POS)
    translate([p[0], p[1], PB_T + CT_R_OUT]) rotate([90, 0, 0])
      rotate_extrude($fn = 40) translate([CT_R_MAJ, 0]) circle(r = CT_R_MIN, $fn = 16);
}
module pwr_contactor() {
  translate([K1_C[0] - K1_SIZE[0]/2, K1_C[1] - K1_SIZE[1]/2, PB_T]) {
    cube([K1_SIZE[0], K1_SIZE[1], K1_SIZE[2] - 6]);
    translate([6, 0, 0]) cube([K1_SIZE[0] - 12, K1_SIZE[1], K1_SIZE[2]]);
  }
}
module pwr_relays() { for (id = ["K2", "K3"]) comp_box(find_comp(PB_COMPS, id), PB_T); }
module pwr_psumod() { comp_box(find_comp(PB_COMPS, "PSU"), PB_T); }
module pwr_cap() { translate([BIGCAP_C[0], BIGCAP_C[1], PB_T]) cylinder(d = BIGCAP_D, h = BIGCAP_H, $fn = 40); }
module pwr_small() { c = find_comp(PB_COMPS, "RV1"); translate([c[2], c[3], PB_T]) cylinder(d = c[4], h = c[6], $fn = 28); }
module pwr_j2() { comp_box(find_comp(PB_COMPS, "J2"), PB_T); }
module pwr_smd() { smd_passives(PB_SMD, PB_T); }
module pwr_led() { comp_box(find_comp(PB_COMPS, "LED3"), PB_T); }
