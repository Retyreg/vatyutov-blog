import assert from "node:assert/strict";
import { test } from "node:test";

import { withRetry } from "../src/lib/fetch-retry.ts";

/** Фейковый fetch: отдаёт ответы по очереди, считает вызовы. */
function scripted(...steps) {
  const calls = [];
  const fetchLike = async (input, init) => {
    calls.push({ input, init });
    const step = steps.shift();
    if (step instanceof Error) throw step;
    return new Response(null, { status: step });
  };
  return { fetchLike, calls };
}

const NO_WAIT = [0, 0];

test("успешный ответ отдаётся с первой попытки", async () => {
  const { fetchLike, calls } = scripted(200);
  const res = await withRetry(fetchLike, NO_WAIT)("https://x/rest/v1/posts", { method: "GET" });
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
});

test("504 повторяется; повтор несёт те же поля плюс свежий signal", async () => {
  const { fetchLike, calls } = scripted(504, 200);
  const init = { method: "GET", headers: { apikey: "k" } };
  const res = await withRetry(fetchLike, NO_WAIT)("https://x/rest/v1/posts", init);
  assert.equal(res.status, 200);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].init, init);
  // signal — опт-аут из мемоизации fetch в Next.js: без него повтор вернул бы
  // клон того же 504 (см. комментарий в fetch-retry.ts).
  const { signal, ...rest } = calls[1].init;
  assert.deepEqual(rest, init);
  assert.ok(signal instanceof AbortSignal);
  assert.equal(signal.aborted, false);
});

test("чужой signal на повторе сохраняется", async () => {
  const { fetchLike, calls } = scripted(504, 200);
  const init = { method: "GET", signal: new AbortController().signal };
  await withRetry(fetchLike, NO_WAIT)("https://x", init);
  assert.equal(calls[1].init, init);
});

test("сетевая ошибка повторяется", async () => {
  const { fetchLike, calls } = scripted(new TypeError("fetch failed"), 200);
  const res = await withRetry(fetchLike, NO_WAIT)("https://x");
  assert.equal(res.status, 200);
  assert.equal(calls.length, 2);
});

test("после исчерпания попыток отдаётся последний 504, а не исключение", async () => {
  const { fetchLike, calls } = scripted(504, 503, 502);
  const res = await withRetry(fetchLike, NO_WAIT)("https://x");
  assert.equal(res.status, 502);
  assert.equal(calls.length, 3);
});

test("после исчерпания попыток сетевая ошибка пробрасывается", async () => {
  const boom = new TypeError("fetch failed");
  const { fetchLike, calls } = scripted(boom, boom, boom);
  await assert.rejects(withRetry(fetchLike, NO_WAIT)("https://x"), boom);
  assert.equal(calls.length, 3);
});

test("4xx и 500 не повторяются: ответ содержательный", async () => {
  for (const status of [400, 401, 404, 406, 500]) {
    const { fetchLike, calls } = scripted(status, 200);
    const res = await withRetry(fetchLike, NO_WAIT)("https://x");
    assert.equal(res.status, status);
    assert.equal(calls.length, 1, `status ${status}`);
  }
});
