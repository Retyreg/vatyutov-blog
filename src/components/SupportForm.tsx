"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { t, type Locale } from "@/lib/i18n";
import {
  DEFAULT_PROVIDER,
  MIN_AMOUNT,
  MONTHLY_AMOUNT,
  PRESETS,
  PROVIDER_CURRENCY,
  formatAmount,
} from "@/lib/support/config";
import type { SupportProviderId } from "@/lib/support/types";

/**
 * Единственный клиентский компонент во всей поддержке.
 *
 * Обычная форма с method="post": ответом приходит 303 на страницу оплаты
 * провайдера, и браузер идёт по нему сам. Через fetch этот редирект стал бы
 * opaque-ответом, и никуда бы человек не попал.
 *
 * Из состояния здесь только то, что меняет вид формы: разово или ежемесячно,
 * какой контур и какая сумма. Ни одного секрета, ни одного SDK провайдера —
 * config.ts тянет за собой только типы.
 *
 * Хуков, зависящих от запроса, здесь нет намеренно: с useSearchParams форма не
 * попала бы в статический HTML и появлялась бы только после гидратации.
 * Сообщение об ошибке живёт отдельно, в SupportError.
 *
 * providers — контуры, у которых залиты ключи (см. lib/support/readiness.ts).
 * Их может быть один: бординг ЮKassa и офферы lava.top появляются в разное
 * время, и показывать переключатель на контур, который вернёт ошибку, хуже,
 * чем не показывать его вовсе.
 *
 * Замок на отправку. Первый же живой платёж пришёл двумя строками с разницей
 * в 0,2 с: кнопку нажали дважды, пока браузер ждал редирект на страницу
 * оплаты, и на каждое нажатие ушёл свой счёт в ЮKassa. Человек оплатил один,
 * второй остался висеть в pending. После первого submit кнопка гаснет —
 * браузер и так уже идёт по 303, второму нажатию тут делать нечего.
 */

const field =
  "mt-1 w-full rounded border border-hairline bg-transparent px-3 py-2 text-base outline-none focus:border-accent";
const label = "block text-sm font-semibold";
const hint = "mt-1 text-xs text-muted";

type Mode = "once" | "monthly";

export function SupportForm({
  locale,
  providers,
}: {
  locale: Locale;
  providers: SupportProviderId[];
}) {
  const strings = t(locale).support;

  // Дефолт по локали — но только если этот контур вообще доступен.
  const preferred = DEFAULT_PROVIDER[locale];
  const initial = providers.includes(preferred) ? preferred : providers[0];

  const [providerId, setProviderId] = useState<SupportProviderId>(initial);
  const [mode, setMode] = useState<Mode>("once");
  const [submitting, setSubmitting] = useState(false);

  // Кнопка «Назад» со страницы оплаты часто поднимает страницу из bfcache —
  // вместе с состоянием React, то есть с уже погашенной кнопкой. pageshow с
  // persisted — единственный сигнал, что это случилось.
  useEffect(() => {
    function restore(event: PageTransitionEvent) {
      if (event.persisted) setSubmitting(false);
    }
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  const currency = PROVIDER_CURRENCY[providerId];
  const presets = PRESETS[currency];
  const [amount, setAmount] = useState<string>(String(PRESETS[PROVIDER_CURRENCY[initial]][1]));

  const canSwitch = providers.length > 1;

  /** Смена контура меняет валюту — прежняя сумма в ней уже ничего не значит. */
  function switchProvider() {
    const next: SupportProviderId = providerId === "yookassa" ? "lavatop" : "yookassa";
    setProviderId(next);
    setAmount(String(PRESETS[PROVIDER_CURRENCY[next]][1]));
  }

  return (
    <form
      method="post"
      action="/api/support/checkout"
      onSubmit={() => setSubmitting(true)}
      className="mt-10 space-y-7"
    >
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="provider" value={providerId} />
      <input type="hidden" name="recurring" value={mode} />

      <div className="flex gap-2">
        {(["once", "monthly"] as Mode[]).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setMode(value)}
            aria-pressed={mode === value}
            className={`rounded px-4 py-2 text-sm font-semibold ${
              mode === value
                ? "bg-ink text-bg!"
                : "border border-hairline text-muted hover:text-ink"
            }`}
          >
            {value === "once" ? strings.once : strings.monthly}
          </button>
        ))}
      </div>

      {mode === "once" ? (
        <div>
          <label htmlFor="amount" className={label}>
            {strings.amount}
          </label>

          <div className="mt-2 flex flex-wrap gap-2">
            {presets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAmount(String(preset))}
                aria-pressed={amount === String(preset)}
                className={`rounded px-3 py-1.5 text-sm ${
                  amount === String(preset)
                    ? "border border-accent text-accent"
                    : "border border-hairline text-muted hover:text-ink"
                }`}
              >
                {formatAmount(preset, currency)}
              </button>
            ))}
          </div>

          <input
            id="amount"
            name="amount"
            type="text"
            inputMode="decimal"
            required
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            className={`${field} font-mono`}
          />
          <p className={hint}>
            {strings.amountHint} {formatAmount(MIN_AMOUNT[currency], currency)}.
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted">
          {formatAmount(MONTHLY_AMOUNT[currency], currency)} {strings.monthlyPrice}
        </p>
      )}

      <div>
        <label htmlFor="email" className={label}>
          {strings.email}
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          maxLength={254}
          className={field}
        />
        <p className={hint}>{strings.emailHint}</p>
      </div>

      <div>
        <label htmlFor="display_name" className={label}>
          {strings.name}
        </label>
        <input
          id="display_name"
          name="display_name"
          type="text"
          maxLength={60}
          className={field}
        />
        <p className={hint}>{strings.nameHint}</p>

        <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" name="is_public" className="size-4" />
          {strings.showName}
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <button
          type="submit"
          disabled={submitting}
          className="rounded bg-ink px-5 py-2.5 text-sm font-semibold text-bg! disabled:cursor-wait disabled:opacity-60"
        >
          {mode === "monthly" ? strings.submitMonthly : strings.submit}
        </button>

        <span className="text-xs text-muted">
          {providerId === "yookassa" ? strings.cardHintRu : strings.cardHintIntl}
        </span>
      </div>

      {/* Акцепт по оферте: нажатие кнопки оплаты = согласие. Об этом здесь и сказано. */}
      <p className="-mt-4 text-xs text-muted">
        {strings.acceptBefore}{" "}
        <Link href={`/${locale}/offer`} className="muted-link underline">
          {strings.acceptLink}
        </Link>
        .
      </p>

      {/*
        Переключатель контура, а не автоопределение по гео-IP: человек сам
        знает, какая у него карта, а IP регулярно врёт на VPN и в поездках.
        Пока контур один — переключать не на что.
      */}
      {canSwitch ? (
        <button
          type="button"
          onClick={switchProvider}
          className="muted-link cursor-pointer text-sm underline"
        >
          {providerId === "yookassa" ? strings.switchToIntl : strings.switchToRu}
        </button>
      ) : null}
    </form>
  );
}
