/**
 * Message Converter: Anthropic <-> OpenAI (Ollama) format
 *
 * Ollama provides an OpenAI-compatible API, so we need to convert between
 * Anthropic's message format and OpenAI's chat completion format.
 */

import type {
  LLMContentBlock,
  LLMMessage,
  LLMRequestOptions,
  LLMResponse,
  LLMStreamEvent,
  LLMTool,
} from './adapter.js'

// ============================================================
// OpenAI-compatible types (used by Ollama /v1/chat/completions)
// ============================================================

export interface OpenAIChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | null
  tool_calls?: OpenAIToolCall[]
  tool_call_id?: string
  name?: string
}

export interface OpenAIToolCall {
  id: string
  type: 'function'
  function: {
    name: string
    arguments: string
  }
}

export interface OpenAITool {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

export interface OpenAIChatCompletionRequest {
  model: string
  messages: OpenAIChatMessage[]
  tools?: OpenAITool[]
  tool_choice?: 'none' | 'auto' | { type: 'function'; function: { name: string } }
  max_tokens?: number
  temperature?: number
  stream?: boolean
}

export interface OpenAIChatCompletionResponse {
  id: string
  object: 'chat.completion'
  created: number
  model: string
  choices: Array<{
    index: number
    message: {
      role: 'assistant'
      content: string | null
      tool_calls?: OpenAIToolCall[]
    }
    finish_reason: 'stop' | 'tool_calls' | 'length' | null
  }>
  usage: {
    prompt_tokens: number
    completion_tokens: number
    total_tokens: number
  }
}

export interface OpenAIChatCompletionChunk {
  id: string
  object: 'chat.completion.chunk'
  created: number
  model: string
  choices: Array<{
    index: number
    delta: {
      role?: 'assistant'
      content?: string | null
      tool_calls?: Array<{
        index: number
        id?: string
        type?: 'function'
        function?: {
          name?: string
          arguments?: string
        }
      }>
    }
    finish_reason: 'stop' | 'tool_calls' | 'length' | null
  }>
}

// ============================================================
// Conversion: Anthropic -> OpenAI (for sending to Ollama)
// ============================================================

/**
 * Convert LLM messages (Anthropic format) to OpenAI chat messages.
 */
export function convertMessagesToOpenAI(
  messages: LLMMessage[],
  systemPrompt?: string | LLMContentBlock[],
): OpenAIChatMessage[] {
  const result: OpenAIChatMessage[] = []

  // Add system message if present
  if (systemPrompt) {
    const systemText =
      typeof systemPrompt === 'string'
        ? systemPrompt
        : systemPrompt
            .filter((b) => b.type === 'text')
            .map((b) => b.text)
            .join('\n')
    if (systemText) {
      result.push({ role: 'system', content: systemText })
    }
  }

  for (const msg of messages) {
    if (typeof msg.content === 'string') {
      result.push({
        role: msg.role === 'system' ? 'system' : msg.role,
        content: msg.content,
      })
      continue
    }

    // Handle content blocks (Anthropic format)
    const textParts: string[] = []
    const toolCalls: OpenAIToolCall[] = []
    const toolResults: Array<{ tool_call_id: string; content: string }> = []

    for (const block of msg.content) {
      switch (block.type) {
        case 'text':
          if (block.text) textParts.push(block.text)
          break

        case 'tool_use':
          toolCalls.push({
            id: block.id || `call_${Date.now()}`,
            type: 'function',
            function: {
              name: block.name || '',
              arguments: JSON.stringify(block.input || {}),
            },
          })
          break

        case 'tool_result':
          toolResults.push({
            tool_call_id: block.tool_use_id || '',
            content:
              typeof block.content === 'string'
                ? block.content
                : block.content
                    ?.filter((b) => b.type === 'text')
                    .map((b) => b.text)
                    .join('\n') || '',
          })
          break

        case 'image':
          // Ollama supports vision for some models - append as text description
          textParts.push('[Image content - vision model required]')
          break
      }
    }

    if (msg.role === 'assistant') {
      result.push({
        role: 'assistant',
        content: textParts.join('\n') || null,
        ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
      })
    } else if (toolResults.length > 0) {
      // Tool results become separate messages in OpenAI format
      for (const tr of toolResults) {
        result.push({
          role: 'tool',
          content: tr.content,
          tool_call_id: tr.tool_call_id,
        })
      }
      // Also add any text content as user message
      if (textParts.length > 0) {
        result.push({ role: 'user', content: textParts.join('\n') })
      }
    } else {
      result.push({
        role: msg.role === 'system' ? 'system' : 'user',
        content: textParts.join('\n') || '',
      })
    }
  }

  return result
}

/**
 * Convert LLM tools (Anthropic format) to OpenAI function tools.
 */
export function convertToolsToOpenAI(tools: LLMTool[]): OpenAITool[] {
  return tools.map((tool) => ({
    type: 'function' as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.input_schema,
    },
  }))
}

/**
 * Build an OpenAI-compatible request from LLM options.
 */
export function buildOpenAIRequest(
  options: LLMRequestOptions,
): OpenAIChatCompletionRequest {
  const messages = convertMessagesToOpenAI(options.messages, options.system)

  let tool_choice: OpenAIChatCompletionRequest['tool_choice'] = undefined
  if (options.tool_choice) {
    if (options.tool_choice.type === 'auto') {
      tool_choice = 'auto'
    } else if (options.tool_choice.type === 'none') {
      tool_choice = 'none'
    } else if (options.tool_choice.type === 'tool' && options.tool_choice.name) {
      tool_choice = {
        type: 'function',
        function: { name: options.tool_choice.name },
      }
    }
  }

  return {
    model: options.model,
    messages,
    ...(options.tools && options.tools.length > 0
      ? { tools: convertToolsToOpenAI(options.tools), tool_choice: tool_choice || 'auto' }
      : {}),
    max_tokens: options.max_tokens,
    temperature: options.temperature ?? 1,
    stream: options.stream ?? false,
  }
}

// ============================================================
// Conversion: OpenAI -> Anthropic (for returning to application)
// ============================================================

/**
 * Convert an OpenAI chat completion response to LLM response (Anthropic format).
 */
export function convertOpenAIResponseToLLM(
  response: OpenAIChatCompletionResponse,
): LLMResponse {
  const choice = response.choices[0]
  if (!choice) {
    return {
      id: response.id,
      type: 'message',
      role: 'assistant',
      content: [{ type: 'text', text: '' }],
      model: response.model,
      stop_reason: 'end_turn',
      usage: {
        input_tokens: response.usage?.prompt_tokens || 0,
        output_tokens: response.usage?.completion_tokens || 0,
      },
    }
  }

  const content: LLMContentBlock[] = []

  // Add text content
  if (choice.message.content) {
    content.push({ type: 'text', text: choice.message.content })
  }

  // Add tool calls
  if (choice.message.tool_calls) {
    for (const tc of choice.message.tool_calls) {
      let input: Record<string, unknown> = {}
      try {
        input = JSON.parse(tc.function.arguments)
      } catch {
        input = { raw: tc.function.arguments }
      }
      content.push({
        type: 'tool_use',
        id: tc.id,
        name: tc.function.name,
        input,
      })
    }
  }

  // If no content at all, add empty text
  if (content.length === 0) {
    content.push({ type: 'text', text: '' })
  }

  // Map finish_reason
  let stop_reason: LLMResponse['stop_reason'] = 'end_turn'
  if (choice.finish_reason === 'tool_calls') {
    stop_reason = 'tool_use'
  } else if (choice.finish_reason === 'length') {
    stop_reason = 'max_tokens'
  }

  return {
    id: response.id,
    type: 'message',
    role: 'assistant',
    content,
    model: response.model,
    stop_reason,
    usage: {
      input_tokens: response.usage?.prompt_tokens || 0,
      output_tokens: response.usage?.completion_tokens || 0,
    },
  }
}

/**
 * Convert OpenAI streaming chunks to Anthropic-compatible LLM stream events.
 * This is a generator that processes OpenAI SSE chunks into Anthropic events.
 */
export function* convertOpenAIChunkToStreamEvents(
  chunk: OpenAIChatCompletionChunk,
  state: StreamConversionState,
): Generator<LLMStreamEvent> {
  const choice = chunk.choices[0]
  if (!choice) return

  // Emit message_start on first chunk
  if (!state.messageStarted) {
    state.messageStarted = true
    yield {
      type: 'message_start',
      message: {
        id: chunk.id,
        type: 'message',
        role: 'assistant',
        content: [],
        model: chunk.model,
        stop_reason: null,
        usage: { input_tokens: 0, output_tokens: 0 },
      },
    }
  }

  // Handle text content delta
  if (choice.delta.content) {
    if (!state.textBlockStarted) {
      state.textBlockStarted = true
      state.currentBlockIndex++
      yield {
        type: 'content_block_start',
        index: state.currentBlockIndex,
        content_block: { type: 'text', text: '' },
      }
    }
    yield {
      type: 'content_block_delta',
      index: state.currentBlockIndex,
      delta: { type: 'text_delta', text: choice.delta.content },
    }
  }

  // Handle tool call deltas
  if (choice.delta.tool_calls) {
    for (const tc of choice.delta.tool_calls) {
      const toolIndex = tc.index

      if (tc.id && tc.function?.name) {
        // New tool call starting
        if (state.textBlockStarted) {
          yield { type: 'content_block_stop', index: state.currentBlockIndex }
          state.textBlockStarted = false
        }
        state.currentBlockIndex++
        state.activeToolCalls.set(toolIndex, {
          id: tc.id,
          name: tc.function.name,
          arguments: '',
        })
        yield {
          type: 'content_block_start',
          index: state.currentBlockIndex,
          content_block: {
            type: 'tool_use',
            id: tc.id,
            name: tc.function.name,
            input: {},
          },
        }
      }

      // Accumulate arguments
      if (tc.function?.arguments) {
        const toolState = state.activeToolCalls.get(toolIndex)
        if (toolState) {
          toolState.arguments += tc.function.arguments
        }
        yield {
          type: 'content_block_delta',
          index: state.currentBlockIndex,
          delta: {
            type: 'input_json_delta',
            partial_json: tc.function.arguments,
          },
        }
      }
    }
  }

  // Handle finish
  if (choice.finish_reason) {
    // Close any open blocks
    if (state.textBlockStarted || state.activeToolCalls.size > 0) {
      yield { type: 'content_block_stop', index: state.currentBlockIndex }
    }

    let stop_reason: string = 'end_turn'
    if (choice.finish_reason === 'tool_calls') {
      stop_reason = 'tool_use'
    } else if (choice.finish_reason === 'length') {
      stop_reason = 'max_tokens'
    }

    yield {
      type: 'message_delta',
      delta: { stop_reason },
    }
    yield { type: 'message_stop' }
  }
}

export interface StreamConversionState {
  messageStarted: boolean
  textBlockStarted: boolean
  currentBlockIndex: number
  activeToolCalls: Map<
    number,
    { id: string; name: string; arguments: string }
  >
}

export function createStreamConversionState(): StreamConversionState {
  return {
    messageStarted: false,
    textBlockStarted: false,
    currentBlockIndex: -1,
    activeToolCalls: new Map(),
  }
}
