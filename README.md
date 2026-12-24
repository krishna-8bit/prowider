# Prowider — MERN Lead Generation & Automatic Distribution

A full-stack practical assignment implementation using **React (Vite), Express, Node.js, MongoDB Atlas and Mongoose**.

> **Assignment stack note:** The supplied evaluation brief explicitly lists Next.js (React) for the frontend. This repository uses React + Vite because it is the requested MERN architecture. Confirm that the evaluator accepts React + Vite before submitting; if the stack requirement is strict, migrate the client to Next.js while retaining the MongoDB models and allocation services.

## Features

- Public `/request-service` enquiry form.
- Database-level duplicate protection for `(mobileNumber, service)`.
- Three-provider allocation rules with mandatory providers and persistent fair rotation.
- Monthly quota limit of 10 per provider.
- Pending allocations with a recorded reason if a mandatory provider is unavailable or there is insufficient eligible capacity.
- Common dashboard for all eight providers, including search, service filtering, pagination and automatic refresh every three seconds.
- Subscription payment records and a signed payment webhook simulation.
- HMAC-SHA256 webhook signature verification and event-id idempotency.
- Protected `/test-tools` page for one, 10 and 20 concurrent lead submissions, payment simulations, quota inspection, pending allocation retry and failed notification retry.
- Notification records are created with assignments. SMTP is optional; without SMTP, a development console adapter records simulated sends. The test panel can force notification failures to exercise retry handling.

## Architecture

```text
client/                         server/
  React + Vite                   Express API
  React Router                   Mongoose models
  Customer enquiry form          Allocation service
  Provider dashboard             Payment/webhook service
  Protected test tools           Notification service
          |                            |
          +----------- HTTP -----------+
                                       |
                                  MongoDB Atlas
```

The backend is organized into routes, services, models, middleware, configuration and utility modules. Business logic is not implemented inside React components.

## Prerequisites

- Node.js 20 or newer (recommended).
- npm.
- A MongoDB Atlas cluster or another MongoDB deployment configured as a **replica set**. Multi-document transactions are required by the allocation and payment flows. MongoDB Atlas clusters support transactions; a standalone local `mongod` does not.

## Local setup

### 1. Configure MongoDB and environment variables

Create a database and database user in MongoDB Atlas. Add your development IP to the Atlas network access list. Copy the server environment template:

```bash
cd server
cp .env.example .env
```

Set these values in `server/.env`:

```env
PORT=5000
NODE_ENV=development
CLIENT_URL=http://localhost:5173
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>/<database>?retryWrites=true&w=majority
TEST_TOOLS_TOKEN=replace-with-a-long-random-token
PAYMENT_WEBHOOK_SECRET=replace-with-another-long-random-secret
```

Keep `.env` private. Do not commit it. Use different secrets in development and production.

### 2. Install dependencies

From the repository root:

```bash
npm run install:all
```

### 3. Seed services and providers

```bash
npm run seed
```

The idempotent seed creates three services, eight providers, and one rotation cursor per service. It does not delete existing leads or assignments.

### 4. Run the API

```bash
npm run dev:server
```

The API runs at `http://localhost:5000`. Check `GET /api/health`.

### 5. Configure and run the React client

In a second terminal:

```bash
cd client
cp .env.example .env
```

Set the same testing token in `client/.env` as in `server/.env`:

```env
VITE_API_URL=http://localhost:5000/api
```

Then run:

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

## Important implementation details

### Provider allocation rules

| Service | Mandatory provider(s) | Rotation candidates |
|---|---|---|
| Service 1 | Provider 1 | Providers 2, 3, 4 — choose 2 |
| Service 2 | Provider 5 | Providers 6, 7, 8 — choose 2 |
| Service 3 | Providers 1 and 4 | Providers 2, 3, 5, 6, 7, 8 — choose 1 |

Each successful allocation creates exactly three unique `LeadAssignment` records. The allocation cursor is stored in MongoDB, so rotation state survives server restarts. Providers are selected only when active and below their current monthly quota. The monthly quota period is UTC `YYYY-MM`; stale provider usage is reset transactionally when allocation runs or dashboard quota data is read.

### Concurrency and consistency

- A unique compound index on `Lead(mobileNumber, service)` is the final duplicate-enquiry guard. A frontend or application pre-check is not relied upon for correctness.
- The allocation transaction creates the lead, resets stale quota periods, checks mandatory and rotating candidates, conditionally reserves quota, advances the rotation cursor, inserts assignments and creates notification rows.
- Provider quota reservation uses a conditional atomic update (`monthlyUsage < quotaLimit`). If a reservation loses a race, the transaction aborts and is retried. A transaction is all-or-nothing, so no partial assignments remain.
- A unique compound index on `LeadAssignment(lead, provider)` prevents assigning the same lead to one provider more than once.
- MongoDB transactions require a replica set and should be tested against the same deployment topology used in production.

### Pending allocations

If a mandatory provider is missing, inactive or out of quota, or there are not enough eligible rotation candidates, the lead is saved with `allocationStatus: "pending"` and an explanatory `allocationReason`. The system does not skip a mandatory provider. The protected testing panel can retry pending allocations after availability or quota changes.

### Dashboard updates

The dashboard calls the database-backed API every three seconds. It refreshes provider lead lists, usage and remaining quota without requiring a page reload. Polling was chosen to keep deployment simple for this assignment; Server-Sent Events or WebSockets could replace it later.

### Payment webhook security

`POST /api/webhook/payment-success` expects the raw JSON request body and an `X-Webhook-Signature` header formatted as `sha256=<hex HMAC>`. The HMAC is SHA-256 over the exact raw request bytes using `PAYMENT_WEBHOOK_SECRET`.

The webhook records event history and uses a unique `PaymentEvent.eventId` index. A duplicate event id does not re-activate the subscription or reset quota again. Only a verified `payment.succeeded` event for a pending payment activates the subscription and resets that provider's monthly usage to zero (quota limit remains 10). A verified `payment.failed` event marks the payment failed and does not activate the subscription. A frontend success state alone never activates a subscription.

The test panel can simulate valid success, failure, a repeated webhook event and an invalid signature. The simulator runs through the same signature-verification and processing service as the HTTP webhook route.

### Notifications and recovery

The assignment and its notification row are committed together. Notification delivery happens after the transaction commits, so an email error does not delete a lead or assignment. Failed sends are recorded with attempts and an error message. Retrying updates the existing notification record and never creates another assignment.

For real email delivery, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM` in `server/.env`. Without SMTP configuration, the development console adapter logs a preview and records a simulated send. Use the test tool's "Generate lead + fail notification" button to create failed notification records and then retry them.

## Routes

### Public API

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | API and database health |
| GET | `/api/services` | List available services |
| POST | `/api/leads` | Validate, save and distribute a customer enquiry |
| GET | `/api/dashboard/providers` | Provider dashboard with `search`, `service`, `page`, `limit` query parameters |
| POST | `/api/subscribe` | Create a pending subscription payment for `{ "providerId": "..." }` |
| POST | `/api/webhook/payment-success` | Process signed payment success/failure event |

Example enquiry body:

```json
{
  "customerName": "Aarav Kumar",
  "mobileNumber": "9876543210",
  "city": "Visakhapatnam",
  "serviceCode": "SERVICE_1",
  "description": "I need help with the requested service."
}
```

Webhook body example (send `Content-Type: application/json` and a valid `X-Webhook-Signature`):

```json
{
  "eventId": "evt_unique_123",
  "paymentId": "<payment-document-id>",
  "type": "payment.succeeded"
}
```

Accepted event types are `payment.succeeded` and `payment.failed`.

### Protected testing API

All `/api/test-tools/*` endpoints require `Authorization: Bearer <TEST_TOOLS_TOKEN>`.

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/test-tools/leads` | Generate one test lead. Optional `serviceCode` and `simulateNotificationFailure` |
| POST | `/api/test-tools/leads/bulk` | Generate 10 or 20 simultaneous leads using `{ "count": 10 }` or `{ "count": 20 }` |
| GET | `/api/test-tools/quotas` | Inspect provider quotas |
| GET | `/api/test-tools/pending` | Inspect pending allocations |
| POST | `/api/test-tools/retry-allocation/:leadId` | Retry one pending allocation |
| GET | `/api/test-tools/notifications/failed` | List failed notifications |
| POST | `/api/test-tools/retry-notification/:notificationId` | Retry one failed notification |
| PATCH | `/api/test-tools/providers/:providerId/status` | Toggle provider activity using `{ "isActive": false }` |
| POST | `/api/test-tools/payments/create` | Create a pending payment for `{ "providerId": "..." }` |
| POST | `/api/test-tools/payments/simulate` | Simulate signed success/failure/duplicate/invalid webhook events |
| GET | `/api/test-tools/payments/history` | Inspect payments and webhook event history |

Example simulation request:

```json
{
  "paymentId": "<payment-document-id>",
  "status": "success",
  "duplicate": true,
  "invalidSignature": false
}
```

## Deployment

This is a two-service deployment because it is a Vite + Express MERN app:

1. Create a MongoDB Atlas production database on a replica-set-backed cluster.
2. Deploy `server/` as a Node web service (for example, Render). Set `MONGODB_URI`, `CLIENT_URL`, `TEST_TOOLS_TOKEN`, `PAYMENT_WEBHOOK_SECRET` and optional SMTP variables. Set the start command to `npm start`.
3. Run `npm run seed` against the production database once. You can run it locally with the production `MONGODB_URI`, or through a one-off deploy shell.
4. Deploy `client/` as a static site (for example, Vercel). Set `VITE_API_URL` to the deployed API base plus `/api` and `VITE_TEST_TOOLS_TOKEN` to the same token if the protected test page is to be used in the demo.
5. Set server `CLIENT_URL` to the deployed frontend origin.
6. Configure the payment gateway simulator/test caller to post raw JSON to `/api/webhook/payment-success` and calculate the HMAC using the shared secret.

**Security note:** Vite environment variables are embedded in the browser bundle. The test token is therefore visible to anyone who can inspect the deployed client. For a public evaluation demo, use a temporary low-privilege token and rotate it after evaluation. For production, replace this design with authenticated admin sessions or server-side access controls; do not ship a reusable secret in a public frontend bundle.

## Known scope limits / before production

- The assignment asks for a working live demo; deployment credentials and hosting access must be supplied by the project owner. This repository is prepared for deployment but is not already deployed.
- The common provider dashboard is an evaluation view, not a real provider-authenticated dashboard.
- The payment workflow is a webhook simulation, not a real payment gateway checkout.
- The test-tool token is a demo protection mechanism, not a replacement for user authentication and role-based access control.
- For a production system, add provider authentication, authorization, request rate limiting, structured logging, monitoring, background job processing, retention policies and automated integration tests.

## GitHub submission checklist

- [ ] Confirm whether React + Vite is accepted instead of the brief's stated Next.js frontend.
- [ ] Deploy the API and frontend.
- [ ] Configure production environment variables and Atlas network access.
- [ ] Run the seed script against the deployed database.
- [ ] Test duplicate submission for the same mobile/service and allowed submission for another service.
- [ ] Generate 10 and 20 simultaneous leads; inspect quotas and pending allocations.
- [ ] Deactivate a mandatory provider and confirm the new lead remains pending.
- [ ] Test successful, failed, duplicate and invalid-signature webhook events.
- [ ] Generate a notification failure and retry it.
- [ ] Restart the API and verify services, providers, cursors, leads and assignments persist.

## Suggested acceptance test sequence

1. Open `/request-service`, submit a Service 1 enquiry and check that Provider 1 plus two rotating providers received it.
2. Submit the same mobile number and Service 1 again; expect HTTP 409. Submit the same mobile number for Service 2; expect it to be accepted.
3. Open `/dashboard`; wait for the newly assigned leads to appear without refreshing the page.
4. In `/test-tools`, deactivate Provider 1, generate a Service 1 lead and confirm it is saved as pending with the mandatory-provider reason. Reactivate Provider 1 and retry the allocation.
5. Generate 10 and then 20 concurrent leads. Inspect quota usage; no provider should exceed 10 for the current quota month. Where a mandatory provider runs out of quota, the affected lead should remain pending.
6. Create a pending subscription payment, simulate a successful webhook, and verify the provider becomes active with monthly usage reset to zero.
7. Send a duplicate webhook delivery and confirm it appears as `duplicate` in event history without another quota reset. Try an invalid signature and confirm it is rejected.
8. Simulate a failed payment and confirm the provider does not become active from that event.
9. Generate a lead with a simulated notification failure, then retry the failed notification. The assignment count should remain unchanged.
10. Restart the API and verify the seeded providers, leads, assignments and allocation cursors are still present.
