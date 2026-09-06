import type { Locale } from "@/lib/i18n";

/**
 * Единый интерфейс двух платёжных контуров.
 *
 * Всё приложение выше этого файла не знает ни про ЮKassa, ни про lava.top: оно
 * зовёт createCheckout и получает из parseWebhook нормализованное событие.
 * Добавить третьего провайдера — значит написать один файл в providers/ и
 * строчку в реестре, не трогая ни маршруты, ни страницы, ни базу.
 */

export type SupportProviderId = "yookassa" | "lavatop";
export type SupportCurrency = "RUB" | "USD" | "EUR";
export type SupportKind = "one_time" | "subscription_initial" | "subscription_renewal";
export type PaymentStatus = "pending" | "succeeded" | "canceled" | "refunded";
export type SubscriptionStatus = "active" | "past_due" | "canceled";

export type CheckoutInput = {
  /** Сумма в валюте, не в копейках. */
  amount: number;
  currency: SupportCurrency;
  /** true — ежемесячная поддержка, false — разовый донат. */
  recurring: boolean;
  email: string;
  locale: Locale;
  /**
   * Наш собственный uuid строки blog.payments. Уходит провайдеру ключом
   * идемпотентности и/или в метаданные — чтобы повтор запроса не создал
   * второй платёж.
   */
  paymentId: string;
  /** Куда провайдер вернёт человека после успешной оплаты. */
  returnUrl: string;
  /** Куда — после отказа или отмены. ЮKassa умеет только один URL и берёт returnUrl. */
  cancelUrl: string;
  /** Назначение платежа: то, что человек увидит в чеке и в выписке. */
  description: string;
};

export type CheckoutResult = {
  /** Страница оплаты провайдера. */
  redirectUrl: string;
  /** Идентификатор платежа на стороне провайдера. */
  providerPaymentId: string;
};

/**
 * Событие провайдера, приведённое к общему виду.
 *
 * Намеренно плоское и почти всё nullable: провайдеры присылают разные наборы
 * полей, и притворяться, что данные есть, когда их нет, дороже, чем проверить
 * null в одном месте обработчика.
 */
export type NormalizedEvent = {
  provider: SupportProviderId;
  /** Ключ идемпотентности события, уникален в пределах провайдера. */
  eventId: string;
  /** Идентификатор платежа у провайдера. */
  providerPaymentId: string;
  status: PaymentStatus;
  amount: number | null;
  currency: SupportCurrency | null;
  /** Есть только там, где провайдер его присылает (lava.top). */
  email: string | null;
  /**
   * Ссылка на подписку: у ЮKassa — payment_method_id сохранённого способа
   * оплаты, у lava.top — parentContractId. По ней обработчик находит или
   * заводит строку blog.subscriptions.
   */
  subscriptionRef: string | null;
  /** Событие означает, что подписка закончилась и списаний больше не будет. */
  cancelsSubscription: boolean;
  /** Провайдер сообщил, что это платёж по подписке (первый или продление). */
  recurring: boolean;
  /** Что именно пришло от провайдера. Кладётся в payments.raw целиком. */
  raw: unknown;
};

export interface SupportProvider {
  id: SupportProviderId;
  createCheckout(input: CheckoutInput): Promise<CheckoutResult>;
  /**
   * Возвращает null, если событие нам неинтересно (например, промежуточный
   * статус). Бросает WebhookAuthError, если запрос не прошёл проверку
   * подлинности.
   */
  parseWebhook(request: Request): Promise<NormalizedEvent | null>;
}

/** Вебхук не прошёл проверку подлинности — маршрут отвечает 401. */
export class WebhookAuthError extends Error {
  constructor(message = "Webhook authentication failed") {
    super(message);
    this.name = "WebhookAuthError";
  }
}
