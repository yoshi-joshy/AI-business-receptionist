"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col justify-center px-6">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-sm text-ink-2">This page could not be loaded. Please try again.</p>
      <div className="mt-4"><button className="btn btn-secondary" onClick={reset}>Try again</button></div>
    </main>
  );
}
