/**
 * Google OAuth for the Antigravity public desktop client.
 *
 * PKCE S256 with a loopback callback. The verifier stays in Host memory,
 * keyed by an opaque random state, so the authorization URL itself carries
 * no secret and can be shown to the user for manual opening.
 */
import http from 'node:http'
import { createHash, randomBytes } from 'node:crypto'
import { AddressInfo } from 'node:net'
import {
  ANTIGRAVITY_CLIENT_ID,
  ANTIGRAVITY_CLIENT_SECRET,
  ANTIGRAVITY_SCOPES,
  GOOGLE_AUTH_ENDPOINT,
  GOOGLE_TOKEN_ENDPOINT,
  OAUTH_CALLBACK_PATH,
} from '../protocol/constants.js'
import { GatewayError } from '../shared/errors.js'
import { createDeadline } from '../shared/guards.js'
import type { FetchLike } from './transport/index.js'
import { readBoundedText } from './transport/index.js'

export interface OAuthClientCredentials {
  clientId: string
  clientSecret: string
}

/**
 * Resolve the OAuth desktop client pair. Allows paired environment overrides
 * (`ANTIGRAVITY_OAUTH_CLIENT_*` or `ANTIGRAVITY_CLIENT_*`), falling back to the
 * built-in public Antigravity CLI desktop client so browser sign-in stays zero-config.
 */
export function resolveOAuthClient(): OAuthClientCredentials {
  const oauthId = process.env.ANTIGRAVITY_OAUTH_CLIENT_ID?.trim()
  const oauthSecret = process.env.ANTIGRAVITY_OAUTH_CLIENT_SECRET?.trim()
  if (oauthId && oauthSecret) {
    return { clientId: oauthId, clientSecret: oauthSecret }
  }
  const envId = process.env.ANTIGRAVITY_CLIENT_ID?.trim()
  const envSecret = process.env.ANTIGRAVITY_CLIENT_SECRET?.trim()
  if (envId && envSecret) {
    return { clientId: envId, clientSecret: envSecret }
  }
  return {
    clientId: ANTIGRAVITY_CLIENT_ID,
    clientSecret: ANTIGRAVITY_CLIENT_SECRET,
  }
}

export interface AuthorizationStart {
  url: string
  state: string
  verifier: string
  redirectUri: string
}

/** Build the authorization URL; the caller keeps `verifier` server-side. */
export function buildAuthorizationUrl(port: number): AuthorizationStart {
  const { clientId } = resolveOAuthClient()
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const state = randomBytes(16).toString('hex')
  const redirectUri = `http://localhost:${port}${OAUTH_CALLBACK_PATH}`
  const url = new URL(GOOGLE_AUTH_ENDPOINT)
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('scope', ANTIGRAVITY_SCOPES.join(' '))
  url.searchParams.set('code_challenge', challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('state', state)
  url.searchParams.set('access_type', 'offline')
  url.searchParams.set('prompt', 'consent')
  return { url: url.toString(), state, verifier, redirectUri }
}

export interface TokenResponse {
  accessToken: string
  refreshToken?: string
  expiresAt: number
  email?: string
}

function emailFromIdToken(idToken: unknown): string | undefined {
  if (typeof idToken !== 'string') return undefined
  const parts = idToken.split('.')
  if (parts.length < 2 || !parts[1]) return undefined
  try {
    const json = Buffer.from(parts[1], 'base64url').toString('utf8')
    const parsed = JSON.parse(json) as Record<string, unknown>
    return typeof parsed.email === 'string' && parsed.email.length > 0 ? parsed.email : undefined
  } catch {
    return undefined
  }
}

function parseTokenBody(value: unknown, startedAt: number): TokenResponse {
  if (typeof value !== 'object' || value === null) {
    throw new GatewayError('Google token response was not an object', 'INVALID_RESPONSE')
  }
  const record = value as Record<string, unknown>
  if (typeof record.access_token !== 'string' || record.access_token.length === 0) {
    throw new GatewayError('Google token response carried no access token', 'INVALID_RESPONSE')
  }
  const expiresIn = typeof record.expires_in === 'number' && Number.isFinite(record.expires_in) ? record.expires_in : 3600
  const email = emailFromIdToken(record.id_token)
  return {
    accessToken: record.access_token,
    ...(typeof record.refresh_token === 'string' && record.refresh_token.length > 0 ? { refreshToken: record.refresh_token } : {}),
    expiresAt: startedAt + expiresIn * 1000,
    ...(email !== undefined ? { email } : {}),
  }
}

async function postTokenForm(fetchImpl: FetchLike, form: Record<string, string>, signal?: AbortSignal): Promise<TokenResponse> {
  const startedAt = Date.now()
  // Bound the whole exchange (headers and body) so a stalled body cannot hang login.
  const deadline = createDeadline(30_000, { signal })
  const bounded = deadline.signal
  try {
    let response: Response
    try {
      response = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(form).toString(),
        signal: bounded,
      })
    } catch (error) {
      throw new GatewayError('Google token endpoint unreachable', 'TRANSPORT', { cause: error })
    }
    // Bound the token body: a hostile or broken endpoint must not stream forever.
    const text = await readBoundedText(response, 64 * 1024, bounded).catch(() => '')
    if (!response.ok) {
      let code = 'AUTH'
      try {
        const parsed: unknown = JSON.parse(text)
        const errorValue = (parsed as Record<string, unknown>)?.error
        if (errorValue === 'invalid_grant') code = 'INVALID_CREDENTIAL'
      } catch {
        // Non-JSON error body.
      }
      throw new GatewayError(`Google token request failed (${response.status})`, code as GatewayError['code'], {
        status: response.status,
        detail: text.slice(0, 300),
      })
    }
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      throw new GatewayError('Google token response was not JSON', 'INVALID_RESPONSE')
    }
    return parseTokenBody(value, startedAt)
  } finally {
    deadline.dispose()
  }
}

/** Exchange an authorization code (with PKCE verifier) for tokens. */
export async function exchangeCode(
  fetchImpl: FetchLike,
  input: { code: string; verifier: string; redirectUri: string; signal?: AbortSignal },
): Promise<TokenResponse> {
  const { clientId, clientSecret } = resolveOAuthClient()
  return postTokenForm(
    fetchImpl,
    {
      client_id: clientId,
      client_secret: clientSecret,
      code: input.code,
      grant_type: 'authorization_code',
      redirect_uri: input.redirectUri,
      code_verifier: input.verifier,
    },
    input.signal,
  )
}

/** Refresh an access token; Google may rotate the refresh token. */
export async function refreshAccessToken(
  fetchImpl: FetchLike,
  refreshToken: string,
  signal?: AbortSignal,
): Promise<TokenResponse> {
  const { clientId, clientSecret } = resolveOAuthClient()
  return postTokenForm(
    fetchImpl,
    {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    },
    signal,
  )
}

export interface CallbackResult {
  code: string
  verifier: string
}

export interface CallbackServer {
  /** Resolves when Google redirects back with a valid code. */
  completed: Promise<CallbackResult>
  /** Actual bound port (differs from the request when port 0 was asked). */
  port: number
  close(): void
}

/**
 * Run a loopback-only callback server for one pending authorization.
 * Only `127.0.0.1` is bound; the state must match the pending verifier.
 */
export function startCallbackServer(
  expected: { state: string; verifier: string },
  options: { port: number; timeoutMs: number; signal?: AbortSignal },
): Promise<CallbackServer> {
  return new Promise<CallbackServer>((resolveServer, rejectServer) => {
    let settle: ((result: CallbackResult) => void) | undefined
    let fail: ((error: Error) => void) | undefined
    let serverSettled = false
    const completed = new Promise<CallbackResult>((resolve, reject) => {
      settle = resolve
      fail = reject
    })
    // Avoid unhandled rejection when nobody awaits `completed` after a close.
    completed.catch(() => {})

    /** Settle both the pending flow and the listener promise exactly once. */
    const abortServer = (error: GatewayError): void => {
      if (serverSettled) {
        fail?.(error)
        return
      }
      serverSettled = true
      fail?.(error)
      rejectServer(error)
    }

    const server = http.createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://localhost')
      if (url.pathname !== OAUTH_CALLBACK_PATH) {
        response.writeHead(404, { 'Content-Type': 'text/plain' })
        response.end('not found')
        return
      }
      const error = url.searchParams.get('error')
      const code = url.searchParams.get('code')
      const state = url.searchParams.get('state')
      if (error) {
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        response.end('<html><body><h3>Antigravity sign-in was cancelled.</h3>You can close this tab and return to DSH.</body></html>')
        fail?.(new GatewayError(`Google authorization failed: ${error}`, 'AUTH'))
        return
      }
      if (!code || state !== expected.state) {
        // A stray or stale callback (old tab, prefetch) must not kill the
        // pending login; reject this request and keep waiting.
        response.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
        response.end('<html><body><h3>Invalid sign-in callback.</h3>Start a new login from DSH.</body></html>')
        return
      }
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      response.end('<html><body><h3>Antigravity sign-in complete.</h3>You can close this tab and return to DSH.</body></html>')
      settle?.({ code, verifier: expected.verifier })
    })

    const timeout = setTimeout(() => {
      abortServer(new GatewayError('Antigravity sign-in timed out waiting for the browser callback', 'TIMEOUT'))
      close()
    }, options.timeoutMs)

    const onAbort = () => {
      abortServer(new GatewayError('Antigravity sign-in was cancelled', 'ABORTED'))
      close()
    }
    options.signal?.addEventListener('abort', onAbort, { once: true })

    function close(): void {
      clearTimeout(timeout)
      options.signal?.removeEventListener('abort', onAbort)
      try {
        server.close()
        server.closeAllConnections?.()
      } catch {
        // Already closed.
      }
    }

    server.once('error', (error) => {
      clearTimeout(timeout)
      options.signal?.removeEventListener('abort', onAbort)
      if (serverSettled) return
      serverSettled = true
      rejectServer(new GatewayError(`Cannot bind the OAuth callback port: ${String(error)}`, 'TRANSPORT', { cause: error }))
    })
    server.listen(options.port, '127.0.0.1', () => {
      const address = server.address() as AddressInfo | null
      if (serverSettled) return
      serverSettled = true
      resolveServer({
        completed,
        port: address?.port ?? options.port,
        close,
      })
    })
  })
}
