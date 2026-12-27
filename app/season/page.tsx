"use client";

import { useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { AuthGate } from "@/components/AuthGate";
import { AppShell } from "@/components/AppShell";
import { HouseholdLoading, PageHeader } from "@/components/common/PageHeader";
import { SeasonalList, useSeasonal } from "@/components/home/SeasonalReminders";
import { useHousehold } from "@/lib/hooks/useHousehold";
import { Notice } from "@/components/ui/Notice";
import { Toast, type ToastData } from "@/components/ui/Toast";
import { IconCheck, IconPlus } from "@/components/ui/icons";
import { AddJobSheet } from "@/components/home/AddJobSheet";
import { SectionLabel } from "@/components/AppShell";
import { ListArt } from "@/components/lists/ListArt";
import { SEASONS, seasonArt } from "@/lib/domain/listArt";

export default function SeasonPage() {
  return <AuthGate>{(session) => <Season session={session} />}</AuthGate>;
}

function Season({ session }: { session: Session }) {
  const { current, places, members, error } = useHousehold(session);
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);
  const seasonal = useSeasonal(current?.householdId, places, setToast);

  return (
    <AppShell>
      <PageHeader
        title={`${seasonal.season} jobs`}
        back={{ href: "/lists/", label: "Lists" }}
        art={seasonArt(seasonal.season).art}
        sub="Jobs that come round each year: ones for the places you have, and your own. Tick one off and it's gone for everyone until next time."
      />
      {error ? <Notice>{error}</Notice> : null}
      {!current || !places || !seasonal.shown ? (
        <HouseholdLoading />
      ) : seasonal.shown.length > 0 ? (
        <SeasonalList seasonal={seasonal} places={places} />
      ) : (
        <p className="flex items-center gap-2.5 rounded-2xl border border-line bg-card px-4 py-3 text-[14.5px] text-mute">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ok-bg text-ok" aria-hidden="true">
            <IconCheck className="size-3.5" />
          </span>
          All done for now. The next ones will appear here when their time comes.
        </p>
      )}
      {current ? (
        <button
          onClick={() => setAdding(true)}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-line font-display text-[15px] font-bold text-leaf transition hover:bg-sunk/50"
        >
          <IconPlus className="size-[18px]" /> Add a job
        </button>
      ) : null}
      {current && places ? (
        <section aria-labelledby="year-h" className="flex flex-col gap-2.5">
          <SectionLabel id="year-h">Through the year</SectionLabel>
          {/* Every season's jobs stay here to look at, whatever the time of year. */}
          <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-2.5">
            {SEASONS.map((s) => {
              const jobs = [...seasonal.year[s].map((j) => j.title), ...(seasonal.ownYear[s] ?? []).map((j) => j.text)];
              const now = s === seasonal.season;
              return (
                <li key={s} className={`relative flex min-h-[92px] flex-col gap-1 rounded-[var(--radius-card)] p-3.5 pr-16 ${seasonArt(s).tint}`}>
                  <ListArt src={seasonArt(s).art} className="absolute top-2.5 right-2.5 size-12" />
                  <h3 className="font-display text-[15px] leading-snug font-bold text-fg">
                    {s}
                    {now ? <span className="ml-2 rounded-full bg-card/70 px-2 py-0.5 align-[1px] text-[11.5px] font-bold text-forest">Now</span> : null}
                  </h3>
                  {now && seasonal.shown ? (
                    // This season's card says which jobs are still to do and which are ticked, so it never
                    // lists a job that the "All done for now" note above has already cleared.
                    <NowJobs jobs={jobs} open={new Set(seasonal.shown.map((j) => j.title))} done={seasonal.doneTitles} />
                  ) : (
                    <p className="text-[13.5px] leading-snug text-fg/75">{jobs.length === 0 ? "Nothing yet" : jobs.join(" · ")}</p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {current ? (
        <AddJobSheet
          open={adding}
          onClose={() => setAdding(false)}
          season={seasonal.season}
          householdId={current.householdId}
          withFamily={members.some((m) => m.role === "family")}
          onAdded={(title) => {
            setAdding(false);
            seasonal.reload();
            setToast({ id: Date.now(), message: `Added to ${title}` });
          }}
        />
      ) : null}
      <Toast toast={toast} onDone={() => setToast(null)} />
    </AppShell>
  );
}

function NowJobs({ jobs, open, done: ticked }: { jobs: string[]; open: Set<string>; done: Set<string> }) {
  if (jobs.length === 0) return <p className="text-[13.5px] leading-snug text-fg/75">Nothing yet</p>;
  const todo = jobs.filter((j) => open.has(j));
  const done = jobs.filter((j) => !open.has(j) && ticked.has(j));
  // Not due yet this season (or hidden for a week): they come back on their own.
  const later = jobs.filter((j) => !open.has(j) && !ticked.has(j));
  return (
    <span className="flex flex-col gap-0.5 text-[13.5px] leading-snug text-fg/75">
      {todo.length > 0 ? <span>To do: {todo.join(" · ")}</span> : null}
      {later.length > 0 ? <span>Later: {later.join(" · ")}</span> : null}
      {done.length > 0 ? (
        <span>
          <IconCheck className="mr-1 inline size-3.5 align-[-2px] text-ok" aria-hidden="true" />
          Done: {done.join(" · ")}
        </span>
      ) : null}
    </span>
  );
}
