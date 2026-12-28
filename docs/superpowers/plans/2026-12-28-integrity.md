# Integrity workspace

1. Add bounded incremental SHA-256 using an exact, unmodified local vendor module. Test chunk boundaries, zero bytes, duplicate-file multiset comparison and malformed manifests.
2. Add folder audit and upload verifier. Restrict reads to selected Blob inputs: header inspection for large files; bounded structure checks for JPEG/PNG/PDF/CSE. Reports contain categories and ordinal labels by default; explicit optional sanitized names only in manifests. Distinguish technical limits from content validity and sender identity.
3. Add opt-in portable encrypted workspace backup: selected files, optional sanitized names, bounded stored ZIP verified before .cse encryption, only authenticated/re-verified ZIP bytes recovered. No persistent vault or automatic data capture.
4. Add dedicated workspace with five tool cards/tabs, local-only worker, explicit passwords and report/download actions, generation invalidation, reset/pagehide cancellation, and exact vendor dashboard plus trusted release SHA-256 comparison. Test from local browser without external requests.
