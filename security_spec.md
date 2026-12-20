# Security Specification — Rasd El Oued (رصد الوادي)

## 1. Data Invariants
1. **Default-Deny Catch-All**: Any path outside `field_records`, `audit_logs`, `users`, and `admins` is explicitly denied.
2. **Verified Identity**: All reads/writes require `request.auth != null`, and all writes require `request.auth.token.email_verified == true`.
3. **Owner & Timestamp Integrity**:
   - `field_records.ownerId` must equal `request.auth.uid` on `create` and is immutable on `update`.
   - `createdAt` must equal `request.time` on `create` and is immutable on `update`.
   - `updatedAt` must equal `request.time` on both `create` and `update`.
4. **No PII Exposure**: `email` exists exclusively inside `/users/{userId}` where only `isOwner(userId)` or `isAdmin()` may read it.
5. **Immutable Audit Trail**: `/audit_logs/{logId}` is append-only (`update` and `delete` always return `false`).
6. **Terminal State Locking**: Once a `field_records` document reaches `status == 'completed'`, non-admin users cannot modify it.
7. **Compact Documents**: Image URLs are bounded (`<= 500` chars) and raw base64 uploads are rejected to stay safely under Firestore document limits.
8. **Role Escalation Guard**: Regular users creating `/users/{userId}` may only assign `role: 'field_officer'` and cannot modify `role`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/List**: `GET /field_records` with `auth == null`.
2. **Unverified Admin Spoof**: `DELETE /field_records/cln-001` with `email: 'wilyaeloued@gmail.com'`, `email_verified: false`.
3. **Shadow Field Injection**: `CREATE /field_records/abc` with extra field `isVerified: true`.
4. **Owner Spoofing**: `CREATE /field_records/abc` with `ownerId: 'victim_uid'` while signed in as `'attacker_uid'`.
5. **Client Timestamp Tampering**: `CREATE /field_records/abc` with hardcoded past `createdAt`.
6. **Oversized Document ID**: `CREATE /field_records/` + 200-char ID string.
7. **Base64 Image Bloat**: `CREATE /field_records/abc` with `beforeImage` > 500 characters.
8. **Post-Completion Tampering**: Non-admin `UPDATE /field_records/done-1` where existing `status == 'completed'`.
9. **Value Poisoning on Update**: Non-admin `UPDATE /field_records/open-1` changing `status` to `12345` or `'hacked'`.
10. **Audit Log Deletion/Rewrite**: `DELETE /audit_logs/log-1` or `UPDATE /audit_logs/log-1` (even by admin).
11. **Self-Privilege Escalation**: `CREATE /users/u1` with `role: 'admin'` by non-admin user.
12. **Cross-User PII Read**: `GET /users/victim_uid` by another signed-in non-admin user.
