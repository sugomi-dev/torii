import { customType } from "drizzle-orm/pg-core";

/** Postgres refuses NUL and broken surrogates, and both can show up in what a pull request contains. */
const clean = (text: string) => text.replaceAll("\0", "").toWellFormed();

/** Text that may come from a pull request or from an AI. */
export const foreignText = customType<{ data: string }>({ dataType: () => "text", toDriver: clean });

/** JSON that may have such text anywhere in it. */
export const foreignJson = <T>(name?: string) => customType<{ data: T }>({
  dataType: () => "jsonb",
  toDriver: (value) => JSON.stringify(value, (_, v) => (typeof v === "string" ? clean(v) : v)),
})(name!);
