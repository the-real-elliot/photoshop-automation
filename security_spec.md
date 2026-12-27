# STUDIOFLOW AI Security Specification (Payload-First TDD)

## 1. Data Invariants
1. A `UserProfile` at `/users/{userId}` can only be read, created, or updated by its exact verified owner (`request.auth.uid == userId && email_verified == true`).
2. A `Project` at `/projects/{projectId}` must carry `ownerId == request.auth.uid`, valid ID pattern `^[a-zA-Z0-9_\-]+$`, strict allowed keys, bounded strings, and server-verified `createdAt`/`updatedAt` timestamps.
3. `ownerId`, `id`, and `createdAt` are immutable on update. Once `status == 'completed'`, updates are blocked to lock terminal project state.
4. An `Album` at `/projects/{projectId}/albums/{albumId}` cannot exist without an existing parent `Project` owned by `request.auth.uid`.
5. An `EditingProfile` at `/editingProfiles/{profileId}` can only be read, listed, created, updated, or deleted by its verified owner.
6. Every `allow list` query evaluates `resource.data.ownerId == request.auth.uid` server-side in rules rather than delegating filtering to the client.
7. Uploaded full-resolution images, thumbnails, edited outputs, and PDFs are stored on server filesystem storage isolated per verified `ownerId` with `path.resolve` confinement checks and never stored as base64 inside Firestore documents.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Unauthenticated project create**: Missing `request.auth` -> `PERMISSION_DENIED`.
2. **Unverified email write**: `email_verified: false` creating `/projects/p1` -> `PERMISSION_DENIED`.
3. **Owner spoofing**: User A creating `/projects/p1` with `ownerId: "user_B"` -> `PERMISSION_DENIED`.
4. **Shadow field injection**: Creating `/projects/p1` with extra key `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Path ID poisoning**: Document ID longer than 128 chars or containing spaces/symbols -> `PERMISSION_DENIED`.
6. **Client timestamp forgery**: Creating `/projects/p1` with `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
7. **Owner reassignment on update**: Updating `/projects/p1` to change `ownerId` -> `PERMISSION_DENIED`.
8. **Terminal state tampering**: Updating a `Project` whose existing `status == "completed"` -> `PERMISSION_DENIED`.
9. **Value poisoning on whitelisted field**: Updating `name` with a 500-char string or non-string -> `PERMISSION_DENIED`.
10. **PII cross-user read**: User A reading `/users/user_B` -> `PERMISSION_DENIED`.
11. **Unscoped list query**: Querying `/projects` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
12. **Orphan album write**: Creating `/projects/nonexistent/albums/a1` -> `PERMISSION_DENIED`.
