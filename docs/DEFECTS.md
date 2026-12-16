# Defect log
| ID | Found by | Defect | Status |
|---|---|---|---|
| D1 | `npm test` | `node --test test/` treated the folder as a module (MODULE_NOT_FOUND) | Fixed – glob `test/*.test.js` |
| D2 | test run (26/27) | Security scan matched the word "innerHTML" inside a code comment (false positive) | Fixed – test ignores comments |
| D3 | screenshot review | Overview counts showed "0 Open" while a filter was active – read as wrong totals | Fixed – heading states counts follow current filters |
| D4 | screenshot review | Priority badge stretched across the card | Fixed – `justify-self:start` |
| D5 | browser harness | `EvalError` (CSP blocks `eval`) from Playwright `wait_for_function` | Harness fixed (locator waits); CSP kept |
## Open defects / next actions
- Cookie lacks `Secure` (local HTTP only) – set it when serving over HTTPS.
- Login throttle and sessions are per-process; expired sessions are not purged.
- `LIKE` search treats `%` and `_` as wildcards.
- Compatibility verified on the browsers in `evidence/ui/compat-run.txt` only; no screen-reader run yet.
- No CSRF token (mitigated by `SameSite=Strict` + JSON-only content type).
