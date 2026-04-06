/**
 * /surat Command — Document/Letter Creator
 *
 * Usage:
 *   /surat                    — Show available templates
 *   /surat list               — List all templates
 *   /surat buat <template>    — Create document from template
 *   /surat lihat <file>       — View a generated document
 *
 * This command works WITHOUT AI/API by using the template engine
 * for document generation.
 */

import {
  loadTemplates,
  loadTemplate,
  getRequiredVariables,
  renderTemplate,
  generateDocument,
  addToDocumentIndex,
} from '../templateEngine.js'
import { getTemplateDir, getOutputDir, getIndexPath, loadConfig } from '../config.js'

/**
 * Handle the /surat command.
 * Returns a text result that will be displayed in the terminal.
 */
export async function handleSuratCommand(
  args: string,
): Promise<string> {
  const parts = args.trim().split(/\s+/)
  const subcommand = parts[0] || 'list'

  switch (subcommand) {
    case 'list':
      return handleList()

    case 'buat':
      return handleBuat(parts.slice(1).join(' '))

    case 'lihat':
      return handleLihat(parts.slice(1).join(' '))

    case 'help':
    default:
      return getHelp()
  }
}

function getHelp(): string {
  return `
## /surat — Pembuat Surat & Dokumen

### Perintah:
| Perintah | Fungsi |
|----------|--------|
| \`/surat list\` | Lihat daftar template tersedia |
| \`/surat buat <template>\` | Buat dokumen dari template |
| \`/surat lihat <file>\` | Lihat dokumen yang sudah dibuat |

### Template Tersedia:
${listTemplateNames()}

### Contoh:
\`\`\`
/surat buat surat-dinas
/surat buat memo-internal
/surat buat undangan-rapat
\`\`\`
`.trim()
}

function listTemplateNames(): string {
  const templates = loadTemplates(getTemplateDir())
  if (templates.length === 0) {
    return '_(Tidak ada template ditemukan)_'
  }
  return templates
    .map(
      (t) =>
        `- **${t.id}** — ${t.metadata.nama}${t.metadata.deskripsi ? ` (${t.metadata.deskripsi})` : ''}`,
    )
    .join('\n')
}

function handleList(): string {
  const templates = loadTemplates(getTemplateDir())

  if (templates.length === 0) {
    return `Tidak ada template ditemukan di: ${getTemplateDir()}`
  }

  const lines = [
    '## Template Dokumen Tersedia\n',
    '| No | ID | Nama | Kategori | Variabel |',
    '|----|----|------|----------|----------|',
  ]

  templates.forEach((t, i) => {
    const vars = t.metadata.variabel.length > 3
      ? `${t.metadata.variabel.slice(0, 3).join(', ')}... (+${t.metadata.variabel.length - 3})`
      : t.metadata.variabel.join(', ')
    lines.push(
      `| ${i + 1} | ${t.id} | ${t.metadata.nama} | ${t.metadata.kategori} | ${vars} |`,
    )
  })

  lines.push('')
  lines.push('Gunakan `/surat buat <id>` untuk membuat dokumen dari template.')

  return lines.join('\n')
}

function handleBuat(templateId: string): string {
  if (!templateId) {
    return 'Silakan tentukan template. Contoh: `/surat buat surat-dinas`\n\n' + handleList()
  }

  const template = loadTemplate(getTemplateDir(), templateId)
  if (!template) {
    return `Template "${templateId}" tidak ditemukan.\n\n${handleList()}`
  }

  const requiredVars = getRequiredVariables(template)
  const config = loadConfig()

  // Pre-fill organization data from config
  const prefilledData: Record<string, string> = {}
  if (config.instansi) prefilledData['instansi'] = config.instansi
  if (config.alamat_instansi) prefilledData['alamat_instansi'] = config.alamat_instansi

  const unfilledVars = requiredVars.filter((v) => !prefilledData[v])

  if (unfilledVars.length > 0) {
    // Return instructions for the AI to prompt the user for each variable
    const varList = unfilledVars
      .map((v) => `- **${v}**: _(isi data untuk ${v.replace(/_/g, ' ')})_`)
      .join('\n')

    return `
## Membuat: ${template.metadata.nama}

Template ini memerlukan data berikut:

${varList}

### Cara mengisi:
Berikan data dalam format berikut, lalu jalankan kembali perintah:

\`\`\`
/surat buat ${templateId}
${unfilledVars.map((v) => `${v}: [isi di sini]`).join('\n')}
\`\`\`

Atau minta AI untuk membantu mengisi: "Buatkan surat dinas dengan nomor 001/2026 kepada Bapak Ahmad perihal undangan rapat"
`.trim()
  }

  // All variables filled — generate document
  const doc = generateDocument(template, prefilledData, getOutputDir())

  // Add to index
  addToDocumentIndex(getIndexPath(), {
    title: doc.title,
    template: templateId,
    path: `${getOutputDir()}/${templateId}-${new Date().toISOString().slice(0, 10)}.md`,
    data: prefilledData,
  })

  return `
## Dokumen Berhasil Dibuat

- **Template:** ${template.metadata.nama}
- **File:** ${getOutputDir()}/${templateId}-${new Date().toISOString().slice(0, 10)}.md
- **Tanggal:** ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}

### Preview:
\`\`\`markdown
${doc.content.slice(0, 500)}${doc.content.length > 500 ? '...' : ''}
\`\`\`

Gunakan \`/ekspor <file> pdf\` untuk mengkonversi ke PDF.
`.trim()
}

function handleLihat(filePath: string): string {
  if (!filePath) {
    return 'Silakan tentukan path file. Contoh: `/surat lihat dokumen.md`'
  }

  try {
    const { readFileSync } = require('fs')
    const content = readFileSync(filePath, 'utf-8')
    return `## ${filePath}\n\n${content}`
  } catch {
    return `File tidak ditemukan: ${filePath}`
  }
}

export default handleSuratCommand
