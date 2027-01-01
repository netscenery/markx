#!/usr/bin/env node
/**
 * Drive an MCP stdio server through initialize + tools/list, then optionally
 * call markx_outline on a Markdown file to prove the bundled binary runs.
 *
 * Usage:
 *   node scripts/smoke.mjs -- <command> [args...]
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const argv = process.argv.slice(2)
const dash = argv.indexOf('--')
const command = dash === -1 ? argv : argv.slice(dash + 1)
if (command.length === 0) {
  process.stderr.write('usage: node scripts/smoke.mjs -- <command> [args...]\n')
  process.exit(2)
}

const work = mkdtempSync(join(tmpdir(), 'markx-mcp-smoke-'))
const markdown = join(work, 'sample.md')
writeFileSync(markdown, '# Title\n\nHello from the packed markx-mcp tarball.\n')

const child = spawn(command[0], command.slice(1), {
  cwd: work,
  stdio: ['pipe', 'pipe', 'pipe'],
  env: { ...process.env, MARKX_BINARY: '' },
})

const pending = []
const lines = createInterface({ input: child.stdout })
lines.on('line', (line) => {
  if (line.trim().length === 0) return
  const resolve = pending.shift()
  if (resolve) resolve(JSON.parse(line))
})

let stderr = ''
child.stderr.on('data', (chunk) => {
  stderr += chunk.toString('utf8')
})

function request(message, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`no response for ${message.method}; stderr: ${stderr}`))
    }, timeoutMs)
    pending.push((value) => {
      clearTimeout(timer)
      resolve(value)
    })
    child.stdin.write(`${JSON.stringify(message)}\n`)
  })
}

function fail(message) {
  child.kill('SIGKILL')
  throw new Error(message)
}

try {
  const initialized = await request({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'markx-mcp-smoke', version: '0.0.0' },
    },
  })
  const expectedVersion = JSON.parse(
    readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8'),
  ).version
  if (
    initialized.id !== 1 ||
    initialized.result?.serverInfo?.name !== 'markx-mcp' ||
    initialized.result?.serverInfo?.version !== expectedVersion
  ) {
    fail(`initialize failed: ${JSON.stringify(initialized)} (want version ${expectedVersion})`)
  }

  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`)

  const listed = await request({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
  const names = (listed.result?.tools ?? []).map((tool) => tool.name)
  const expected = ['markx_outline', 'markx_read', 'markx_links', 'markx_diagnostics', 'markx_edit']
  if (listed.id !== 2 || expected.some((name) => !names.includes(name))) {
    fail(`tools/list failed: ${JSON.stringify(listed)}`)
  }

  const outlined = await request({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'markx_outline', arguments: { path: 'sample.md' } },
  })
  if (outlined.id !== 3 || outlined.result?.isError) {
    fail(`markx_outline failed: ${JSON.stringify(outlined)}`)
  }
  const text = outlined.result?.content?.[0]?.text ?? ''
  if (!text.includes('Title')) {
    fail(`markx_outline did not resolve the relative path against cwd: ${text}`)
  }

  process.stdout.write(
    `${JSON.stringify({ ok: true, server: initialized.result.serverInfo, tools: names }, null, 2)}\n`,
  )
} finally {
  child.stdin.end()
  await new Promise((resolve) => child.once('exit', resolve))
}
