#!/bin/bash

#############################################################################
# Studio Endpoint Diagnostic Test Script
# 
# Tests all scenarios for Twilio Studio webhook integration
# Run this against DEV to verify endpoint is working correctly
#############################################################################

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Load environment variables from .env if available
if [ -f .env ]; then
  export $(grep -v '^#' .env | grep 'STUDIO_WEBHOOK_SECRET_DEV' | xargs)
fi

# Configuration
BASE_URL="${BASE_URL:-https://chatbot-partscaneer-1.onrender.com}"
STUDIO_SECRET="${STUDIO_WEBHOOK_SECRET_DEV}"

if [ -z "$STUDIO_SECRET" ]; then
  echo -e "${YELLOW}⚠️  Warning: STUDIO_WEBHOOK_SECRET_DEV not set${NC}"
  echo -e "${YELLOW}   Some tests will fail (as expected)${NC}"
  echo -e "${YELLOW}   Set STUDIO_WEBHOOK_SECRET_DEV env var or run from project root with .env file${NC}"
  echo ""
fi

echo "╔════════════════════════════════════════════════════════════════╗"
echo "║          Twilio Studio Endpoint Diagnostic Tests              ║"
echo "╚════════════════════════════════════════════════════════════════╝"
echo ""
echo "Target: $BASE_URL"
echo ""

#############################################################################
# Test 1: Health Check (Root)
#############################################################################

echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${BLUE}Test 1: Health Check (Root)${NC}"
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""
echo "Request: GET /health"
echo ""

RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" "$BASE_URL/health")
HTTP_STATUS=$(echo "$RESPONSE" | grep "HTTP_STATUS:" | cut -d: -f2)
BODY=$(echo "$RESPONSE" | sed '/HTTP_STATUS:/d')

if [ "$HTTP_STATUS" = "200" ]; then
  echo -e "${GREEN}✅ PASS: HTTP $HTTP_STATUS${NC}"
  echo "$BODY" | jq '.'
else
  echo -e "${RED}❌ FAIL: HTTP $HTTP_STATUS${NC}"
  echo "$BODY"
fi

echo ""

#############################################################################
# Test 2: Health Check (/dev/health)
#############################################################################

echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${BLUE}Test 2: Health Check (/dev/health)${NC}"
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""
echo "Request: GET /dev/health"
echo ""

RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" "$BASE_URL/dev/health")
HTTP_STATUS=$(echo "$RESPONSE" | grep "HTTP_STATUS:" | cut -d: -f2)
BODY=$(echo "$RESPONSE" | sed '/HTTP_STATUS:/d')

if [ "$HTTP_STATUS" = "200" ]; then
  echo -e "${GREEN}✅ PASS: HTTP $HTTP_STATUS${NC}"
  echo "$BODY" | jq '.'
  
  # Check apiBasePath
  API_BASE_PATH=$(echo "$BODY" | jq -r '.apiBasePath')
  if [ "$API_BASE_PATH" = "/dev" ]; then
    echo -e "${GREEN}✅ API_BASE_PATH is correctly set to /dev${NC}"
  else
    echo -e "${RED}❌ API_BASE_PATH is wrong: $API_BASE_PATH (expected /dev)${NC}"
  fi
else
  echo -e "${RED}❌ FAIL: HTTP $HTTP_STATUS${NC}"
  echo "$BODY"
fi

echo ""

#############################################################################
# Test 3: Studio Endpoint (No Auth) - Should 403
#############################################################################

echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${BLUE}Test 3: Studio Endpoint (No Auth) - Should 403${NC}"
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""
echo "Request: POST /dev/studio/bot-webhook (no X-Studio-Secret)"
echo ""

RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" \
  -X POST "$BASE_URL/dev/studio/bot-webhook" \
  -H "Content-Type: application/json" \
  -d '{"from":"whatsapp:+972500000000","body":"test"}')
  
HTTP_STATUS=$(echo "$RESPONSE" | grep "HTTP_STATUS:" | cut -d: -f2)
BODY=$(echo "$RESPONSE" | sed '/HTTP_STATUS:/d')

if [ "$HTTP_STATUS" = "403" ]; then
  echo -e "${GREEN}✅ PASS: HTTP $HTTP_STATUS (correctly rejected)${NC}"
  echo "$BODY" | jq '.'
  echo -e "${GREEN}✅ Authentication middleware is working${NC}"
else
  echo -e "${RED}❌ FAIL: HTTP $HTTP_STATUS (expected 403)${NC}"
  echo "$BODY"
fi

echo ""

#############################################################################
# Test 4: Studio Endpoint (JSON + Valid Auth)
#############################################################################

echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${BLUE}Test 4: Studio Endpoint (JSON + Valid Auth)${NC}"
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""
echo "Request: POST /dev/studio/bot-webhook (with X-Studio-Secret)"
echo ""

if [ -z "$STUDIO_SECRET" ]; then
  echo -e "${YELLOW}⚠️  SKIP: STUDIO_WEBHOOK_SECRET_DEV not set${NC}"
else
  RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" \
    -X POST "$BASE_URL/dev/studio/bot-webhook" \
    -H "Content-Type: application/json" \
    -H "X-Studio-Secret: $STUDIO_SECRET" \
    -d '{"from":"whatsapp:+972500000000","body":"שלום"}')
    
  HTTP_STATUS=$(echo "$RESPONSE" | grep "HTTP_STATUS:" | cut -d: -f2)
  BODY=$(echo "$RESPONSE" | sed '/HTTP_STATUS:/d')

  if [ "$HTTP_STATUS" = "200" ]; then
    echo -e "${GREEN}✅ PASS: HTTP $HTTP_STATUS${NC}"
    echo "$BODY" | jq '.'
    
    # Check response format
    HAS_HANDOFF=$(echo "$BODY" | jq -e 'has("handoff")' 2>/dev/null)
    HAS_REPLY=$(echo "$BODY" | jq -e 'has("reply")' 2>/dev/null)
    
    if [ "$HAS_HANDOFF" = "true" ] && [ "$HAS_REPLY" = "true" ]; then
      echo -e "${GREEN}✅ Response format is correct (has handoff and reply)${NC}"
    else
      echo -e "${RED}❌ Response format is wrong (missing handoff or reply)${NC}"
    fi
  else
    echo -e "${RED}❌ FAIL: HTTP $HTTP_STATUS${NC}"
    echo "$BODY"
  fi
fi

echo ""

#############################################################################
# Test 5: Studio Endpoint (Form-Encoded + Valid Auth)
#############################################################################

echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${BLUE}Test 5: Studio Endpoint (Form-Encoded + Valid Auth)${NC}"
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""
echo "Request: POST /dev/studio/bot-webhook (form-encoded)"
echo ""

if [ -z "$STUDIO_SECRET" ]; then
  echo -e "${YELLOW}⚠️  SKIP: STUDIO_WEBHOOK_SECRET_DEV not set${NC}"
else
  RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" \
    -X POST "$BASE_URL/dev/studio/bot-webhook" \
    -H "Content-Type: application/x-www-form-urlencoded" \
    -H "X-Studio-Secret: $STUDIO_SECRET" \
    --data-urlencode "from=whatsapp:+972500000000" \
    --data-urlencode "body=test123")
    
  HTTP_STATUS=$(echo "$RESPONSE" | grep "HTTP_STATUS:" | cut -d: -f2)
  BODY=$(echo "$RESPONSE" | sed '/HTTP_STATUS:/d')

  if [ "$HTTP_STATUS" = "200" ]; then
    echo -e "${GREEN}✅ PASS: HTTP $HTTP_STATUS${NC}"
    echo "$BODY" | jq '.'
    echo -e "${GREEN}✅ Form-encoded parsing works${NC}"
  else
    echo -e "${RED}❌ FAIL: HTTP $HTTP_STATUS${NC}"
    echo "$BODY"
  fi
fi

echo ""

#############################################################################
# Test 6: Wrong URL - Missing /dev Prefix
#############################################################################

echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${BLUE}Test 6: Wrong URL - Missing /dev Prefix (Should 404)${NC}"
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""
echo "Request: POST /studio/bot-webhook (missing /dev)"
echo ""

RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" \
  -X POST "$BASE_URL/studio/bot-webhook" \
  -H "Content-Type: application/json" \
  -d '{"from":"whatsapp:+972500000000","body":"test"}')
  
HTTP_STATUS=$(echo "$RESPONSE" | grep "HTTP_STATUS:" | cut -d: -f2)
BODY=$(echo "$RESPONSE" | sed '/HTTP_STATUS:/d')

if [ "$HTTP_STATUS" = "404" ]; then
  echo -e "${GREEN}✅ PASS: HTTP $HTTP_STATUS (correctly returned 404)${NC}"
  echo "$BODY" | jq '.'
  echo -e "${YELLOW}⚠️  If Twilio Studio shows this error, add /dev prefix to URL${NC}"
else
  echo -e "${RED}❌ FAIL: HTTP $HTTP_STATUS (expected 404)${NC}"
  echo "$BODY"
fi

echo ""

#############################################################################
# Summary
#############################################################################

echo "╔════════════════════════════════════════════════════════════════╗"
echo "║                      Test Summary                              ║"
echo "╚════════════════════════════════════════════════════════════════╝"
echo ""
echo "✅ All curl tests completed"
echo ""
echo "Expected Results:"
echo "  - Test 1: ✅ 200 OK (health check)"
echo "  - Test 2: ✅ 200 OK (health check with /dev)"
echo "  - Test 3: ✅ 403 Forbidden (no auth header)"
echo "  - Test 4: ✅ 200 OK (valid JSON + auth)"
echo "  - Test 5: ✅ 200 OK (valid form-encoded + auth)"
echo "  - Test 6: ✅ 404 Not Found (missing /dev prefix)"
echo ""
echo "If Test 4/5 fail with 403:"
echo "  ❌ Twilio Studio is missing X-Studio-Secret header"
echo "  Fix: Add header to Studio HTTP Request widget"
echo ""
echo "If Test 6 returns 404 in Render logs:"
echo "  ❌ Twilio Studio URL is missing /dev prefix"
echo "  Fix: Change URL to include /dev/studio/bot-webhook"
echo ""
echo "Next Steps:"
echo "  1. Review Render logs to see what Twilio is actually sending"
echo "  2. Look for [StudioAuth] and [StudioWebhook] log entries"
echo "  3. Check if X-Studio-Secret header is present"
echo "  4. Verify URL path includes /dev prefix"
echo ""

