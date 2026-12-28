# CleanShare v0.6.0 — Velvet privacy toolkit

A free, offline-capable local web application. The new release groups related features into workspaces so you do not need separate websites for each task. No account, uploaded files, paid APIs, database, telemetry or cloud storage is required.

## Website

[Open CleanShare](https://cleanshare-cpu.pages.dev/). The downloadable source also runs locally using the launcher.

## Start on Windows

1. Extract `CleanShare_v0.6.0_Velvet_Toolkit.zip` into a new folder. Keep the complete `CleanShare` directory.
2. Double-click **START_CLEANSHARE.cmd**. Python 3 must be installed; it does not install dependencies.
3. The launcher starts the **new** web server before opening your browser. If port 8765 is occupied, it selects an unused loopback port. Check the version badge **v0.6.0** and the exact address in the terminal. Do not reuse an older saved browser URL.
4. Keep that terminal open. Its address is printed, normally http://127.0.0.1:8765/. Ctrl+C closes only this copy. The local package works without internet.
5. Choose the relevant workspace in the navigation bar. Clear a session when finished. Original files are never overwritten.

On Linux/macOS or from VS Code: `python3 serve.py --launch` (Windows: `py -3 serve.py --launch`). The server binds to 127.0.0.1 only. No global runtime or browser settings are changed.

## New in v0.6.0

A unified wine-red dashboard with 16 distinct workspaces, search and category filters. Start with the home page, then choose the task you need. Related tools are grouped together; the original image cleaner is now at `/image-cleaner.html`.

- **Image tools:** explicit clipboard paste, measured JPEG/PNG/WebP recommendations, four-corner perspective correction and scan cleanup.
- **PDF extras:** exact rendered duplicate suggestions, original text-layer inspection (may expose hidden source text), reviewed pixel-only searchable OCR with approximate English/ASCII placement, bookmarks and editable blank text/checkbox forms.
- **Document and text tools:** redact selected text patterns, compare text, inspect pasted CSV and visible XLSX values, manual structured-data export, inert email/link indicators and password-protected text.
- **File security:** standard AES-256 password-protected PDF from reviewed images or an ordinary PDF; AES-encrypted ZIP with separate standard-compatible password entry; random password/passphrase generator. ZIP filenames and sizes remain visible; use authenticated .cse to conceal original filenames.
- **Integrity:** incremental SHA-256 manifests, folder/size checks, encrypted backup and release integrity verification.
- **Media:** reconstruct WAV audio, mute chosen ranges, and locally render short silent WebM clips with manual opaque covers.
- **Workflows:** package a reviewed public PNG and separate locked original; import privacy receipts and export readable PDF reports. Imported reports are not independent security verdicts.

## Workspaces

- **Image cleaner:** inspect JPEG/PNG metadata/structural indicators, optional English/Hindi OCR + QR privacy suggestions, permanently cover/crop visible details, re-scan, verify lossless reconstructed PNG and export a privacy receipt. Developer screenshot hints include credential labels/token patterns and IPv4. Reusable mask geometry settings require similar aspect ratio and manual review. Batch review remains per image.
- **PDF cleaner:** prepare local PDF.js parser, inspect indicators, review and redact each page, verify raster-only rebuilt PDF and receipt.
- **Image tools:** resize/crop, JPEG/PNG/WebP output, exact maximum byte targets (10/50/100/200/500 KB or custom), batch ZIP output, image-to-PDF, photo/signature form requirements checker, heuristic photo quality & duplicate hints, manual scan rotation and contrast, A4 photo sheets/collages, visual same-size image comparison, reusable settings import/export.
- **PDF tools:** merge selected files, reorder/rotate/remove pages, split, export PNG/JPEG, measured target-size compression, A4/A3/Letter/custom page sizes, 2-up/4-up/booklet layout, visible watermark/text/check/drawn marks, manual trim/deskew/contrast, nearly-white page suggestions, verified output previews and receipt. Choose **Compare two PDFs visually** for page-by-page rendered comparison and changed-pixel maps. Reusable settings do not include watermark or private written text.
- **Document tools:** local English/Hindi OCR from image/PDF raster, generate or decode QR (bounded printable ASCII generation; no automatic link opening), Office DOCX/XLSX privacy indicators (comments/metadata/tracked changes/hidden worksheets/formula or macro indicators, not a full Office parser or document cleaner), selected-column CSV export with formula hardening.
- **File security:** simplified Lock / Unlock file controls; use a password to create a portable .cse file and share it. The receiver opens compatible CleanShare, selects the .cse, enters the same password and downloads the original bytes. Supported structurally valid JPEG/PNG restore with a safe correct extension; other files use a neutral .bin and show the authenticated original name, to rename deliberately if trusted. The optional advanced panel retains SHA-256, signature/extension and privacy review. Velvet Transfer link requires explicit user selection and transfer. No password, file or hash automatically sent.
- **Lock photo as PDF:** open File security → Lock photo as PDF → select JPEG/PNG → review → create and repeat a 12–80 printable English-keyboard password → Lock photo as PDF → download the protected PDF. Recipient opens in a compatible standard PDF viewer and enters the same password, no CleanShare installation needed. Standard AES-256 revision 6 opening password, independently verified before download. Original image bytes are not preserved (photo is a reconstructed raster PDF); .cse remains the authenticated whole-file option. Test the included synthetic examples/CleanShare_Password_Protected_Demo.pdf with demo-only password `CleanShare-demo-2026!`.
- **Workflows:** reusable, editable task checklists and application document packages. Name final JPEG/PNG/PDF files, verify a safe flat ZIP, or download a renamed file. Settings are exported/imported locally, not a cloud database. The guided workflow opens individual tools; it does not silently pass files between tools. Image tools combine resize/crop/compression/verification in one processing job.

A maximum file size is a ceiling, not an exact byte count. 1 KB = 1,000 bytes in size-target fields; MiB limits use binary units. Very small target sizes can significantly degrade readability or fail; inspect final previews. The form checker verifies only entered byte/format/pixel limits, not portal acceptance.

## Security limits

- Source JPEG/PNG validation is bounded (single frame, 20 MiB, 16 MP desktop/8 MP mobile); image utility outputs may include verified WebP when encoding supported. PDF limits vary by tool (12 MiB/source, up to 12 aggregate pages in toolbox, per-page/document pixel budgets). Office/CSV, QR and encryption have their own documented bounds. Unsupported or malformed data may be rejected; review all selected outputs.
- No actual virus scanner. Structural checks and reconstruction reduce selected risks, but do not prove that files are malware-free or anonymous. Plain file renaming/ZIP packaging and encryption do NOT sanitize the encapsulated file.
- Rebuilt PDFs are image-only; original text layer, links, forms, annotations, cryptographic signatures and metadata are not copied. Visible content can be altered by rendering. Drawn marks are **not** cryptographic signatures. The separate PDF extras workspace can generate a reviewed searchable OCR layer from visible pixels, or author blank form fields. Cryptographic signatures, C2PA verification and PDF/A or PDF/UA certification are not included. AI-origin metadata is advisory; real-vs-AI detection is not reliable and the main app has no pixel classifier.
- Password encryption protects content when a strong password is used. It is a CleanShare-specific envelope, not an encrypted PDF. Keep your password; there is no recovery mechanism. Decrypted files retain original content and must be treated as untrusted if the original was untrusted.
- The ZIP can be used locally without internet; the static site can also be hosted with its bundled security headers. No PWA installation or backend is required. Web workers are not operating-system sandboxes. Strict CSP blocks file network requests, but browser/OS/host/extensions remain part of the trust boundary. Do not disable device security.
- Actual Windows and Brave/mobile hardware not yet independently tested. See docs/FEATURES_V0.5.md, docs/SECURITY_TOOLS.md, docs/TEST_REPORT.md, docs/SECURITY_RESEARCH.md, SECURITY.md and vendor inventory for details. Release is a tested local toolkit, not a certification.

## Deliberately deferred

HEIC/AVIF input, automatic face/plate/background removal, translation, Word-to-PDF, barcode and large encrypted QR payloads, PDF/A certification, antivirus integrations, browser extensions, desktop shell integration and automated cross-app transfers are not represented as implemented. AI-origin hints are not proof of whether an image is generated or real. See the security documentation for supported formats, limits and test evidence.

## Developer tests

Node 22+: `npm test` (no npm install required). Launcher: `python -m unittest discover -s tests -p launcher_test.py`. Browser tests require compatible Chromium and test-only Playwright/Pillow/PyMuPDF/pypdf, with `CHROMIUM_PATH` set; see individual files in tests/. Test fixtures are synthetic. No source uploads or external paid services.
