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

/**
 * Строки страниц поддержки. Отдельным вложенным объектом, а не тридцатью
 * плоскими ключами: они все про один экран и правятся вместе.
 *
 * Функций здесь нет намеренно — этот словарь читает и клиентский компонент
 * формы, и лишние замыкания в бандле ни к чему.
 */
type SupportDict = {
  nav: string;
  title: string;
  lead: string;
  leadWhat: string;
  leadOpen: string;
  vipTitle: string;
  vipPrice: string;
  vipDescription: string;
  vipPayment: string;
  vipButton: string;
  vipEmailSubject: string;
  once: string;
  monthly: string;
  monthlyPrice: string;
  amount: string;
  amountHint: string;
  email: string;
  emailHint: string;
  name: string;
  nameHint: string;
  showName: string;
  cardHintRu: string;
  cardHintIntl: string;
  switchToIntl: string;
  switchToRu: string;
  submit: string;
  submitMonthly: string;
  onceTitle: string;
  onceBody: string;
  monthlyTitle: string;
  monthlyBody: string;
  monthlyCancel: string;
  manageLink: string;
  howTitle: string;
  howMethods: string;
  howSteps: string[];
  soon: string;
  acceptBefore: string;
  acceptLink: string;
  offerLink: string;
  statSupporters: string;
  statMonthly: string;
  wallTitle: string;
  wallEmpty: string;
  lostLink: string;
  errors: Record<string, string>;
  thanksTitle: string;
  thanksLead: string;
  thanksPending: string;
  thanksFailed: string;
  thanksManage: string;
  thanksManageHint: string;
  thanksManageSoon: string;
  canceledTitle: string;
  canceledLead: string;
  tryAgain: string;
  manageTitle: string;
  manageAmount: string;
  manageStatus: string;
  perMonth: string;
  manageNext: string;
  manageStatusActive: string;
  manageStatusPastDue: string;
  manageStatusCanceled: string;
  manageCancel: string;
  manageDone: string;
  manageBadToken: string;
  manageFailed: string;
  ctaTitle: string;
  ctaText: string;
  ctaButton: string;
};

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
  support: SupportDict;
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
  support: {
    nav: "Поддержать",
    title: "Поддержать блог",
    lead:
      "Здесь нет рекламы, партнёрских ссылок и платных статей — и не будет: всё, что я пишу, открыто всем и всегда. Блог держится на времени, которое я на него трачу. Если он вам что-то дал, это можно вернуть деньгами.",
    leadWhat:
      "Оплата через форму ниже — добровольная поддержка блога vatyutov.com. Поддержать можно разово или оформить ежемесячную подписку на поддержку. Это не покупка товара и не оплата консультации: вы платите за то, чтобы блог продолжал существовать, и ничего не заказываете взамен.",
    leadOpen:
      "Весь контент остаётся открытым: и статьи, и архив доступны всем и всегда. Оплата не даёт доступа к закрытым материалам — закрытых материалов здесь нет.",
    vipTitle: "VIP-тариф «Фаундер + Live Teardown»",
    vipPrice: "24 900 ₽ / $270 · не более 10 мест",
    vipDescription:
      "Полный доступ к курсу «AI вместо штата»; закрытый 2,5-часовой групповой Zoom-разбор ваших архитектур, графов и MVP с Дмитрием; два персональных видео-фидбэка по вашей идее (модуль 1) и готовому MVP (модуль 6).",
    vipPayment:
      "Для бронирования и согласования способа оплаты напишите Дмитрию. Онлайн-оплата VIP на этой странице пока не подключена. Форма поддержки блога ниже не оплачивает VIP.",
    vipButton: "Написать о VIP-тарифе",
    vipEmailSubject: "VIP-тариф «Фаундер + Live Teardown»",
    once: "Разово",
    monthly: "Ежемесячно",
    monthlyPrice: "в месяц, отменить можно в любой момент",
    amount: "Сумма",
    amountHint: "Можно вписать свою — от",
    email: "Почта",
    emailHint:
      "Нужна платёжной системе для чека и на случай возврата. В открытом виде не хранится и никуда не публикуется, писем от меня не будет.",
    name: "Как вас подписать",
    nameHint: "Необязательно. Пустое поле — поддержка останется анонимной.",
    showName: "Показывать это имя в списке ниже",
    cardHintRu: "Российские карты, СБП, SberPay и T-Pay",
    cardHintIntl: "Иностранные карты и PayPal",
    switchToIntl: "У меня иностранная карта",
    switchToRu: "У меня российская карта",
    submit: "Поддержать",
    submitMonthly: "Подписаться",
    onceTitle: "Разовая поддержка",
    onceBody: "Один платёж, дальше ничего не списывается. Частые суммы:",
    monthlyTitle: "Ежемесячная подписка",
    monthlyBody:
      "Списание происходит раз в месяц, тем же способом оплаты, пока вы не отмените подписку.",
    monthlyCancel:
      "Отменить можно в любой момент — по личной ссылке управления подпиской, которая приходит сразу после первого платежа. Ссылку потеряли или что-то пошло не так — напишите мне, отменю руками.",
    manageLink: "Страница управления подпиской",
    howTitle: "Как это работает",
    howMethods: "Способы оплаты:",
    howSteps: [
      "Оплата проходит на защищённой странице платёжного провайдера. Реквизиты карты не проходят через этот сайт и здесь не хранятся.",
      "Услуга считается оказанной в момент зачисления платежа. Доставка не требуется и не производится: ничего материального не отгружается, файлы и доступы не высылаются.",
      "Чек приходит на почту, которую вы укажете при оплате. Её запрашивает платёжная система — для чека и на случай возврата.",
      "Возврат — по письму на почту ниже: с адреса, с которого платили, либо с указанием даты и суммы. Каждый случай решается индивидуально.",
    ],
    soon: "скоро",
    acceptBefore: "Нажимая кнопку оплаты, вы принимаете условия",
    acceptLink: "оферты",
    offerLink: "Оферта и реквизиты",
    statSupporters: "поддержали",
    statMonthly: "ежемесячно",
    wallTitle: "Спасибо",
    wallEmpty: "Пока здесь пусто — вы можете быть первым.",
    lostLink: "Потеряли ссылку управления подпиской — напишите мне",
    errors: {
      amount: "Сумма не подходит: минимум 100 ₽ или $2.",
      email: "Проверьте адрес почты.",
      provider: "Не понял, какой способ оплаты выбран. Попробуйте ещё раз.",
      provider_failed: "Платёжная система не ответила. Попробуйте через минуту.",
      rate: "Слишком много попыток подряд. Подождите минуту.",
    },
    thanksTitle: "Спасибо",
    thanksLead:
      "Платёж прошёл. Это правда важно — и это единственное, что здесь на что-то влияет.",
    thanksPending:
      "Платёж принят и ещё обрабатывается платёжной системой. Обновите страницу через минуту.",
    thanksFailed: "Платёж не прошёл. Деньги остались у вас.",
    thanksManage: "Управление подпиской",
    thanksManageHint:
      "Сохраните эту ссылку: по ней можно посмотреть статус и отменить подписку. Личного кабинета здесь нет, второй раз я её не пришлю.",
    thanksManageSoon:
      "Ссылка на управление подпиской появится здесь через минуту — обновите страницу.",
    canceledTitle: "Платёж не состоялся",
    canceledLead: "Ничего не списано. Если это вышло случайно — можно попробовать снова.",
    tryAgain: "Вернуться к поддержке",
    manageTitle: "Ваша подписка",
    manageAmount: "Сумма",
    manageStatus: "Статус",
    perMonth: "в месяц",
    manageNext: "Следующее списание",
    manageStatusActive: "активна",
    manageStatusPastDue: "последнее списание не прошло",
    manageStatusCanceled: "отменена",
    manageCancel: "Отменить подписку",
    manageDone: "Подписка отменена. Больше списаний не будет.",
    manageBadToken: "Ссылка неверная или устарела. Напишите мне, и я разберусь.",
    manageFailed: "Не получилось отменить. Напишите мне, я отменю руками.",
    ctaTitle: "Если статья пригодилась",
    ctaText:
      "Блог живёт без рекламы и платных статей. Поддержать его можно разово или ежемесячно.",
    ctaButton: "Поддержать блог",
  },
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
  support: {
    nav: "Support",
    title: "Support the blog",
    lead:
      "No ads, no affiliate links, no paywalled posts — and there won't be any: everything I write stays open to everyone. What the blog runs on is the time I put into it. If it gave you something, you can give some of it back.",
    leadWhat:
      "Payments through the form below are voluntary support for the vatyutov.com blog. You can support it once, or take out a monthly support subscription. This is not a purchase of goods and not payment for consulting: you are paying so the blog keeps existing, and you are not ordering anything in return.",
    leadOpen:
      "All content stays open: the writing and the archive are available to everyone, always. Payment grants no access to paywalled material — there is none here.",
    vipTitle: "VIP: Founder + Live Teardown",
    vipPrice: "24,900 RUB / $270 · up to 10 places",
    vipDescription:
      "Full access to the AI course, a private 2.5-hour group Zoom review of your architecture, workflows and MVP with Dmitry, and two personal video reviews of your idea (module 1) and completed MVP (module 6).",
    vipPayment:
      "Email Dmitry to discuss reserving a place and payment. Online VIP checkout is not yet available on this page. The blog support form below does not pay for VIP.",
    vipButton: "Contact Dmitry about VIP",
    vipEmailSubject: "VIP: Founder + Live Teardown",
    once: "One-off",
    monthly: "Monthly",
    monthlyPrice: "a month, cancel any time",
    amount: "Amount",
    amountHint: "Any amount from",
    email: "Email",
    emailHint:
      "The payment provider needs it for the receipt and in case of a refund. It is never stored in the clear, never published, and I will not email you.",
    name: "How to credit you",
    nameHint: "Optional. Leave it empty and your support stays anonymous.",
    showName: "Show this name in the list below",
    cardHintRu: "Russian cards, SBP, SberPay and T-Pay",
    cardHintIntl: "International cards and PayPal",
    switchToIntl: "I have a non-Russian card",
    switchToRu: "I have a Russian card",
    submit: "Support",
    submitMonthly: "Subscribe",
    onceTitle: "One-off support",
    onceBody: "A single payment, with nothing charged afterwards. Common amounts:",
    monthlyTitle: "Monthly subscription",
    monthlyBody:
      "You are charged once a month, using the same payment method, until you cancel.",
    monthlyCancel:
      "You can cancel at any time — via the personal management link that arrives right after the first payment. Lost the link, or something went wrong? Write to me and I will cancel it by hand.",
    manageLink: "Subscription management page",
    howTitle: "How it works",
    howMethods: "Payment methods:",
    howSteps: [
      "Payment happens on the payment provider's secure page. Card details never pass through this site and are not stored here.",
      "The service counts as rendered at the moment the payment is credited. No delivery is required or performed: nothing physical is shipped, and no files or access are sent.",
      "The receipt goes to the email you give at checkout. The payment provider asks for it — for the receipt and in case of a refund.",
      "Refunds: write to the address below, either from the address you paid with or quoting the date and amount. Every case is decided individually.",
    ],
    soon: "soon",
    acceptBefore: "By pressing the payment button you accept the",
    acceptLink: "offer terms",
    offerLink: "Offer and details",
    statSupporters: "supporters",
    statMonthly: "monthly",
    wallTitle: "Thank you",
    wallEmpty: "Nobody here yet — you could be the first.",
    lostLink: "Lost your subscription link? Write to me",
    errors: {
      amount: "That amount does not work: the minimum is $2 (or 100 ₽).",
      email: "Please check the email address.",
      provider: "I could not tell which payment method you picked. Try again.",
      provider_failed: "The payment provider did not answer. Try again in a minute.",
      rate: "Too many attempts in a row. Give it a minute.",
    },
    thanksTitle: "Thank you",
    thanksLead:
      "The payment went through. It genuinely matters — and it is the only thing here that moves anything.",
    thanksPending:
      "The payment was accepted and is still being processed. Refresh this page in a minute.",
    thanksFailed: "The payment did not go through. Your money stayed with you.",
    thanksManage: "Manage subscription",
    thanksManageHint:
      "Save this link: it shows the status and cancels the subscription. There is no account area here, and I cannot send it again.",
    thanksManageSoon:
      "The subscription management link will appear here in a minute — refresh the page.",
    canceledTitle: "Payment not completed",
    canceledLead: "Nothing was charged. If that was an accident, you can try again.",
    tryAgain: "Back to the support page",
    manageTitle: "Your subscription",
    manageAmount: "Amount",
    manageStatus: "Status",
    perMonth: "a month",
    manageNext: "Next charge",
    manageStatusActive: "active",
    manageStatusPastDue: "last charge failed",
    manageStatusCanceled: "cancelled",
    manageCancel: "Cancel subscription",
    manageDone: "Cancelled. There will be no further charges.",
    manageBadToken: "This link is wrong or expired. Write to me and I will sort it out.",
    manageFailed: "Cancelling failed. Write to me and I will do it by hand.",
    ctaTitle: "If this was useful",
    ctaText:
      "This blog runs without ads or paywalls. You can support it once or every month.",
    ctaButton: "Support the blog",
  },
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
