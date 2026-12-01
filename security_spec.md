# Security Specification — Cifras y Letras TV Multijugador

## 1. Data Invariants

1. **PII Isolation (`/users/{userId}`)**: A user profile containing `email` and `photoURL` is strictly readable and writable ONLY by the verified owner (`request.auth.uid == userId`). `list` queries on `/users` are unconditionally denied.
2. **Host Authority (`/rooms/{roomPin}`)**: Only the verified creator (`hostUid == request.auth.uid`) can update or delete a room. A room cannot transition backwards to `'lobby'` from `'playing'`, `'round_results'`, or `'finished'`, and once `'finished'`, all updates are permanently locked (Terminal State Locking).
3. **Player Score Integrity (`/rooms/{roomPin}/players/{playerId}`)**: On join (`create`), a player MUST initialize `score == 0`, `lastRoundPoints == 0`, `streak == 0`, `lastSubmittedRound == -1`, and `uid == request.auth.uid`. Only the room's host (`hostUid`) may update score, streak, and round tally fields. Players cannot inflate their own scores.
4. **One Submission Per Round (`/rooms/{roomPin}/submissions/{submissionId}`)**: `submissionId` MUST strictly equal `string(roundIndex) + '_' + request.auth.uid`, parent room MUST be in `'playing'` status, `roundIndex` MUST match the room's active `roundIndex`, and the user MUST be a registered player in `/rooms/{roomPin}/players/{uid}`.
5. **No `get()` in `allow list`**: Every `allow list` rule evaluates `resource.data` directly (`hostUid == request.auth.uid`, `roomPin == roomPin`, `uid == request.auth.uid`) with zero `get()` or `exists()` lookups.
6. **Strict Temporal Integrity**: All `createdAt`, `joinedAt`, and `updatedAt` timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads

1. **Unverified Email Bypass**: `create` on `/users/u1` with `request.auth.token.email_verified == false` -> **REJECTED** (`isVerifiedUser()` gate).
2. **PII Cross-Read**: `get` on `/users/victim_uid` by `attacker_uid` -> **REJECTED** (`isOwner(userId)` gate).
3. **User Collection Scraping**: `list` on `/users` by any signed-in user -> **REJECTED** (`allow list: if false`).
4. **Identity Spoofing on Room Creation**: `create` on `/rooms/123456` with `hostUid: "victim_uid"` -> **REJECTED** (`hostUid == request.auth.uid`).
5. **Shadow Field Injection**: `create` on `/rooms/123456` with extra field `isOfficialAdmin: true` -> **REJECTED** (`keys().hasOnly(...)`).
6. **Non-Host Room Hijack**: `update` on `/rooms/123456` by a player (`uid != hostUid`) -> **REJECTED** (`existing().hostUid == request.auth.uid`).
7. **Terminal State Mutation**: `update` on `/rooms/123456` when `existing().status == 'finished'` -> **REJECTED** (Terminal State Locking).
8. **Self-Score Inflation on Join**: `create` on `/rooms/123456/players/attacker` with `score: 999` -> **REJECTED** (`score == 0`).
9. **Self-Score Inflation on Update**: `update` on `/rooms/123456/players/attacker` changing `score` by `attacker` -> **REJECTED** (only `hostUid` can modify score fields).
10. **Forged Submission For Another Player**: `create` on `/rooms/123456/submissions/0_victim` by `attacker` -> **REJECTED** (`submissionId == string(roundIndex) + '_' + request.auth.uid` and `uid == request.auth.uid`).
11. **Late Submission After Round Closed**: `create` on `/rooms/123456/submissions/0_attacker` while room `status == 'round_results'` -> **REJECTED** (`room.status == 'playing'`).
12. **Resource Poisoning via Oversized String / Invalid ID**: `create` on `/rooms/1234567890...` or `displayName` > 32 chars -> **REJECTED** (`isValidPin()` & `.size()` bounds).
