// Passes the three jobs of the language model on to its host. The prompts and the limits stay here.
// Nothing a visitor sends is written to a log or a file. There are two ways to the model: through a
// small Worker at its host (worker.ts), which needs no key, or directly with a key.

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Shape } from '../src/ai/facts.ts'
import { MODEL, MOST, requests, type Task } from '../src/ai/model.ts'

export const MAX_BODY = 50_000
const PER_MINUTE = 10
/** Requests to the model a day, for all visitors together. The free allowance is about three times as much. */
export const PER_DAY = 500
export const PATIENCE = 40_000
/** After this long a second request starts; whichever answers first wins. */
const OVERTAKE = 6_000

const WAYS = [undefined, -1, 0, 1]
const CHOICES: Record<keyof Omit<Shape, 'month'>, unknown[]> = {
  measure: ['revenue', 'cost'],
  partner: ['customer', 'supplier', 'group', 'item'],
  senders: ['region', 'area'],
  change: [-1, 0, 1],
  units: [undefined, 'fell', 'grew', 'mixed'],
  two: [undefined, true],
  far: WAYS,
  mover: WAYS,
  again: [undefined, false, true],
  others: WAYS,
  missing: [0, 1, 2],
}

/** Only what the app itself sends gets through. A month is described by choices, so it cannot carry a text. */
export function checkTask(body: unknown): Task {
  const b = (body ?? {}) as Record<string, unknown>
  const month = (x: unknown) => {
    if (typeof x !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(x)) throw new Error('month')
    return x
  }
  const lang = b.lang === 'de' ? 'de' : 'en'
  const lines = (x: unknown, most: number) => {
    if (
      !Array.isArray(x) ||
      !x.length ||
      x.length > most ||
      !x.every((n) => typeof n === 'string' && n.trim() && n.length <= MOST.letters)
    )
      throw new Error('lines')
    return x.map((n: string) => n.replace(/\s+/g, ' '))
  }
  if (b.task === 'read') return { task: 'read', month: month(b.month), notes: lines(b.notes, MOST.notes) }
  if (b.task === 'sort')
    return {
      task: 'sort',
      kind: b.kind === 'item' ? 'item' : 'group',
      report: lines(b.report, MOST.names),
      names: lines(b.names, MOST.names),
    }
  if (b.task !== 'write') throw new Error('task')
  const s = (b.shape ?? {}) as Record<string, unknown>
  const picked = Object.entries(CHOICES).map(([name, choices]) => {
    if (!choices.includes(s[name])) throw new Error(name)
    return [name, s[name]]
  })
  return { task: 'write', lang, shape: { month: month(s.month), ...Object.fromEntries(picked) } as Shape }
}

/** Fixed windows are enough: the free allowance of the model's host is the hard stop. */
export function limiter(perMinute: number, perDay: number, now = () => Date.now()) {
  const minute = new Map<string, number>()
  let [minuteOf, dayOf, day] = [0, 0, 0]
  return {
    /** Counts every request of a visitor, good or bad. */
    visitor(who: string): boolean {
      const current = Math.floor(now() / 60_000)
      if (current !== minuteOf) minute.clear()
      minuteOf = current
      minute.set(who, (minute.get(who) ?? 0) + 1)
      return minute.get(who)! <= perMinute
    },
    /** Counts only what really goes out, so that nonsense cannot use up the day. */
    budget(requests: number): boolean {
      const current = Math.floor(now() / 86_400_000)
      if (current !== dayOf) day = 0
      dayOf = current
      return (day += requests) <= perDay
    },
  }
}

export interface Host {
  account: string
  token: string
  fetch?: typeof fetch
}

/** Thrown when the free allowance of the day is used up. */
export class Spent extends Error {}

/** Most answers take two seconds, but now and then one waits for half a minute. Then a second try overtakes it. */
export async function overtake<T>(send: (signal: AbortSignal) => Promise<T>, signal: AbortSignal): Promise<T> {
  const tries: AbortController[] = []
  const once = () => {
    const own = new AbortController()
    tries.push(own)
    return send(AbortSignal.any([signal, own.signal]))
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const first = once()
  const second = new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => once().then(resolve, reject), OVERTAKE)
  })
  const late = new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
  )
  try {
    return await Promise.race([first, second, late])
  } finally {
    clearTimeout(timer)
    for (const t of tries) t.abort()
  }
}

/** One request to the model, with a key. */
export const callModel = (
  { account, token, fetch: send = fetch }: Host,
  body: object,
  signal = AbortSignal.timeout(PATIENCE),
): Promise<string> =>
  overtake(async (signal) => {
    const reply = await send(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL.id}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
    const text = await reply.text()
    // 4006: the free allowance of the day is used up.
    if (reply.status === 429 || /"code":\s*4006/.test(text)) throw new Spent()
    if (!reply.ok) throw new Error(`model answered ${reply.status}`)
    return (JSON.parse(text) as { result: { choices: { message: { content: string } }[] } }).result.choices[0].message
      .content
  }, signal)

/** One way to the model: from a checked task to its answers. */
export type Way = (task: Task, signal: AbortSignal) => Promise<string[]>

export const withKey =
  (host: Host): Way =>
  (task, signal) =>
    Promise.all(requests(task).map((body) => callModel(host, body, signal)))

/** The Worker checks and words everything once more itself, because anybody may call it. */
export const throughWorker =
  (url: string, send = fetch): Way =>
  async (task, signal) => {
    const reply = await send(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(task),
      signal,
    })
    if (reply.status === 429) throw new Spent()
    if (!reply.ok) throw new Error(`worker answered ${reply.status}`)
    const { answers } = (await reply.json()) as { answers?: unknown }
    if (!Array.isArray(answers) || !answers.every((a) => typeof a === 'string')) throw new Error('worker: no answers')
    return answers
  }

export function createModel(way: Way, perDay = PER_DAY) {
  const allow = limiter(PER_MINUTE, perDay)
  return async (req: IncomingMessage, res: ServerResponse) => {
    const answer = (status: number, body: unknown) => {
      if (res.destroyed) return
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      res.end(JSON.stringify(body))
    }
    if (req.method !== 'POST' || !/^application\/json/.test(req.headers['content-type'] ?? ''))
      return answer(405, { error: 'post json' })
    // Cloud Run appends the address it saw; anything before it can be made up by the sender.
    const visitor =
      req.headers['x-forwarded-for']?.toString().split(',').pop()?.trim() || req.socket.remoteAddress || ''
    if (!allow.visitor(visitor)) return answer(429, { error: 'spent' })
    let task: Task
    try {
      task = checkTask(JSON.parse(await readBody(req)))
    } catch {
      return answer(400, { error: 'request' })
    }
    if (!allow.budget(requests(task).length)) return answer(429, { error: 'spent' })
    const gone = new AbortController()
    res.on('close', () => gone.abort())
    try {
      const signal = AbortSignal.any([gone.signal, AbortSignal.timeout(PATIENCE)])
      answer(200, { answers: await way(task, signal) })
    } catch (e) {
      if (gone.signal.aborted) return
      console.error('model:', e instanceof Spent ? 'allowance used up' : (e as Error).message)
      answer(e instanceof Spent ? 429 : 502, { error: e instanceof Spent ? 'spent' : 'down' })
    }
  }
}

async function readBody(req: IncomingMessage): Promise<string> {
  const parts: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    if ((size += (chunk as Buffer).length) > MAX_BODY) throw new Error('too large')
    parts.push(chunk as Buffer)
  }
  return Buffer.concat(parts).toString('utf8')
}
