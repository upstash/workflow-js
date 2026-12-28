# Upstash Workflow Vite Example

This example shows how to use [Upstash Workflow](https://upstash.com/docs/workflow/getstarted) from a Vite app. The React frontend calls a small [Hono](https://hono.dev) server. The server starts a workflow, serves the endpoint that runs its steps, and reads the logs of the run for the frontend.

The QStash token and signing keys stay on the server. Don't trigger workflows from the browser, and don't give these variables a `VITE_` prefix: Vite puts such variables in the bundle that everyone can download.

- `server/index.ts` has the workflow at `/api/workflow`, and the `/api/runs` endpoints for the frontend.
- `src/App.tsx` is the frontend.

## Local Development

Install the dependencies (Node.js 22.12 or later):

```bash
npm install
```

Start the [local QStash server](https://upstash.com/docs/workflow/howto/local-development/development-server). It prints the credentials to use with it:

```bash
npx @upstash/qstash-cli@latest dev
```

Copy `.env.example` to `.env`, fill in the credentials and start the app:

```bash
npm run dev
```

Open http://localhost:5173 and start the workflow. The steps show up as they finish, with a pause of three seconds in the middle.

## Production

`npm run build` builds the frontend and `npm start` serves it together with the API on port 3001.

Use the credentials from the [Upstash Console](https://console.upstash.com/qstash) and set `PUBLIC_URL` to the public URL of the server. To try the hosted QStash from your machine, start a tunnel (`ngrok http 3001`) and set `PUBLIC_URL` to its URL.
