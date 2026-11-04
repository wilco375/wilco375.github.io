// Chatbot provider facade: Claude API → local WebLLM model → scripted fallback.
import { claudeChat } from './claude.js';
import { createWebLLM } from './webllm.js';

export const LOCAL_MODELS = [
  { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', label: 'Qwen2.5 1.5B', sizeMB: 1000 },
  { id: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', label: 'Qwen2.5 0.5B', sizeMB: 400 },
  { id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 1B', sizeMB: 750 },
];

export const CLAUDE_MODELS = [
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
];

let gpuCheck = null;
export function detectWebGPU() {
  if (!gpuCheck) {
    gpuCheck = (async () => {
      try {
        if (!navigator.gpu) return false;
        return !!(await navigator.gpu.requestAdapter());
      } catch {
        return false;
      }
    })();
  }
  return gpuCheck;
}

const listeners = new Set();
let cfg = null;
let local = null;          // loaded WebLLM wrapper
let localReady = null;     // promise resolving to wrapper or null
let queue = Promise.resolve();

export const llm = {
  status: { provider: 'scripted', state: 'idle', progress: 0, message: '' },

  onStatus(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  init(config) {
    cfg = config;
    if (config.provider === 'claude' && config.apiKey) {
      setStatus({ provider: 'claude', state: 'ready', message: config.claudeModel });
      return;
    }
    setStatus({ provider: 'webllm', state: 'loading', progress: 0, message: '' });
    localReady = (async () => {
      if (!(await detectWebGPU())) {
        setStatus({ provider: 'scripted', state: 'ready', message: 'WebGPU unavailable' });
        return null;
      }
      try {
        local = await createWebLLM(config.localModel, (progress, text) => {
          setStatus({ provider: 'webllm', state: 'loading', progress, message: text });
        });
        setStatus({ provider: 'webllm', state: 'ready', progress: 1, message: config.localModel });
        return local;
      } catch (e) {
        console.error('[llm] WebLLM failed', e);
        setStatus({ provider: 'scripted', state: 'ready', message: `WebLLM: ${e.message || e}` });
        return null;
      }
    })();
  },

  // chat({system, messages:[{role, content}], onToken(delta, full), fallback() → string})
  // Requests are serialised: a small local model can only do one at a time.
  chat(req) {
    const run = queue.then(() => doChat(req));
    queue = run.catch(() => {});
    return run;
  },
};

function setStatus(patch) {
  llm.status = { ...llm.status, ...patch };
  for (const fn of [...listeners]) fn(llm.status);
}

async function doChat({ system, messages, onToken, fallback, onWaiting }) {
  const msgs = normalise(messages);
  if (llm.status.provider === 'claude') {
    try {
      return await claudeChat({ apiKey: cfg.apiKey, model: cfg.claudeModel, system, messages: msgs, onToken });
    } catch (e) {
      console.warn('[llm] Claude failed, using scripted reply', e);
      setStatus({ message: `Claude: ${e.message || e}`, state: 'error' });
      return emit(fallback(), onToken);
    }
  }
  if (llm.status.provider === 'webllm' || localReady) {
    if (llm.status.state === 'loading') onWaiting?.();
    const engine = await localReady;
    if (engine) {
      try {
        return await engine.chat([{ role: 'system', content: system }, ...msgs], onToken);
      } catch (e) {
        console.warn('[llm] WebLLM chat failed, using scripted reply', e);
        return emit(fallback(), onToken);
      }
    }
  }
  return emit(fallback(), onToken, true);
}

// Claude needs strictly alternating turns that start with the user.
function normalise(messages) {
  const out = [];
  for (const m of messages) {
    if (!m.content) continue;
    if (!out.length && m.role !== 'user') continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += `\n\n${m.content}`;
    else out.push({ role: m.role, content: m.content });
  }
  return out;
}

// Stream a canned reply word by word so it feels like the model.
async function emit(text, onToken, slow = false) {
  const parts = text.match(/\S+\s*/g) || [text];
  let full = '';
  for (const p of parts) {
    full += p;
    onToken?.(p, full);
    await new Promise((r) => setTimeout(r, slow ? 35 : 15));
  }
  return text;
}
