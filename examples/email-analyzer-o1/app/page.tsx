export default function Home() {
  return (
    <main className="mx-auto max-w-160 px-4 py-12">
      <h1 className="text-2xl font-semibold">Email analyzer</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        Reads a forwarded email and its PDF attachment, asks an OpenAI model for a
        reply and sends the suggestion back. This app has no UI of its own: Zapier
        starts the workflow through QStash.
      </p>

      <ul className="mt-8 divide-y divide-zinc-300 rounded-md border border-zinc-300 bg-white dark:divide-zinc-700 dark:border-zinc-700 dark:bg-zinc-900">
        <li className="p-3">
          <code>POST /api/analyze</code>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Your Zap triggers this workflow through QStash. The setup guide has the steps.
          </p>
        </li>
      </ul>

      <nav className="mt-8 flex flex-wrap gap-4 text-sm text-zinc-600 dark:text-zinc-400">
        <a
          className="underline underline-offset-4"
          href="https://github.com/upstash/workflow-js/tree/main/examples/email-analyzer-o1"
        >
          Setup guide
        </a>
        <a className="underline underline-offset-4" href="https://console.upstash.com/workflow">
          Workflow logs
        </a>
      </nav>
    </main>
  );
}
