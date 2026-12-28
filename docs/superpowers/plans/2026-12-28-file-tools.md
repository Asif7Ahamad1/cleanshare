# File tools implementation plan
Spec: ../specs/2026-12-28-file-tools-design.md
1. Test target KB validation, aspect-preserving resize, PDF page sizing and actual bounded encode search. Implement pure helpers.
2. Add dedicated worker using existing preflight and PDF pack/verify; output canonical JPEG via existing JPEG metadata stripping, verify type, dimensions, size and decode. Bound attempts and memory.
3. Add responsive integrated Tools page with preview, reorder, review, target presets, exact output size and clear/cancel. Add nav/launcher routes and preserve CSP.
4. Exercise UI in Chromium with real files, offline, independent JPEG/PDF inspection, invalid input, repeated job reset, mobile width. Run all existing unit/browser suites; document test limitations and package v0.4.0.
