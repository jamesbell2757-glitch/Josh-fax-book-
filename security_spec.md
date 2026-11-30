# Security Specification — Josh FX Book Firestore Rules

## 1. Data Invariants
1. All user data (`UserProfile`, `RiskSettings`, `TradeEntry`, `DailyBiasNote`) is strictly isolated under `/users/{userId}` where `userId == request.auth.uid` and `request.auth.token.email_verified == true`.
2. Document IDs (`userId`, `settingId`, `tradeId`, `dateKey`) must match `^[a-zA-Z0-9_\-]+$` and stay within 128 characters to prevent ID poisoning.
3. All `createdAt` and `updatedAt` timestamps must match `request.time`; `createdAt`, `uid`, `id`, and `userId` are immutable after creation.
4. All string and array fields have strict `.size()` bounds; `confluences` is bounded to `<= 5` items; screenshots are bounded to `<= 300000` bytes.
5. `allow list` queries never rely on client filtering alone and always enforce `resource.data.userId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant User Read**: User B attempts `get(/users/userA)`. Expected: `PERMISSION_DENIED`.
2. **Cross-Tenant Trade List**: User B queries `/users/userA/trades`. Expected: `PERMISSION_DENIED`.
3. **Identity Spoofing on Create**: User A writes `/users/userA/trades/t1` with `userId: "userB"`. Expected: `PERMISSION_DENIED`.
4. **Shadow / Ghost Field Injection**: User A writes `/users/userA/trades/t1` with extra `isAdmin: true`. Expected: `PERMISSION_DENIED`.
5. **Unverified Email Bypass**: Request with `email_verified: false` attempts write. Expected: `PERMISSION_DENIED`.
6. **ID Poisoning**: User A creates `/users/userA/trades/` with 500-char ID or invalid chars `../hack`. Expected: `PERMISSION_DENIED`.
7. **Timestamp Forgery**: User A creates trade with backdated client `createdAt`. Expected: `PERMISSION_DENIED`.
8. **Immutable Field Mutation**: User A updates trade to change `createdAt` or `id`. Expected: `PERMISSION_DENIED`.
9. **Value Poisoning on Update**: User A updates `pair` to `"INVALID_PAIR"` or `grade` to `"S++"`. Expected: `PERMISSION_DENIED`.
10. **Array Exhaustion**: User A creates trade with 20 `confluences` items. Expected: `PERMISSION_DENIED`.
11. **Oversized Payload (Denial of Wallet)**: User A submits `notes` of 10,000 chars or `mt5Screenshot` > 300,000 chars. Expected: `PERMISSION_DENIED`.
12. **Profile Role Escalation / Deletion**: User A attempts to delete `/users/userA` or inject `role: "admin"`. Expected: `PERMISSION_DENIED`.
