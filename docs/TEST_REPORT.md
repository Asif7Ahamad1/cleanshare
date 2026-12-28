# CleanShare v0.6.0 test evidence

- Final Node suite: 130 passed, 0 failed; launcher tests: 2 passed.
- Integrated Chromium test: dashboard search/categories, verified two-version ZIP, privacy report PDF, offline no-network checks, and all 17 routes at a 390-pixel mobile viewport passed.
- Independent scoped Chromium workflows covered images, document/text inputs, PDF extras including OCR and blank forms, protected PDF and ZIP, integrity/backup and media.
- Independent Python PDF/ZIP readers and FFmpeg verified outputs in relevant suites. Network-disabled tests exercised local processing; no real personal files used.
- The tests cover synthetic fixtures and documented bounds, not every possible file, physical mobile or Windows browser, or a formal security audit. Inspect output manually and keep browser/device updated.

## Previous test history

# CleanShare v0.5.2 protected photo PDF

92/92 complete Node unit tests and 2/2 launcher tests passed. New browser tests: JPEG and PNG processed entirely offline. Output parsed independently by pypdf and PyMuPDF; actual /V 5 /R 6 /AESV3 /Length 256 checked; both reject missing and wrong password, both open with correct password. Independent browser PDF.js pre-download verification also rejects missing and wrong passwords and verifies correct-password rendering against a reconstructed preview. Actual 1600×1000 synthetic example created (40,913 bytes); 12 MP source was bounded to 2309×1732 (25,314-byte protected PDF), opened with correct password. Malformed animated input, stale output and password mismatch rejected; emulated mobile width passed. Exact package lock audit reported zero known advisories; see docs/vendor/protected-pdf. Other releases’ verification below remains historical. Physical Windows/Brave/other reader support not yet individually verified.

# CleanShare v0.5.1 Lock / Unlock update

90/90 complete Node unit tests and 2/2 launcher tests passed. The original File security browser suite passed with advanced inspection intentionally opened. Additional real Chromium flow tested JPEG and PNG in separate sender and receiver browser contexts, with correct original bytes and usable generic image extensions; wrong passwords rejected, CSE auto-detection, offline/no HTTP, mobile width and clear session. Existing version-1 crypto unchanged. Other v0.5.0 verification and its extended PDF-preparation limitation below remain historical; no claim every prior browser suite was rerun in v0.5.1.

# CleanShare v0.5.0 verification report
December 28, 2026 — controlled Linux Chrome for Testing Headless 151.0.7922.34, desktop and emulated mobile. Not a third-party security certification.

## Automated checks
- 88/88 Node unit tests passed across the complete suite: preflight/mutation corpus, redaction geometry, OCR privacy classification, canonical PNG/JPEG, PDF verification, new image conversion/size and form bounds, print/compare helpers, ZIP verification, Office archive/CSV/QR, authenticated encryption/tampering, workflow/preset and mask templates.
- 2/2 Python launcher tests passed. Separately ran actual previous v0.4.0 ZIP on a loopback port, then launched v0.5.0 with that port occupied. New release bound a different free port, served version.json and its tools route, and the old version stayed running. No unrelated process terminated. Windows exclusive binding is implemented, but physical Windows testing remains outstanding.
- Independent read-only code review found no P0/P1 issues in reviewed modules, not a guarantee of no bugs. Actionable findings fixed: pagehide/persisted-page clearing, stale encrypted outputs after invalid drop, original PDF orientation, invalid off-page marks, hidden preview cleanup and honest limited preflight wording.

## Browser checks for new tools
1. Image suite: JPEG/PNG/WebP output, actual output byte caps, crop/resize, upload-limit pass/fail, batch ZIP (Python zipfile), exact and visual duplicate hints, quality/scan signs, A4 PNG/PDF sheets, rendered comparison (10,000 of 150,000 pixels changed), no HTTP after prep, persisted page reset.
2. PDF toolbox: merge/order/rotate/remove, compression under target on a noisy scan (38,877 bytes vs 50,000), orientation, page size/2-up, watermark, contrast/deskew, text/check/drawn marks, split PDFs, independently read JPEG/PNG/PDF outputs, stale-output invalidation, encrypted PDF rejection, no HTTP after parser preparation.
3. Documents: actual English/Hindi OCR and PDF raster OCR, metadata-stripped QR PNG with verified readback, Office categories-only receipt and real DOCX/XLSX structure smoke inspection, selected CSV columns/formula hardening, no HTTP after preparation.
4. Documents lifecycle: simulated persisted history restore cleared OCR/QR text, CSV/Office refs and restarted a fresh worker.
5. File security: SHA-256 match, spoofed extension, privacy receipt, >1 MiB authenticated file encryption/decryption byte-for-byte, wrong password/tamper rejection, invalid drop/clear/history restore, no HTTP for processing, mobile layout.
6. PDF comparison: rendered corresponding page changes, mismatched dimensions and extra pages, independent Pillow map readback, no filename in report, malformed refusal/output invalidation, no HTTP after prep.
7. Guided workflow + packager: export/import settings, malicious custom URL rejected, consistent names, verified ZIP independently extracted by Python, byte-wise equality, renamed single file, review gating, stale ZIP invalidation, offline/mobile.
8. Mask templates: geometry-only export/import, mismatch layout refusal, independently verified opaque black pixels, no HTTP.
9. Unified navigation + settings: all eight routes returned correct security header + visible version and seven workspace links; responsive 390px emulated width, reusable settings actual export/import for both tools, cross-tool mismatch refused.

Each standalone browser workflow exercised real browser file selection and downloaded output. The integrated navigation run verified all final routes.

## Existing-tool regression checks
Five existing browser suites passed: image cleaner E2E, image format matrix, file tools E2E, PDF cleaner E2E, and advanced image OCR/QR batch/receipt. The sixth PDF matrix passed scanned PDF OCR/QR + output re-scan, rotated and object-stream PDFs, and rejection of encrypted, excessive-page and truncated PDFs. On a later repeated preparation, the engine did not become ready and reported an error; the remaining four rejection cases were not rerun in that session. This failed closed without an output. Reload the page if preparation fails. The v0.4.0 matrix had passed all these cases previously; this does not count as a full v0.5.0 matrix pass. Overall 14 complete browser suites passed and one partial regression suite did not complete. Historical v0.4.0 test results are preserved separately in TEST_REPORT_V0.4.md.

## Not verified
Actual Windows/Brave/Firefox/Safari and physical Android/iOS; statistically validated image AI detection; antivirus; C2PA/digital certificate/signature verification; searchable OCR PDF; production hosting; independent penetration testing. No claims of absolute security. Synthetic test data only.
