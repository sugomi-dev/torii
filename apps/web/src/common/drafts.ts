import { useEffect, useState } from "react";

/** Survives leaving the review and coming back, until the page is reloaded. */
const drafts = new Map<string, unknown>();
export function useDraft<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => (drafts.has(key) ? (drafts.get(key) as T) : initial));
  useEffect(() => { drafts.set(key, value); }, [key, value]);
  return [value, setValue] as const;
}
