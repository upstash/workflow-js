export default function HomePage() {
  return (
    <main className="mx-auto max-w-160 px-4 py-12">
      <h1 className="text-2xl font-semibold">Upstash Workflow CI</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        This app has the workflow endpoints which the integration tests of
        workflow-js call. It has no UI. To try Upstash Workflow in a Next.js app,
        see the{' '}
        <a
          className="underline underline-offset-4"
          href="https://github.com/upstash/workflow-js/tree/main/examples/nextjs"
        >
          nextjs example
        </a>
        .
      </p>
    </main>
  )
}
