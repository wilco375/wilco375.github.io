import { store, claudeKey } from './core/store.js';
import { setLang } from './core/i18n.js';
import { showWelcome } from './ui/welcome.js';
import { mountApp } from './ui/app.js';
import { llm } from './llm/llm.js';

setLang(store.state.lang || ((navigator.language || '').toLowerCase().startsWith('nl') ? 'nl' : 'en'));

showWelcome(() => {
  const cfg = store.state.llm;
  llm.init({
    provider: cfg.provider,
    apiKey: claudeKey.get(),
    claudeModel: cfg.claudeModel,
    localModel: cfg.localModel,
  });
  mountApp();
});
