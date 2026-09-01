/** Единая точка правды про сайт: URL, автор, внешние ссылки. */

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://vatyutov.com"
).replace(/\/$/, "");

export const AUTHOR = {
  name: "Dmitry Vatyutov",
  nameRu: "Дмитрий Ватютов",
  email: "vatyutovd@gmail.com",
} as const;

/**
 * Только реальные, проверенные ссылки — перенесены из прежней версии сайта.
 * Ничего здесь не достраивается по шаблону: если ссылки нет, её нет.
 */
export const SOCIALS = [
  { key: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/in/dmitryvatyutov/" },
  { key: "telegram", label: "Telegram", href: "https://t.me/+qj2pN0XHUnk3Njhi" },
  { key: "github", label: "GitHub", href: "https://github.com/Retyreg" },
  { key: "medium", label: "Medium", href: "https://medium.com/@v.tech" },
] as const;

export const CALENDLY = "https://calendly.com/vatyutov/aiproductlead";

/** Фолбэк для og:image, когда у статьи нет ни seo.og_image, ни cover_url. */
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og/default.png`;
