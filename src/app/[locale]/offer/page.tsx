import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SiteHeader } from "@/components/SiteHeader";
import { isLocale, LOCALES, otherLocale, t, type Locale } from "@/lib/i18n";
import { AUTHOR, SITE_URL } from "@/lib/site";

/**
 * Публичная оферта и реквизиты.
 *
 * Это не украшение: ЮKassa не пускает самозанятого в бординг, пока на сайте
 * нет одновременно «Пользовательского соглашения или оферты» и «Контактов и
 * реквизитов». Отсюда и адрес — простой /offer, который можно вписать в анкету.
 *
 * Страница публичная и должна индексироваться: noindex здесь был бы ошибкой.
 * Импортирует только site.ts и i18n.ts — специально, чтобы уехать в прод
 * раньше всей остальной механики платежей.
 */

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

/**
 * ИНН вписывает Дима руками при ревью PR: в промт и в репозиторий он не
 * попадал. Пока стоит плейсхолдер — его видно и в вёрстке, и в поиске по коду.
 */
const INN = "[ИНН — впишет Дима]";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const strings = t(locale);

  return {
    title: strings.offerTitle,
    description: strings.offerLead,
    alternates: {
      canonical: `${SITE_URL}/${locale}/offer`,
      languages: {
        ru: `${SITE_URL}/ru/offer`,
        en: `${SITE_URL}/en/offer`,
        "x-default": `${SITE_URL}/en/offer`,
      },
    },
    openGraph: {
      type: "website",
      url: `${SITE_URL}/${locale}/offer`,
      title: `${strings.offerTitle} — ${strings.siteTitle}`,
      description: strings.offerLead,
      locale: locale === "ru" ? "ru_RU" : "en_US",
    },
  };
}

type Clause = { heading: string; body: string };

/**
 * Текст оферты. Простым языком и по делу: это документ, который читают ровно
 * один раз и обычно по диагонали, а спорят по нему потом.
 */
const CLAUSES: Record<Locale, Clause[]> = {
  ru: [
    {
      heading: "Что вы оплачиваете",
      body:
        "Добровольную поддержку блога vatyutov.com — разовую или ежемесячную. Это не покупка товара и не оплата консультации: вы платите за то, чтобы блог продолжал существовать, и ничего не заказываете взамен.",
    },
    {
      heading: "Оплата ничего не отпирает",
      body:
        "Весь контент блога открыт всем и всегда — и статьям, и архиву. Поддержка не даёт доступа к закрытым материалам, потому что закрытых материалов здесь нет. Если когда-нибудь появятся, эта оферта будет изменена заранее.",
    },
    {
      heading: "Когда услуга считается оказанной",
      body:
        "В момент зачисления платежа. Доставка не требуется и не производится: ничего материального не отгружается, никаких файлов и доступов не высылается.",
    },
    {
      heading: "Ежемесячная поддержка",
      body:
        "Списание происходит раз в месяц, тем же способом оплаты, пока вы не отмените подписку. Отменить можно в любой момент — по ссылке управления подпиской, которую вы получаете сразу после первого платежа, или письмом на почту ниже. После отмены новых списаний не будет, уже прошедшие остаются.",
    },
    {
      heading: "Возврат",
      body:
        "Напишите на почту ниже — с адреса, с которого платили, или назвав дату и сумму. Каждый случай решается индивидуально и по-человечески: я не пытаюсь удержать деньги того, кто передумал.",
    },
    {
      heading: "Акцепт",
      body:
        "Нажатие кнопки оплаты на странице поддержки означает согласие с этими условиями. Отдельный договор не подписывается.",
    },
  ],
  en: [
    {
      heading: "What you are paying for",
      body:
        "Voluntary support of the vatyutov.com blog — one-off or monthly. This is not a purchase of goods and not payment for consulting: you are paying so the blog keeps existing, and you are not ordering anything in return.",
    },
    {
      heading: "Payment unlocks nothing",
      body:
        "All content on this blog is open to everyone, always — both the writing and the archive. Support grants no access to paywalled material, because there is none. Should that ever change, this offer will be updated in advance.",
    },
    {
      heading: "When the service counts as rendered",
      body:
        "At the moment the payment is credited. No delivery is required or performed: nothing physical is shipped, and no files or access are sent.",
    },
    {
      heading: "Monthly support",
      body:
        "You are charged once a month, using the same payment method, until you cancel. You can cancel at any time — via the management link you receive right after the first payment, or by writing to the address below. After cancellation there are no further charges; payments already made stay as they are.",
    },
    {
      heading: "Refunds",
      body:
        "Write to the address below — from the address you paid with, or quoting the date and amount. Every case is decided individually and reasonably: I am not going to hold on to the money of someone who changed their mind.",
    },
    {
      heading: "Acceptance",
      body:
        "Pressing the payment button on the support page means you accept these terms. No separate contract is signed.",
    },
  ],
};

/** Значение либо одно на оба языка, либо своё на каждый. */
type Requisite = { label: Record<Locale, string>; value: string | Record<Locale, string> };

const REQUISITES: Requisite[] = [
  {
    label: { ru: "Получатель", en: "Recipient" },
    value: { ru: AUTHOR.nameRu, en: AUTHOR.name },
  },
  {
    label: { ru: "Статус", en: "Status" },
    value: {
      ru: "Самозанятый, плательщик налога на профессиональный доход (НПД)",
      en: "Self-employed, professional income tax payer (NPD), Russia",
    },
  },
  { label: { ru: "ИНН", en: "Tax ID (INN)" }, value: INN },
  { label: { ru: "Почта для связи", en: "Contact email" }, value: AUTHOR.email },
  { label: { ru: "Сайт", en: "Website" }, value: SITE_URL.replace(/^https?:\/\//, "") },
];

export default async function OfferPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const typed = locale as Locale;
  const strings = t(typed);

  const requisites = REQUISITES.map((row) => ({
    label: row.label[typed],
    value: typeof row.value === "string" ? row.value : row.value[typed],
  }));

  return (
    <>
      <SiteHeader locale={typed} translationHref={`/${otherLocale(typed)}/offer`} />

      <main className="container-prose py-14">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">
          {strings.offerTitle}
        </h1>

        <p className="mt-6 text-muted">{strings.offerLead}</p>

        <ol className="mt-12 border-t border-hairline">
          {CLAUSES[typed].map((clause, index) => (
            <li
              key={clause.heading}
              className="grid gap-2 border-b border-hairline py-6 sm:grid-cols-[3rem_1fr] sm:gap-6"
            >
              <span className="font-mono text-xs uppercase tracking-wide text-muted">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span>
                <span className="block font-medium">{clause.heading}</span>
                <span className="mt-2 block text-muted">{clause.body}</span>
              </span>
            </li>
          ))}
        </ol>

        <h2 className="mt-14 font-display text-2xl font-bold tracking-tight">
          {strings.offerRequisites}
        </h2>

        <dl className="mt-6 border-t border-hairline">
          {requisites.map((row) => (
            <div
              key={row.label}
              className="grid gap-1 border-b border-hairline py-4 sm:grid-cols-[10rem_1fr] sm:gap-6"
            >
              <dt className="font-mono text-xs uppercase tracking-wide text-muted">
                {row.label}
              </dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>

        <p className="mt-10 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <a href={`mailto:${AUTHOR.email}`} className="muted-link">
            {strings.writeMe}
          </a>
          <Link href={`/${typed}`} className="muted-link">
            ← {strings.backHome}
          </Link>
        </p>
      </main>
    </>
  );
}
