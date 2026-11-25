import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col justify-center px-6">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="mt-2 text-sm text-ink-2">The page you are looking for does not exist.</p>
      <div className="mt-4"><Link className="btn btn-secondary" href="/">Go home</Link></div>
    </main>
  );
}
