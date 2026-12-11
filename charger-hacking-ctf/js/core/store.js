// Global game state with localStorage persistence.
// Mutate only through store.update(fn) so subscribers and persistence fire.

const KEY = 'obctf.state.v1';
const KEY_CLAUDE = 'obctf.claudeKey';

export function defaultState() {
  return {
    v: 1,
    lang: null,
    difficulty: 'standard',
    startedAt: null,
    finishedAt: null,
    hintsUsed: 0,
    revealed: {},
    shocks: 0,
    llm: { provider: 'webllm', claudeModel: 'claude-sonnet-5-5', localModel: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC' },
    goals: { domain: null, creds: null, login: null, admin: null, disable: null },
    charger: { mains: false, coverOpen: false, pcbExtracted: false, uart: false, psu: false, baud: 115200, wiring: null, volts: 5 },
    flags: { visitedSite: false, chatOpened: false, knowsAdmin: false, adminUuid: false, idor: false, triedLogin: false, pageDisabled: false, missedBoot: false, ubootPrompt: false, rootShell: false, sawPassword: false },
    browser: { cookies: [], chats: null, disabled: { all: false, ids: [] }, ownShutdown: false, tabs: [], activeTab: 0 },
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (s.v !== 1) return null;
    // Merge with defaults so older saves pick up new fields.
    const d = defaultState();
    const merged = {
      ...d, ...s,
      llm: { ...d.llm, ...s.llm },
      goals: { ...d.goals, ...s.goals },
      charger: { ...d.charger, ...s.charger },
      flags: { ...d.flags, ...s.flags },
      browser: { ...d.browser, ...s.browser },
    };
    // Opus is no longer offered for the chatbot; saves that picked it move to the default.
    if (merged.llm.claudeModel === 'claude-opus-5-5') merged.llm.claudeModel = d.llm.claudeModel;
    return merged;
  } catch {
    return null;
  }
}

let state = load() || defaultState();
const listeners = new Set();
let saveTimer = null;

function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable */ }
  }, 150);
}

export const store = {
  get state() { return state; },
  update(fn) {
    fn(state);
    persist();
    for (const l of [...listeners]) l(state);
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  reset() {
    const { lang, llm, difficulty } = state;
    state = defaultState();
    state.lang = lang;
    state.llm = llm;
    state.difficulty = difficulty; // preselected again on the next setup screen
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    persist();
    for (const l of [...listeners]) l(state);
  },
  hasSavedGame() {
    return !!state.startedAt && !state.finishedAt;
  },
};

// The Claude API key is kept out of the main state: session-only unless the player opts in.
export const claudeKey = {
  get() {
    try { return sessionStorage.getItem(KEY_CLAUDE) || localStorage.getItem(KEY_CLAUDE) || ''; } catch { return ''; }
  },
  set(key, remember) {
    try {
      sessionStorage.removeItem(KEY_CLAUDE);
      localStorage.removeItem(KEY_CLAUDE);
      if (!key) return;
      (remember ? localStorage : sessionStorage).setItem(KEY_CLAUDE, key);
    } catch { /* ignore */ }
  },
  remembered() {
    try { return !!localStorage.getItem(KEY_CLAUDE); } catch { return false; }
  },
};
