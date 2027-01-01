import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const serverPath = fileURLToPath(new URL('./server.mjs', import.meta.url))
const packageJsonPath = fileURLToPath(new URL('./package.json', import.meta.url))

function startServer() {
  const child = spawn(process.execPath, [serverPath], { stdio: ['pipe', 'pipe', 'pipe'] })
  const lines = createInterface({ input: child.stdout })
  const pending = []
  lines.on('line', (line) => {
    if (line.trim().length === 0) return
    const resolve = pending.shift()
    if (resolve) resolve(JSON.parse(line))
  })
  return {
    request(message) {
      const response = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`no response for ${message.method}`)), 3000)
        pending.push((value) => {
          clearTimeout(timer)
          resolve(value)
        })
      })
      child.stdin.write(`${JSON.stringify(message)}\n`)
      return response
    },
    async stop() {
      child.stdin.end()
      await new Promise((resolve) => child.once('exit', resolve))
    },
  }
}

test('initialize reports the package.json version', async () => {
  const expected = JSON.parse(readFileSync(packageJsonPath, 'utf8')).version
  const server = startServer()
  try {
    const initialized = await server.request({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'markx-mcp-test', version: '0.0.0' },
      },
    })
    assert.equal(initialized.id, 1)
    assert.equal(initialized.result.serverInfo.name, 'markx-mcp')
    assert.equal(initialized.result.serverInfo.version, expected)
  } finally {
    await server.stop()
  }
})

test('tool responses keep the request id and refuse non-markdown paths', async () => {
  const server = startServer()
  try {
    const listed = await server.request({ jsonrpc: '2.0', id: 4, method: 'tools/list' })
    assert.equal(listed.id, 4)
    assert.equal(listed.result.tools.length, 5)

    const refused = await server.request({
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: { name: 'markx_edit', arguments: { path: 'main.go', operations: [{ type: 'section.rename' }], write: true } },
    })
    assert.equal(refused.id, 9)
    assert.equal(refused.result.isError, true)
    assert.match(refused.result.content[0].text, /\.md, \.markdown, or \.mx/)

    const missing = await server.request({
      jsonrpc: '2.0',
      id: 0,
      method: 'tools/call',
      params: { name: 'markx_outline', arguments: { path: 'missing.md' } },
    })
    assert.equal(missing.id, 0)
  } finally {
    await server.stop()
  }
})

test('host plugins ship the same server as mcp-server', () => {
  const source = readFileSync(serverPath, 'utf8')
  for (const host of ['codex', 'cursor', 'grok', 'antigravity']) {
    const copy = readFileSync(fileURLToPath(new URL(`../${host}/server/server.mjs`, import.meta.url)), 'utf8')
    assert.equal(copy, source, `${host} server.mjs drifted from mcp-server/server.mjs`)
  }
})
