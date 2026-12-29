import { randomInt } from "node:crypto";
import type { SendMail } from "../platform/mail.ts";
import { Refused } from "../platform/refused.ts";
import { sha256 } from "../platform/secrets.ts";
import { type LetterLocale, type Notice, codeLetter, noticeLetter } from "./letters.ts";
import type { SettingsRepository } from "./repository.ts";

interface Address { address: string; locale: LetterLocale }
/** An address nobody proved to be theirs yet. */
interface Pending extends Address { code: string; sentAt: number; tries: number }

const VALID_MS = 15 * 60_000;
const AGAIN_MS = 60_000;
const MAX_TRIES = 5;
const usable = (p: Pending) => p.tries < MAX_TRIES && Date.now() - p.sentAt < VALID_MS;

/** Emails one user about their reviews, at an address they proved to be theirs. */
export class Notices {
  #settings: SettingsRepository;
  #send: SendMail | null;
  #publicUrl: string;
  #last: Promise<unknown> = Promise.resolve();
  constructor(settings: SettingsRepository, send: SendMail | null, publicUrl: string) { this.#settings = settings; this.#send = send; this.#publicUrl = publicUrl; }

  async #read<T>(key: string): Promise<T | null> {
    const value = await this.#settings.get(key);
    return value ? JSON.parse(value) : null;
  }
  /** One change at a time, so guesses sent together are all counted. */
  #inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = this.#last.then(work);
    this.#last = result.catch(() => {});
    return result;
  }

  /** Null when this Torii can't send emails. */
  async state() {
    if (!this.#send) return null;
    const pending = await this.#read<Pending>("email_pending");
    return {
      address: (await this.#read<Address>("email"))?.address ?? null,
      pending: pending && usable(pending) ? pending.address : null,
    };
  }

  /** Sends a code to the address. */
  ask(address: string, locale: LetterLocale) {
    return this.#inTurn(async () => {
      if (!this.#send) throw new Refused("This Torii can't send emails.");
      const before = await this.#read<Pending>("email_pending");
      if (before && Date.now() - before.sentAt < AGAIN_MS) throw new Refused("Wait a minute before asking for another code.");
      const code = String(randomInt(100_000, 1_000_000));
      // Saved first: a server that fails is not a way to send without a limit.
      const pending: Pending = { address, locale, code: sha256(code), sentAt: Date.now(), tries: 0 };
      await this.#settings.set("email_pending", JSON.stringify(pending));
      try { await this.#send(codeLetter(address, code, locale)); } catch (e) {
        console.error("Could not send a code by email:", e);
        // Nobody has this code, so don't ask for it.
        await this.#settings.set("email_pending", JSON.stringify({ ...pending, tries: MAX_TRIES }));
        throw new Refused("The email could not be sent. Check the address and try again in a minute.");
      }
    });
  }

  confirm(code: string) {
    return this.#inTurn(async () => {
      const pending = await this.#read<Pending>("email_pending");
      if (!pending || !usable(pending)) throw new Refused("This code is no longer valid. Ask for another one.");
      if (sha256(code) !== pending.code) {
        await this.#settings.set("email_pending", JSON.stringify({ ...pending, tries: pending.tries + 1 }));
        throw new Refused("That is not the code.");
      }
      await this.#settings.set("email", JSON.stringify({ address: pending.address, locale: pending.locale } satisfies Address));
      await this.#settings.remove("email_pending");
    });
  }

  stop() { return this.#inTurn(() => this.#settings.remove("email")); }

  /** Never fails: a review doesn't depend on an email. */
  async tell(notice: Notice) {
    try {
      const to = this.#send && (await this.#read<Address>("email"));
      if (to) await this.#send!(noticeLetter(to.address, notice, this.#publicUrl, to.locale));
    } catch (e) { console.error("Could not send a notice by email:", e); }
  }
}
