import test from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import zlib from 'node:zlib'
import { AgyTransport, iterateSse } from '../lib/core/transport/index.js'
import { buildAgyTlsEmulation } from '../lib/protocol/client-shape.js'

const PRIVATE_URL = 'https://daily-cloudcode-pa.googleapis.com/v1internal:loadCodeAssist'
const BODY = '{"project":"fixture"}'

let realWreq
try {
  const module = await import('wreq-js')
  realWreq = typeof module.createTransport === 'function' ? module : undefined
} catch {
  realWreq = undefined
}
// The dedicated CI job sets EXPECT_WREQ=1 so a missing optional dependency is
// a red build instead of a silent skip (REVIEW-001 R-007).
if (process.env.EXPECT_WREQ === '1' && realWreq === undefined) {
  throw new Error('EXPECT_WREQ=1 but wreq-js (or its native binding) is not installed')
}

function sseResponse(text) {
  return new Response(text, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

/** A wreq-js stand-in that records the transport and fetch options. */
function fakeWreq() {
  const calls = { transports: [], fetches: [], closed: 0 }
  const module = {
    async createTransport(options) {
      calls.transports.push(options)
      const id = calls.transports.length
      return {
        id,
        async close() {
          calls.closed += 1
        },
      }
    },
    async fetch(url, init) {
      calls.fetches.push({ url, init })
      return sseResponse('data: fixture\n\n')
    },
  }
  return { module, calls }
}

test('the fingerprint path sends the exact CLI header pairs and emulated handshake', async (t) => {
  const { module, calls } = fakeWreq()
  const transport = new AgyTransport({
    tlsFingerprint: true,
    useSystemProxy: false,
    proxyUrl: 'http://127.0.0.1:10808',
    wreqLoader: async () => module,
  })
  t.after(() => transport.close())

  const response = await transport.request({ url: PRIVATE_URL, accessToken: 'fixture-token', body: BODY })
  assert.equal(await response.text(), 'data: fixture\n\n')

  assert.equal(calls.fetches.length, 1)
  const [call] = calls.fetches
  assert.equal(call.url, PRIVATE_URL)
  assert.equal(call.init.method, 'POST')
  assert.equal(call.init.body, BODY)
  assert.equal(call.init.disableDefaultHeaders, true)
  assert.equal(call.init.timeout, 0, 'the router owns the total budget, not the transport')
  assert.ok(call.init.transport, 'the pooled wreq transport is reused')
  assert.deepEqual(call.init.headers, [
    ['Host', 'daily-cloudcode-pa.googleapis.com'],
    ['User-Agent', call.init.headers[1][1]],
    ['Content-Length', String(Buffer.byteLength(BODY))],
    ['Authorization', 'Bearer fixture-token'],
    ['Content-Type', 'application/json'],
    ['Accept-Encoding', 'gzip'],
  ])
  assert.deepEqual(calls.transports[0].emulation, buildAgyTlsEmulation())
  assert.equal(calls.transports[0].proxy, 'http://127.0.0.1:10808')
  assert.equal(calls.transports[0].connectTimeout, 180_000)
  assert.equal(calls.transports[0].readTimeout, 180_000)
})

test('direct private calls pass no proxy to the wreq transport', async (t) => {
  const { module, calls } = fakeWreq()
  const transport = new AgyTransport({ useSystemProxy: false, wreqLoader: async () => module })
  t.after(() => transport.close())
  await transport.request({ url: PRIVATE_URL, accessToken: 't', body: BODY })
  assert.equal(calls.transports.length, 1)
  assert.equal('proxy' in calls.transports[0], false)
})

test('a missing wreq-js module falls back to the Node POST path', async (t) => {
  const posts = []
  let loads = 0
  const transport = new AgyTransport({
    useSystemProxy: false,
    wreqLoader: async () => {
      loads += 1
      return undefined
    },
    nodePostImpl: async (url, init) => {
      posts.push({ url, headers: new Headers(init.headers), body: init.body })
      return sseResponse('ok')
    },
  })
  t.after(() => transport.close())

  const response = await transport.request({ url: PRIVATE_URL, accessToken: 't', body: BODY })
  assert.equal(await response.text(), 'ok')
  assert.equal(loads, 1)
  assert.equal(posts.length, 1)
  assert.equal(posts[0].headers.get('authorization'), 'Bearer t')
  assert.equal(posts[0].headers.get('accept-encoding'), 'gzip')
  assert.equal(posts[0].headers.get('host'), 'daily-cloudcode-pa.googleapis.com')
})

test('tlsFingerprint=false never loads wreq-js', async (t) => {
  let loads = 0
  const transport = new AgyTransport({
    tlsFingerprint: false,
    useSystemProxy: false,
    wreqLoader: async () => {
      loads += 1
      return undefined
    },
    nodePostImpl: async () => sseResponse('ok'),
  })
  t.after(() => transport.close())
  await transport.request({ url: PRIVATE_URL, accessToken: 't', body: BODY })
  assert.equal(loads, 0)
})

test('a broken wreq transport is logged once and then bypassed', async (t) => {
  let creates = 0
  let fetches = 0
  const warnings = []
  const module = {
    async createTransport() {
      creates += 1
      throw new Error('native binding unavailable')
    },
    async fetch() {
      fetches += 1
      return sseResponse('unused')
    },
  }
  const posts = []
  const transport = new AgyTransport({
    useSystemProxy: false,
    wreqLoader: async () => module,
    nodePostImpl: async () => {
      posts.push(true)
      return sseResponse('ok')
    },
    logger: {
      debug() {},
      info() {},
      warn(scope, message) {
        warnings.push({ scope, message })
      },
      error() {},
      getLevel: () => 'warn',
    },
  })
  t.after(() => transport.close())

  assert.equal(await (await transport.request({ url: PRIVATE_URL, accessToken: 't', body: BODY })).text(), 'ok')
  assert.equal(await (await transport.request({ url: PRIVATE_URL, accessToken: 't', body: BODY })).text(), 'ok')
  assert.equal(creates, 1, 'the fallback is sticky; the module is not retried')
  assert.equal(fetches, 0)
  assert.equal(posts.length, 2)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0].message, /falling back to the Node TLS stack/)
})

test('close() releases pooled wreq transports', async () => {
  const { module, calls } = fakeWreq()
  const transport = new AgyTransport({ useSystemProxy: false, wreqLoader: async () => module })
  await transport.request({ url: PRIVATE_URL, accessToken: 't', body: BODY })
  await transport.close()
  assert.equal(calls.closed, 1)
  await assert.rejects(
    transport.request({ url: PRIVATE_URL, accessToken: 't', body: BODY }),
    (error) => error.code === 'TRANSPORT',
  )
})

test('the Node fallback writes no browser-shaped defaults and decodes gzip', async (t) => {  const requests = []
  const server = net.createServer((socket) => {
    let buffer = ''
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      const end = buffer.indexOf('\r\n\r\n')
      if (end === -1) return
      requests.push(buffer.slice(0, end))
      const body = zlib.gzipSync(JSON.stringify({ ok: true }))
      socket.write(
        `HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-encoding: gzip\r\ncontent-length: ${body.length}\r\n\r\n`,
      )
      socket.end(body)
    })
    socket.on('error', () => {})
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const previousNoProxy = process.env.NO_PROXY
  process.env.NO_PROXY = '127.0.0.1'
  t.after(() => {
    if (previousNoProxy === undefined) delete process.env.NO_PROXY
    else process.env.NO_PROXY = previousNoProxy
  })

  const port = server.address().port
  const transport = new AgyTransport({ useSystemProxy: false, tlsFingerprint: false })
  t.after(() => transport.close())
  const response = await transport.request({
    url: `http://127.0.0.1:${port}/v1internal:loadCodeAssist`,
    accessToken: 'fixture-token',
    body: BODY,
  })
  assert.deepEqual(await response.json(), { ok: true })

  assert.equal(requests.length, 1)
  const lines = requests[0].split('\r\n')
  assert.match(lines[0], /^POST \/v1internal:loadCodeAssist HTTP\/1\.1$/)
  const names = lines.slice(1).map((line) => line.slice(0, line.indexOf(':')).toLowerCase())
  assert.equal(names[0], 'host')
  assert.deepEqual(names.filter((name) => !['host', 'connection', 'content-length'].includes(name)), [
    'user-agent',
    'authorization',
    'content-type',
    'accept-encoding',
  ])
  assert.ok(!names.includes('accept-language'), 'undici fetch defaults must not leak')
  assert.ok(!names.includes('sec-fetch-mode'), 'undici fetch defaults must not leak')
  assert.ok(!names.includes('accept'))
  assert.equal(names.at(-1), 'content-length')

})

test(
  'the real wreq transport writes the CLI header pairs in order',
  { skip: realWreq === undefined ? 'wreq-js (optional dependency) is not installed' : false },
  async (t) => {
    let requestHead
    const server = net.createServer((socket) => {
      let buffer = ''
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8')
        const end = buffer.indexOf('\r\n\r\n')
        if (end === -1) return
        requestHead = buffer.slice(0, end)
        socket.end('HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ncontent-length: 0\r\n\r\n')
      })
      socket.on('error', () => {})
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    t.after(() => server.close())
    const previousNoProxy = process.env.NO_PROXY
    process.env.NO_PROXY = '127.0.0.1'
    t.after(() => {
      if (previousNoProxy === undefined) delete process.env.NO_PROXY
      else process.env.NO_PROXY = previousNoProxy
    })

    const port = server.address().port
    const transport = new AgyTransport({ useSystemProxy: false })
    t.after(() => transport.close())
    const response = await transport.request({
      url: `http://127.0.0.1:${port}/v1internal:loadCodeAssist`,
      accessToken: 'fixture-token',
      body: BODY,
    })
    await response.text()

    const lines = requestHead.split('\r\n')
    assert.match(lines[0], /^POST \/v1internal:loadCodeAssist HTTP\/1\.1$/)
    assert.deepEqual(
      lines.slice(1).map((line) => line.slice(0, line.indexOf(':'))),
      ['Host', 'User-Agent', 'Content-Length', 'Authorization', 'Content-Type', 'Accept-Encoding'],
    )
    assert.equal(lines[3], `Content-Length: ${Buffer.byteLength(BODY)}`)
    assert.equal(lines[4], 'Authorization: Bearer fixture-token')
  },
)

function sseChunk(text) {
  return `${Buffer.byteLength(text).toString(16)}\r\n${text}\r\n`
}

async function startRawSseServer(t, onHead) {
  const server = net.createServer((socket) => {
    let buffer = ''
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      if (!buffer.includes('\r\n\r\n')) return
      onHead(socket)
    })
    socket.on('error', () => {})
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  return server.address().port
}

test(
  'a stream longer than the total budget is not preempted by the transport (R-001)',
  { skip: realWreq === undefined ? 'wreq-js (optional dependency) is not installed' : false },
  async (t) => {
    const previousNoProxy = process.env.NO_PROXY
    process.env.NO_PROXY = '127.0.0.1'
    t.after(() => {
      if (previousNoProxy === undefined) delete process.env.NO_PROXY
      else process.env.NO_PROXY = previousNoProxy
    })
    const port = await startRawSseServer(t, (socket) => {
      socket.write('HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ntransfer-encoding: chunked\r\n\r\n')
      socket.write(sseChunk('data: {"n":1}\n\n'))
      setTimeout(() => {
        socket.write(sseChunk('data: {"n":2}\n\n'))
        setTimeout(() => socket.end('0\r\n\r\n'), 60)
      }, 900)
    })

    const transport = new AgyTransport({ useSystemProxy: false, requestTimeoutMs: 700 })
    t.after(() => transport.close())
    const started = Date.now()
    const response = await transport.request({
      url: `http://127.0.0.1:${port}/v1internal:streamGenerateContent`,
      accessToken: 'fixture-token',
      body: BODY,
    })
    const events = []
    for await (const event of iterateSse(response, { signal: AbortSignal.timeout(10_000) })) {
      events.push(event.data)
    }
    assert.deepEqual(events, ['{"n":1}', '{"n":2}'])
    assert.ok(Date.now() - started >= 900, 'the whole stream was delivered past the configured budget')
  },
)

test(
  'an aborted stream cancels a wreq body read promptly (R-004)',
  { skip: realWreq === undefined ? 'wreq-js (optional dependency) is not installed' : false },
  async (t) => {
    const previousNoProxy = process.env.NO_PROXY
    process.env.NO_PROXY = '127.0.0.1'
    t.after(() => {
      if (previousNoProxy === undefined) delete process.env.NO_PROXY
      else process.env.NO_PROXY = previousNoProxy
    })
    const port = await startRawSseServer(t, (socket) => {
      socket.write('HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ntransfer-encoding: chunked\r\n\r\n')
      socket.write(sseChunk('data: {"n":1}\n\n'))
      // Keep the stream open so the abort path, not EOF, ends it.
    })

    const transport = new AgyTransport({ useSystemProxy: false })
    t.after(() => transport.close())
    const response = await transport.request({
      url: `http://127.0.0.1:${port}/v1internal:streamGenerateContent`,
      accessToken: 'fixture-token',
      body: BODY,
    })
    const controller = new AbortController()
    const started = Date.now()
    await assert.rejects(
      (async () => {
        for await (const event of iterateSse(response, { signal: controller.signal, idleTimeoutMs: 30_000 })) {
          assert.equal(event.data, '{"n":1}')
          controller.abort()
        }
      })(),
      (error) => error.code === 'ABORTED',
    )
    assert.ok(Date.now() - started < 2000, 'abort must not wait for the idle timeout')
  },
)
