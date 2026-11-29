/**
 * DSH LLM adapter for the Antigravity Cloud Code wire protocol.
 *
 * One adapter instance owns the configured provider routes. It resolves the
 * account credential, builds the CLI-shaped envelope, streams SSE events into
 * DSH chunks, and classifies failures into the provider-neutral taxonomy.
 */
import {
  LlmAdapter,
  LlmError,
  type GenerateOptions,
  type LlmModelInfo,
  type LlmProviderInfo,
  type LlmResolvedModelInfo,
  type ReasoningEffortId,
  type StreamChunk,
} from '@deepseek-ai/dsh-llm'
import type { AuthManager } from '../core/auth.js'
import { accountCacheKey, type ModelCatalog } from '../core/catalog.js'
import type { GatewayLogger } from '../core/logger.js'
import { noopLogger } from '../core/logger.js'
import { AgyTransport, cancelResponse, readBoundedText } from '../core/transport/index.js'
import { PATH_STREAM } from '../protocol/constants.js'
import { MODEL_DEFINITIONS, resolveRoute, type ResolvedRoute } from '../protocol/models.js'
import { buildEnvelope, requestSessionKey, RequestSessionStore, type PayloadRequest } from '../protocol/payload.js'
import {
  GatewayError,
  isGatewayError,
  parseRetryAfterMs,
  reportsContextOverflow,
  reportsModelCapacity,
  sanitizeProviderText,
  statusToError,
} from '../shared/errors.js'
import { abortedChunk, assembleStreamChunks, toLlmError } from './stream-assembler.js'
import type { AttachmentsServiceLike } from './types.js'

export { toLlmError }
export type { AttachmentsServiceLike }

const MAX_CAPACITY_RETRIES = 2
const CAPACITY_RETRY_BASE_DELAY_MS = 1500
const CAPACITY_RETRY_MAX_DELAY_MS = 8000
const MAX_ERROR_BODY_BYTES = 64 * 1024

/** Cap for the opt-in request dump; the file holds conversation content. */
const DUMP_MAX_BYTES = 8 * 1024 * 1024

export interface AdapterOptions {
  providers: readonly string[]
  auth: AuthManager
  catalog: ModelCatalog
  transport: AgyTransport
  endpoints: readonly string[]
  logger?: GatewayLogger
  /** Resolves the DSH attachments service lazily (image input). */
  getAttachments?: () => AttachmentsServiceLike | undefined
  imageInput?: boolean
  maxImageBytes?: number
  /** Diagnostic: append every outgoing envelope to this file. Never default. */
  dumpRequestsTo?: string
  /** Test seam: cap for the diagnostic dump. @default 8 MiB */
  dumpMaxBytes?: number
  /** Automatically switch to another account when quota is exhausted. @default false */
  autoSwitchAccount?: boolean
  /** Dynamic runtime getter for auto-switch preference (overrides static flag when provided). */
  getAutoSwitchAccount?: () => boolean
  /** Test seam: override base delay for 503 capacity backoff. */
  capacityRetryBaseDelayMs?: number
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(new GatewayError('The Antigravity request was cancelled', 'ABORTED'))
      },
      { once: true },
    )
  })
}

function canRetryBeforeOutput(hasEmitted: boolean, signal?: AbortSignal): boolean {
  return !hasEmitted && !signal?.aborted
}

export class AntigravityGatewayAdapter extends LlmAdapter {
  private readonly options: AdapterOptions
  private readonly logger: GatewayLogger
  private readonly sessions = new RequestSessionStore()
  private dumpCapped = false
  /** Serializes the dump's check-and-append so concurrent streams share one cap. */
  private dumpQueue: Promise<void> = Promise.resolve()

  constructor(options: AdapterOptions) {
    super()
    this.options = options
    this.logger = options.logger ?? noopLogger
  }

  private owns(provider: string): boolean {
    return this.options.providers.includes(provider)
  }

  /** Read the preference when a failover is about to happen, not when the stream starts. */
  private autoSwitchEnabled(): boolean {
    return this.options.getAutoSwitchAccount?.() ?? this.options.autoSwitchAccount ?? false
  }

  override providerInfo(provider: string): LlmProviderInfo {
    if (!this.owns(provider)) throw new LlmError('Unknown Antigravity gateway provider route', 'NO_ADAPTER')
    return { id: provider, name: 'Antigravity Gateway' }
  }

  override async listModels(provider: string, signal?: AbortSignal): Promise<readonly LlmModelInfo[]> {
    this.providerInfo(provider)
    let definitions
    try {
      definitions = await this.options.catalog.list(signal)
    } catch (error) {
      // Before sign-in (or when discovery is unavailable) the selector still
      // shows the advisory pinned snapshot; requests carry the login hint.
      if (isGatewayError(error) && error.code === 'AUTH') {
        definitions = MODEL_DEFINITIONS
      } else {
        throw error
      }
    }
    const inputModalities = this.options.imageInput === false ? (['text'] as const) : (['text', 'image'] as const)
    return definitions.map((definition) => {
      const detail = this.options.catalog.getModelDetail?.(definition.id)
      const exhausted = detail !== undefined && 'status' in detail && detail.status === 'quota-exhausted'
      return {
        provider,
        id: definition.id,
        name: definition.name,
        ...(definition.description !== undefined ? { description: definition.description } : {}),
        inputModalities,
        ...(exhausted
          ? { badge: { text: { en: 'Quota 0%', zh: '配额已用尽' }, tone: 'warning' as const } }
          : {}),
      }
    })
  }

  override async resolveModel(provider: string, model: string, _signal?: AbortSignal): Promise<LlmResolvedModelInfo> {
    this.providerInfo(provider)
    let resolved: ResolvedRoute
    try {
      resolved = resolveRoute(model)
    } catch (error) {
      throw toLlmError(error)
    }
    const definition = resolved.definition
    const inputModalities = this.options.imageInput === false ? (['text'] as const) : (['text', 'image'] as const)
    return {
      provider,
      id: definition.id,
      name: definition.name,
      ...(definition.description !== undefined ? { description: definition.description } : {}),
      inputModalities,
      context: { contextWindow: definition.contextWindow },
      defaultMaxTokens: resolved.route.maxOutputTokens,
      ...(definition.efforts.length > 0
        ? {
            reasoning: {
              efforts: definition.efforts.map((effort) => ({ id: effort.id as ReasoningEffortId, name: effort.name })),
              ...(definition.defaultEffort !== undefined ? { defaultEffort: definition.defaultEffort as ReasoningEffortId } : {}),
            },
          }
        : {}),
    }
  }

  /** Best-effort diagnostic dump; the check and the append are serialized. */
  private writeDump(line: string): Promise<void> {
    const run = this.dumpQueue.then(async () => {
      const file = this.options.dumpRequestsTo
      if (!file) return
      const maxBytes = this.options.dumpMaxBytes ?? DUMP_MAX_BYTES
      const { appendFile, chmod, stat } = await import('node:fs/promises')
      const lineBytes = Buffer.byteLength(line)
      const info = await stat(file).catch(() => undefined)
      // Fix the mode of an existing dump first, even when it is already full.
      if (info !== undefined) await chmod(file, 0o600).catch(() => {})
      const existing = info?.size ?? 0
      if (existing + lineBytes > maxBytes) {
        // The cap covers the first entry too: one oversized envelope is skipped.
        if (!this.dumpCapped) {
          this.dumpCapped = true
          this.logger.warn('request', 'request dump reached its size cap; request not written', {
            file,
            maxBytes,
            bytes: lineBytes,
          })
        }
        return
      }
      await appendFile(file, line, { encoding: 'utf8', mode: 0o600 })
    }).catch(() => {
      // Diagnostic dump is best-effort.
    })
    this.dumpQueue = run
    return run
  }

  override async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    if (!this.owns(options.provider)) {
      throw new LlmError('The Antigravity gateway received an unknown provider route', 'NO_ADAPTER')
    }
    const signal = options.signal
    if (signal?.aborted) {
      yield abortedChunk()
      return
    }
    let resolved: ResolvedRoute
    try {
      resolved = resolveRoute(options.model, options.reasoningEffort)
    } catch (error) {
      throw toLlmError(error)
    }

    const hasEmitted = { value: false }
    const triedAccountIds = new Set<string>()
    let authReplayed = false
    let capacityAttempt = 0
    const startedAt = Date.now()

    const tryFailover = async (
      failedAccountId: string | undefined,
      failedAccountKey: string,
      cooldownUntilMs: number,
    ): Promise<boolean> => {
      // The last check before any replay: preference, cancellation and output.
      const stillAllowed = (): boolean =>
        this.autoSwitchEnabled() && canRetryBeforeOutput(hasEmitted.value, signal)
      this.options.catalog.markAccountQuotaExhausted?.(failedAccountKey, resolved.modelId, cooldownUntilMs)
      if (failedAccountId) triedAccountIds.add(failedAccountId)
      if (!stillAllowed() || typeof this.options.auth.listAccounts !== 'function') {
        return false
      }
      const accounts = await this.options.auth.listAccounts()
      if (accounts.length <= 1) return false

      const status = typeof this.options.auth.status === 'function' ? await this.options.auth.status() : undefined
      // Preferences and the caller can change during those awaits.
      if (!stillAllowed()) return false
      const currentActiveId = status?.activeAccountId
      if (failedAccountId && currentActiveId && currentActiveId !== failedAccountId && !triedAccountIds.has(currentActiveId)) {
        return stillAllowed()
      }

      const candidate = this.options.catalog.selectBestAccountForModel?.(
        accounts,
        failedAccountId ?? currentActiveId ?? '',
        resolved.modelId,
        triedAccountIds,
      )
      if (!candidate) return false

      let switched = false
      if (failedAccountId && typeof this.options.auth.switchAccountIfCurrent === 'function') {
        switched = await this.options.auth.switchAccountIfCurrent(failedAccountId, candidate.id, stillAllowed)
        if (!switched) {
          const latest = await this.options.auth.status?.()
          if (latest?.activeAccountId && latest.activeAccountId !== failedAccountId && !triedAccountIds.has(latest.activeAccountId)) {
            return stillAllowed()
          }
          // A concurrent manual switch owns the active account; never override it.
          return false
        }
      } else if (typeof this.options.auth.switchAccount === 'function') {
        await this.options.auth.switchAccount(candidate.id)
        switched = true
      }
      if (!switched || !stillAllowed()) return false

      this.options.catalog.onActiveAccountChanged?.()
      this.logger.info('request', 'quota exhausted; switched to backup account', {
        model: resolved.modelId,
        fromAccountId: failedAccountId ?? 'unknown',
        toAccountId: candidate.id,
      })
      return true
    }

    for (;;) {
      let credential
      try {
        credential = await this.options.auth.getCredential(signal, authReplayed)
      } catch (error) {
        throw toLlmError(error)
      }
      if (!credential) {
        throw new LlmError('Antigravity login is required; run /agw login (or /agw import)', 'AUTH')
      }

      const accountId = 'id' in credential && typeof credential.id === 'string' ? credential.id : undefined
      const accountKey = accountCacheKey(credential)
      if (
        this.autoSwitchEnabled() &&
        canRetryBeforeOutput(hasEmitted.value, signal) &&
        !triedAccountIds.has(accountId ?? '') &&
        this.options.catalog.isAccountQuotaExhausted?.(accountKey, resolved.modelId)
      ) {
        const detail = this.options.catalog.getModelDetail?.(resolved.modelId, accountKey)
        const resetMs =
          detail && 'resetTime' in detail && typeof detail.resetTime === 'string'
            ? Date.parse(detail.resetTime)
            : Number.NaN
        const until = Number.isFinite(resetMs) ? resetMs : Date.now() + 60_000
        if (await tryFailover(accountId, accountKey, until)) {
          authReplayed = false
          capacityAttempt = 0
          continue
        }
      }

      const sessionKey = requestSessionKey(options.sessionId)
      const scope = this.sessions.beginRequest(sessionKey)
      const payloadRequest: PayloadRequest = {
        provider: options.provider,
        model: options.model,
        ...(options.reasoningEffort !== undefined ? { reasoningEffort: options.reasoningEffort } : {}),
        messages: options.messages as unknown as PayloadRequest['messages'],
        ...(options.system !== undefined ? { system: options.system } : {}),
        ...(options.tools !== undefined ? { tools: options.tools } : {}),
        ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
        ...(options.maxTokens !== undefined ? { maxTokens: options.maxTokens } : {}),
        ...(options.stop !== undefined ? { stop: options.stop } : {}),
        ...(options.sessionId !== undefined ? { sessionId: String(options.sessionId) } : {}),
      }

      let envelope
      try {
        envelope = await buildEnvelope({
          request: payloadRequest,
          resolved,
          ...(credential.projectId !== undefined ? { projectId: credential.projectId } : {}),
          session: scope.session,
          timestamp: scope.timestamp,
          resolveImage: this.imageResolver(signal),
        })
      } catch (error) {
        throw toLlmError(error)
      }

      if (this.options.dumpRequestsTo) {
        await this.writeDump(`${JSON.stringify(envelope)}\n`)
      }

      const body = JSON.stringify(envelope)
      const attemptStartedAt = Date.now()
      let response: Response | undefined
      let lastTransportError: unknown
      for (const endpoint of this.options.endpoints) {
        try {
          // Await here so an additional continuation cannot delay body consumption.
          response = await this.options.transport.request({
            url: `${endpoint}${PATH_STREAM}?alt=sse`,
            accessToken: credential.accessToken!,
            body,
            ...(signal !== undefined ? { signal } : {}),
          })
          lastTransportError = undefined
          break
        } catch (error) {
          lastTransportError = error
          if (isGatewayError(error) && error.code === 'ABORTED') throw toLlmError(error)
          this.logger.warn('request', 'endpoint transport failure; trying fallback', {
            endpoint,
            error: String(error).slice(0, 200),
          })
        }
      }
      if (response === undefined) {
        throw toLlmError(lastTransportError ?? new GatewayError('All Antigravity endpoints failed', 'TRANSPORT'))
      }

      if (!response.ok) {
        const status = response.status
        const retryAfter = parseRetryAfterMs(response.headers.get('retry-after'))
        let errorText = ''
        try {
          errorText = sanitizeProviderText(await readBoundedText(response, MAX_ERROR_BODY_BYTES, signal))
        } catch (error) {
          // B1: an explicit cancellation wins over the provider's error class.
          if (isGatewayError(error) && error.code === 'ABORTED') {
            await cancelResponse(response)
            throw toLlmError(error)
          }
          // Other body-read failures keep the lenient classification below.
        }
        // Keep cleanup and the following abort check in the same continuation.
        await cancelResponse(response)

        if ((status === 401 || status === 403) && !authReplayed && canRetryBeforeOutput(hasEmitted.value, signal)) {
          authReplayed = true
          this.logger.info('request', 'credential rejected; refreshing once', { status })
          continue
        }
        if (status === 429) {
          const until = Date.now() + (retryAfter ?? 60_000)
          if (canRetryBeforeOutput(hasEmitted.value, signal) && (await tryFailover(accountId, accountKey, until))) {
            authReplayed = false
            capacityAttempt = 0
            continue
          }
          const failure = statusToError(status, errorText || 'Antigravity rate limit reached', retryAfter)
          this.logFailure(resolved, startedAt, failure)
          throw toLlmError(failure)
        }
        if (status === 400 && reportsContextOverflow(errorText)) {
          const failure = new GatewayError('The request exceeded the model context window', 'CONTEXT_WINDOW_EXCEEDED', { status })
          this.logFailure(resolved, startedAt, failure)
          throw toLlmError(failure)
        }
        if (
          status === 503 &&
          capacityAttempt < MAX_CAPACITY_RETRIES &&
          canRetryBeforeOutput(hasEmitted.value, signal) &&
          reportsModelCapacity(errorText)
        ) {
          capacityAttempt += 1
          const base = this.options.capacityRetryBaseDelayMs ?? CAPACITY_RETRY_BASE_DELAY_MS
          const delay = Math.min(base * 2 ** (capacityAttempt - 1), CAPACITY_RETRY_MAX_DELAY_MS)
          this.logger.info('request', 'model at capacity; backing off', { attempt: capacityAttempt, delayMs: delay })
          await sleep(delay, signal)
          continue
        }
        if (status === 404) {
          const unsupported = await this.diagnoseUnavailableModel(resolved.modelId, signal)
          if (unsupported !== undefined) {
            this.logFailure(resolved, startedAt, unsupported)
            throw unsupported
          }
        }
        const failure = statusToError(status, errorText)
        this.logFailure(resolved, startedAt, failure)
        throw toLlmError(failure)
      }

      try {
        const transportBudget = this.options.transport.requestTimeoutMs
        const deadlineAt = typeof transportBudget === 'number' ? attemptStartedAt + transportBudget : undefined
        yield* assembleStreamChunks({
          response,
          ...(signal !== undefined ? { signal } : {}),
          idleTimeoutMs: this.options.transport.idleTimeoutMs,
          ...(deadlineAt !== undefined ? { deadlineAt } : {}),
          resolved,
          hasEmitted,
          startedAt,
          logger: this.logger,
        })
        return
      } catch (error) {
        if (isGatewayError(error) && error.code === 'AUTH' && !authReplayed && canRetryBeforeOutput(hasEmitted.value, signal)) {
          authReplayed = true
          continue
        }
        if (
          isGatewayError(error) &&
          error.code === 'RATE_LIMIT' &&
          canRetryBeforeOutput(hasEmitted.value, signal) &&
          (await tryFailover(accountId, accountKey, Date.now() + (error.providerRetryAfterMs ?? 60_000)))
        ) {
          authReplayed = false
          capacityAttempt = 0
          continue
        }
        this.logFailure(resolved, startedAt, error)
        throw toLlmError(error)
      }
    }
  }

  private imageResolver(signal?: AbortSignal) {
    if (this.options.imageInput === false) return undefined
    const maxBytes = this.options.maxImageBytes ?? 10 * 1024 * 1024
    return async (attachment: unknown) => {
      const attachments = this.options.getAttachments?.()
      if (!attachments || attachment === undefined || attachment === null) return undefined
      try {
        const stored = await attachments.readImage(attachment, signal)
        if (!stored?.data || stored.data.byteLength === 0 || stored.data.byteLength > maxBytes) return undefined
        return { data: Buffer.from(stored.data).toString('base64'), mimeType: stored.ref.mediaType }
      } catch {
        return undefined
      }
    }
  }

  private async diagnoseUnavailableModel(modelId: string, signal?: AbortSignal): Promise<LlmError | undefined> {
    try {
      let detail = this.options.catalog.getModelDetail?.(modelId)
      if (detail === undefined && typeof this.options.catalog.getAvailabilityReport === 'function') {
        const report = await this.options.catalog.getAvailabilityReport({ force: true, ...(signal ? { signal } : {}) })
        detail = report.unavailable.find((item) => item.id === modelId)
      }
      if (detail && ('status' in detail) && (detail.status === 'disabled' || detail.status === 'not-offered')) {
        const parts = [detail.reasonTitle, detail.reasonDetail].filter((item): item is string => typeof item === 'string' && item.length > 0)
        const suffix = parts.length > 0 ? `: ${parts.join(' — ')}` : ''
        return new LlmError(`Model "${modelId}" is not available on this account${suffix}`, 'MODEL_UNSUPPORTED', { status: 404 })
      }
    } catch {
      // Fall back to standard HTTP_404 if availability lookup itself fails.
    }
    return undefined
  }

  private logFailure(resolved: ResolvedRoute, startedAt: number, error: unknown): void {
    const code = isGatewayError(error) ? error.code : error instanceof LlmError ? error.code : 'UNKNOWN'
    const status = isGatewayError(error) ? error.status : error instanceof LlmError ? error.failure.status : undefined
    this.logger.warn('request', 'failed', {
      model: resolved.modelId,
      wire: resolved.route.wire,
      durationMs: Date.now() - startedAt,
      code,
      ...(status !== undefined ? { status } : {}),
    })
  }
}

/** @deprecated Use {@link AntigravityGatewayAdapter}. Kept during 0.x for compatibility. */
export const AntigravityBridgeAdapter = AntigravityGatewayAdapter
/** @deprecated Use {@link AntigravityGatewayAdapter}. Kept during 0.x for compatibility. */
export type AntigravityBridgeAdapter = AntigravityGatewayAdapter
