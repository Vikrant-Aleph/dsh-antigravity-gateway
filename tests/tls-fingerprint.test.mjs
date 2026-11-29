/**
 * Live ClientHello check for the optional wreq-js transport.
 *
 * The handshake is captured by a loopback TCP listener that reads the
 * ClientHello and drops the connection, so no external host is contacted. The
 * test is skipped when the optional dependency (or its native binding) is not
 * installed, which is a supported configuration.
 *
 * Assertions cover what the emulation is configured to do. The measured JA3 is
 * NOT the official hash: BoringSSL cannot reproduce Go's cipher order and
 * extension set, and TECHNICAL.md §2.4 records the residual differences.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import net from 'node:net'
import { AGY_TLS_PROFILE, AGY_TLS_REPRODUCED_EXTENSIONS, buildAgyTlsEmulation } from '../lib/protocol/client-shape.js'

let wreq
try {
  const module = await import('wreq-js')
  wreq = typeof module.createTransport === 'function' ? module : undefined
} catch {
  wreq = undefined
}
// The dedicated CI job sets EXPECT_WREQ=1 so a missing optional dependency is
// a red build instead of a silent skip (REVIEW-001 R-007).
if (process.env.EXPECT_WREQ === '1' && wreq === undefined) {
  throw new Error('EXPECT_WREQ=1 but wreq-js (or its native binding) is not installed')
}

const GREASE = new Set([0x0a0a, 0x1a1a, 0x2a2a, 0x3a3a, 0x4a4a, 0x5a5a, 0x6a6a, 0x7a7a, 0x8a8a, 0x9a9a, 0xaaaa, 0xbaba, 0xcaca, 0xdada, 0xeaea, 0xfafa])

function parseClientHello(buffer) {
  assert.equal(buffer[0], 0x16, 'TLS handshake record')
  let offset = 5
  assert.equal(buffer[offset], 0x01, 'ClientHello')
  offset += 4
  const legacyVersion = buffer.readUInt16BE(offset)
  offset += 2 + 32
  const sessionLength = buffer[offset]
  offset += 1 + sessionLength
  const cipherLength = buffer.readUInt16BE(offset)
  offset += 2
  const ciphers = []
  for (let index = 0; index < cipherLength; index += 2) ciphers.push(buffer.readUInt16BE(offset + index))
  offset += cipherLength
  const compressionLength = buffer[offset]
  offset += 1 + compressionLength
  const extensionsLength = buffer.readUInt16BE(offset)
  offset += 2
  const extensions = []
  const end = offset + extensionsLength
  while (offset < end) {
    const type = buffer.readUInt16BE(offset)
    const length = buffer.readUInt16BE(offset + 2)
    extensions.push({ type, data: buffer.subarray(offset + 4, offset + 4 + length) })
    offset += 4 + length
  }
  const alpnData = extensions.find((entry) => entry.type === 16)?.data
  const alpn = []
  if (alpnData) {
    const total = alpnData.readUInt16BE(0)
    for (let index = 2; index < 2 + total; ) {
      const length = alpnData[index]
      alpn.push(alpnData.subarray(index + 1, index + 1 + length).toString('latin1'))
      index += 1 + length
    }
  }
  const groupsData = extensions.find((entry) => entry.type === 10)?.data
  const groups = []
  if (groupsData) {
    const count = groupsData.readUInt16BE(0)
    for (let index = 0; index < count; index += 2) groups.push(groupsData.readUInt16BE(2 + index))
  }
  const sigalgsData = extensions.find((entry) => entry.type === 13)?.data
  const sigalgs = []
  if (sigalgsData) {
    const count = sigalgsData.readUInt16BE(0)
    for (let index = 0; index < count; index += 2) sigalgs.push(sigalgsData.readUInt16BE(2 + index))
  }
  const versionsData = extensions.find((entry) => entry.type === 43)?.data
  const versions = []
  if (versionsData) {
    const count = versionsData[0]
    for (let index = 0; index < count; index += 2) versions.push(versionsData.readUInt16BE(1 + index))
  }
  return { legacyVersion, ciphers, extensionIds: extensions.map((entry) => entry.type), alpn, groups, sigalgs, versions }
}

function ja3(hello) {
  const join = (values) => values.filter((value) => !GREASE.has(value)).join('-')
  return crypto
    .createHash('md5')
    .update(`${hello.legacyVersion},${join(hello.ciphers)},${join(hello.extensionIds)},${join(hello.groups)},0`)
    .digest('hex')
}

/** JA4 as specified by FoxIO: `a_b_c`, with the signature-algorithm list in wire order. */
function ja4(hello) {
  const hex = (value) => value.toString(16).padStart(4, '0')
  const digest = (value) => crypto.createHash('sha256').update(value).digest('hex').slice(0, 12)
  const ciphers = hello.ciphers.map(hex).sort()
  const extensions = hello.extensionIds.filter((id) => id !== 0 && id !== 16).map(hex).sort()
  const version = hello.versions.includes(0x0304) ? '13' : '12'
  const sni = hello.extensionIds.includes(0) ? 'd' : 'i'
  const alpn = hello.alpn[0] === 'h2' ? 'h2' : hello.alpn[0] === 'http/1.1' ? 'h1' : '00'
  const a = `t${version}${sni}${String(hello.ciphers.length).padStart(2, '0')}${String(hello.extensionIds.length).padStart(2, '0')}${alpn}`
  return `${a}_${digest(ciphers.join(','))}_${digest(`${extensions.join(',')}_${hello.sigalgs.map(hex).join(',')}`)}`
}

/** Capture the ClientHello emitted by one wreq transport. */
async function captureHello() {
  let resolveHello
  const hello = new Promise((resolve) => {
    resolveHello = resolve
  })
  const server = net.createServer((socket) => {
    let chunks = []
    let total = 0
    socket.on('data', (chunk) => {
      chunks.push(chunk)
      total += chunk.length
      if (total < 5) return
      const head = Buffer.concat(chunks)
      const needed = 5 + head.readUInt16BE(3)
      if (total < needed) return
      try {
        resolveHello(parseClientHello(Buffer.concat(chunks)))
      } catch (error) {
        resolveHello({ error })
      } finally {
        socket.destroy()
      }
    })
    socket.on('error', () => {})
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const transport = await wreq.createTransport({
    emulation: buildAgyTlsEmulation(),
    resolve: { 'probe.example': '127.0.0.1' },
    connectTimeout: 5000,
  })
  try {
    await wreq.fetch(`https://probe.example:${port}/`, {
      method: 'POST',
      body: '{}',
      headers: [['content-type', 'application/json']],
      disableDefaultHeaders: true,
      timeout: 5000,
      transport,
    })
  } catch {
    // The probe never completes a handshake; only the ClientHello matters.
  } finally {
    await transport.close().catch(() => {})
  }
  const result = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ error: 'timeout' }), 10_000)
    void hello.then((value) => {
      clearTimeout(timer)
      resolve(value)
    })
  })
  server.close()
  return result
}

test(
  'the emulated ClientHello offers the captured cipher set and ALPN',
  { skip: wreq === undefined ? 'wreq-js (optional dependency) is not installed' : false },
  async (t) => {
    const hello = await captureHello()
    if (hello.error) throw new Error(`ClientHello capture failed: ${hello.error}`)
    const official = {
      legacyVersion: AGY_TLS_PROFILE.legacyVersion,
      ciphers: [...AGY_TLS_PROFILE.cipherSuites],
      extensionIds: [...AGY_TLS_PROFILE.extensionOrder],
      alpn: [...AGY_TLS_PROFILE.alpn],
      groups: [...AGY_TLS_PROFILE.groups],
      sigalgs: [...AGY_TLS_PROFILE.signatureAlgorithms],
      versions: [0x0304, 0x0303],
    }
    assert.equal(ja4(official), AGY_TLS_PROFILE.ja4, 'the test JA4 implementation must match the published capture')
    t.diagnostic(`measured JA3 ${ja3(hello)} (official ${AGY_TLS_PROFILE.ja3})`)
    t.diagnostic(`measured JA4 ${ja4(hello)} (official ${AGY_TLS_PROFILE.ja4})`)
    assert.equal(hello.legacyVersion, 771)
    assert.deepEqual(hello.alpn, ['http/1.1'])
    assert.match(ja4(hello), /^t13d1312h1_f57a46bbacb6_/, 'JA4_a and JA4_b match the capture; only JA4_c differs')
    assert.deepEqual(
      [...new Set(hello.ciphers)].sort((left, right) => left - right),
      [...new Set(AGY_TLS_PROFILE.cipherSuites)].sort((left, right) => left - right),
    )
    assert.equal(hello.ciphers.filter((id) => GREASE.has(id)).length, 0, 'GREASE must stay disabled')
    assert.deepEqual(hello.extensionIds.slice(0, AGY_TLS_REPRODUCED_EXTENSIONS.length), [...AGY_TLS_REPRODUCED_EXTENSIONS])
    const extras = hello.extensionIds.slice(AGY_TLS_REPRODUCED_EXTENSIONS.length)
    assert.ok(extras.every((id) => id === 45), `unexpected extra extensions: ${extras.join(',')}`)
    assert.ok(!hello.extensionIds.includes(50), 'sigalgs_cert is not emulated')
  },
)
