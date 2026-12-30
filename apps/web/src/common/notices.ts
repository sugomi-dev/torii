import { useSyncExternalStore } from "react";

/** Notices of the browser, about a review that needs the user. Kept in this browser, because the permission is too. */
const KEY = "torii-notices";
const listeners = new Set<() => void>();
const supported = "Notification" in window;

export type NoticeState = "on" | "off" | "blocked" | "unsupported";
function current(): NoticeState {
  if (!supported) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && localStorage.getItem(KEY) === "on" ? "on" : "off";
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useNotices = () => useSyncExternalStore(subscribe, current);

export async function setNotices(on: boolean) {
  if (on) await Notification.requestPermission();
  localStorage.setItem(KEY, on ? "on" : "off");
  for (const listener of listeners) listener();
}

/** Nothing when the user is already looking at Torii. */
export function notify(title: string, body: string, id: string) {
  if (current() !== "on" || document.hasFocus()) return;
  const notice = new Notification(title, { body, tag: id });
  notice.onclick = () => { window.focus(); location.hash = id; notice.close(); };
}
