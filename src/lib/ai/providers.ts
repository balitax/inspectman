import type { ProviderConfig, ProviderId } from '@/types/ai'

export interface ProviderMeta {
  id: ProviderId
  label: string
  keyUrl?: string
  keyPlaceholder: string
  defaultModel: string
  models: string[]
  needsKey: boolean
  note?: string
  /** Short description of the free tier, if the provider has one */
  free?: string
  /** OpenAI-compatible base URL */
  baseUrl?: string
}

export const PROVIDERS: ProviderMeta[] = [
  { id: 'anthropic', label: 'Anthropic (Claude)', keyUrl: 'https://console.anthropic.com/settings/keys', keyPlaceholder: 'sk-ant-…', defaultModel: 'claude-sonnet-5-5', models: ['claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'], needsKey: true },
  { id: 'openai', label: 'OpenAI', keyUrl: 'https://platform.openai.com/api-keys', keyPlaceholder: 'sk-…', defaultModel: 'gpt-4o-mini', models: ['gpt-4o-mini', 'gpt-4o'], needsKey: true },
  { id: 'gemini', label: 'Google Gemini', free: 'Free tier via Google AI Studio (rate limited)', keyUrl: 'https://aistudio.google.com/apikey', keyPlaceholder: 'AIza…', defaultModel: 'gemini-2.0-flash', models: ['gemini-2.0-flash', 'gemini-1.5-pro'], needsKey: true },
  { id: 'groq', label: 'Groq', free: 'Free tier with generous rate limits, very fast', baseUrl: 'https://api.groq.com/openai/v1', keyUrl: 'https://console.groq.com/keys', keyPlaceholder: 'gsk_…', defaultModel: 'llama-3.3-70b-versatile', models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b', 'qwen/qwen3-32b'], needsKey: true },
  { id: 'cerebras', label: 'Cerebras', free: 'Free tier, extremely fast inference', baseUrl: 'https://api.cerebras.ai/v1', keyUrl: 'https://cloud.cerebras.ai', keyPlaceholder: 'csk-…', defaultModel: 'llama-3.3-70b', models: ['llama-3.3-70b', 'llama3.1-8b'], needsKey: true },
  { id: 'mistral', label: 'Mistral AI', free: 'Free “Experiment” plan (rate limited)', baseUrl: 'https://api.mistral.ai/v1', keyUrl: 'https://console.mistral.ai/api-keys', keyPlaceholder: 'API key', defaultModel: 'mistral-small-latest', models: ['mistral-small-latest', 'mistral-large-latest', 'codestral-latest'], needsKey: true },
  { id: 'openrouter', label: 'OpenRouter', free: 'Many models ending in “:free” cost nothing', keyUrl: 'https://openrouter.ai/keys', keyPlaceholder: 'sk-or-…', defaultModel: 'openai/gpt-4o-mini', models: ['meta-llama/llama-3.3-70b-instruct:free', 'deepseek/chat-v3-0324:free', 'openai/gpt-4o-mini', 'anthropic/claude-3.5-sonnet', 'google/gemini-2.0-flash-001'], needsKey: true },
  { id: 'custom', label: 'Custom (OpenAI-compatible)', keyPlaceholder: 'Optional for local servers', defaultModel: 'llama3.1', models: [], needsKey: false, note: 'Ollama, LM Studio, vLLM… Local servers may need CORS enabled (e.g. OLLAMA_ORIGINS).' },
]
export const providerMeta = (id: ProviderId) => PROVIDERS.find((p) => p.id === id)!
export const DEFAULT_BASE_URL = 'http://localhost:11434/v1'

export interface LlmMessage { role: 'user' | 'assistant'; content: string }

export class AiError extends Error {}

async function post(url: string, headers: Record<string, string>, body: unknown, signal?: AbortSignal) {
  let res: Response
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new AiError('Network error — check your connection, the base URL, or that the server allows browser (CORS) requests.')
  }
  const text = await res.text()
  let json: any
  try { json = JSON.parse(text) } catch { json = undefined }
  if (!res.ok) {
    const msg = json?.error?.message ?? json?.error ?? json?.message ?? text.slice(0, 200)
    throw new AiError(`${res.status} ${res.statusText}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`)
  }
  return json
}

/** One non-streaming chat completion against the chosen provider. Called directly from the browser with the user's own key. */
export async function complete(id: ProviderId, cfg: ProviderConfig, system: string, messages: LlmMessage[], signal?: AbortSignal): Promise<string> {
  const model = cfg.model.trim() || providerMeta(id).defaultModel
  const key = cfg.apiKey.trim()
  if (providerMeta(id).needsKey && !key) throw new AiError('Add your API key in Settings → AI Assistant.')

  if (id === 'anthropic') {
    const j = await post('https://api.anthropic.com/v1/messages', {
      'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true',
    }, { model, max_tokens: 4096, system, messages }, signal)
    return (j.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('')
  }

  if (id === 'gemini') {
    const j = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': key }, {
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.content }] })),
    }, signal)
    const out = (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('')
    if (!out) throw new AiError(j.promptFeedback?.blockReason ? `Blocked by Gemini: ${j.promptFeedback.blockReason}` : 'Gemini returned an empty response.')
    return out
  }

  // OpenAI-compatible: openai, openrouter, custom
  const base = id === 'openai' ? 'https://api.openai.com/v1' : id === 'openrouter' ? 'https://openrouter.ai/api/v1' : providerMeta(id).baseUrl ?? (cfg.baseUrl?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '')
  const j = await post(`${base}/chat/completions`, key ? { Authorization: `Bearer ${key}` } : {}, {
    model, messages: [{ role: 'system', content: system }, ...messages],
  }, signal)
  const out = j.choices?.[0]?.message?.content
  if (!out) throw new AiError('The model returned an empty response.')
  return out
}
