import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import {
  ACCOUNT_ENDPOINTS,
  ACCOUNT_RPC_NAMESPACE,
  LOG_ENDPOINTS,
  LOG_RPC_NAMESPACE,
  RPC_CHANNEL,
} from '../lib/shared/rpc-contracts.js'
import { DEFAULT_PROBE_TOTAL_BUDGET_MS } from '../lib/core/catalog.js'

const CLIENT_PATH = path.resolve('client.js')
const PKG_PATH = path.resolve('package.json')

function flattenText(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(flattenText).join(' ')
  if (typeof node === 'object') {
    if (node.type === '__PORTAL__') return flattenText(node.node)
    return flattenText(node.children)
  }
  return ''
}

function findComponentNode(node, fnName) {
  if (node === null || node === undefined || typeof node !== 'object') return undefined
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findComponentNode(child, fnName)
      if (hit) return hit
    }
    return undefined
  }
  if (typeof node.type === 'function' && node.type.name === fnName) return node
  if (node.children) return findComponentNode(node.children, fnName)
  return undefined
}

function findElements(node, predicate, out = []) {
  if (node === null || node === undefined || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const child of node) findElements(child, predicate, out)
    return out
  }
  if (node.type === '__PORTAL__') {
    findElements(node.node, predicate, out)
    return out
  }
  if (typeof node.type === 'function') {
    findElements(node.type(node.props), predicate, out)
    return out
  }
  if (predicate(node)) out.push(node)
  if (node.children) findElements(node.children, predicate, out)
  return out
}

function loadClientModule({ fakeDocument, withStatefulHooks = false, setTimeoutImpl, clearTimeoutImpl } = {}) {
  const code = fs.readFileSync(CLIENT_PATH, 'utf8')
  let loaded
  const headChildren = []

  const doc = fakeDocument ?? {
    body: { tagName: 'BODY' },
    head: {
      appendChild(el) {
        el.parentNode = doc.head
        headChildren.push(el)
      },
      removeChild(el) {
        const idx = headChildren.indexOf(el)
        if (idx !== -1) headChildren.splice(idx, 1)
        el.parentNode = null
      },
    },
    getElementById(id) {
      return headChildren.find((el) => el.id === id) ?? null
    },
    createElement(tag) {
      return { tagName: tag.toUpperCase(), id: '', textContent: '', parentNode: null }
    },
  }

  const cleanups = []
  const hookStoreByKey = new Map()
  let activeKey = 'default'
  let hookCursor = 0
  const pendingEffects = []
  const portals = []

  const getStates = () => {
    let arr = hookStoreByKey.get(activeKey)
    if (!arr) {
      arr = []
      hookStoreByKey.set(activeKey, arr)
    }
    return arr
  }

  const fakeReact = {
    createElement(type, props, ...children) {
      return { type, props: props ?? {}, children }
    },
    useState(init) {
      if (!withStatefulHooks) {
        return [typeof init === 'function' ? init() : init, () => {}]
      }
      const states = getStates()
      const idx = hookCursor++
      if (!(idx in states)) {
        states[idx] = typeof init === 'function' ? init() : init
      }
      const setState = (next) => {
        states[idx] = typeof next === 'function' ? next(states[idx]) : next
      }
      return [states[idx], setState]
    },
    useEffect(fn, deps) {
      if (!withStatefulHooks) {
        const cleanup = fn()
        if (typeof cleanup === 'function') cleanups.push(cleanup)
        return
      }
      const states = getStates()
      const idx = hookCursor++
      const prev = states[idx]
      const changed = !prev || !deps || deps.length !== prev.deps?.length || deps.some((d, i) => d !== prev.deps[i])
      if (changed) {
        pendingEffects.push(() => {
          prev?.cleanup?.()
          const cleanup = fn()
          states[idx] = { deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined }
        })
      }
    },
    useCallback(fn) {
      return fn
    },
    useRef(init) {
      if (!withStatefulHooks) return { current: init }
      const states = getStates()
      const idx = hookCursor++
      if (!(idx in states)) states[idx] = { current: init }
      return states[idx]
    },
  }

  const fakeReactDom = {
    createPortal(node, container) {
      const portal = { type: '__PORTAL__', node, container }
      portals.push(portal)
      return portal
    },
  }

  const renderComponent = (Component, props, key = Component.name || 'default') => {
    activeKey = key
    hookCursor = 0
    portals.length = 0
    const tree = Component(props)
    while (pendingEffects.length > 0) {
      const eff = pendingEffects.shift()
      eff()
    }
    return tree
  }

  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(mod) {
          loaded = mod
        },
      },
      confirm: () => true,
      innerWidth: 1280,
      innerHeight: 800,
    },
    document: doc,
    console: { error: () => {}, warn: () => {}, log: () => {} },
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: setTimeoutImpl ?? setTimeout,
    clearTimeout: clearTimeoutImpl ?? clearTimeout,
    URL,
  }
  vm.runInNewContext(code, sandbox, { filename: 'client.js' })
  assert.ok(loaded, 'client.js must call window.__ModuleLoader__.load')
  const plugin = loaded.factory((id) => {
    if (id === 'react') return fakeReact
    if (id === 'react-dom') return fakeReactDom
    throw new Error(`unexpected module: ${id}`)
  })
  return { loaded, plugin, doc, headChildren, cleanups, renderComponent, portals }
}

test('client.js registers package id and apply() never throws even with missing or failing host services', () => {
  const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'))
  const { loaded, plugin } = loadClientModule()
  assert.equal(loaded.id, pkg.name)
  assert.deepEqual(Array.from(plugin.inject), ['slots'])
  assert.equal(typeof plugin.apply, 'function')

  assert.doesNotThrow(() => plugin.apply({}))

  const hostileCtx = {
    locale: {
      register() { throw new Error('locale register boom') },
      bind() { throw new Error('locale bind boom') },
    },
    get() { throw new Error('get boom') },
    inject() { throw new Error('inject boom') },
    slots: {
      inject() { throw new Error('slots inject boom') },
      register() { throw new Error('slots register boom') },
    },
  }
  assert.doesNotThrow(() => plugin.apply(hostileCtx))

  let deferred
  const deferredCtx = {
    slots: {
      inject(_slotName, fn) { deferred = fn },
      register() { throw new Error('deferred register boom') },
    },
  }
  assert.doesNotThrow(() => plugin.apply(deferredCtx))
  assert.doesNotThrow(() => deferred())
})

test('client.js registers settings.section slot, deduplicates #agw-styles, and cleans up on unmount', () => {
  const { plugin, headChildren, cleanups } = loadClientModule()
  let registeredDef
  let PanelComponent
  const ctx = {
    locale: {
      register() { return () => {} },
      bind() { return (key) => key },
    },
    get(name) {
      return name === 'connection' ? { rpc: { call: async () => ({ ok: true, value: {} }) } } : undefined
    },
    effect() {},
    slots: {
      inject(slotName, fn) {
        assert.equal(slotName, 'settings.section')
        fn()
      },
      register(def, component) {
        assert.equal(this, ctx.slots, 'slots.register must preserve slots as its `this` receiver')
        registeredDef = def
        PanelComponent = component
        return () => {}
      },
    },
  }

  plugin.apply(ctx)
  assert.equal(registeredDef.name, 'settings.section')
  assert.equal(registeredDef.id, 'antigravity-gateway')

  const injectedProps = registeredDef.inject()
  PanelComponent(injectedProps)
  PanelComponent(injectedProps)
  assert.equal(headChildren.filter((el) => el.id === 'agw-styles').length, 1)

  while (cleanups.length > 0) cleanups.shift()()
  assert.equal(headChildren.filter((el) => el.id === 'agw-styles').length, 0)
})

test('client.js renders quota progress bars in Models tab, multi-account controls in Account tab, and composer 5h | 87% chip with hover portal', async () => {
  const { plugin, renderComponent, doc } = loadClientModule({ withStatefulHooks: true })
  const registeredSlots = new Map()
  let currentSelection = { provider: 'antigravity-gateway', model: 'claude-sonnet-5-5' }
  const storeListeners = new Set()

  const futureIso = new Date(Date.now() + 2 * 3_600_000 + 15 * 60_000).toISOString()
  let loggedInState = true
  let autoSwitchState = false
  let failNextAutoSwitch = false
  const rpcCalls = []
  const fakeRpc = {
    async call(channel, method, payload) {
      rpcCalls.push([channel, method, payload])
      if (method === `${ACCOUNT_RPC_NAMESPACE}/models`) {
        if (!loggedInState) {
          return { ok: false, error: { code: 'AUTH', message: 'Antigravity login is required' } }
        }
        return {
          ok: true,
          value: {
            source: 'live',
            checkedAt: '2026-11-26T00:00:00Z',
            providers: ['antigravity-gateway'],
            accountCount: 2,
            activeAccount: { id: 'a1', email: 'a1@example.com', projectId: 'proj-1' },
            quotaGroups: [
              {
                displayName: 'Claude',
                buckets: [
                  { bucketId: 'claude-5h', displayName: 'Five Hour', window: '5h', remainingFraction: 0.87, resetTime: futureIso },
                  { bucketId: 'claude-weekly', displayName: 'Weekly', window: 'weekly', remainingFraction: 0.62, resetTime: futureIso },
                ],
              },
              {
                displayName: 'Gemini',
                buckets: [
                  { bucketId: 'gemini-5h', displayName: 'Five Hour', window: '5h', remainingFraction: 0.44, resetTime: futureIso },
                ],
              },
            ],
            available: [
              // Lower model remainingFraction (0.42, e.g. weekly) must NOT drag down the 5h chip (`0.87`).
              { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', efforts: ['low', 'medium', 'high'], contextWindow: 1_000_000, maxOutputTokens: 128_000, status: 'available', remainingFraction: 0.42, resetTime: futureIso },
              { id: 'custom-model', name: 'Custom Model', efforts: [], contextWindow: 128_000, maxOutputTokens: 32_768, status: 'available', remainingFraction: 0.65 },
            ],
            unavailable: [],
          },
        }
      }
      if (method === `${ACCOUNT_RPC_NAMESPACE}/auto-switch`) {
        if (failNextAutoSwitch) {
          failNextAutoSwitch = false
          return { ok: false, error: { code: 'bad-request', message: 'auto-switch rejected' } }
        }
        autoSwitchState = Boolean(payload?.enabled)
        return { ok: true, value: { autoSwitchAccount: autoSwitchState } }
      }
      if (method === `${ACCOUNT_RPC_NAMESPACE}/logout`) {
        loggedInState = false
        return { ok: true, value: { loggedOut: true } }
      }
      if (method === `${ACCOUNT_RPC_NAMESPACE}/status`) {
        if (!loggedInState) {
          return { ok: true, value: { loggedIn: false, backend: 'credentials-service', loginPending: false, autoSwitchAccount: autoSwitchState, accounts: [] } }
        }
        return {
          ok: true,
          value: {
            loggedIn: true,
            email: 'a1@example.com',
            projectId: 'proj-1',
            backend: 'credentials-service',
            expiresAt: Date.now() + 3_600_000,
            tier: { current: { id: 'free-tier', name: 'Antigravity' } },
            loginPending: false,
            autoSwitchAccount: autoSwitchState,
            activeAccountId: 'a1',
            accounts: [
              { id: 'a1', email: 'a1@example.com', projectId: 'proj-1', active: true },
              { id: 'a2', email: 'a2@example.com', projectId: 'proj-2', active: false },
            ],
          },
        }
      }
      return { ok: true, value: {} }
    },
  }

  const ctx = {
    locale: { register: () => () => {}, bind: () => (k) => k },
    get: (name) => (name === 'connection' ? { rpc: fakeRpc } : undefined),
    effect: () => {},
    slots: {
      inject(_name, fn) { return fn() },
      register(def, comp) {
        assert.equal(this, ctx.slots)
        registeredSlots.set(def.name, { def, comp })
        return () => registeredSlots.delete(def.name)
      },
    },
    inject(_names, cb) {
      return cb({
        slots: ctx.slots,
        modelDirectories: {
          directoryFor() {
            return {
              store: {
                getSnapshot: () => ({ current: currentSelection }),
                subscribe: (fn) => { storeListeners.add(fn); return () => storeListeners.delete(fn) },
              },
            }
          },
        },
      })
    },
  }

  plugin.apply(ctx)
  // Let initial warm fetchModelsReport settle.
  await new Promise((r) => setTimeout(r, 15))

  // 1. Composer slot registered on `conversation.input.right`.
  const composerEntry = registeredSlots.get('conversation.input.right')
  assert.ok(composerEntry, 'conversation.input.right must be registered')
  const composerProps = composerEntry.def.inject('sess-1')

  // Owned model shows `5h | 87%`.
  const treeOwned = renderComponent(composerEntry.comp, composerProps)
  assert.match(flattenText(treeOwned), /5h \| 87%/)

  // Hover opens body-portaled popover with full quota details & progress bars.
  treeOwned.props.onMouseEnter()
  const treeHovered = renderComponent(composerEntry.comp, composerProps)
  const popovers = findElements(treeHovered, (n) => String(n.props?.className || '').includes('agw-quota-popover'))
  assert.equal(popovers.length, 1)
  const portalWrapper = findElements([treeHovered], () => false) // check portal target below
  void portalWrapper
  assert.equal(treeHovered.children.find((c) => c && c.type === '__PORTAL__').container, doc.body)
  const popoverText = flattenText(popovers[0])
  assert.match(popoverText, /a1@example\.com/)
  assert.match(popoverText, /87%/)
  assert.match(popoverText, /62%/)
  assert.doesNotMatch(popoverText, /quotaCurrentModel/)
  assert.doesNotMatch(popoverText, /Claude Sonnet 5\.5/)
  const bars = findElements(popovers[0], (n) => n.props?.role === 'progressbar')
  assert.equal(bars.length, 3)

  // Escape closes hovered popover.
  const chipBtn = findElements(treeHovered, (n) => n.type === 'button')[0]
  chipBtn.props.onKeyDown({ key: 'Escape' })
  const treeEscaped = renderComponent(composerEntry.comp, composerProps)
  assert.equal(findElements(treeEscaped, (n) => String(n.props?.className || '').includes('agw-quota-popover')).length, 0)

  // Model without matching 5h pool (`custom-model`) keeps `5h | --` (never falls back to weekly/model quota).
  currentSelection = { provider: 'antigravity-gateway', model: 'custom-model' }
  for (const fn of storeListeners) fn()
  const treeModelQuota = renderComponent(composerEntry.comp, composerProps)
  assert.match(flattenText(treeModelQuota), /5h \| --/)

  // Non-owned provider model renders nothing (null).
  currentSelection = { provider: 'deepseek-account', model: 'deepseek-chat' }
  for (const fn of storeListeners) fn()
  const treeOther = renderComponent(composerEntry.comp, composerProps)
  assert.equal(treeOther, null)

  // Switch back to owned model, then log out -> stale quota clears immediately to `5h | --`.
  currentSelection = { provider: 'antigravity-gateway', model: 'claude-sonnet-5-5' }
  for (const fn of storeListeners) fn()
  renderComponent(composerEntry.comp, composerProps)

  // 2. Settings Panel renders Models progress bars & Account multi-account switcher.
  const settingsEntry = registeredSlots.get('settings.section')
  const settingsProps = settingsEntry.def.inject()
  const settingsAcc = renderComponent(settingsEntry.comp, settingsProps, 'GatewayPanel')
  const accountTabPanel = findComponentNode(settingsAcc, 'AccountPanel')
  renderComponent(accountTabPanel.type, accountTabPanel.props, 'AccountPanel')
  await new Promise((r) => setTimeout(r, 15))
  const accTreeLoaded = renderComponent(accountTabPanel.type, accountTabPanel.props, 'AccountPanel')
  const accText = flattenText(accTreeLoaded)
  assert.match(accText, /a1@example\.com/)
  assert.match(accText, /a2@example\.com/)
  assert.match(accText, /switchAccount/)
  assert.match(accText, /autoSwitchWarning/)
  assert.equal(findElements(accTreeLoaded, (n) => n.props?.className === 'agw-account-hero').length, 1)
  assert.ok(findElements(accTreeLoaded, (n) => n.props?.className === 'agw-meta-tile').length >= 2)
  const autoSwitchBtn = findElements(accTreeLoaded, (n) => n.props?.role === 'switch')[0]
  assert.ok(autoSwitchBtn, 'AccountPanel must render role="switch" toggle for autoSwitchAccount')
  assert.equal(autoSwitchBtn.props['aria-checked'], false)
  autoSwitchBtn.props.onClick()
  await new Promise((r) => setTimeout(r, 15))
  const accTreeToggled = renderComponent(accountTabPanel.type, accountTabPanel.props, 'AccountPanel')
  const autoSwitchAfter = findElements(accTreeToggled, (n) => n.props?.role === 'switch')[0]
  assert.equal(autoSwitchAfter.props['aria-checked'], true)
  assert.ok(rpcCalls.some(([, m, p]) => m === `${ACCOUNT_RPC_NAMESPACE}/auto-switch` && p?.enabled === true))

  // Failed auto-switch RPC surfaces error and preserves server state (`true`) after status reload.
  failNextAutoSwitch = true
  autoSwitchAfter.props.onClick()
  await new Promise((r) => setTimeout(r, 15))
  const accTreeFailedSwitch = renderComponent(accountTabPanel.type, accountTabPanel.props, 'AccountPanel')
  assert.match(flattenText(accTreeFailedSwitch), /auto-switch rejected/)
  const autoSwitchStillOn = findElements(accTreeFailedSwitch, (n) => n.props?.role === 'switch')[0]
  assert.equal(autoSwitchStillOn.props['aria-checked'], true)

  // Toggle back from true -> false sends `{ enabled: false }` and sets `aria-checked=false`.
  autoSwitchStillOn.props.onClick()
  await new Promise((r) => setTimeout(r, 15))
  const accTreeDisabled = renderComponent(accountTabPanel.type, accountTabPanel.props, 'AccountPanel')
  const autoSwitchDisabled = findElements(accTreeDisabled, (n) => n.props?.role === 'switch')[0]
  assert.equal(autoSwitchDisabled.props['aria-checked'], false)
  assert.ok(rpcCalls.some(([, m, p]) => m === `${ACCOUNT_RPC_NAMESPACE}/auto-switch` && p?.enabled === false))

  // 3. Switch GatewayPanel to Models tab and verify quota cards show bold 5h/weekly labels and clean model rows without redundant ID/quota/description.
  const modelsTabBtn = findElements(settingsAcc, (n) => n.props?.id === 'agw-tab-models')[0]
  modelsTabBtn.props.onClick()
  const settingsModels = renderComponent(settingsEntry.comp, settingsProps, 'GatewayPanel')
  const modelsTabPanel = findComponentNode(settingsModels, 'ModelsPanel')
  renderComponent(modelsTabPanel.type, modelsTabPanel.props, 'ModelsPanel')
  await new Promise((r) => setTimeout(r, 15))
  const modelsTreeLoaded = renderComponent(modelsTabPanel.type, modelsTabPanel.props, 'ModelsPanel')
  const modelsBars = findElements(modelsTreeLoaded, (n) => n.props?.role === 'progressbar')
  assert.equal(modelsBars.length, 3, 'ModelsPanel must render progress bars in quota summary cards only')
  assert.equal(modelsBars[0].props['aria-valuenow'], 87)
  const modelsText = flattenText(modelsTreeLoaded)
  assert.match(modelsText, /quotaResets/)
  assert.equal(findElements(modelsTreeLoaded, (n) => n.props?.className === 'agw-panel-header').length, 1)
  const windowLabels = findElements(modelsTreeLoaded, (n) => n.props?.className === 'agw-quota-window').map(flattenText)
  assert.deepEqual(windowLabels, ['5h', 'weekly', '5h'])
  assert.equal(findElements(modelsTreeLoaded, (n) => n.props?.className === 'agw-model-id').length, 0)
  assert.equal(findElements(modelsTreeLoaded, (n) => String(n.props?.className || '').includes('agw-model-pct')).length, 0)
  assert.doesNotMatch(modelsText, /claude-sonnet-5-5/)
  const modelsCallsAfterWarm = rpcCalls.filter(([, m]) => m === `${ACCOUNT_RPC_NAMESPACE}/models`).length
  assert.equal(modelsCallsAfterWarm, 1, 'ModelsPanel must reuse warm quota report within 15s freshness window')

  // 4. Composer quota chip CSS stays borderless and aligns font/size/height with ModelSelect .trigger.
  const code = fs.readFileSync(CLIENT_PATH, 'utf8')
  const chipCss = /\.agw-composer-chip\s*\{([^}]+)\}/.exec(code)?.[1] ?? ''
  assert.match(chipCss, /border:\s*none/)
  assert.match(chipCss, /background:\s*transparent/)
  assert.match(chipCss, /font-family:\s*inherit/)
  assert.match(chipCss, /font-size:\s*13px/)
  assert.match(chipCss, /line-height:\s*20px/)
  assert.match(chipCss, /font-weight:\s*600/)
  assert.match(chipCss, /height:\s*28px/)

  // 5. Cold ModelsPanel shows loadingModels placeholder card while RPC is pending instead of a blank screen.
  const coldMod = loadClientModule({ withStatefulHooks: true })
  let resolveColdRpc
  const pendingRpc = {
    call(_ch, method) {
      if (String(method).endsWith('/models')) {
        return new Promise((resolve) => { resolveColdRpc = resolve })
      }
      return Promise.resolve({ ok: true, value: { loggedIn: false, accounts: [] } })
    },
  }
  const coldSlots = new Map()
  coldMod.plugin.apply({
    locale: { register: () => () => {}, bind: () => (k) => k },
    get: (n) => (n === 'connection' ? { rpc: pendingRpc } : undefined),
    effect: () => {},
    slots: {
      inject(_name, fn) { return fn() },
      register(def, comp) { coldSlots.set(def.name, { def, comp }); return () => {} },
    },
  })
  const coldSettings = coldMod.renderComponent(coldSlots.get('settings.section').comp, coldSlots.get('settings.section').def.inject(), 'ColdGatewayPanel')
  const coldModelsBtn = findElements(coldSettings, (n) => n.props?.id === 'agw-tab-models')[0]
  coldModelsBtn.props.onClick()
  const coldSettingsModels = coldMod.renderComponent(coldSlots.get('settings.section').comp, coldSlots.get('settings.section').def.inject(), 'ColdGatewayPanel')
  const coldModelsPanel = findComponentNode(coldSettingsModels, 'ModelsPanel')
  const coldTreeFirst = coldMod.renderComponent(coldModelsPanel.type, coldModelsPanel.props, 'ColdModelsPanel')
  const coldTreePending = coldMod.renderComponent(coldModelsPanel.type, coldModelsPanel.props, 'ColdModelsPanel')
  assert.match(flattenText(coldTreePending), /loadingModels/)
  assert.ok(coldTreeFirst)
  resolveColdRpc?.({ ok: true, value: { source: 'live', quotaGroups: [], available: [], unavailable: [] } })

  // 6. Logout clears stale sharedQuotaState so ComposerQuotaBadge shows `5h | --` and no stale email.
  const logoutBtn = findElements(accTreeLoaded, (n) => n.type === 'button' && flattenText(n) === 'logout')[0]
  logoutBtn.props.onClick()
  await new Promise((r) => setTimeout(r, 20))
  const treeLoggedOut = renderComponent(composerEntry.comp, composerProps)
  assert.match(flattenText(treeLoggedOut), /5h \| --/)
  treeLoggedOut.props.onMouseEnter()
  const treeLoggedOutHover = renderComponent(composerEntry.comp, composerProps)
  const loggedOutPopover = findElements(treeLoggedOutHover, (n) => String(n.props?.className || '').includes('agw-quota-popover'))[0]
  assert.doesNotMatch(flattenText(loggedOutPopover), /a1@example\.com/)
  assert.match(flattenText(loggedOutPopover), /quotaNoData/)
})

test('client.js aligns MODELS_RPC_TIMEOUT_MS above backend probe budget, renders requestTimedOut, and preserves cache on transient errors', async () => {
  const code = fs.readFileSync(CLIENT_PATH, 'utf8')
  const timeoutMatch = /const MODELS_RPC_TIMEOUT_MS\s*=\s*([0-9_]+)/.exec(code)
  assert.ok(timeoutMatch, 'client.js must define MODELS_RPC_TIMEOUT_MS')
  const clientTimeoutMs = Number(timeoutMatch[1].replaceAll('_', ''))
  assert.ok(
    clientTimeoutMs > DEFAULT_PROBE_TOTAL_BUDGET_MS,
    `client timeout (${clientTimeoutMs}ms) must exceed backend probe budget (${DEFAULT_PROBE_TOTAL_BUDGET_MS}ms)`,
  )

  // 1. Trigger deterministic timeout on pending RPC -> renders requestTimedOut and unlocks button.
  const scheduled = []
  const mod = loadClientModule({
    withStatefulHooks: true,
    setTimeoutImpl(fn, ms) {
      const handle = { fn, ms, cleared: false }
      scheduled.push(handle)
      return handle
    },
    clearTimeoutImpl(handle) {
      if (handle && typeof handle === 'object') handle.cleared = true
    },
  })
  const slots = new Map()
  let failModelsTransient = false
  let failStatusTransient = false
  let modelsResolve
  mod.plugin.apply({
    locale: { register: () => () => {}, bind: () => (k) => k },
    get: (n) => (n === 'connection' ? {
      rpc: {
        call(_ch, method) {
          if (String(method).endsWith('/models')) {
            if (failModelsTransient) return Promise.resolve({ ok: false, error: { code: 'TRANSPORT', message: 'temporary offline' } })
            return new Promise((resolve) => { modelsResolve = resolve })
          }
          if (failStatusTransient) return Promise.resolve({ ok: false, error: { code: 'TRANSPORT', message: 'status offline' } })
          return Promise.resolve({
            ok: true,
            value: { loggedIn: true, email: 'cached@example.com', backend: 'file', accounts: [{ id: 'a1', email: 'cached@example.com', active: true }] },
          })
        },
      },
    } : undefined),
    effect: () => {},
    slots: {
      inject(_name, fn) { return fn() },
      register(def, comp) { slots.set(def.name, { def, comp }); return () => {} },
    },
  })

  const gwProps = slots.get('settings.section').def.inject()
  const gwTree = mod.renderComponent(slots.get('settings.section').comp, gwProps, 'TimeoutGw')
  const accNode = findComponentNode(gwTree, 'AccountPanel')
  mod.renderComponent(accNode.type, accNode.props, 'TimeoutAcc')
  await new Promise((r) => setTimeout(r, 10))
  const accLoaded = mod.renderComponent(accNode.type, accNode.props, 'TimeoutAcc')
  assert.match(flattenText(accLoaded), /cached@example\.com/)

  // Transient status failure keeps cached account visible alongside error banner.
  failStatusTransient = true
  const accRefreshBtn = findElements(accLoaded, (n) => n.type === 'button' && flattenText(n) === 'refresh')[0]
  accRefreshBtn.props.onClick()
  await new Promise((r) => setTimeout(r, 10))
  const accAfterErr = mod.renderComponent(accNode.type, accNode.props, 'TimeoutAcc')
  const accAfterErrText = flattenText(accAfterErr)
  assert.match(accAfterErrText, /status offline/)
  assert.match(accAfterErrText, /cached@example\.com/)

  // Switch to Models tab, fire the MODELS_RPC_TIMEOUT_MS callback -> shows requestTimedOut and unlocks Check button.
  const modelsTabBtn = findElements(gwTree, (n) => n.props?.id === 'agw-tab-models')[0]
  modelsTabBtn.props.onClick()
  const gwModels = mod.renderComponent(slots.get('settings.section').comp, gwProps, 'TimeoutGw')
  const modelsNode = findComponentNode(gwModels, 'ModelsPanel')
  mod.renderComponent(modelsNode.type, modelsNode.props, 'TimeoutModels')
  const timeoutTimers = scheduled.filter((t) => t.ms === clientTimeoutMs && !t.cleared)
  assert.ok(timeoutTimers.length >= 1)
  timeoutTimers.forEach((t) => t.fn())
  await new Promise((r) => setTimeout(r, 10))
  const modelsTimedOut = mod.renderComponent(modelsNode.type, modelsNode.props, 'TimeoutModels')
  assert.match(flattenText(modelsTimedOut), /requestTimedOut/)
  const retryBtn = findElements(modelsTimedOut, (n) => n.type === 'button')[0]
  assert.equal(retryBtn.props.disabled, false)

  // Clean up any leftover pending promise, load valid models, then confirm transient failure retains cached report.
  modelsResolve?.({ ok: false, error: { code: 'TRANSPORT', message: 'aborted' } })

  // 2. Fresh module: load valid models, then trigger transient failure -> keeps cached report alongside error banner.
  const retainMod = loadClientModule({ withStatefulHooks: true })
  const retainSlots = new Map()
  let failModelsOnRetry = false
  retainMod.plugin.apply({
    locale: { register: () => () => {}, bind: () => (k) => k },
    get: (n) => (n === 'connection' ? {
      rpc: {
        call(_ch, method) {
          if (String(method).endsWith('/models')) {
            if (failModelsOnRetry) return Promise.resolve({ ok: false, error: { code: 'TRANSPORT', message: 'models blip' } })
            return Promise.resolve({
              ok: true,
              value: {
                source: 'live',
                quotaGroups: [{ displayName: 'Claude', buckets: [{ bucketId: 'c5', displayName: '5h', window: '5h', remainingFraction: 0.77 }] }],
                available: [{ id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', efforts: [] }],
                unavailable: [],
              },
            })
          }
          return Promise.resolve({ ok: true, value: { loggedIn: true } })
        },
      },
    } : undefined),
    effect: () => {},
    slots: { inject: (_n, fn) => fn(), register: (def, comp) => { retainSlots.set(def.name, { def, comp }); return () => {} } },
  })
  await new Promise((r) => setTimeout(r, 10))
  const gw2Props = retainSlots.get('settings.section').def.inject()
  const gw2 = retainMod.renderComponent(retainSlots.get('settings.section').comp, gw2Props, 'RetainGw')
  findElements(gw2, (n) => n.props?.id === 'agw-tab-models')[0].props.onClick()
  const gw2Models = retainMod.renderComponent(retainSlots.get('settings.section').comp, gw2Props, 'RetainGw')
  const retainNode = findComponentNode(gw2Models, 'ModelsPanel')
  const retainLoaded = retainMod.renderComponent(retainNode.type, retainNode.props, 'RetainModels')
  assert.match(flattenText(retainLoaded), /77%/)
  failModelsOnRetry = true
  findElements(retainLoaded, (n) => n.type === 'button')[0].props.onClick()
  await new Promise((r) => setTimeout(r, 10))
  const retainAfterBlip = retainMod.renderComponent(retainNode.type, retainNode.props, 'RetainModels')
  const retainText = flattenText(retainAfterBlip)
  assert.match(retainText, /models blip/)
  assert.match(retainText, /77%/)
})

test('composer quota only shows the current account and the matching 5h pool', async () => {
  const deferred = () => {
    let resolve
    const promise = new Promise((r) => { resolve = r })
    return { promise, resolve }
  }
  const report = (overrides) => ({
    source: 'live',
    providers: ['antigravity-gateway'],
    accountCount: 1,
    activeAccount: { id: 'a1', email: 'a1@example.com' },
    quotaGroups: [],
    available: [],
    unavailable: [],
    ...overrides,
  })
  const claude = (fraction) => ({ id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', efforts: [], remainingFraction: fraction })
  const fiveHour = (fraction, bucketId = 'c5') => ({ bucketId, displayName: '5h', window: '5h', remainingFraction: fraction })

  /** One client module; the first queued reply answers the warm fetch. */
  const makeClient = (firstReply, activeId = 'a1') => {
    const mod = loadClientModule()
    const slots = new Map()
    const storeListeners = new Set()
    const queue = [firstReply]
    let selection = { provider: 'antigravity-gateway', model: 'claude-sonnet-5-5' }
    const rpc = {
      async call(_channel, method) {
        if (String(method).endsWith('/models')) {
          const next = queue.shift()
          return next === undefined ? { ok: false, error: { code: 'TRANSPORT', message: 'no reply' } } : next
        }
        return { ok: true, value: { loggedIn: true, activeAccountId: activeId, accounts: [{ id: activeId, active: true }] } }
      },
    }
    const ctx = {
      locale: { register: () => () => {}, bind: () => (k) => k },
      get: (name) => (name === 'connection' ? { rpc } : undefined),
      effect: () => {},
      slots: {
        inject(_name, fn) { return fn() },
        register(def, comp) { slots.set(def.name, { def, comp }); return () => {} },
      },
      inject(_names, cb) {
        return cb({
          slots: ctx.slots,
          modelDirectories: {
            directoryFor() {
              return {
                store: {
                  getSnapshot: () => ({ current: selection }),
                  subscribe: (fn) => { storeListeners.add(fn); return () => storeListeners.delete(fn) },
                },
              }
            },
          },
        })
      },
    }
    mod.plugin.apply(ctx)
    const composerProps = slots.get('conversation.input.right').def.inject('synthetic-session')
    const composer = slots.get('conversation.input.right').comp
    const tree = () => mod.renderComponent(composer, composerProps)
    return {
      tree,
      text: () => flattenText(tree()),
      queue,
      slots,
      mod,
      clickChip() { findElements(tree(), (n) => n.type === 'button')[0].props.onClick() },
    }
  }

  // 1. A lone Gemini 5h pool is never borrowed for a Claude model.
  const foreign = makeClient({ ok: true, value: report({
    quotaGroups: [{ displayName: 'Gemini', buckets: [fiveHour(0.42, 'g5')] }],
    available: [claude(0.9)],
  }) })
  await new Promise((r) => setTimeout(r, 10))
  assert.match(foreign.text(), /5h \| --/)

  // 2. A matching family pool is shown, including a genuine 0%.
  const matching = makeClient({ ok: true, value: report({
    quotaGroups: [
      { displayName: 'Claude', buckets: [fiveHour(0)] },
      { displayName: 'Gemini', buckets: [fiveHour(0.8, 'g5')] },
    ],
    available: [claude(0.4)],
  }) })
  await new Promise((r) => setTimeout(r, 10))
  assert.match(matching.text(), /5h \| 0%/)

  // 3. A slower, older forced response cannot overwrite a newer one.
  const ordered = makeClient({ ok: true, value: report({
    quotaGroups: [{ displayName: 'Claude', buckets: [fiveHour(0.87)] }],
    available: [claude(0.6)],
  }) })
  await new Promise((r) => setTimeout(r, 10))
  assert.match(ordered.text(), /5h \| 87%/)
  const slow = deferred()
  const fast = deferred()
  ordered.queue.push(slow.promise, fast.promise)
  ordered.clickChip()
  ordered.clickChip()
  fast.resolve({ ok: true, value: report({
    quotaGroups: [{ displayName: 'Claude', buckets: [fiveHour(0.5)] }],
    available: [claude(0.6)],
  }) })
  await new Promise((r) => setTimeout(r, 10))
  assert.match(ordered.text(), /5h \| 50%/)
  slow.resolve({ ok: true, value: report({
    quotaGroups: [{ displayName: 'Claude', buckets: [fiveHour(0.2)] }],
    available: [claude(0.6)],
  }) })
  await new Promise((r) => setTimeout(r, 10))
  assert.match(ordered.text(), /5h \| 50%/, 'an older response must not win')

  // 4. A sign-out clears the view; an older success must not resurrect it.
  const signingOut = makeClient({ ok: true, value: report({
    quotaGroups: [{ displayName: 'Claude', buckets: [fiveHour(0.87)] }],
    available: [claude(0.6)],
  }) })
  await new Promise((r) => setTimeout(r, 10))
  assert.match(signingOut.text(), /5h \| 87%/)
  const stale = deferred()
  const auth = deferred()
  signingOut.queue.push(stale.promise, auth.promise)
  signingOut.clickChip()
  signingOut.clickChip()
  auth.resolve({ ok: false, error: { code: 'AUTH', message: 'Antigravity login is required' } })
  await new Promise((r) => setTimeout(r, 10))
  stale.resolve({ ok: true, value: report({
    quotaGroups: [{ displayName: 'Claude', buckets: [fiveHour(0.31)] }],
    available: [claude(0.6)],
  }) })
  await new Promise((r) => setTimeout(r, 10))
  assert.match(signingOut.text(), /5h \| --/, 'a pre-sign-out response must not come back')

  // 5. A response whose activeAccount differs from the known active account is not shown.
  const mismatched = makeClient({ ok: true, value: report({
    quotaGroups: [{ displayName: 'Claude', buckets: [fiveHour(0.87)] }],
    available: [claude(0.6)],
  }) })
  await new Promise((r) => setTimeout(r, 10))
  // Render the settings panel so the client learns that a1 is the active account.
  const settings = mismatched.slots.get('settings.section')
  const gateway = mismatched.mod.renderComponent(settings.comp, settings.def.inject(), 'SyntheticGateway')
  const accountNode = findComponentNode(gateway, 'AccountPanel')
  mismatched.mod.renderComponent(accountNode.type, accountNode.props, 'SyntheticAccount')
  await new Promise((r) => setTimeout(r, 10))
  mismatched.queue.push({ ok: true, value: report({
    activeAccount: { id: 'a2', email: 'a2@example.com' },
    quotaGroups: [{ displayName: 'Claude', buckets: [fiveHour(0.11)] }],
    available: [claude(0.6)],
  }) })
  mismatched.clickChip()
  await new Promise((r) => setTimeout(r, 10))
  // The mismatched reply is ignored; the current account's last known data stays.
  assert.match(mismatched.text(), /5h \| 87%/, 'another account response must not be displayed')

  // 6. A report published before the first status snapshot is dropped once that
  //    snapshot reveals a different active account (R-011).
  const lateStatus = makeClient({ ok: true, value: report({
    activeAccount: { id: 'a1', email: 'a1@example.com' },
    quotaGroups: [{ displayName: 'Claude', buckets: [fiveHour(0.87)] }],
    available: [claude(0.6)],
  }) }, 'b1')
  await new Promise((r) => setTimeout(r, 10))
  assert.match(lateStatus.text(), /5h \| 87%/, 'the warm report is shown before any status is known')
  const lateSettings = lateStatus.slots.get('settings.section')
  const lateGateway = lateStatus.mod.renderComponent(lateSettings.comp, lateSettings.def.inject(), 'LateGateway')
  const lateAccount = findComponentNode(lateGateway, 'AccountPanel')
  lateStatus.mod.renderComponent(lateAccount.type, lateAccount.props, 'LateAccount')
  await new Promise((r) => setTimeout(r, 10))
  assert.match(lateStatus.text(), /5h \| --/, 'a report for another account is cleared when the status arrives')
})

test('client.js RPC channels, namespaces, and endpoints match src/shared/rpc-contracts.ts 100%', () => {
  const code = fs.readFileSync(CLIENT_PATH, 'utf8')
  const channelMatch = /const RPC_CHANNEL = '([^']+)'/.exec(code)
  const accountNsMatch = /const ACCOUNT_NS = '([^']+)'/.exec(code)
  const logNsMatch = /const LOG_NS = '([^']+)'/.exec(code)
  assert.equal(channelMatch?.[1], RPC_CHANNEL)
  assert.equal(accountNsMatch?.[1], ACCOUNT_RPC_NAMESPACE)
  assert.equal(logNsMatch?.[1], LOG_RPC_NAMESPACE)

  const calls = [...code.matchAll(/rpcCall\(rpc,\s*(ACCOUNT_NS|LOG_NS),\s*'([^']+)'/g)]
  assert.ok(calls.length > 0)
  for (const [, nsVar, endpoint] of calls) {
    if (nsVar === 'ACCOUNT_NS') {
      assert.ok(ACCOUNT_ENDPOINTS.includes(endpoint), `unexpected account RPC endpoint in client.js: ${endpoint}`)
    } else {
      assert.ok(LOG_ENDPOINTS.includes(endpoint), `unexpected log RPC endpoint in client.js: ${endpoint}`)
    }
  }
  const loopbackMatches = code.match(/code === 'loopback-required'/g) ?? []
  assert.ok(loopbackMatches.length >= 4, 'AccountPanel, ModelsPanel, and LogPanel must all handle loopback-required')
})
