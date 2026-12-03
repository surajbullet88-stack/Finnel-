# Security Specification — Firebase Login Integration

## 1. Data Invariants
1. A `/users/{userId}` document may only be created, read, or updated by the authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. `uid` inside `/users/{userId}` must strictly equal `request.auth.uid` and remain immutable after creation.
3. `createdAt` must equal `request.time` on creation and remain immutable on updates; `updatedAt` must equal `request.time` on creation and every update.
4. No shadow/arbitrary keys (such as `role`, `isAdmin`, or `balance`) are permitted in `/users/{userId}`.
5. All other Firestore paths are denied by default (`allow read, write: if false`).

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/users/uid_123`.
2. Unauthenticated write to `/users/uid_123`.
3. Cross-user PII read: User A (`uid_A`) attempting `get` on `/users/uid_B`.
4. List/scrape attempt: Any user attempting `list` on `/users`.
5. Unverified email write: User with `email_verified: false` creating `/users/{uid}`.
6. Identity spoofing on create: User A creating `/users/uid_A` with `uid: "uid_B"`.
7. Shadow field injection on create: `{ uid, email, role: "admin", createdAt, updatedAt }`.
8. Shadow field injection on update: Updating `{ role: "admin", updatedAt }`.
9. Oversized path ID poisoning: Writing to `/users/` + 200-character string.
10. Invalid character path ID: Writing to `/users/invalid$id`.
11. Timestamp tampering: Creating or updating with client-supplied past timestamp instead of `request.time`.
12. Immortal field mutation: Updating `createdAt` or `uid` on an existing `/users/{uid}` document.
