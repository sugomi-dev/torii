import { customType } from "drizzle-orm/sqlite-core";

/** The functions of SQLite stop at a NUL, and a broken surrogate has no UTF-8. Both can show up in what a pull request contains. */
const clean = (text: string) => text.replaceAll("\0", "").toWellFormed();

/** Text that may come from a pull request or from an AI. */
export const foreignText = customType<{ data: string; driverData: string }>({ dataType: () => "text", toDriver: clean });

/** JSON that may have such text anywhere in it. */
export const foreignJson = <T>(name?: string) => customType<{ data: T; driverData: string }>({
  dataType: () => "text",
  toDriver: (value) => JSON.stringify(value, (_, v) => (typeof v === "string" ? clean(v) : v)),
  fromDriver: (value) => JSON.parse(value) as T,
})(name!);
