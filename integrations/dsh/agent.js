/**
 * Spawn plumbing for the dsh-markx tool suite: runs the MarkX Go CLI
 * (`markx agent`) as a foreground subprocess through `ctx.subprocess` with a
 * plain argv vector — never `ctx.shell`. The model-controlled path travels as
 * an argv element and the edit operations travel as batch stdin, so no shell
 * quoting exists. This module owns launch, exit classification, and bounded
 * output capture; the tools own schemas and result formatting.
 *
 * @module dsh-markx/agent
 */

const OUTPUT_MAX_BYTES = 20_000_000
const STDERR_MAX_BYTES = 64 * 1024
const GRACE_MS = 3_000

function errorDetail(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Whether a spawn-level failure means the executable itself was not found. Node
 * reports ENOENT asynchronously through the handle's outcome, not from `spawn()`
 * itself, so this classification is the only place the actionable hint can be
 * attached.
 */
function isMissingExecutable(error) {
  const code = error?.code
  if (code === 'ENOENT' || code === 'EACCES') return true
  return /\bENOENT\b|\bEACCES\b|not found/i.test(errorDetail(error))
}

function startFailure(error, binaryPath) {
  return new Error(
    `markx could not start: the binary "${binaryPath}" was not found or is not executable (build it with \`go build -o markx ./cmd/markx\`, then put it on PATH or set the plugin's binaryPath): ${errorDetail(error)}`,
    { cause: error },
  )
}

/**
 * Enforce the in-memory output cap: a `lossy` read means the subprocess seam
 * dropped bytes, and an over-cap complete read means the tool fails clearly
 * instead of parsing silently-partial JSON.
 */
function completeStdout(stdout) {
  if (!stdout.lossy) {
    const bytes = Buffer.byteLength(stdout.text, 'utf8')
    if (bytes > OUTPUT_MAX_BYTES) {
      throw new Error(`markx produced ${bytes} bytes of output, over the ${OUTPUT_MAX_BYTES}-byte cap`)
    }
    return stdout.text
  }
  throw new Error(`markx produced more output than the ${OUTPUT_MAX_BYTES}-byte cap could retain`)
}

/**
 * Run one `markx agent` invocation and return its complete stdout. `exec.signal`
 * is forwarded so the tool-call timeout policy and caller cancellation terminate
 * the process tree. A non-zero exit throws with the retained stderr tail as the
 * message.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context; execution uses its `subprocess` service.
 * @param {object} exec - the tool-execution context (supplies the session cwd and abort signal).
 * @param {string[]} args - argv elements after the binary (e.g. `['agent', '--op', 'outline', '--path', p]`).
 * @param {string | undefined} stdin - batch stdin (the edit operations JSON), or undefined.
 * @param {string} binaryPath - the markx executable (a PATH name or an absolute path).
 * @returns {Promise<{ stdout: string }>} the complete, cap-checked stdout.
 */
export async function runAgent(ctx, exec, args, stdin, binaryPath) {
  if (exec.signal.aborted) {
    throw new Error('markx was aborted before it started')
  }
  const cwd = exec.agent?.session.header.cwd ?? process.cwd()
  let handle
  try {
    handle = ctx.subprocess.spawn({
      argv: [binaryPath, ...args],
      cwd,
      stdio: {
        stdin: stdin !== undefined ? { data: stdin } : 'ignore',
        stdout: { maxBytes: OUTPUT_MAX_BYTES },
        stderr: { maxBytes: STDERR_MAX_BYTES },
      },
      graceMs: GRACE_MS,
      signal: exec.signal,
    })
  } catch (error) {
    if (exec.signal.aborted) throw new Error('markx was aborted before completion')
    if (isMissingExecutable(error)) throw startFailure(error, binaryPath)
    throw new Error(`markx could not start: ${errorDetail(error)}`, { cause: error })
  }
  let outcome
  try {
    outcome = await handle.done
  } catch (error) {
    if (exec.signal.aborted) throw new Error('markx was aborted before completion')
    if (isMissingExecutable(error)) throw startFailure(error, binaryPath)
    throw new Error(`markx failed to run: ${errorDetail(error)}`, { cause: error })
  }
  const stdout = handle.collected.stdout?.readFrom(0)
  const stderr = handle.collected.stderr?.readFrom(0)
  if (stdout === undefined || stderr === undefined) {
    throw new Error('markx produced no captured output streams')
  }
  if (exec.signal.aborted) {
    throw new Error('markx was aborted before completion')
  }
  if (outcome.signal !== null || outcome.exitCode === null) {
    throw new Error(`markx was killed by signal ${outcome.signal ?? '(unknown)'}`)
  }
  if (outcome.exitCode !== 0) {
    const text = stderr.text.trim()
    throw new Error(`markx failed (exit ${outcome.exitCode})${text.length > 0 ? `: ${text}` : ''}`)
  }
  return { stdout: completeStdout(stdout) }
}
