#!/usr/bin/env node
/**
 * Populate integrations/mcp-server/dist with the six release markx binaries
 * so `npm pack` / `npm publish` ships a self-contained `markx-mcp` package.
 *
 * Same platform set as integrations/dsh: darwin/linux/windows × amd64/arm64.
 * Prefers a Go cross-compile (GOTOOLCHAIN=auto can fetch the version in
 * go.mod). Falls back to the committed dsh dist copies when Go cannot build.
 */
import { chmodSync, copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const PACKAGE_DIR = dirname(dirname(fileURLToPath(import.meta.url)))
const REPO_ROOT = join(PACKAGE_DIR, '..', '..')
const DIST_DIR = join(PACKAGE_DIR, 'dist')
const DSH_DIST = join(REPO_ROOT, 'integrations', 'dsh', 'dist')
const LICENSE_SRC = join(REPO_ROOT, 'LICENSE')
const LICENSE_DST = join(PACKAGE_DIR, 'LICENSE')

const TARGETS = [
  { os: 'darwin', arch: 'amd64', ext: '' },
  { os: 'darwin', arch: 'arm64', ext: '' },
  { os: 'linux', arch: 'amd64', ext: '' },
  { os: 'linux', arch: 'arm64', ext: '' },
  { os: 'windows', arch: 'amd64', ext: '.exe' },
  { os: 'windows', arch: 'arm64', ext: '.exe' },
]

function binaryName(target) {
  return `markx-${target.os}-${target.arch}${target.ext}`
}

function isUsableBinary(path) {
  try {
    return existsSync(path) && statSync(path).isFile() && statSync(path).size > 0
  } catch {
    return false
  }
}

function markExecutable(path) {
  if (path.endsWith('.exe')) return
  chmodSync(path, 0o755)
}

function copyLicense() {
  if (!existsSync(LICENSE_SRC)) {
    throw new Error(`missing LICENSE at ${LICENSE_SRC}`)
  }
  copyFileSync(LICENSE_SRC, LICENSE_DST)
}

function goAvailable() {
  const result = spawnSync('go', ['env', 'GOVERSION'], { encoding: 'utf8' })
  return result.status === 0
}

function buildTarget(target, out) {
  const result = spawnSync(
    'go',
    ['build', '-trimpath', '-ldflags=-s -w', '-o', out, './cmd/markx'],
    {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: {
        ...process.env,
        CGO_ENABLED: '0',
        GOOS: target.os,
        GOARCH: target.arch,
        GOTOOLCHAIN: process.env.GOTOOLCHAIN || 'auto',
      },
    },
  )
  if (result.status !== 0) {
    const detail = `${result.stderr || ''}${result.stdout || ''}`.trim()
    throw new Error(`go build ${target.os}/${target.arch} failed${detail ? `: ${detail}` : ''}`)
  }
}

function copyFromDsh(target, out) {
  const src = join(DSH_DIST, binaryName(target))
  if (!isUsableBinary(src)) {
    throw new Error(`no prebuilt binary at ${src}`)
  }
  copyFileSync(src, out)
}

mkdirSync(DIST_DIR, { recursive: true })
copyLicense()
chmodSync(join(PACKAGE_DIR, 'server.mjs'), 0o755)

const canBuild = goAvailable()
for (const target of TARGETS) {
  const name = binaryName(target)
  const out = join(DIST_DIR, name)
  process.stderr.write(`packing ${name}\n`)
  if (canBuild) {
    try {
      buildTarget(target, out)
      markExecutable(out)
      continue
    } catch (error) {
      process.stderr.write(`  ${error instanceof Error ? error.message : error}\n`)
      process.stderr.write(`  falling back to ${join('integrations', 'dsh', 'dist', name)}\n`)
    }
  }
  copyFromDsh(target, out)
  markExecutable(out)
}

for (const target of TARGETS) {
  const out = join(DIST_DIR, binaryName(target))
  if (!isUsableBinary(out)) {
    throw new Error(`pack did not produce ${out}`)
  }
}

process.stderr.write(`packed ${TARGETS.length} binaries into ${DIST_DIR}\n`)
