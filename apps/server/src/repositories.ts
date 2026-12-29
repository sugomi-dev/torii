import { DrizzleFollowRepository } from "./follows/drizzle-repository.ts";
import type { FollowRepository } from "./follows/repository.ts";
import { DrizzlePullRepository } from "./inbox/drizzle-repository.ts";
import type { PullRepository } from "./inbox/repository.ts";
import type { Db } from "./platform/database.ts";
import { DrizzleLogRepository, DrizzleMessageRepository, DrizzleRunRepository } from "./reviews/drizzle-repository.ts";
import type { LogRepository, MessageRepository, RunRepository } from "./reviews/repository.ts";
import { DrizzleSettingsRepository } from "./settings/drizzle-repository.ts";
import type { SettingsRepository } from "./settings/repository.ts";

/** Everything kept about one user. Each of these sees only what is theirs, so nothing above has to remember to check. */
export interface Repositories {
  settings: SettingsRepository; pulls: PullRepository; follows: FollowRepository;
  runs: RunRepository; logs: LogRepository; messages: MessageRepository;
}

export const repositoriesOf = (db: Db, userId: number): Repositories => ({
  settings: new DrizzleSettingsRepository(db, userId), pulls: new DrizzlePullRepository(db, userId), follows: new DrizzleFollowRepository(db, userId),
  runs: new DrizzleRunRepository(db, userId), logs: new DrizzleLogRepository(db, userId), messages: new DrizzleMessageRepository(db, userId),
});
