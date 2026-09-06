import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

import { supportEnv } from "@/lib/support/env";

/**
 * Крипто поддержки: хэш email, его шифрование и токены управления подпиской.
 *
 * Почему шифруем здесь, а не в Postgres. Запись в базу идёт через PostgREST, и
 * вызов pgp_sym_encrypt означал бы, что PII_ENCRYPTION_KEY уезжает аргументом
 * SQL-запроса — то есть попадает в логи базы и в pg_stat_statements, в одно
 * место с шифротекстом. Здесь ключ не покидает процесс.
 */

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12; // рекомендованная длина nonce для GCM
const KEY_BYTES = 32;

/**
 * Ключ из окружения: 64 hex-символа (openssl rand -hex 32) или base64 на
 * 32 байта. Всё остальное — громкая ошибка при старте, а не молчаливое
 * шифрование обрезанным ключом.
 */
function key(): Buffer {
  const raw = supportEnv("PII_ENCRYPTION_KEY").trim();
  if (/^[0-9a-f]{64}$/i.test(raw)) return Buffer.from(raw, "hex");

  const decoded = Buffer.from(raw, "base64");
  if (decoded.length === KEY_BYTES) return decoded;

  throw new Error(
    "PII_ENCRYPTION_KEY должен быть 32 байта: 64 hex-символа (openssl rand -hex 32) или base64.",
  );
}

/**
 * Нормализация адреса перед хэшированием. Регистр и пробелы по краям — то, чем
 * один и тот же человек отличается от самого себя; всё остальное (точки в
 * gmail, плюс-адресация) трогать нельзя, это разные адреса с точки зрения
 * почтового сервера.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Ключ идемпотентности человека: один адрес — одна строка blog.supporters. */
export function emailHash(email: string): string {
  return createHash("sha256").update(normalizeEmail(email)).digest("hex");
}

/** AES-256-GCM. Формат хранения: base64(iv):base64(tag):base64(ciphertext). */
export function encryptEmail(email: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(normalizeEmail(email), "utf8"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), ciphertext]
    .map((part) => part.toString("base64"))
    .join(":");
}

/**
 * Обратная операция. Вызывается только из /admin/support.
 * Порченый или подменённый шифротекст — исключение от GCM, а не тихий мусор.
 */
export function decryptEmail(stored: string): string {
  const parts = stored.split(":");
  if (parts.length !== 3) throw new Error("Испорченный email_enc: ожидалось три части.");

  const [iv, tag, ciphertext] = parts.map((part) => Buffer.from(part, "base64"));
  const decipher = createDecipheriv(ALGORITHM, key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

/**
 * Токен управления подпиской.
 *
 * Личного кабинета у читателя нет и заводить его ради одной кнопки «отменить»
 * не стоит. Вместо этого ссылка сама себе пропуск: id подписки плюс HMAC от
 * него. Подобрать нельзя, а отозвать все ссылки разом = сменить
 * SUPPORT_TOKEN_SECRET.
 */
export function manageToken(subscriptionId: string): string {
  return createHmac("sha256", supportEnv("SUPPORT_TOKEN_SECRET"))
    .update(subscriptionId)
    .digest("base64url");
}

/** Сравнение постоянного времени: обычное === утекает позицию первого несовпадения. */
export function verifyManageToken(subscriptionId: string, token: string): boolean {
  const provided = Buffer.from(token);
  const expected = Buffer.from(manageToken(subscriptionId));
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

/** То же сравнение для ключей вебхуков, где секрет приходит заголовком. */
export function secretMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
