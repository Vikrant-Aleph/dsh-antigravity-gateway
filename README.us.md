# dsh-antigravity-gateway

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-antigravity-gateway"><img src="https://img.shields.io/npm/v/dsh-antigravity-gateway?logo=npm" alt="npm version"></a>
  <a href="https://dshfind.com/en/plugins/Vikrant-Aleph/dsh-antigravity-gateway?ref=badge"><img src="https://dshfind.com/api/badge/Vikrant-Aleph/dsh-antigravity-gateway?lang=en" alt="DSH Find"></a>
  <a href="https://www.npmjs.com/package/dsh-antigravity-gateway"><img src="https://img.shields.io/npm/dt/dsh-antigravity-gateway?logo=npm&amp;label=Downloads" alt="Total npm downloads"></a>
  <a href="https://github.com/Vikrant-Aleph/dsh-antigravity-gateway/stargazers"><img src="https://img.shields.io/github/stars/Vikrant-Aleph/dsh-antigravity-gateway?logo=github" alt="GitHub stars"></a>
  <a href="https://github.com/Vikrant-Aleph/dsh-antigravity-gateway/commits/main"><img src="https://img.shields.io/github/last-commit/Vikrant-Aleph/dsh-antigravity-gateway" alt="Last commit"></a>
  <a href="https://github.com/Vikrant-Aleph/dsh-antigravity-gateway/blob/main/LICENSE"><img src="https://img.shields.io/github/license/Vikrant-Aleph/dsh-antigravity-gateway" alt="License"></a>
  <a href="https://www.npmjs.com/package/dsh-antigravity-gateway"><img src="https://img.shields.io/node/v/dsh-antigravity-gateway?logo=node.js" alt="Node.js requirement"></a>
</p>

[中文](README.md) | English

Use Google Antigravity models — Claude, Gemini, GPT-OSS — in
[DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness).
Self-contained Google OAuth sign-in; no Antigravity IDE or CLI installation
required.

**Design note**: the model offering follows **each account's own live
catalog** (the server returns different lists per plan/region), with no
client-side retirement gate: whatever your account can use in Antigravity
is offered here. Coexists with `dsh-antigravity-auth`; one-click sign-in or
import from the settings page.

> **Unofficial, experimental, personal use only.** Google does not support
> third-party Antigravity login tools; your account may be suspended or
> terminated. Read the [Google FAQ](https://antigravity.google/docs/faq/) and
> [Additional Terms](https://antigravity.google/terms) before signing in.
> Private endpoints can change or stop working without notice. Do not rely on
> this plugin for production workloads.

## What it provides

| Capability | Summary |
|---|---|
| Model integration | Exposes your account's live-available Claude, Gemini, and GPT models under `Antigravity Gateway` (route `antigravity-gateway`), hiding models disabled on the account plan |
| Thinking effort control | Offers multi-level thinking efforts/budgets per account catalog; plan-locked models list upstream reasons in Settings |
| Account & quota management | Manage multiple accounts, quota progress bars, and reset countdowns in **Settings → Antigravity Gateway**, or via `/agw status · accounts · switch · login · cancel · logout · import · models · refresh` |
| Composer quota indicator | When you select a model from this plugin, its 5h quota appears to the left of the model name (e.g. `5h \| 87%`). Hover for the full quota breakdown. |
| Multi-account failover | Optional backup-account failover on quota exhaustion while keeping the selected model (`autoSwitchAccount: false` by default; automatic rotation may risk account suspension/ban) |
| Diagnostic log | `antigravity_gateway_log` tool (read/stat/level/clear) and Settings log panel; bounded, redacted, rotated |
| Image input | Session image attachments sent as `inlineData` (configurable per-image cap) |
| Client impersonation | Private requests use `wreq-js` by default and fall back to Node TLS if it can't load or initialize. Set `tlsFingerprint: false` to switch manually. |

Coexists with `dsh-antigravity-auth`: distinct provider routes, no conflicts.
`/agw import` explicitly reuses its signed-in account (read-only; its store is
never modified).

## Quick start

### 1. Requirements

- A working DSH installation (development baseline: DSH `0.2.2-rc.5`, Desktop
  profile).
- Node.js `>=20.18.1`.
- A Google account with Antigravity access (available models vary by plan).
- Sign-in needs a browser on the Host machine; the OAuth callback binds
  `127.0.0.1:51121` (the redirect registered for the Antigravity CLI client;
  configurable via `oauthPort`).

### 2. Install

**Option 1: Online install in DSH (recommended, published on npm)**

Open **Plugins → Add plugin** in DSH and enter the package name `dsh-antigravity-gateway`, or run via CLI:

```sh
dsh plugin --profile desktop add dsh-antigravity-gateway
```

**Option 2: Install via DSH Agent**

Ask the Agent directly in a DSH conversation (e.g., *"Install the `dsh-antigravity-gateway` plugin"*). The Agent will invoke the built-in `plugin_manager` tool and install it from npm after you confirm the action.

**Option 3: From a GitHub Release tarball**

Download the `.tgz` from GitHub Releases (or pick the local archive/directory in **Plugins → Add plugin**):

```sh
dsh plugin --profile desktop add ./dsh-antigravity-gateway-0.3.0.tgz
```

**Option 4: From source**

```sh
git clone https://github.com/Vikrant-Aleph/dsh-antigravity-gateway.git
cd dsh-antigravity-gateway
npm ci
npm run build
dsh plugin --profile desktop add .
```

Restart the Host and refresh the client if prompted. The plugin row
「Antigravity Gateway」 should appear in Plugins.

### 3. Sign in

**Settings page (recommended)**: open **Settings → Antigravity Gateway** and
click **Sign in with Google** on the Account tab. After browser authorization
the card flips to signed-in automatically. The same page imports an existing
antigravity-auth account, signs out, lists the account's live catalog on the
Models tab, and reads/clears the diagnostic log on the Logs tab.

If `dsh-antigravity-auth` is already installed and signed in, click
**Import from antigravity-auth** (reads its auth.json read-only, then
refreshes tokens on its own).

When no browser opens, the card shows the authorization link to open
manually. The URL carries no secret; the PKCE verifier stays in Host memory.

Command alternative:

```text
/agw login     # opens the browser for Google authorization; then /agw status
/agw import    # explicitly import dsh-antigravity-auth's active account
```

### 4. Pick a model

Select a model under `Antigravity Gateway` in the DSH model picker, e.g.
`claude-sonnet-5-5`. `/agw models` lists what your account's live
catalog actually offers.

## Commands

```text
/agw status          # login state, account count, backend, project, token expiry (default)
/agw accounts        # list all signed-in accounts
/agw switch <target> # switch active account by index, email, or id
/agw login           # start Google OAuth (PKCE S256 + loopback callback)
/agw cancel          # cancel a pending sign-in
/agw logout [all]    # remove active account credential (or "all" for every account)
/agw import          # import an account from dsh-antigravity-auth into the vault
/agw models          # check and list available/unavailable models, tier, and quota
/agw refresh         # force a fresh upstream probe of catalog and quota
```

`/antigravity-gateway` is the full-name alias of `/agw`.

## Configuration

The plugin row id is `dsh-antigravity-gateway`. Common fields (full schema in
[TECHNICAL.us.md](TECHNICAL.us.md) §6):

```yaml
- id: dsh-antigravity-gateway
  config:
    providers: [antigravity-gateway]   # route names; keep distinct from other plugins
    extraModels: []                   # pinned model ids always advertised
    promptCompatibility: true         # rewrite the harness sentences behind 429 refusals
    autoSwitchAccount: false          # auto-switch on quota exhaustion (default false; rotation may risk account bans)
    imageInput: true                  # inlineData image input
    proxyUrl: ''                      # explicit HTTP proxy; empty reads HTTPS_PROXY etc.
    useSystemProxy: true              # fall back to the Windows system proxy when no env
    tlsFingerprint: true              # on by default; set to false to use Node TLS
    logLevel: info                    # debug|info|warn|error|off
    oauthPort: 51121
```

Proxy resolution for both private requests and OAuth token exchange, in
order: the `proxyUrl` config → `HTTPS_PROXY → https_proxy → ALL_PROXY →
all_proxy` → **the Windows per-user proxy settings** (registry
ProxyServer, cached 5 minutes, disable with `useSystemProxy: false`), with
`NO_PROXY` taking precedence; only `http://` proxy URLs are supported
(HTTPS targets tunnel through CONNECT). A GUI-started Host does not inherit
shell proxy env vars; system-proxy auto-detection keeps the gateway on the
same route as the user's browser and IDE. The proxy notes in the
dsh-antigravity-auth README apply as well.

## Client impersonation

Private calls follow the official CLI's captured wire shape so the traffic
looks like the real client. This is best-effort behaviour, not a promise of
bypassing any detection:

- **Headers**: private endpoints receive exactly `Host`, `User-Agent`,
  `Content-Length`, `Authorization`, `Content-Type`, and
  `Accept-Encoding: gzip`, in the order and casing captured from agy
  1.5.18/1.5.19. No `Accept`, `Connection`, client hints, or tracing headers.
  The Node fallback previously used `fetch`, which appends
  `accept-language` and `sec-fetch-mode`; it now uses undici's low-level
  request writer so those browser defaults never appear.
- **Fallback path**: without the optional dependency, when its native binding
  is unusable, or with `tlsFingerprint: false`, `Host`/`Connection`/
  `Content-Length` are placed by Node/undici — the order differs from the
  capture and one extra `Connection` header appears; the application header
  set is unchanged (TECHNICAL §2.1).
- **HTTP shape**: HTTP/1.1, fixed-length bodies, uncompressed request bodies,
  gzip-decoded responses.
- **TLS fingerprinting (on by default)**: `tlsFingerprint` defaults to `true`.
  [`wreq-js`](https://github.com/sqdshguy/wreq-js) is an optional **dependency**:
  npm and pnpm try to install it by default, but the plugin can be installed
  without it. If the dependency is missing, the native binding fails to load,
  or the TLS transport can't initialize, the plugin logs the fallback once
  and automatically uses Node TLS. A connection error after initialization
  doesn't trigger this fallback; set `tlsFingerprint: false` in the plugin
  configuration to switch to Node TLS manually.
- **Known differences** (recorded, not a byte-for-byte replay): BoringSSL
  lists the TLS 1.3 suites first (Go lists them last),
  `signature_algorithms_cert` cannot be emitted, `psk_key_exchange_modes` is
  always added, and two hybrid curve groups plus the PSS-PSS signature
  algorithms are unsupported. **JA3 and JA4_c therefore differ from the
  official capture**; the full comparison and measurement method are in
  [TECHNICAL.us.md](TECHNICAL.us.md) §2.4.

Third-party sign-in still carries a risk of account restrictions or bans.

## Diagnostic log

- Location: `~/.dsh/logs/dsh-antigravity-gateway/` by default; under
  `<profile>/logs/dsh-antigravity-gateway/` when the Host process has
  `DSH_PROFILE_DIR` set (or the `logDir` config).
- Bounded: each file ≤ `logMaxBytes` (default 512 KiB), at most `logMaxFiles`
  rotated files; the oldest is deleted first.
- Redacted: configured secrets, `Bearer …`, and Google access/refresh token
  shapes are replaced. Only metadata is logged (model, status, duration,
  token counts) — **never message content**.
- Read it with the `antigravity_gateway_log` agent tool (read/stat/level/clear)
  or the `/api/antigravity-gateway-logs/*` RPC routes.
- Per-request detail at `debug`; success summaries at `info`; failures at
  `warn`.
- `dumpRequestsTo` writes full request envelopes for protocol debugging —
  off by default; the dump contains conversation text, so delete it after use.

## Development

```sh
npm ci
npm run typecheck   # covers both src/**/*.ts and client.js
npm run build
npm test            # builds then runs all offline tests; no Google calls
npm run verify      # typecheck + build + full offline suite
```

Coverage: model resolution (wire enums and tier budgets), tool-schema
sanitization, envelope and label shape, SSE parsing, OAuth flow, logger
bounds/redaction, concurrent atomic writes, availability & quota parsing
(disabled-model exclusion and ordered cache fallback), parallel same-name
tool calls, four-layer architecture dependency guards, `client.js` safety &
RPC contract parity, and end-to-end adapter streams against a local fake
endpoint (text / tool calls / 401 refresh replay / 404 diagnosis / 429 / 503
capacity backoff / context overflow / history signature replay). See
[CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md) for
contribution guidelines and security invariants.

### Release process

Pushing a version tag publishes a release automatically:

```sh
# 1. bump package.json version and add the CHANGELOG.md section
# 2. commit and tag
git tag v0.1.1
git push origin main v0.1.1
```

`release.yml` validates tag/version/CHANGELOG identity → `npm ci` → build +
offline tests → pack and validate the archive → SHA256 checksums → create the
GitHub Release (notes extracted from the matching CHANGELOG section; tgz and
SHA256SUMS attached). Existing releases are never overwritten. CI (`ci.yml`)
runs a Node 20/22/24 × Ubuntu/Windows matrix on every push/PR.

## Known limitations

- The settings page requires the Host's WebServer bound to `127.0.0.1`
  (the Desktop default); on any other bind, account controls fail closed
  (same policy as dsh-antigravity-auth).
- Text output only. Image generation, search grounding, and video
  understanding stay with other plugins (e.g. dsh-antigravity-auth).
- The `wreq-js` JA3 and JA4_c still differ from the official client's fingerprints
  (see [Technical design §2.4](TECHNICAL.us.md)). The User-Agent pins the CLI 1.5.19 consumer
  capture (`cl=1031513713`); 1.5.20 is released but its updater manifest
  carries no build number, so it is not followed, and the catalog impact of
  the UA version on this account is unverified.
- Model availability and limits follow the account's backend; pinned limits
  are community-capture observations, not official publications.

## Documentation

- [Technical design (中文)](TECHNICAL.md) · [Technical design (English)](TECHNICAL.us.md)
- [Changelog](CHANGELOG.md) · [GitHub Releases](https://github.com/Vikrant-Aleph/dsh-antigravity-gateway/releases)
- [Report an issue](https://github.com/Vikrant-Aleph/dsh-antigravity-gateway/issues)
  (include plugin/DSH versions, platform, and the error code or HTTP status;
  **never** attach credentials, authorization URLs, tokens, or full traffic
  captures)

## License

[MIT](LICENSE)
