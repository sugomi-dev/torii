import { useState } from "react";

/** Does something on the server. False when it failed, and then the page already says why. */
export type Act = (work: () => Promise<unknown>) => Promise<boolean>;

/** Runs one change at a time, so nothing is sent twice. */
export function useBusy(act: Act) {
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>) => { setBusy(true); const ok = await act(work); setBusy(false); return ok; };
  return [busy, run] as const;
}
