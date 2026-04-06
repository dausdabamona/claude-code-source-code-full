/**
 * LLM Provider System
 *
 * This module provides a unified interface for multiple LLM providers.
 * Currently supported:
 *   - Anthropic (Claude) — default, via @anthropic-ai/sdk
 *   - Ollama — local models, via OpenAI-compatible API
 *
 * Configuration:
 *   CLAUDE_CODE_USE_OLLAMA=1    → use Ollama provider
 *   CLAUDE_CODE_PROVIDER=ollama → use Ollama provider
 *   OLLAMA_BASE_URL             → Ollama server URL (default: http://localhost:11434)
 *   OLLAMA_MODEL                → default model (default: llama3.1)
 */

export type {
  LLMProvider,
  LLMMessage,
  LLMContentBlock,
  LLMTool,
  LLMStreamEvent,
  LLMResponse,
  LLMRequestOptions,
  ModelCapabilities,
  ProviderFeature,
} from './adapter.js'

export { getConfiguredProvider } from './adapter.js'
export { OllamaProvider, getOllamaProvider, getOllamaModelCapabilities } from './ollama.js'
export {
  queryOllamaWithStreaming,
  queryOllamaWithoutStreaming,
  checkOllamaAvailability,
} from './ollamaBridge.js'
export {
  convertMessagesToOpenAI,
  convertToolsToOpenAI,
  buildOpenAIRequest,
  convertOpenAIResponseToLLM,
  convertOpenAIChunkToStreamEvents,
  createStreamConversionState,
} from './messageConverter.js'
