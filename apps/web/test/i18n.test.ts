import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "vitest";
import { serverText } from "../src/common/server-text.ts";

const apps = join(import.meta.dirname, "../..");
const locales = join(apps, "web/public/locales");
const read = (name: string) => JSON.parse(readFileSync(join(locales, name), "utf8"));
const flat = (value: object, prefix = ""): [string, string][] =>
  Object.entries(value).flatMap(([k, v]) => (typeof v === "string" ? [[prefix + k, v] as [string, string]] : flat(v, `${prefix}${k}.`)));
/** The variables and tags of a text, which a translation has to keep. */
const slots = (text: string) => [...text.matchAll(/\{\{\w+\}\}|<\/?\w+>/g)].map(String).sort();

const translations = globSync("*.json", { cwd: locales }).filter((f) => f !== "en.json" && !f.endsWith(".server.json"));

test.each(translations)("%s has every text, with the same variables", (file) => {
  const [en, other] = [new Map(flat(read("en.json"))), new Map(flat(read(file)))];
  assert.deepEqual([...other.keys()].sort(), [...en.keys()].sort());
  for (const [key, text] of en) assert.deepEqual(slots(other.get(key)!), slots(text), key);
});

test.each(translations)("%s covers what the server says to the user", (file) => {
  const dictionary: Record<string, string> = read(file.replace(".json", ".server.json"));
  for (const [from, to] of Object.entries(dictionary)) assert.deepEqual(slots(to), slots(from), from);
  // These only speak in the terminal, which is in English.
  const terminal = /server\/src\/(main|engine|platform\/(service|update))\.ts$|server\/src\/doctor\//;
  const said = globSync("server/src/**/*.ts", { cwd: apps }).filter((f) => !terminal.test(f)).flatMap((f) =>
    [...readFileSync(join(apps, f), "utf8").matchAll(/(?:new Refused\(|detail: |return (?=["`]It works)|label: )("[^"]*"|`(?:[^`$]|\$\{[^}`]*\})*`)/g)]
      .map((m) => m[1]!.slice(1, -1).replace(/\$\{[^}]*\}/g, "500")));
  assert.ok(said.length > 25, `found only ${said.length}`);
  const known = serverText(Object.fromEntries(Object.keys(dictionary).map((k) => [k, "known"])));
  assert.deepEqual(said.filter((text) => known(text) !== "known"), []);
});

test("texts with a variable part are translated, unknown ones are left alone", () => {
  const tr = serverText(read("pt-BR.server.json"));
  assert.equal(tr("Claude Code is not connected, so Codex does this step."), "Claude Code não está conectado, então Codex faz esta etapa.");
  assert.equal(tr("usage limit reached"), "usage limit reached");
});
