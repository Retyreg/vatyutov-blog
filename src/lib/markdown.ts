import "server-only";

import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypePrettyCode from "rehype-pretty-code";
import rehypeStringify from "rehype-stringify";
import { visit } from "unist-util-visit";
import type { Root, Element } from "hast";

import { SITE_URL } from "@/lib/site";

/**
 * Порядок плагинов важен, и он именно такой не случайно.
 *
 * 1. remark-rehype вызывается БЕЗ allowDangerousHtml, поэтому сырой HTML
 *    из markdown отбрасывается ещё на входе.
 * 2. rehype-sanitize стоит сразу после него — то есть чистится ровно то, что
 *    пришло от автора, и ничего из того, что дальше добавляем мы сами.
 * 3. Якоря заголовков и подсветка кода идут ПОСЛЕ санитайза: их разметку
 *    генерируем мы, и санитайзер, стоящий следом, срезал бы у shiki все
 *    style/data-атрибуты, то есть саму подсветку.
 */
export async function renderMarkdown(md: string): Promise<string> {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype)
    .use(rehypeSanitize, {
      ...defaultSchema,
      attributes: {
        ...defaultSchema.attributes,
        // Язык блока кода нужен подсветке, которая работает ниже по цепочке.
        code: [...(defaultSchema.attributes?.code ?? []), ["className", /^language-./]],
      },
    })
    .use(rehypeSlug)
    .use(rehypeAutolinkHeadings, {
      behavior: "wrap",
      properties: { className: ["heading-anchor"] },
    })
    .use(rehypePrettyCode, {
      // Именно `theme`, а не `themes`: второго варианта у плагина нет, и он
      // молча берёт свою дефолтную тёмную тему — на светлом фоне это нечитаемо.
      // high-contrast-варианты, а не обычные github-light/dark: у обычной
      // светлой темы ключевые слова (#D73A49) дают на фоне блока кода 4.16
      // при норме AA 4.5 — Lighthouse справедливо это ловит.
      theme: { light: "github-light-high-contrast", dark: "github-dark-high-contrast" },
      keepBackground: false,
    })
    .use(externalLinks)
    .use(rehypeStringify)
    .process(md);

  return String(file);
}

/**
 * Внешние ссылки открываем в новой вкладке с rel="noopener noreferrer".
 * Внутренние — нет: уводить читателя из вкладки на своём же сайте незачем.
 */
function externalLinks() {
  return (tree: Root) => {
    visit(tree, "element", (node: Element) => {
      if (node.tagName !== "a") return;
      const href = node.properties?.href;
      if (typeof href !== "string") return;
      if (!/^https?:\/\//i.test(href)) return;
      if (href.startsWith(SITE_URL)) return;

      node.properties = {
        ...node.properties,
        target: "_blank",
        rel: ["noopener", "noreferrer"],
      };
    });
  };
}

/** Плоский текст для excerpt/описаний, когда в БД его не проставили. */
export function plainExcerpt(md: string, maxLength = 200): string {
  const text = md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength).replace(/\s+\S*$/, "")}…`;
}
