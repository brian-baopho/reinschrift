// A small Worker at Cloudflare that asks the language model for the app's server. Cloudflare connects it
// to the model itself (the binding "AI" in wrangler.jsonc), so there is no key anywhere.
//
// Its address is public. So it takes only the three jobs of the app, checks them exactly like the server
// does, and words the prompts itself: whoever calls it can do no more here than in the app.
// It keeps nothing and logs nothing a visitor sent.

import type { Shape } from '../src/ai/facts.ts'
import { MODEL, requests, type Task } from '../src/ai/model.ts'
import { checkTask, limiter, MAX_BODY, overtake, PATIENCE, PER_DAY } from './model.ts'

export interface Env {
  AI: { run(model: string, body: object): Promise<unknown> }
}

/** All visitors of the app arrive from the address of its server, so this is more than one visitor needs. */
const PER_MINUTE = 60

/** The words of an answer, in both forms that Workers AI uses. */
function wordsOf(answer: unknown): string {
  const a = Object(answer) as { choices?: { message?: { content?: unknown } }[]; response?: unknown }
  const words = a.choices?.[0]?.message?.content ?? a.response
  if (typeof words === 'string') return words
  if (words && typeof words === 'object') return JSON.stringify(words)
  throw new Error('no words')
}

export function createWorker(allow = limiter(PER_MINUTE, PER_DAY)) {
  return {
    async fetch(req: Request, env: Env): Promise<Response> {
      const answer = (status: number, body: object) =>
        Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } })
      if (req.method !== 'POST' || !/^application\/json/.test(req.headers.get('content-type') ?? ''))
        return answer(405, { error: 'post json' })
      // Each running copy counts for itself. The free allowance of the account is the hard stop.
      if (!allow.visitor(req.headers.get('cf-connecting-ip') ?? '')) return answer(429, { error: 'spent' })
      let task: Task
      try {
        if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) throw new Error('too large')
        const text = await req.text()
        if (text.length > MAX_BODY) throw new Error('too large')
        task = checkTask(JSON.parse(text))
      } catch {
        return answer(400, { error: 'request' })
      }
      const bodies = requests(task)
      if (!allow.budget(bodies.length)) return answer(429, { error: 'spent' })
      try {
        const signal = AbortSignal.timeout(PATIENCE)
        const answers = await Promise.all(
          bodies.map((body) => overtake(() => env.AI.run(MODEL.id, body).then(wordsOf), signal)),
        )
        return answer(200, { answers })
      } catch (e) {
        // 3036 and 4006: the free allowance of the day is used up.
        const spent = /\b(3036|4006)\b|daily free allocation/.test(String((e as Error)?.message))
        console.error('model:', spent ? 'allowance used up' : 'no answer')
        return answer(spent ? 429 : 502, { error: spent ? 'spent' : 'down' })
      }
    },
  }
}

// The first words cost the most time, and a request on the free plan has only 10 ms. So one of each kind is
// worded while the Worker starts, where time is not counted that strictly.
for (const lang of ['en', 'de'] as const) requests({ task: 'write', lang, shape: { month: '2026-01' } as Shape })
requests({ task: 'read', month: '2026-01', notes: ['-'] })

export default createWorker()
