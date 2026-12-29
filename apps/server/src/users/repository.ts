/** Someone who may use this Torii. Known by the number, because the name can change on GitHub and somebody else can take it. */
export interface User { id: number; login: string; isOwner: boolean }

export interface UserRepository {
  /** `joined`: they signed in at least once. */
  all(): Promise<(User & { joined: boolean })[]>;
  /** False if they already were. */
  invite(githubId: number, login: string): Promise<boolean>;
  /**
   * Who this GitHub account is here, or null when nobody invited them. `namedOwner`: it has the name of the owner in the
   * configuration. That only counts once: from the first sign-in on, the owner is the account that did it.
   */
  enter(githubId: number, login: string, namedOwner: boolean): Promise<User | null>;
  /** For an owner from before there were users, who has not signed in again yet. */
  nameOwner(login: string): Promise<void>;
  /** With everything that is theirs. Never the owner. */
  remove(id: number): Promise<void>;
}

/** Who is signed in, by the hash of what their browser keeps. */
export interface SessionRepository {
  add(hash: string, userId: number, expiresAt: Date): Promise<void>;
  user(hash: string): Promise<User | null>;
  remove(hash: string): Promise<void>;
}
