export default function Home() {
  return (
    <main className="mx-auto max-w-160 px-4 py-12">
      <h1 className="text-2xl font-semibold">User onboarding workflow</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        Creates a Stripe trial for every new Clerk user and emails them while the
        trial runs. This app has no UI of its own: Clerk and Stripe start the work
        with webhooks.
      </p>

      <ul className="mt-8 divide-y divide-zinc-300 rounded-md border border-zinc-300 bg-white dark:divide-zinc-700 dark:border-zinc-700 dark:bg-zinc-900">
        <li className="p-3">
          <code>POST /api/workflow/onboarding</code>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Add this URL to Clerk and select the user.created event.
          </p>
        </li>
        <li className="p-3">
          <code>POST /api/workflow/stripe</code>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Add this URL to Stripe and select the payment_method.attached event.
          </p>
        </li>
      </ul>

      <nav className="mt-8 flex flex-wrap gap-4 text-sm text-zinc-600 dark:text-zinc-400">
        <a
          className="underline underline-offset-4"
          href="https://github.com/upstash/workflow-js/tree/main/examples/nextjs-webhook-stripe"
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
