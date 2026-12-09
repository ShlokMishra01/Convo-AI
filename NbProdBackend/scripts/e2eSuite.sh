BASE=http://localhost:3500
PASS=0; FAIL=0
declare -a RESULTS
t() { # name, expected_substring, actual
  if echo "$3" | grep -q "$2"; then RESULTS+=("PASS|$1|$3"); PASS=$((PASS+1));
  else RESULTS+=("FAIL|$1|expected '$2' got: $3"); FAIL=$((FAIL+1)); fi
}
tok() { curl -s -X POST $BASE/auth/login -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" | node -pe 'try{JSON.parse(require("fs").readFileSync(0)).accessToken||""}catch(e){""}'; }

EMAIL="e2e-$(date +%s)@test.com"
echo "### signup"
R=$(curl -s -X POST $BASE/auth/register -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\",\"password\":\"Password123\",\"firstName\":\"E2E\",\"lastName\":\"Owner\",\"companyName\":\"E2E Co\"}")
t "T01 signup creates workspace" "success\|created\|verif" "$R"

echo "### privilege escalation attempt"
R=$(curl -s -X POST $BASE/auth/register -H 'Content-Type: application/json' -d "{\"email\":\"evil-$(date +%s)@test.com\",\"password\":\"Password123\",\"firstName\":\"E\",\"lastName\":\"V\",\"companyName\":\"X\",\"role\":\"super_admin\"}")
ROLE=$(mongosh bolchocrm_local --quiet --eval 'const u=db.users.find({email:/^evil-/}).sort({_id:-1}).limit(1).toArray()[0]; print(u?u.role:"none")')
t "T02 role from body ignored (no self-made super admin)" "agency_owner\|none" "$ROLE"

: "${SEED_PASSWORD:?Set SEED_PASSWORD to a strong seeded test password}"
O1=$(tok owner1@agency1.com "$SEED_PASSWORD")
t "T03 owner login returns token" "ey" "${O1:0:2}"

echo "### plan limits"
R=$(curl -s $BASE/api/agency/usage -H "Authorization: Bearer $O1")
t "T04 usage reports humanAgents limit" "humanAgents" "$R"
R=$(curl -s -X POST $BASE/api/agency/users -H "Content-Type: application/json" -H "Authorization: Bearer $O1" -d "{\"email\":\"over-limit@agency1.com\",\"password\":\"$SEED_PASSWORD\",\"firstName\":\"Over\",\"lastName\":\"Limit\",\"role\":\"agency_user\",\"costFactor\":4}")
t "T05 free plan refuses 2nd human agent" "allows 1 human agent" "$R"

echo "### leads"
LID=$(curl -s "$BASE/lead/get-leads?limit=1" -H "Authorization: Bearer $O1" | node -pe 'const d=JSON.parse(require("fs").readFileSync(0)); d.leads&&d.leads[0]?d.leads[0]._id:""')
t "T06 lead list returns leads" "^[a-f0-9]" "$LID"
AGENT=$(mongosh bolchocrm_local --quiet --eval 'const u=db.users.findOne({email:"agent-a@agency1.com"}); print(u?u._id.toString():"")')
R=$(curl -s -X POST $BASE/lead/bulk-assign -H "Content-Type: application/json" -H "Authorization: Bearer $O1" -d "{\"leadIds\":[\"$LID\"],\"assignTo\":\"$AGENT\"}")
t "T07 bulk assign to human agent" "assigned to" "$R"
R=$(mongosh bolchocrm_local --quiet --eval "print(String(db.leads.findOne({_id:ObjectId('$LID')}).assignedTo))")
t "T08 assignedTo persisted" "$AGENT" "$R"

echo "### assignee visibility"
A1=$(tok agent-a@agency1.com "$SEED_PASSWORD")
R=$(curl -s "$BASE/lead/get-leads?limit=50" -H "Authorization: Bearer $A1" | node -pe 'const d=JSON.parse(require("fs").readFileSync(0));(d.leads||[]).length')
t "T09 assignee can see the lead assigned to them" "1" "$R"

echo "### bulk update + arithmetic"
R=$(curl -s -X POST $BASE/lead/bulk-update -H "Content-Type: application/json" -H "Authorization: Bearer $O1" -d "{\"leadIds\":[\"$LID\"],\"field\":\"leadStage\",\"operation\":\"set\",\"value\":\"Completed\"}")
t "T10 bulk set on system field" "updated" "$R"
R=$(curl -s -X POST $BASE/lead/bulk-update -H "Content-Type: application/json" -H "Authorization: Bearer $O1" -d "{\"leadIds\":[\"$LID\"],\"field\":\"user\",\"operation\":\"set\",\"value\":\"x\"}")
t "T11 ownership field rejected" "cannot be changed" "$R"
R=$(curl -s -X POST $BASE/lead/bulk-update -H "Content-Type: application/json" -H "Authorization: Bearer $O1" -d "{\"leadIds\":[\"$LID\"],\"field\":\"madeUpField\",\"operation\":\"set\",\"value\":\"x\"}")
t "T12 unknown field rejected" "is not a field" "$R"

echo "### cross-tenant"
O2=$(tok owner2@agency2.com "$SEED_PASSWORD")
M2=$(mongosh bolchocrm_local --quiet --eval 'const a=db.agencies.findOne({name:"Agency 2"}); const u=db.users.findOne({agencyId:a._id}); print(u?u._id.toString():"")')
R=$(curl -s -X POST $BASE/lead/bulk-assign -H "Content-Type: application/json" -H "Authorization: Bearer $O2" -d "{\"leadIds\":[\"$LID\"],\"assignTo\":\"$M2\"}")
t "T13 cross-tenant assign blocked" "No leads found" "$R"
R=$(curl -s -X POST $BASE/lead/bulk-update -H "Content-Type: application/json" -H "Authorization: Bearer $O2" -d "{\"leadIds\":[\"$LID\"],\"field\":\"leadStage\",\"operation\":\"set\",\"value\":\"DND\"}")
t "T14 cross-tenant update blocked" "No leads found" "$R"
R=$(curl -s -X DELETE $BASE/lead/delete-leads -H "Content-Type: application/json" -H "Authorization: Bearer $O2" -d "{\"leadIds\":[\"$LID\"]}")
t "T15 cross-tenant delete blocked" "No leads found" "$R"

echo "### manual call logging"
R=$(curl -s -X POST $BASE/lead/log-activity -H "Content-Type: application/json" -H "Authorization: Bearer $A1" -d "{\"leadId\":\"$LID\",\"activityType\":\"MANUAL_CALL\",\"activityTitle\":\"Call logged — Spoke to them\",\"description\":\"Wants pricing\",\"activityCategory\":\"manual\",\"activitySubType\":\"manual_call\",\"metadata\":{\"result\":\"connected\",\"durationMinutes\":4,\"loggedManually\":true}}")
t "T16 human agent logs a call" "success\|created\|activity" "$R"
R=$(mongosh bolchocrm_local --quiet --eval "print(db.activities.countDocuments({leadId:ObjectId('$LID'), activitySubType:'manual_call'}))")
t "T17 manual call in timeline" "1" "$R"
R=$(mongosh bolchocrm_local --quiet --eval "print(db.calls.countDocuments({leadId:ObjectId('$LID')}))")
t "T18 manual call NOT counted as an AI call" "^0$" "$R"

echo "### unassign"
R=$(curl -s -X POST $BASE/lead/bulk-assign -H "Content-Type: application/json" -H "Authorization: Bearer $O1" -d "{\"leadIds\":[\"$LID\"],\"assignTo\":null}")
t "T19 unassign returns to pool" "unassigned pool" "$R"
R=$(curl -s "$BASE/lead/get-leads?limit=50" -H "Authorization: Bearer $A1" | node -pe 'const d=JSON.parse(require("fs").readFileSync(0));(d.leads||[]).length')
t "T20 unassigned lead no longer visible to that agent" "^0$" "$R"

echo ""
printf '%s\n' "${RESULTS[@]}" > /tmp/e2e-results.txt
echo "=== $PASS passed, $FAIL failed ==="
printf '%s\n' "${RESULTS[@]}" | awk -F'|' '{printf "  %-5s %s\n", $1, $2}'
