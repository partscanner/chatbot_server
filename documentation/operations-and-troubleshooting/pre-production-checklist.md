# Operations & Troubleshooting — Pre-Production Checklist

---

## Environment Variables

**Required:**
- `APP_ENV` set to `production`
- `NODE_ENV` set to `production`
- `MONGODB_URI_PROD` configured
- `REDIS_URL_PROD` configured
- `JWT_SECRET_PROD` configured (≥32 characters)

**Provider credentials:**
- `MESSAGING_PROVIDER` set (`meta` or `twilio`)
- Meta: `WHATSAPP_ACCESS_TOKEN_PROD`, `WHATSAPP_PHONE_NUMBER_ID_PROD`, `META_VERIFY_TOKEN_PROD`
- Twilio: `TWILIO_ACCOUNT_SID_PROD`, `TWILIO_AUTH_TOKEN_PROD`, `TWILIO_WHATSAPP_NUMBER_PROD`

**CORS:**
- `ALLOWED_ORIGINS_PROD` configured with production frontend URLs
- No localhost URLs

**SAFE_SEND:**
- `SAFE_SEND_ENABLED_PROD` set to `false` (or unset)

**Feature flags:**
- `AUTO_LINKS_ASYNC_ENABLED_PROD` set to `true` if using worker

**External services:**
- `N8N_WEBHOOK_URL_PROD` configured (if using n8n)
- `GOV_API_URL` configured

---

## Database

**MongoDB:**
- Production instance accessible
- Database name ends with `_prod`
- Agent accounts seeded

---

## Redis

**Redis instance:**
- Production Redis accessible

---

## Processes

**HTTP Server:**
- Configured to start with `npm start`
- Health check endpoint configured

**Worker (if async enabled):**
- Configured to start with `npm run worker`
- Separate process from HTTP server

---

## Health Checks

**HTTP Server:**
- `/health` endpoint accessible
- `/healthz` endpoint returns 200

**Worker:**
- Logs show "WORKER READY"
- No error logs at startup

---

## Provider Configuration

**WhatsApp provider:**
- Webhook URL configured in provider dashboard
- Webhook verification completed

**Twilio Studio (if used):**
- Studio flow configured
- Webhook URL set to production endpoint

---

## Frontend Integration

**CORS:**
- Production frontend URL in `ALLOWED_ORIGINS_PROD`

---

## External Services

**n8n (if used):**
- Webhook accessible from production

**Government API:**
- Accessible from production

---

## Security

**Authentication:**
- JWT secret configured
- Agent accounts created

**Webhook security:**
- Studio webhook secret configured (if used)
- Admin API token configured (if used)

**Environment safety:**
- `/health/env` returns 403 in production
- SAFE_SEND disabled

---

## Smoke Tests

**Environment validation:**
- `npm run smoke:env:prod` passes
- APP_ENV/NODE_ENV consistency
- Database suffix correct (`_prod`)
- CORS localhost check passes
- SAFE_SEND check passes (OFF)
