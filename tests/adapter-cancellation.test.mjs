import test from 'node:test'
import assert from 'node:assert/strict'
import { AntigravityGatewayAdapter } from '../lib/dsh/adapter.js'
import { AgyTransport } from '../lib/core/transport/index.js'
import { GatewayError } from '../lib/shared/errors.js'

// The body is already drained when response cleanup calls cancel(). Schedule
// cancellation on either side of the retry decision without wall-clock timers.
async function cancelDuringErrorCleanup(status, microtasks) {
  const controller = new AbortController()
  const response = new Response(JSON.stringify({ error: { message: 'fixture', status } }), { status })
  const cancel = response.body.cancel.bind(response.body)
  response.body.cancel = () => {
    let left = microtasks
    const step = () => { if (--left === 0) controller.abort(); else queueMicrotask(step) }
    queueMicrotask(step)
    return cancel()
  }

  const refreshes = []
  const marks = []
  let requests = 0
  const adapter = new AntigravityGatewayAdapter({
    providers: ['antigravity-gateway'],
    endpoints: ['https://fixture.invalid'],
    autoSwitchAccount: false,
    auth: {
      async getCredential(signal, force = false) {
        refreshes.push(force)
        if (force) {
          await Promise.resolve()
          await Promise.resolve()
          if (signal.aborted) throw new GatewayError('fixture cancelled', 'ABORTED')
        }
        return { id: 'fixture-account', accessToken: 'fixture-access' }
      },
    },
    transport: {
      async request() {
        assert.equal(++requests, 1, 'no additional HTTP attempt after cancellation')
        return response
      },
    },
    catalog: {
      markAccountQuotaExhausted(accountKey, model) { marks.push({ accountKey, model }) },
    },
  })
  let code
  try {
    for await (const chunk of adapter.stream({
      provider: 'antigravity-gateway', model: 'claude-opus-4-6-thinking',
      signal: controller.signal, messages: [],
    })) assert.fail(`unexpected output: ${chunk.type}`)
  } catch (error) {
    code = error.code
  }
  assert.equal(controller.signal.aborted, true)
  return { code, refreshes, requests, marks }
}

test('cancellation during an error-body read wins over the provider error class', async () => {
  const controller = new AbortController()
  const response = new Response(
    new ReadableStream({ pull() { return new Promise(() => {}) } }),
    { status: 401 },
  )
  const adapter = new AntigravityGatewayAdapter({
    providers: ['antigravity-gateway'],
    endpoints: ['https://fixture.invalid'],
    auth: { async getCredential() { return { id: 'fixture', accessToken: 'fixture' } } },
    transport: { async request() { return response } },
    catalog: { markAccountQuotaExhausted() {} },
  })
  const settled = (async () => {
    try {
      for await (const _chunk of adapter.stream({
        provider: 'antigravity-gateway', model: 'claude-opus-4-6-thinking', signal: controller.signal, messages: [],
      })) { /* consume */ }
      return undefined
    } catch (error) {
      return error
    }
  })()
  await new Promise((resolve) => setTimeout(resolve, 5))
  controller.abort()
  const error = await settled
  assert.equal(error.code, 'ABORTED', 'cancellation must not be reported as AUTH')
})

for (const edge of [
  { name: 'before', microtasks: 2, afterDecision: false },
  { name: 'at', microtasks: 3, afterDecision: true },
  { name: 'after', microtasks: 4, afterDecision: true },
]) {
  test(`401 cancellation ${edge.name} the cleanup boundary preserves the refresh decision`, async () => {
    assert.deepEqual(await cancelDuringErrorCleanup(401, edge.microtasks), {
      code: edge.afterDecision ? 'ABORTED' : 'AUTH',
      refreshes: edge.afterDecision ? [false, true] : [false],
      requests: 1,
      marks: [],
    })
  })
  test(`429 cancellation ${edge.name} the cleanup boundary preserves the quota mark`, async () => {
    assert.deepEqual(await cancelDuringErrorCleanup(429, edge.microtasks), {
      code: 'RATE_LIMIT',
      refreshes: [false],
      requests: 1,
      marks: edge.afterDecision ? [{ accountKey: 'acct:fixture-account', model: 'claude-opus-4-6-thinking' }] : [],
    })
  })
}

const responseModel = 'claude-opus-4-6-thinking'
const responseText = 'fixture text'

async function cancelFromResponse(t, status, microtasks, direct = false) {
  const controller = new AbortController()
  const event = { response: { candidates: [{ content: { role: 'model', parts: [{ text: responseText }] } }] } }
  const response = status === 200
    ? new Response(`data: ${JSON.stringify(event)}\n\n`, { headers: { 'content-type': 'text/event-stream' } })
    : new Response(JSON.stringify({ error: {
      message: status === 400 ? 'Request context length exceeded the limit' : 'fixture', status,
    } }), { status })
  let requests = 0
  const refreshes = []
  const marks = []
  // Queue the first step synchronously before returning an already-fulfilled
  // promise. Each step queues only its successor, so response continuations
  // interleave in FIFO order; abort runs in step N, without a timer or I/O.
  function respond() {
    assert.equal(++requests, 1, 'no additional HTTP attempt after cancellation')
    let left = microtasks
    function step() {
      if (--left === 0) controller.abort()
      else queueMicrotask(step)
    }
    queueMicrotask(step)
    return Promise.resolve(response)
  }
  const transport = direct
    ? { request: respond }
    : new AgyTransport({ fetchImpl: respond, proxyUrl: 'http://proxy.invalid', useSystemProxy: false })
  if (!direct) t.after(() => transport.close())
  const adapter = new AntigravityGatewayAdapter({
    providers: ['antigravity-gateway'],
    endpoints: ['https://fixture.invalid'],
    autoSwitchAccount: false,
    auth: {
      async getCredential(signal, force = false) {
        refreshes.push(force)
        if (force) {
          // Let cancellation overtake an already-started refresh, not a retry.
          await Promise.resolve()
          await Promise.resolve()
          if (signal.aborted) throw new GatewayError('fixture cancelled', 'ABORTED')
        }
        return { id: 'fixture-account', accessToken: 'fixture-access' }
      },
    },
    transport,
    catalog: {
      markAccountQuotaExhausted(accountKey, model) { marks.push({ accountKey, model }) },
    },
  })

  let code
  const chunks = []
  try {
    for await (const chunk of adapter.stream({
      provider: 'antigravity-gateway', model: responseModel, signal: controller.signal, messages: [],
    })) chunks.push(chunk)
  } catch (error) {
    if (typeof error?.code !== 'string') throw error
    code = error.code
  }
  assert.equal(controller.signal.aborted, true)
  assert.equal(requests, 1)
  return { code, refreshes, marks, chunks }
}

// R-004: N selects the baseline window, not a public timing guarantee.
// 400: body drained before abort; 401/429: retry/mark decision before abort.
// Direct request drops the real transport's fetch await, so use N - 1 to
// isolate the adapter's response handoff from the transport's handoff.
for (const { status, microtasks, code, refreshes, marks } of [
  { status: 400, microtasks: 6, code: 'CONTEXT_WINDOW_EXCEEDED', refreshes: [false], marks: [] },
  { status: 401, microtasks: 11, code: 'ABORTED', refreshes: [false, true], marks: [] },
  { status: 429, microtasks: 11, code: 'RATE_LIMIT', refreshes: [false], marks: [{ accountKey: 'acct:fixture-account', model: responseModel }] },
]) {
  for (const direct of [false, true]) {
    const n = direct ? microtasks - 1 : microtasks
    const source = direct ? 'direct transport' : 'AgyTransport fetchImpl'
    test(`${status} cancellation from ${source} response (N=${n}) preserves the error outcome`, async (t) => {
      assert.deepEqual(await cancelFromResponse(t, status, n, direct), { code, refreshes, marks, chunks: [] })
    })
  }
}

// At N=14, the baseline has reached the final SSE read before cancellation;
// the assembler must close the emitted text block and yield its aborted finish.
test('200 cancellation from AgyTransport fetchImpl response (N=14) closes text and finishes aborted', async (t) => {
  const { chunks, ...outcome } = await cancelFromResponse(t, 200, 14)
  assert.deepEqual(outcome, { code: undefined, refreshes: [false], marks: [] })
  assert.deepEqual(chunks.map(({ type }) => type), ['block-start', 'text-delta', 'block-end', 'finish'])
  const [start, delta, end, finish] = chunks
  assert.equal(start.blockType, 'text')
  assert.equal(delta.text, responseText)
  assert.deepEqual(end, { type: 'block-end', index: start.index, block: { type: 'text', text: responseText } })
  assert.equal(finish.reason.kind, 'aborted')
  assert.equal(finish.reason.failure.code, 'ABORTED')
})