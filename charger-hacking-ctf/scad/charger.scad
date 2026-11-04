// ============================================================================
//  Operation Blackout - Voltaris HomeCharge AC22 lab scene (OpenSCAD 2021.01)
//
//  One STL per part, selected with  -D 'part="<name>"'.
//  Special values:  part="layout"  -> prints the shared layout table (ECHO)
//                   part="manifest"-> same, plus a tiny cube (so STL export works)
//  Build everything with tools/build_models.sh
//
//  Coordinates: mm, scene frame (x right, y up, z towards viewer, wall z = 0).
//  Each part is modelled relative to its group's pivot (see layout.scad).
// ============================================================================
include <layout.scad>
include <lib.scad>
include <wallbox.scad>
include <boards.scad>
include <bench.scad>

part = "manifest";

if (part == "layout" || part == "manifest") {
  emit_layout();
  cube(1);
}

// ---- wallbox (static, world coordinates) ----
if (part == "shell")          shell();
if (part == "hinge")          hinge();
if (part == "glands")         glands();
if (part == "standoffsCtrl")  standoffs_ctrl();
if (part == "standoffsPwr")   standoffs_pwr();
if (part == "socketBody")     socket_body();
if (part == "socketTrim")     socket_trim();
if (part == "socketContacts") socket_contacts();
if (part == "typePlate")      type_plate();
// ---- cover group (local frame: origin = hinge axis) ----
if (part == "cover")          cover();
if (part == "coverDecal")     cover_decal();
if (part == "ledBar")         led_bar();
// ---- control PCB (local frame: board bottom centre) ----
if (part == "ctrlBoard")      ctrl_board();
if (part == "ctrlIc")         ctrl_ic();
if (part == "ctrlMetal")      ctrl_metal();
if (part == "ctrlRj45Port")   ctrl_rj45_port();
if (part == "ctrlSmd")        ctrl_smd();
if (part == "ctrlCap")        ctrl_cap();
if (part == "ctrlJ3")         ctrl_j3();
if (part == "ctrlJ4Body")     ctrl_j4_body();
if (part == "ctrlJ4Pins")     ctrl_j4_pins();
if (part == "ctrlJ7Body")     ctrl_j7_body();
if (part == "ctrlJ7Pins")     ctrl_j7_pins();
if (part == "ctrlScrews")     ctrl_screws();
if (part == "ctrlLedPwr")     ctrl_led(0);
if (part == "ctrlLedHb")      ctrl_led(1);
// ---- power PCB (local frame: board bottom centre) ----
if (part == "pwrBoard")       pwr_board();
if (part == "pwrTerminal")    pwr_terminal();
if (part == "pwrMetal")       pwr_metal();
if (part == "pwrCt")          pwr_ct();
if (part == "pwrContactor")   pwr_contactor();
if (part == "pwrRelays")      pwr_relays();
if (part == "pwrPsuMod")      pwr_psumod();
if (part == "pwrCap")         pwr_cap();
if (part == "pwrSmall")       pwr_small();
if (part == "pwrJ2")          pwr_j2();
if (part == "pwrSmd")         pwr_smd();
if (part == "pwrLed")         pwr_led();
// ---- DIN breaker enclosure ----
if (part == "dinBox")         din_box();
if (part == "dinRail")        din_rail();
if (part == "breakerBody")    breaker_body();
if (part == "breakerAux")     breaker_aux();
if (part == "breakerAuxTog")  breaker_aux_tog();
if (part == "breakerLever")   breaker_lever();
// ---- network tap ----
if (part == "netSwitch")      net_switch();
if (part == "netPorts")       net_ports();
if (part == "netLeds")        net_leds();
// ---- bench + tools ----
if (part == "benchTop")       bench_top();
if (part == "benchMat")       bench_mat();
if (part == "benchLegs")      bench_legs();
if (part == "adapterBoard")   adapter_board();
if (part == "adapterChips")   adapter_chips();
if (part == "adapterMetal")   adapter_metal();
if (part == "adapterPins")    adapter_pins();
if (part == "adapterHeader")  adapter_header();
if (part == "psuBody")        psu_body();
if (part == "psuFace")        psu_face();
if (part == "psuDisplay")     psu_display();
if (part == "psuKnob")        psu_knob();
if (part == "psuSwitch")      psu_switch();
if (part == "psuJackRed")     psu_jack(0);
if (part == "psuJackBlack")   psu_jack(1);
if (part == "laptopBase")     laptop_base();
if (part == "laptopKeys")     laptop_keys();
if (part == "laptopLid")      laptop_lid();
if (part == "laptopBezel")    laptop_bezel();
if (part == "laptopGlass")    laptop_glass();
