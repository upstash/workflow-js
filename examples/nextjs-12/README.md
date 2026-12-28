# Upstash Workflow with Nextjs 12 Example

This example is for testing the compatibility of Upstash Workflow with older versions of Nextjs and also older Node versions. Our CI will use this example for testing Workflow with Node 18.

## Development

1. Install the dependencies

```bash
npm install
```

2. [Start the QStash development server](https://upstash.com/docs/workflow/howto/local-development/development-server):

```bash
npx @upstash/qstash-cli@latest dev
```

3. Once you run the development server, you will see `QSTASH_URL` and `QSTASH_TOKEN` environment variables for the local development server. Add these to the `.env.local` file:

```bash
QSTASH_URL="***"
QSTASH_TOKEN="***"
```

When you are deploying your app to production, you don't need to set `QSTASH_URL`. You should only set the `QSTASH_TOKEN` environment variable to the token you get from [Upstash Console](https://console.upstash.com/qstash). Also set `QSTASH_CURRENT_SIGNING_KEY` and `QSTASH_NEXT_SIGNING_KEY`, so that the endpoint only accepts requests signed by QStash. With these keys set, start runs with [`client.trigger`](https://upstash.com/docs/workflow/basics/client/trigger) instead of calling the endpoint directly.

4. Run your app:

```bash
npm run dev
```

5. Send a `POST` request to the `/api/workflow` endpoint. In your requests, you should use `text/plain` header:

```bash
curl -X POST "http://localhost:3001/api/workflow" \
     -H "Content-type: text/plain" \
     -d "my-payload"
```

## Deploying the Project at Vercel

To deploy the project at vercel and try the endpoints, you should start with setting up the project by running:

```
vercel
```