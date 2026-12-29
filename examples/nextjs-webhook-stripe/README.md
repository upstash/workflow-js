# Upstash Workflow Next.js Example with Webhooks

This example demonstrates how to use Upstash Workflow with Next.js to handle Clerk webhook events, manage Stripe subscriptions, and send automated emails.

## Features

- Webhook handling for Clerk user events
- Stripe customer and subscription management
- Automated email sending with Resend
- Trial period management
- Event-driven workflow orchestration

## Prerequisites

- Clerk account and API keys
- Stripe account and API keys
- Resend account and API key
- Upstash account and QStash credentials

## Development

1. Install the dependencies

```bash
npm install
```

2. Copy `.env.example` to `.env.local` and fill it in:

| Variable | Value |
| --- | --- |
| `QSTASH_URL`, `QSTASH_TOKEN` | Printed by the [QStash development server](https://upstash.com/docs/workflow/howto/local-development/development-server) (`npx @upstash/qstash-cli@latest dev`). In production, set only the token, from the [Upstash Console](https://console.upstash.com/qstash). |
| `UPSTASH_WORKFLOW_URL` | Only for local development: `http://localhost:3000`. |
| `NEXT_PUBLIC_URL` | URL of your app, used for the links in the emails. |
| `CLERK_WEBHOOK_SECRET` | Signing secret of the Clerk webhook for `/api/workflow/onboarding`, with the `user.created` event. |
| `STRIPE_SECRET_KEY` | Secret key of your Stripe account. |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the Stripe webhook for `/api/workflow/stripe`, with the `payment_method.attached` event. |
| `STRIPE_PRICE_ID` | Id of the recurring price which the trial is for. |
| `RESEND_API_KEY` | API key of Resend. Change the `from` addresses in the onboarding workflow to a domain you verified. |

Don't set `QSTASH_CURRENT_SIGNING_KEY` and `QSTASH_NEXT_SIGNING_KEY`: Clerk calls the onboarding workflow directly, so the first request is signed by Clerk and not by QStash. This also means that the requests for the later steps are not verified. To verify them, receive the webhook in a separate route, start the workflow there with [`client.trigger`](https://upstash.com/docs/workflow/basics/client/trigger), and set the signing keys.

3. To receive webhooks on your computer, open a tunnel to your development server and use its URL in the Clerk and Stripe dashboards:

```bash
ngrok http 3000
```

4. Start the development server.

```bash
npm run dev
```

Then, create a user in Clerk to start the workflow. You can use the `create-user.sh` script in the `sh` folder.

```bash
./sh/create-user.sh
```

## Workflow Steps

The example implements the following workflow:

1. Validate incoming Clerk webhook on `/api/workflow/onboarding` endpoint
2. Process user creation events
3. Create Stripe customer
4. Send welcome email
5. Set up trial subscription
6. Wait for `await-payment-method` event. If a payment method is added to user, `/api/workflow/stripe` endpoint will be triggered by the Stripe webhook.
7. Handle trial period completion
8. Send appropriate follow-up emails
