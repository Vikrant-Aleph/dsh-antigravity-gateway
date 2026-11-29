/**
 * Wire shape of the official Antigravity CLI client: the HTTP header set and
 * order on private endpoint calls, and the TLS ClientHello parameters of the
 * Go client the CLI ships.
 *
 * Dated observations, not a published specification. Provenance is recorded in
 * TECHNICAL.md §2; in short:
 * - headers: agy 1.5.18 / 1.5.19 captures (2026-11-28 / 2026-11-29)
 * - TLS:     the `antigravity` network shape captured from the same releases
 *
 * Pure module: exports data and pure builders only. The transports decide how
 * much of the shape they can reproduce.
 */
import { buildCliUserAgent } from './constants.js'

/**
 * Header names in the exact wire order and casing of a CLI content request:
 * `Host`, `User-Agent`, `Content-Length`, `Authorization`, `Content-Type`,
 * `Accept-Encoding`. The CLI sends no `Accept`, `Connection`, client hints or
 * tracing headers.
 */
export const AGY_CLI_HEADER_ORDER = [
  'Host',
  'User-Agent',
  'Content-Length',
  'Authorization',
  'Content-Type',
  'Accept-Encoding',
] as const

export interface AgyHeaderInput {
  /** Target host, including a non-default port (`new URL(url).host`). */
  host: string
  accessToken: string
  /** UTF-8 byte length of the JSON body. */
  bodyLength: number
  /** Override the CLI identity (tests). */
  userAgent?: string
  /**
   * Include `Host` and `Content-Length`. The wreq transport writes exactly the
   * headers it is given; Node's undici always frames the request itself, so it
   * must receive only the application headers.
   * @default true
   */
  framing?: boolean
}

/** Build the private-request headers in CLI wire order. */
export function buildAgyRequestHeaders(input: AgyHeaderInput): Array<[string, string]> {
  const values: Record<string, string> = {
    host: input.host,
    'user-agent': input.userAgent ?? buildCliUserAgent(),
    'content-length': String(input.bodyLength),
    authorization: `Bearer ${input.accessToken}`,
    'content-type': 'application/json',
    'accept-encoding': 'gzip',
  }
  const includeFraming = input.framing ?? true
  return AGY_CLI_HEADER_ORDER.filter((name) => includeFraming || (name !== 'Host' && name !== 'Content-Length')).map(
    (name) => [name, values[name.toLowerCase()]!] as [string, string],
  )
}

/** Captured ClientHello of the official CLI (Go crypto/tls). */
export interface AgyTlsProfile {
  /** Human-readable provenance; never parsed. */
  source: string
  capturedAt: string
  /** Official JA3 of the capture. */
  ja3: string
  /** Official JA4 of the capture. */
  ja4: string
  legacyVersion: number
  cipherSuites: readonly number[]
  /** Extension ids in the captured order. */
  extensionOrder: readonly number[]
  groups: readonly number[]
  signatureAlgorithms: readonly number[]
  ecPointFormats: readonly number[]
  alpn: readonly string[]
}

/**
 * Fields decoded from the official capture. The CLI is a Go program: TLS 1.3
 * cipher suites come last, the signature-algorithm list carries the PSS-PSS
 * entries, and the extension order is Go's (no `psk_key_exchange_modes`).
 */
export const AGY_TLS_PROFILE: AgyTlsProfile = {
  source: 'Antigravity CLI 1.5.19 consumer print, Go linux/amd64',
  capturedAt: '2026-11-29',
  ja3: '03117a8ed39ef02427ebbc39f121275c',
  ja4: 't13d1312h1_f57a46bbacb6_f50d94e863eb',
  legacyVersion: 771,
  cipherSuites: [
    0xc02b, 0xc02f, 0xc02c, 0xc030, 0xcca9, 0xcca8, 0xc009, 0xc013, 0xc00a, 0xc014, 0x1301, 0x1302, 0x1303,
  ],
  extensionOrder: [0, 11, 65281, 23, 18, 5, 10, 13, 50, 16, 43, 51],
  groups: [0x11ec, 0x11eb, 0x11ed, 0x1d, 0x17, 0x18, 0x19],
  signatureAlgorithms: [
    0x0904, 0x0905, 0x0906, 0x0804, 0x0403, 0x0807, 0x0805, 0x0806, 0x0401, 0x0501, 0x0601, 0x0503, 0x0603,
  ],
  ecPointFormats: [0],
  alpn: ['http/1.1'],
}

/** BoringSSL names for the profile's cipher ids, in the captured order. */
const CIPHER_NAMES: Readonly<Record<number, string>> = {
  0x1301: 'TLS_AES_128_GCM_SHA256',
  0x1302: 'TLS_AES_256_GCM_SHA384',
  0x1303: 'TLS_CHACHA20_POLY1305_SHA256',
  0xc02b: 'ECDHE-ECDSA-AES128-GCM-SHA256',
  0xc02f: 'ECDHE-RSA-AES128-GCM-SHA256',
  0xc02c: 'ECDHE-ECDSA-AES256-GCM-SHA384',
  0xc030: 'ECDHE-RSA-AES256-GCM-SHA384',
  0xcca9: 'ECDHE-ECDSA-CHACHA20-POLY1305',
  0xcca8: 'ECDHE-RSA-CHACHA20-POLY1305',
  0xc009: 'ECDHE-ECDSA-AES128-SHA',
  0xc013: 'ECDHE-RSA-AES128-SHA',
  0xc00a: 'ECDHE-ECDSA-AES256-SHA',
  0xc014: 'ECDHE-RSA-AES256-SHA',
}

/**
 * Signature algorithms BoringSSL accepts, in the CLI's relative order minus the
 * PSS-PSS entries BoringSSL cannot emit (0x0904–0x0906). The measured order is
 * recorded in TECHNICAL.md §2.4.
 */
export const AGY_TLS_SIGNATURE_ALGORITHMS = [
  'rsa_pss_rsae_sha256',
  'ecdsa_secp256r1_sha256',
  'ed25519',
  'rsa_pss_rsae_sha384',
  'rsa_pss_rsae_sha512',
  'rsa_pkcs1_sha256',
  'ecdsa_secp384r1_sha384',
  'rsa_pkcs1_sha384',
  'ecdsa_secp521r1_sha512',
  'rsa_pkcs1_sha512',
].join(':')

/**
 * Curves BoringSSL accepts, in the CLI's relative order minus the hybrid groups
 * that wreq-js rejects (`SECP256R1MLKEM768`, `SECP384R1MLKEM1024`) and P-521.
 * The measured list is recorded in TECHNICAL.md §2.4.
 */
export const AGY_TLS_CURVES = 'X25519MLKEM768:X25519:P-256:P-384'

/**
 * Extensions this path can order. `signature_algorithms_cert` (50) is absent
 * because BoringSSL emits it from its own configuration only.
 */
export const AGY_TLS_REPRODUCED_EXTENSIONS: readonly number[] = AGY_TLS_PROFILE.extensionOrder.filter((id) => id !== 50)

/** TLS emulation block understood by wreq-js (`emulation.tlsOptions`). */
export interface AgyTlsEmulation {
  tlsOptions: {
    alpnProtocols: string[]
    alpsProtocols: string[]
    greaseEnabled: boolean
    enableEchGrease: boolean
    enableOcspStapling: boolean
    enableSignedCertTimestamps: boolean
    sessionTicket: boolean
    preSharedKey: boolean
    cipherList: string
    curvesList: string
    sigalgsList: string
    extensionPermutation: number[]
    permuteExtensions: boolean
  }
}

/**
 * Best-effort ClientHello for the optional wreq-js transport. BoringSSL does
 * not expose every field of the Go capture (TLS 1.3 suites lead the cipher
 * list, `psk_key_exchange_modes` is always present), so this is an alignment,
 * not a byte-identical replay; TECHNICAL.md §2.4 lists the residual deltas.
 */
export function buildAgyTlsEmulation(): AgyTlsEmulation {
  return {
    tlsOptions: {
      alpnProtocols: ['HTTP1'],
      alpsProtocols: [],
      greaseEnabled: false,
      enableEchGrease: false,
      enableOcspStapling: true,
      enableSignedCertTimestamps: true,
      sessionTicket: false,
      preSharedKey: false,
      cipherList: AGY_TLS_PROFILE.cipherSuites.map((id) => CIPHER_NAMES[id]!).join(':'),
      curvesList: AGY_TLS_CURVES,
      sigalgsList: AGY_TLS_SIGNATURE_ALGORITHMS,
      extensionPermutation: [...AGY_TLS_REPRODUCED_EXTENSIONS],
      permuteExtensions: false,
    },
  }
}
