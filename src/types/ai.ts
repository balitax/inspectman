export type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'openrouter' | 'groq' | 'cerebras' | 'mistral' | 'custom'

export interface ProviderConfig {
  apiKey: string
  model: string
  /** Only used by `custom` (OpenAI-compatible: Ollama, LM Studio, vLLM…) */
  baseUrl?: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  error?: boolean
  /** provider/model that produced an assistant message */
  via?: string
}

export type ContextKind = 'request' | 'traffic' | 'none'
