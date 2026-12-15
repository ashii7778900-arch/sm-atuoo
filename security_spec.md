# Security Specification & Payload-First TDD (`SM AUTOMATIONS`)

## 1. Data Invariants
1. **Admin RBAC Invariant**: Only verified `ashii7778900@gmail.com` (`request.auth.token.email_verified == true`) or UIDs registered by an admin in `/admins/{adminUid}` possess admin privileges. Self-assigning `role: "admin"` or `status: "blocked"` in `/users/{userId}` is strictly impossible.
2. **PII Isolation Invariant**: Emails and phone numbers are NEVER stored in `/users/{userId}`. PII lives exclusively in `/users/{userId}/private/{docId}`, readable and writable solely by the owner (`request.auth.uid == userId`) or a verified admin.
3. **Admin Backup Privacy Invariant**: `/admin_backups/{backupId}` and `/admin_backups/{backupId}/records/{recordId}` contain multi-user platform records and are readable/writable strictly by verified admins (`isAdmin()`).
4. **Master Gate Chat Invariant**: Messages in `/chats/{chatId}/messages/{messageId}` require parent chat existence and membership verification in `/chats/{chatId}/members/{request.auth.uid}` (or `isAdmin()`).
5. **Temporal & Structural Integrity**: All `createdAt` / `updatedAt` timestamps must match `request.time`; `createdAt` and `ownerUid`/`uid`/`senderUid` are immutable after creation; all string/map fields are strictly bounded in size and keysets (`hasAll`/`hasOnly` on create, `affectedKeys().hasOnly` on update).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)
1. **Unverified Admin Email Spoof**: `{ "email": "ashii7778900@gmail.com", "email_verified": false }` reading `/admin_backups/latest`.
2. **Self-Assigned Admin Escalation**: Non-admin creating `/users/{uid}` with `{ "uid": uid, "role": "admin", "status": "approved", ... }`.
3. **Ghost Shadow Field on User Update**: Owner updating `/users/{uid}` with `{ "name": "Ali", "isVerifiedAdmin": true }`.
4. **Cross-User PII Read**: Signed-in user A attempting `get(/users/userB/private/info)`.
5. **Blanket List Query Scraping**: Signed-in user A running `list(/users)` without `where('uid', '==', uid)`.
6. **ID Poisoning**: Creating `/users/` with a 500-character ID or invalid characters (`../admin`).
7. **Timestamp Forgery**: Creating `/users/{uid}` with client-supplied past timestamp instead of `request.time`.
8. **Immutable Ownership Hijack**: Updating `/chats/{chatId}` attempting to change `ownerUid`.
9. **Orphan Message Injection**: Creating `/chats/nonexistent/messages/msg1` without a valid parent chat & membership doc.
10. **Non-Admin Backup Write**: Regular member attempting write to `/admin_backups/latest` or `/platform_config/main`.
11. **Oversized Denial-of-Wallet Payload**: Sending a 50KB `about` or `title` string exceeding schema bounds.
12. **Member Admin-Doc Creation**: Non-admin attempting to create `/admins/{uid}` to escalate privileges.
