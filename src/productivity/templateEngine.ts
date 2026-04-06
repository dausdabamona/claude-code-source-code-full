/**
 * Template Engine for Productivity Platform
 *
 * Loads markdown-based document templates, prompts for variables,
 * and generates completed documents. Supports Indonesian office
 * document formats (surat dinas, memo, undangan, etc.)
 *
 * Template format:
 *   ---
 *   nama: Surat Dinas
 *   variabel: [nomor_surat, tanggal, kepada, perihal, isi]
 *   kategori: surat
 *   ---
 *   (markdown content with {{variabel}} placeholders)
 */

import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from 'fs'
import { join, basename, extname } from 'path'

// ============================================================
// Types
// ============================================================

export interface TemplateMetadata {
  nama: string
  variabel: string[]
  kategori: string
  deskripsi?: string
  format_output?: string
}

export interface Template {
  id: string
  metadata: TemplateMetadata
  content: string
  filePath: string
}

export interface DocumentData {
  [key: string]: string
}

export interface GeneratedDocument {
  title: string
  content: string
  template: string
  createdAt: string
  data: DocumentData
}

// ============================================================
// Built-in variables (auto-filled)
// ============================================================

function getBuiltinVariables(): DocumentData {
  const now = new Date()
  const formatter = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const dayFormatter = new Intl.DateTimeFormat('id-ID', { weekday: 'long' })
  const monthFormatter = new Intl.DateTimeFormat('id-ID', { month: 'long' })

  return {
    tanggal: formatter.format(now),
    hari: dayFormatter.format(now),
    bulan: monthFormatter.format(now),
    tahun: String(now.getFullYear()),
    tanggal_angka: `${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()}`,
    waktu: now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
  }
}

// ============================================================
// Template Parser
// ============================================================

/**
 * Parse YAML-like frontmatter from a template file.
 * Supports simple key: value and key: [list, items] format.
 */
function parseFrontmatter(content: string): {
  metadata: TemplateMetadata
  body: string
} {
  const frontmatterMatch = content.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/)

  if (!frontmatterMatch) {
    return {
      metadata: {
        nama: 'Untitled',
        variabel: [],
        kategori: 'umum',
      },
      body: content,
    }
  }

  const frontmatterStr = frontmatterMatch[1] || ''
  const body = frontmatterMatch[2] || ''

  const metadata: Record<string, unknown> = {}

  for (const line of frontmatterStr.split('\n')) {
    const colonIdx = line.indexOf(':')
    if (colonIdx === -1) continue

    const key = line.slice(0, colonIdx).trim()
    let value: unknown = line.slice(colonIdx + 1).trim()

    // Parse array values: [item1, item2, item3]
    if (typeof value === 'string' && value.startsWith('[') && value.endsWith(']')) {
      value = value
        .slice(1, -1)
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
    }

    metadata[key] = value
  }

  return {
    metadata: {
      nama: (metadata.nama as string) || 'Untitled',
      variabel: (metadata.variabel as string[]) || [],
      kategori: (metadata.kategori as string) || 'umum',
      deskripsi: metadata.deskripsi as string | undefined,
      format_output: metadata.format_output as string | undefined,
    },
    body,
  }
}

// ============================================================
// Template Loading
// ============================================================

/**
 * Load all templates from a directory.
 */
export function loadTemplates(templateDir: string): Template[] {
  if (!existsSync(templateDir)) {
    return []
  }

  const files = readdirSync(templateDir).filter(
    (f) => extname(f) === '.md',
  )

  return files.map((file) => {
    const filePath = join(templateDir, file)
    const raw = readFileSync(filePath, 'utf-8')
    const { metadata, body } = parseFrontmatter(raw)

    return {
      id: basename(file, '.md'),
      metadata,
      content: body,
      filePath,
    }
  })
}

/**
 * Load a single template by ID from a directory.
 */
export function loadTemplate(
  templateDir: string,
  templateId: string,
): Template | null {
  const filePath = join(templateDir, `${templateId}.md`)
  if (!existsSync(filePath)) {
    return null
  }

  const raw = readFileSync(filePath, 'utf-8')
  const { metadata, body } = parseFrontmatter(raw)

  return {
    id: templateId,
    metadata,
    content: body,
    filePath,
  }
}

// ============================================================
// Template Rendering
// ============================================================

/**
 * Get the list of variables needed by a template that are not auto-filled.
 */
export function getRequiredVariables(template: Template): string[] {
  const builtins = Object.keys(getBuiltinVariables())
  return template.metadata.variabel.filter((v) => !builtins.includes(v))
}

/**
 * Render a template with the given data.
 * Auto-fills built-in variables (tanggal, hari, bulan, tahun, etc.)
 */
export function renderTemplate(
  template: Template,
  data: DocumentData,
): string {
  const allData = {
    ...getBuiltinVariables(),
    ...data,
  }

  let result = template.content
  for (const [key, value] of Object.entries(allData)) {
    result = result.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value)
  }

  return result
}

/**
 * Generate a document from a template and save it to disk.
 */
export function generateDocument(
  template: Template,
  data: DocumentData,
  outputDir: string,
  filename?: string,
): GeneratedDocument {
  const content = renderTemplate(template, data)
  const now = new Date()
  const dateStr = now.toISOString().slice(0, 10)
  const defaultFilename = `${template.id}-${dateStr}.md`
  const finalFilename = filename || defaultFilename

  if (!existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true })
  }

  const outputPath = join(outputDir, finalFilename)
  writeFileSync(outputPath, content, 'utf-8')

  return {
    title: template.metadata.nama,
    content,
    template: template.id,
    createdAt: now.toISOString(),
    data,
  }
}

// ============================================================
// Document Index
// ============================================================

export interface DocumentIndex {
  documents: Array<{
    id: string
    title: string
    template: string
    path: string
    createdAt: string
    tags: string[]
    data: DocumentData
  }>
}

/**
 * Load or create the document index.
 */
export function loadDocumentIndex(indexPath: string): DocumentIndex {
  if (existsSync(indexPath)) {
    try {
      const raw = readFileSync(indexPath, 'utf-8')
      return JSON.parse(raw) as DocumentIndex
    } catch {
      return { documents: [] }
    }
  }
  return { documents: [] }
}

/**
 * Save the document index.
 */
export function saveDocumentIndex(
  indexPath: string,
  index: DocumentIndex,
): void {
  const dir = join(indexPath, '..')
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true })
  }
  writeFileSync(indexPath, JSON.stringify(index, null, 2), 'utf-8')
}

/**
 * Add a document to the index.
 */
export function addToDocumentIndex(
  indexPath: string,
  doc: {
    title: string
    template: string
    path: string
    tags?: string[]
    data: DocumentData
  },
): void {
  const index = loadDocumentIndex(indexPath)
  index.documents.push({
    id: `doc-${Date.now()}`,
    title: doc.title,
    template: doc.template,
    path: doc.path,
    createdAt: new Date().toISOString(),
    tags: doc.tags || [],
    data: doc.data,
  })
  saveDocumentIndex(indexPath, index)
}
