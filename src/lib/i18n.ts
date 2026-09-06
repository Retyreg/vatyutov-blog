/** Локали и строки интерфейса. Контент статей приходит из БД, здесь только UI. */

export const LOCALES = ["ru", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

/** Другая локаль в паре. Пар всего две, так что это тотальная функция. */
export function otherLocale(locale: Locale): Locale {
  return locale === "ru" ? "en" : "ru";
}

type Dict = {
  siteTitle: string;
  siteDescription: string;
  navBlog: string;
  navAbout: string;
  navArchive: string;
  archiveTitle: string;
  archiveLead: string;
  archiveEmpty: string;
  archiveSource: string;
  homeTitle: string;
  homeLead: string;
  aboutTitle: string;
  offerTitle: string;
  offerLead: string;
  offerRequisites: string;
  readingTime: (min: number) => string;
  tagTitle: (tag: string) => string;
  tagsLabel: string;
  emptyFeed: string;
  readMore: string;
  backHome: string;
  switchLanguage: string;
  noTranslation: string;
  writeMe: string;
  bookCall: string;
  rss: string;
};

const RU: Dict = {
  siteTitle: "Дмитрий Ватютов",
  siteDescription:
    "Заметки о том, как в одиночку строить AI-продукты: суждение, evals, дистрибуция и работа руками.",
  navBlog: "Статьи",
  navAbout: "Обо мне",
  navArchive: "Архив",
  archiveTitle: "Архив",
  archiveLead:
    "Заметки с прежних площадок, перенесённые целиком и без правок. Они старше этого блога и остались здесь как есть — вне ленты и вне RSS.",
  archiveEmpty: "Архив пуст.",
  archiveSource: "Первая публикация",
  homeTitle: "Статьи",
  homeLead:
    "Пишу о том, что проверил на своих продуктах: как принимать решения, когда разработка почти ничего не стоит.",
  aboutTitle: "Обо мне",
  offerTitle: "Оферта и реквизиты",
  offerLead:
    "Условия, на которых вы поддерживаете этот блог, и мои реквизиты. Нажимая кнопку оплаты на странице поддержки, вы соглашаетесь с тем, что написано ниже.",
  offerRequisites: "Реквизиты",
  readingTime: (min) => `${min} мин чтения`,
  tagTitle: (tag) => `Тег: ${tag}`,
  tagsLabel: "Теги",
  emptyFeed: "Пока пусто. Первая статья скоро появится.",
  readMore: "Читать",
  backHome: "Ко всем статьям",
  switchLanguage: "Читать по-английски",
  noTranslation: "Перевода нет",
  writeMe: "Написать",
  bookCall: "Созвониться",
  rss: "RSS",
};

const EN: Dict = {
  siteTitle: "Dmitry Vatyutov",
  siteDescription:
    "Notes on building AI products solo: judgment, evals, distribution, and doing the work by hand.",
  navBlog: "Writing",
  navAbout: "About",
  navArchive: "Archive",
  archiveTitle: "Archive",
  archiveLead:
    "Posts from earlier platforms, moved over whole and unedited. They predate this blog and stay as they were — out of the feed and out of RSS.",
  archiveEmpty: "The archive is empty.",
  archiveSource: "Originally published at",
  homeTitle: "Writing",
  homeLead:
    "Notes on what I have actually tested on my own products — how to decide when building costs almost nothing.",
  aboutTitle: "About",
  offerTitle: "Offer and details",
  offerLead:
    "The terms on which you support this blog, and my details. By pressing the payment button on the support page you agree to what is written below.",
  offerRequisites: "Details",
  readingTime: (min) => `${min} min read`,
  tagTitle: (tag) => `Tag: ${tag}`,
  tagsLabel: "Tags",
  emptyFeed: "Nothing here yet. The first post is coming.",
  readMore: "Read",
  backHome: "All posts",
  switchLanguage: "Читать по-русски",
  noTranslation: "No translation",
  writeMe: "Email",
  bookCall: "Book a call",
  rss: "RSS",
};

export const DICT: Record<Locale, Dict> = { ru: RU, en: EN };

export function t(locale: Locale): Dict {
  return DICT[locale];
}

/** Дата статьи. timeZone фиксирован, чтобы сборка и рантайм давали одну строку. */
export function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "ru" ? "ru-RU" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));
}
