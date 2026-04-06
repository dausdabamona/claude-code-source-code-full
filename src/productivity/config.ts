/**
 * Productivity Platform Configuration
 *
 * Manages settings for the productivity features including
 * template directories, output paths, organization info, and locale.
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs'
import { join } from 'path'
import { homedir } from 'os'

export interface ProductivityConfig {
  /** Organization/institution name */
  instansi: string
  /** Organization address */
  alamat_instansi: string
  /** Default template directory */
  templateDir: string
  /** Default output directory for generated documents */
  outputDir: string
  /** Document index file path */
  indexPath: string
  /** Default export format (pdf, docx, html) */
  defaultExportFormat: string
  /** Pandoc binary path (for document conversion) */
  pandocPath: string
  /** Locale for date formatting */
  locale: string
}

const DEFAULT_CONFIG_DIR = join(homedir(), '.productivity')
const CONFIG_FILE = join(DEFAULT_CONFIG_DIR, 'config.json')
const BUNDLED_TEMPLATES_DIR = join(__dirname, 'templates')

function getDefaultConfig(): ProductivityConfig {
  return {
    instansi: '',
    alamat_instansi: '',
    templateDir: BUNDLED_TEMPLATES_DIR,
    outputDir: join(DEFAULT_CONFIG_DIR, 'documents'),
    indexPath: join(DEFAULT_CONFIG_DIR, 'documents.json'),
    defaultExportFormat: 'pdf',
    pandocPath: 'pandoc',
    locale: 'id-ID',
  }
}

/**
 * Load productivity configuration.
 * Merges saved config with defaults.
 */
export function loadConfig(): ProductivityConfig {
  const defaults = getDefaultConfig()

  if (!existsSync(CONFIG_FILE)) {
    return defaults
  }

  try {
    const raw = readFileSync(CONFIG_FILE, 'utf-8')
    const saved = JSON.parse(raw) as Partial<ProductivityConfig>
    return { ...defaults, ...saved }
  } catch {
    return defaults
  }
}

/**
 * Save productivity configuration.
 */
export function saveConfig(config: Partial<ProductivityConfig>): void {
  if (!existsSync(DEFAULT_CONFIG_DIR)) {
    mkdirSync(DEFAULT_CONFIG_DIR, { recursive: true })
  }

  const current = loadConfig()
  const merged = { ...current, ...config }
  writeFileSync(CONFIG_FILE, JSON.stringify(merged, null, 2), 'utf-8')
}

/**
 * Get the effective template directory.
 * Falls back to bundled templates if custom dir doesn't exist.
 */
export function getTemplateDir(): string {
  const config = loadConfig()

  if (config.templateDir && existsSync(config.templateDir)) {
    return config.templateDir
  }

  return BUNDLED_TEMPLATES_DIR
}

/**
 * Get the output directory, creating it if needed.
 */
export function getOutputDir(): string {
  const config = loadConfig()

  if (!existsSync(config.outputDir)) {
    mkdirSync(config.outputDir, { recursive: true })
  }

  return config.outputDir
}

/**
 * Get the document index file path.
 */
export function getIndexPath(): string {
  return loadConfig().indexPath
}
