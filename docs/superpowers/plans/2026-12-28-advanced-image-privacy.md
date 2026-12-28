# Advanced image privacy implementation plan

> Execute with test-driven development and verify full suite.

Goal: safe inspect, redact, verify and process batches sequentially.
Architecture: preserve static browser and processor worker; separate optional offline OCR worker; bounded geometry-only findings and independent pixel checks.
Spec: ../specs/2026-12-28-advanced-image-privacy.md

- [ ] Add pure risk scanner/classifier and coverage evaluator; test synthetic multiword secrets, union coverage, partial coverage, crop, limits, no raw values in receipt.
- [ ] Add bounded queue and regression tests for limits and advancement, one image at a time.
- [ ] Integrate OCR only after package provenance/audit and no-network initialization validated; no cloud API. Fail visibly if unavailable.
- [ ] Integrate UI risk panel, review and downloads. Prevent stale output/receipt and stale scans after edits or new files. Add browser tests using synthetic files.
- [ ] Expand deterministic mutation corpus to 10,000, run browser regression and offline/no-network tests. Document actual limitations and package Windows ZIP.
