# CleanShare Image MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Verify local sanitized image copies without uploading originals.

**Architecture:** Single static site; native ES modules (no third-party runtime dependencies) and one dedicated worker. Strict preflight followed by canonical image decode, manual pixel edits, fresh PNG encode, independent verification and separate download.

**Tech Stack:** Native browser File/Blob/Canvas/Worker, Node test runner, Python Pillow fixtures, Playwright real browser. Static Cloudflare Pages.

**Spec:** docs/superpowers/specs/2026-12-28-cleanshare-design.md

## Global constraints
- No application API/network data requests or persistent personal storage. HTTPS or localhost, separate origin, strict CSP on app and worker.
- 20 MiB encoded file, 16 MP desktop/8 MP mobile, 8192 edge, 64 MiB output, one task; no automatic downsize or source download.
- Baseline/progressive single JPEG and static PNG; reject APNG, ambiguous/trailing content and unsupported file types. Output fresh opaque PNG; unsupported PDF/OCR explicitly deferred.
- Never imply security certification; metadata category detection best-effort; user explicitly reviews visible content.

## Review focus
- Huge declared image and corrupt chunk length must reject before decode (T1).
- Extra frames/trailing bytes must not be silently accepted (T1).
- EXIF orientation and drag/crop geometry must agree (T2,T3).
- Redaction must overwrite pixels, not create reversible layers (T3).
- A stale result cannot be exported after editing/clearing; file processing remains offline (T3).

## Task 1: preflight and verifier
- [x] Create synthetic PNG/JPEG fixtures and tests of `inspect(bytes, maxPixels)` and `verifyCleanPng(bytes,w,h)`; invalid signature, CRC, APNG, truncation, huge size, trailing payload, JPEG multi-image and extra bytes, metadata categories; run failing test.
- [x] Implement `public/assets/preflight.mjs`, CRC utility, independent strict PNG verifier. Run `node --test tests/core.test.mjs`.

## Task 2: geometry
- [x] Tests of `rectFromPoints` and `normalizeRect`: clip outward, crop intersection, reject invalid/empty coordinates. Run red.
- [x] Implement `geometry.mjs`; run green.

## Task 3: worker and UI
- [x] Write browser E2E test: metadata PNG select, redaction and crop, offline export and output pixel check; reject invalid, clear resets previous result. Run red.
- [x] Implement `processor.mjs`, `app.mjs`, `index.html`, `style.css`, `public/_headers`, local static test server with same CSP. Worker normalizes orientation, composites opaque, clips masks/crop; exports sanitized PNG and independently re-decodes/compares rendered pixels row blocks. Worker timeout/cancel. App input and output safe names, no original file in DOM. Run browser E2E and full tests.

## Task 4: review and package
- [ ] Inspect actual app and worker response headers, source for network/persistence, export bytes with an independent decoder, fuzz parser. Document exact results and remaining limitations; package ZIP and deployment-ready static folder. Only deploy public after tests and authorized no-cost hosting access.
