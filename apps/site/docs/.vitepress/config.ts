import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type DefaultTheme, defineConfig } from "vitepress";

const DOCS = join(import.meta.dirname, "..");
const pagesOf = (folder: string) => readdirSync(join(DOCS, folder)).filter((f) => f.endsWith(".md")).sort().join();
if (pagesOf(".") !== pagesOf("pt-br")) throw new Error("Every page has to exist in English and in Portuguese.");

/** The pages, in the order they are read. */
const sidebar = (at: string, groups: Record<string, Record<string, string>>): DefaultTheme.SidebarItem[] =>
  Object.entries(groups).map(([text, pages]) => ({ text, items: Object.entries(pages).map(([page, title]) => ({ text: title, link: `${at}${page}` })) }));

const REPO = "https://github.com/sugomi-dev/torii";
const TORII = "M2 1q14 4 28 0v5H2zM5 10h22v4H5zM8 6h4v21H8zM20 6h4v21h-4z";
const icon = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -3 32 32"><path fill="#7ae01e" d="${TORII}"/></svg>`)}`;

export default defineConfig({
  base: "/docs/",
  title: "Torii",
  titleTemplate: ":title · Torii",
  cleanUrls: true,
  // The look of Torii is dark, as the panel and the product page are.
  appearance: "force-dark",
  metaChunk: true,
  sitemap: { hostname: "https://torii.sugomi.dev/docs/" },
  head: [["link", { rel: "icon", href: icon }], ["meta", { name: "theme-color", content: "#0f110e" }], ["meta", { property: "og:image", content: "https://torii.sugomi.dev/og.png" }]],

  // The site only runs scripts that are files, so the small ones VitePress writes in the page become files too.
  transformHtml(html, _id, { siteConfig }) {
    return html.replace(/<script id="([\w-]+)">([^]*?)<\/script>/g, (_all, id: string, code: string) => {
      mkdirSync(join(siteConfig.outDir, "assets"), { recursive: true });
      writeFileSync(join(siteConfig.outDir, "assets", `${id}.js`), code);
      return `<script src="/docs/assets/${id}.js"></script>`;
    });
  },

  themeConfig: {
    logo: { src: icon, alt: "" },
    siteTitle: "torii",
    logoLink: { link: "https://torii.sugomi.dev/", target: "_self" },
    socialLinks: [{ icon: "github", link: REPO }],
    search: {
      provider: "local",
      options: {
        locales: {
          "pt-br": {
            translations: {
              button: { buttonText: "Buscar", buttonAriaLabel: "Buscar" },
              modal: {
                displayDetails: "Mostrar detalhes", resetButtonTitle: "Limpar a busca", backButtonTitle: "Fechar a busca", noResultsText: "Nada encontrado para",
                footer: { selectText: "abrir", navigateText: "navegar", closeText: "fechar" },
              },
            },
          },
        },
      },
    },
  },

  locales: {
    root: {
      label: "English", lang: "en",
      description: "How to install and use Torii, which has your pull requests read by Claude Code and Codex before you open them.",
      themeConfig: {
        sidebar: sidebar("/", {
          Start: { "": "Getting started", reviews: "Deciding a review" },
          "Go further": { "follow-up": "Next rounds and autopilot", flow: "Your flow", repositories: "What it learns", settings: "Settings", background: "Keeping it on" },
          Help: { troubleshooting: "When something is wrong", security: "Security", reference: "Reference" },
        }),
        editLink: { pattern: `${REPO}/edit/main/apps/site/docs/:path`, text: "Correct this page on GitHub" },
        outline: { level: [2, 3], label: "On this page" },
      },
    },
    "pt-br": {
      label: "Português", lang: "pt-BR",
      description: "Como instalar e usar o Torii, que faz o Claude Code e o Codex lerem os pull requests antes de você.",
      themeConfig: {
        sidebar: sidebar("/pt-br/", {
          Começo: { "": "Primeiros passos", reviews: "Decidir uma review" },
          "Ir além": { "follow-up": "Rodadas seguintes e piloto automático", flow: "O seu fluxo", repositories: "O que ele aprende", settings: "Configurações", background: "Manter ligado" },
          Ajuda: { troubleshooting: "Quando algo dá errado", security: "Segurança", reference: "Referência" },
        }),
        editLink: { pattern: `${REPO}/edit/main/apps/site/docs/:path`, text: "Corrigir esta página no GitHub" },
        outline: { level: [2, 3], label: "Nesta página" },
        docFooter: { prev: "Anterior", next: "Próxima" },
        returnToTopLabel: "Voltar ao topo", sidebarMenuLabel: "Páginas", langMenuLabel: "Mudar o idioma", skipToContentLabel: "Pular para o conteúdo",
        notFound: { title: "Página não encontrada", quote: "O endereço pode ter mudado.", linkText: "Ir para o começo", linkLabel: "Ir para o começo" },
      },
    },
  },
});
