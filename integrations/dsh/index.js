/**
 * dsh-markx: structured Markdown tools for DeepSeek Harness.
 *
 * Registers `markx_outline`, `markx_read`, `markx_links`,
 * `markx_diagnostics`, and `markx_edit`, each backed by the MarkX Go CLI
 * (`markx agent`). The model navigates and edits Markdown by section/block id
 * instead of reading and rewriting whole files — that structure-aware round
 * trip is the token saving.
 *
 * Reads run in the subprocess; the WRITE does not. `markx_edit` asks the CLI for
 * the complete edited document and then publishes it through `ctx.fs`, so a
 * model-driven write stays inside the harness's filesystem policy (sandbox mode
 * fence, escalation/approval, and a version guard against a concurrent
 * modification) instead of escaping it inside a spawned process.
 *
 * The package is dependency-free at runtime: tools are registered directly on
 * `ctx.tools` with raw JSON Schemas (no `@deepseek-ai/dsh-tools` import), so an
 * out-of-tree install resolves nothing beyond the injected `ctx` and Node
 * builtins. Argument validation is therefore tool-owned.
 *
 * @module dsh-markx
 */

import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { runAgent } from './agent.js'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'dsh-markx'

/** Services required by the tool suite (all provided by `@deepseek-ai/dsh-base`). */
export const inject = ['tools', 'systemPrompt', 'subprocess']

/** Last-resort resolution: a `markx` executable already on PATH. */
const DEFAULT_BINARY_PATH = 'markx'
const DEFAULT_TIMEOUT_MS = 15_000
const DEFAULT_MAX_READ_CHARS = 40_000

/** Go's GOOS names for the Node platform this plugin runs on. */
const GOOS = { win32: 'windows', darwin: 'darwin', linux: 'linux' }
/** Go's GOARCH names for the Node architecture this plugin runs on. */
const GOARCH = { x64: 'amd64', arm64: 'arm64', ia32: '386' }

/**
 * Directory holding this plugin's own files, so a binary shipped beside the
 * package is found without a machine-specific absolute path in configuration.
 * Both spellings occur: the package root (a hand-placed build) and `dist/`
 * (what `scripts/build.sh` and the release workflow emit).
 */
const PACKAGE_DIR = dirname(fileURLToPath(import.meta.url))

/**
 * Locate the markx executable. `config.binaryPath` always wins; otherwise the
 * platform-named build shipped beside this package is used, and only when none
 * exists does resolution fall back to a `markx` on PATH. The first existing
 * candidate wins, because a spawn against a missing file fails at call time
 * with a less actionable message than the start error this keeps for the
 * genuinely-nothing-installed case.
 *
 * @param {string | undefined} configured - `config.binaryPath`, when the operator set one.
 * @returns {string} an absolute path to a shipped build, or a bare `markx` name.
 */
function resolveBinaryPath(configured) {
  if (typeof configured === 'string' && configured.trim().length > 0) return configured
  const os = GOOS[process.platform]
  const arch = GOARCH[process.arch]
  if (os !== undefined && arch !== undefined) {
    const file = `markx-${os}-${arch}${process.platform === 'win32' ? '.exe' : ''}`
    for (const candidate of [join(PACKAGE_DIR, 'dist', file), join(PACKAGE_DIR, file)]) {
      if (existsSync(candidate)) return candidate
    }
  }
  return DEFAULT_BINARY_PATH
}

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

/** Shared schema fragment: one addressable block. */
const BLOCK_ITEM_SCHEMA = {
  type: 'object',
  additionalProperties: true,
  properties: {
    id: { type: 'string' },
    type: { type: 'string' },
    start_line: { type: 'integer' },
    preview: { type: 'string' },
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

/**
 * The filesystem seam every write goes through. Missing `ctx.fs` fails the call
 * instead of falling back to a subprocess write: an in-process write is what
 * keeps the sandbox fence, approval, and staleness guard applicable.
 */
function requireFs(ctx) {
  const fs = ctx.get('fs')
  if (fs === undefined) {
    throw new Error('dsh-markx: markx_edit with write requires ctx.fs (load @deepseek-ai/dsh-fs-sandbox or @deepseek-ai/dsh-fs-local); re-run without write to preview the diff')
  }
  return fs
}

/** The session workspace this call resolves relative paths against. */
function sessionCwd(exec) {
  return exec.agent?.session.header.cwd
}

/**
 * The per-call sandbox policy to stamp onto a mutation: the session's standing
 * mode plus its workspace root, exactly as `dsh-tool-fs` resolves it. A backend
 * that does not confine returns `undefined` and writes unfenced.
 */
function sandboxPolicyFor(ctx, fs, exec) {
  if (fs.sandboxMode === undefined) return undefined
  const policy = ctx.get('sandboxPolicy')
  if (policy === undefined) {
    throw new Error('dsh-markx: the mounted filesystem confines writes but ctx.sandboxPolicy is missing')
  }
  return policy.resolve(exec.agent === undefined ? {} : { session: exec.agent.session })
}

/**
 * Turn a filesystem-policy refusal into the marker the model already knows from
 * `write`/`edit`/`bash`, so a denial reads the same whichever tool hit it.
 */
function fsFailure(error, policy) {
  const code = error?.code
  if (code === 'FS_SANDBOX_DENIED' && policy !== undefined) {
    return new Error(`[sandbox: file access denied under ${policy.mode} mode]`, { cause: error })
  }
  if (code === 'FS_STALE_VERSION') {
    return new Error('dsh-markx: the file changed while the edit was being computed — re-run markx_outline and apply the edit again', { cause: error })
  }
  return error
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
    isConcurrencySafe: () => true,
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

function readTool(ctx, binaryPath, timeoutMs, maxReadChars) {
  return {
    name: 'markx_read',
    description: 'Read one section of a Markdown file by its section id (from markx_outline), returning that section\'s heading and body text — not the whole file, and not its child subsections (their ids are listed in child_ids). The result also lists the section\'s block ids, which markx_edit needs for block.insert/block.replace/block.delete. Omit section_id to read the entire file.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path to the .md or .mx file.' },
        section_id: { type: 'string', description: 'Section id from markx_outline. Omit to read the whole file.' },
      },
      required: ['path'],
    },
    timeoutMs,
    isConcurrencySafe: () => true,
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          op: { type: 'string' },
          document: DOC_SCHEMA,
          section: SECTION_ITEM_SCHEMA,
          markdown: { type: 'string' },
          blocks: { type: 'array', items: BLOCK_ITEM_SCHEMA },
          truncated: { type: 'boolean' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: formatRead(value) }],
    },
    async execute(args, exec) {
      const path = requirePath(args)
      const argv = ['agent', '--op', 'read', '--path', path]
      if (args.section_id !== undefined && args.section_id !== '') argv.push('--section', args.section_id)
      const { stdout } = await runAgent(ctx, exec, argv, undefined, binaryPath)
      const value = JSON.parse(stdout)
      // A whole-file read is unbounded by nature; cap it so one call cannot flood
      // the context, and point at the structural path that stays cheap.
      if (typeof value.markdown === 'string' && value.markdown.length > maxReadChars) {
        value.markdown = `${value.markdown.slice(0, maxReadChars)}\n\n[markx_read truncated after ${maxReadChars} characters — read individual sections by id instead]`
        value.truncated = true
      }
      return value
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
    isConcurrencySafe: () => true,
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
    isConcurrencySafe: () => true,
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
    description: 'Apply structure-aware edits to a Markdown file by section/block id and return a compact diff plus the new outline. The result also includes post-edit link and heading-anchor diagnostics (including broken references in nearby Markdown files). With write set the edited document is published through the harness filesystem (same sandbox and staleness rules as the write tool); the default previews the diff without touching the file. Operation types: section.rename, section.move, section.insert, section.delete, section.replace_content, block.insert, block.replace, block.delete — block ids come from markx_read. Prefer this over raw text edits: you address structure by id and never reproduce surrounding text.',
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
          diagnostics: { type: 'array', items: { type: 'object', additionalProperties: true } },
          link_check: { type: 'object', additionalProperties: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: formatEdit(value) }],
    },
    async execute(args, exec) {
      const path = requirePath(args)
      if (!Array.isArray(args.operations) || args.operations.length === 0) {
        badArgs('operations must be a non-empty array')
      }
      const write = args.write === true
      const fs = write ? requireFs(ctx) : undefined
      const policy = write ? sandboxPolicyFor(ctx, fs, exec) : undefined
      const cwd = policy?.workspaceRoot ?? sessionCwd(exec)

      // Read-modify-write with a version guard: the target is resolved and
      // versioned BEFORE the edit runs, so a file that changes underneath the
      // computation fails loudly instead of losing the concurrent change.
      let target
      let before
      if (write) {
        try {
          target = await fs.resolve(path, { ...cwd === undefined ? {} : { cwd }, signal: exec.signal })
          before = await fs.stat(target, exec.signal)
        } catch (error) {
          throw fsFailure(error, policy)
        }
      }

      // The CLI never writes: --emit-source returns the exact bytes to publish,
      // and this tool publishes them through ctx.fs.
      const argv = ['agent', '--op', 'edit', '--path', path]
      if (cwd) argv.push('--workspace', cwd)
      if (write) argv.push('--emit-source')
      const { stdout } = await runAgent(ctx, exec, argv, JSON.stringify(args.operations), binaryPath)
      const value = JSON.parse(stdout)
      const edited = value.source
      // The full document is a means to the write, not part of the tool's
      // canonical result — keep it out of the logged value.
      delete value.source
      value.written = false
      if (!write) return value

      if (typeof edited !== 'string') {
        throw new Error('dsh-markx: markx did not return the edited document (is the markx binary older than the --emit-source flag?)')
      }
      const intent = before === undefined
        ? { kind: 'createIfAbsent' }
        : { kind: 'replaceIfVersion', version: before.version }
      try {
        await fs.writeText(target, edited, intent, exec.signal, policy)
      } catch (error) {
        throw fsFailure(error, policy)
      }
      value.written = true
      return value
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

function formatRead(value) {
  const markdown = typeof value?.markdown === 'string' ? value.markdown : ''
  const blocks = value?.blocks ?? []
  if (blocks.length === 0) return markdown
  const lines = [markdown, '', 'block ids (for markx_edit block.* operations):']
  for (const block of blocks) {
    const preview = block.preview ? ` — ${block.preview}` : ''
    lines.push(`  ${block.id}  ${block.type ?? ''}${preview}`)
  }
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
  if (value?.link_check?.broken) bits.push(`${value.link_check.broken} broken link/anchor diagnostics`)
  if (bits.length > 0) parts.push(bits.join(', '))
  for (const change of value?.changes ?? []) {
    const detail = (change.changes ?? []).join(', ')
    const title = change.title ? ` "${change.title}"` : ''
    parts.push(`${change.status} ${change.id}${title}${detail ? ` (${detail})` : ''}`)
  }
  for (const diagnostic of value?.diagnostics ?? []) {
    const where = diagnostic.path ? `${diagnostic.path}:${diagnostic.start_line ?? '?'}` : `line ${diagnostic.start_line ?? '?'}`
    parts.push(`[${diagnostic.severity ?? 'error'}] ${diagnostic.code}: ${diagnostic.message} (${where})`)
  }
  return parts.join('\n')
}

/**
 * Register the markx tool suite. The executable is located by
 * {@link resolveBinaryPath}: `config.binaryPath` when set, else the
 * platform-named build shipped beside this package (`dist/` first), else a
 * `markx` on PATH. Resolution happens at load, is non-throwing, and never
 * stats the binary's usability, so registration succeeds even when nothing is
 * installed — a missing binary fails the first tool call, not plugin load.
 * `markx_edit` writes through `ctx.fs`, which is read at call time (not
 * injected) so a composition without a filesystem still gets the four
 * read-only tools.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context; registrations are effects scoped to this plugin.
 * @param {{ binaryPath?: string, timeoutMs?: number, maxReadChars?: number }} [config] - raw plugin config.
 */
export function apply(ctx, config = {}) {
  const binaryPath = resolveBinaryPath(config.binaryPath)
  const timeoutMs = positiveInt(config.timeoutMs ?? DEFAULT_TIMEOUT_MS, 'timeoutMs')
  const maxReadChars = positiveInt(config.maxReadChars ?? DEFAULT_MAX_READ_CHARS, 'maxReadChars')

  ctx.systemPrompt.section({
    name: 'tool:markx',
    order: 100,
    text: 'Markdown files (.md or .mx) are handled with the markx_* tools by default — do NOT use read/edit/bash on Markdown unless the task needs something markx cannot do. markx_outline first for structure and section ids; markx_read one section by id (never read a whole Markdown file); markx_links / markx_diagnostics for references and structural problems; markx_edit to change the document by section/block id, with write set only when the change should be published. Section ids derive from the file path and heading text, so re-run markx_outline after inserting, moving, or renaming headings, and after any write.',
  })

  ctx.tools.register(outlineTool(ctx, binaryPath, timeoutMs))
  ctx.tools.register(readTool(ctx, binaryPath, timeoutMs, maxReadChars))
  ctx.tools.register(linksTool(ctx, binaryPath, timeoutMs))
  ctx.tools.register(diagnosticsTool(ctx, binaryPath, timeoutMs))
  ctx.tools.register(editTool(ctx, binaryPath, timeoutMs))
}
