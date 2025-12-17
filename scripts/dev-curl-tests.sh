#!/bin/bash
# dev-curl-tests.sh - Local cURL tests for Twilio webhook
#
# Phase 4: Test health endpoints and Twilio-style webhook POSTs
#
# Prerequisites:
#   - Server running: APP_ENV=development node src/server.js
#   - SAFE_SEND=true with TEST_WHATSAPP_TO configured
#   - MESSAGING_PROVIDER=twilio
#
# Usage:
#   bash scripts/dev-curl-tests.sh
#   ./scripts/dev-curl-tests.sh  # if executable

set -e

# Configuration (override via environment)
PORT="${PORT:-3000}"
API_BASE_PATH="${API_BASE_PATH:-/dev}"

# Test phone number - replace with your TEST_WHATSAPP_TO value (digits only)
# This must match WHATSAPP_RECIPIENT_ALLOWLIST for SAFE_SEND to allow replies
TEST_PHONE="${TEST_WHATSAPP_TO:-9725XXXXXXXX}"

echo "╔══════════════════════════════════════════════════════════════════╗"
echo "║                     DEV CURL TESTS                               ║"
echo "╚══════════════════════════════════════════════════════════════════╝"
echo ""
echo "PORT:          ${PORT}"
echo "API_BASE_PATH: ${API_BASE_PATH}"
echo "TEST_PHONE:    ${TEST_PHONE}"
echo ""
echo "──────────────────────────────────────────────────────────────────"

# ─────────────────────────────────────────────────────────────────────────────
# Test 1: Health at root /health
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo "📍 TEST 1: GET /health (root)"
echo "──────────────────────────────────────────────────────────────────"

HEALTH_ROOT=$(curl -s -w "\n%{http_code}" "http://localhost:${PORT}/health")
HEALTH_ROOT_STATUS=$(echo "$HEALTH_ROOT" | tail -n1)
HEALTH_ROOT_BODY=$(echo "$HEALTH_ROOT" | head -n -1)

echo "Status: ${HEALTH_ROOT_STATUS}"
echo "Body:   ${HEALTH_ROOT_BODY}"

if [ "$HEALTH_ROOT_STATUS" = "200" ]; then
  echo "✅ /health returned 200"
else
  echo "❌ /health returned ${HEALTH_ROOT_STATUS}"
fi

# ─────────────────────────────────────────────────────────────────────────────
# Test 2: Health at ${API_BASE_PATH}/health
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo "📍 TEST 2: GET ${API_BASE_PATH}/health"
echo "──────────────────────────────────────────────────────────────────"

HEALTH_BASE=$(curl -s -w "\n%{http_code}" "http://localhost:${PORT}${API_BASE_PATH}/health")
HEALTH_BASE_STATUS=$(echo "$HEALTH_BASE" | tail -n1)
HEALTH_BASE_BODY=$(echo "$HEALTH_BASE" | head -n -1)

echo "Status: ${HEALTH_BASE_STATUS}"
echo "Body:   ${HEALTH_BASE_BODY}"

if [ "$HEALTH_BASE_STATUS" = "200" ]; then
  echo "✅ ${API_BASE_PATH}/health returned 200"
else
  echo "❌ ${API_BASE_PATH}/health returned ${HEALTH_BASE_STATUS}"
fi

# ─────────────────────────────────────────────────────────────────────────────
# Test 3: Twilio Webhook POST (JSON)
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo "📍 TEST 3: POST ${API_BASE_PATH}/whatsapp/webhook (JSON)"
echo "──────────────────────────────────────────────────────────────────"

WEBHOOK_JSON=$(curl -s -w "\n%{http_code}" -X POST "http://localhost:${PORT}${API_BASE_PATH}/whatsapp/webhook" \
  -H "Content-Type: application/json" \
  -d "{
    \"provider\": \"twilio\",
    \"MessageSid\": \"SM00000000000000000000000000000001\",
    \"AccountSid\": \"ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx\",
    \"Body\": \"hola from JSON test\",
    \"From\": \"whatsapp:+${TEST_PHONE}\",
    \"To\": \"whatsapp:+14155238886\",
    \"WaId\": \"${TEST_PHONE}\",
    \"ProfileName\": \"Dev Test JSON\"
  }")

WEBHOOK_JSON_STATUS=$(echo "$WEBHOOK_JSON" | tail -n1)
WEBHOOK_JSON_BODY=$(echo "$WEBHOOK_JSON" | head -n -1)

echo "Status: ${WEBHOOK_JSON_STATUS}"
echo "Body:   ${WEBHOOK_JSON_BODY}"

if [ "$WEBHOOK_JSON_STATUS" = "200" ]; then
  echo "✅ Webhook (JSON) returned 200"
else
  echo "⚠️  Webhook (JSON) returned ${WEBHOOK_JSON_STATUS}"
fi

# ─────────────────────────────────────────────────────────────────────────────
# Test 4: Twilio Webhook POST (x-www-form-urlencoded)
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo "📍 TEST 4: POST ${API_BASE_PATH}/whatsapp/webhook (form-urlencoded)"
echo "──────────────────────────────────────────────────────────────────"

WEBHOOK_FORM=$(curl -s -w "\n%{http_code}" -X POST "http://localhost:${PORT}${API_BASE_PATH}/whatsapp/webhook" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  --data "MessageSid=SM00000000000000000000000000000002" \
  --data "AccountSid=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" \
  --data "Body=hola from form test" \
  --data "From=whatsapp:+${TEST_PHONE}" \
  --data "To=whatsapp:+14155238886" \
  --data "WaId=${TEST_PHONE}" \
  --data "ProfileName=Dev+Test+Form")

WEBHOOK_FORM_STATUS=$(echo "$WEBHOOK_FORM" | tail -n1)
WEBHOOK_FORM_BODY=$(echo "$WEBHOOK_FORM" | head -n -1)

echo "Status: ${WEBHOOK_FORM_STATUS}"
echo "Body:   ${WEBHOOK_FORM_BODY}"

if [ "$WEBHOOK_FORM_STATUS" = "200" ]; then
  echo "✅ Webhook (form) returned 200"
else
  echo "⚠️  Webhook (form) returned ${WEBHOOK_FORM_STATUS}"
fi

# ─────────────────────────────────────────────────────────────────────────────
# Summary
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo "══════════════════════════════════════════════════════════════════"
echo "SUMMARY"
echo "══════════════════════════════════════════════════════════════════"

PASS_COUNT=0
FAIL_COUNT=0

[[ "$HEALTH_ROOT_STATUS" = "200" ]] && ((PASS_COUNT++)) || ((FAIL_COUNT++))
[[ "$HEALTH_BASE_STATUS" = "200" ]] && ((PASS_COUNT++)) || ((FAIL_COUNT++))
[[ "$WEBHOOK_JSON_STATUS" = "200" ]] && ((PASS_COUNT++)) || ((FAIL_COUNT++))
[[ "$WEBHOOK_FORM_STATUS" = "200" ]] && ((PASS_COUNT++)) || ((FAIL_COUNT++))

echo "Passed: ${PASS_COUNT}"
echo "Failed: ${FAIL_COUNT}"
echo ""

if [ "$FAIL_COUNT" -eq 0 ]; then
  echo "✅ All tests passed!"
  exit 0
else
  echo "⚠️  Some tests did not return 200. Check server logs for details."
  echo ""
  echo "💡 Tips:"
  echo "   - Ensure server is running: APP_ENV=development node src/server.js"
  echo "   - Check TEST_WHATSAPP_TO matches WHATSAPP_RECIPIENT_ALLOWLIST"
  echo "   - Webhook may return 200 even if message processing fails internally"
  exit 1
fi

