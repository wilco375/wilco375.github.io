// Claude via the official Anthropic TypeScript SDK, loaded from a CDN only when a key is set.
const SDK_URL = 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.3.0/+esm';

let client = null;
let clientKey = null;

async function getClient(apiKey) {
  if (!client || clientKey !== apiKey) {
    const { default: Anthropic } = await import(SDK_URL);
    // The key belongs to the player and only ever goes to api.anthropic.com.
    client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
    clientKey = apiKey;
  }
  return client;
}

export async function claudeChat({ apiKey, model, system, messages, onToken }) {
  const anthropic = await getClient(apiKey);
  const params = {
    model,
    max_tokens: 2048,
    system,
    messages,
    output_config: { effort: 'low' },
  };
  // Server-side fallback when a safety classifier declines (Sonnet only; Haiku has none).
  if (model === 'claude-sonnet-5-5') {
    params.betas = ['server-side-fallback-2026-07-01'];
    params.fallbacks = 'default';
  }
  const stream = anthropic.beta.messages.stream(params);
  let text = '';
  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      text += event.delta.text;
      onToken?.(event.delta.text, text);
    }
  }
  const final = await stream.finalMessage();
  if (final.stop_reason === 'refusal') throw new Error('refusal');
  return text;
}
