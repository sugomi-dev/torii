import type { Letter } from "../platform/mail.ts";

/** An email is written on the server, so unlike the rest its texts are here, and not in the files of the panel. */
const TEXTS = {
  en: {
    codeSubject: (code: string) => `${code} is your Torii code`,
    code: "Type this code in Torii to get its notices at this address:",
    codeEnd: "It is valid for 15 minutes. If you did not ask for it, ignore this email.",
    waitingSubject: (pull: string) => `Your review is ready: ${pull}`,
    failedSubject: (pull: string) => `The review failed: ${pull}`,
    waiting: (n: number) => (n === 0 ? "The AIs found nothing to report. It waits for your decision." : n === 1 ? "There is 1 point for you to decide." : `There are ${n} points for you to decide.`),
    failed: "It could not finish. Open it to see why and try again.",
    open: "Open the review",
    why: "You get this because you turned on the notices in Torii. To stop, open Settings:",
  },
  "pt-BR": {
    codeSubject: (code: string) => `${code} é o seu código do Torii`,
    code: "Digite este código no Torii para receber os avisos neste endereço:",
    codeEnd: "Ele vale por 15 minutos. Se você não pediu, ignore este e-mail.",
    waitingSubject: (pull: string) => `Sua review está pronta: ${pull}`,
    failedSubject: (pull: string) => `A review falhou: ${pull}`,
    waiting: (n: number) => (n === 0 ? "As IAs não encontraram nada para apontar. Ela espera a sua decisão." : n === 1 ? "Há 1 ponto para você decidir." : `Há ${n} pontos para você decidir.`),
    failed: "Ela não conseguiu terminar. Abra para ver o motivo e tentar de novo.",
    open: "Abrir a review",
    why: "Você recebe isto porque ligou os avisos no Torii. Para parar, abra as Configurações:",
  },
};
export type LetterLocale = keyof typeof TEXTS;
export const LETTER_LOCALES = Object.keys(TEXTS) as [LetterLocale, ...LetterLocale[]];

export type Notice = { kind: "waiting" | "failed"; id: string; repo: string; number: number; title: string; points: number };

/** The title of a pull request is written by anyone. */
const safe = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (content: string) => `<div style="max-width:520px;margin:0 auto;padding:24px;font:16px/1.6 system-ui,sans-serif;color:#0f110e">
<p style="margin:0 0 20px;font:italic 800 20px ui-monospace,monospace">torii</p>${content}</div>`;

export function codeLetter(to: string, code: string, locale: LetterLocale): Letter {
  const t = TEXTS[locale];
  return {
    to, subject: t.codeSubject(code), text: `${t.code}\n\n${code}\n\n${t.codeEnd}\n`,
    html: page(`<p>${t.code}</p><p style="font:700 30px ui-monospace,monospace;letter-spacing:.12em">${code}</p><p style="color:#50574b">${t.codeEnd}</p>`),
  };
}

export function noticeLetter(to: string, notice: Notice, publicUrl: string, locale: LetterLocale): Letter {
  const t = TEXTS[locale];
  const pull = `${notice.repo}#${notice.number}`;
  const link = `${publicUrl}/#${notice.id}`;
  const settings = `${publicUrl}/#settings`;
  const what = notice.kind === "waiting" ? t.waiting(notice.points) : t.failed;
  return {
    to, subject: notice.kind === "waiting" ? t.waitingSubject(pull) : t.failedSubject(pull),
    text: `${notice.title}\n${pull}\n\n${what}\n\n${t.open}: ${link}\n\n--\n${t.why} ${settings}\n`,
    html: page(`<p style="margin:0"><strong>${safe(notice.title)}</strong><br><span style="color:#50574b">${safe(pull)}</span></p><p>${what}</p>
<p style="margin:24px 0"><a href="${link}" style="display:inline-block;padding:11px 22px;background:#7ae01e;color:#0f110e;font-weight:700;text-decoration:none">${t.open}</a></p>
<p style="font-size:13px;color:#50574b">${t.why} <a href="${settings}" style="color:#50574b">${settings}</a></p>`),
  };
}
