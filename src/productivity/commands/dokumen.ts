/**
 * /dokumen Command — Document Organizer
 *
 * Usage:
 *   /dokumen                  — Show recent documents
 *   /dokumen list             — List all indexed documents
 *   /dokumen cari <keyword>   — Search document contents
 *   /dokumen tag <id> <tag>   — Add tag to a document
 *
 * Works locally with file system operations — no API needed.
 */

import { existsSync, readdirSync, readFileSync } from 'fs'
import { join, extname } from 'path'
import { loadDocumentIndex, saveDocumentIndex } from '../templateEngine.js'
import { getOutputDir, getIndexPath } from '../config.js'

export async function handleDokumenCommand(args: string): Promise<string> {
  const parts = args.trim().split(/\s+/)
  const subcommand = parts[0] || 'list'

  switch (subcommand) {
    case 'list':
      return handleList()

    case 'cari':
      return handleCari(parts.slice(1).join(' '))

    case 'tag':
      return handleTag(parts[1] || '', parts.slice(2).join(' '))

    case 'terbaru':
      return handleTerbaru()

    case 'help':
    default:
      if (subcommand !== 'help' && subcommand !== 'list') {
        return handleCari(args.trim())
      }
      return getHelp()
  }
}

function getHelp(): string {
  return `
## /dokumen — Document Organizer

### Perintah:
| Perintah | Fungsi |
|----------|--------|
| \`/dokumen list\` | Lihat semua dokumen terindeks |
| \`/dokumen cari <kata>\` | Cari isi dokumen |
| \`/dokumen tag <id> <tag>\` | Beri tag pada dokumen |
| \`/dokumen terbaru\` | Lihat 10 dokumen terbaru |

### Contoh:
\`\`\`
/dokumen cari laporan
/dokumen tag doc-1 penting
/dokumen terbaru
\`\`\`
`.trim()
}

function handleList(): string {
  const index = loadDocumentIndex(getIndexPath())

  if (index.documents.length === 0) {
    // Also check output directory for unindexed files
    const outputDir = getOutputDir()
    if (existsSync(outputDir)) {
      const files = readdirSync(outputDir).filter(
        (f) => extname(f) === '.md',
      )
      if (files.length > 0) {
        const lines = [
          '## Dokumen di Output Directory\n',
          `_${files.length} file ditemukan di ${outputDir}_\n`,
          '| No | File | Ukuran |',
          '|----|------|--------|',
        ]

        files.forEach((f, i) => {
          const stat = readFileSync(join(outputDir, f), 'utf-8')
          const size = `${Math.round(stat.length / 1024)}KB`
          lines.push(`| ${i + 1} | ${f} | ${size} |`)
        })

        return lines.join('\n')
      }
    }

    return 'Belum ada dokumen. Buat dokumen dengan `/surat buat <template>`'
  }

  const lines = [
    '## Dokumen Terindeks\n',
    '| No | ID | Judul | Template | Tanggal | Tags |',
    '|----|-------|-------|----------|---------|------|',
  ]

  index.documents.forEach((doc, i) => {
    const date = new Date(doc.createdAt).toLocaleDateString('id-ID')
    const tags = doc.tags.length > 0 ? doc.tags.join(', ') : '-'
    lines.push(
      `| ${i + 1} | ${doc.id} | ${doc.title} | ${doc.template} | ${date} | ${tags} |`,
    )
  })

  return lines.join('\n')
}

function handleCari(keyword: string): string {
  if (!keyword) {
    return 'Silakan berikan kata kunci. Contoh: `/dokumen cari laporan`'
  }

  const outputDir = getOutputDir()
  if (!existsSync(outputDir)) {
    return 'Direktori dokumen belum ada. Buat dokumen terlebih dahulu.'
  }

  const files = readdirSync(outputDir).filter((f) => extname(f) === '.md')
  const results: Array<{ file: string; matches: string[] }> = []

  for (const file of files) {
    const content = readFileSync(join(outputDir, file), 'utf-8')
    const lines = content.split('\n')
    const matchingLines = lines.filter((line) =>
      line.toLowerCase().includes(keyword.toLowerCase()),
    )

    if (matchingLines.length > 0 || file.toLowerCase().includes(keyword.toLowerCase())) {
      results.push({
        file,
        matches: matchingLines.slice(0, 3),
      })
    }
  }

  // Also search in document index
  const index = loadDocumentIndex(getIndexPath())
  const indexResults = index.documents.filter(
    (d) =>
      d.title.toLowerCase().includes(keyword.toLowerCase()) ||
      d.tags.some((t) => t.toLowerCase().includes(keyword.toLowerCase())),
  )

  if (results.length === 0 && indexResults.length === 0) {
    return `Tidak ada dokumen yang cocok dengan "${keyword}"`
  }

  const lines = [`## Hasil Pencarian: "${keyword}"\n`]

  if (results.length > 0) {
    lines.push(`### File (${results.length} ditemukan)\n`)
    for (const r of results) {
      lines.push(`**${r.file}**`)
      for (const match of r.matches) {
        const highlighted = match.replace(
          new RegExp(keyword, 'gi'),
          (m) => `**${m}**`,
        )
        lines.push(`  > ${highlighted.trim()}`)
      }
      lines.push('')
    }
  }

  if (indexResults.length > 0) {
    lines.push(`### Index (${indexResults.length} ditemukan)\n`)
    for (const d of indexResults) {
      lines.push(
        `- **${d.title}** (${d.template}) — ${new Date(d.createdAt).toLocaleDateString('id-ID')} [${d.tags.join(', ') || 'no tags'}]`,
      )
    }
  }

  return lines.join('\n')
}

function handleTag(docId: string, tag: string): string {
  if (!docId || !tag) {
    return 'Format: `/dokumen tag <id> <tag>`. Contoh: `/dokumen tag doc-1 penting`'
  }

  const indexPath = getIndexPath()
  const index = loadDocumentIndex(indexPath)
  const doc = index.documents.find((d) => d.id === docId)

  if (!doc) {
    return `Dokumen "${docId}" tidak ditemukan dalam index.`
  }

  if (!doc.tags.includes(tag)) {
    doc.tags.push(tag)
    saveDocumentIndex(indexPath, index)
  }

  return `Tag "${tag}" ditambahkan ke **${doc.title}** (${docId}). Tags: [${doc.tags.join(', ')}]`
}

function handleTerbaru(): string {
  const index = loadDocumentIndex(getIndexPath())

  if (index.documents.length === 0) {
    return 'Belum ada dokumen terindeks.'
  }

  const recent = [...index.documents]
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
    .slice(0, 10)

  const lines = ['## 10 Dokumen Terbaru\n']

  for (const doc of recent) {
    const date = new Date(doc.createdAt).toLocaleDateString('id-ID')
    lines.push(`- **${doc.title}** — ${date} [${doc.tags.join(', ') || '-'}]`)
  }

  return lines.join('\n')
}

export default handleDokumenCommand
