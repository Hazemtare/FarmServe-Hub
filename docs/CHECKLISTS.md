# Accessibility & security checks (see test/client.test.js, test/api.test.js)
- [x] `lang`, viewport, one `<h1>`, skip link, `<main>`, polite live region
- [x] Every form control has a `<label for>`; errors tied by `aria-describedby`, `aria-invalid`, focus moves to first invalid field
- [x] Keyboard: list items are `<button>`s; visible `:focus-visible` outline; 44px touch targets
- [x] 375px and 1280px layouts, no horizontal overflow (evidence/ui/e2e-run.txt)
- [ ] Manual screen-reader pass (NVDA/VoiceOver) – TODO
- Threats → controls → tests: SQLi → parameterised SQL (SEC injection) · XSS → `textContent` + CSP (SEC XSS, client scan) · broken access control → role + owner checks (SEC authz) · brute force → throttle (SEC login throttle) · credential theft → scrypt hashes, HttpOnly/SameSite cookie · path traversal → normalised static root · oversized/malformed input → 413/400/415
