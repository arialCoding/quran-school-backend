#!/usr/bin/env bash
# Quran School API smoke test
# Workflow: delete DB -> create admin (admin / admin123) -> run this script from the backend folder.
# Env overrides: PORT=3000  SKIP_SERVER=1 (server already running)  ADMIN_USER / ADMIN_PASS

PORT="${PORT:-3000}"
BASE="http://localhost:${PORT}/api/v1"
ADMIN_USER="${ADMIN_USER:-admin}"
ADMIN_PASS="${ADMIN_PASS:-admin123}"
TMP="$(mktemp)"; HDR="$(mktemp)"; OUT="$(mktemp)"
PASS=0; FAIL=0; SERVER_PID=""

cleanup() {
  rm -f "$TMP" "$HDR" "$OUT"
  if [ -n "$SERVER_PID" ]; then
    kill -- -"$SERVER_PID" 2>/dev/null || kill "$SERVER_PID" 2>/dev/null
  fi
}
trap cleanup EXIT

# ---------- helpers ----------
jget() { # jget "<json>" "data.items.0.id"
  node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{let v=JSON.parse(d);for(const k of process.argv[1].split("."))v=(v==null)?v:v[k];console.log(v==null?"":(typeof v==="object"?JSON.stringify(v):v))}catch(e){console.log("")}})' "$2" <<<"$1"
}
total() { local t; t=$(jget "$BODY" data.pagination.total); [ -z "$t" ] && t=$(jget "$BODY" data.total); echo "$t"; }
count() { # total if paginated, else length of data.items or data
  local t; t=$(total); if [ -n "$t" ]; then echo "$t"; return; fi
  node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{let v=JSON.parse(d).data;if(v&&!Array.isArray(v))v=v.items;console.log(Array.isArray(v)?v.length:"")}catch(e){console.log("")}})' <<<"$BODY"
}
section() { echo; echo "=== $1 ==="; }
ok()   { PASS=$((PASS+1)); echo "  [PASS] $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  [FAIL] $1"; [ -n "$2" ] && echo "         $2"; }

req() { # req METHOD PATH TOKEN BODY EXPECTED_REGEX DESC
  local method="$1" path="$2" token="$3" body="$4" expect="$5" desc="$6"
  local args=(-s -o "$TMP" -w '%{http_code}' -X "$method" "${BASE}${path}" -H 'Content-Type: application/json')
  [ -n "$token" ] && args+=(-H "Authorization: Bearer $token")
  [ -n "$body" ] && args+=(-d "$body")
  STATUS=$(curl "${args[@]}"); BODY=$(cat "$TMP")
  if [[ "$STATUS" =~ ^($expect)$ ]]; then ok "$desc ($STATUS)"
  else bad "$desc (got $STATUS, expected $expect)" "$(echo "$BODY" | head -c 300)"; fi
}

req_file() { # req_file PATH TOKEN EXPECTED_CT_REGEX DESC
  local path="$1" token="$2" ct="$3" desc="$4"
  local code
  code=$(curl -s -D "$HDR" -o "$OUT" -w '%{http_code}' -H "Authorization: Bearer $token" "${BASE}${path}")
  if [ "$code" != "200" ]; then bad "$desc (got $code)" "$(head -c 200 "$OUT")"; return; fi
  if ! grep -iq "^content-type:.*\($ct\)" "$HDR"; then bad "$desc (wrong Content-Type)" "$(grep -i '^content-type' "$HDR")"; return; fi
  if ! grep -iq '^content-disposition:' "$HDR"; then bad "$desc (missing Content-Disposition)"; return; fi
  if [ ! -s "$OUT" ]; then bad "$desc (empty file)"; return; fi
  if [ "$ct" = "pdf" ] && ! head -c 4 "$OUT" | grep -q '%PDF'; then bad "$desc (not a PDF)"; return; fi
  ok "$desc (200, $ct, $(wc -c < "$OUT") bytes)"
}

assert_eq() { # assert_eq DESC ACTUAL EXPECTED
  if [ "$2" = "$3" ]; then ok "$1 = $3"; else bad "$1: expected '$3', got '$2'"; fi
}
assert_empty() { if [ -z "$2" ]; then ok "$1 is omitted"; else bad "$1 should be omitted, got '$2'"; fi; }

# ---------- start server ----------
if [ "${SKIP_SERVER:-0}" != "1" ]; then
  section "Starting server (npm run dev)"
  if curl -s -o /dev/null "http://localhost:${PORT}/api/v1/auth/me"; then
    echo "Something is already listening on port ${PORT}. Stop it or run with SKIP_SERVER=1."; exit 1
  fi
  if command -v setsid >/dev/null 2>&1; then setsid npm run dev > server.log 2>&1 &
  else npm run dev > server.log 2>&1 &
  fi
  SERVER_PID=$!
  for i in $(seq 1 90); do
    code=$(curl -s -o /dev/null -w '%{http_code}' "${BASE}/auth/me")
    [ "$code" != "000" ] && break
    sleep 1
  done
  if [ "$code" = "000" ]; then echo "Server did not start in 90s. See server.log"; tail -n 30 server.log; exit 1; fi
  echo "Server is up (log: server.log)"
fi

# =====================================================================
section "1. Authentication"
req POST /auth/login "" '{"username":"'$ADMIN_USER'","password":"wrong-password"}' 401 "Login with wrong password rejected"
req POST /auth/login "" '{"username":"'$ADMIN_USER'","password":"'$ADMIN_PASS'"}' 200 "Admin login"
ADMIN=$(jget "$BODY" data.token)
assert_eq "Admin role" "$(jget "$BODY" data.user.role)" "ADMIN"
[ -z "$ADMIN" ] && { echo "No admin token, aborting."; exit 1; }
req GET /auth/me "$ADMIN" "" 200 "GET /auth/me (admin)"
req GET /students "" "" 401 "Protected endpoint without token rejected"
req GET /students "invalid.token.value" "" 401 "Protected endpoint with bad token rejected"

# =====================================================================
section "2. Teachers (create)"
req POST /teachers "$ADMIN" '{"firstName":"X"}' '400|422' "Create teacher with invalid data rejected"
req POST /teachers "$ADMIN" '{"username":"teacher01","password":"Teacher123","firstName":"Mohamed","lastName":"Kaci","dateOfBirth":"1990-04-12","phone":"0550111111","email":"mohamed.kaci@example.com","profession":"Teacher"}' 201 "Create teacher 1"
T1ID=$(jget "$BODY" data.id)
assert_empty "Password hash in teacher response" "$(jget "$BODY" data.password)$(jget "$BODY" data.passwordHash)"
req POST /teachers "$ADMIN" '{"username":"teacher02","password":"Teacher123","firstName":"Karim","lastName":"Boudiaf","dateOfBirth":"1988-08-22","phone":"0550222222","email":"karim.boudiaf@example.com","profession":"Imam"}' 201 "Create teacher 2"
T2ID=$(jget "$BODY" data.id)
req POST /teachers "$ADMIN" '{"username":"teacher01","password":"Teacher123","firstName":"Dup","lastName":"User","dateOfBirth":"1990-01-01","phone":"0","email":"d@example.com","profession":"x"}' '409|422|400' "Duplicate username rejected"
req GET /teachers "$ADMIN" "" 200 "List teachers"
req GET "/teachers?search=Kaci" "$ADMIN" "" 200 "Search teachers"
req GET /teachers/$T1ID "$ADMIN" "" 200 "Get teacher 1"
req GET /teachers/999999 "$ADMIN" "" 404 "Get nonexistent teacher"
req PATCH /teachers/$T1ID "$ADMIN" '{"phone":"0550999999"}' 200 "Update teacher 1 phone"
assert_eq "Updated phone" "$(jget "$BODY" data.phone)" "0550999999"

req POST /auth/login "" '{"username":"teacher01","password":"Teacher123"}' 200 "Teacher 1 login"
TK1=$(jget "$BODY" data.token)
assert_eq "Teacher 1 teacherId" "$(jget "$BODY" data.user.teacherId)" "$T1ID"
req POST /auth/login "" '{"username":"teacher02","password":"Teacher123"}' 200 "Teacher 2 login"
TK2=$(jget "$BODY" data.token)
req GET /auth/me "$TK1" "" 200 "GET /auth/me (teacher)"
assert_eq "/auth/me teacherId" "$(jget "$BODY" data.teacherId)" "$T1ID"

# =====================================================================
section "3. Groups"
req POST /groups "$ADMIN" '{"name":"Group A","minAge":8,"maxAge":12,"maxCapacity":30}' 201 "Create Group A"
GA=$(jget "$BODY" data.id)
req POST /groups "$ADMIN" '{"name":"Group B","minAge":10,"maxAge":15,"maxCapacity":25}' 201 "Create Group B"
GB=$(jget "$BODY" data.id)
req POST /groups "$ADMIN" '{"name":"Group C","minAge":13,"maxAge":18,"maxCapacity":20}' 201 "Create Group C"
GC=$(jget "$BODY" data.id)
req POST /groups "$ADMIN" '{"name":""}' '400|422' "Create group with invalid data rejected"
req PATCH /groups/$GA "$ADMIN" '{"maxCapacity":35}' 200 "Update Group A capacity"
req GET /groups "$ADMIN" "" 200 "List groups (admin)"
assert_eq "Admin sees all groups" "$(total)" "3"
req GET /groups/$GA "$ADMIN" "" 200 "Get Group A"
req GET /groups/999999 "$ADMIN" "" 404 "Get nonexistent group"

req POST /groups/$GA/teachers "$ADMIN" '{"teacherId":'$T1ID'}' '200|201' "Assign teacher 1 -> Group A"
req POST /groups/$GB/teachers "$ADMIN" '{"teacherId":'$T1ID'}' '200|201' "Assign teacher 1 -> Group B"
req POST /groups/$GC/teachers "$ADMIN" '{"teacherId":'$T2ID'}' '200|201' "Assign teacher 2 -> Group C"
req POST /groups/$GA/teachers "$ADMIN" '{"teacherId":999999}' '404|422' "Assign nonexistent teacher rejected"

req GET /groups "$TK1" "" 200 "Teacher 1 lists groups"
assert_eq "Teacher 1 sees 2 groups" "$(total)" "2"
req GET /groups "$TK2" "" 200 "Teacher 2 lists groups"
assert_eq "Teacher 2 sees 1 group" "$(total)" "1"
req GET /groups/$GA "$TK1" "" 200 "Teacher 1 reads Group A"
req GET /groups/$GC "$TK1" "" '403|404' "Teacher 1 blocked from Group C"
req POST /groups "$TK1" '{"name":"Hack","minAge":1,"maxAge":2,"maxCapacity":3}' 403 "Teacher cannot create group"
req GET /teachers "$TK1" "" 403 "Teacher cannot list teachers"

# =====================================================================
section "4. Students"
req POST /students "$ADMIN" '{"lastName":"NoFirst"}' '400|422' "Create student with invalid data rejected"
req POST /students "$TK1" '{"firstName":"A","lastName":"B","dateOfBirth":"2014-01-01"}' 403 "Teacher cannot create student"
req POST /students "$ADMIN" '{"firstName":"Ahmed","lastName":"Benali","dateOfBirth":"2016-05-15","guardianPhone":"0550123456","schoolLevel":"Primary School","initialMemorization":"Juz Amma"}' 201 "Create student 1 (Ahmed)"
S1=$(jget "$BODY" data.id)
req POST /students "$ADMIN" '{"firstName":"Yasmine","lastName":"Haddad","dateOfBirth":"2015-03-02","guardianPhone":"0550333333","schoolLevel":"Primary School","initialMemorization":null}' 201 "Create student 2 (Yasmine)"
S2=$(jget "$BODY" data.id)
req POST /students "$ADMIN" '{"firstName":"Omar","lastName":"Khelifi","dateOfBirth":"2013-09-20","guardianPhone":"0550444444","schoolLevel":"Middle School","initialMemorization":"Juz Amma"}' 201 "Create student 3 (Omar)"
S3=$(jget "$BODY" data.id)
req POST /students "$ADMIN" '{"firstName":"Lina","lastName":"Messaoud","dateOfBirth":"2012-01-11","guardianPhone":"0550555555","schoolLevel":"Middle School","initialMemorization":null}' 201 "Create student 4 (Lina)"
S4=$(jget "$BODY" data.id)
req POST /students "$ADMIN" '{"firstName":"Youssef","lastName":"Amrani","dateOfBirth":"2010-07-30","guardianPhone":"0550666666","schoolLevel":"High School","initialMemorization":"Surah Al-Baqarah"}' 201 "Create student 5 (Youssef)"
S5=$(jget "$BODY" data.id)

req GET /students "$ADMIN" "" 200 "List students (admin)"
assert_eq "Admin sees 5 students" "$(total)" "5"
req GET "/students?page=1&limit=2" "$ADMIN" "" 200 "Pagination page=1&limit=2"
assert_eq "Pagination total" "$(total)" "5"
req GET "/students?search=Ahmed" "$ADMIN" "" 200 "Search student by name"
assert_eq "Search result count" "$(total)" "1"
req GET /students/$S1 "$ADMIN" "" 200 "Get student 1"
req GET /students/999999 "$ADMIN" "" 404 "Get nonexistent student"
req PATCH /students/$S1 "$ADMIN" '{"guardianPhone":"0660123456","schoolLevel":"Middle School"}' 200 "Update student 1 (admin)"
assert_eq "Updated guardianPhone" "$(jget "$BODY" data.guardianPhone)" "0660123456"
assert_eq "Untouched field preserved" "$(jget "$BODY" data.firstName)" "Ahmed"

# =====================================================================
section "5. Enrollments"
req POST /enrollments "$ADMIN" '{"studentId":'$S1',"groupId":'$GA',"startDate":"2026-09-01"}' 201 "Enroll S1 -> A"
E1=$(jget "$BODY" data.id)
req POST /enrollments "$ADMIN" '{"studentId":'$S2',"groupId":'$GA',"startDate":"2026-09-01"}' 201 "Enroll S2 -> A"
req POST /enrollments "$ADMIN" '{"studentId":'$S3',"groupId":'$GB',"startDate":"2026-09-01"}' 201 "Enroll S3 -> B"
req POST /enrollments "$ADMIN" '{"studentId":'$S4',"groupId":'$GB',"startDate":"2026-09-01"}' 201 "Enroll S4 -> B"
req POST /enrollments "$ADMIN" '{"studentId":'$S5',"groupId":'$GC',"startDate":"2026-09-01"}' 201 "Enroll S5 -> C"
req POST /enrollments "$ADMIN" '{"studentId":'$S1',"groupId":'$GA',"startDate":"2026-09-01"}' 409 "Duplicate enrollment rejected (STUDENT_ALREADY_ENROLLED)"
req POST /enrollments "$ADMIN" '{"studentId":999999,"groupId":'$GA',"startDate":"2026-09-01"}' 404 "Enroll nonexistent student"
req POST /enrollments "$TK1" '{"studentId":'$S1',"groupId":'$GA',"startDate":"2026-09-01"}' 403 "Teacher cannot enroll"
req GET /students/$S1/enrollments "$ADMIN" "" 200 "S1 enrollment history (admin)"
req GET /students/$S1/enrollments "$TK1" "" 200 "S1 enrollment history (teacher 1)"
req GET /students/$S5/enrollments "$TK1" "" '403|404' "Teacher 1 blocked from S5 enrollments"
req GET /groups/$GA/students "$ADMIN" "" 200 "Group A students (admin)"
assert_eq "Group A has 2 students" "$(total)" "2"
req GET /groups/$GB/students "$TK1" "" 200 "Group B students (teacher 1)"
assert_eq "Group B has 2 students" "$(total)" "2"
req GET /groups/$GC/students "$TK1" "" '403|404' "Teacher 1 blocked from Group C students"
req GET "/students?groupId=$GA" "$ADMIN" "" 200 "Filter students by groupId"
assert_eq "Filter by group A count" "$(total)" "2"
req GET /students "$TK1" "" 200 "Teacher 1 lists students"
assert_eq "Teacher 1 sees 4 students" "$(total)" "4"
req GET /students "$TK2" "" 200 "Teacher 2 lists students"
assert_eq "Teacher 2 sees 1 student" "$(total)" "1"
req GET /students/$S3 "$TK1" "" 200 "Teacher 1 reads own student"
req GET /students/$S5 "$TK1" "" '403|404' "Teacher 1 blocked from other group's student"
req PATCH /students/$S3 "$TK1" '{"schoolLevel":"High School"}' 200 "Teacher 1 updates own student"
req PATCH /students/$S5 "$TK1" '{"schoolLevel":"x"}' '403|404' "Teacher 1 blocked from updating other student"
req PATCH /students/$S5/archive "$TK2" "" 403 "Teacher cannot archive student"

# =====================================================================
section "6. Memorization"
req POST /memorization "$ADMIN" '{"studentId":'$S1',"groupId":'$GA',"type":"NEW","startSurahNumber":1,"startVerse":1,"endSurahNumber":1,"endVerse":7,"evaluation":5,"notes":"Al-Fatiha","sessionDate":"2026-11-24","teacherId":'$T1ID'}' 201 "Admin creates record for S1"
req POST /memorization "$TK1" '{"studentId":'$S2',"groupId":'$GA',"type":"NEW","startSurahNumber":2,"startVerse":1,"endSurahNumber":2,"endVerse":10,"evaluation":4,"notes":"Good memorization","sessionDate":"2026-11-24"}' 201 "Teacher 1 creates record for S2"
M2=$(jget "$BODY" data.id)
assert_eq "Teacher attribution" "$(jget "$BODY" data.teacherId)" "$T1ID"
req POST /memorization "$TK1" '{"studentId":'$S3',"groupId":'$GB',"type":"REVISION","startSurahNumber":2,"startVerse":255,"endSurahNumber":3,"endVerse":5,"evaluation":3,"notes":null,"sessionDate":"2026-11-25"}' 201 "Teacher 1 creates REVISION across surahs (S3)"
req POST /memorization "$TK2" '{"studentId":'$S5',"groupId":'$GC',"type":"NEW","startSurahNumber":1,"startVerse":1,"endSurahNumber":1,"endVerse":7,"evaluation":3,"sessionDate":"2026-11-25"}' 201 "Teacher 2 creates record for S5"
req POST /memorization "$TK2" '{"studentId":'$S1',"groupId":'$GA',"type":"NEW","startSurahNumber":1,"startVerse":1,"endSurahNumber":1,"endVerse":2,"sessionDate":"2026-11-25"}' '403|404' "Teacher 2 blocked from group A"
req POST /memorization "$ADMIN" '{"studentId":'$S5',"groupId":'$GA',"type":"NEW","startSurahNumber":1,"startVerse":1,"endSurahNumber":1,"endVerse":2,"sessionDate":"2026-11-25"}' '400|404|409|422' "Student not enrolled in group rejected"
req POST /memorization "$TK1" '{"studentId":'$S1',"groupId":'$GA',"type":"NEW","startSurahNumber":1,"startVerse":1,"endSurahNumber":1,"endVerse":999,"sessionDate":"2026-11-25"}' '400|422' "Nonexistent verse rejected"
req POST /memorization "$TK1" '{"studentId":'$S1',"groupId":'$GA',"type":"NEW","startSurahNumber":3,"startVerse":1,"endSurahNumber":2,"endVerse":5,"sessionDate":"2026-11-25"}' '400|422' "startSurah > endSurah rejected"
req POST /memorization "$TK1" '{"studentId":'$S1',"groupId":'$GA',"type":"NEW","startSurahNumber":2,"startVerse":10,"endSurahNumber":2,"endVerse":5,"sessionDate":"2026-11-25"}' '400|422' "startVerse > endVerse (same surah) rejected"
req POST /memorization "$TK1" '{"studentId":'$S1',"groupId":'$GA',"type":"NEW","startSurahNumber":1,"startVerse":1,"endSurahNumber":1,"endVerse":2,"sessionDate":"2026-12-25"}' '400|422' "Future session date rejected"
req POST /memorization "$TK1" '{"studentId":'$S1',"groupId":'$GA',"type":"NEW","startSurahNumber":1,"startVerse":1,"endSurahNumber":1,"endVerse":2,"evaluation":6,"sessionDate":"2026-11-25"}' '400|422' "Evaluation 6 rejected"
req POST /memorization "$TK1" '{"studentId":'$S1',"groupId":'$GA',"type":"OTHER","startSurahNumber":1,"startVerse":1,"endSurahNumber":1,"endVerse":2,"sessionDate":"2026-11-25"}' '400|422' "Invalid type rejected"

req GET /memorization "$ADMIN" "" 200 "List memorization (admin)"
assert_eq "Admin sees 4 records" "$(total)" "4"
req GET "/memorization?type=REVISION" "$ADMIN" "" 200 "Filter by type=REVISION"
assert_eq "REVISION count" "$(total)" "1"
req GET "/memorization?studentId=$S2&groupId=$GA&from=2026-11-01&to=2026-11-28" "$ADMIN" "" 200 "Filter by student/group/date"
assert_eq "Filtered count" "$(total)" "1"
req GET /memorization "$TK1" "" 200 "List memorization (teacher 1)"
assert_eq "Teacher 1 sees 3 records" "$(total)" "3"
req GET /memorization "$TK2" "" 200 "List memorization (teacher 2)"
assert_eq "Teacher 2 sees 1 record" "$(total)" "1"
req GET /memorization/$M2 "$ADMIN" "" 200 "Get memorization record"
req GET /memorization/$M2 "$TK2" "" '403|404' "Teacher 2 blocked from record in group A"
req PATCH /memorization/$M2 "$TK1" '{"evaluation":5,"notes":"Excellent after review","sessionDate":"2026-11-26"}' 200 "Teacher 1 updates record"
assert_eq "Updated evaluation" "$(jget "$BODY" data.evaluation)" "5"
req PATCH /memorization/$M2 "$TK2" '{"evaluation":1}' '403|404' "Teacher 2 blocked from updating record"
req PATCH /memorization/$M2 "$ADMIN" '{"notes":null}' 200 "Admin clears notes"
req GET /students/$S2/memorization "$ADMIN" "" 200 "Student memorization history"
assert_eq "S2 history count" "$(total)" "1"
req GET "/students/$S2/memorization?type=NEW&from=2026-11-01&to=2026-11-28" "$TK1" "" 200 "Student history with filters (teacher)"
req GET /students/$S5/memorization "$TK1" "" '403|404' "Teacher 1 blocked from S5 history"
req GET /groups/$GA/memorization "$ADMIN" "" 200 "Group memorization history"
assert_eq "Group A history count" "$(total)" "2"
req GET "/groups/$GA/memorization?studentId=$S1" "$TK1" "" 200 "Group history filtered by student"
req GET /groups/$GC/memorization "$TK1" "" '403|404' "Teacher 1 blocked from group C history"
req GET /students/$S2/memorization/progress "$ADMIN" "" 200 "Student progress"
assert_eq "S2 newSessions" "$(jget "$BODY" data.newSessions)" "1"
req GET "/students/$S2/memorization/progress?from=2026-01-01&to=2026-11-28" "$TK1" "" 200 "Student progress with range (teacher)"
req GET "/students/$S2/memorization/progress?to=2026-11-30" "$ADMIN" "" 200 "Future 'to' date accepted (contract example uses to=2026-11-30)"
req GET /groups/$GA/memorization/progress "$ADMIN" "" 200 "Group progress"
assert_eq "Group A studentCount" "$(jget "$BODY" data.studentCount)" "2"
req GET /groups/$GC/memorization/progress "$TK1" "" '403|404' "Teacher 1 blocked from group C progress"

# =====================================================================
section "7. Sessions & Attendance"
req POST /sessions "$TK1" '{"groupId":'$GA',"sessionDate":"2026-11-25","startTime":"09:00","endTime":"10:30"}' 201 "Teacher 1 creates session 1 (Group A)"
SE1=$(jget "$BODY" data.id)
assert_eq "Session teacherId" "$(jget "$BODY" data.teacherId)" "$T1ID"
req POST /sessions "$ADMIN" '{"groupId":'$GA',"teacherId":'$T1ID',"sessionDate":"2026-11-26"}' 201 "Admin creates session 2 (Group A, no times)"
SE2=$(jget "$BODY" data.id)
req POST /sessions "$ADMIN" '{"groupId":'$GA',"sessionDate":"2026-11-27","startTime":"14:00","endTime":"15:00"}' 201 "Admin creates session 3 (Group A, no teacher)"
SE3=$(jget "$BODY" data.id)
req POST /sessions "$TK1" '{"groupId":'$GB',"sessionDate":"2026-11-25","startTime":"11:00","endTime":"12:00"}' 201 "Teacher 1 creates session (Group B)"
SEB=$(jget "$BODY" data.id)
req POST /sessions "$TK2" '{"groupId":'$GC',"sessionDate":"2026-11-25","startTime":"16:00","endTime":"17:00"}' 201 "Teacher 2 creates session (Group C)"
SEC=$(jget "$BODY" data.id)
req POST /sessions "$TK1" '{"groupId":'$GA',"sessionDate":"2026-11-25","startTime":"12:00","endTime":"13:00"}' 201 "Multiple sessions same group/date allowed"
req POST /sessions "$TK1" '{"groupId":'$GA',"sessionDate":"2026-12-25"}' '400|422' "Future session date rejected"
req POST /sessions "$TK1" '{"groupId":'$GA',"sessionDate":"2026-11-25","startTime":"09:00"}' '400|422' "startTime without endTime rejected"
req POST /sessions "$TK1" '{"groupId":'$GA',"sessionDate":"2026-11-25","startTime":"11:00","endTime":"10:00"}' '400|422' "startTime after endTime rejected"
req POST /sessions "$TK1" '{"groupId":'$GA',"sessionDate":"2026-11-25","startTime":"9am","endTime":"10am"}' '400|422' "Bad time format rejected"
req POST /sessions "$TK2" '{"groupId":'$GA',"sessionDate":"2026-11-25"}' '403|404' "Teacher 2 blocked from Group A session"
req POST /sessions "$ADMIN" '{"groupId":'$GC',"teacherId":'$T1ID',"sessionDate":"2026-11-25"}' '400|403|404|409|422' "Admin attributing unassigned teacher rejected"
req GET /groups/$GA/sessions "$ADMIN" "" 200 "List Group A sessions"
assert_eq "Group A session count" "$(total)" "4"
req GET "/groups/$GA/sessions?from=2026-11-26&to=2026-11-28" "$TK1" "" 200 "List sessions with date range (teacher)"
assert_eq "Date-filtered session count" "$(total)" "2"
req GET /groups/$GC/sessions "$TK1" "" '403|404' "Teacher 1 blocked from Group C sessions"

# Attendance
req POST /sessions/$SE1/attendance "$TK1" '{"records":[{"studentId":'$S1',"status":"PRESENT"},{"studentId":'$S2',"status":"LATE","notes":"Arrived late"}]}' 201 "Record attendance session 1"
AT_S1=$(jget "$BODY" data.items.0.id)
AT_S2=$(jget "$BODY" data.items.1.id)
req POST /sessions/$SE1/attendance "$TK1" '{"records":[{"studentId":'$S1',"status":"ABSENT"}]}' 409 "Duplicate attendance rejected (ATTENDANCE_ALREADY_RECORDED)"
req POST /sessions/$SE2/attendance "$ADMIN" '{"records":[{"studentId":'$S1',"status":"ABSENT"},{"studentId":'$S2',"status":"EXCUSED","notes":"Medical reason"}]}' 201 "Admin records attendance session 2"
req POST /sessions/$SE3/attendance "$TK1" '{"records":[{"studentId":'$S5',"status":"PRESENT"}]}' 409 "Student not in group rejected (STUDENT_NOT_IN_GROUP)"
req POST /sessions/$SE3/attendance "$TK1" '{"records":[{"studentId":'$S1',"status":"PRESENT"},{"studentId":'$S1',"status":"ABSENT"}]}' 400 "Duplicate studentId in request rejected"
req POST /sessions/$SE3/attendance "$TK1" '{"records":[]}' '400|422' "Empty records rejected"
req POST /sessions/$SE3/attendance "$TK1" '{"records":[{"studentId":999999,"status":"PRESENT"}]}' 404 "Nonexistent student rejected"
req POST /sessions/$SE3/attendance "$TK1" '{"records":[{"studentId":'$S1',"status":"MAYBE"}]}' '400|422' "Invalid status rejected"
req POST /sessions/$SE3/attendance "$TK2" '{"records":[{"studentId":'$S1',"status":"PRESENT"}]}' '403|404' "Teacher 2 blocked from Group A attendance"
req POST /sessions/$SE3/attendance "$TK1" '{"records":[{"studentId":'$S1',"status":"PRESENT"},{"studentId":'$S2',"status":"PRESENT"}]}' 201 "Record attendance session 3 (after failed attempts: nothing partially saved)"
req POST /sessions/$SEB/attendance "$TK1" '{"records":[{"studentId":'$S3',"status":"PRESENT"},{"studentId":'$S4',"status":"PRESENT"}]}' 201 "Record attendance Group B"
AT_S3=$(jget "$BODY" data.items.0.id)
req POST /sessions/$SEC/attendance "$TK2" '{"records":[{"studentId":'$S5',"status":"PRESENT"}]}' 201 "Record attendance Group C"
req GET /sessions/$SE1/attendance "$ADMIN" "" 200 "Get session 1 attendance"
assert_eq "Session 1 attendance items" "$(jget "$BODY" data.items.1.studentName)" "Yasmine Haddad"
req GET /sessions/$SE1/attendance "$TK2" "" '403|404' "Teacher 2 blocked from session 1 attendance"
req PATCH /attendance/$AT_S2 "$TK1" '{"notes":"Arrived 15 minutes late"}' 200 "Update attendance notes"
req PATCH /attendance/$AT_S3 "$TK1" '{"status":"EXCUSED","notes":"Family event"}' 200 "Update attendance status"
assert_eq "Updated status" "$(jget "$BODY" data.status)" "EXCUSED"
req PATCH /attendance/$AT_S1 "$TK1" '{}' '400|422' "Empty attendance update rejected"
req PATCH /attendance/$AT_S1 "$TK2" '{"status":"ABSENT"}' '403|404' "Teacher 2 blocked from updating attendance"
req GET /students/$S1/attendance "$ADMIN" "" 200 "Student attendance history"
assert_eq "S1 attendance records" "$(total)" "3"
req GET "/students/$S1/attendance?groupId=$GA&from=2026-11-01&to=2026-11-28&page=1&limit=10" "$TK1" "" 200 "Attendance history with filters (teacher)"
req GET /students/$S5/attendance "$TK1" "" '403|404' "Teacher 1 blocked from S5 attendance"
req GET /groups/$GA/attendance/stats "$ADMIN" "" 200 "Group A attendance stats"
assert_eq "present" "$(jget "$BODY" data.present)" "3"
assert_eq "absent" "$(jget "$BODY" data.absent)" "1"
assert_eq "late" "$(jget "$BODY" data.late)" "1"
assert_eq "excused" "$(jget "$BODY" data.excused)" "1"
assert_eq "attended" "$(jget "$BODY" data.attended)" "4"
assert_eq "eligible" "$(jget "$BODY" data.eligible)" "5"
assert_eq "attendanceRate" "$(jget "$BODY" data.attendanceRate)" "80"
assert_eq "totalSessions" "$(jget "$BODY" data.totalSessions)" "3"
req GET "/groups/$GA/attendance/stats?from=2026-11-26&to=2026-11-28" "$TK1" "" 200 "Group stats with date range (teacher)"
req GET /groups/$GC/attendance/stats "$TK1" "" '403|404' "Teacher 1 blocked from Group C stats"

# =====================================================================
section "8. Payments"
req POST /payments "$ADMIN" '{"studentId":'$S1',"amountMinor":150000,"currency":"DZD","paymentDate":"2026-11-01","periodStart":"2026-11-01","periodEnd":"2026-11-30","notes":null}' 201 "Create payment S1 (Nov)"
P1=$(jget "$BODY" data.id)
assert_eq "recordedBy admin" "$(jget "$BODY" data.recordedBy)" "1"
req POST /payments "$ADMIN" '{"studentId":'$S2',"amountMinor":150000,"currency":"DZD","paymentDate":"2026-11-02","periodStart":"2026-11-01","periodEnd":"2026-11-30","notes":"Paid in cash"}' 201 "Create payment S2 (Nov)"
req POST /payments "$ADMIN" '{"studentId":'$S3',"amountMinor":100000,"currency":"DZD","paymentDate":"2026-10-05","periodStart":"2026-10-01","periodEnd":"2026-10-31","notes":null}' 201 "Create payment S3 (Oct)"
req POST /payments "$ADMIN" '{"studentId":'$S1',"amountMinor":-5,"currency":"DZD","paymentDate":"2026-11-01","periodStart":"2026-11-01","periodEnd":"2026-11-30"}' '400|422' "Negative amount rejected"
req POST /payments "$ADMIN" '{"studentId":'$S1',"amountMinor":1000,"currency":"DZD","paymentDate":"2026-11-01","periodStart":"2026-11-30","periodEnd":"2026-11-01"}' '400|422' "periodStart after periodEnd rejected"
req POST /payments "$ADMIN" '{"studentId":999999,"amountMinor":1000,"currency":"DZD","paymentDate":"2026-11-01","periodStart":"2026-11-01","periodEnd":"2026-11-30"}' '404|422' "Payment for nonexistent student rejected"
req POST /payments "$TK1" '{"studentId":'$S1',"amountMinor":1000,"currency":"DZD","paymentDate":"2026-11-01","periodStart":"2026-11-01","periodEnd":"2026-11-30"}' 403 "Teacher cannot create payment"
req GET /payments "$TK1" "" 403 "Teacher cannot list payments"
req GET /payments "$ADMIN" "" 200 "List payments"
assert_eq "Payment count" "$(total)" "3"
req GET "/payments?studentId=$S1&from=2026-11-01&to=2026-11-28" "$ADMIN" "" 200 "Filter payments"
assert_eq "Filtered payment count" "$(total)" "1"
req GET /payments/$P1 "$ADMIN" "" 200 "Get payment"
req GET /payments/$P1 "$TK1" "" 403 "Teacher cannot get payment"
req GET /payments/999999 "$ADMIN" "" 404 "Get nonexistent payment"
req GET /students/$S1/payments "$ADMIN" "" 200 "Student payment history"
req GET /students/$S1/payments "$TK1" "" 403 "Teacher cannot read student payments"
req DELETE /payments/$P1 "$ADMIN" "" '404|405' "Payments cannot be deleted via API"

# =====================================================================
section "9. Reports"
req GET /reports/dashboard "$ADMIN" "" 200 "Admin dashboard"
assert_eq "totalStudents" "$(jget "$BODY" data.totalStudents)" "5"
assert_eq "totalTeachers" "$(jget "$BODY" data.totalTeachers)" "2"
assert_eq "totalGroups" "$(jget "$BODY" data.totalGroups)" "3"
assert_eq "monthlyIncomeMinor (Nov)" "$(jget "$BODY" data.monthlyIncomeMinor)" "300000"
assert_eq "memorizationSessionsThisMonth" "$(jget "$BODY" data.memorizationSessionsThisMonth)" "4"
req GET /reports/dashboard "$TK1" "" 200 "Teacher 1 dashboard"
assert_empty "Teacher dashboard totalTeachers" "$(jget "$BODY" data.totalTeachers)"
assert_empty "Teacher dashboard monthlyIncomeMinor" "$(jget "$BODY" data.monthlyIncomeMinor)"
assert_eq "Teacher 1 totalStudents" "$(jget "$BODY" data.totalStudents)" "4"
assert_eq "Teacher 1 totalGroups" "$(jget "$BODY" data.totalGroups)" "2"
req GET /reports/dashboard "$TK2" "" 200 "Teacher 2 dashboard"
assert_eq "Teacher 2 totalStudents" "$(jget "$BODY" data.totalStudents)" "1"

req GET "/reports/memorization?month=11&year=2026" "$ADMIN" "" 200 "Memorization report (admin)"
assert_eq "totalNewSessions" "$(jget "$BODY" data.totalNewSessions)" "3"
assert_eq "totalRevisionSessions" "$(jget "$BODY" data.totalRevisionSessions)" "1"
req GET "/reports/memorization?month=11&year=2026&groupId=$GA" "$ADMIN" "" 200 "Memorization report by group"
req GET "/reports/memorization?studentId=$S2" "$ADMIN" "" 200 "Memorization report by student (default period)"
req GET "/reports/memorization?month=11&year=2026" "$TK1" "" 200 "Memorization report (teacher 1)"
assert_eq "Teacher 1 scoped new sessions" "$(jget "$BODY" data.totalNewSessions)" "2"
req GET "/reports/memorization?month=11&year=2026" "$TK2" "" 200 "Memorization report (teacher 2)"
assert_eq "Teacher 2 scoped new sessions" "$(jget "$BODY" data.totalNewSessions)" "1"

req GET "/reports/attendance?month=11&year=2026" "$ADMIN" "" 200 "Attendance report (admin)"
req GET "/reports/attendance?month=11&year=2026&groupId=$GA" "$ADMIN" "" 200 "Attendance report by group"
assert_eq "Group A attendanceRate" "$(jget "$BODY" data.attendanceRate)" "80"
req GET "/reports/attendance?studentId=$S1&month=11&year=2026" "$ADMIN" "" 200 "Attendance report by student"
req GET "/reports/attendance?month=11&year=2026" "$TK2" "" 200 "Attendance report (teacher 2)"
assert_eq "Teacher 2 present" "$(jget "$BODY" data.present)" "1"

req GET "/reports/income?year=2026" "$ADMIN" "" 200 "Income report (year)"
assert_eq "totalIncomeMinor (year)" "$(jget "$BODY" data.totalIncomeMinor)" "400000"
assert_eq "currency" "$(jget "$BODY" data.currency)" "DZD"
req GET "/reports/income?year=2026&month=11" "$ADMIN" "" 200 "Income report (month)"
assert_eq "totalIncomeMinor (Nov)" "$(jget "$BODY" data.totalIncomeMinor)" "300000"
req GET /reports/income "$TK1" "" 403 "Teacher cannot read income report"

section "10. Report exports"
req_file "/reports/memorization/export?format=pdf&month=11&year=2026" "$ADMIN" pdf "Memorization export PDF"
req_file "/reports/memorization/export?format=csv&month=11&year=2026" "$ADMIN" csv "Memorization export CSV"
req_file "/reports/memorization/export?month=11&year=2026" "$TK1" pdf "Memorization export default format (teacher)"
req_file "/reports/attendance/export?format=pdf&month=11&year=2026" "$ADMIN" pdf "Attendance export PDF"
req_file "/reports/attendance/export?format=csv&month=11&year=2026&groupId=$GA" "$ADMIN" csv "Attendance export CSV (group filter)"
req_file "/reports/attendance/export?format=csv&month=11&year=2026" "$TK2" csv "Attendance export CSV (teacher 2)"
req_file "/reports/income/export?format=pdf&year=2026" "$ADMIN" pdf "Income export PDF"
req_file "/reports/income/export?format=csv&year=2026&month=11" "$ADMIN" csv "Income export CSV"
code=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $TK1" "${BASE}/reports/income/export?format=pdf")
[ "$code" = "403" ] && ok "Teacher blocked from income export (403)" || bad "Teacher income export expected 403, got $code"

# =====================================================================
section "11. Lifecycle tests (temporary records: temp group, 2 temp students, temp teacher)"
req POST /groups "$ADMIN" '{"name":"Temp Group","minAge":5,"maxAge":18,"maxCapacity":1}' 201 "Create temp group (capacity 1)"
GT=$(jget "$BODY" data.id)
req POST /students "$ADMIN" '{"firstName":"Temp","lastName":"One","dateOfBirth":"2014-01-01","guardianPhone":"0550000001","schoolLevel":"Primary School","initialMemorization":null}' 201 "Create temp student 1"
ST1=$(jget "$BODY" data.id)
req POST /students "$ADMIN" '{"firstName":"Temp","lastName":"Two","dateOfBirth":"2014-02-02","guardianPhone":"0550000002","schoolLevel":"Primary School","initialMemorization":null}' 201 "Create temp student 2"
ST2=$(jget "$BODY" data.id)
req POST /teachers "$ADMIN" '{"username":"tempteacher","password":"Temp12345","firstName":"Temp","lastName":"Teacher","dateOfBirth":"1992-02-02","phone":"0550000003","email":"temp@example.com","profession":"Teacher"}' 201 "Create temp teacher"
TT=$(jget "$BODY" data.id)
req POST /enrollments "$ADMIN" '{"studentId":'$ST1',"groupId":999999,"startDate":"2026-11-01"}' 404 "Enroll into nonexistent group"

req POST /enrollments "$ADMIN" '{"studentId":'$ST1',"groupId":'$GT',"startDate":"2026-11-01"}' 201 "Enroll temp student 1"
ET1=$(jget "$BODY" data.id)
req POST /enrollments "$ADMIN" '{"studentId":'$ST2',"groupId":'$GT',"startDate":"2026-11-01"}' 409 "Capacity reached (GROUP_CAPACITY_REACHED)"
req PATCH /enrollments/$ET1/end "$TK1" '{"endDate":"2026-11-28"}' 403 "Teacher cannot end enrollment"
req PATCH /enrollments/$ET1/end "$ADMIN" '{"endDate":"2026-11-28"}' 200 "End enrollment"
assert_eq "Enrollment status" "$(jget "$BODY" data.status)" "COMPLETED"
req GET /students/$ST1/enrollments "$ADMIN" "" 200 "History preserved after ending enrollment"
assert_eq "History count" "$(count)" "1"
req POST /enrollments "$ADMIN" '{"studentId":'$ST2',"groupId":'$GT',"startDate":"2026-11-28"}' 201 "Slot freed: temp student 2 can enroll"
req GET /groups/$GT "$ADMIN" "" 200 "Get temp group"

req POST /groups/$GT/teachers "$ADMIN" '{"teacherId":'$TT'}' '200|201' "Assign temp teacher to temp group"
req DELETE /groups/$GT/teachers/$TT "$ADMIN" "" '200|204' "Remove temp teacher from temp group"
req DELETE /groups/$GT/teachers/$TT "$ADMIN" "" '404|409' "Removing again rejected"

req PATCH /students/$ST1/archive "$ADMIN" "" 200 "Archive temp student 1"
assert_eq "isArchived" "$(jget "$BODY" data.isArchived)" "true"
req GET "/students?isArchived=true" "$ADMIN" "" 200 "List archived students"
assert_eq "Archived count" "$(total)" "1"
req GET "/students?isArchived=false" "$ADMIN" "" 200 "List non-archived students"
assert_eq "Non-archived count" "$(total)" "6"

req PATCH /groups/$GT/deactivate "$TK1" "" 403 "Teacher cannot deactivate group"
req PATCH /groups/$GT/deactivate "$ADMIN" "" 200 "Deactivate temp group"
assert_eq "Group isActive" "$(jget "$BODY" data.isActive)" "false"
req PATCH /teachers/$TT/deactivate "$ADMIN" "" 200 "Deactivate temp teacher"
assert_eq "Teacher isActive" "$(jget "$BODY" data.isActive)" "false"
req POST /auth/login "" '{"username":"tempteacher","password":"Temp12345"}' '401|403' "Deactivated teacher cannot log in"

# =====================================================================
section "12. Passwords & logout"
req POST /auth/change-password "$TK2" '{"currentPassword":"WrongOne1","newPassword":"Teacher456"}' '400|401|403|422' "Change password with wrong current password rejected"
req POST /auth/change-password "$TK2" '{"currentPassword":"Teacher123","newPassword":"Teacher456"}' 200 "Teacher 2 changes password"
req POST /auth/login "" '{"username":"teacher02","password":"Teacher123"}' 401 "Old password no longer works"
req POST /auth/login "" '{"username":"teacher02","password":"Teacher456"}' 200 "Login with new password"
req POST /teachers/$T1ID/reset-password "$TK1" '{"newPassword":"Reset12345"}' 403 "Teacher cannot reset passwords"
req POST /teachers/$T1ID/reset-password "$ADMIN" '{"newPassword":"Reset12345"}' '200|204' "Admin resets teacher 1 password"
req POST /auth/login "" '{"username":"teacher01","password":"Reset12345"}' 200 "Teacher 1 logs in with reset password"
TK1B=$(jget "$BODY" data.token)

req POST /auth/logout "$TK1B" "" 204 "Teacher 1 logout"
req GET /auth/me "$TK1B" "" 401 "Token revoked after logout"
req POST /auth/logout "$ADMIN" "" 204 "Admin logout"
req GET /auth/me "$ADMIN" "" 401 "Admin token revoked after logout"

# =====================================================================
echo
echo "=============================================="
echo "  RESULT: $PASS passed, $FAIL failed"
echo "=============================================="
[ "$FAIL" -gt 0 ] && echo "Server log: server.log"
[ "$FAIL" -eq 0 ]
exit $?