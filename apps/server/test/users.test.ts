import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import { afterAll, test } from "vitest";
import { Slots } from "../src/engines/slots.ts";
import { connect, migrate } from "../src/platform/database.ts";
import { repositoriesOf } from "../src/repositories.ts";
import { DrizzleSessionRepository, DrizzleUserRepository } from "../src/users/drizzle-repository.ts";

const adminUrl = process.env.TEST_DATABASE_URL ?? "postgres://torii:torii@127.0.0.1:55432/torii";
const admin = postgres(adminUrl, { max: 1 });
const names: string[] = [];
async function empty() {
  const name = `torii_test_users_${process.pid}_${names.length}`;
  names.push(name);
  await admin.unsafe(`CREATE DATABASE ${name}`);
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  return url.href;
}
afterAll(async () => {
  for (const name of names) await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.end();
});

async function open(url: string) {
  await migrate(url);
  const { db, close } = connect(url);
  return { users: new DrizzleUserRepository(db), sessions: new DrizzleSessionRepository(db), dataOf: (id: number) => repositoriesOf(db, id), close };
}
/** What there is in a database, to compare two. */
const shape = async (url: string) => {
  const sql = postgres(url, { max: 1 });
  const rows = [
    await sql`SELECT table_name, column_name, data_type, is_nullable, column_default, is_identity FROM information_schema.columns WHERE table_schema = 'public' ORDER BY 1, 2`,
    await sql`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1`,
    await sql`SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND contype <> 'n' ORDER BY 1`,
  ].map((list) => list.map((r) => ({ ...r })));
  await sql.end();
  return rows;
};

test("a database from before Drizzle keeps its data, which becomes the owner's", async () => {
  const url = await empty();
  const old = postgres(url, { max: 1, onnotice: () => {} });
  // As that version left it.
  await old.unsafe(readFileSync(join(import.meta.dirname, "fixtures/before-drizzle.sql"), "utf8"));
  const id = randomUUID();
  await old`INSERT INTO settings VALUES ('account', 'sealed'), ('language', 'English')`;
  await old`INSERT INTO sessions VALUES ('hash', now() + interval '1 day')`;
  await old`INSERT INTO pulls (repo, number, title, author, url) VALUES ('a/b', 1, 't', 'ana', 'u')`;
  await old`INSERT INTO runs (id, repo, number, pull, flow, status) VALUES (${id}, 'a/b', 1, '{"repo":"a/b","number":1}', '{"nodes":[],"edges":[]}', 'waiting')`;
  await old`INSERT INTO follows VALUES ('a/b', 1, ${id}, '{"count":1}')`;
  await old.end();

  await Promise.all([migrate(url), migrate(url)]);
  const { users, sessions, dataOf, close } = await open(url);
  await users.nameOwner("Vini");
  const user = (await sessions.user("hash"))!;
  assert.deepEqual([user.login, user.isOwner, (await users.all())[0]!.joined], ["Vini", true, true], "still signed in");
  const data = dataOf(user.id);
  assert.deepEqual([await data.settings.get("language"), (await data.pulls.all()).length, (await data.runs.open())[0]!.id, (await data.follows.get("a/b", 1))!.runId], ["English", 1, id, id]);

  assert.equal(await users.enter(9, "someone", false), null);
  assert.equal((await users.enter(7, "vini", true))!.id, user.id, "the owner is the account that signs in with the name");
  assert.equal(await users.enter(8, "vini", true), null, "and nobody who takes the name later");
  assert.equal((await users.enter(7, "renamed", false))!.id, user.id);
  await users.remove(user.id);
  assert.equal((await users.all()).length, 1, "the owner can't be removed");
  await close();

  const fresh = await empty();
  await migrate(fresh);
  assert.deepEqual(await shape(url), await shape(fresh), "the same tables as a new installation");
});

test("a new installation starts without users, and two can review the same pull request", async () => {
  const { users, dataOf, close } = await open(await empty());
  assert.deepEqual(await users.all(), []);
  const [a, b] = [(await users.enter(1, "Vini", true))!, (await users.invite(2, "bob"), await users.enter(2, "bob", false))!];
  assert.equal(await users.invite(2, "bob"), false);
  const pull = { repo: "a/b", number: 1 } as any;
  const flow = { nodes: [{ id: "x", type: "checkout", label: "X" }], edges: [] } as any;
  const id = randomUUID();
  const [mine, his] = [dataOf(a.id), dataOf(b.id)];
  assert.deepEqual([await mine.runs.create(id, pull, flow), await mine.runs.create(randomUUID(), pull, flow), await his.runs.create(randomUUID(), pull, flow)], [true, false, true]);
  await his.runs.setStatus(id, "done");
  await his.runs.setNode(id, "x", "done");
  await his.runs.skipRest(id);
  const message = await mine.messages.add(id, { role: "user", engine: "claude", text: "secret", status: "done" });
  await his.messages.save({ id: message, text: "changed", status: "done", changes: [] });
  assert.deepEqual([(await his.runs.nodes(id)).length, (await his.messages.of(id)).length, (await his.runs.overview([id])).size, await his.runs.get(id)], [0, 0, 0, null]);
  assert.deepEqual([(await mine.runs.get(id))!.status, (await mine.runs.nodes(id))[0]!.status, (await mine.messages.of(id))[0]!.text], ["running", "pending", "secret"]);
  await assert.rejects(his.logs.add(id, "x", "info", "mine now"));
  await assert.rejects(his.messages.add(id, { role: "user", engine: "claude", text: "x", status: "done" }));
  await users.remove(b.id);
  assert.deepEqual([(await his.runs.list()).length, (await mine.runs.list()).length], [0, 1]);
  await close();
});

test("a free place goes to who has the fewest steps running", async () => {
  const slots = new Slots(2);
  const order: string[] = [];
  const release: (() => void)[] = [];
  const step = (user: number, name: string) => slots.use(user, () => { order.push(name); return new Promise<void>((r) => release.push(r)); });
  const work = [step(1, "a1"), step(1, "a2"), step(1, "a3"), step(1, "a4"), step(2, "b1")];
  for (let i = 0; i < work.length; i++) { release[i]!(); await new Promise((r) => setTimeout(r, 1)); }
  await Promise.all(work);
  assert.deepEqual(order.slice(0, 3), ["a1", "a2", "b1"]);
  assert.equal(order.length, 5);
});
