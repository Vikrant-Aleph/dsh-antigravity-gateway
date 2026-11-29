import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import {
  AGY_CLI_HEADER_ORDER,
  AGY_TLS_PROFILE,
  AGY_TLS_REPRODUCED_EXTENSIONS,
  buildAgyRequestHeaders,
  buildAgyTlsEmulation,
} from '../lib/protocol/client-shape.js'
import { buildCliUserAgent } from '../lib/protocol/constants.js'

test('private requests use the CLI header set, order, and casing', () => {
  const headers = buildAgyRequestHeaders({
    host: 'daily-cloudcode-pa.googleapis.com',
    accessToken: 'fixture-token',
    bodyLength: 42,
  })
  assert.deepEqual(headers.map(([name]) => name), [...AGY_CLI_HEADER_ORDER])
  assert.deepEqual(Object.fromEntries(headers), {
    Host: 'daily-cloudcode-pa.googleapis.com',
    'User-Agent': headers[1][1],
    'Content-Length': '42',
    Authorization: 'Bearer fixture-token',
    'Content-Type': 'application/json',
    'Accept-Encoding': 'gzip',
  })
  assert.match(
    headers[1][1],
    /^antigravity\/cli\/1\.5\.19 \(aidev_client; os_type=\w+; arch=\w+; cl=1031513713; auth_method=consumer\)$/,
  )
  // The CLI sends no Accept, Connection, client hints, or tracing headers.
  assert.deepEqual(headers.map(([name]) => name.toLowerCase()).sort(), [
    'accept-encoding',
    'authorization',
    'content-length',
    'content-type',
    'host',
    'user-agent',
  ])
})

test('an overridden CLI version never carries a foreign change list', () => {
  const userAgent = buildCliUserAgent('1.5.20', 'win32', 'x64')
  assert.equal(
    userAgent,
    'antigravity/cli/1.5.20 (aidev_client; os_type=windows; arch=amd64; auth_method=consumer)',
  )
  assert.ok(!userAgent.includes('cl='), 'a change list belongs to exactly one version')
})

test('framing=false keeps only the headers Node cannot position itself', () => {
  const headers = buildAgyRequestHeaders({
    host: 'example.test',
    accessToken: 't',
    bodyLength: 2,
    userAgent: 'antigravity/cli/test',
    framing: false,
  })
  assert.deepEqual(headers, [
    ['User-Agent', 'antigravity/cli/test'],
    ['Authorization', 'Bearer t'],
    ['Content-Type', 'application/json'],
    ['Accept-Encoding', 'gzip'],
  ])
})

test('the recorded TLS profile reproduces the official JA3', () => {
  const profile = AGY_TLS_PROFILE
  const ja3 = crypto
    .createHash('md5')
    .update(
      [
        profile.legacyVersion,
        profile.cipherSuites.map((id) => id).join('-'),
        profile.extensionOrder.join('-'),
        profile.groups.join('-'),
        profile.ecPointFormats.join('-'),
      ].join(','),
    )
    .digest('hex')
  assert.equal(ja3, profile.ja3)
  assert.deepEqual(profile.alpn, ['http/1.1'])
  assert.equal(profile.cipherSuites.length, 13)
  assert.equal(profile.extensionOrder.length, 12)
  // Go puts the TLS 1.3 suites last; a browser profile would lead with them.
  assert.deepEqual(profile.cipherSuites.slice(-3), [0x1301, 0x1302, 0x1303])
  assert.ok(profile.signatureAlgorithms.includes(0x0904), 'the capture carries the PSS-PSS signature algorithms')
})

test('the wreq TLS emulation mirrors the captured suites and order', () => {
  const emulation = buildAgyTlsEmulation()
  const { tlsOptions } = emulation
  assert.deepEqual(tlsOptions.alpnProtocols, ['HTTP1'])
  assert.equal(tlsOptions.greaseEnabled, false)
  assert.equal(tlsOptions.sessionTicket, false)
  assert.equal(tlsOptions.permuteExtensions, false)
  const cipherList = tlsOptions.cipherList.split(':')
  assert.equal(cipherList.length, AGY_TLS_PROFILE.cipherSuites.length)
  assert.equal(cipherList[0], 'ECDHE-ECDSA-AES128-GCM-SHA256')
  assert.equal(cipherList.at(-1), 'TLS_CHACHA20_POLY1305_SHA256')
  // BoringSSL derives the signature_algorithms_cert extension itself.
  assert.deepEqual(tlsOptions.extensionPermutation, [...AGY_TLS_REPRODUCED_EXTENSIONS])
  assert.ok(!tlsOptions.extensionPermutation.includes(50))
  assert.equal(tlsOptions.curvesList, 'X25519MLKEM768:X25519:P-256:P-384')
})
