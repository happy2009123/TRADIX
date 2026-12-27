# TRADIX MetaTrader 5 Integration (`TRADIX_EA.mq5`)

## 1. Repository Inspection Report

Before introducing the MT5 integration, the existing Gochart / Meridian / TRADIX codebase was audited end-to-end:

- **Frontend**: React 19 + Vite (`src/App.tsx`, `src/components/*`), chart canvas (`ChartCanvas.tsx`), drawings/indicators (`src/utils/*`), paper trading & strategy backtester, and mobile workspace (`MobileWorkspace.tsx`). All existing UI pages, design tokens (Ember `#D97706` / Stone `#0C0A09`–`#1C1917`), drawings, watchlists, and paper trading state are preserved untouched.
- **Backend**: Express app (`server/marketApp.ts`) mounted under both `server.ts` (Node/tsx dev & self-hosted production) and `api/index.ts` (Vercel serverless rewrite). Existing routes (`/api/market/*`, `/api/alerts/webhook`, `/api/health`) remain unchanged.
- **Auth & Database**: Firebase Authentication (Google Sign-In, `email_verified` enforced) and Cloud Firestore (`firebase-applet-config.json`, `firestore.rules`) running on the Starter Tier. Server-side Firebase ID token verification uses Google's public X.509 certificates (`https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com`) so no paid Cloud/IAM keys are required.
- **Zero-Cost Architecture Decision**: Previous bridge placeholders were replaced with **customer-side MT5 execution** (`public/downloads/TRADIX_EA.mq5`) running directly inside the customer's Windows MetaTrader 5 terminal over HTTPS `WebRequest`. Infrastructure cost is strictly **₹0** — no Windows VPS, no MetaApi, no paid message brokers, and no paid SQL databases.

---

## 2. Architecture Overview

```
Customer Windows PC (Free)                 TRADIX Backend (Existing Host)             Browser (React SPA)
┌───────────────────────────┐              ┌──────────────────────────────┐           ┌──────────────────────────┐
│ MetaTrader 5 Terminal     │  HTTPS JSON  │ Express Router               │  HTTPS +  │ MT5BrokerModal.tsx       │
│  └─ TRADIX_EA.mq5         │◄────────────►│  /mt5/* & /api/mt5/*         │◄─────────►│  • Pair & Rotate Token   │
│     • OnTimer() non-block │  X-Device-   │  • HMAC-SHA256 Token Store   │  Firebase │  • Manual Signal Queue   │
│     • OnTick() zero I/O   │  Token Auth  │  • Risk Policy & Idempotency │  ID Token │  • Opt-In Auto Execution │
│     • CTrade execution    │              │  • Audit Trail & Rate Limits │           │  • Emergency Stop        │
└───────────────────────────┘              └──────────────────────────────┘           └──────────────────────────┘
                                                                                                  │
                                                                                                  ▼
                                                                                     Cloud Firestore (Existing)
                                                                                     /users/{uid}/mt5Accounts
                                                                                     /users/{uid}/mt5Executions
```

### Security & Privacy Boundaries
1. **No Broker Passwords**: MT5 investor or trading passwords are never requested, entered, transmitted, logged, or stored anywhere in TRADIX. Only the customer's local MT5 terminal executes trades via `CTrade`.
2. **Hashed Secrets Server-Side**: Both single-use `XXXX-XXXX` pairing codes (10-minute TTL) and `tdx_...` device tokens are hashed with HMAC-SHA256 (`MT5_TOKEN_PEPPER`) and verified using `crypto.timingSafeEqual`. Plaintext tokens are returned once at pairing time and saved locally inside the customer's `MQL5\Files\TRADIX\device_token.txt`.
3. **Strict Ownership**: Every user control endpoint verifies the Firebase ID token (`emailVerified === true`) and asserts `account.ownerId === user.uid`. Cross-user reads/writes are blocked on both Express and Firestore (`firestore.rules`).
4. **Non-Destructive Emergency Stop**: Activating Emergency Stop immediately cancels pending/queued commands, resets mode back to `MANUAL`, halts EA polling, and **leaves existing open broker positions untouched** unless the customer separately pre-authorized emergency liquidation in Risk Settings *and* explicitly confirms closing positions.

---

## 3. Installing `TRADIX_EA.mq5` in MetaTrader 5

1. Download **`TRADIX_EA.mq5`** from the **Device & EA Setup** tab in the TRADIX MT5 modal (served from `/downloads/TRADIX_EA.mq5`).
2. In MetaTrader 5 on Windows: **File → Open Data Folder → `MQL5\Experts\`**.
3. Copy `TRADIX_EA.mq5` into `MQL5\Experts\`.
4. Open **MetaEditor** (`F4`), open `TRADIX_EA.mq5`, and press **Compile (`F7`)** (`0 errors, 0 warnings`).
5. **Enable WebRequest Allowlist** in MT5:
   - Go to **Tools → Options → Expert Advisors**.
   - Check **Allow algorithmic trading**.
   - Check **Allow WebRequest for listed URL**.
   - Add your HTTPS TRADIX backend URL (for example `https://your-tradix-domain.com`).
6. Open the **TRADIX MT5** modal → **Device & EA Setup**, sign in with Google, and click **Generate Pairing Code** (`XXXX-XXXX`, expires in 10 minutes).
7. Drag `TRADIX_EA` onto any **Demo** chart first, enter:
   - `InpBackendUrl` = `https://your-tradix-domain.com/mt5`
   - `InpPairingCode` = `XXXX-XXXX`
   - Review local safety limits (`InpMaxLocalVolume`, `InpMaxLocalOpenPos`, `InpRequireLocalSL`, `InpAllowedSymbols`).
8. Verify the **Experts** tab prints `[TRADIX] Paired successfully` and the TRADIX dashboard switches to **Connected**. Once paired, `TRADIX\device_token.txt` persists across terminal restarts automatically.

---

## 4. Backend API Reference

All routes are mounted on both `/mt5/*` and `/api/mt5/*`:

| Method & Path | Caller | Auth | Purpose |
|---|---|---|---|
| `POST /mt5/pairing-code` | Web App | Firebase Bearer | Generates 10-minute single-use `XXXX-XXXX` pairing ticket |
| `POST /mt5/pair` | `TRADIX_EA.mq5` | Single-use `pairingCode` | Exchanges code once for revocable `tdx_...` device token + account metadata |
| `POST /mt5/heartbeat` | `TRADIX_EA.mq5` | `X-Device-Token` | Updates equity, balance, margin, freshness timestamp & returns `emergencyStop` state |
| `GET /mt5/commands` | `TRADIX_EA.mq5` | `X-Device-Token` | Returns unexpired, risk-validated `queued` commands (never sends `pending_approval`) |
| `POST /mt5/commands` | Web App | Firebase Bearer | Submits `MANUAL` signal (`pending_approval` unless `approveNow: true`) or `AUTOMATED` command |
| `POST /mt5/commands/:id/approve` | Web App | Firebase Bearer | Approves pending manual signal & queues with refreshed TTL |
| `POST /mt5/commands/:id/reject` | Web App | Firebase Bearer | Cancels a pending or queued command |
| `POST /mt5/commands/ack` | `TRADIX_EA.mq5` | `X-Device-Token` | Idempotently marks command receipt/validation (`410` if expired) |
| `POST /mt5/executions` | `TRADIX_EA.mq5` | `X-Device-Token` | Idempotently logs broker fill/rejection, retcode, order/position ticket & daily loss tracking |
| `POST /mt5/positions` | `TRADIX_EA.mq5` | `X-Device-Token` | Synchronizes live open MT5 positions |
| `POST /mt5/disconnect` | EA or Web App | Device Token or Firebase Bearer | EA shutdown safely closes session (allows restart reconnect); User disconnect revokes/locks until re-paired |
| `POST /mt5/rotate-token` | Web App | Firebase Bearer | Immediately revokes active device token and issues a fresh pairing code |
| `POST /mt5/mode` | Web App | Firebase Bearer | Toggles `MANUAL` (default) vs `AUTOMATED` (`explicitOptIn: true` required) |
| `POST /mt5/risk-policy` | Web App | Firebase Bearer | Updates max volume, max open positions, daily loss cap, SL requirement, allowlist & TTL |
| `POST /mt5/emergency-stop` | Web App | Firebase Bearer | Cancels pending/queued commands, locks `MANUAL`, halts EA polling; preserves open positions by default |
| `GET /mt5/account` | Web App / EA | Bearer or Device Token | Returns masked account profile, positions, commands, execution history & audit logs |

---

## 5. Zero-Cost & Free-Tier Deployment Constraints

Because infrastructure budget is **₹0**:

1. **Recommended Free Node Hosts (Persistent Disk)**: Run `npm run build && npm start` (`node server.ts`) on a single-instance free Node host or local/self-hosted HTTPS tunnel. State persists atomically in `data/mt5-state.json` (git-ignored) and survives process restarts.
2. **Vercel Serverless Caveat**: On Vercel serverless functions, the filesystem is read-only outside `/tmp` (`Mt5StateStore` falls back to `/tmp/tradix-mt5-state.json`), and `/tmp` is **per-instance and ephemeral** across cold starts. If deploying on Vercel free tier without an external persistent store, pair again after serverless cold starts and prefer single-instance Node hosting (`node server.ts`) for continuous automated/manual execution.
3. **Firebase Starter Tier**: Cloud Firestore rules (`firestore.rules`) strictly enforce owner UID, verified email, immutable execution records, and deny ghost secret fields (`deviceToken`, `tokenHash`, `brokerPassword`).
4. **EA Local Restart Deduplication**: `TRADIX_EA.mq5` persists the last 400 processed `commandId` values in `MQL5\Files\TRADIX\executed_cmds.txt` so an MT5 crash/restart never double-executes a previously sent command.

---

## 6. Verification & 12-Point Test Matrix

Automated tests in `server/__tests__/mt5Routes.test.ts` and `src/utils/__tests__/mt5Client.test.ts` verify:

1. **EA Structure & Non-Blocking Loop**: `#property strict`, `CTrade`, `OnTimer()` HTTP calls, zero `WebRequest` in `OnTick()`, `executed_cmds.txt`, HTTPS-only guard, safe `OnDeinit`.
2. **Demo Account Pairing**: Single-use `XXXX-XXXX` code exchange, masked login (`••••9876`), `MANUAL` default mode, code reuse rejection (`401`).
3. **Authentication Failures**: Missing/forged `X-Device-Token` (`401`), unverified email (`403`), cross-user command injection (`404`).
4. **Invalid Commands**: Over-volume lots, missing Stop Loss when required, restricted symbol, pending order validation.
5. **Expired Commands**: Expired commands automatically transition to `'expired'` and are withheld from `GET /commands` & `410` on `/ack`.
6. **Duplicate Commands**: `idempotencyKey` deduplication on creation; idempotent `/commands/ack` and `/executions`.
7. **Network Disconnection**: Stale heartbeat blocks new commands until EA heartbeat restores connection.
8. **Terminal Restart**: EA `POST /disconnect` (`ea_shutdown`) cleanly cancels queued items and automatically reconnects when MT5 restarts with `device_token.txt`; user disconnect stays locked (`409`).
9. **Broker Order Rejection**: `POST /executions` records MT5 retcode + error message and enforces `maxDailyLoss`.
10. **Manual Execution**: Pending approval queue isolated from EA until explicit customer approval (`POST /commands/:id/approve`).
11. **Automated Execution**: Opt-in disabled by default (`400` without `explicitOptIn: true`); queues directly once opted in.
12. **Emergency Stop**: Cancels pending/queued orders, reverts to `MANUAL`, halts EA polling, and preserves open positions untouched.

*(Note: Live broker fill testing against MetaQuotes-Demo / your broker Demo server must also be performed in MT5 Strategy Tester / Demo chart on Windows before switching to a funded account.)*

---

## 7. Deployment & Rollback

- **Deploy Firestore Rules**: Already compiled & validated via `eslint` (`0` errors) and deployed to `credible-algebra-j4cnq`. Re-deploy anytime after editing `firestore.rules`.
- **Environment Variables**: Copy `.env.example`; optionally set a strong 32+ char `MT5_TOKEN_PEPPER` and `MT5_STORE_PATH` in production host secrets (never commit `.env` or `data/`).
- **Rollback**: To disable MT5 execution immediately without code changes, click **Emergency Stop** or **Disconnect & Revoke** in the UI; to remove code changes, revert the `/mt5` router mount in `server/marketApp.ts` and restore `MT5BrokerModal.tsx` without touching charts, indicators, or paper trading.
