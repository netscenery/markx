/**
 * dsh-markx: structured Markdown tools for DeepSeek Harness.
 *
 * Registers `markx_outline`, `markx_read`, `markx_links`,
 * `markx_diagnostics`, and `markx_edit`, each backed by the MarkX Go CLI
 * (`markx agent`). The model navigates and edits Markdown by section/block id
 * instead of reading and rewriting whole files — that structure-aware round
 * trip is the token saving.
 *
 * The package is dependency-free at runtime: tools are registered directly on
 * `ctx.tools` with raw JSON Schemas (no `@deepseek-ai/dsh-tools` import), so an
 * out-of-tree install resolves nothing beyond the injected `ctx` and Node
 * builtins. Argument validation is therefore tool-owned.
 *
 * @module dsh-markx
 */

import { runAgent } from './agent.js'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'dsh-markx'

/** Services required by the tool suite (all provided by `@deepseek-ai/dsh-base`). */
export const inject = ['tools', 'systemPrompt', 'subprocess']

const DEFAULT_BINARY_PATH = 'markx'
const DEFAULT_TIMEOUT_MS = 15_000

const EDIT_OP_TYPES = [
  'section.rename',
  'section.move',
  'section.insert',
  'section.delete',
  'section.replace_content',
  'block.insert',
  'block.replace',
  'block.delete',
]

/** Shared schema fragment: one section summary item. */
const SECTION_ITEM_SCHEMA = {
  type: 'object',
  additionalProperties: true,
  properties: {
    id: { type: 'string' },
    level: { type: 'integer' },
    number: { type: 'string' },
    title: { type: 'string' },
    parent_id: { type: 'string' },
    child_ids: { type: 'array', items: { type: 'string' } },
  },
}

/** Shared schema fragment: the compact document header. */
const DOC_SCHEMA = {
  type: 'object',
  additionalProperties: true,
  properties: {
    id: { type: 'string' },
    path: { type: 'string' },
    title: { type: 'string' },
  },
}

/** Throw a tool argument error (surfaces to the model as a failed call). */
function badArgs(message) {
  throw new Error(`dsh-markx: ${message}`)
}

function requirePath(args) {
  if (typeof args !== 'object' || args === null || typeof args.path !== 'string' || args.path.trim().length === 0) {
    badArgs('path must be a non-empty string')
  }
  return args.path
}

function positiveInt(value, field) {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`dsh-markx: ${field} must be a positive integer`)
  }
  return value
}

function outlineTool(ctx, binaryPath, timeoutMs) {
  return {
    name: 'markx_outline',
    description: 'Read the structure of a Markdown file without its body: the document title plus a list of sections (id, level, number, title, parent/child ids) and block/link/diagnostic counts. Use the returned section ids with markx_read and markx_edit.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path to the .md or .mx file. Resolved against the session workspace.' },
      },
      required: ['path'],
    },
    timeoutMs,
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          op: { type: 'string' },
          document: DOC_SCHEMA,
          sections: { type: 'array', items: SECTION_ITEM_SCHEMA },
          summary: { type: 'object', additionalProperties: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: formatOutline(value) }],
    },
    async execute(args, exec) {
      const path = requirePath(args)
      const { stdout } = await runAgent(ctx, exec, ['agent', '--op', 'outline', '--path', path], undefined, binaryPath)
      return JSON.parse(stdout)
    },
  }
}

function readTool(ctx, binaryPath, timeoutMs) {
  return {
    name: 'markx_read',
    description: 'Read one section of a Markdown file by its section id (from markx_outline), returning only that section\'s heading and body text — not the whole file, and not its child subsections (their ids are listed in child_ids). Omit section_id to read the entire file.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path to the .md or .mx file.' },
        section_id: { type: 'string', description: 'Section id from markx_outline. Omit to read the whole file.' },
      },
      required: ['path'],
    },
    timeoutMs,
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          op: { type: 'string' },
          document: DOC_SCHEMA,
          section: SECTION_ITEM_SCHEMA,
          markdown: { type: 'string' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: typeof value.markdown === 'string' ? value.markdown : '' }],
    },
    async execute(args, exec) {
      const path = requirePath(args)
      const argv = ['agent', '--op', 'read', '--path', path]
      if (args.section_id !== undefined && args.section_id !== '') argv.push('--section', args.section_id)
      const { stdout } = await runAgent(ctx, exec, argv, undefined, binaryPath)
      return JSON.parse(stdout)
    },
  }
}

function linksTool(ctx, binaryPath, timeoutMs) {
  return {
    name: 'markx_links',
    description: 'List every link in a Markdown file with its resolution status: internal (points at a section id), external, or broken. Use this instead of grep when you need the document\'s references.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path to the .md or .mx file.' },
      },
      required: ['path'],
    },
    timeoutMs,
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          op: { type: 'string' },
          document: DOC_SCHEMA,
          links: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: true,
              properties: {
                id: { type: 'string' },
                text: { type: 'string' },
                href: { type: 'string' },
                kind: { type: 'string' },
                status: { type: 'string' },
                source_section_id: { type: 'string' },
                target_kind: { type: 'string' },
                target_section_id: { type: 'string' },
              },
            },
          },
          summary: { type: 'object', additionalProperties: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: formatLinks(value) }],
    },
    async execute(args, exec) {
      const path = requirePath(args)
      const { stdout } = await runAgent(ctx, exec, ['agent', '--op', 'links', '--path', path], undefined, binaryPath)
      return JSON.parse(stdout)
    },
  }
}

function diagnosticsTool(ctx, binaryPath, timeoutMs) {
  return {
    name: 'markx_diagnostics',
    description: 'Report MarkX diagnostics for a Markdown file: broken links, hard-coded section numbers, duplicate headings, and other structural problems, each with severity, code, and line number.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path to the .md or .mx file.' },
      },
      required: ['path'],
    },
    timeoutMs,
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          op: { type: 'string' },
          document: DOC_SCHEMA,
          diagnostics: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: true,
              properties: {
                id: { type: 'string' },
                severity: { type: 'string' },
                code: { type: 'string' },
                message: { type: 'string' },
                start_line: { type: 'integer' },
                related_section_ids: { type: 'array', items: { type: 'string' } },
              },
            },
          },
          summary: { type: 'object', additionalProperties: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: formatDiagnostics(value) }],
    },
    async execute(args, exec) {
      const path = requirePath(args)
      const { stdout } = await runAgent(ctx, exec, ['agent', '--op', 'diagnostics', '--path', path], undefined, binaryPath)
      return JSON.parse(stdout)
    },
  }
}

function editTool(ctx, binaryPath, timeoutMs) {
  return {
    name: 'markx_edit',
    description: 'Apply structure-aware edits to a Markdown file by section/block id and return a compact diff plus the new outline. When write is true the file is updated in place. Operation types: section.rename, section.move, section.insert, section.delete, section.replace_content, block.insert, block.replace, block.delete. Prefer this over raw text edits — you address structure by id and never reproduce surrounding text.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path to the .md or .mx file to edit.' },
        operations: {
          type: 'array',
          description: 'Ordered edit operations to apply.',
          items: {
            type: 'object',
            additionalProperties: true,
            properties: {
              type: { type: 'string', enum: EDIT_OP_TYPES, description: 'Operation type.' },
              section_id: { type: 'string', description: 'Target section id.' },
              parent_id: { type: 'string', description: 'Parent section id (move/insert).' },
              after_section_id: { type: 'string', description: 'Insert/move after this section id.' },
              block_id: { type: 'string', description: 'Target block id (block.replace/block.delete).' },
              after_block_id: { type: 'string', description: 'Insert block after this block id.' },
              title: { type: 'string', description: 'New section title (rename/insert).' },
              content: { type: 'string', description: 'Markdown content.' },
              level: { type: 'integer', description: 'Heading level 1-6 (move/insert).' },
            },
          },
        },
        write: { type: 'boolean', description: 'Write the edited draft back to the file. Default false (preview only).' },
      },
      required: ['path', 'operations'],
    },
    timeoutMs,
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          op: { type: 'string' },
          written: { type: 'boolean' },
          document: DOC_SCHEMA,
          summary: { type: 'object', additionalProperties: true },
          changes: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: true,
              properties: {
                id: { type: 'string' },
                status: { type: 'string' },
                title: { type: 'string' },
                changes: { type: 'array', items: { type: 'string' } },
              },
            },
          },
          sections: { type: 'array', items: SECTION_ITEM_SCHEMA },
        },
      },
      render: (_args, value) => [{ type: 'text', text: formatEdit(value) }],
    },
    async execute(args, exec) {
      const path = requirePath(args)
      if (!Array.isArray(args.operations) || args.operations.length === 0) {
        badArgs('operations must be a non-empty array')
      }
      const argv = ['agent', '--op', 'edit', '--path', path]
      if (args.write === true) argv.push('--write')
      const { stdout } = await runAgent(ctx, exec, argv, JSON.stringify(args.operations), binaryPath)
      return JSON.parse(stdout)
    },
  }
}

function formatOutline(value) {
  const title = value?.document?.title ?? value?.document?.path ?? ''
  const lines = [`# ${title}`]
  for (const section of value?.sections ?? []) {
    const indent = '  '.repeat(Math.max(0, (section.level ?? 1) - 1))
    const number = section.number ? `${section.number} ` : ''
    lines.push(`${indent}${number}${section.title ?? ''}  (${section.id})`)
  }
  const summary = value?.summary ?? {}
  lines.push('', `${summary.sections ?? 0} sections, ${summary.links ?? 0} links, ${summary.diagnostics ?? 0} diagnostics`)
  return lines.join('\n')
}

function formatLinks(value) {
  const summary = value?.summary ?? {}
  const lines = [`${summary.total ?? 0} links (${summary.internal ?? 0} internal, ${summary.external ?? 0} external, ${summary.broken ?? 0} broken)`]
  for (const link of value?.links ?? []) {
    const status = link.target_kind === undefined
      ? 'BROKEN'
      : link.target_kind === 'external'
        ? 'external'
        : `-> ${link.target_section_id ?? ''}`
    lines.push(`${link.text ?? ''}  ${link.href ?? ''}  [${status}]`)
  }
  return lines.join('\n')
}

function formatDiagnostics(value) {
  const summary = value?.summary ?? {}
  const lines = [`${summary.errors ?? 0} errors, ${summary.warnings ?? 0} warnings, ${summary.info ?? 0} info`]
  for (const diagnostic of value?.diagnostics ?? []) {
    lines.push(`[${diagnostic.severity}] ${diagnostic.code}: ${diagnostic.message} (line ${diagnostic.start_line})`)
  }
  return lines.join('\n')
}

function formatEdit(value) {
  const target = value?.document?.path ?? ''
  const parts = [value?.written ? `Updated ${target}` : `Preview of edits to ${target}`]
  const summary = value?.summary ?? {}
  const bits = []
  if (summary.sections_added) bits.push(`${summary.sections_added} sections added`)
  if (summary.sections_removed) bits.push(`${summary.sections_removed} sections removed`)
  if (summary.sections_changed) bits.push(`${summary.sections_changed} sections changed`)
  if (summary.blocks_added) bits.push(`${summary.blocks_added} blocks added`)
  if (summary.blocks_removed) bits.push(`${summary.blocks_removed} blocks removed`)
  if (summary.blocks_modified) bits.push(`${summary.blocks_modified} blocks modified`)
  if (summary.links_broken) bits.push(`${summary.links_broken} links broken`)
  if (bits.length > 0) parts.push(bits.join(', '))
  for (const change of value?.changes ?? []) {
    const detail = (change.changes ?? []).join(', ')
    const title = change.title ? ` "${change.title}"` : ''
    parts.push(`${change.status} ${change.id}${title}${detail ? ` (${detail})` : ''}`)
  }
  return parts.join('\n')
}

/**
 * Register the markx tool suite. The `markx` binary is resolved from
 * `config.binaryPath` (default: `markx` on PATH), so registration succeeds even
 * when the binary is not yet installed — a missing binary fails the first tool
 * call, not plugin load.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context; registrations are effects scoped to this plugin.
 * @param {{ binaryPath?: string, timeoutMs?: number }} [config] - raw plugin config.
 */
export function apply(ctx, config = {}) {
  const binaryPath = typeof config.binaryPath === 'string' && config.binaryPath.trim().length > 0
    ? config.binaryPath
    : DEFAULT_BINARY_PATH
  const timeoutMs = positiveInt(config.timeoutMs ?? DEFAULT_TIMEOUT_MS, 'timeoutMs')

  ctx.systemPrompt.section({
    name: 'tool:markx',
    order: 105,
    text: 'For Markdown files, prefer the markx_* tools over raw read/edit: markx_outline lists sections with ids; markx_read reads one section by id; markx_links and markx_diagnostics expose references and problems; markx_edit edits by section/block id and returns a compact diff. Section ids derive from the file path and heading text, so re-run markx_outline after moving or renaming headings.',
  })

  ctx.tools.register(outlineTool(ctx, binaryPath, timeoutMs))
  ctx.tools.register(readTool(ctx, binaryPath, timeoutMs))
  ctx.tools.register(linksTool(ctx, binaryPath, timeoutMs))
  ctx.tools.register(diagnosticsTool(ctx, binaryPath, timeoutMs))
  ctx.tools.register(editTool(ctx, binaryPath, timeoutMs))
}
