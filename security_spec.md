# Firestore Security Specification (Meridian Chart)

## Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`drawings`, `alerts`, `paperTrades`, `sessions`, `mt5Accounts`, `mt5Executions`) belongs strictly to `userId == request.auth.uid`, with verified email (`request.auth.token.email_verified == true`).
2. `ownerId` and `createdAt` (`request.time`) are immutable after creation; `updatedAt` must always equal `request.time`.
3. Parent workspace document `/users/{userId}` must exist (`exists(...)`) before creating or updating child subcollection documents (`drawings`, `alerts`, `paperTrades`, `sessions`, `mt5Accounts`, `mt5Executions`).
4. Closed paper trades (`status == 'closed'`) and revoked/signed-out sessions (`status != 'active'`) are terminal and cannot be re-opened afterward.
5. No unbounded arrays (`panes <= 8`, `watchlists <= 20`, `templates <= 30`, `savedLayouts <= 20`, `points <= 250`) and every string has strict `.size()` upper bounds.
6. No PII (`email`, `phone`, `address`) or raw auth secrets/passwords are stored in `/users/{userId}` or its subcollections, and no blanket `isSignedIn()` reads or client-delegated list rules exist.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write** on `/users/uid1`.
2. **Cross-user read** of `/users/uid2` or `/users/uid2/alerts/alt1` by `uid1`.
3. **Unverified email write** (`email_verified: false`) on `/users/uid1`.
4. **Owner spoofing on create**: `ownerId: "uid2"` inside `/users/uid1`.
5. **Shadow / ghost field injection**: adding `isAdmin: true` or `role: "admin"` to `/users/uid1`.
6. **Document ID poisoning**: 200-char or invalid symbol ID `/users/uid1/alerts/bad$id!...`.
7. **Immutable field tampering**: updating `createdAt` or `ownerId` on `/users/uid1/drawings/drw1`.
8. **Fake timestamp spoofing**: sending past/future `updatedAt` instead of `serverTimestamp()`.
9. **Terminal state unlock**: updating a `status: 'closed'` paper trade back to `'open'` or changing `realizedPnl`.
10. **Unbounded array / DoW exhaustion**: sending 25 watchlists or 500 brush points.
11. **Invalid enum / negative targetPrice**: `condition: "equals"` or `targetPrice: -10` on alert.
12. **Blanket collection list scraping**: querying across another user's `/users/uid2/drawings`.
13. **MT5 Ghost secret injection**: writing `deviceToken` or `brokerPassword` to `/users/uid1/mt5Accounts/acc1`.
14. **MT5 Execution tampering**: updating or deleting an immutable `/users/uid1/mt5Executions/exe1` record.
15. **Session PII/token injection**: writing `email` or raw token fields to `/users/uid1/sessions/sess1`.
16. **Revoked session unlock**: updating a `revoked` session back to `active`.

