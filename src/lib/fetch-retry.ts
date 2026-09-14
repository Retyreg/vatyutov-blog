/**
 * Повтор запроса при временном сбое на стороне шлюза.
 *
 * Supabase раз в несколько сотен запросов отвечает 504 ровно через 5 секунд —
 * не на тяжёлых запросах, а на любых: база на маленьком компьюте на миг
 * перестаёт отвечать. Для сайта это означало упавшую сборку на Vercel или
 * пятисотку при ISR-ревалидации. Второй запрос через полсекунды проходит.
 *
 * Повторяем только то, что заведомо безопасно повторить: сетевую ошибку
 * (ответа не было вовсе) и 502/503/504 (запрос не дошёл до Postgres или
 * шлюз не дождался ответа). 5xx от самого PostgREST и любые 4xx не
 * повторяем — там ответ уже содержательный.
 */

type FetchLike = typeof fetch;

const RETRIABLE_STATUSES = new Set([502, 503, 504]);

/** Паузы перед второй и третьей попыткой, мс. */
const DEFAULT_DELAYS_MS = [500, 1500];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isRetriableResponse(res: Response): boolean {
  return RETRIABLE_STATUSES.has(res.status);
}

/**
 * Next.js мемоизирует одинаковые GET/HEAD в рамках одного рендера
 * (dedupe-fetch.js, на React.cache), причём независимо от статуса ответа:
 * повторный запрос с теми же аргументами вернул бы клон того же 504.
 * Единственный опт-аут в его коде — наличие `signal` в опциях, поэтому на
 * повторные попытки подставляем свежий сигнал. В ключ data cache он не
 * входит, а 504 туда и так не пишется (кэшируется только status 200).
 *
 * Чужой signal не трогаем — но тогда повтор снова упрётся в мемоизацию и
 * реально в сеть не пойдёт. Сейчас ни один вызов abortSignal() не передаёт;
 * если появится, ретрай для него нужно будет делать иначе.
 */
function retryInit(init: RequestInit | undefined): RequestInit {
  if (init?.signal) return init;
  return { ...init, signal: new AbortController().signal };
}

export function withRetry(
  baseFetch: FetchLike,
  delaysMs: readonly number[] = DEFAULT_DELAYS_MS,
): FetchLike {
  return async (input, init) => {
    let lastError: unknown;
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await baseFetch(input, attempt === 0 ? init : retryInit(init));
        if (!isRetriableResponse(res) || attempt >= delaysMs.length) return res;
        // Тело неудачного ответа не нужно, но соединение надо отпустить.
        // Если тело уже занято, это не наша проблема — не маскируем ответ.
        await res.body?.cancel().catch(() => {});
      } catch (error) {
        lastError = error;
        if (attempt >= delaysMs.length) throw error;
      }
      await sleep(delaysMs[attempt]);
    }
    // Недостижимо: цикл либо вернул ответ, либо бросил. Для TypeScript.
    throw lastError;
  };
}
