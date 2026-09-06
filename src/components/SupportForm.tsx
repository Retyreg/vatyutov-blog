"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";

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
 * Код ошибки читается здесь же через useSearchParams, а не приходит
 * пропсом из страницы: страница с searchParams перестала бы быть статической,
 * а она у нас статика с revalidate = 3600. Поэтому компонент оборачивается в
 * <Suspense> на вызывающей стороне.
 */

const field =
  "mt-1 w-full rounded border border-hairline bg-transparent px-3 py-2 text-base outline-none focus:border-accent";
const label = "block text-sm font-semibold";
const hint = "mt-1 text-xs text-muted";

type Mode = "once" | "monthly";

export function SupportForm({ locale }: { locale: Locale }) {
  const strings = t(locale).support;
  const error = useSearchParams().get("error");

  const [providerId, setProviderId] = useState<SupportProviderId>(DEFAULT_PROVIDER[locale]);
  const [mode, setMode] = useState<Mode>("once");

  const currency = PROVIDER_CURRENCY[providerId];
  const presets = PRESETS[currency];
  const [amount, setAmount] = useState<string>(String(presets[1]));

  /** Смена контура меняет валюту — прежняя сумма в ней уже ничего не значит. */
  function switchProvider() {
    const next: SupportProviderId = providerId === "yookassa" ? "lavatop" : "yookassa";
    setProviderId(next);
    setAmount(String(PRESETS[PROVIDER_CURRENCY[next]][1]));
  }

  return (
    <form method="post" action="/api/support/checkout" className="mt-10 space-y-7">
      {error ? (
        <p
          role="alert"
          className="rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm"
        >
          {strings.errors[error] ?? strings.errors.provider_failed}
        </p>
      ) : null}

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
          className="rounded bg-ink px-5 py-2.5 text-sm font-semibold text-bg!"
        >
          {mode === "monthly" ? strings.submitMonthly : strings.submit}
        </button>

        <span className="text-xs text-muted">
          {providerId === "yookassa" ? strings.cardHintRu : strings.cardHintIntl}
        </span>
      </div>

      {/*
        Переключатель контура, а не автоопределение по гео-IP: человек сам
        знает, какая у него карта, а IP регулярно врёт на VPN и в поездках.
      */}
      <button
        type="button"
        onClick={switchProvider}
        className="muted-link cursor-pointer text-sm underline"
      >
        {providerId === "yookassa" ? strings.switchToIntl : strings.switchToRu}
      </button>
    </form>
  );
}
