#!/usr/bin/env node
/**
 * markx-mcp: a dependency-free MCP stdio server for the MarkX engine.
 *
 * Exposes the same five structure-aware tools as the dsh plugin
 * (integrations/dsh), each backed by the MarkX Go CLI (`markx agent`):
 *
 *   - markx_outline      document structure + section ids
 *   - markx_read         one section's text + its block ids (or whole file)
 *   - markx_links        all links with internal/external/broken status
 *   - markx_diagnostics  broken links, hard-coded numbers, duplicate headings
 *   - markx_edit         structure-aware edits by section/block id
 *
 * The model navigates and edits Markdown by section/block id instead of
 * reading and rewriting whole files — that structure-aware round trip is the
 * token saving.
 *
 * Transport: MCP over stdio (JSON-RPC 2.0, newline-delimited), implemented
 * directly on Node builtins so the server runs anywhere Node >= 18 runs,
 * with zero npm dependencies. Reads run the CLI as a subprocess with a plain
 * argv vector — never a shell — so no quoting exists.
 *
 * Writes: `markx_edit` with write:true asks the CLI for the complete edited
 * document (`--emit-source`) and publishes those bytes itself, guarded by a
 * content-hash version check taken BEFORE the edit is computed, so a file
 * that changed underneath the operation fails with a re-read hint instead of
 * silently discarding the concurrent change. Hosts keep their own approval
 * and sandbox policies on top of the tool call.
 *
 * Binary resolution (same rules as the dsh plugin):
 *   1. $MARKX_BINARY, when set to a non-empty string,
 *   2. a platform-named build shipped beside this package
 *      (dist/markx-<os>-<arch>[.exe], then the package root),
 *   3. a `markx` on PATH.
 * Resolution is lazy: a missing binary fails the first tool call with an
 * actionable message, not server start.
 *
 * @module markx-mcp
 */

import { spawn } from 'node:child_process'
import { chmodSync, existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const SERVER_NAME = 'markx-mcp'
const PROTOCOL_VERSION = '2025-03-26' // echoed back from the client's initialize

const OUTPUT_MAX_BYTES = 20_000_000
const STDERR_MAX_BYTES = 64 * 1024
const DEFAULT_TIMEOUT_MS = 15_000
const DEFAULT_MAX_READ_CHARS = 40_000

/** Go's GOOS names for the Node platform this server runs on. */
const GOOS = { win32: 'windows', darwin: 'darwin', linux: 'linux' }
/** Go's GOARCH names for the Node architecture this server runs on. */
const GOARCH = { x64: 'amd64', arm64: 'arm64', ia32: '386' }

/**
 * Directory holding this package's own files, so a binary shipped beside the
 * package is found without a machine-specific absolute path. Both spellings
 * occur: the package root (a hand-placed build) and `dist/` (what
 * integrations/dsh/scripts/build.sh emits).
 */
const PACKAGE_DIR = dirname(fileURLToPath(import.meta.url))

/**
 * Report the npm package version on MCP initialize so the handshake cannot
 * drift from package.json. Host-plugin copies of this file sit beside their
 * own package.json and follow the same rule.
 *
 * @returns {string}
 */
function readServerVersion() {
  const pkgPath = join(PACKAGE_DIR, 'package.json')
  let pkg
  try {
    pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`markx-mcp could not read version from ${pkgPath}: ${detail}`)
  }
  if (typeof pkg?.version !== 'string' || pkg.version.trim().length === 0) {
    throw new Error(`markx-mcp package.json is missing a version field: ${pkgPath}`)
  }
  return pkg.version.trim()
}

const SERVER_VERSION = readServerVersion()

/**
 * Locate the markx executable lazily, following the dsh plugin's rules.
 *
 * @returns {string} an absolute path to a shipped build, or a bare `markx` name.
 */
function resolveBinaryPath() {
  const configured = process.env.MARKX_BINARY
  if (typeof configured === 'string' && configured.trim().length > 0) return configured.trim()
  const os = GOOS[process.platform]
  const arch = GOARCH[process.arch]
  if (os !== undefined && arch !== undefined) {
    const file = `markx-${os}-${arch}${process.platform === 'win32' ? '.exe' : ''}`
    for (const candidate of [join(PACKAGE_DIR, 'dist', file), join(PACKAGE_DIR, file)]) {
      if (!existsSync(candidate)) continue
      // npm pack and some unpackers drop the executable bit on Unix. Restore it
      // so a bundled binary from `npx markx-mcp` can actually spawn.
      if (process.platform !== 'win32') {
        try {
          chmodSync(candidate, 0o755)
        } catch {
          // Read-only install locations still work when the bit is already set.
        }
      }
      return candidate
    }
  }
  return 'markx'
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

/* ------------------------------------------------------------------ */
/* Tool schemas                                                        */
/* ------------------------------------------------------------------ */

const PATH_PROPERTY = {
  type: 'string',
  description:
    'Path to a .md, .markdown, or .mx file. Relative paths resolve against the server working directory. Other file types are refused.',
}

const TOOLS = [
  {
    name: 'markx_outline',
    description:
      'Read the structure of a Markdown file without its body: the document title plus a list of sections (id, level, number, title, parent/child ids) and block/link/diagnostic counts. Use the returned section ids with markx_read and markx_edit. Call this FIRST whenever you need to understand or change a Markdown document.',
    inputSchema: {
      type: 'object',
      properties: { path: PATH_PROPERTY },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'markx_read',
    description:
      "Read one section of a Markdown file by its section id (from markx_outline), returning that section's heading and body text — not the whole file, and not its child subsections (their ids are listed in child_ids). The result also lists the section's block ids, which markx_edit needs for block.insert/block.replace/block.delete. Omit section_id to read the entire file (capped; prefer section reads).",
    inputSchema: {
      type: 'object',
      properties: {
        path: PATH_PROPERTY,
        section_id: {
          type: 'string',
          description: 'Section id from markx_outline. Omit to read the whole file.',
        },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'markx_links',
    description:
      "List every link in a Markdown file with its resolution status: internal (points at a section id), external, or broken. Use this instead of grep when you need the document's references.",
    inputSchema: {
      type: 'object',
      properties: { path: PATH_PROPERTY },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'markx_diagnostics',
    description:
      'Report MarkX diagnostics for a Markdown file: broken links, hard-coded section numbers, duplicate headings, and other structural problems, each with severity, code, and line number.',
    inputSchema: {
      type: 'object',
      properties: { path: PATH_PROPERTY },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'markx_edit',
    description:
      'Apply structure-aware edits to a Markdown file by section/block id and return a compact summary plus the new outline. The result also includes post-edit link and heading-anchor diagnostics (including broken references in nearby Markdown files) so stale links are visible without another round-trip. Operation types: section.rename, section.move, section.insert, section.delete, section.replace_content, block.insert, block.replace, block.delete — block ids come from markx_read. With write set, the edited document replaces the file (guarded against concurrent modification); the default previews the change without touching the file. Prefer this over raw text edits: you address structure by id and never reproduce surrounding text.',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Path to the .md or .mx file to edit.',
        },
        operations: {
          type: 'array',
          description: 'Ordered edit operations to apply.',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: EDIT_OP_TYPES, description: 'Operation type.' },
              section_id: { type: 'string', description: 'Target section id.' },
              parent_id: { type: 'string', description: 'Parent section id (move/insert).' },
              after_section_id: {
                type: 'string',
                description: 'Insert/move after this section id.',
              },
              block_id: { type: 'string', description: 'Target block id (block.replace/block.delete).' },
              after_block_id: {
                type: 'string',
                description: 'Insert block after this block id.',
              },
              title: { type: 'string', description: 'New section title (rename/insert).' },
              content: { type: 'string', description: 'Markdown content.' },
              level: { type: 'integer', description: 'Heading level 1-6 (move/insert).' },
            },
            required: ['type'],
            additionalProperties: true,
          },
        },
        write: {
          type: 'boolean',
          description:
            'Write the edited document back to the file. Default false (preview only).',
        },
      },
      required: ['path', 'operations'],
      additionalProperties: false,
    },
  },
]

/* ------------------------------------------------------------------ */
/* Argument validation (the server owns it — MCP does not validate)    */
/* ------------------------------------------------------------------ */

function badArgs(message) {
  const error = new Error(`markx: ${message}`)
  error.isToolError = true
  return error
}

const MARKDOWN_FILE = /\.(?:md|markdown|mx)$/i

function requirePath(args) {
  if (
    typeof args !== 'object' ||
    args === null ||
    typeof args.path !== 'string' ||
    args.path.trim().length === 0
  ) {
    throw badArgs('path must be a non-empty string')
  }
  if (!MARKDOWN_FILE.test(args.path)) {
    throw badArgs('path must be a .md, .markdown, or .mx file')
  }
  return args.path
}

function requireOperations(args) {
  if (!Array.isArray(args.operations) || args.operations.length === 0) {
    throw badArgs('operations must be a non-empty array')
  }
  for (const op of args.operations) {
    if (typeof op !== 'object' || op === null || typeof op.type !== 'string') {
      throw badArgs('every operation must be an object with a "type"')
    }
    if (!EDIT_OP_TYPES.includes(op.type)) {
      throw badArgs(`unknown operation type "${op.type}" (want one of: ${EDIT_OP_TYPES.join(', ')})`)
    }
  }
}

/* ------------------------------------------------------------------ */
/* Subprocess seam: run `markx agent` with a plain argv vector         */
/* ------------------------------------------------------------------ */

function errorDetail(error) {
  return error instanceof Error ? error.message : String(error)
}

function isMissingExecutable(error) {
  const code = error?.code
  if (code === 'ENOENT' || code === 'EACCES') return true
  return /\bENOENT\b|\bEACCES\b|not found/i.test(errorDetail(error))
}

function startFailure(error, binaryPath) {
  return badArgs(
    `markx could not start: the binary "${binaryPath}" was not found or is not executable ` +
      '(build it with `go build -o markx ./cmd/markx`, put it on PATH, drop it beside this ' +
      'package as dist/markx-<os>-<arch>[.exe], or set MARKX_BINARY): ' +
      errorDetail(error),
  )
}

/**
 * Run one `markx agent` invocation and resolve with its complete stdout.
 * A non-zero exit rejects with the retained stderr tail as the message.
 *
 * @param {string[]} args - argv elements after the binary (e.g. ['agent', '--op', 'outline', '--path', p]).
 * @param {string | undefined} stdin - batch stdin (the edit operations JSON), or undefined.
 * @param {string} binaryPath - the markx executable (a PATH name or an absolute path).
 * @param {string} cwd - working directory the relative --path resolves against.
 * @returns {Promise<string>} the complete, cap-checked stdout.
 */
function runAgent(args, stdin, binaryPath, cwd) {
  return new Promise((resolvePromise, rejectPromise) => {
    let child
    try {
      child = spawn(binaryPath, args, {
        cwd,
        stdio: [stdin !== undefined ? 'pipe' : 'ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      rejectPromise(isMissingExecutable(error) ? startFailure(error, binaryPath) : error)
      return
    }

    const outChunks = []
    const errChunks = []
    let outBytes = 0
    let errBytes = 0
    let settled = false

    const timer = setTimeout(() => {
      child.kill('SIGKILL')
    }, DEFAULT_TIMEOUT_MS)

    const finish = (fn, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      fn(value)
    }

    child.stdout.on('data', (chunk) => {
      outBytes += chunk.length
      if (outBytes > OUTPUT_MAX_BYTES) {
        child.kill('SIGKILL')
        finish(rejectPromise, badArgs(`markx produced more than the ${OUTPUT_MAX_BYTES}-byte output cap`))
        return
      }
      outChunks.push(chunk)
    })
    child.stderr.on('data', (chunk) => {
      errBytes += chunk.length
      if (errBytes <= STDERR_MAX_BYTES) errChunks.push(chunk)
    })
    child.on('error', (error) => {
      finish(
        rejectPromise,
        isMissingExecutable(error) ? startFailure(error, binaryPath) : badArgs(`markx failed to run: ${errorDetail(error)}`),
      )
    })
    child.on('close', (code, signal) => {
      if (settled) return
      if (signal !== null) {
        finish(rejectPromise, badArgs(`markx was killed by signal ${signal} (timeout ${DEFAULT_TIMEOUT_MS}ms?)`))
        return
      }
      if (code !== 0) {
        const tail = Buffer.concat(errChunks).toString('utf8').trim()
        finish(rejectPromise, badArgs(`markx failed (exit ${code})${tail.length > 0 ? `: ${tail}` : ''}`))
        return
      }
      finish(resolvePromise, Buffer.concat(outChunks).toString('utf8'))
    })

    if (stdin !== undefined) {
      child.stdin.on('error', () => {}) // EPIPE when the CLI exits early is handled by close
      child.stdin.end(stdin)
    }
  })
}

/** Parse the CLI's JSON stdout, failing clearly when it is not valid. */
function parseAgentJson(stdout) {
  try {
    return JSON.parse(stdout)
  } catch {
    throw badArgs('markx returned output that is not valid JSON')
  }
}

/* ------------------------------------------------------------------ */
/* Tool implementations                                                */
/* ------------------------------------------------------------------ */

/** Resolve the target to an absolute path and hash its current content. */
function snapshotTarget(pathArg, cwd) {
  const abs = isAbsolute(pathArg) ? pathArg : resolve(cwd, pathArg)
  if (!existsSync(abs)) {
    throw badArgs(`file not found: ${abs}`)
  }
  let stat
  try {
    stat = statSync(abs)
  } catch (error) {
    throw badArgs(`cannot stat ${abs}: ${errorDetail(error)}`)
  }
  if (!stat.isFile()) {
    throw badArgs(`not a regular file: ${abs}`)
  }
  const content = readFileSync(abs)
  return {
    abs,
    hash: createHash('sha256').update(content).digest('hex'),
    size: stat.size,
  }
}

async function callAgent(op, args, stdin, cwd) {
  const binaryPath = resolveBinaryPath()
  const stdout = await runAgent(['agent', '--op', op, ...args], stdin, binaryPath, cwd)
  return parseAgentJson(stdout)
}

async function toolOutline(args, cwd) {
  const path = requirePath(args)
  return callAgent('outline', ['--path', path], undefined, cwd)
}

async function toolRead(args, cwd, maxReadChars) {
  const path = requirePath(args)
  const cliArgs = ['--path', path]
  if (typeof args.section_id === 'string' && args.section_id.length > 0) {
    cliArgs.push('--section', args.section_id)
  }
  const value = await callAgent('read', cliArgs, undefined, cwd)
  // A whole-file read is unbounded by nature; cap it so one call cannot flood
  // the context, and point at the structural path that stays cheap.
  if (typeof value.markdown === 'string' && value.markdown.length > maxReadChars) {
    value.markdown = `${value.markdown.slice(0, maxReadChars)}\n\n[markx_read truncated after ${maxReadChars} characters — read individual sections by id instead]`
    value.truncated = true
  }
  return value
}

async function toolLinks(args, cwd) {
  const path = requirePath(args)
  return callAgent('links', ['--path', path], undefined, cwd)
}

async function toolDiagnostics(args, cwd) {
  const path = requirePath(args)
  return callAgent('diagnostics', ['--path', path], undefined, cwd)
}

async function toolEdit(args, cwd) {
  const path = requirePath(args)
  requireOperations(args)
  const write = args.write === true

  // Read-modify-write with a version guard: the target is hashed BEFORE the
  // edit runs, so a file that changes underneath the computation fails loudly
  // instead of losing the concurrent change.
  let before
  if (write) {
    before = snapshotTarget(path, cwd)
  }

  const cliArgs = ['--path', path, '--workspace', cwd]
  if (write) cliArgs.push('--emit-source')
  const value = await callAgent('edit', cliArgs, JSON.stringify(args.operations), cwd)

  const edited = value.source
  // The full document is a means to the write, not part of the tool's
  // canonical result — keep it out of what the model sees.
  delete value.source
  value.written = false
  if (!write) return value

  if (typeof edited !== 'string') {
    throw badArgs(
      'markx did not return the edited document (is the markx binary older than the --emit-source flag?)',
    )
  }
  // Re-check the hash taken before the edit: a concurrent modification since
  // then must not be silently discarded by this write.
  const after = snapshotTarget(path, cwd)
  if (after.hash !== before.hash) {
    throw badArgs(
      'the file changed while the edit was being computed — re-run markx_outline and apply the edit again',
    )
  }
  writeFileSync(before.abs, edited)
  value.written = true
  return value
}

/* ------------------------------------------------------------------ */
/* MCP stdio transport (JSON-RPC 2.0, newline-delimited)              */
/* ------------------------------------------------------------------ */

function jsonRpcResult(id, result) {
  return { jsonrpc: '2.0', id, result }
}

function jsonRpcError(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

const PARSE_ERROR = -32700
const INVALID_REQUEST = -32600
const METHOD_NOT_FOUND = -32601
const INVALID_PARAMS = -32602
const INTERNAL_ERROR = -32603

/** Render a tool result value as MCP content blocks. */
function toolResult(value) {
  return {
    content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
  }
}

/** Render a failed tool call as MCP content (isError per the MCP spec). */
function toolError(error) {
  const message = error?.isToolError ? error.message : `markx: ${errorDetail(error)}`
  return {
    content: [{ type: 'text', text: message }],
    isError: true,
  }
}

async function handleToolCall(id, params, cwd, maxReadChars) {
  const name = params?.name
  const args = params?.arguments ?? {}
  try {
    let value
    switch (name) {
      case 'markx_outline':
        value = await toolOutline(args, cwd)
        break
      case 'markx_read':
        value = await toolRead(args, cwd, maxReadChars)
        break
      case 'markx_links':
        value = await toolLinks(args, cwd)
        break
      case 'markx_diagnostics':
        value = await toolDiagnostics(args, cwd)
        break
      case 'markx_edit':
        value = await toolEdit(args, cwd)
        break
      default:
        return jsonRpcError(id, METHOD_NOT_FOUND, `unknown tool: ${name}`)
    }
    return jsonRpcResult(id, toolResult(value))
  } catch (error) {
    // Tool failures are results, not protocol errors: the model reads them.
    return jsonRpcResult(id, toolError(error))
  }
}

async function handleMessage(msg, state) {
  const { cwd, maxReadChars } = state
  if (msg === null || typeof msg !== 'object' || Array.isArray(msg)) {
    return jsonRpcError(null, INVALID_REQUEST, 'invalid JSON-RPC message')
  }
  const id = msg.id ?? null
  const method = msg.method
  const isRequest = method !== undefined && Object.prototype.hasOwnProperty.call(msg, 'id')

  // Notifications carry no id and expect no response.
  if (!isRequest) {
    // Only initialize/initialized/notifications/cancelled are meaningful; ignore rest.
    return null
  }

  switch (method) {
    case 'initialize': {
      const clientVersion = msg.params?.protocolVersion
      return jsonRpcResult(id, {
        protocolVersion:
          typeof clientVersion === 'string' ? clientVersion : PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      })
    }
    case 'tools/list': {
      return jsonRpcResult(id, { tools: TOOLS })
    }
    case 'tools/call': {
      return handleToolCall(id, msg.params, cwd, maxReadChars)
    }
    case 'ping': {
      return jsonRpcResult(id, {})
    }
    case 'resources/list':
    case 'resources/templates/list':
    case 'prompts/list': {
      // This server exposes tools only; answer empty lists so clients that
      // probe capabilities do not treat the absence as a failure.
      const key = method === 'prompts/list' ? 'prompts' : 'resources'
      return jsonRpcResult(id, { [key]: [] })
    }
    default:
      return jsonRpcError(id, METHOD_NOT_FOUND, `unknown method: ${method}`)
  }
}

/**
 * Serve MCP over stdio. One JSON-RPC message per line on stdin; one per line
 * on stdout. Lines that fail to parse answer with a parse error when they
 * carry an id, and are ignored otherwise.
 *
 * @param {{ cwd?: string, maxReadChars?: number }} [options]
 */
export async function serve(options = {}) {
  const cwd = options.cwd ?? process.cwd()
  const maxReadChars =
    typeof options.maxReadChars === 'number' && options.maxReadChars > 0
      ? options.maxReadChars
      : DEFAULT_MAX_READ_CHARS
  const state = { cwd, maxReadChars }

  process.stdin.setEncoding('utf8')
  let buffer = ''

  const write = (obj) => {
    if (obj === null || obj === undefined) return
    process.stdout.write(`${JSON.stringify(obj)}\n`)
  }

  await new Promise((done) => {
    process.stdin.on('data', (chunk) => {
      buffer += chunk
      let index
      while ((index = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, index).trim()
        buffer = buffer.slice(index + 1)
        if (line.length === 0) continue
        let msg
        try {
          msg = JSON.parse(line)
        } catch {
          write(jsonRpcError(null, PARSE_ERROR, 'parse error'))
          continue
        }
        handleMessage(msg, state).then(write, (error) => {
          write(jsonRpcError(msg?.id ?? null, INTERNAL_ERROR, errorDetail(error)))
        })
      }
    })
    process.stdin.on('end', done)
    process.stdin.on('close', done)
    process.on('SIGINT', () => {
      process.exit(0)
    })
    process.on('SIGTERM', () => {
      process.exit(0)
    })
  })
}

/**
 * True when this module is the process entry point. Hosts spawn `node server.mjs`;
 * `npx markx-mcp` runs the npm bin, which is often a symlink, so compare real paths.
 */
function isInvokedDirectly() {
  if (process.argv[1] === undefined) return false
  const entry = fileURLToPath(import.meta.url)
  try {
    return realpathSync(process.argv[1]) === realpathSync(entry)
  } catch {
    return resolve(process.argv[1]) === entry
  }
}

if (isInvokedDirectly()) {
  serve().catch((error) => {
    process.stderr.write(`markx-mcp: fatal: ${errorDetail(error)}\n`)
    process.exit(1)
  })
}
