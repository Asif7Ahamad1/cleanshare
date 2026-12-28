# Integrity and portable backup (v0.6.0)

Open **Integrity** in the local app. No Internet connection is needed once the page and its local worker assets have loaded; all files are provided by explicit user selections.

| Workspace | What is actually checked | Limits |
|---|---|---|
| SHA-256 manifest | Full-file incremental SHA-256, byte length. Verification compares multiset of (length, digest), so file order and filename differences do not matter but duplicates and missing/extra files do. | 100 files, up to 2 GiB each, 8 GiB combined; manifest JSON up to 128 KiB. 1 MiB chunks, one file at a time. |
| Selected-folder privacy audit | Byte prefixes, filename extension match, bounded JPEG/PNG/PDF/CSE preflight categories; no malware/content certification. | 100 files, 2 GiB each, 8 GiB selected; body preflight budget ≤100 MiB combined, underlying format-specific caps (20 MiB JPEG/PNG, 12 MiB PDF, bounded CSE). |
| Upload limits | User-entered maximum file count, per-file bytes, combined bytes and recognized signature family. File extension mismatch is separately reported, not used as the format decision. | Same selection limits as manifest. 1 KB = 1,000 bytes. Does not confirm decodability or portal acceptance. |
| Portable encrypted backup | Explicit chosen files are packaged into a bounded stored ZIP, flat safe names, CRC and byte/name verification, then encrypted via existing CSE AES-256-GCM PBKDF2-SHA-256. Restore authenticates and re-verifies the exact supported ZIP framing/CRC before offering the ZIP download. | 20 nonempty files, 30 MiB source total; no original folder tree, metadata cleaning, persistent vault or auto-collection. A recovered ZIP contains original private plaintext. |
| Security dashboard | Static exact release/vendor inventory, dated existing dependency audit snapshots, and user-provided expected SHA-256 versus selected release bytes. | Same per-file hashing limit. Obtain expected hash independently from a trusted source. No live advisory, software/device vulnerability, signature or antivirus scan. |

## Privacy and threat model

- Neutral file IDs by default; optional sanitized basename-only names are included in manifest JSON only if explicitly selected. The report contains sizes and hashes that can identify known files, so treat a manifest as potentially sensitive. Folder audit and upload check reports omit names and paths. Only categories are returned, not metadata values or visible document text. Category detection can miss private information.
- Backups are explicit portable .cse files, not automatic or persistent browser vaults. The ZIP is created in memory and is not downloaded in plaintext during backup creation. The restore action explicitly offers the authenticated ZIP after review. The optional sanitized file-name bases live inside the encrypted archive; default names are numbered with sanitized extensions. The original files are not modified, scrubbed or made safe. No password recovery exists. Share passwords separately, keep passwords strong and do not reveal them here.
- Worker cancellation and session clear invalidate results, revoke download URLs and clear file input references; pagehide and persisted pageshow reset private state. JavaScript clearing cannot guarantee OS/browser memory erasure or deletion of downloads.
- No external URLs are opened and no uploads performed. Static Content Security Policy forbids fetch connections and remote scripts. SHA-256 uses vendored, exact @noble/hashes 2.0.1 MIT code (registry lock, script-disabled install, source hashes and dated npm audit in docs/vendor/integrity), not fake WebCrypto streaming. Npm audit zero reported known advisories as of 28 Dec 2026 is not a current or full audit.

## Verification

- node --test tests/integrity.test.mjs: 6 tests passed: SHA-256 external comparison on 2+ MiB binary and zero bytes; name privacy, duplicates and mismatch; bounded category audit and prefix-vs-extension; upload limits; CSE backup round trip plus wrong password and tampered bytes; release checksum match/mismatch.
- python tests/integrity_browser.py with local Chromium: real UI offline after asset load, manifest generation/verification/reordered files, GPS category audit/no names, upload format mismatch, CSE encrypt/restore and wrong-password rejection, Python ZIP reader CRC and exact source bytes, release checksum match/mismatch, stale outputs invalidated on edits, pagehide/persisted pageshow reset, and 390 px responsive check passed. Network log contained no HTTP(S) requests during offline processing; no uncaught page errors.
