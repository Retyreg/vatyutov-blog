import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SiteHeader } from "@/components/SiteHeader";
import { isLocale, LOCALES, otherLocale, t, type Locale } from "@/lib/i18n";
import { AUTHOR, CALENDLY, SITE_URL, SOCIALS } from "@/lib/site";

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const strings = t(locale);
  const description = BIO[locale][0];

  return {
    title: strings.aboutTitle,
    description,
    alternates: {
      canonical: `${SITE_URL}/${locale}/about`,
      languages: {
        ru: `${SITE_URL}/ru/about`,
        en: `${SITE_URL}/en/about`,
        "x-default": `${SITE_URL}/en/about`,
      },
    },
    openGraph: {
      type: "profile",
      url: `${SITE_URL}/${locale}/about`,
      title: `${strings.aboutTitle} — ${strings.siteTitle}`,
      description,
      locale: locale === "ru" ? "ru_RU" : "en_US",
    },
  };
}

/** Текст перенесён с прежней версии vatyutov.com без изменения фактов. */
const BIO: Record<Locale, string[]> = {
  ru: [
    "Я Дмитрий — AI Product Leader с 11+ годами в B2B SaaS: FinTech, EdTech, Smart City и HoReCa. Построил 4 продуктовых команды, менторил 150+ команд, отгружал в 69 стран.",
    "В OTP Bank возглавил AI Discovery: построил RAG-систему на корпоративной базе знаний, запустил мульти-агентных ассистентов и внутренний AI-маркетплейс с NPS 90%. Топ-5 спикер ProductConf 2025.",
    "Будучи CPO в Sergek (Smart City SaaS, Казахстан), провёл аудит 8 продуктов, срезал legacy на 50%, развернул Computer Vision на миллионах записей с камер и запустил международные пилоты на Филиппинах, в Индонезии и Таиланде.",
    "До этого сооснователь Doshkola Tilly — в одиночку масштабировал до 275K+ пользователей в 69 странах, рост выручки 4×, exit. А ещё учу фаундеров шипить с AI: это держит моё собственное мышление честным.",
  ],
  en: [
    "I'm Dmitry — an AI Product Leader with 11+ years building B2B SaaS across FinTech, EdTech, Smart City, and HoReCa. Built four product teams, mentored 150+ teams, and shipped to 69 countries.",
    "At OTP Bank I led AI Discovery: built a RAG system on the corporate knowledge base, deployed multi-agent assistants, and ran an internal AI marketplace at 90% NPS. Top-5 speaker at ProductConf 2025.",
    "As CPO at Sergek (Smart City SaaS, Kazakhstan) I audited 8 products, cut legacy by 50%, deployed Computer Vision on millions of camera records, and ran international pilots in the Philippines, Indonesia, and Thailand.",
    "Before that I co-founded Doshkola Tilly and scaled it single-handedly to 275K+ users across 69 countries, 4× revenue, and an exit. I also teach founders to ship with AI — which keeps my own thinking honest.",
  ],
};

type Row = { period: string; role: Record<Locale, string>; note: Record<Locale, string> };

const TIMELINE: Row[] = [
  {
    period: "2025 —",
    role: { ru: "Основатель · VYUD AI", en: "Founder · VYUD AI" },
    note: { ru: "Соло-фаундер, удалённо", en: "Solo founder · remote" },
  },
  {
    period: "2023 — 2026",
    role: {
      ru: "Transformation & AI Discovery Lead · OTP Bank",
      en: "Transformation & AI Discovery Lead · OTP Bank",
    },
    note: {
      ru: "RAG, мульти-агентные системы, AI-маркетплейс · NPS 90%",
      en: "RAG, multi-agent systems, AI marketplace · 90% NPS",
    },
  },
  {
    period: "2022 — 2023",
    role: {
      ru: "Chief Product Officer · Sergek Development",
      en: "Chief Product Officer · Sergek Development",
    },
    note: {
      ru: "Smart City SaaS · портфель из 8 продуктов · пилоты в Юго-Восточной Азии",
      en: "Smart City SaaS · 8-product portfolio · SE Asia pilots",
    },
  },
  {
    period: "2022 —",
    role: {
      ru: "Lead Acceleration Coach · Astana Hub",
      en: "Lead Acceleration Coach · Astana Hub",
    },
    note: {
      ru: "15 стартапов удвоили MRR · 13 закрыли pre-seed",
      en: "15 startups doubled MRR · 13 closed pre-seed",
    },
  },
  {
    period: "2020 — 2022",
    role: {
      ru: "Сооснователь и CPO · Doshkola Tilly",
      en: "Co-founder & CPO · Doshkola Tilly",
    },
    note: {
      ru: "EdTech · 275K+ пользователей · 69 стран · рост выручки 4× · exit",
      en: "EdTech · 275K+ users · 69 countries · 4× revenue · exit",
    },
  },
  {
    period: "2020 — 2022",
    role: { ru: "Продуктовый ментор · ФРИИ", en: "Product Mentor · FRII (IIDF)" },
    note: {
      ru: "Heineken · Сбер · МТС · X5 · Билайн",
      en: "Heineken · Sber · MTS · X5 · Beeline",
    },
  },
  {
    period: "2018 — 2020",
    role: { ru: "Senior Product Owner · r_keeper", en: "Senior Product Owner · r_keeper" },
    note: {
      ru: "SaaS для HoReCa · миграция on-prem → SaaS · 5000+ аккаунтов",
      en: "SaaS HoReCa · on-prem → SaaS migration · 5,000+ accounts",
    },
  },
  {
    period: "2016 — 2018",
    role: { ru: "Head of Product · Service Plus", en: "Head of Product · Service Plus" },
    note: {
      ru: "Agile-трансформация за 9 месяцев",
      en: "Agile transformation in 9 months",
    },
  },
];

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const typed = locale as Locale;
  const strings = t(typed);

  return (
    <>
      <SiteHeader locale={typed} translationHref={`/${otherLocale(typed)}/about`} />

      <main className="container-prose py-14">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">
          {strings.aboutTitle}
        </h1>

        <div className="prose mt-8">
          {BIO[typed].map((paragraph) => (
            <p key={paragraph.slice(0, 32)}>{paragraph}</p>
          ))}
        </div>

        <ol className="mt-14 border-t border-hairline">
          {TIMELINE.map((row) => (
            <li
              key={`${row.period}-${row.role.en}`}
              className="grid gap-1 border-b border-hairline py-5 sm:grid-cols-[8rem_1fr] sm:gap-6"
            >
              <span className="font-mono text-xs uppercase tracking-wide text-muted">
                {row.period}
              </span>
              <span>
                <span className="block font-medium">{row.role[typed]}</span>
                <span className="block text-sm text-muted">{row.note[typed]}</span>
              </span>
            </li>
          ))}
        </ol>

        <p className="mt-12 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <a href={`mailto:${AUTHOR.email}`} className="muted-link">
            {strings.writeMe}
          </a>
          <a href={CALENDLY} target="_blank" rel="noopener noreferrer" className="muted-link">
            {strings.bookCall}
          </a>
          {SOCIALS.map((social) => (
            <a
              key={social.key}
              href={social.href}
              target="_blank"
              rel="noopener noreferrer"
              className="muted-link"
            >
              {social.label}
            </a>
          ))}
        </p>
      </main>
    </>
  );
}
