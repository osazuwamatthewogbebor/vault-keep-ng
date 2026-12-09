import { LoaderCircle } from "lucide-react";

export function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return <LoaderCircle aria-hidden="true" className={`animate-spin ${className}`} />;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`sb-skeleton ${className}`} />;
}

export function DashboardSkeleton({ admin = false }: { admin?: boolean }) {
  return (
    <div className="min-h-screen bg-sb-bg">
      <div className="h-16 border-b border-sb-border bg-sb-bg" />
      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6" aria-label="Loading content">
        <section className="grid gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <div className="sb-card space-y-3 p-6" key={index}>
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-3 w-36" />
            </div>
          ))}
        </section>
        <section className="grid gap-6 lg:grid-cols-12">
          {!admin && (
            <div className="space-y-3 lg:col-span-4">
              <Skeleton className="h-4 w-20" />
              {Array.from({ length: 3 }, (_, index) => (
                <Skeleton className="h-20 w-full" key={index} />
              ))}
            </div>
          )}
          <div className={`sb-card space-y-4 p-6 ${admin ? "lg:col-span-12" : "lg:col-span-8"}`}>
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-10 w-full" />
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton className="h-10 w-full" key={index} />
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
