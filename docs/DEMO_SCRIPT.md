# Demo script (≈6 min)
1. `npm start`, open the site. Show semantic layout, then resize to phone width (single column, no sideways scroll).
2. **J1** – sign in `farmer1`. Search "North", filter status = Open. Explain: event → state → derived counts → render.
3. **J2** – submit with a 1-letter field name: show server errors + focus moving to the first invalid field. Fix and submit; show `Request #n submitted`.
4. Show the HTTP request in `evidence/http/contract-transcript.txt` (201 + Location) and the stored row (`sqlite`/test assertion).
5. **J3** – sign out, sign in `tech1`. Progress the request; try resolving without a note (422). Try skipping a step via curl (409).
6. Stop the server, restart, reload: data is still there.
7. Security: farmer PATCH → 403, other farmer's request → 404, SQLi search → 0 rows, CSP header.
8. Every member can walk through one full journey: click → `fetch` → route → validation → SQL → response → `reduce` → `render`.
