# Feature mapping — consolidated release v0.5.0

The 38 proposed ideas are grouped without duplicate tools. "Limited" means an honest narrower implementation, not a claim of full industry capability.

| Proposal | Workspace | Delivered behavior |
|---|---|---|
| 1 Application form assistant | Image tools | Output format/bytes/pixel bounds measured; no portal claim |
| 2 PDF compressor | PDF tools | Bounded raster search; exact maximum when achievable; preview |
| 3 PDF page toolkit | PDF tools | Merge, split, reorder, rotate, remove |
| 4 Image resize/convert | Image tools | JPEG/PNG in; JPEG/PNG/WebP out; aspect/dimensions |
| 5 Private document scanner | Image + PDF tools | Manual straighten/contrast/crop, combined PDF; automatic perspective deferred |
| 6 Before-after privacy report | Cleaners | Categories, coverage/status and verified output receipt |
| 7 PDF to images | PDF tools | Rendered PNG/JPEG |
| 8 OCR | Document tools | English/Hindi image/PDF raster text extraction |
| 9 Photo/signature maker | Image tools | Exact crop dimensions and A4 repeated photo sheet; no biometric/portal judgment |
| 10 Bulk compression | Image tools | Bounded ZIP batch |
| 11 PDF watermark | PDF tools | Visible raster overlay |
| 12 Integrity checker | File security | SHA-256 generation/comparison |
| 13 QR toolkit | Document tools | Generate bounded ASCII, decode one located QR; no auto navigation |
| 14 Offline app | Local launcher | All bundled resources, no internet required; browser PWA deferred |
| 15 File comparison | Image tools + PDF comparison | Thresholded same-dimension image map; corresponding rendered PDF pages, not semantics |
| 16 Searchable PDF | Deferred | OCR separately available; searchable layer needs separate security review |
| 17 Encryption | File security | Authenticated password-encrypted envelope, local decryption |
| 18 Smart privacy checklist | Cleaners + File security | OCR categories, manual review and category-only receipt |
| 19 Authenticity evidence | Cleaners + File security | Editable metadata hints only; cryptographic C2PA/signature validation deferred |
| 20 Velvet Transfer | File security | Explicit handoff link; no automatic upload |
| 21 Batch privacy cleaning | Image cleaner | One-by-one review in bounded queue |
| 22 Reusable settings | Image tools, PDF tools, Workflows | Validated JSON settings only; no embedded private text, filenames or documents |
| 23 Photo quality | Image tools | Resolution/brightness/contrast/edge heuristics; not quality certification |
| 24 Screenshot privacy | Cleaners | OCR credential/IPv4/token/email/identity hints; manual review |
| 25 File extension checker | File security | Byte signature vs extension and basic file checks; not antivirus |
| 26 Page size | PDF tools | A4/A3/Letter/custom, fit without stretching |
| 27 Collage/contact sheet | Image tools | A4 tiled/repeated photo sheet, PNG/PDF output |
| 28 Duplicate detection | Image tools | SHA-256 exact duplicates and visual similarity heuristic |
| 29 Redaction templates | Image cleaner | Geometry-only JSON import/export for similarly shaped images |
| 30 Removal report | Cleaners | Verification receipt and unresolved risk categories; not formal certificate |
| 31 File package | Workflows | Name final supported files and create verified ZIP; original selected bytes retained |
| 32 Form filler | PDF tools | Visible text/checkmark/drawn mark; original interactive features not preserved |
| 33 Office inspector | Document tools | Bounded DOCX/XLSX privacy categories only |
| 34 CSV cleaner | Document tools | Selected columns, formula prefix hardening |
| 35 Document organization | PDF tools | Nearly-white suggestions, manual trim/deskew; no automatic deletion |
| 36 Print preparation | PDF tools | 2-up/4-up/booklet raster layouts |
| 37 Rename assistant | Workflows | Safe numbered filenames, one-file rename or ZIP |
| 38 Workflow builder | Workflows + Image tools | Reusable ordered guided steps; integrated image processing; autonomous cross-page transfer deferred |

## Release limits
Do not advertise the deferred items as working. No antivirus, industry certification, guaranteed AI origin classification, legal signature validation, or guaranteed portal acceptance. Public deployment and physical Windows/Brave validation remain separate.
