/**
 * Optional wreq-js transport (Rust + BoringSSL) for private endpoint requests.
 *
 * Node's TLS stack cannot express the Go ClientHello of the official CLI, so
 * when the optional `wreq-js` dependency is installed this module delegates the
 * handshake to it with the captured profile from `protocol/client-shape.ts`.
 * The module is loaded lazily and never becomes a hard dependency: callers fall
 * back to the Node transport when it is missing or cannot build a transport.
 */
import { buildAgyTlsEmulation } from '../../protocol/client-shape.js'

export interface WreqResponseLike {
  status: number
  ok: boolean
  headers: { get(name: string): string | null }
  body: ReadableStream<Uint8Array> | null
}

export interface WreqTransportLike {
  close(): Promise<void>
}

export interface WreqModuleLike {
  createTransport(options: Record<string, unknown>): Promise<WreqTransportLike>
  fetch(url: string, init: Record<string, unknown>): Promise<WreqResponseLike>
}

/** Raised when wreq-js is present but cannot be used on this machine. */
export class WreqUnavailableError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined)
    this.name = 'WreqUnavailableError'
  }
}

let modulePromise: Promise<WreqModuleLike | undefined> | undefined

/** Load the optional module once; never throws. */
export function loadWreq(): Promise<WreqModuleLike | undefined> {
  // A non-literal specifier keeps the build independent of the optional package.
  const specifier = 'wreq-js'
  modulePromise ??= import(specifier)
    .then((module: unknown) => (isWreqModule(module) ? module : undefined))
    .catch(() => undefined)
  return modulePromise
}

function isWreqModule(value: unknown): value is WreqModuleLike {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as { fetch?: unknown; createTransport?: unknown }
  return typeof candidate.fetch === 'function' && typeof candidate.createTransport === 'function'
}

export interface WreqPosterOptions {
  /** TCP connect timeout for a pooled transport. */
  connectTimeoutMs: number
  /** Read timeout between body bytes. */
  readTimeoutMs: number
}

export interface WreqPostOptions {
  headers: readonly (readonly [string, string])[]
  body: string
  signal?: AbortSignal
  /** Resolved proxy URL for this target, if any. */
  proxy?: string
}

const MAX_TRANSPORTS = 4
const POOL_IDLE_TIMEOUT_MS = 300_000

/**
 * Pooled wreq transports, one per proxy route (the same keying the undici
 * dispatcher pool uses). A connection returns to the pool only after its body
 * has been fully consumed, which the SSE reader does.
 */
export class WreqPoster {
  private readonly transports = new Map<string, Promise<WreqTransportLike>>()
  private readonly module: WreqModuleLike
  private readonly options: WreqPosterOptions
  private closed = false

  constructor(module: WreqModuleLike, options: WreqPosterOptions) {
    this.module = module
    this.options = options
  }

  /**
   * POST one private request through the emulated handshake.
   *
   * `timeout: 0` disables wreq's own whole-request deadline on purpose
   * (REVIEW-001 R-001): the router owns the total budget and finishes an
   * over-budget stream by keeping the delivered output, while wreq would
   * abort the body and surface a transport error. Connect time is bounded by
   * `connectTimeout`; body stalls and the header wait by `readTimeout`, with
   * the caller's signal also able to abort (REVIEW-002 R-009).
   *
   * AbortSignal caveat (REVIEW-001 R-004): wreq does not interrupt a body
   * read that is already in flight; the SSE/body readers must cancel the
   * reader (they do, in their `finally` blocks). Do not add a call site that
   * reads the body directly.
   */
  async post(url: string, init: WreqPostOptions): Promise<Response> {
    if (this.closed) throw new WreqUnavailableError('The wreq TLS transport is closed')
    const transport = await this.transportFor(init.proxy)
    const response = await this.module.fetch(url, {
      method: 'POST',
      headers: init.headers.map(([name, value]) => [name, value]),
      body: init.body,
      disableDefaultHeaders: true,
      timeout: 0,
      ...(init.signal !== undefined ? { signal: init.signal } : {}),
      transport,
    })
    return response as unknown as Response
  }

  private transportFor(proxy: string | undefined): Promise<WreqTransportLike> {
    const key = proxy ?? 'direct'
    const existing = this.transports.get(key)
    if (existing) {
      // Refresh LRU insertion order.
      this.transports.delete(key)
      this.transports.set(key, existing)
      return existing
    }
    if (this.transports.size >= MAX_TRANSPORTS) {
      const oldest = this.transports.entries().next().value
      if (oldest) {
        this.transports.delete(oldest[0])
        void oldest[1]
          .then((transport) => transport.close())
          .catch(() => {})
      }
    }
    const created = this.module
      .createTransport({
        emulation: buildAgyTlsEmulation(),
        connectTimeout: this.options.connectTimeoutMs,
        readTimeout: this.options.readTimeoutMs,
        poolIdleTimeout: POOL_IDLE_TIMEOUT_MS,
        ...(proxy !== undefined ? { proxy } : {}),
      })
      .catch((error: unknown) => {
        this.transports.delete(key)
        const detail = error instanceof Error ? error.message : String(error)
        throw new WreqUnavailableError(`wreq-js could not build a TLS transport: ${detail}`, error)
      })
    this.transports.set(key, created)
    return created
  }

  async close(): Promise<void> {
    this.closed = true
    const pending = Array.from(this.transports.values())
    this.transports.clear()
    await Promise.allSettled(
      pending.map(async (promise) => {
        const transport = await promise.catch(() => undefined)
        if (transport) await transport.close().catch(() => {})
      }),
    )
  }
}
