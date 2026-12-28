# CleanShare file-security workspace

## Scope and limits

The File security workspace accepts one local file at a time, up to 32 MiB plus the maximum version-1 envelope overhead. The file is never sent to the server. The page runs with the existing `connect-src 'none'` policy, uses no upload endpoint, analytics, remote crypto service, localStorage, IndexedDB, or service-worker file cache. Existing downloaded files are not deleted by clearing the app. JavaScript/OS/browser copies cannot be reliably securely erased; best-effort zeroing is applied to temporary byte arrays, but browser memory, OS paging, browser/password-manager behavior and user-managed storage are outside the app's guarantee.

### Integrity and signature hints

- SHA-256 covers the entire selected byte sequence, calculated using Web Crypto; the comparison checks an independently supplied 64-hex-character digest. A matching digest is not a signature and means nothing about trust unless the expected digest came from an independent trusted source.
- The first 4,096 bytes are used for recognizable signatures: JPEG, PNG, GIF, BMP, TIFF, WebP, PDF, ZIP, GZIP, 7-Zip, RAR, OLE, WAVE, AVI, Ogg, FLAC, ELF, PE/MZ, and CleanShare envelopes. The comparison uses the final extension, not the browser-provided MIME. ZIP-family Office/ODF files or other ZIP containers are only **compatible family** hints, not confirmation of their actual subtype. Unknown signatures are reported as unconfirmed; text and many other file formats do not have a definitive leading magic.
- JPEG/PNG full input preflight reuses the existing parser (20 MiB, 16 MP, supported static encoding only) and metadata-category/origin-hint logic; pixels are not decoded. PDF preflight uses the existing bounded 12 MiB byte scanner (no PDF viewer activation). It may flag possible active content, signatures, metadata and other markers, not verify structure or cryptographic signatures. CSE preflight validates framing but authenticates no ciphertext until successful password decrypt. All remaining file types use a prefix-only check, not full validation.
- Metadata values and source hashes are not automatically included in receipts. Image-origin hints and possible Content Credentials containers are **unverified**; camera/software/source markers can be edited, removed or reproduced. No C2PA credential chain, signing certificate, publisher signature, real-vs-AI, antivirus, malware scan, or content safety determination is performed.
- Checklist receipts are unsigned, editable JSON and contain the user's explicit confirmations, category-level observations, limited preflight statuses and optional SHA-256 only when opted in. They omit the filename and raw metadata; a digest can itself identify a file. They are not a security certificate.

### Authenticated encrypted envelope (.cse, version 1)

Use a long, unique randomly generated password or passphrase. Encryption enforces at least 12 Unicode code points and a maximum of 256 UTF-8 bytes; that minimum alone is not a strength guarantee. Passwords are case-sensitive and use exact UTF-8 (no trimming/normalization). Attackers holding an encrypted file can attempt offline password guesses. If a password is forgotten there is no recovery method. A future network-free reader can implement this fixed format.

All integer fields are big-endian. Fixed 48-byte header:

| Offset | Bytes | Field |
|---|---:|---|
| 0 | 8 | ASCII CSENC01 + NUL |
| 8 | 1 | version = 1 |
| 9 | 1 | KDF = 1 (PBKDF2-HMAC-SHA-256) |
| 10 | 1 | cipher = 1 (AES-256-GCM) |
| 11 | 1 | reserved flags = 0 |
| 12 | 4 | iterations = 600,000, exact |
| 16 | 4 | plaintext payload byte length |
| 20 | 16 | fresh cryptographic random salt |
| 36 | 12 | fresh cryptographic random IV |

Plaintext is a two-byte big-endian filename length, 1–180 ASCII bytes of sanitized filename, and up to 32 MiB original bytes. The filename sanitizer removes path components and neutralizes controls, bidi marks, Windows reserved device names, leading/trailing dots, and unsupported characters. This name is encrypted but intentionally not used directly to name a decrypted download; it is shown only after authentication succeeds. In v0.5.1, authenticated JPEG/PNG plaintext that passes bounded existing image-container preflight receives a generic `cleanshare-unlocked.jpg` or `cleanshare-unlocked.png` name. Other types, malformed or oversized images still use generic `cleanshare-decrypted.bin`. No plaintext is rendered or opened automatically. Rename on purpose only for trusted content. This is not an antivirus check.

Web Crypto derives a non-extractable AES-256 key with PBKDF2, using a fresh random 128-bit salt and the fixed iteration count for each encryption. A 96-bit random IV and the entire 48-byte header as additional authenticated data protect the plaintext and header; the encrypted payload is followed by the full 128-bit GCM authentication tag. The envelope exposes its format, version, length, salt and IV, but does not reveal the sanitized filename or original bytes. Header length, version, algorithm IDs, reserved fields, exact cost, payload length and overall size are all checked before any password derivation. The reader rejects unknown versions and trailing/truncated data. No unauthenticated plaintext is exported. Wrong passwords and modified ciphertext/salt/IV produce a generic authentication failure. The app is not independently audited; a browser/OS or compromised hosting origin can undermine it, and no claim of absolute security is made.

### Velvet Transfer

A hard-coded user-clicked external link opens Velvet Transfer in a new tab, with `noopener noreferrer`. No file, hash, password or app state is automatically sent, and the local app does not embed the other site. Users decide which downloaded file to select on the separate site. Direct peer connection may fail due to network restrictions. Sensitive files can be encrypted first; share the password separately through a trusted channel.

## Tests

- `node --test tests/security-tools.test.mjs`: known SHA-256 vector; extension and signature distinctions; metadata-only exposure categories and bounded malformed preflight; safe filenames; random encrypted outputs and byte-exact authenticated recovery; wrong password, altered salt/ciphertext, unsupported version/KDF/cost, truncation/trailing bytes, oversize and short password; explicit digest opt-in for receipt.
- `CHROMIUM_PATH=/path/to/chromium python tests/security_tools_browser.py`: run against real local server route (port 8784), then set offline. Compare calculated JPEG hash independently with Python hashlib; metadata and spoofed filename; save receipt and inspect JSON; encrypt >1 MiB file and download .cse; wrong password rejection; correctly decrypt and compare bytes; tampered ciphertext rejection; clear during crypto (no stale output); zero HTTP requests after loading static assets; mobile main workspace fits. Local Chromium headless test, not a Windows/Brave installation test or third-party security audit.

## v0.5.1 simple sharing
The same envelope and cryptography are retained, so existing CSE v1 files remain compatible. Select Lock a file, enter and repeat a strong password, click Lock file and download the locked copy. Share the CSE and password separately. The recipient needs a compatible app; the locked file does not open in a regular photo viewer. CSE magic is recognized automatically and changes the screen to Unlock; malformed envelope framing blocks the action before any password derivation. The SHA-256 comparison is optional and collapsed by default. Strong password, authenticated ciphertext, no automatic content execution.
