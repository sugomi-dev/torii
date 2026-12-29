import { createTransport } from "nodemailer";

export interface Letter { to: string; subject: string; text: string; html: string }
export type SendMail = (letter: Letter) => Promise<void>;

/** Null when whoever installed Torii did not set up an email server. */
export function mailer(config: { url: string; from: string } | null): SendMail | null {
  if (!config) return null;
  const transport = createTransport({ url: config.url, connectionTimeout: 15_000, socketTimeout: 30_000 }, { from: config.from });
  return async (letter) => { await transport.sendMail(letter); };
}
