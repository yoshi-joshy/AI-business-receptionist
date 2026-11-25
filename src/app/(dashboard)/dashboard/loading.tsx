export default function Loading() {
  return (
    <div role="status" aria-label="Loading">
      <div className="skeleton h-7 w-40" />
      <div className="mt-6 grid gap-3 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-20" />)}</div>
      <div className="skeleton mt-4 h-72" />
    </div>
  );
}
