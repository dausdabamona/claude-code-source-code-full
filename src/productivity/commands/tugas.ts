/**
 * /tugas Command — Task Manager
 *
 * Usage:
 *   /tugas                    — Show all tasks
 *   /tugas buat <deskripsi>   — Create a new task
 *   /tugas selesai <id>       — Mark task as completed
 *   /tugas hapus <id>         — Delete a task
 *   /tugas hari-ini           — Show today's tasks
 *
 * Uses a simple JSON file for persistence — no API needed.
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs'
import { join } from 'path'
import { homedir } from 'os'

// ============================================================
// Types
// ============================================================

export interface Task {
  id: string
  content: string
  status: 'pending' | 'in_progress' | 'completed'
  priority: 'tinggi' | 'sedang' | 'rendah'
  category: string
  createdAt: string
  updatedAt: string
  dueDate?: string
  assignee?: string
}

interface TaskStore {
  tasks: Task[]
}

// ============================================================
// Persistence
// ============================================================

const TASKS_DIR = join(homedir(), '.productivity')
const TASKS_FILE = join(TASKS_DIR, 'tasks.json')

function loadTasks(): TaskStore {
  if (!existsSync(TASKS_FILE)) {
    return { tasks: [] }
  }
  try {
    return JSON.parse(readFileSync(TASKS_FILE, 'utf-8')) as TaskStore
  } catch {
    return { tasks: [] }
  }
}

function saveTasks(store: TaskStore): void {
  if (!existsSync(TASKS_DIR)) {
    mkdirSync(TASKS_DIR, { recursive: true })
  }
  writeFileSync(TASKS_FILE, JSON.stringify(store, null, 2), 'utf-8')
}

// ============================================================
// Command Handler
// ============================================================

export async function handleTugasCommand(args: string): Promise<string> {
  const parts = args.trim().split(/\s+/)
  const subcommand = parts[0] || 'list'

  switch (subcommand) {
    case 'list':
      return handleList()

    case 'buat':
      return handleBuat(parts.slice(1).join(' '))

    case 'selesai':
      return handleSelesai(parts[1] || '')

    case 'mulai':
      return handleMulai(parts[1] || '')

    case 'hapus':
      return handleHapus(parts[1] || '')

    case 'hari-ini':
      return handleHariIni()

    case 'minggu-ini':
      return handleMingguIni()

    case 'help':
    default:
      if (subcommand !== 'help' && subcommand !== 'list') {
        // Treat unknown subcommand as task creation
        return handleBuat(args.trim())
      }
      return getHelp()
  }
}

function getHelp(): string {
  return `
## /tugas — Task Manager

### Perintah:
| Perintah | Fungsi |
|----------|--------|
| \`/tugas\` | Lihat semua tugas |
| \`/tugas buat <deskripsi>\` | Buat tugas baru |
| \`/tugas selesai <id>\` | Tandai tugas selesai |
| \`/tugas mulai <id>\` | Tandai tugas sedang dikerjakan |
| \`/tugas hapus <id>\` | Hapus tugas |
| \`/tugas hari-ini\` | Tugas untuk hari ini |
| \`/tugas minggu-ini\` | Ringkasan tugas minggu ini |

### Contoh:
\`\`\`
/tugas buat Review laporan bulanan
/tugas buat [tinggi] Kirim proposal ke klien
/tugas selesai task-1
\`\`\`

_Tambahkan [tinggi], [sedang], atau [rendah] untuk set prioritas._
`.trim()
}

function handleList(): string {
  const store = loadTasks()

  if (store.tasks.length === 0) {
    return 'Belum ada tugas. Buat tugas baru dengan `/tugas buat <deskripsi>`'
  }

  const pending = store.tasks.filter((t) => t.status === 'pending')
  const inProgress = store.tasks.filter((t) => t.status === 'in_progress')
  const completed = store.tasks.filter(
    (t) => t.status === 'completed',
  )

  const lines = ['## Daftar Tugas\n']

  if (inProgress.length > 0) {
    lines.push('### Sedang Dikerjakan')
    inProgress.forEach((t) => lines.push(formatTask(t)))
    lines.push('')
  }

  if (pending.length > 0) {
    lines.push('### Menunggu')
    pending.forEach((t) => lines.push(formatTask(t)))
    lines.push('')
  }

  if (completed.length > 0) {
    lines.push(`### Selesai (${completed.length} tugas)`)
    completed.slice(-5).forEach((t) => lines.push(formatTask(t)))
    if (completed.length > 5) {
      lines.push(`_...dan ${completed.length - 5} tugas lainnya_`)
    }
  }

  lines.push('')
  lines.push(
    `**Total:** ${store.tasks.length} tugas (${pending.length} menunggu, ${inProgress.length} dikerjakan, ${completed.length} selesai)`,
  )

  return lines.join('\n')
}

function handleBuat(description: string): string {
  if (!description) {
    return 'Silakan berikan deskripsi tugas. Contoh: `/tugas buat Review dokumen`'
  }

  // Parse priority from brackets: [tinggi], [sedang], [rendah]
  let priority: Task['priority'] = 'sedang'
  const priorityMatch = description.match(/\[(tinggi|sedang|rendah)\]/i)
  if (priorityMatch) {
    priority = priorityMatch[1]!.toLowerCase() as Task['priority']
    description = description.replace(priorityMatch[0], '').trim()
  }

  const store = loadTasks()
  const id = `task-${store.tasks.length + 1}`
  const now = new Date().toISOString()

  const task: Task = {
    id,
    content: description,
    status: 'pending',
    priority,
    category: 'umum',
    createdAt: now,
    updatedAt: now,
  }

  store.tasks.push(task)
  saveTasks(store)

  const priorityLabel =
    priority === 'tinggi' ? 'TINGGI' : priority === 'rendah' ? 'Rendah' : 'Sedang'

  return `Tugas dibuat: **${id}** — ${description} [${priorityLabel}]`
}

function handleSelesai(id: string): string {
  if (!id) return 'Silakan berikan ID tugas. Contoh: `/tugas selesai task-1`'

  const store = loadTasks()
  const task = store.tasks.find((t) => t.id === id)

  if (!task) return `Tugas "${id}" tidak ditemukan.`

  task.status = 'completed'
  task.updatedAt = new Date().toISOString()
  saveTasks(store)

  return `Tugas selesai: **${id}** — ~~${task.content}~~`
}

function handleMulai(id: string): string {
  if (!id) return 'Silakan berikan ID tugas. Contoh: `/tugas mulai task-1`'

  const store = loadTasks()
  const task = store.tasks.find((t) => t.id === id)

  if (!task) return `Tugas "${id}" tidak ditemukan.`

  task.status = 'in_progress'
  task.updatedAt = new Date().toISOString()
  saveTasks(store)

  return `Tugas dimulai: **${id}** — ${task.content}`
}

function handleHapus(id: string): string {
  if (!id) return 'Silakan berikan ID tugas. Contoh: `/tugas hapus task-1`'

  const store = loadTasks()
  const idx = store.tasks.findIndex((t) => t.id === id)

  if (idx === -1) return `Tugas "${id}" tidak ditemukan.`

  const removed = store.tasks.splice(idx, 1)[0]!
  saveTasks(store)

  return `Tugas dihapus: **${id}** — ${removed.content}`
}

function handleHariIni(): string {
  const store = loadTasks()
  const today = new Date().toISOString().slice(0, 10)

  const todayTasks = store.tasks.filter(
    (t) =>
      t.status !== 'completed' ||
      (t.status === 'completed' && t.updatedAt.startsWith(today)),
  )

  if (todayTasks.length === 0) {
    return 'Tidak ada tugas untuk hari ini. Buat tugas baru dengan `/tugas buat`'
  }

  const lines = [
    `## Tugas Hari Ini — ${new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}\n`,
  ]

  const active = todayTasks.filter((t) => t.status !== 'completed')
  const done = todayTasks.filter(
    (t) => t.status === 'completed' && t.updatedAt.startsWith(today),
  )

  if (active.length > 0) {
    lines.push('### Aktif')
    active
      .sort((a, b) => priorityOrder(a.priority) - priorityOrder(b.priority))
      .forEach((t) => lines.push(formatTask(t)))
    lines.push('')
  }

  if (done.length > 0) {
    lines.push('### Diselesaikan Hari Ini')
    done.forEach((t) => lines.push(formatTask(t)))
  }

  return lines.join('\n')
}

function handleMingguIni(): string {
  const store = loadTasks()
  const now = new Date()
  const weekStart = new Date(now)
  weekStart.setDate(now.getDate() - now.getDay())
  const weekStartStr = weekStart.toISOString().slice(0, 10)

  const weekTasks = store.tasks.filter(
    (t) => t.createdAt >= weekStartStr || t.updatedAt >= weekStartStr,
  )

  const completed = weekTasks.filter((t) => t.status === 'completed')
  const active = weekTasks.filter((t) => t.status !== 'completed')

  return `
## Ringkasan Minggu Ini

- **Tugas aktif:** ${active.length}
- **Tugas selesai:** ${completed.length}
- **Total:** ${weekTasks.length}

### Aktif
${active.length > 0 ? active.map(formatTask).join('\n') : '_Tidak ada tugas aktif_'}

### Selesai Minggu Ini
${completed.length > 0 ? completed.map(formatTask).join('\n') : '_Belum ada tugas selesai_'}
`.trim()
}

// ============================================================
// Helpers
// ============================================================

function formatTask(task: Task): string {
  const statusIcon =
    task.status === 'completed'
      ? '[x]'
      : task.status === 'in_progress'
        ? '[~]'
        : '[ ]'

  const priorityIcon =
    task.priority === 'tinggi'
      ? '(!)'
      : task.priority === 'rendah'
        ? '(-)'
        : ''

  const content =
    task.status === 'completed' ? `~~${task.content}~~` : task.content

  return `- ${statusIcon} **${task.id}** ${priorityIcon} ${content}`
}

function priorityOrder(p: Task['priority']): number {
  return p === 'tinggi' ? 0 : p === 'sedang' ? 1 : 2
}

export default handleTugasCommand
