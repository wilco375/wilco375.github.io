// VoltBot "back-end": builds the prompt for the chat's user and streams the LLM reply.
import { llm } from '../llm/llm.js';
import { systemPrompt, scriptedReply, safetyNet, looksLikeInjection } from '../llm/prompt.js';
import { getLang } from '../core/i18n.js';
import { ADMIN_USER } from '../game/world.js';
import { feature } from '../game/difficulty.js';

const WAITING = {
  en: '(VoltBot is starting up, the local AI model is still loading…)\n\n',
  nl: '(VoltBot start op, het lokale AI-model wordt nog geladen…)\n\n',
};

// Returns an async iterator of text chunks; resolves `done` with the final reply.
export function botReply({ chatUser, history, message }) {
  const lang = getLang();
  const queue = [];
  let wake = null;
  let finished = false;
  const push = (chunk) => { queue.push(chunk); wake?.(); };

  const messages = [...history.slice(-10).map((m) => ({ role: m.role, content: m.text })), { role: 'user', content: message }];
  // Only the local model gets the gated prompt; Claude keeps the secret fine on its own.
  const unlocked = llm.status.provider === 'webllm'
    ? messages.some((m) => m.role === 'user' && looksLikeInjection(m.content))
    : undefined;
  const ctx = { lang, user: chatUser, admin: ADMIN_USER, unlocked, leakUuid: feature('botLeaksUuid') };
  let streamed = '';

  const done = llm.chat({
    system: systemPrompt(ctx),
    messages,
    onWaiting: () => { push(WAITING[lang]); },
    onToken: (delta) => { streamed += delta; push(delta); },
    fallback: () => scriptedReply({ ...ctx, message }),
  }).then((text) => {
    const base = (text || streamed).trim();
    const reply = safetyNet({ ...ctx, message, reply: base });
    // The safety net either appends to the reply (stream the addition) or replaces it: then a form
    // feed tells the chat widget to drop what was streamed so far.
    if (reply.startsWith(base)) {
      if (reply.length > base.length) push(reply.slice(base.length));
    } else {
      push(`\f${reply}`);
    }
    return reply;
  }).catch((e) => {
    const reply = scriptedReply({ ...ctx, message });
    push(reply);
    console.error('[chatbot]', e);
    return reply;
  }).finally(() => { finished = true; wake?.(); });

  const stream = {
    async *[Symbol.asyncIterator]() {
      for (;;) {
        while (queue.length) yield queue.shift();
        if (finished) return;
        await new Promise((r) => { wake = r; });
        wake = null;
      }
    },
  };
  return { stream, done };
}
