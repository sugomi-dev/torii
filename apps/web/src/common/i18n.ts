import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import type en from "../../public/locales/en.json" with { type: "json" };
import { serverText } from "./server-text.ts";

/**
 * The texts are static files in public/locales, and the browser fetches only the language in use.
 * To add one: copy pt-BR.json and pt-BR.server.json, translate them, and list it here.
 */
const LOCALES = { en: "English", "pt-BR": "Português (Brasil)" };
export type Locale = keyof typeof LOCALES;
export const LOCALE_NAMES = Object.entries(LOCALES) as [Locale, string][];

declare module "i18next" {
  interface CustomTypeOptions { defaultNS: "translation"; resources: { translation: typeof en } }
}

const KEY = "torii-locale";
/** The user's choice in this browser, then the browser's own language. */
function initial(): Locale {
  const saved = localStorage.getItem(KEY);
  if (saved && Object.hasOwn(LOCALES, saved)) return saved as Locale;
  const ids = Object.keys(LOCALES) as Locale[];
  for (const wanted of navigator.languages) {
    const found = ids.find((id) => id.split("-")[0] === wanted.split("-")[0]);
    if (found) return found;
  }
  return "en";
}

async function read(file: string) {
  // Asks the server if the file changed, so an update of Torii never shows old texts.
  const response = await fetch(`/locales/${file}.json`, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Could not load the language file ${file}.json.`);
  return response.json();
}

const translators: Partial<Record<Locale, (text: string) => string>> = {};
async function load(id: Locale) {
  if (translators[id]) return;
  // The server already speaks English.
  const [texts, server] = await Promise.all([read(id), id === "en" ? {} : read(`${id}.server`)]);
  i18next.addResourceBundle(id, "translation", texts);
  translators[id] = serverText(server);
}

export const locale = () => i18next.language as Locale;
/** Translates a text that came from the server. */
export const tr = (text: string) => translators[locale()]!(text);
/** "Bugs and Security", for step names. */
export const steps = (labels: string[]) => new Intl.ListFormat(locale()).format(labels.map(tr));

export async function setLocale(id: Locale) {
  await load(id);
  await i18next.changeLanguage(id);
  localStorage.setItem(KEY, id);
}

i18next.on("languageChanged", (id) => { document.documentElement.lang = id; });
const first = initial();
await i18next.use(initReactI18next).init({ lng: first, fallbackLng: false, interpolation: { escapeValue: false }, resources: {} });
await load(first);
