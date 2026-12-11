// Translation lookup with {var} interpolation and live re-rendering of [data-i18n] nodes.
import en from '../i18n/en.js';
import nl from '../i18n/nl.js';

const dicts = { en, nl };
let lang = 'en';
const listeners = new Set();

export function getLang() { return lang; }

export function setLang(l) {
  if (!dicts[l]) l = 'en';
  lang = l;
  document.documentElement.lang = l;
  for (const fn of [...listeners]) fn(l);
}

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function t(key, vars) {
  let s = dicts[lang][key] ?? dicts.en[key];
  if (s == null) {
    console.warn('[i18n] missing', key);
    return key;
  }
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
  return s;
}

export function hasKey(key) {
  return dicts[lang][key] != null || dicts.en[key] != null;
}

// Mode-aware lookup: "<key>.<mode>" wins over "<key>" when it exists.
export function tm(key, mode, vars) {
  return t(hasKey(`${key}.${mode}`) ? `${key}.${mode}` : key, vars);
}

// Pick from an inline {en, nl} object.
export function tr(obj) {
  return obj?.[lang] ?? obj?.en ?? '';
}

export function applyI18n(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-html]')) el.innerHTML = t(el.dataset.i18nHtml);
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
}
