import React from 'react';

export function OverviewSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="cmd-card rounded-2xl p-4 sm:p-5">
            <div className="skeleton h-3 w-24 rounded" />
            <div className="skeleton mt-3 h-7 w-32 rounded-lg" />
            <div className="skeleton mt-2 h-2.5 w-20 rounded" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div className="cmd-card rounded-2xl p-5 lg:col-span-2">
          <div className="skeleton h-4 w-36 rounded" />
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="rounded-xl bg-white/[0.025] p-3">
                <div className="skeleton h-2.5 w-16 rounded" />
                <div className="skeleton mt-2 h-5 w-20 rounded" />
              </div>
            ))}
          </div>
        </div>
        <div className="cmd-card rounded-2xl p-5">
          <div className="skeleton h-4 w-32 rounded" />
          <div className="mt-3 space-y-2.5">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="skeleton h-11 w-full rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ListSkeleton({ rows = 5 }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="cmd-card flex items-center justify-between gap-3 rounded-2xl px-4 py-3.5"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="skeleton h-9 w-9 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="skeleton h-3.5 w-36 max-w-[60%] rounded" />
              <div className="skeleton h-2.5 w-52 max-w-[85%] rounded" />
            </div>
          </div>
          <div className="skeleton h-7 w-16 shrink-0 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

export function CardGridSkeleton({ cards = 6 }) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="cmd-card space-y-3 rounded-2xl p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-2">
              <div className="skeleton h-4 w-28 rounded" />
              <div className="skeleton h-2.5 w-36 rounded" />
            </div>
            <div className="skeleton h-5 w-14 rounded-md" />
          </div>
          <div className="skeleton h-10 w-full rounded-xl" />
          <div className="flex gap-2">
            <div className="skeleton h-8 flex-1 rounded-lg" />
            <div className="skeleton h-8 flex-1 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}
