/**
 * LLM Provider Adapter Interface
 *
 * Abstracts away the differences between LLM providers (Anthropic, Ollama, OpenAI-compatible)
 * so the rest of the application can work with any provider through a unified interface.
 */

export interface LLMMessage {
  role: 'user' | 'assistant' | 'system'
  content: string | LLMContentBlock[]
}

export interface LLMContentBlock {
  type: 'text' | 'tool_use' | 'tool_result' | 'image'
  text?: string
  id?: string
  name?: string
  input?: Record<string, unknown>
  tool_use_id?: string
  content?: string | LLMContentBlock[]
  source?: {
    type: 'base64'
    media_type: string
    data: string
  }
}

export interface LLMTool {
  name: string
  description: string
  input_schema: Record<string, unknown>
}

export interface LLMStreamEvent {
  type:
    | 'message_start'
    | 'content_block_start'
    | 'content_block_delta'
    | 'content_block_stop'
    | 'message_delta'
    | 'message_stop'
    | 'error'
  index?: number
  content_block?: LLMContentBlock
  delta?: {
    type?: string
    text?: string
    partial_json?: string
    stop_reason?: string
  }
  message?: LLMResponse
  error?: { type: string; message: string }
}

export interface LLMResponse {
  id: string
  type: 'message'
  role: 'assistant'
  content: LLMContentBlock[]
  model: string
  stop_reason: 'end_turn' | 'tool_use' | 'max_tokens' | 'stop_sequence' | null
  usage: {
    input_tokens: number
    output_tokens: number
  }
}

export interface LLMRequestOptions {
  model: string
  messages: LLMMessage[]
  system?: string | LLMContentBlock[]
  tools?: LLMTool[]
  tool_choice?: { type: string; name?: string }
  max_tokens: number
  temperature?: number
  stream?: boolean
  thinking?: {
    type: 'enabled' | 'disabled' | 'adaptive'
    budget_tokens?: number
  }
}

export interface ModelCapabilities {
  name: string
  displayName: string
  contextWindow: number
  maxOutputTokens: number
  supportsTools: boolean
  supportsStreaming: boolean
  supportsThinking: boolean
  supportsVision: boolean
}

/**
 * Abstract LLM Provider interface.
 * Each provider (Anthropic, Ollama, OpenAI, etc.) implements this interface.
 */
export interface LLMProvider {
  readonly name: string

  /**
   * Send a message and get a complete response (non-streaming).
   */
  sendMessage(options: LLMRequestOptions): Promise<LLMResponse>

  /**
   * Send a message and get a streaming response.
   * Yields LLMStreamEvent objects compatible with Anthropic's event format.
   */
  streamMessage(
    options: LLMRequestOptions,
  ): AsyncGenerator<LLMStreamEvent, void, unknown>

  /**
   * List available models from this provider.
   */
  listModels(): Promise<ModelCapabilities[]>

  /**
   * Check if a specific feature is supported by this provider.
   */
  supportsFeature(feature: ProviderFeature): boolean

  /**
   * Check if the provider is available and properly configured.
   */
  isAvailable(): Promise<boolean>
}

export type ProviderFeature =
  | 'thinking'
  | 'tool_use'
  | 'streaming'
  | 'vision'
  | 'prompt_caching'
  | 'fast_mode'
  | 'betas'
  | 'structured_output'

/**
 * Get the configured LLM provider based on environment variables.
 */
export function getConfiguredProvider(): 'anthropic' | 'ollama' {
  if (
    process.env.CLAUDE_CODE_USE_OLLAMA === '1' ||
    process.env.CLAUDE_CODE_USE_OLLAMA === 'true' ||
    process.env.CLAUDE_CODE_PROVIDER === 'ollama'
  ) {
    return 'ollama'
  }
  return 'anthropic'
}
