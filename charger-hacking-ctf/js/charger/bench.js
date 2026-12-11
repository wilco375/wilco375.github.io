// Workbench rules for the Professional mode, kept free of DOM so hints and tests can use them.
//  - The player wires the USB-UART adapter to header J4 by hand.
//  - The bench power supply is adjustable; J7 ("5V IN") only accepts 4.5–5.5 V.

export const ADAPTER_PINS = ['3V3', 'TXD', 'RXD', 'GND'];  // order on the adapter's header
export const BOARD_PINS = ['GND', 'TX', 'RX', '3V3'];      // order on J4, as printed on the board

export const PSU_MIN = 4.5;   // below this the board does not start (brown-out)
export const PSU_MAX = 5.5;   // above this the board does not like it at all
export const PSU_RANGE = [0, 30];

// wires: { [adapterPin]: boardPin }. Old saves stored 'straight' / 'crossed'.
export function normaliseWiring(w) {
  if (w === 'crossed') return { GND: 'GND', TXD: 'RX', RXD: 'TX' };
  if (w === 'straight') return { GND: 'GND', TXD: 'TX', RXD: 'RX' };
  return w && typeof w === 'object' ? { ...w } : {};
}

// rx: can the laptop read the board? tx: does the board hear the keyboard?
// 'ok' | 'noise' (signal wire but no common ground) | 'none'.
export function analyseWiring(wires) {
  const w = normaliseWiring(wires);
  const gnd = w.GND === 'GND';
  const quality = (connected) => (!connected ? 'none' : gnd ? 'ok' : 'noise');
  return {
    gnd,
    rx: quality(w.RXD === 'TX'),     // board transmits → adapter receives
    tx: quality(w.TXD === 'RX'),     // adapter transmits → board receives
    short: w['3V3'] === 'GND' || w.GND === '3V3',
    count: Object.keys(w).length,
  };
}

export function wiringSummary(wires) {
  const w = normaliseWiring(wires);
  return ADAPTER_PINS.filter((p) => w[p]).map((p) => `${p}→${w[p]}`).join(' ');
}

export const clampVolts = (v) => Math.round(Math.min(PSU_RANGE[1], Math.max(PSU_RANGE[0], Number(v) || 0)) * 10) / 10;

// Does the extracted board actually run on the bench supply?
export function boardRuns(charger) {
  const v = charger.volts ?? 5;
  return !!charger.psu && v >= PSU_MIN && v <= PSU_MAX;
}
