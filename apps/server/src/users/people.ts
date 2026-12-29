import type { Tokens } from "../github/sign-in.ts";
import { Refused } from "../platform/refused.ts";
import type { Repositories } from "../repositories.ts";
import { Person, type Shared } from "./person.ts";
import type { SessionRepository, User, UserRepository } from "./repository.ts";

/** Everyone who may use this Torii. */
export class People {
  #users: UserRepository;
  #sessions: SessionRepository;
  #dataOf: (userId: number) => Repositories;
  #shared: Shared;
  #known = new Map<number, Person>();
  constructor(users: UserRepository, sessions: SessionRepository, dataOf: (userId: number) => Repositories, shared: Shared) {
    this.#users = users; this.#sessions = sessions; this.#dataOf = dataOf; this.#shared = shared;
  }

  /** Always the same one for a user, because it holds the locks of their reviews. */
  #person({ id, login, isOwner }: User): Person {
    const known = this.#known.get(id) ?? new Person({ id, login, isOwner }, this.#dataOf(id), this.#shared);
    this.#known.set(id, known);
    return known;
  }

  list() { return this.#users.all(); }
  async all(): Promise<Person[]> { return (await this.list()).map((u) => this.#person(u)); }
  async ofSession(hash: string): Promise<Person | null> {
    const user = await this.#sessions.user(hash);
    return user && this.#person(user);
  }

  /** Null when nobody invited them. Then nothing about them is kept. */
  async enter({ id, login, tokens }: { id: number; login: string; tokens: Tokens }): Promise<Person | null> {
    const user = await this.#users.enter(id, login, login.toLowerCase() === this.#shared.config.ownerLogin.toLowerCase());
    if (!user) return null;
    const person = this.#person(user);
    await person.accounts.save(login, tokens);
    return person;
  }

  async invite(by: Person, login: string) {
    const github = (await by.accounts.get())?.github;
    if (!github) throw new Refused("GitHub is disconnected. Sign in again.");
    const found = await github.person(login);
    if (!found) throw new Refused(`There is no ${login} on GitHub.`);
    if (!(await this.#users.invite(found.id, found.login))) throw new Refused(`${found.login} can already sign in.`);
  }

  /** Takes someone out, with their reviews, keys and folders. */
  async remove(id: number) {
    const person = (await this.all()).find((p) => p.user.id === id);
    if (!person || person.user.isOwner) throw new Refused("This person can't be removed.");
    // First, because it is what can fail, and then everything is still there for another try.
    await person.runners.forget();
    const open = await person.data.runs.open();
    await this.#users.remove(id);
    person.stop();
    this.#known.delete(id);
    await Promise.all(open.map((r) => this.#shared.workspaces.remove(r.id)));
  }

  /** Continues what a restart interrupted. */
  async resume() {
    await this.#users.nameOwner(this.#shared.config.ownerLogin);
    for (const p of await this.all()) await p.executor.resume();
  }
  async poll() { await Promise.all((await this.all()).map((p) => p.poller.poll())); }
  stop() { for (const p of this.#known.values()) p.stop(); }
}
