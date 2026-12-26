/**
 * Live updates arrive one row at a time, so adding twenty things from one photo sends twenty
 * changes. Wrapping the reload in this runs it once, shortly after the changes stop (and at least
 * every `maxWait` while they keep coming), instead of once per row.
 */
export function coalesce(fn: () => void, wait = 350, maxWait = 1500): (() => void) & { cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let first = 0;
  const fire = () => {
    timer = null;
    first = 0;
    fn();
  };
  const run = () => {
    const now = Date.now();
    if (!first) first = now;
    if (timer) clearTimeout(timer);
    timer = setTimeout(fire, Math.max(0, Math.min(wait, first + maxWait - now)));
  };
  run.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    first = 0;
  };
  return run;
}
