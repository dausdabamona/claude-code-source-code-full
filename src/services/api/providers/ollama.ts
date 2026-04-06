/**
 * Ollama LLM Provider
 *
 * Connects to a local Ollama instance via its OpenAI-compatible API.
 * Ollama runs locally and provides free access to open-source models
 * like Llama 3, Mistral, CodeLlama, Gemma, Phi, and more.
 *
 * Setup:
 *   1. Install Ollama: curl -fsSL https://ollama.ai/install.sh | sh
 *   2. Pull a model: ollama pull llama3.1
 *   3. Set env: CLAUDE_CODE_USE_OLLAMA=1 OLLAMA_MODEL=llama3.1
 *
 * Configuration via environment variables:
 *   - OLLAMA_BASE_URL: Base URL (default: http://localhost:11434)
 *   - OLLAMA_MODEL: Default model name (default: llama3.1)
 *   - OLLAMA_CONTEXT_LENGTH: Override context window size
 */

import type {
  LLMProvider,
  LLMRequestOptions,
  LLMResponse,
  LLMStreamEvent,
  ModelCapabilities,
  ProviderFeature,
} from './adapter.js'
import {
  buildOpenAIRequest,
  convertOpenAIChunkToStreamEvents,
  convertOpenAIResponseToLLM,
  createStreamConversionState,
  type OpenAIChatCompletionChunk,
  type OpenAIChatCompletionResponse,
} from './messageConverter.js'

const DEFAULT_BASE_URL = 'http://localhost:11434'
const DEFAULT_MODEL = 'llama3.1'

/**
 * Well-known Ollama model capabilities.
 * This helps the application understand what each model can do.
 */
const KNOWN_MODELS: Record<string, Partial<ModelCapabilities>> = {
  'llama3.1': {
    displayName: 'Llama 3.1 (8B)',
    contextWindow: 131072,
    maxOutputTokens: 4096,
    supportsTools: true,
    supportsVision: false,
  },
  'llama3.1:70b': {
    displayName: 'Llama 3.1 (70B)',
    contextWindow: 131072,
    maxOutputTokens: 4096,
    supportsTools: true,
    supportsVision: false,
  },
  'llama3.2': {
    displayName: 'Llama 3.2 (3B)',
    contextWindow: 131072,
    maxOutputTokens: 4096,
    supportsTools: true,
    supportsVision: false,
  },
  'llama3.2-vision': {
    displayName: 'Llama 3.2 Vision',
    contextWindow: 131072,
    maxOutputTokens: 4096,
    supportsTools: false,
    supportsVision: true,
  },
  'llama3.3': {
    displayName: 'Llama 3.3 (70B)',
    contextWindow: 131072,
    maxOutputTokens: 4096,
    supportsTools: true,
    supportsVision: false,
  },
  mistral: {
    displayName: 'Mistral (7B)',
    contextWindow: 32768,
    maxOutputTokens: 4096,
    supportsTools: true,
    supportsVision: false,
  },
  'mistral-nemo': {
    displayName: 'Mistral Nemo (12B)',
    contextWindow: 131072,
    maxOutputTokens: 4096,
    supportsTools: true,
    supportsVision: false,
  },
  codellama: {
    displayName: 'Code Llama (7B)',
    contextWindow: 16384,
    maxOutputTokens: 4096,
    supportsTools: false,
    supportsVision: false,
  },
  'codellama:34b': {
    displayName: 'Code Llama (34B)',
    contextWindow: 16384,
    maxOutputTokens: 4096,
    supportsTools: false,
    supportsVision: false,
  },
  gemma2: {
    displayName: 'Gemma 2 (9B)',
    contextWindow: 8192,
    maxOutputTokens: 4096,
    supportsTools: false,
    supportsVision: false,
  },
  'gemma2:27b': {
    displayName: 'Gemma 2 (27B)',
    contextWindow: 8192,
    maxOutputTokens: 4096,
    supportsTools: false,
    supportsVision: false,
  },
  phi3: {
    displayName: 'Phi-3 (3.8B)',
    contextWindow: 131072,
    maxOutputTokens: 4096,
    supportsTools: false,
    supportsVision: false,
  },
  'phi3:medium': {
    displayName: 'Phi-3 Medium (14B)',
    contextWindow: 131072,
    maxOutputTokens: 4096,
    supportsTools: false,
    supportsVision: false,
  },
  qwen2: {
    displayName: 'Qwen 2 (7B)',
    contextWindow: 131072,
    maxOutputTokens: 4096,
    supportsTools: true,
    supportsVision: false,
  },
  'qwen2.5-coder': {
    displayName: 'Qwen 2.5 Coder (7B)',
    contextWindow: 131072,
    maxOutputTokens: 4096,
    supportsTools: true,
    supportsVision: false,
  },
  deepseek: {
    displayName: 'DeepSeek (7B)',
    contextWindow: 16384,
    maxOutputTokens: 4096,
    supportsTools: false,
    supportsVision: false,
  },
  'deepseek-coder-v2': {
    displayName: 'DeepSeek Coder V2',
    contextWindow: 131072,
    maxOutputTokens: 4096,
    supportsTools: true,
    supportsVision: false,
  },
  'llava': {
    displayName: 'LLaVA (7B)',
    contextWindow: 4096,
    maxOutputTokens: 4096,
    supportsTools: false,
    supportsVision: true,
  },
}

function getBaseUrl(): string {
  return process.env.OLLAMA_BASE_URL || DEFAULT_BASE_URL
}

function getDefaultModel(): string {
  return process.env.OLLAMA_MODEL || DEFAULT_MODEL
}

/**
 * OllamaProvider implements LLMProvider for local Ollama instances.
 */
export class OllamaProvider implements LLMProvider {
  readonly name = 'ollama'

  private getUrl(path: string): string {
    return `${getBaseUrl()}${path}`
  }

  async sendMessage(options: LLMRequestOptions): Promise<LLMResponse> {
    const model = options.model || getDefaultModel()
    const request = buildOpenAIRequest({ ...options, model, stream: false })

    const response = await fetch(this.getUrl('/v1/chat/completions'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    })

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(
        `Ollama API error (${response.status}): ${errorText}`,
      )
    }

    const data = (await response.json()) as OpenAIChatCompletionResponse
    return convertOpenAIResponseToLLM(data)
  }

  async *streamMessage(
    options: LLMRequestOptions,
  ): AsyncGenerator<LLMStreamEvent, void, unknown> {
    const model = options.model || getDefaultModel()
    const request = buildOpenAIRequest({ ...options, model, stream: true })

    const response = await fetch(this.getUrl('/v1/chat/completions'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    })

    if (!response.ok) {
      const errorText = await response.text()
      yield {
        type: 'error',
        error: {
          type: 'api_error',
          message: `Ollama API error (${response.status}): ${errorText}`,
        },
      }
      return
    }

    if (!response.body) {
      yield {
        type: 'error',
        error: {
          type: 'api_error',
          message: 'Ollama returned no response body for streaming',
        },
      }
      return
    }

    const state = createStreamConversionState()
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })

        // Process SSE lines
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed || trimmed === 'data: [DONE]') continue
          if (!trimmed.startsWith('data: ')) continue

          const jsonStr = trimmed.slice(6)
          try {
            const chunk = JSON.parse(jsonStr) as OpenAIChatCompletionChunk
            for (const event of convertOpenAIChunkToStreamEvents(
              chunk,
              state,
            )) {
              yield event
            }
          } catch {
            // Skip malformed JSON chunks
          }
        }
      }

      // Process remaining buffer
      if (buffer.trim()) {
        const trimmed = buffer.trim()
        if (trimmed.startsWith('data: ') && trimmed !== 'data: [DONE]') {
          try {
            const chunk = JSON.parse(
              trimmed.slice(6),
            ) as OpenAIChatCompletionChunk
            for (const event of convertOpenAIChunkToStreamEvents(
              chunk,
              state,
            )) {
              yield event
            }
          } catch {
            // Skip malformed JSON
          }
        }
      }

      // Ensure message_stop is emitted
      if (state.messageStarted) {
        // Check if message_stop was already emitted by the converter
        // If not, emit it now
        if (state.textBlockStarted) {
          yield { type: 'content_block_stop', index: state.currentBlockIndex }
        }
        yield { type: 'message_delta', delta: { stop_reason: 'end_turn' } }
        yield { type: 'message_stop' }
      }
    } finally {
      reader.releaseLock()
    }
  }

  async listModels(): Promise<ModelCapabilities[]> {
    try {
      const response = await fetch(this.getUrl('/api/tags'))
      if (!response.ok) {
        return []
      }

      const data = (await response.json()) as {
        models: Array<{
          name: string
          size: number
          details?: { parameter_size?: string; family?: string }
        }>
      }

      return data.models.map((m) => {
        const baseName = m.name.split(':')[0] || m.name
        const known = KNOWN_MODELS[m.name] || KNOWN_MODELS[baseName]

        return {
          name: m.name,
          displayName: known?.displayName || m.name,
          contextWindow:
            parseInt(process.env.OLLAMA_CONTEXT_LENGTH || '0', 10) ||
            known?.contextWindow ||
            4096,
          maxOutputTokens: known?.maxOutputTokens || 4096,
          supportsTools: known?.supportsTools ?? false,
          supportsStreaming: true,
          supportsThinking: false,
          supportsVision: known?.supportsVision ?? false,
        }
      })
    } catch {
      return []
    }
  }

  supportsFeature(feature: ProviderFeature): boolean {
    switch (feature) {
      case 'streaming':
        return true
      case 'tool_use':
        // Depends on model, but we return true and let the model handle it
        return true
      case 'thinking':
      case 'prompt_caching':
      case 'fast_mode':
      case 'betas':
      case 'structured_output':
        return false
      case 'vision':
        return true // Some models support it
      default:
        return false
    }
  }

  async isAvailable(): Promise<boolean> {
    try {
      const response = await fetch(this.getUrl('/api/tags'), {
        signal: AbortSignal.timeout(3000),
      })
      return response.ok
    } catch {
      return false
    }
  }
}

/**
 * Get model capabilities for an Ollama model.
 */
export function getOllamaModelCapabilities(
  modelName: string,
): Partial<ModelCapabilities> {
  const baseName = modelName.split(':')[0] || modelName
  return KNOWN_MODELS[modelName] || KNOWN_MODELS[baseName] || {}
}

/**
 * Create a singleton Ollama provider instance.
 */
let ollamaInstance: OllamaProvider | null = null

export function getOllamaProvider(): OllamaProvider {
  if (!ollamaInstance) {
    ollamaInstance = new OllamaProvider()
  }
  return ollamaInstance
}
