/**
 * Ollama Bridge
 *
 * Bridges the gap between the existing Anthropic-specific query flow
 * and the Ollama provider. This module provides functions that match
 * the signatures expected by the rest of the application but route
 * to Ollama's OpenAI-compatible API internally.
 *
 * Usage:
 *   import { isOllamaProvider } from '../client.js'
 *   import { queryOllamaWithStreaming } from '../providers/ollamaBridge.js'
 *
 *   if (isOllamaProvider()) {
 *     yield* queryOllamaWithStreaming({ messages, tools, ... })
 *   } else {
 *     // existing Anthropic flow
 *   }
 */

import { getOllamaProvider } from './ollama.js'
import type {
  LLMContentBlock,
  LLMMessage,
  LLMRequestOptions,
  LLMStreamEvent,
  LLMTool,
} from './adapter.js'

interface OllamaQueryOptions {
  messages: Array<{
    role: string
    content: unknown
  }>
  systemPrompt?: string
  tools?: Array<{
    name: string
    description?: string
    input_schema?: Record<string, unknown>
  }>
  model?: string
  maxTokens?: number
  temperature?: number
  signal?: AbortSignal
}

/**
 * Convert application messages to LLM adapter format.
 */
function convertAppMessages(
  messages: OllamaQueryOptions['messages'],
): LLMMessage[] {
  return messages.map((msg) => {
    if (typeof msg.content === 'string') {
      return {
        role: msg.role as LLMMessage['role'],
        content: msg.content,
      }
    }

    // Handle array content (Anthropic-style content blocks)
    if (Array.isArray(msg.content)) {
      const blocks: LLMContentBlock[] = (
        msg.content as Array<Record<string, unknown>>
      ).map((block) => {
        if (block.type === 'text') {
          return { type: 'text' as const, text: block.text as string }
        }
        if (block.type === 'tool_use') {
          return {
            type: 'tool_use' as const,
            id: block.id as string,
            name: block.name as string,
            input: block.input as Record<string, unknown>,
          }
        }
        if (block.type === 'tool_result') {
          return {
            type: 'tool_result' as const,
            tool_use_id: block.tool_use_id as string,
            content: block.content as string,
          }
        }
        // Default: treat as text
        return {
          type: 'text' as const,
          text: JSON.stringify(block),
        }
      })
      return {
        role: msg.role as LLMMessage['role'],
        content: blocks,
      }
    }

    // Fallback
    return {
      role: msg.role as LLMMessage['role'],
      content: String(msg.content),
    }
  })
}

/**
 * Convert application tools to LLM adapter format.
 */
function convertAppTools(
  tools?: OllamaQueryOptions['tools'],
): LLMTool[] | undefined {
  if (!tools || tools.length === 0) return undefined
  return tools.map((t) => ({
    name: t.name,
    description: t.description || '',
    input_schema: t.input_schema || { type: 'object', properties: {} },
  }))
}

/**
 * Query Ollama with streaming, yielding events compatible with the
 * application's stream processing pipeline.
 */
export async function* queryOllamaWithStreaming(
  options: OllamaQueryOptions,
): AsyncGenerator<LLMStreamEvent, void, unknown> {
  const provider = getOllamaProvider()
  const model =
    options.model ||
    process.env.OLLAMA_MODEL ||
    'llama3.1'

  const requestOptions: LLMRequestOptions = {
    model,
    messages: convertAppMessages(options.messages),
    system: options.systemPrompt,
    tools: convertAppTools(options.tools),
    max_tokens: options.maxTokens || 4096,
    temperature: options.temperature ?? 1,
    stream: true,
  }

  yield* provider.streamMessage(requestOptions)
}

/**
 * Query Ollama without streaming, returning a complete response.
 */
export async function queryOllamaWithoutStreaming(
  options: OllamaQueryOptions,
) {
  const provider = getOllamaProvider()
  const model =
    options.model ||
    process.env.OLLAMA_MODEL ||
    'llama3.1'

  const requestOptions: LLMRequestOptions = {
    model,
    messages: convertAppMessages(options.messages),
    system: options.systemPrompt,
    tools: convertAppTools(options.tools),
    max_tokens: options.maxTokens || 4096,
    temperature: options.temperature ?? 1,
    stream: false,
  }

  return provider.sendMessage(requestOptions)
}

/**
 * Check if Ollama is running and accessible.
 */
export async function checkOllamaAvailability(): Promise<{
  available: boolean
  models: string[]
  error?: string
}> {
  const provider = getOllamaProvider()

  try {
    const available = await provider.isAvailable()
    if (!available) {
      return {
        available: false,
        models: [],
        error:
          'Ollama is not running. Start it with: ollama serve',
      }
    }

    const models = await provider.listModels()
    return {
      available: true,
      models: models.map((m) => m.name),
    }
  } catch (err) {
    return {
      available: false,
      models: [],
      error: `Cannot connect to Ollama: ${err instanceof Error ? err.message : String(err)}`,
    }
  }
}
