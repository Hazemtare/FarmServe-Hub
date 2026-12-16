#!/usr/bin/env bash
# HTTP contract transcript. Usage: server on :3100, then `bash evidence/http/contract.sh`
B=http://127.0.0.1:3100; J='Content-Type: application/json'; C=/tmp/fs-cookie
run() { echo; echo "\$ $*"; "$@"; echo; }
echo "== J2 without a session"; curl -si -X POST $B/api/requests -H "$J" -d '{}' | sed -n '1p;$p'
echo "== login (note HttpOnly/SameSite cookie)"; curl -si -c $C -X POST $B/api/login -H "$J" -d '{"username":"farmer2","password":"farmer456"}' | grep -iE "^HTTP|set-cookie|content-security|x-frame"
echo "== J2 invalid -> 422"; curl -si -b $C -X POST $B/api/requests -H "$J" -d '{"field":"S","category":"bad","priority":"low","description":"short","contact":"x"}' | sed -n '1p;$p'
echo "== J2 valid -> 201 + Location"; curl -si -b $C -X POST $B/api/requests -H "$J" -d '{"field":"HTTP Plot","category":"irrigation","priority":"normal","description":"Valve 3 does not close fully.","contact":"a@b.co"}' | grep -iE "^HTTP|^location|^\{"
echo "== farmer PATCH on OWN request -> 403"; curl -si -b $C -X PATCH $B/api/requests/10 -H "$J" -d '{"status":"assigned"}' | sed -n '1p;$p'
echo "== farmer reads/patches ANOTHER farmer request -> 404 (existence hidden)"; curl -si -b $C $B/api/requests/1 | sed -n '1p;$p'
echo "== technician skips workflow step -> 409"; curl -si -c /tmp/fs-tech -X POST $B/api/login -H "$J" -d '{"username":"tech1","password":"tech123"}' >/dev/null
curl -si -b /tmp/fs-tech -X PATCH $B/api/requests/1 -H "$J" -d '{"status":"resolved","resolution":"Trying to skip steps."}' | sed -n '1p;$p'
echo "== wrong content type -> 415"; curl -si -b $C -X POST $B/api/requests -H 'Content-Type: text/plain' -d 'x' | sed -n '1p;$p'
echo "== SQL injection in search -> 200, 0 rows"; curl -s -b /tmp/fs-tech -G $B/api/requests --data-urlencode "q=' OR '1'='1"; echo
