// Local LLM in a Web Worker via WebLLM (WebGPU). Weights are cached by the browser after the first load.
export const WEBLLM_URL = 'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.87/+esm';

export async function createWebLLM(modelId, onProgress) {
  const { CreateWebWorkerMLCEngine } = await import(WEBLLM_URL);
  const worker = new Worker(new URL('./webllm-worker.js', import.meta.url), { type: 'module' });
  const engine = await CreateWebWorkerMLCEngine(worker, modelId, {
    initProgressCallback: (r) => onProgress?.(r.progress ?? 0, r.text ?? ''),
  });
  return {
    async chat(messages, onToken) {
      const chunks = await engine.chat.completions.create({
        messages,
        stream: true,
        temperature: 0.4,
        max_tokens: 220,
      });
      let text = '';
      for await (const chunk of chunks) {
        const delta = chunk.choices[0]?.delta?.content || '';
        if (delta) {
          text += delta;
          onToken?.(delta, text);
        }
      }
      return text;
    },
  };
}
