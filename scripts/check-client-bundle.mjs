/**
 * Страховка от утечки серверных секретов в клиентский бандл.
 *
 * Next вырезает из клиентского кода всё, что не начинается с NEXT_PUBLIC_, но
 * ошибиться легко: достаточно случайно назвать переменную NEXT_PUBLIC_SERVICE_KEY
 * или заинлайнить значение в компонент. Проверка ищет в .next/static и имена
 * серверных переменных, и — если они заданы в окружении — сами их значения.
 *
 * Запуск: npm run verify:bundle (после next build).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const BUNDLE_DIR = ".next/static";

/** Имена, которых в клиентском коде быть не должно ни при каких условиях. */
const FORBIDDEN_NAMES = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_SERVICE_KEY",
  "REVALIDATE_SECRET",
  "GITHUB_CLIENT_SECRET",
  "ADMIN_SESSION_SECRET",
  // Поддержка блога. Форма на /support — клиентский компонент, и она тянет за
  // собой src/lib/support/config.ts; один неверный импорт оттуда — и ключ от
  // денег или от расшифровки почты уехал бы в браузер.
  // YOOKASSA_SHOP_ID и LAVATOP_OFFER_*_ID здесь намеренно нет: это
  // идентификаторы, а не секреты.
  "YOOKASSA_SECRET_KEY",
  "LAVATOP_API_KEY",
  "LAVATOP_WEBHOOK_KEY",
  "SUPPORT_TOKEN_SECRET",
  "PII_ENCRYPTION_KEY",
  "CRON_SECRET",
];

/** Значения из окружения — на случай, если секрет заинлайнили без имени. */
const FORBIDDEN_VALUES = FORBIDDEN_NAMES.map((name) => process.env[name]).filter(
  (value) => typeof value === "string" && value.length >= 16,
);

function* files(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* files(full);
    else yield full;
  }
}

const problems = [];
let scanned = 0;

for (const file of files(BUNDLE_DIR)) {
  if (!/\.(js|mjs|css|json|map)$/.test(file)) continue;
  scanned += 1;
  const content = readFileSync(file, "utf8");

  for (const name of FORBIDDEN_NAMES) {
    if (content.includes(name)) problems.push(`${file}: упомянуто имя ${name}`);
  }
  for (const value of FORBIDDEN_VALUES) {
    if (content.includes(value)) problems.push(`${file}: заинлайнено значение секрета`);
  }
}

if (scanned === 0) {
  console.error(`✗ ${BUNDLE_DIR} пуст или отсутствует — сначала npm run build`);
  process.exit(1);
}

if (problems.length > 0) {
  console.error("✗ В клиентском бандле найдены серверные секреты:");
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log(`✓ Клиентский бандл чист (проверено файлов: ${scanned})`);
