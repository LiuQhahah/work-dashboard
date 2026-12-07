// Runtime helpers for the worker: the Orca CLI, environment fallbacks and one HTTP helper.
// Everything reaches Node through `globalThis`, so no build step or type packages are needed.

export type Credentials = {
  jiraBaseUrl: string
  jiraEmail: string
  jiraToken: string
  graphToken: string
  /** Set in app-only mode: Graph calls act on this mailbox instead of `/me`. */
  graphUser: string
  /** Where the Service Health card reads its JSON snapshot; empty means not configured. */
  snapshotPath: string
}

type NodeProcess = { env?: Record<string, string | undefined> }

export function envValue(name: string): string {
  const proc = (globalThis as { process?: NodeProcess }).process
  const value = proc?.env?.[name]
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

type ExecFileCallback = (error: Error | null, stdout: string, stderr: string) => void
type ChildProcessModule = {
  execFile: (
    file: string,
    args: readonly string[],
    options: { timeout?: number; maxBuffer?: number; signal?: AbortSignal },
    callback: ExecFileCallback
  ) => void
}

/**
 * Runs `orca <args> --json` and returns the parsed `result` payload.
 * The Orca CLI is the only supported path to Orca's own state (automations, agents).
 */
export async function execOrcaJson(
  args: readonly string[],
  signal?: AbortSignal
): Promise<unknown> {
  const module = (await import('node:child_process')) as unknown as ChildProcessModule
  const stdout = await new Promise<string>((resolve, reject) => {
    module.execFile(
      'orca',
      [...args, '--json'],
      { timeout: 20000, maxBuffer: 16 * 1024 * 1024, ...(signal ? { signal } : {}) },
      (error, out) => {
        if (error) reject(error)
        else resolve(out)
      }
    )
  })
  const parsed = JSON.parse(stdout) as { result?: unknown; ok?: boolean }
  return parsed && typeof parsed === 'object' && 'result' in parsed ? parsed.result : parsed
}

/**
 * Reads and parses one JSON file from disk. Used by the IAM 巡检 source, which shows the
 * snapshot the password-update daily check writes; a missing file is the caller's problem.
 */
export async function readJsonFile(path: string): Promise<unknown> {
  const module = (await import('node:fs')) as unknown as {
    readFileSync: (path: string, encoding: string) => string
  }
  return JSON.parse(module.readFileSync(path, 'utf8'))
}

/**
 * Reads the named variables from the user's login shell (`zsh -ic`), one NUL-separated value each.
 * Only the names passed in are printed, and nothing is written to disk or logged.
 */
export async function readLoginShellVars(
  names: readonly string[]
): Promise<Record<string, string>> {
  if (names.length === 0) return {}
  const module = (await import('node:child_process')) as unknown as ChildProcessModule
  const script = names.map((name) => `printf '%s\\0' "$${name}"`).join('; ')
  const stdout = await new Promise<string>((resolve, reject) => {
    module.execFile(
      'zsh',
      ['-ic', script],
      { timeout: 20000, maxBuffer: 4 * 1024 * 1024 },
      (error, out) => {
        if (error && !out) reject(error)
        else resolve(out ?? '')
      }
    )
  })
  const values = stdout.split('\u0000')
  const result: Record<string, string> = {}
  names.forEach((name, index) => {
    const value = (values[index] ?? '').trim()
    if (value !== '') result[name] = value
  })
  return result
}

export class HttpError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'HttpError'
    this.status = status
  }
}

/** GETs JSON with a per-request timeout; a non-2xx answer throws an HttpError. */
export async function getJson(
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal
): Promise<unknown> {
  const response = await fetch(url, {
    method: 'GET',
    headers: { accept: 'application/json', ...headers },
    signal
  })
  if (!response.ok) {
    const body = await response.text()
    throw new HttpError(response.status, `${response.status} ${body.slice(0, 160)}`)
  }
  return (await response.json()) as unknown
}

export function readString(source: unknown, path: readonly string[]): string {
  let cursor: unknown = source
  for (const key of path) {
    if (cursor === null || typeof cursor !== 'object') return ''
    cursor = (cursor as Record<string, unknown>)[key]
  }
  return typeof cursor === 'string' ? cursor : ''
}

/** Graph sends `isRead` as a JSON boolean; `readString` would turn it into ''. */
export function readBoolean(source: unknown, path: readonly string[]): boolean | undefined {
  let cursor: unknown = source
  for (const key of path) {
    if (cursor === null || typeof cursor !== 'object') return undefined
    cursor = (cursor as Record<string, unknown>)[key]
  }
  return typeof cursor === 'boolean' ? cursor : undefined
}

export function readNumber(source: unknown, path: readonly string[]): number | undefined {
  let cursor: unknown = source
  for (const key of path) {
    if (cursor === null || typeof cursor !== 'object') return undefined
    cursor = (cursor as Record<string, unknown>)[key]
  }
  return typeof cursor === 'number' && Number.isFinite(cursor) ? cursor : undefined
}

export function readArray(source: unknown, path: readonly string[]): unknown[] {
  let cursor: unknown = source
  for (const key of path) {
    if (cursor === null || typeof cursor !== 'object') return []
    cursor = (cursor as Record<string, unknown>)[key]
  }
  return Array.isArray(cursor) ? cursor : []
}

/** Teams message bodies arrive as HTML; the dashboard shows plain text. */
export function stripHtml(value: string): string {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

export function truncate(value: string, max: number): string {
  const text = value.trim()
  return text.length <= max ? text : text.slice(0, max - 1).trimEnd() + '…'
}

/** Milliseconds for an ISO timestamp, or undefined when it does not parse. */
export function parseTime(value: string): number | undefined {
  if (!value) return undefined
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : undefined
}
