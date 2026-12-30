import { locale } from "../common/i18n.ts";

export function ago(at: number, now: number) {
  const relative = new Intl.RelativeTimeFormat(locale(), { numeric: "auto", style: "short" });
  const minutes = Math.round((at - now) / 60_000);
  if (minutes > -60) return relative.format(Math.min(0, minutes), "minute");
  return minutes > -60 * 24 ? relative.format(Math.round(minutes / 60), "hour") : relative.format(Math.round(minutes / 60 / 24), "day");
}
