# Firestore Security Specification — TEASTOP.CO.UK Teletext Index

## 1. Data Invariants
1. Every document in `/projects/{projectId}` represents a valid 3-digit teletext page (`^[1-8][0-9]{2}$`) where `data.page == projectId`.
2. Public listing and reading of `/projects/{projectId}` is permitted strictly for `isPublic == true` records containing zero PII (`email`, `phone`, `address`).
3. Only verified Google-authenticated users (`request.auth != null && request.auth.token.email_verified == true`) may create, update, or delete `/projects/{projectId}` records.
4. On `create`, `authorId` must equal `request.auth.uid`, and `createdAt == request.time` and `updatedAt == request.time`.
5. Non-admin users cannot create reserved index/guide pages (`100`, `201`, `202`, `203`, `300`, `301`), cannot set `isCore == true`, and can only update or delete their own non-core entries (`existing().authorId == request.auth.uid && existing().isCore == false`).
6. On `update`, `page`, `authorId`, `createdAt`, and `isPublic` are immutable, `updatedAt == request.time`, and `affectedKeys().hasOnly(...)` blocks any shadow/ghost fields.
7. `/admins/{adminId}` is strictly read-only for the owning verified user or admin and cannot be written from client SDKs.

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Unauthenticated Create**: Create `/projects/315` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Create/update `/projects/101` with `email: "peterk.vt80@gmail.com"`, `email_verified: false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing**: Create `/projects/315` with `authorId: "other-uid"` while signed in as `user-a` -> `PERMISSION_DENIED`.
4. **Ghost / Shadow Field**: Create or update `/projects/315` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Core Utility Hijack**: Non-admin user updates `/projects/101` (`BRIDGER`, `isCore: true`) -> `PERMISSION_DENIED`.
6. **Core Escalation**: Non-admin user creates `/projects/315` with `isCore: true` -> `PERMISSION_DENIED`.
7. **Reserved Page Hijack**: Non-admin user creates `/projects/100` or `/projects/301` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: Get or create `/projects/invalid_1kb_string` -> `PERMISSION_DENIED`.
9. **Page/ID Mismatch**: Create `/projects/315` with `data.page: "316"` -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Create `/projects/315` with forged `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
11. **Value Poisoning**: Update `title` with 500-char string or invalid `category: "HACK"` -> `PERMISSION_DENIED`.
12. **Privilege Escalation**: User attempts to write `/admins/{uid}` -> `PERMISSION_DENIED`.
