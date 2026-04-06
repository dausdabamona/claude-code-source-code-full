/**
 * Productivity Platform
 *
 * An integrated productivity suite built on top of Claude Code's
 * infrastructure. Provides document creation, task management,
 * document organization, and report generation — all working
 * locally without requiring an AI API.
 *
 * Features:
 *   /surat   — Create letters and official documents from templates
 *   /tugas   — Manage tasks with priority and progress tracking
 *   /dokumen — Search, organize, and tag documents
 *   /laporan — Auto-generate daily/weekly reports
 *
 * Configuration:
 *   ~/.productivity/config.json — Organization info, paths, locale
 *   ~/.productivity/tasks.json  — Task persistence
 *   ~/.productivity/documents.json — Document index
 */

export { handleSuratCommand } from './commands/surat.js'
export { handleTugasCommand } from './commands/tugas.js'
export { handleDokumenCommand } from './commands/dokumen.js'
export { handleLaporanCommand } from './commands/laporan.js'

export {
  loadTemplates,
  loadTemplate,
  renderTemplate,
  generateDocument,
  getRequiredVariables,
  loadDocumentIndex,
  addToDocumentIndex,
} from './templateEngine.js'

export {
  loadConfig,
  saveConfig,
  getTemplateDir,
  getOutputDir,
  getIndexPath,
} from './config.js'

export type { Template, TemplateMetadata, DocumentData, GeneratedDocument } from './templateEngine.js'
export type { ProductivityConfig } from './config.js'
