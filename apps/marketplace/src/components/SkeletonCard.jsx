export default function SkeletonCard() {
  return (
    <div className="overflow-hidden rounded-2xl ring-1 ring-stone-200/80">
      <div className="aspect-[4/3] animate-pulse bg-stone-200" />
      <div className="space-y-3 p-4">
        <div className="h-4 w-3/4 animate-pulse rounded bg-stone-200" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-stone-100" />
        <div className="h-3 w-1/3 animate-pulse rounded bg-stone-100" />
      </div>
    </div>
  );
}
