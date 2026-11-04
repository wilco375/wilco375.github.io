// ============================================================================
//  Operation Blackout - SHARED LAYOUT TABLE (single source of truth)
//
//  Units: millimetres.  World frame == three.js scene frame (x right, y up,
//  z towards the viewer, wall plane z = 0).  The GLB converter scales by 0.001.
//
//  This file is `include`d by charger.scad (geometry) and is also *echoed* to
//  build/layout.json (part = "layout") so that the texture work (PhotoCraft)
//  and scene3d.js use exactly the same numbers.
//
//  Board-local frames (control + power PCB):
//     origin = board centre, +x right, +y up (board "north"), +z = board top,
//     z = 0 is the board BOTTOM face.  Texture pixel mapping for the boards:
//         px = (x + W/2) * PX_PER_MM        py = (H/2 - y) * PX_PER_MM
// ============================================================================

BENCH_Y   = 901.5;      // top of the bench mat (items rest here)

// ---------------------------------------------------------------- wallbox ---
BOX_W = 260;  BOX_H = 400;  BOX_CY = 1250;
SHELL_D = 96;           // back shell depth  (z 0 .. 96)
COVER_D = 44;           // front cover depth (z 96 .. 140)
BOX_X0 = -BOX_W/2;  BOX_X1 = BOX_W/2;
BOX_Y0 = BOX_CY-BOX_H/2; BOX_Y1 = BOX_CY+BOX_H/2;

SOCKET_C   = [0, 1118];  // centre of the Type 2 socket (x, y)
LEDBAR_C   = [0, 1340];  // centre of the horizontal LED bar on the cover front
LEDBAR_W   = 120; LEDBAR_H = 8;

// ---------------------------------------------------------------- groups ----
// [name, pivot (world mm)].  All parts of a group share the pivot; the GLB node
// translation of every part in the group equals the pivot; vertices are
// stored relative to it.
COVER_PIV    = [-130, 1250, 96];       // vertical hinge axis (left edge of cover)
CTRL_PIV     = [42, 1290, 58];         // control PCB: board-bottom centre (installed, stacked over the power PCB)
PWR_PIV      = [-20, 1250, 12];        // power PCB:   board-bottom centre
BREAKER_PIV  = [-455, 1250, 63];       // lever pivot (rotates about x)
ADAPTER_PIV  = [150, BENCH_Y, 690];    // USB-UART adapter (board bottom centre)
PSU_PIV      = [265, BENCH_Y, 740];    // bench PSU (bottom centre)
LAPTOP_PIV   = [-300, BENCH_Y, 600];   // laptop (hinge line, bottom centre)
// where the control PCB lands on the bench (board bottom centre, lying flat)
BENCH_PCB_POS = [0, BENCH_Y, 740];

GROUPS = [
  ["world",        [0,0,0]],
  ["cover",        COVER_PIV],
  ["controlPcb",   CTRL_PIV],
  ["powerPcb",     PWR_PIV],
  ["breakerLever", BREAKER_PIV],
  ["uartAdapter",  ADAPTER_PIV],
  ["psu",          PSU_PIV],
  ["laptop",       LAPTOP_PIV]
];

// ------------------------------------------------------------ control PCB ---
CB_W = 160; CB_H = 110; CB_T = 1.6; CB_PX = 10;     // texture 1600 x 1100
CB_HOLES = [[-72,47],[72,47],[-72,-47],[72,-47]];   // mounting holes (d 3.2)
CB_HOLE_D = 3.2;

J4_X = 62;  J4_Y0 = 36;  J4_P = 5.08;               // 4-pin UART header column
J7_X = 62;  J7_Y0 = 8;                              // 2-pin 5V connector column
J4_HOUSING = [8, 4*5.08+0.6, 8.5];
J7_HOUSING = [8, 2*5.08+0.6, 8.5];
PIN_H = 9;                                          // pin length above housing
function j4_pin(i) = [J4_X, J4_Y0 - i*J4_P];
function j7_pin(i) = [J7_X, J7_Y0 - i*J7_P_];
J7_P_ = 5.08;

// [id, style, cx, cy, w, h, height]
CB_COMPS = [
  ["U1","bga",    -18,   6, 28, 28, 2.2],
  ["U2","bga",    -54,  10, 16, 22, 1.6],
  ["U3","bga",    -18, -28, 16, 18, 1.4],
  ["U4","qfn",     28, -20, 10, 10, 0.9],
  ["U5","qfn",     22,  30,  8,  8, 0.9],
  ["T1","soic",    32, -39, 14, 10, 5.5],
  ["Y1","xtal",   -42, -24, 11,  5, 3.5],
  ["L1","ind",     10,  30,  5,  5, 3.0],
  ["C1","elco",    40,  28,  8,  8, 11],
  ["J1","rj45",    52, -44, 16, 21, 13.5],
  ["J3","hdr_w",  -25, -50, 40,  6, 5.0],
  ["J4","hdr_k",   J4_X, J4_Y0 - 1.5*J4_P, J4_HOUSING[0], J4_HOUSING[1], J4_HOUSING[2]],
  ["J7","hdr_w",   J7_X, J7_Y0 - 0.5*J7_P_, J7_HOUSING[0], J7_HOUSING[1], J7_HOUSING[2]],
  ["LED1","led",  -70, -44, 5, 2.6, 1.4],
  ["LED2","led",  -70, -50, 5, 2.6, 1.4]
];
// small SMD passives [x, y, rot(0|90)]   (2.0 x 1.25 x 0.9)
CB_SMD = [
  [-36,16,0],[-36,12,0],[-36,8,0],[-36,4,0],[-36,0,0],
  [0,16,90],[0,10,90],[0,4,90],[0,-2,90],
  [-6,-10,0],[-30,-10,0],[8,-14,0],[16,-8,0],[16,-14,0],[20,-30,90],[28,-8,0],
  [-50,-8,0],[-58,-8,0],[-66,2,90],[-66,10,90],[-66,18,90],[-8,40,0],[-2,40,0],[4,40,0]
];

// text labels  [text, x, y, size_mm (cap-ish height), align]   (y = text centre)
CB_LABELS = [
  ["VOLTARIS VCB-200 REV C", -76,  50, 3.8, "left"],
  ["U1 i.MX6ULL",            -18,  23, 2.6, "center"],
  ["U2 DDR",                 -54,  24, 2.6, "center"],
  ["U3 eMMC",                -18, -39, 2.6, "center"],
  ["U4 PHY",                  28, -27, 2.2, "center"],
  ["Y1",                     -42, -29, 2.2, "center"],
  ["J4 UART",                J4_X, 42, 3.4, "center"],
  ["GND",    J4_X+6, J4_Y0 - 0*J4_P, 2.8, "left"],
  ["TX",     J4_X+6, J4_Y0 - 1*J4_P, 2.8, "left"],
  ["RX",     J4_X+6, J4_Y0 - 2*J4_P, 2.8, "left"],
  ["3V3",    J4_X+6, J4_Y0 - 3*J4_P, 2.8, "left"],
  ["J7 5V IN", J7_X, 15.5, 3.4, "center"],
  ["+",      J7_X+6, J7_Y0,           3.4, "left"],
  ["-",      J7_X+6, J7_Y0 - J7_P_,   3.4, "left"],
  ["LED1 PWR", -66, -44, 2.4, "left"],
  ["LED2 HB",  -66, -50, 2.4, "left"],
  ["J3 TO PWR BOARD", -1, -50, 2.2, "left"],
  ["RJ45 ETH",  52, -29, 2.6, "center"],
  ["C1", 40, 34.5, 2.0, "center"],
  ["L1", 10, 34.5, 2.0, "center"],
  ["U5", 22, 35,   2.0, "center"]
];

// ------------------------------------------------------------- power PCB ----
PB_W = 200; PB_H = 140; PB_T = 1.6; PB_PX = 10;     // texture 2000 x 1400
PB_HOLES = [[-93,63],[93,63],[-93,-63],[93,-63]];
PB_HOLE_D = 3.4;

TB_C = [-46, 50];  TB_PITCH = 16;  TB_BLOCK = [84, 22, 20];     // terminal block
TB_NAMES = ["L1","L2","L3","N","PE"];
function tb_x(i) = TB_C[0] + (i-2)*TB_PITCH;
CT_R_OUT = 14.5;  CT_R_MAJ = 10.5;  CT_R_MIN = 4.0;
CT_POS = [[-76,14],[-46,14],[-16,14]];                           // toroids stand on edge, axis = y
K1_C = [-46,-30];  K1_SIZE = [60, 34, 36];                       // contactor
PSUMOD_C = [68, 38]; PSUMOD_SIZE = [50, 30, 22];
BIGCAP_C = [68, -6]; BIGCAP_D = 22; BIGCAP_H = 32;

// [id, style, cx, cy, w, h, height]
PB_COMPS = [
  ["TB1","terminal", TB_C[0], TB_C[1], TB_BLOCK[0], TB_BLOCK[1], TB_BLOCK[2]],
  ["CT1","ct",  CT_POS[0][0], CT_POS[0][1], 29, 8, 29],
  ["CT2","ct",  CT_POS[1][0], CT_POS[1][1], 29, 8, 29],
  ["CT3","ct",  CT_POS[2][0], CT_POS[2][1], 29, 8, 29],
  ["K1","contactor", K1_C[0], K1_C[1], K1_SIZE[0], K1_SIZE[1], K1_SIZE[2]],
  ["K2","relay",  -6, -30, 16, 20, 15],
  ["K3","relay",  12, -30, 16, 20, 15],
  ["PSU","psumod", PSUMOD_C[0], PSUMOD_C[1], PSUMOD_SIZE[0], PSUMOD_SIZE[1], PSUMOD_SIZE[2]],
  ["C1","elco",  BIGCAP_C[0], BIGCAP_C[1], BIGCAP_D, BIGCAP_D, BIGCAP_H],
  ["RV1","varistor", 24, 8, 14, 14, 6],
  ["J2","hdr_w", 20, 63, 40, 6, 5],
  ["LED3","led", 70, 62, 5, 2.6, 1.4]
];
PB_SMD = [
  [30,20,0],[34,20,0],[38,20,0],[30,-4,90],[34,-12,90],[40,-6,0],[44,-14,0],[0,40,0],[6,40,0],[12,44,0],
  [-8,6,90],[-8,0,90],[2,6,0],[2,-4,0],[24,-14,90],[28,-24,0]
];

PB_LABELS = [
  ["VPB-22 REV B", -84, -62, 4.5, "left"],
  ["L1",  tb_x(0), 36, 3.6, "center"],
  ["L2",  tb_x(1), 36, 3.6, "center"],
  ["L3",  tb_x(2), 36, 3.6, "center"],
  ["N",   tb_x(3), 36, 3.6, "center"],
  ["PE",  tb_x(4), 36, 3.6, "center"],
  ["TB1 MAINS IN", TB_C[0], 66, 2.6, "center"],
  ["CT1", CT_POS[0][0], -3, 3.4, "center"],
  ["CT2", CT_POS[1][0], -3, 3.4, "center"],
  ["CT3", CT_POS[2][0], -3, 3.4, "center"],
  ["K1 CONTACTOR", K1_C[0], -53, 3.2, "center"],
  ["K2", -6, -44, 2.4, "center"],
  ["K3", 12, -44, 2.4, "center"],
  ["PSU", PSUMOD_C[0], 20, 4.0, "center"],
  ["230VAC > 12VDC", PSUMOD_C[0], 15.5, 2.0, "center"],
  ["C1 470u/450V", BIGCAP_C[0], -22.5, 2.2, "center"],
  ["RV1", 24, 0, 2.2, "center"],
  ["J2 TO CTRL BOARD", 20, 57.5, 2.2, "center"],
  ["MAINS", 74, 62, 2.4, "left"],
  ["LED3", 70, 58.5, 2.0, "center"]
];
// high-voltage warning block [cx, cy, w, h] : yellow triangle + "DANGER 400 VAC"
PB_WARN = [73, -48, 36, 34];

// ------------------------------------------------------------ cover decal ---
DECAL_W = 256; DECAL_H = 396; DECAL_PX = 4;          // texture 1024 x 1584
// decal plate covers cover-local x 2..258, y -198..198 ; world = pivot + local
// Items in world mm (x, y): the texture author converts with
//   px = (wx - (BOX_X0 + 2)) * 4        py = ((BOX_Y1 - 2) - wy) * 4
DECAL_ITEMS = [
  ["wordmark",   "VOLTARIS",         [0, 1405], 22],
  ["product",    "HomeCharge AC22",  [0, 1372], 8],
  ["led_bar",    "slot",             LEDBAR_C, 0],
  ["rfid",       "contactless area", [78, 1250], 36],
  ["socket_hole","circle",           SOCKET_C, 50]
];

// ------------------------------------------------------------- type plate ---
// sticker on the right-hand side wall (x = 130), z 9..93, y 1222..1278
TP_Z0 = 9; TP_Z1 = 93; TP_Y0 = 1222; TP_Y1 = 1278; TP_PX = 16;  // texture 1344 x 896
TP_W = TP_Z1 - TP_Z0; TP_H = TP_Y1 - TP_Y0;

// -------------------------------------------------------------- anchors -----
// [group, name, [x,y,z] in the group's local frame (mm)]
CB_PIN_Z = CB_T + J4_HOUSING[2] + PIN_H - 3;      // where jumper clips grab the pins
ANCHORS = [
  // control PCB
  for (i=[0:3]) ["controlPcb", str("J4.pin",i), [j4_pin(i)[0], j4_pin(i)[1], CB_PIN_Z]],
  for (i=[0:1]) ["controlPcb", str("J7.pin",i), [j7_pin(i)[0], j7_pin(i)[1], CB_PIN_Z]],
  ["controlPcb","J4.box",   [J4_X, J4_Y0-1.5*J4_P, 8], 28, 34, 22],
  ["controlPcb","J7.box",   [J7_X, J7_Y0-0.5*J7_P_, 8], 28, 22, 22],
  ["controlPcb","J3.ribbon",[-25,-52, 4]],
  ["controlPcb","ledPwr",   [-70,-44, 3.0]],
  ["controlPcb","ledHb",    [-70,-50, 3.0]],
  // power PCB
  for (i=[0:4]) ["powerPcb", str("TB1.",TB_NAMES[i]), [tb_x(i), TB_C[1]+TB_BLOCK[1]/2+0.5, 12]],
  for (i=[0:2]) ["powerPcb", str("CT",i+1), [CT_POS[i][0], CT_POS[i][1], PB_T+CT_R_OUT]],
  for (i=[0:3]) ["powerPcb", str("K1.in",i),  [K1_C[0]+(i-1.5)*14, K1_C[1]+12, PB_T+K1_SIZE[2]+1.6]],
  for (i=[0:3]) ["powerPcb", str("K1.out",i), [K1_C[0]+(i-1.5)*14, K1_C[1]-12, PB_T+K1_SIZE[2]+1.6]],
  ["powerPcb","J2.ribbon", [20, 66, 4]],
  ["powerPcb","led",       [70, 62, 3.0]],
  // world
  ["world","shell.conduitIn", [-144, 1336, 55]],
  ["world","shell.wireIn", [-124, 1336, 55]],
  ["world","dinbox.conduitOut", [-290, 1336, 52]],
  ["world","shell.netGland", [70, 1042, 48]],
  ["world","switch.port0", [276, 1038, 61]],
  ["world","socket.wire0", [-18, 1160, 24]],
  ["world","socket.wire1", [ -8, 1160, 24]],
  ["world","socket.wire2", [  2, 1160, 24]],
  ["world","socket.wire3", [ 12, 1160, 24]],
  ["world","socket.wire4", [ 22, 1160, 24]],
  // cover (local to hinge)
  ["cover","ledBar", [130, LEDBAR_C[1]-1250, COVER_D-0.5]],
  // bench tools
  for (i=[0:3]) ["uartAdapter", str("pin",i), [28, 11, -7.62 + i*5.08]],
  ["uartAdapter","usb.tip", [-50, 4, 0]],
  ["psu","jackRed",   [-27, 15, 84]],
  ["psu","jackBlack", [ -7, 15, 84]],
  ["laptop","usbPort",[165, 9, 70]]
];

// -------------------------------------------------------------- part list ---
// [name, group, material, creaseAngleDeg]  (crease angle: smoothing threshold)
PARTS = [
  // static wallbox
  ["shell",          "world", "shellDark",   35],
  ["hinge",          "world", "hingeDark",   40],
  ["glands",         "world", "glandDark",   40],
  ["standoffsCtrl",  "world", "brass",       40],
  ["standoffsPwr",   "world", "nylon",       40],
  ["socketBody",     "world", "socketBlack", 40],
  ["socketTrim",     "world", "socketTrim",  40],
  ["socketContacts", "world", "metalSilver", 40],
  ["typePlate",      "world", "typePlate",   10],
  // cover group
  ["cover",          "cover", "coverWhite",  30],
  ["coverDecal",     "cover", "decal",       10],
  ["ledBar",         "cover", "ledLens",     10],
  // control PCB group
  ["ctrlBoard",      "controlPcb", "pcbControl",  10],
  ["ctrlIc",         "controlPcb", "icBlack",     30],
  ["ctrlMetal",      "controlPcb", "metalSilver", 35],
  ["ctrlRj45Port",   "controlPcb", "portBlack",   10],
  ["ctrlSmd",        "controlPcb", "ceramic",     30],
  ["ctrlCap",        "controlPcb", "capBlue",     40],
  ["ctrlJ3",         "controlPcb", "whiteConn",   30],
  ["ctrlJ4Body",     "controlPcb", "blackPlastic",30],
  ["ctrlJ4Pins",     "controlPcb", "gold",        30],
  ["ctrlJ7Body",     "controlPcb", "whiteConn",   30],
  ["ctrlJ7Pins",     "controlPcb", "gold",        30],
  ["ctrlScrews",     "controlPcb", "metalSilver", 40],
  ["ctrlLedPwr",     "controlPcb", "ledGreen",    30],
  ["ctrlLedHb",      "controlPcb", "ledAmber",    30],
  // power PCB group
  ["pwrBoard",       "powerPcb", "pcbPower",    10],
  ["pwrTerminal",    "powerPcb", "terminalBlue",30],
  ["pwrMetal",       "powerPcb", "metalSilver", 35],
  ["pwrCt",          "powerPcb", "ctCoil",      45],
  ["pwrContactor",   "powerPcb", "contactor",   30],
  ["pwrRelays",      "powerPcb", "relayBlue",   30],
  ["pwrPsuMod",      "powerPcb", "psuModule",   30],
  ["pwrCap",         "powerPcb", "capBlue",     40],
  ["pwrSmall",       "powerPcb", "varistor",    40],
  ["pwrJ2",          "powerPcb", "whiteConn",   30],
  ["pwrSmd",         "powerPcb", "ceramic",     30],
  ["pwrLed",         "powerPcb", "ledRed",      30],
  // DIN breaker enclosure
  ["dinBox",         "world", "dinBoxGrey",  35],
  ["dinRail",        "world", "metalSilver", 40],
  ["breakerBody",    "world", "breakerGrey", 30],
  ["breakerAux",     "world", "breakerDark", 30],
  ["breakerAuxTog",  "world", "blackPlastic",30],
  ["breakerLever",   "breakerLever", "leverOrange", 40],
  // network tap
  ["netSwitch",      "world", "switchBody",  30],
  ["netPorts",       "world", "portBlack",   10],
  ["netLeds",        "world", "ledGreenStatic", 10],
  // bench + tools
  ["benchTop",       "world", "benchWood",   30],
  ["benchMat",       "world", "benchMat",    30],
  ["benchLegs",      "world", "steelDark",   30],
  ["adapterBoard",   "uartAdapter", "adapterPurple", 20],
  ["adapterChips",   "uartAdapter", "icBlack",       30],
  ["adapterMetal",   "uartAdapter", "metalSilver",   35],
  ["adapterPins",    "uartAdapter", "gold",          30],
  ["adapterHeader",  "uartAdapter", "blackPlastic",  30],
  ["psuBody",        "psu", "psuBox",        30],
  ["psuFace",        "psu", "psuFace",       30],
  ["psuDisplay",     "psu", "screenGlass",   10],
  ["psuKnob",        "psu", "metalSilver",   40],
  ["psuSwitch",      "psu", "blackPlastic",  30],
  ["psuJackRed",     "psu", "jackRed",       40],
  ["psuJackBlack",   "psu", "jackBlack",     40],
  ["laptopBase",     "laptop", "laptopAlu",   30],
  ["laptopKeys",     "laptop", "laptopBlack", 30],
  ["laptopLid",      "laptop", "laptopAlu",   30],
  ["laptopBezel",    "laptop", "laptopBlack", 30],
  ["laptopGlass",    "laptop", "screenGlass", 10]
];

// pickable-part mapping (informational, copied to the GLB asset extras)
PICK_MAP = [
  ["breaker",     ["breakerLever"]],
  ["cover",       ["cover","coverDecal","ledBar"]],
  ["controlPcb",  ["ctrlBoard","ctrlIc","ctrlMetal","ctrlRj45Port","ctrlSmd","ctrlCap","ctrlJ3","ctrlScrews"]],
  ["uartHeader",  ["ctrlJ4Body","ctrlJ4Pins"]],
  ["powerHeader", ["ctrlJ7Body","ctrlJ7Pins"]],
  ["uartAdapter", ["adapterBoard","adapterChips","adapterMetal","adapterPins","adapterHeader"]],
  ["psu",         ["psuBody","psuFace","psuDisplay","psuKnob","psuSwitch","psuJackRed","psuJackBlack"]],
  ["socket",      ["socketBody","socketTrim","socketContacts"]],
  ["powerPcb",    ["pwrBoard","pwrTerminal","pwrMetal","pwrCt","pwrContactor","pwrRelays","pwrPsuMod","pwrCap","pwrSmall","pwrJ2","pwrSmd","pwrLed"]]
];

// ---------------------------------------------------------- layout export ---
// `openscad -D 'part="layout"' ...` prints these ECHO lines; stl2glb.py turns
// them into build/layout.json.
module emit_layout() {
  echo("BOARD", "ctrl",  CB_W, CB_H, CB_T, CB_PX);
  echo("BOARD", "power", PB_W, PB_H, PB_T, PB_PX);
  echo("BOARD", "decal", DECAL_W, DECAL_H, 0, DECAL_PX);
  echo("BOARD", "typeplate", TP_W, TP_H, 0, TP_PX);
  for (h = CB_HOLES) echo("ROW", "ctrl", "hole", "mount", [h[0], h[1], CB_HOLE_D]);
  for (c = CB_COMPS) echo("ROW", "ctrl", "comp", c[0], [c[2], c[3], c[4], c[5], c[6]], c[1]);
  for (i = [0:3]) echo("ROW", "ctrl", "pin", str("J4.", i), [j4_pin(i)[0], j4_pin(i)[1]]);
  for (i = [0:1]) echo("ROW", "ctrl", "pin", str("J7.", i), [j7_pin(i)[0], j7_pin(i)[1]]);
  for (s = CB_SMD) echo("ROW", "ctrl", "smd", "smd", [s[0], s[1], 2.0, 1.25, s[2]]);
  for (l = CB_LABELS) echo("ROW", "ctrl", "label", l[0], [l[1], l[2], l[3]], l[4]);
  for (h = PB_HOLES) echo("ROW", "power", "hole", "mount", [h[0], h[1], PB_HOLE_D]);
  for (c = PB_COMPS) echo("ROW", "power", "comp", c[0], [c[2], c[3], c[4], c[5], c[6]], c[1]);
  for (i = [0:4]) echo("ROW", "power", "pin", str("TB1.", TB_NAMES[i]), [tb_x(i), TB_C[1]]);
  for (i = [0:2]) echo("ROW", "power", "ring", str("CT", i+1), [CT_POS[i][0], CT_POS[i][1], CT_R_OUT*2, 8]);
  for (s = PB_SMD) echo("ROW", "power", "smd", "smd", [s[0], s[1], 2.0, 1.25, s[2]]);
  for (l = PB_LABELS) echo("ROW", "power", "label", l[0], [l[1], l[2], l[3]], l[4]);
  echo("ROW", "power", "warn", "DANGER 400 VAC", PB_WARN);
  for (d = DECAL_ITEMS) echo("ROW", "decal", "item", d[0], [d[2][0], d[2][1], d[3]], d[1]);
  echo("ROW", "decal", "origin", "decal", [BOX_X0 + 2, BOX_Y1 - 2, DECAL_PX]);
  echo("ROW", "typeplate", "info", "size", [TP_W, TP_H, TP_PX]);
  for (g = GROUPS) echo("GROUP", g[0], g[1]);
  for (p = PARTS) echo("PART", p[0], p[1], p[2], p[3]);
  for (a = ANCHORS) echo("ANCHOR", a[0], a[1], [a[2][0], a[2][1], a[2][2]],
                         len(a) > 3 ? [a[3], a[4], a[5]] : [0,0,0]);
  for (m = PICK_MAP) echo("PICK", m[0], m[1]);
}
