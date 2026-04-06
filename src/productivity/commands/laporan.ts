/**
 * /laporan Command — Report Generator
 *
 * Usage:
 *   /laporan harian            — Generate daily report
 *   /laporan mingguan          — Generate weekly report
 *   /laporan custom <template> — Generate from custom template
 *
 * Aggregates task data and document activity to auto-generate reports.
 * Works locally without API.
 */

import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { homedir } from 'os'
import {
  loadTemplate,
  renderTemplate,
  generateDocument,
  loadDocumentIndex,
  addToDocumentIndex,
} from '../templateEngine.js'
import { getTemplateDir, getOutputDir, getIndexPath } from '../config.js'

interface TaskData {
  id: string
  content: string
  status: string
  priority: string
  createdAt: string
  updatedAt: string
}

function loadTaskData(): TaskData[] {
  const tasksFile = join(homedir(), '.productivity', 'tasks.json')
  if (!existsSync(tasksFile)) return []
  try {
    const raw = readFileSync(tasksFile, 'utf-8')
    const store = JSON.parse(raw) as { tasks: TaskData[] }
    return store.tasks || []
  } catch {
    return []
  }
}

export async function handleLaporanCommand(args: string): Promise<string> {
  const parts = args.trim().split(/\s+/)
  const subcommand = parts[0] || 'help'

  switch (subcommand) {
    case 'harian':
      return handleHarian()

    case 'mingguan':
      return handleMingguan()

    case 'custom':
      return handleCustom(parts.slice(1).join(' '))

    case 'help':
    default:
      return getHelp()
  }
}

function getHelp(): string {
  return `
## /laporan — Report Generator

### Perintah:
| Perintah | Fungsi |
|----------|--------|
| \`/laporan harian\` | Buat laporan harian otomatis |
| \`/laporan mingguan\` | Buat laporan mingguan otomatis |
| \`/laporan custom <template>\` | Buat laporan dari template kustom |

### Laporan otomatis mengambil data dari:
- Tugas yang dibuat/diselesaikan hari/minggu ini
- Dokumen yang dibuat dalam periode tersebut

### Contoh:
\`\`\`
/laporan harian
/laporan mingguan
/laporan custom laporan-harian
\`\`\`
`.trim()
}

function handleHarian(): string {
  const today = new Date().toISOString().slice(0, 10)
  const tasks = loadTaskData()

  // Tasks created or updated today
  const todayTasks = tasks.filter(
    (t) => t.createdAt.startsWith(today) || t.updatedAt.startsWith(today),
  )
  const completedToday = todayTasks.filter((t) => t.status === 'completed')
  const activeToday = todayTasks.filter((t) => t.status !== 'completed')

  // Documents created today
  const index = loadDocumentIndex(getIndexPath())
  const docsToday = index.documents.filter((d) =>
    d.createdAt.startsWith(today),
  )

  const dateStr = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  // Try to use the laporan-harian template
  const template = loadTemplate(getTemplateDir(), 'laporan-harian')

  if (template) {
    const data = {
      instansi: '(Instansi Anda)',
      nama_pegawai: process.env.USER || 'User',
      jabatan_pegawai: '-',
      divisi: '-',
      kegiatan_hari_ini: formatTaskList(todayTasks),
      kendala:
        activeToday.length > 0
          ? `${activeToday.length} tugas belum selesai`
          : 'Tidak ada kendala',
      rencana_besok: 'Melanjutkan tugas yang belum selesai',
    }

    const doc = generateDocument(template, data, getOutputDir())

    addToDocumentIndex(getIndexPath(), {
      title: `Laporan Harian ${today}`,
      template: 'laporan-harian',
      path: `${getOutputDir()}/laporan-harian-${today}.md`,
      tags: ['laporan', 'harian'],
      data,
    })

    return `
## Laporan Harian — ${dateStr}

File disimpan: \`${getOutputDir()}/laporan-harian-${today}.md\`

### Ringkasan:
- **Tugas hari ini:** ${todayTasks.length}
- **Selesai:** ${completedToday.length}
- **Masih aktif:** ${activeToday.length}
- **Dokumen dibuat:** ${docsToday.length}

### Preview:
\`\`\`markdown
${doc.content.slice(0, 600)}${doc.content.length > 600 ? '...' : ''}
\`\`\`
`.trim()
  }

  // Fallback: generate report without template
  return `
## Laporan Harian — ${dateStr}

### Kegiatan Hari Ini
${todayTasks.length > 0 ? formatTaskList(todayTasks) : '_Belum ada kegiatan tercatat_'}

### Tugas Diselesaikan
${completedToday.length > 0 ? formatTaskList(completedToday) : '_Belum ada tugas diselesaikan_'}

### Tugas Masih Aktif
${activeToday.length > 0 ? formatTaskList(activeToday) : '_Semua tugas selesai_'}

### Dokumen Dibuat
${docsToday.length > 0 ? docsToday.map((d) => `- ${d.title} (${d.template})`).join('\n') : '_Belum ada dokumen dibuat_'}

---
**Statistik:** ${todayTasks.length} tugas, ${completedToday.length} selesai, ${docsToday.length} dokumen
`.trim()
}

function handleMingguan(): string {
  const now = new Date()
  const weekStart = new Date(now)
  weekStart.setDate(now.getDate() - now.getDay())
  const weekStartStr = weekStart.toISOString().slice(0, 10)
  const weekEndStr = now.toISOString().slice(0, 10)

  const tasks = loadTaskData()
  const weekTasks = tasks.filter(
    (t) => t.createdAt >= weekStartStr || t.updatedAt >= weekStartStr,
  )
  const completedWeek = weekTasks.filter((t) => t.status === 'completed')
  const activeWeek = weekTasks.filter((t) => t.status !== 'completed')

  const index = loadDocumentIndex(getIndexPath())
  const docsWeek = index.documents.filter((d) => d.createdAt >= weekStartStr)

  const template = loadTemplate(getTemplateDir(), 'laporan-mingguan')

  if (template) {
    const data = {
      instansi: '(Instansi Anda)',
      nama_pegawai: process.env.USER || 'User',
      jabatan_pegawai: '-',
      divisi: '-',
      periode_minggu: `${weekStart.toLocaleDateString('id-ID')} — ${now.toLocaleDateString('id-ID')}`,
      ringkasan_kegiatan: formatTaskList(weekTasks),
      pencapaian:
        completedWeek.length > 0
          ? formatTaskList(completedWeek)
          : 'Belum ada pencapaian minggu ini',
      kendala:
        activeWeek.length > 0
          ? `${activeWeek.length} tugas belum selesai`
          : 'Tidak ada kendala',
      rencana_minggu_depan: 'Melanjutkan tugas yang belum selesai',
      catatan_tambahan: `${docsWeek.length} dokumen dibuat minggu ini`,
    }

    const doc = generateDocument(template, data, getOutputDir())

    addToDocumentIndex(getIndexPath(), {
      title: `Laporan Mingguan ${weekStartStr}`,
      template: 'laporan-mingguan',
      path: `${getOutputDir()}/laporan-mingguan-${weekStartStr}.md`,
      tags: ['laporan', 'mingguan'],
      data,
    })

    return `
## Laporan Mingguan

**Periode:** ${weekStart.toLocaleDateString('id-ID')} — ${now.toLocaleDateString('id-ID')}

File disimpan: \`${getOutputDir()}/laporan-mingguan-${weekStartStr}.md\`

### Ringkasan:
- **Total tugas:** ${weekTasks.length}
- **Selesai:** ${completedWeek.length}
- **Masih aktif:** ${activeWeek.length}
- **Dokumen dibuat:** ${docsWeek.length}

### Preview:
\`\`\`markdown
${doc.content.slice(0, 600)}${doc.content.length > 600 ? '...' : ''}
\`\`\`
`.trim()
  }

  // Fallback
  return `
## Laporan Mingguan

**Periode:** ${weekStart.toLocaleDateString('id-ID')} — ${now.toLocaleDateString('id-ID')}

### Statistik
- **Total tugas:** ${weekTasks.length}
- **Selesai:** ${completedWeek.length}
- **Masih aktif:** ${activeWeek.length}
- **Dokumen dibuat:** ${docsWeek.length}

### Tugas Diselesaikan
${completedWeek.length > 0 ? formatTaskList(completedWeek) : '_Belum ada_'}

### Tugas Aktif
${activeWeek.length > 0 ? formatTaskList(activeWeek) : '_Semua selesai_'}
`.trim()
}

function handleCustom(templateId: string): string {
  if (!templateId) {
    return 'Silakan tentukan template. Contoh: `/laporan custom laporan-harian`'
  }

  const template = loadTemplate(getTemplateDir(), templateId)
  if (!template) {
    return `Template "${templateId}" tidak ditemukan.`
  }

  return `Template "${templateId}" memerlukan data berikut:\n${template.metadata.variabel.map((v) => `- **${v}**`).join('\n')}\n\nGunakan AI untuk membantu mengisi: "Buatkan laporan dengan template ${templateId}"`
}

// ============================================================
// Helpers
// ============================================================

function formatTaskList(tasks: TaskData[]): string {
  if (tasks.length === 0) return '_Tidak ada tugas_'

  return tasks
    .map((t) => {
      const statusIcon =
        t.status === 'completed'
          ? '[x]'
          : t.status === 'in_progress'
            ? '[~]'
            : '[ ]'
      return `- ${statusIcon} ${t.content}`
    })
    .join('\n')
}

export default handleLaporanCommand
