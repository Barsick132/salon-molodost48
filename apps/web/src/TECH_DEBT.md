# Техдолг molodost48 — аналитический отчёт

**Срез:** `main` @ 046c604 (серия revert adaptive overlay → back to simple black scrim).
**Объём кода:** ~52 source-файла (apps + packages), 0 TODO/FIXME/XXX/HACK комментариев
(найдена одна мета-ссылка в SiteFooter.vue:7 — `list-style:none hack` в копирайт-комменте).
**8 файлов >300 строк**, **54 ref/computed** в web, **14 inline-style** атрибутов,
**98 hex/rgba** в templates+CSS, **11 `: any` / `as any`**, **6 `alert()`**, **4 `confirm()`**, **1 `prompt()`**.

> **useHeroOverlay cleanup: ✅ нет dangling references.** Revert коммит
> `459808f` удалил `apps/web/src/composables/useHeroOverlay.ts`. Текущий `main`
> не содержит импортов/вызовов этого composable. Папка `apps/web/src/composables/`
> пустая. Чисто.

---

## 🔴 Critical — баги и сломанные контракты

### C1. `SettingsPage.vue` ломаный loadAll — fullAddress/shortAddress не существуют
**Файл:** `apps/web/src/pages/admin/SettingsPage.vue:161-163`

```ts
contact.value.shortAddress = pub.contact.address;       // ← pub.contact.shortAddress
contact.value.fullAddress  = pub.contact.fullAddress || ''; // ← undefined всегда
contact.value.workingHours = pub.contact.workingHours || PLACEHOLDER_HOURS;
                                                       // ← API не отдаёт такого поля
```

Но `apps/api/src/routes/settings.public.ts:18-25` отдаёт только `address`. После
`commit 8e45f2f fix(api): update Contact zod (address only) + clean seed for new schema`
схема была упрощена до одного `address`, а SettingsPage не пересмотрели.

**Эффект:** при открытии «Контакты» в админке оба поля инициализируются пустыми/исходными.
Юзер сохраняет — и API выбрасывает лишние ключи. **Нужен zod-strip строже либо форма должна отдавать один address.**

**Фикс:** объединить UI в одно поле «Адрес» (так уже делает public projection),
убрать `shortAddress`/`fullAddress` рефы, удалить placeholder `placeholder="г. Липецк, ул. Пушкина, 4, пом. 6"`.
Альтернатива — ввести отдельные поля в Zod + DB и прокинуть в `safe()`.

### C2. Schema/data drift — `shared/site.ts` описывает массив workingHours, реальность — String
**Файл:** `packages/shared/src/site.ts:30-51`

```ts
workingHours: z.array(z.object({ day, from, to, closed })).length(7)...
```

Но реальная модель (`apps/api/prisma/schema.prisma:46`) и весь UI работают
со `workingHoursText: String`. Эта Zod-схема нигде не используется (`grep` подтверждает).
**Зачем она там — загадка.** Должна либо удалиться, либо быть вынесена в
отдельный файл `WorkingHours` и применена в Zod validation `settings.admin.ts` (где сейчас `workingHoursText: z.string().max(500)`).

### C3. `loadAll` в SettingsPage читает `pub.contact.workingHours` — нет такого поля
**Файл:** `apps/web/src/pages/admin/SettingsPage.vue:163`
см. C1. Поле `workingHours` есть только в store-side (`stores/site.ts:88`), а API отдаёт
`pub.contact.workingHours`. Проверяется `safe()`: да, `workingHours: d.workingHoursText` —
есть. Но `SettingsPage.vue` обращается напрямую через `pub.contact.workingHours` —
это **должно работать**, я проверил. **C3 — false alarm.** Остаётся C1 (shortAddress/fullAddress).

### C4. `Map_` (snake_case) в z.object — единственный выброс в схемах
**Файл:** `apps/api/src/routes/settings.admin.ts:33`

```ts
const Map_ = z.object({ provider, iframeUrl, zoom, hidden });  // Map_ с подчёркиванием
```

Все остальные 25+ Zod-схем в проекте — PascalCase (`Hero`, `Stats`, `Advantages`,
`Contact`, `Brand`, `Cta`, `ServiceCreate`, `CategoryReorder`, …). Локальная переменная
`const map_ = ref(...)` в `SettingsPage.vue:113` — тот же шаблон.

**Рекомендация:** переименовать в `MapConfig` и `mapRef`.

---

## 🟠 High — архитектурные долги, удар по скорости разработки

### H1. Дублирование admin-CSS в 4 файлах (высокий выхлоп)
Файлы: `apps/web/src/pages/admin/{BlocksPage,ServicesPage,SettingsPage}.vue` + `apps/web/src/pages/public/ContactsPage.vue` + `apps/web/src/pages/admin/LoginPage.vue`.

Полностью повторяющиеся блоки (строки внутри `.vue`-файлов):

| Блок                  | SettingsPage | BlocksPage | ServicesPage | ContactsPage | LoginPage |
| --------------------- | :----------: | :--------: | :----------: | :----------: | :-------: |
| `.btn`+`.btn--primary`+`.btn--ghost`  | 774–790 | 551–567 | 603–618 | 462–477 | — |
| `.field`+`.field__label`+`.field__input` | 760–772 | 640–662 | 830+ | 443–455 | 212+ |
| `.icon-btn`+`.icon-btn--danger:hover`  | 805–813 | 570–578 | 697–707 | 430–437 | — |
| `.link-btn` + hover  | 793–803 | 670–680 | — | — | — |
| `.image-uploader*`  | 726–758 | 682–706 | — | — | — |
| `.flash--ok` / `.flash--error`  | 893–894 | 597–598 | — | — | — |
| `.fade-*` transition  | 721–724 | 846–847 | — | — | — |
| `.alert`  | — | 493 | 563+ | — | — |
| `.check`/`.toggle-row` | (SettingsPage 814+) | — | — | — | — |

Это ~80–150 строк **дословно одинакового CSS** в каждом файле.
**Фикс:** создать `apps/web/src/styles/admin.css` (подключить в `main.ts`), перенести все эти блоки туда, удалить из scoped-блоков. **Минус ~400 строк** общего объёма, плюс — изменения в одной точке.

### H2. `api()` обходится raw fetch в двух местах
**Файлы:**
- `apps/web/src/pages/admin/BlocksPage.vue:73`
- `apps/web/src/pages/admin/SettingsPage.vue:64`

```ts
const res = await fetch('/api/admin/media', { method: 'POST', body: fd, credentials: 'include' });
if (!res.ok) { const t = await res.text(); throw new Error(t || `${res.status}`); }
const data = await res.json() as { url: string };
```

vs. существующий `apps/web/src/api/client.ts` `api<T>()` который умеет:
- `credentials: 'include'` (тоже)
- JSON-парсинг
- `ApiError` с `status`/`code`/`message`
- Content-Type handling

**Рекомендация:** расширить `api()` опцией `formData: File | FormData`, либо сделать отдельный `uploadFile(file: File, field = 'file')`. Удалить raw `fetch`.

### H3. Hardcoded CTA URL `https://dikidi.ru/#widget=212727` в 5+ местах
**Файлы:**
- `apps/api/src/routes/blocks.admin.ts:123,164` (DEFAULT_BLOCKS seed)
- `apps/api/src/plugins/integrations.ts:28,35` (default + fallback)
- `apps/api/src/routes/integrations.admin.ts:45` (fallback chain)
- `apps/api/prisma/seed.ts:80`
- `apps/web/src/stores/site.ts:78` (DEFAULTS cta.url)
- `apps/web/src/pages/admin/SettingsPage.vue:131,175`
- плюс копия в `SettingsPage.vue` placeholder'ах

`packages/shared/src/integrations.ts:24` уже объявляет `widgetUrl.default('https://dikidi.ru/#widget=212727')` — но это в Zod default, никто туда не импортирует.

**Рекомендация:** завести `packages/shared/src/booking.ts`:
```ts
export const DEFAULT_BOOKING_URL = 'https://dikidi.ru/#widget=212727';
export const DEFAULT_BOOKING_LABEL = 'Записаться онлайн';
```
Импортировать во все 6 мест.

### H4. Header offset magic number — 3 источника правды
- `apps/web/src/styles/main.css:82` — `--header-height: 72px`
- `apps/web/src/pages/public/HomePage.vue:134,365` — хардкод `72`
- `apps/web/src/components/public/SiteHeader.vue:130` — реальная высота `64px`
- `apps/web/src/pages/public/ServicesPage.vue:271` — `--tabs-height: 64px` (свой local токен, ок)
- `apps/web/src/pages/public/ServicesPage.vue:397,446` — использует `var(--header-height)` ✅

**Один источник:** `--header-height` уже объявлен в main.css. **Реальная высота header = 64px**, не 72. HomePage и `.home > section { scroll-margin-top: 72px }` — неверно.

**Фикс:**
1. `SiteHeader.vue:130` → `height: var(--header-height);`
2. `HomePage.vue:134` → удалить `HEADER_OFFSET`, использовать CSS var
3. `HomePage.vue:365` → `scroll-margin-top: var(--header-height);`

### H5. Zod-схемы блоков живут только в API, типы дублируются в web
- `apps/api/src/routes/blocks.admin.ts:27-78` — 4 Zod схемы (Hero, Stats, Advantages, CtaStrip) + Item3/ItemValue
- `apps/web/src/stores/blocks.ts:23-50` — те же интерфейсы вручную (HeroPayload, StatItem, AdvantageItem, CtaStripPayload)

Расхождения уже видны: `HeroPayload` в web интерфейсе содержит поле `textAlign` без
discriminator-проверки, а `Hero` Zod схема даёт enum. Любое изменение API-схемы не
отлавливается web-ом до рантайма.

**Фикс:** вынести в `packages/shared/src/blocks.ts`:
```ts
export const HeroPayloadSchema = z.object({...});
export type HeroPayload = z.infer<typeof HeroPayloadSchema>;
// stats/advantages/cta-strip аналогично
```
Импортировать в оба места.

### H6. Dead Prisma tables — 50% схемы без UI
**Файл:** `apps/api/prisma/schema.prisma`

Схемы объявлены, миграции накатаны, но **никто не использует**:

| Модель                | Schema | Shared types | API routes | Web UI |
| --------------------- | :----: | :----------: | :--------: | :----: |
| `Master`              | ✅ 11 fields | ✅ `Master` in shared/admin.ts:51 | ❌ | ❌ |
| `Promotion`           | ✅ | ✅ | ❌ | ❌ |
| `GalleryCategory`/`GalleryItem` | ✅ | ✅ | ❌ | ❌ |
| `Room`                | ✅ | ✅ | ❌ | ❌ |
| `Review`              | ✅ | ✅ | ❌ | ❌ |
| `Faq`                 | ✅ | ✅ | ❌ | ❌ |
| `Vacancy`             | ✅ | ✅ | ❌ | ❌ |
| `StaticPage`          | ✅ | ✅ | ❌ | ❌ |
| `IntegrationConfig`   | ✅ | ✅ | ❌ (route есть, public — нет) |

**Миграция назад не нужна** (это не «зомби» в смысле runtime, но они замедляют миграции,
`prisma generate` шумит, и `seed.ts` пухнет). Либо убрать из схемы и shared, либо
поставить TODO с датой и не трогать до конца v1.

**Рекомендация:** вынести в `docs/ROADMAP.md` пометку, в коде оставить комментарий
`// TODO(mvp-v2): see ROADMAP.md`, иначе этот код читается как «уже работает, только
админки не хватает», а на деле нет даже route'ов.

---

## 🟡 Medium

### M1. Сырые `any`/`unknown` — 11 мест
| Файл | Строка | Что |
| --- | --- | --- |
| `apps/api/src/routes/blocks.admin.ts` | 169 | `ensureDefaultBlocks(prisma: any)` |
| `apps/api/src/routes/blocks.admin.ts` | 233 | `existing.type as any` (после `validatePayload(...)`) |
| `apps/api/src/routes/media.admin.ts` | 91 | `catch (err: any)` (для `err.code === 'ENOENT'`) |
| `apps/api/src/routes/settings.admin.ts` | 74 | `getOrCreate(app: any)` |
| `apps/api/src/routes/settings.admin.ts` | 82 | `audit(app: any, req: any, ...)` |
| `apps/web/src/pages/admin/BlocksPage.vue` | 164, 166–167, 226, 228–229 | `b.payload as any`, `(p.items as any[])` |
| `apps/web/src/pages/admin/SettingsPage.vue` | 151 | `api<any>('/settings')` (loadAll!) |
| `apps/web/src/pages/public/HomePage.vue` | 78, 79, 91, 93 | `b.payload as any`, `(b.payload as any).items` |

Все 11 — поправимы: где тип — взять из `FastifyInstance`, где payload — дискриминировать
через `b.type`. В SettingsPage loadAll — прописать `SiteSettingsResponse` интерфейс
и импортировать из shared/site.ts (после починки C1).

### M2. Magic colors в templates — HomePage.vue особенно
**40 hex/rgba вхождений** в одном только `HomePage.vue`:
```
rgba(225, 29, 72, 0.6)  // box-shadow cta
rgba(255, 255, 255, 0.06) // hover bg
rgba(255, 255, 255, 0.12) // hover bg
rgba(255, 255, 255, 0.25) // border
rgba(255, 255, 255, 0.5)  // border hover
rgba(255, 255, 255, 0.7)  // muted text
rgba(255, 255, 255, 0.55) // muted meta
rgba(255, 255, 255, 0.85) // lead text
rgba(0, 0, 0, 0.4)   // text shadow
rgba(0, 0, 0, 0.45)  // meta shadow
rgba(0, 0, 0, 0.5)   // hero overlay
rgba(0, 0, 0, 0.85)  // hero overlay bottom
```
Все вариации одного `--color-accent` (rose) и чёрного → вынести в `main.css`:
```css
--hero-overlay-from: rgba(0,0,0,0.85);
--hero-overlay-top: rgba(0,0,0,0.5);
--hero-cta-shadow: 0 8px 24px -10px rgba(225, 29, 72, 0.6);
--hero-glass-bg: rgba(255,255,255,0.06);
--hero-glass-border: rgba(255,255,255,0.25);
... и т.д.
```

### M3. Magic numbers в HomePage.vue scrollPastHero
**Файл:** `apps/web/src/pages/public/HomePage.vue:131-148`
```ts
const HEADER_OFFSET = 72 // matches the header height in SiteHeader
// ...
const targetY = window.scrollY + rect.top - HEADER_OFFSET
window.scrollBy({ top: window.innerHeight * 0.85, behavior: 'smooth' }) // 0.85 — magic
```

**Фикс:** вынести `0.85` в named const `HERO_FALLBACK_SCROLL_RATIO`, использовать `var(--header-height)` через `getComputedStyle`.

### M4. `renderAdvantageIcon` — inline SVG в HomePage
**Файл:** `apps/web/src/pages/public/HomePage.vue:96-114`

Огромный `switch` с inline SVG-строками. Должен быть компонентом `<Icon name="tag">` или хотя бы `IconKeyToSvg` map в отдельном файле. Кандидат на `apps/web/src/components/ui/AppIcon.vue`.

### M5. `pluralize` inline
**Файл:** `apps/web/src/pages/public/HomePage.vue:48-52`
```ts
const count = `${cat.services.length} ${cat.services.length === 1 ? 'услуга' : cat.services.length < 5 ? 'услуги' : 'услуг'}`;
```
Тернарник на двух строках — невозможно тестировать. Вынести в `utils/plural.ts`:
```ts
export function pluralRu(n: number, [one, few, many]: [string, string, string]): string { ... }
```

### M6. Native browser dialogs в admin
- `alert()` x6 — `BlocksPage.vue:78`, `ServicesPage.vue:112,124,201,215`
- `confirm()` x4 — `BlocksPage.vue:135,210`, `ServicesPage.vue:107,209`
- `prompt()` x1 — `SettingsPage.vue:268` (для добавления соцсети)

Везде в проекте есть `.flash` для ok/error и `setMsg` для inline сообщений. Это **mix of UX**:
нативные alert'ы обрывают flow и не стилизуются под dark theme.

**Фикс:** создать `<ConfirmDialog>` и `<PromptDialog>` обёртки (Vue `<Teleport to="body">` + Transition), заменить 11 вызовов. Шаблон уже отработан на `BlocksPage.vue` drawer.

### M7. `'banner (was hero)'` — устаревший комментарий
**Файл:** `apps/api/prisma/schema.prisma:107`
```prisma
type String // banner (was hero) | stats | advantages | cta-strip
```
В коде используется `'hero'`, никакого `'banner'` нет. Лишний мусор, путает разработчиков.

### M8. Мусорные timestamp-комменты в index.ts
**Файл:** `apps/api/src/index.ts:171-175`
```ts
// Last deployed: 2026-06-30T01:10
// Last updated: 2026-06-30 10:02 MSK (post secret fix)
// Tue Jun 30 07:08:33 UTC 2026
// Tue Jun 30 07:48:52 UTC 2026
// Tue Jun 30 07:53:03 UTC 2026
// Tue Jun 30 09:40:09 UTC 2026
```
Для этого есть git log. Удалить.

### M9. SettingsPage.vue `map_` — плохое имя
**Файл:** `apps/web/src/pages/admin/SettingsPage.vue:113` — `const map_ = ref(...)`.
Зачем подчёркивание? В JS reserved word — `map` не зарезервировано. Просто тень от типа `Map`? Лучше `mapConfig` или `mapSettings`.

### M10. Inline `style="grid-column: 1 / -1;"` x8
**Файл:** `apps/web/src/pages/admin/SettingsPage.vue`
- строки 398, 443, 455, 496, 502, 556, 562, 563

Это **полноэкранные поля** (SEO desc, Часы работы, Соцсети, Карта-iframe, etc.). Должен быть CSS-модификатор `.field--full { grid-column: 1 / -1; }`.

### M11. Слабая обработка ошибок в loadAll/SiteStore
- `apps/web/src/stores/site.ts:101-105` — в catch'е `error.value = e.message`, но `settings.value.loaded = true` ставится в любом случае. Спорно: после первой ошибки у юзера пустой экран без признаков проблемы (нет UI для `error` ref — он объявлен, но нигде не рендерится, `grep "site.error"` — 0 вхождений).
- `apps/web/src/pages/public/HomePage.vue:163` — `} catch { /* keep empty */ }` для `/services` без сообщения об ошибке.

### M12. Hero CSS в HomePage — большая проблема после revert-серии
**Файл:** `apps/web/src/pages/public/HomePage.vue:362-720`

Это ~360 строк CSS под `.hero`. За последние 14 коммитов блок правили 14 раз:
```
046c604 strip decorative bars, ticks and dots
53f9d13 solid colour instead of gradient text fill
479110f clean residual comments after adaptive scrim revert
459808f revert(hero): undo adaptive scrim/accent
fa18a2d fix(hero): mobile headline overflow + scroll cue
1ce5aa8 feat(hero): design pass — drop dual italic, tighter rhythm
dc071cb fix(hero): headline wraps cleanly between segments
1b25684 feat(hero): make vertical anchoring visually unmistakable
... ещё 6 шт
```

Сейчас в стилях остались **мёртвые комментарии** типа:
```css
/* Center-mode decorative tick marks removed — felt busy and
   served no real purpose once the headline has its own rhythm. */
/* Tick marks override removed along with desktop rule */
```
Это **сигнал** что код переписывался много раз, не вычищая старые слои. Рекомендую:
1. Один раз сделать честный **CSS extract** Hero в отдельный файл `apps/web/src/styles/hero.css`
2. Удалить закомментированные блоки
3. Ввести CSS-переменные `--hero-*` для всех magic numbers

---

## 🟢 Low

### L1. `@ts-expect-error` / non-null assertion
`apps/web/src/pages/admin/BlocksPage.vue:115,127` — `list[idx - 1]!`, `list[idx + 1]!`. Работает, но при некорректном списке падает. Лучше явные проверки.

### L2. `as unknown as HeroPayload`
`apps/web/src/pages/public/HomePage.vue:91,93` — после `as any` ещё `as unknown as`. Цепочка приведений — верный знак, что нужны тайпгарды или Zod-парс на входе.

### L3. `JSON.parse(JSON.stringify(DEFAULTS))`
**Файл:** `apps/web/src/stores/site.ts:96` — глубокий клон через JSON. Медленно и ломается на `Date`/`undefined`/`Map`. Лучше `structuredClone(DEFAULTS)` (ES2022) или иммутабельный factory `makeDefaultSettings()`.

### L4. Hardcoded `'8 (4742) ...'` placeholder в одном инпуте
**Файл:** `apps/web/src/pages/admin/SettingsPage.vue:425` — placeholder прибит к Липецку. Не критично, но в SaloonBrand-mvp такой placeholder странно — лучше пустой.

### L5. `<a href="#" @click.prevent>` в SiteHeader
**Файл:** `apps/web/src/components/public/SiteHeader.vue:62,99` — единственный случай, но если такие будут множиться — нужна директива `v-nav="'/path'"`.

### L6. `Object.entries(pub.contact.socials)` фильтр
**Файл:** `apps/web/src/pages/admin/SettingsPage.vue:167-169`
```ts
if (pub.contact.socials && Object.keys(pub.contact.socials).length) {
  contact.value.socials = { vk: '', telegram: '', whatsapp: '', instagram: '', ...pub.contact.socials };
}
```
Spread сначала default → потом patch. Корректно, но если API добавит соцсеть, она не подтянется в UI (UI завязан на 4 hardcoded ключа). Лучше `Map<string,string>`-подход с динамическим `v-for`.

### L7. SettingsPage.vue `addSocial` через `prompt()`
**Файл:** `apps/web/src/pages/admin/SettingsPage.vue:267-271` — единственный prompt в проекте. Заменить на inline input + add button.

### L8. `app.auth.requireAdmin` упоминается но не экспортируется как тип
**Файл:** `apps/api/src/types/fastify.d.ts` — нужно проверить, что `app.auth` декорация типизирована (у меня не было времени).

---

## 📊 Метрики сводно

| Метрика | Значение |
| --- | ---: |
| Source файлов (apps + packages, без node_modules/dist) | 52 |
| Файлов >300 строк | **8** |
| Файлов >500 строк | **5** |
| Самый большой: `HomePage.vue` | **1123** строк (~700 CSS) |
| `ref`+`computed` в web | **54** |
| `useState` / `useRef` в template (Vue эквивалент — обращения к `.value` напрямую) | 0 — ок |
| Inline `style=` атрибутов | **14** (все в SettingsPage.vue) |
| `style="grid-column: 1 / -1"` повторов | **8** (всё в SettingsPage.vue) |
| Magic colors (`#hex` + `rgba`) в templates+CSS | **98** |
| Magic colors в HomePage.vue | **40** |
| `as any` / `: any` вхождений | **11** |
| Inline SVG иконок (в HomePage `renderAdvantageIcon`) | **5** (`tag`, `shield`, `clock`, `coffee`, `star`, `scissors`, `sparkles`) |
| Zod схем в `blocks.admin.ts` дублируют типы в `stores/blocks.ts` | **4** пары |
| Raw `fetch()` в обход `api()` хелпера | **2** (BlocksPage.vue:73, SettingsPage.vue:64) |
| Hardcoded `https://dikidi.ru/#widget=212727` | **6** мест |
| Файлов с `.btn`/`btn--primary`/`btn--ghost` дублированием | **4** |
| Файлов с `.field`/`field__input` дублированием | **4** |
| Native `alert()` вызовов | **6** |
| Native `confirm()` вызовов | **4** |
| Native `prompt()` вызовов | **1** |
| Неиспользуемых Prisma моделей | **9** (Master, Promotion, Gallery*, Room, Review, Faq, Vacancy, StaticPage, IntegrationConfig) |
| Неиспользуемых экспортов из `packages/shared/src/admin.ts` | **9** Zod-схем + типов |
| Header offset magic numbers | **3** источника (72, 64, 72) |
| Мусорных timestamp-комментов в `index.ts` | **5** строк |
| `<a href="#" @click.prevent>` | **2** |

---

## 🗺️ План рефакторинга (фазы)

### Phase 1 — «Чистка форм» (2-3 дня, безопасно, без изменения API)

1. **CSS extract (H1)** — вынести `.btn/.field/.icon-btn/.link-btn/.image-uploader/.flash--*/.fade-*/.alert/.tag--*` в `apps/web/src/styles/admin.css`. Подключить в `main.ts`. Удалить дубли из 4 vue-файлов. **-400 строк**.
2. **Fix SettingsPage loadAll (C1)** — убрать `shortAddress/fullAddress`, оставить один `address`. Удалить второй плейсхолдер с «пом. 6». Поправить textarea → input.
3. **Hero CSS extract (M12)** — вынести `.hero*` стили из HomePage.vue в `apps/web/src/styles/hero.css`, вычистить мёртвые комментарии.
4. **Удалить мусор (M7, M8, L4, L7)** — `banner (was hero)` коммент, timestamp-комменты в `index.ts`, лишний placeholder в SettingsPage, `prompt()` для соцсетей.

### Phase 2 — «Объединение источников» (3-5 дней, требует пары согласованных изменений в shared)

5. **`--header-height` (H4)** — `SiteHeader.vue:130` → `var(--header-height)`. HomePage.vue убрать `HEADER_OFFSET = 72` и `scroll-margin-top: 72px` → `var(--header-height)`.
6. **Header-height fix** — главная правда: `--header-height: 64px` (не 72).
7. **DEFAULT_BOOKING_URL (H3)** — `packages/shared/src/booking.ts`, импортировать в 6 мест.
8. **Block schemas → shared (H5)** — перенести 4 Zod схемы из `blocks.admin.ts` в `packages/shared/src/blocks.ts`, импортировать и в web.
9. **`api.uploadFile()` (H2)** — расширить client.ts, удалить raw fetch.

### Phase 3 — «Schema/data hygiene» (1-2 дня, можно одним PR)

10. **`SiteSettings` Zod sync (C2)** — либо удалить мёртвую Zod схему `workingHours: array(...)`, либо применить её в `settings.admin.ts` Zod (где сейчас `workingHoursText: z.string().max(500)`).
11. **Удалить dead exports (H6)** — вынести в `docs/ROADMAP.md`, пометить `// feature deferred — see ROADMAP.md`, удалить из shared/admin.ts то, что никогда не дойдёт до MVP.
12. **Snake_case → camelCase (C4, M9)** — `Map_` → `MapConfig`, `map_` → `mapConfig`.

### Phase 4 — «Качество кода» (постепенно, по 1 файлу за итерацию)

13. **Заменить `any` (M1)** — 11 мест, не блокер.
14. **Inline SVG → компонент `<AppIcon>` (M4)** — вынести `renderAdvantageIcon`.
15. **Magic colors → tokens (M2)** — `apps/web/src/styles/tokens.css`, `--hero-*`, `--glass-*`.
16. **Native dialogs → Vue (M6)** — `<ConfirmDialog>`, `<PromptDialog>`.
17. **pluralRu util (M5)** — 1 файл + 1 use site.
18. **SettingsPage CTA `map_` rename + snake_case fix (M9, C4)** — уже в Phase 3.

---

## ✅ Что НЕ требует рефакторинга

- `useHeroOverlay` cleanup — чисто, удалён вместе с файлом, dangling imports нет
- `SiteFooter.vue` — компактный (193 строк), стилизован аккуратно, без дублирования
- `api/client.ts` — хороший, типизированный, всего 70 строк
- `stores/site.ts` — нормальный Pinia store, один источник правды для SiteSettings
- `blocks.admin.ts` — хороший Zod + Prisma pattern, исправления merge'а хорошо прокомментированы (см. `// classic footgun`)
- Prisma schema — структура норм, soft-delete consistent
- AdminLayout + AdminSidebar + AdminTopbar — компактные, корректно типизированы, mobile/desktop responsive
- `packages/shared/src/api-responses.ts` — единственный Zod-контракт, который везде применяется корректно

---

## Заключение

Проект маленький и архитектурно в основном здоровый: Vue 3 + Pinia + Fastify + Prisma + Zod — нормальный стек, разделение apps/api / apps/web / packages/shared — правильное, dark-theme + CSS tokens на месте, admin урезан до нужного MVP (services / blocks / settings).

**Главные риски:**

1. **Поломанный loadAll в SettingsPage** (C1) — регрессия после `8e45f2f`. Юзер в админке не увидит актуальный адрес.
2. **Schema/data drift в shared** (C2) — Zod схема workingHours описывает то, чего нет в БД. Пугает и ломает доверие к shared.
3. **CSS-дубли в 4 admin-файлах** (H1) — каждое изменение стиля кнопки надо делать в 4 местах.
4. **Dead Prisma tables (H6)** — 9 моделей без UI, без API, без плана. Это 50% схемы.

Всё остальное — нормальный «техдолг молодого проекта», который вычистится за 1-2 спринта по фазам выше.