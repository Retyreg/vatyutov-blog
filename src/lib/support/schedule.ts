/**
 * Расписание списаний. Чистые функции без импортов — их гоняют тесты.
 */

/** Столько неудачных списаний подряд — и подписка закрывается. */
export const MAX_FAILED_CHARGES = 3;

/**
 * Тот же день следующего месяца, в UTC.
 *
 * 31 января + месяц = 28 (или 29) февраля, а не 3 марта: наивный
 * setUTCMonth(+1) переполняет дату и уводит день списания вперёд, а через год
 * такой подписки день съезжает на неделю.
 */
export function addMonthUTC(date: Date): Date {
  const day = date.getUTCDate();
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;

  // Нулевой день следующего месяца — это последний день текущего.
  const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  return new Date(
    Date.UTC(
      year,
      month,
      Math.min(day, lastDayOfTargetMonth),
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
    ),
  );
}

/**
 * Дата следующего списания.
 *
 * Считается от предыдущей плановой даты, а не от «сейчас»: иначе день списания
 * уползал бы вперёд на каждый прогон крона, который случается позже
 * назначенного времени.
 *
 * Цикл нужен для догоняющего случая: если списание не проходило два месяца, а
 * потом прошло, «плановая + месяц» окажется в прошлом, и крон списал бы снова
 * на следующем же прогоне. Шагаем месяцами, пока не окажемся в будущем, —
 * день месяца при этом сохраняется.
 */
export function nextChargeAt(previous: Date | null, now: Date): Date {
  let next = addMonthUTC(previous ?? now);
  while (next.getTime() <= now.getTime()) {
    next = addMonthUTC(next);
  }
  return next;
}

/**
 * Ключ идемпотентности автосписания: sub:{id}:{yyyy-mm}.
 *
 * Разрешает ровно одну попытку в календарный месяц. Два запуска крона в сутки,
 * ретрай после таймаута сети, ручной прогон — всё это вернёт тот же платёж
 * вместо второго списания.
 */
export function chargeIdempotenceKey(subscriptionId: string, now: Date): string {
  const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  return `sub:${subscriptionId}:${month}`;
}
