#!/bin/bash
# Tenant-isolation smoke test.
#
# Run after migrating controllers onto resolveTenantScope. Verifies that data
# owned by one agency is invisible to another, that a spoofed `email` header
# cannot change the acting identity, and that role guards hold.
#
# Requires the local stack (mongo + backend on :3500) and the seeded agencies.
#   ./scripts/checkTenantIsolation.sh
set -u
BASE="${BASE:-http://localhost:3500}"
pass=0; fail=0

check() { # name expected actual
  if [ "$2" = "$3" ]; then printf "  ok    %-52s %s\n" "$1" "$3"; pass=$((pass+1))
  else printf "  FAIL  %-52s expected %s, got %s\n" "$1" "$2" "$3"; fail=$((fail+1)); fi
}

login() { curl -s -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
  -H "Origin: http://$2:3000" -d "{\"email\":\"$1\",\"password\":\"$SEED_PASSWORD\"}" \
  | python3 -c 'import sys,json;print(json.load(sys.stdin).get("accessToken",""))'; }

A=$(login owner1@agency1.com agency1.localhost)
B=$(login owner@acme.com acme.localhost)
[ -z "$A" ] || [ -z "$B" ] && { echo "could not log in — is the stack up and seeded?"; exit 1; }

total() { curl -s "$BASE/lead/get-leads?page=1&limit=5" "$@" \
  | python3 -c 'import sys,json;print(json.load(sys.stdin).get("pagination",{}).get("total","ERR"))' 2>/dev/null || echo ERR; }
code()  { curl -s -o /dev/null -w '%{http_code}' "$@"; }

echo "tenant isolation"
OWN=$(total -H "Authorization: Bearer $A")
check "owner sees own leads (non-zero)" "yes" "$([ "$OWN" != "0" ] && echo yes || echo no)"
check "other agency sees none" "0" "$(total -H "Authorization: Bearer $B")"
check "spoofed email header is ignored" "0" "$(total -H "Authorization: Bearer $B" -H 'email: owner1@agency1.com')"

echo "role guards"
check "agency owner -> super-admin route" "403" "$(code "$BASE/super-admin/agencies" -H "Authorization: Bearer $A")"
check "agency owner -> domain setup"      "403" "$(code -X POST "$BASE/api/domain/setup" -H "Authorization: Bearer $A" -H 'Content-Type: application/json' -d '{"domain":"x.com"}')"
check "anonymous -> super-admin route"    "401" "$(code "$BASE/super-admin/agencies")"
check "owner -> own leads still works"    "200" "$(code "$BASE/lead/get-leads?page=1&limit=5" -H "Authorization: Bearer $A")"

# ── partner tier ────────────────────────────────────────────────────────────
# Skipped unless the demo partner is seeded (node scripts/seedPartner.js).
PT=$(login owner@demopartner.com app.bolcho.ai)
if [ -n "$PT" ]; then
  echo "partner tier"
  OWN=$(curl -s "$BASE/api/partner/clients" -H "Authorization: Bearer $PT" \
    | python3 -c 'import sys,json;c=json.load(sys.stdin).get("clients",[]);print(c[0]["id"] if c else "")' 2>/dev/null)
  check "partner -> super-admin route" "403" "$(code "$BASE/super-admin/agencies" -H "Authorization: Bearer $PT")"
  if [ -n "$OWN" ]; then
    check "partner switches into own client" "200" \
      "$(code -X POST "$BASE/api/partner/switch-client" -H "Authorization: Bearer $PT" -H 'Content-Type: application/json' -d "{\"agencyId\":\"$OWN\"}")"
  fi
  # A workspace this partner does not own must be refused.
  FOREIGN=$(curl -s -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
    -H 'Origin: http://agency1.localhost:3000' -d "{\"email\":\"owner1@agency1.com\",\"password\":\"$SEED_PASSWORD\"}" \
    | python3 -c 'import sys,json;print(json.load(sys.stdin)["user"]["agencyId"])' 2>/dev/null)
  if [ -n "$FOREIGN" ]; then
    check "partner blocked from foreign workspace" "403" \
      "$(code -X POST "$BASE/api/partner/switch-client" -H "Authorization: Bearer $PT" -H 'Content-Type: application/json' -d "{\"agencyId\":\"$FOREIGN\"}")"
  fi
fi

echo
echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
