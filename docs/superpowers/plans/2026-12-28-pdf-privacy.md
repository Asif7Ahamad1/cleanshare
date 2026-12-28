# PDF privacy implementation
1. Tests for envelope, limits, strict image-only PDF writer/verifier, tampering and risk clues; confirm red then green. 
2. Audit and vendor current PDF.js display/worker and in-memory font/CMap assets. Avoid sandbox code, remote fetching and script execution.
3. Add separate responsive PDF workspace with prepare, file inspection, page review, masks and smart scan, verified generation and receipt. Preserve existing image workspace.
4. Independent browser test with synthetic active-content/hidden-object canaries, output parsed using pypdf and rendered using fitz; test masks, all-page review gate, clear/session, no HTTP after preparation, refusal and regression.
5. Add advisory authenticity panel for source metadata clues; verify AI and camera indicators, unknown and misleading contrived cases. Do not claim definitive detection.
6. Verify all tests; document exact limitations and deliver ZIP. Public deployment separately authorized.
