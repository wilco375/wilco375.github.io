// Difficulty modes. Standard is the original game; Quick and Professional switch individual
// mechanics on or off through the feature flags below. The mode is chosen on the setup screen and
// fixed for the rest of the run.
import { store } from '../core/store.js';

export const MODES = ['quick', 'standard', 'pro'];
export const DEFAULT_MODE = 'standard';

const GOALS = {
  quick: ['creds', 'login', 'admin', 'disable'],
  standard: ['domain', 'creds', 'login', 'admin', 'disable'],
  pro: ['domain', 'creds', 'login', 'admin', 'disable'],
};

// Debrief rows (end.v<n>.*) per mode; mode-specific wording comes from end.v<n>.<field>.<mode>.
const DEBRIEF = {
  quick: [2, 3, 4, 5, 7],
  standard: [1, 2, 3, 4, 5, 6, 7],
  pro: [1, 2, 8, 9, 5, 6, 7, 10],
};

const EQUIPMENT = {
  quick: ['eq.charger', 'eq.uart', 'eq.psu', 'eq.laptop'],
  standard: ['eq.charger', 'eq.tap', 'eq.uart', 'eq.psu', 'eq.laptop'],
  pro: ['eq.charger', 'eq.tap', 'eq.uart', 'eq.psu', 'eq.laptop'],
};

// Feature switches. Everything not listed behaves as in Standard.
const FEATURES = {
  quick: {
    noCapture: true,         // no network capture tab
    bootLeaksAll: true,      // provisioning block prints the server URL and the plain password
    uartLateReplay: true,    // connecting the UART late still shows the whole boot log
    botLeaksUuid: true,      // prompt injection reveals the admin's username and UUID
    headerSelectsAll: true,  // the table's header checkbox selects the whole fleet
  },
  standard: {},
  pro: {
    captureExpertOnly: true, // Wireshark view only, plus background noise and decoy hosts
    domainByVisit: true,     // clicking a packet doesn't count: visiting the CSMS does
    uartWiring: true,        // draw the jumper wires between the adapter and J4 by hand
    psuVoltage: true,        // adjustable bench supply; > 5.5 V upsets the board, < 4.5 V it never starts
    psuStartVolts: 12,       // ... and it starts at 12 V
    defaultBaud: 9600,       // picocom's own default
    quietBoot: true,         // no provisioning block; interrupt U-Boot instead
    rootShellPassword: true, // password only in /etc/chargerd/ocpp.conf
    noChatPopout: true,
    noSeededChat: true,      // the admin's chat history starts empty
    jsonSession: true,       // session cookie = unsigned base64(JSON) instead of the bare UUID
    devConsole: true,        // DevTools has a Console tab (sandboxed JS) for atob()/btoa()
    pageOnlyBulk: true,      // UI can only act on the visible page; the API accepts scope "all"
  },
};

export function getMode(s = store.state) {
  return MODES.includes(s?.difficulty) ? s.difficulty : DEFAULT_MODE;
}

export function feature(name, s = store.state) {
  return !!FEATURES[getMode(s)][name];
}

export function featureValue(name, fallback, s = store.state) {
  return FEATURES[getMode(s)][name] ?? fallback;
}

export function goalOrder(s = store.state) {
  return GOALS[getMode(s)];
}

export function debriefRows(s = store.state) {
  return DEBRIEF[getMode(s)];
}

export function equipment(s = store.state) {
  return EQUIPMENT[getMode(s)];
}

export function modeGoalCount(mode) {
  return GOALS[mode].length;
}
