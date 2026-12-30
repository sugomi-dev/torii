import { DrizzleFollowRepository } from "./follows/drizzle-repository.ts";
import type { FollowRepository } from "./follows/repository.ts";
import { DrizzlePullRepository } from "./inbox/drizzle-repository.ts";
import type { PullRepository } from "./inbox/repository.ts";
import { DrizzleKnowledgeRepository } from "./knowledge/drizzle-repository.ts";
import type { KnowledgeRepository } from "./knowledge/repository.ts";
import type { Db } from "./platform/database.ts";
import { DrizzleLogRepository, DrizzleMessageRepository, DrizzleRunRepository } from "./reviews/drizzle-repository.ts";
import type { LogRepository, MessageRepository, RunRepository } from "./reviews/repository.ts";
import { DrizzleSettingsRepository } from "./settings/drizzle-repository.ts";
import type { SettingsRepository } from "./settings/repository.ts";

/** Everything Torii keeps. */
export interface Repositories {
  settings: SettingsRepository; pulls: PullRepository; follows: FollowRepository;
  runs: RunRepository; logs: LogRepository; messages: MessageRepository; knowledge: KnowledgeRepository;
}

export const repositoriesOf = (db: Db): Repositories => ({
  settings: new DrizzleSettingsRepository(db), pulls: new DrizzlePullRepository(db), follows: new DrizzleFollowRepository(db),
  runs: new DrizzleRunRepository(db), logs: new DrizzleLogRepository(db), messages: new DrizzleMessageRepository(db),
  knowledge: new DrizzleKnowledgeRepository(db),
});
