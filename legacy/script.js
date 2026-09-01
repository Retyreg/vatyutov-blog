/* =====================================================
   VYUD Portfolio — script.js
   i18n (EN/RU) + mobile menu + scroll reveal
   Default language: EN. Choice persists in localStorage.
   ===================================================== */

const I18N = {
  ru: {
    'meta.title': 'Дмитрий Ватютов — AI Product Leader',
    'meta.description': 'Продуктовый лидер, который сам шипит AI-продукты. Exit, 275K пользователей, 150+ команд под менторством, 6 AI-продуктов руками на Claude Code.',

    // Nav
    'nav.role': 'AI Product Leader',
    'nav.vision': 'Подход',
    'nav.traction': 'Опыт',
    'nav.products': 'Продукты',
    'nav.about': 'Обо мне',
    'nav.tech': 'Код',
    'nav.blog': 'Статьи',
    'nav.cta': 'Связаться',

    // Hero
    'hero.badge': 'Строю AI-продукты соло, в открытую',
    'hero.title1': 'Я сам шиплю AI-продукты.',
    'hero.title2': 'Сложным был никогда не код.',
    'hero.subtitle': '11 лет строю продукты в FinTech, EdTech и энтерпрайзе. Exit, 275K пользователей в 69 странах, 150+ команд под менторством. За последние девять месяцев собрал <strong>6 AI-продуктов руками на Claude Code</strong> — и понял: когда разработка дешевеет, вся работа сводится к суждению.',
    'hero.cta1': 'Связаться',
    'hero.cta2': 'Смотреть работы',
    'hero.stat1': 'AI-продукта соло',
    'hero.stat2': 'пользователей',
    'hero.stat3': 'стран',
    'hero.stat4': 'команд под менторством',

    // Approach (how I think)
    'vision.kicker': 'Как я думаю',
    'vision.title': 'Когда разработка дешевеет, работа — это <em>суждение</em>.',
    'vision.card1.title': 'Шипить — не узкое место',
    'vision.card1.text': 'Claude Code пишет код. Поэтому вопрос больше не «сможем ли собрать», а «должно ли это существовать и для кого». Этот отбор и есть работа.',
    'vision.card2.title': 'Демо — это не продукт',
    'vision.card2.text': 'В энтерпрайз-AI команды радуются демо — а потом выясняют, что настоящим продуктом были дистрибуция и evals. Я строю вторую часть.',
    'vision.card3.title': 'Evals важнее ощущений',
    'vision.card3.text': 'Фича без eval — это догадка. Я пишу eval до фичи, чтобы знать: смена модели помогла или тихо что-то сломала.',
    'vision.card4.title': 'Преподавание держит честным',
    'vision.card4.text': 'Объяснение продукта 150+ командам заставляет думать достаточно просто, чтобы быть правдой. Если не могу объяснить — значит, ещё не понял.',

    // Work (what's shipped)
    'traction.kicker': 'Опыт',
    'traction.title': 'Что я реально отгрузил.',
    'traction.lead': 'Я не рассуждаю об AI-продуктах абстрактно. Я их строю, шиплю и читаю аналитику — включая те, что провалились. Каждая ссылка ниже — живой деплой.',
    'traction.m1.label': 'AI-продуктов, соло',
    'traction.m1.detail': 'LMS, Publisher, Sales, Hire, CRM, Frontline — на одном бэкенде FastAPI + Supabase, за 9 месяцев.',
    'traction.m2.label': 'Публичных репозиториев',
    'traction.m2.detail': 'Build-in-public как принцип. Исходники на GitHub: <a href="https://github.com/Retyreg" target="_blank" rel="noopener">@Retyreg</a>',
    'traction.m3.label': 'От идеи до MVP',
    'traction.m3.detail': 'AI-оркестрированный спринт. Доказано в банке — time-to-market сокращён в 6 раз.',
    'traction.m4.label': 'NPS внутреннего AI-маркетплейса',
    'traction.m4.detail': 'Маркетплейс AI & Product Services, который я построил и запустил в OTP Bank.',
    'traction.milestones': 'Майлстоуны',
    'traction.ms1': 'Запущен Telegram-бот VYUD AI на aiogram + GPT-4o + Whisper.',
    'traction.ms2': 'Streamlit MVP отгружен на app.vyud.online; платежи через Telegram Stars в проде.',
    'traction.ms3': 'Multi-question types + экспорт в SCORM 1.2 — открыли B2B-сегмент HR.',
    'traction.ms4': 'VYUD Publisher (SvelteKit + 11 LLM) живёт на publisher.vyud.tech.',
    'traction.ms5': 'CRM + UTM-воронка + реферальная программа (20% комиссия, 3 месяца).',
    'traction.ms6': 'Миграция на React + TypeScript Mini App; пилот Frontline в HoReCa.',
    'traction.ms7': 'Шесть AI-продуктов в проде; строю и пишу в открытую.',

    // Products
    'products.kicker': 'Продукты',
    'products.title': 'Шесть продуктов. Один бэкенд. Соло.',
    'products.lead': 'Одно AI-ядро, одна авторизация, одна Supabase на все шесть. Когда новый продукт стоит дни, сложный выбор — какие из них заслуживают существования.',
    'products.lms': 'Граф знаний + AI-репетитор + интервальные повторения SM-2. Адаптивный учебный трек из любого исходника.',
    'products.publisher': 'Контент-движок на SvelteKit + FastAPI. 11 LLM, авто-постинг в Telegram и LinkedIn. Контент-операции на автопилоте.',
    'products.sales': 'AI-агент для квалификации лидов и SaaS-демо. Передаёт прогретых клиентов человеку-клозеру.',
    'products.hire': 'Интерактивные интервью и оценка скиллов из любой вакансии. Сокращает HR-скрининг с дней до минут.',
    'products.crm': 'Воронка лидов, платежей и напоминаний, интегрированная с ботом и LMS. Для соло-фаундеров и малых команд.',
    'products.frontline': 'SOP-инструкции, микро-тесты и сертификаты для HoReCa и ритейла. Telegram-нативный — встречает сотрудников там, где они уже есть.',
    'status.live': 'В проде',
    'status.dev': 'В разработке',
    'status.pilot': 'Пилот',

    // About
    'about.kicker': 'Обо мне',
    'about.title': 'Как я к этому пришёл.',
    'about.p1': 'Я Дмитрий — AI Product Leader с <strong>11+ годами в B2B SaaS</strong> в FinTech, EdTech, Smart City и HoReCa. Построил 4 продуктовых команды, менторил 150+ команд, отгружал в 69 стран.',
    'about.p2': 'В <strong>OTP Bank</strong> возглавил AI Discovery: построил RAG-систему на корпоративной базе знаний, запустил мульти-агентных ассистентов и внутренний AI-маркетплейс с NPS 90%. Топ-5 спикер ProductConf 2025.',
    'about.p3': 'Будучи <strong>CPO в Sergek</strong> (Smart City SaaS, Казахстан), провёл аудит 8 продуктов, срезал legacy на 50%, развернул Computer Vision на миллионах записей с камер и запустил международные пилоты на Филиппинах, в Индонезии и Таиланде.',
    'about.p4': 'До этого я сооснователь <strong>Doshkola Tilly</strong> — в одиночку масштабировал до <strong>275K+ пользователей в 69 странах</strong>, рост выручки 4×, exit. А ещё я учу фаундеров шипить с AI — это держит моё собственное мышление честным.',
    'time.present': 'настоящее время',

    // Experience roles
    'exp.r1.role': 'Основатель · VYUD AI',
    'exp.r1.org': 'Соло-фаундер · удалённо',
    'exp.r2.role': 'Лидер AI-трансформации · OTP Bank',
    'exp.r2.org': 'RAG, мульти-агентные системы, AI-маркетплейс · NPS 90%',
    'exp.r3.role': 'Chief Product Officer · Sergek Development',
    'exp.r3.org': 'Smart City SaaS · портфель из 8 продуктов · пилоты в ЮВА',
    'exp.r4.role': 'Lead-трекер программы · Astana Hub',
    'exp.r4.org': '15 стартапов удвоили MRR · 13 закрыли pre-seed',
    'exp.r5.role': 'Сооснователь и CPO · Doshkola Tilly',
    'exp.r5.org': 'EdTech · 275K+ пользователей · 69 стран · 4× рост · exit',
    'exp.r6.role': 'Продуктовый ментор · ФРИИ',
    'exp.r7.role': 'Senior Product Owner · r_keeper',
    'exp.r7.org': 'SaaS HoReCa · миграция on-prem → SaaS · 5,000+ клиентов',
    'exp.r8.role': 'Head of Product · Service Plus',
    'exp.r8.org': 'Agile-трансформация за 9 месяцев',

    // Tech / Code
    'tech.kicker': 'Build in public',
    'tech.title': 'Код и стек.',
    'tech.lead': 'Открытый код на GitHub <a class="link" href="https://github.com/Retyreg" target="_blank" rel="noopener">@Retyreg</a>. Продуктовый лидер, который сам пишет код.',
    'tech.allRepos': 'Все 12 репозиториев на GitHub →',
    'repo.vyud-ai': 'Ядро: автоматический агент инструкционного дизайна. AI-движок за каждым продуктом.',
    'repo.vyud-lms': 'Learning Management System с графом знаний и интервальными повторениями SM-2.',
    'repo.vyud-crm': 'Воронка лидов, платежей и напоминаний, интегрированная с ботом и LMS.',
    'repo.vyud-landing': 'Публичный лендинг VYUD AI для B2B и B2C аудитории.',
    'repo.vyud-design': 'Кросс-продуктовая дизайн-система: токены, компоненты, бренд-айдентика.',
    'repo.mari-bot': 'Telegram-бот для изучения марийского языка. RAG + ChromaDB + Groq.',
    'stack.title': 'Production-стек',
    'stack.ai': 'AI и LLM',
    'stack.backend': 'Бэкенд',
    'stack.frontend': 'Фронтенд',
    'stack.devops': 'DevOps',
    'stack.product': 'Продукт',
    'stack.productItems': 'Discovery · CustDev · JTBD · CJM · Юнит-экономика · Дерево метрик · Lean MVP · A/B-тесты.',
    'stack.tooling': 'AI-тулинг',
    'stack.toolingItems': 'Claude Code · Cursor · Gemini CLI · n8n · Make · кастомные prompt-пайплайны.',

    // Writing
    'writing.kicker': 'Статьи',
    'writing.title': 'Заметки про building с AI.',
    'writing.lead': 'Релизы моделей через продуктовую оптику, evals, разборы и то, чему учит соло-шипинг. Мнение важнее новости — новость через час есть у всех.',
    'writing.a1.tag': 'Эссе',
    'writing.a1.title': 'Я отгрузил 6 AI-продуктов соло за 9 месяцев. Сложным был не код.',
    'writing.a1.desc': 'Чему провал «флагмана» и забытый бот выходного дня научили меня про продуктовое суждение, когда разработка дешевеет.',
    'writing.read': 'Читать →',

    // Social
    'social.kicker': 'Статьи',
    'social.title': 'Где ещё я делюсь.',
    'social.lead': 'Заметки про AI-продукты, evals и путь соло-фаундера. Выбирай платформу.',
    'social.linkedin': 'Длинные посты о стратегии AI-продуктов, evals и уроках фаундера.',
    'social.telegram': 'Ежедневные заметки в формате build-in-public. Баги, победы и продуктовые решения.',
    'social.medium': 'Глубокие эссе про AI-агентов, оркестрацию мульти-LLM и SaaS-архитектуру.',
    'social.github': 'Открытый код. 12 публичных репозиториев. Реальный код за продуктами.',

    // CTA
    'cta.kicker': 'Связаться',
    'cta.title': 'Поговорим.',
    'cta.subtitle': 'Если вы нанимаете на продуктовую роль — или строите что-то и нужен PM, который сам шипит — буду рад услышать.',
    'cta.button': 'Связаться',
    'cta.b1': 'Как я думаю об AI-продуктах и куда они идут',
    'cta.b2': 'Разбор того, что я отгрузил — и что закрыл',
    'cta.b3': 'Подхожу ли я вашей команде или founding-ставке',
    'cta.hint': 'Или просто напишите, над чем работаете. Я читаю всё.',

    // Footer
    'footer.cta': 'Связаться'
  }
  // EN — оригинальные значения остаются прямо в HTML (data-i18n="key" но без подмены)
};

// ===================== APPLY TRANSLATIONS =====================
function applyLanguage(lang) {
  const isRu = lang === 'ru';
  const dict = I18N.ru;

  // Update <html lang> for accessibility & SEO
  document.documentElement.lang = lang;

  // Walk every element with data-i18n attribute
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const translation = isRu ? dict[key] : null;

    // Determine target attribute or innerHTML
    const attrTarget = el.getAttribute('data-i18n-attr');
    const useHtml = el.getAttribute('data-i18n-html') === 'true';

    // Save original EN content on first run
    if (!el.hasAttribute('data-i18n-original')) {
      const original = attrTarget ? el.getAttribute(attrTarget) : (useHtml ? el.innerHTML : el.textContent);
      el.setAttribute('data-i18n-original', original);
    }

    // Pick the value
    const original = el.getAttribute('data-i18n-original');
    const value = isRu && translation ? translation : original;

    // Apply
    if (attrTarget) {
      el.setAttribute(attrTarget, value);
    } else if (useHtml) {
      el.innerHTML = value;
    } else {
      el.textContent = value;
    }
  });

  // Update aria-pressed on switcher buttons
  document.querySelectorAll('.lang-switch__btn').forEach((btn) => {
    btn.setAttribute('aria-pressed', btn.dataset.lang === lang ? 'true' : 'false');
  });

  // Persist
  try { localStorage.setItem('vyud_lang', lang); } catch (e) {}
}

// ===================== INIT =====================
document.addEventListener('DOMContentLoaded', () => {

  // Determine initial language: URL ?lang= → localStorage → default 'en'
  const urlLang = new URLSearchParams(location.search).get('lang');
  let savedLang = null;
  try { savedLang = localStorage.getItem('vyud_lang'); } catch (e) {}
  const initialLang = (urlLang === 'ru' || urlLang === 'en') ? urlLang
                    : (savedLang === 'ru' || savedLang === 'en') ? savedLang
                    : 'en';

  applyLanguage(initialLang);

  // Wire up switcher
  document.querySelectorAll('.lang-switch__btn').forEach((btn) => {
    btn.addEventListener('click', () => applyLanguage(btn.dataset.lang));
  });

  // ========== Mobile menu ==========
  const burger = document.getElementById('burger');
  const links = document.querySelector('.nav__links');
  if (burger && links) {
    burger.addEventListener('click', () => links.classList.toggle('open'));
    links.querySelectorAll('a').forEach((a) =>
      a.addEventListener('click', () => links.classList.remove('open'))
    );
  }

  // ========== Scroll reveal ==========
  const reveal = document.querySelectorAll(
    '.vision__card, .traction__metric, .product, .repo, .timeline__item, .stack__col, .social'
  );
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.style.opacity = '1';
          entry.target.style.transform = 'translateY(0)';
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1 });

    reveal.forEach((el) => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(16px)';
      el.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
      io.observe(el);
    });
  }
});
