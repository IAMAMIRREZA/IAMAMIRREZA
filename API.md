# مستند API پیام‌رسان (نسخهٔ ۵)

همهٔ مسیرها هم با `/api/...` و هم با `/api/v1/...` کار می‌کنند. کلاینت وب و اپ موبایل هر دو از همین API استفاده می‌کنند.

- قالب داده: JSON (UTF-8)
- احراز هویت: هدر `Authorization: Bearer <token>`
- CORS فعال است، پس اپ موبایل (Capacitor/React Native) می‌تواند از دامنه/مبدأ دیگری وصل شود.
- آدرس پایه: `http://IP-سرور:3000`

## کشف سرور

| متد | مسیر | توضیح |
|---|---|---|
| GET | `/api/config` | نسخه، امکانات، سقف حجم آپلود، مسیر ترنسپورت‌ها |
| GET | `/api/health` | همان خروجی، برای بررسی در دسترس بودن سرور |

نمونه:

```json
{ "ok": true, "version": "5.0.0", "apiVersion": 1,
  "features": ["sse","longpoll","upload","groups","channels","reactions","voice","push-register"],
  "transports": { "sse": "/api/events", "longPoll": "/api/updates" } }
```

## حساب کاربری

| متد | مسیر | بدنه |
|---|---|---|
| POST | `/api/v1/register` | `{ username, name, password }` |
| POST | `/api/v1/login` | `{ username, password }` |
| GET | `/api/v1/me` | — |
| POST | `/api/v1/profile` | `{ name?, bio?, avatar? }` |
| GET | `/api/v1/users?q=...` یا `?all=1` | جست‌وجوی کاربر |

پاسخ ورود/ثبت‌نام: `{ token, user }` — توکن ۳۰ روز اعتبار دارد و در اپ موبایل باید ذخیره شود.

## گفتگوها

| متد | مسیر | بدنه |
|---|---|---|
| GET | `/api/v1/sync` | همه‌چیز برای شروع اپ: `{ user, chats, pts }` |
| GET | `/api/v1/chats` | فهرست گفتگوها |
| POST | `/api/v1/chats` | `{ peerId }` — ساخت/یافتن چت خصوصی |
| GET | `/api/v1/saved` | پیام‌های ذخیره‌شده |
| POST | `/api/v1/groups` | `{ title, memberIds, kind: "group"\|"channel" }` |
| POST | `/api/v1/updateChat` | `{ chatId, title?, avatar? }` |
| POST | `/api/v1/addMembers` | `{ chatId, memberIds }` |
| GET | `/api/v1/members?chatId=` | اعضا |
| POST | `/api/v1/pref` | `{ chatId, muted?, pinned?, archived? }` |
| POST | `/api/v1/clear` | `{ chatId }` |
| POST | `/api/v1/leave` | `{ chatId }` |

## پیام‌ها

| متد | مسیر | بدنه |
|---|---|---|
| GET | `/api/v1/messages?chatId=` | ۵۰۰ پیام آخر |
| POST | `/api/v1/messages` | `{ chatId, text?, media?, replyTo?, tempId? }` |
| POST | `/api/v1/edit` | `{ chatId, seq, text }` |
| POST | `/api/v1/delete` | `{ chatId, seq }` |
| POST | `/api/v1/react` | `{ chatId, seq, emoji }` |
| POST | `/api/v1/pin` | `{ chatId, seq\|null }` |
| POST | `/api/v1/read` | `{ chatId, maxSeq }` |
| POST | `/api/v1/typing` | `{ chatId }` |

## فایل

```
POST /api/v1/upload?name=<نام فایل>
Authorization: Bearer <token>
بدنه: بایت خام فایل (حداکثر ۵۰ مگابایت)
→ { url: "/uploads/xxx.jpg", name, size }
```

آدرس فایل نسبی است؛ در اپ موبایل باید به آدرس سرور بچسبد: `http://IP:3000/uploads/xxx.jpg`

## دریافت رویدادهای زنده

دو راه وجود دارد — کلاینت هرکدام را که کار کند انتخاب می‌کند:

**۱) SSE (پیش‌فرض وب):**

```
GET /api/v1/events?token=<token>
```

**۲) Long-Polling (پیشنهادی برای اپ موبایل):**

```
GET /api/v1/updates?pts=<آخرین pts>&timeout=25000
→ { pts, tooLong, updates: [{ pts, t, d }, ...] }
```

مدل `pts` مشابه `updates.getDifference` تلگرام است: هر کاربر یک شمارندهٔ رویداد دارد.
اگر کلاینت خیلی عقب افتاده باشد `tooLong: true` برمی‌گردد و باید `/api/v1/sync` را دوباره صدا بزند.

انواع رویداد `t`:
`msg.new`، `msg.edited`، `msg.deleted`، `msg.react`، `msg.read`، `typing`،
`chat.created`، `chat.updated`، `chat.pin`، `chat.pref`، `chat.cleared`، `chat.left`،
`user.updated`، `presence`

## دستگاه‌ها (پایهٔ اعلان پوش)

| متد | مسیر | بدنه |
|---|---|---|
| POST | `/api/v1/devices` | `{ deviceId, platform: "android"\|"ios"\|"web", name?, pushToken? }` |
| GET | `/api/v1/devices` | فهرست دستگاه‌های کاربر |

## نمونهٔ حداقلی کلاینت موبایل (JS)

```js
const BASE = 'http://192.168.1.10:3000'
let token = null, pts = 0

async function call (path, body) {
  const r = await fetch(BASE + '/api/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}),
               ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!r.ok) throw new Error((await r.json()).error)
  return r.json()
}

async function start (username, password) {
  ({ token } = await call('login', { username, password }))
  const snap = await call('sync'); pts = snap.pts
  loop()
}

async function loop () {
  for (;;) {
    try {
      const r = await call('updates?pts=' + pts + '&timeout=25000')
      if (r.tooLong) { pts = (await call('sync')).pts; continue }
      for (const u of r.updates) { pts = u.pts; onEvent(u.t, u.d) }
    } catch { await new Promise(s => setTimeout(s, 3000)) }
  }
}
```

---

# نسخهٔ ۶ — قابلیت‌های تلگرام‌مانند

همهٔ مسیرها زیر `/api/...` و هم‌زمان زیر `/api/v1/...` در دسترس‌اند. احراز هویت: هدر `Authorization: Bearer <token>`.

## تاریخچهٔ صفحه‌بندی‌شده (مانند messages.getHistory)

```
GET /api/messages?chatId=<id>&limit=60&beforeSeq=<seq>&afterSeq=<seq>
→ { messages: [...], hasMore: boolean, total: number }
```

## رأی‌گیری

```
POST /api/messages      { chatId, poll: { question, options[2..10], anonymous?, multiple?, quiz?, quizAnswer? } }
POST /api/poll/vote     { chatId, seq, choices: [index, ...] }
POST /api/poll/close    { chatId, seq }
رویداد: poll.update { chatId, seq, poll }
```

## سنجاق چندتایی

```
POST /api/pin           { chatId, seq }        ← تغییر وضعیت (toggle)
POST /api/pin           { chatId, seq: null }  ← پاک‌کردن همه
→ { ok: true, pinned: [seq, ...] }
```

## حذف دسته‌جمعی / حذف برای همه

```
POST /api/delete        { chatId, seqs: [1,2,3], forAll: true|false }
رویداد: msg.deleted { chatId, seqs, forMe }
```

## هدایت (فوروارد)

```
POST /api/forward       { fromChatId, seqs: [...], toChatIds: [...] }
پیام مقصد دارای fwdFrom: { userId, name, chatId, title } است.
```

## مدیریت گروه و کانال

```
POST /api/admins        { chatId, userId, promote: true|false }
POST /api/kick          { chatId, userId, ban?: true }
POST /api/chatSettings  { chatId, title?, about?, username?, slowMode?, perms?: {
                            sendMessages, sendMedia, addMembers, changeInfo, pinMessages } }
GET  /api/chatFull?chatId=<id>
     → { chat, members, admins, banned, invite, pinnedMessages, media, links }
```

## لینک دعوت و پیوستن

```
POST /api/invite        { chatId, revoke?: true } → { invite, link, username }
POST /api/join          { invite } یا { username }  → dialog
```

## جستجوی سراسری

```
GET /api/search?q=<متن>[&chatId=<id>]
→ { users: [...], chats: [...], messages: [{ chatId, chatTitle, seq, text, authorName, sentAt }] }
```

## پیام زمان‌بندی‌شده و بی‌صدا

```
POST /api/messages      { chatId, text, scheduleAt: <ms epoch> } → { scheduled: true, id, at }
POST /api/messages      { chatId, text, silent: true }
GET  /api/scheduled?chatId=<id> → { items: [...] }
POST /api/scheduled     { chatId, id }               ← لغو
POST /api/scheduled     { chatId, id, sendNow: true } ← ارسال فوری
```

## پوشه‌ها، پیش‌نویس ابری، مخاطبین، مسدودی، نشست‌ها

```
GET  /api/folders  → { folders: [{ id, title, emoji, chatIds }] }
POST /api/folders  { title, emoji?, chatIds[], id? }  یا  { remove: <id> }
POST /api/draft    { chatId, text }
GET  /api/contacts ∙ POST /api/contacts { userId, add?: false }
GET  /api/block    ∙ POST /api/block    { userId, block?: false }
GET  /api/sessions → { sessions: [{ deviceId, platform, lastSeen, current }] }
POST /api/sessions { deviceId } یا { all: true }
```

## رویدادهای تازهٔ نسخهٔ ۶

`poll.update` ∙ `msg.views` ∙ `chat.admins` ∙ `draft.updated` ∙ `folders.updated` ∙ `user.blocked` ∙ `scheduled.new` ∙ `scheduled.removed` ∙ `msg.deleted` (با `seqs` و `forMe`) ∙ `chat.pin` (با آرایهٔ `pinned`).

## محدودیت‌ها

- حالت آهسته: پاسخ `429` با فیلد `slowModeLeft` (ثانیه).
- نبود دسترسی ارسال: `403`؛ در دیالوگ فیلد `canSend: false` دیده می‌شود.

---

## نسخهٔ ۷٫۰ — مسیرهای تازه

### `POST /api/password`
تغییر گذرواژهٔ حساب. نمک تازه ساخته و توکن تازه برگردانده می‌شود.

```json
{ "current": "...", "next": "دست‌کم ۸ نویسه" }
→ { "ok": true, "token": "..." }   // 403 اگر گذرواژهٔ فعلی غلط باشد
```

### `GET /api/export`
نسخهٔ پشتیبان کامل کاربر (گفتگوها، پیام‌ها، پوشه‌ها، مخاطبین) با سرآیند `content-disposition: attachment`.

### `POST /api/markUnread`
`{ "chatId": "..." }` → گفتگو دوباره خوانده‌نشده می‌شود.

### `POST /api/call` — سیگنالینگ WebRTC
فقط در گفتگوی خصوصی. پیام به مخاطب با رویداد `call` فرستاده می‌شود.

```json
{ "chatId": "...", "kind": "offer|answer|ice|end|ring|busy", "callId": "...", "video": false, "payload": { "sdp": "..." } }
```

سرور فقط پیام‌رسان سیگنال است؛ صدا و تصویر مستقیم بین دو دستگاه در شبکهٔ داخلی جابه‌جا می‌شود (بدون STUN/TURN و بدون اینترنت).

> نکته: مرورگرها دسترسی به میکروفون/دوربین را فقط در بستر امن می‌دهند: `localhost` یا HTTPS. برای شبکهٔ داخلی یک گواهی خودامضا روی هاست بگذارید یا در کروم آدرس سرور را در `chrome://flags/#unsafely-treat-insecure-origin-as-secure` اضافه کنید.

---

## نسخهٔ ۷٫۵ — شناسهٔ کاربری و برچسب‌ها

### شناسهٔ کاربری
- `GET /api/username?q=<name>` → `{ available, reason }` (`format` | `taken` | `null`)
- `POST /api/username` → `{ username }` — ۵ تا ۳۲ نویسه، `[a-zA-Z0-9_]`، یکتا در میان کاربران و گروه/کانال‌ها؛ شناسه‌های رزرو رد می‌شوند. خطاها: `400` قالب/رزرو، `409` گرفته‌شده.

### برچسب‌ها
| مسیر | کار |
| --- | --- |
| `GET /api/stickers` | بسته‌های نصب‌شدهٔ من + برچسب‌های اخیر |
| `GET /api/stickers?all=1` | فهرست همهٔ بسته‌های عمومی سرور |
| `POST /api/stickers/pack` | `{ title, slug?, public? }` — ساخت بسته (حداکثر ۳۰ بسته) |
| `POST /api/stickers/add` | `{ packId, url, emoji }` — فقط سازنده، حداکثر ۱۲۰ برچسب |
| `POST /api/stickers/remove` | `{ packId, itemId }` |
| `POST /api/stickers/pack/update` | `{ packId, title?, public?, icon? }` |
| `POST /api/stickers/delete` | `{ packId }` — از فهرست همهٔ کاربران هم پاک می‌شود |
| `POST /api/stickers/install` | `{ packId یا slug, install }` — نصب/حذف |
| `POST /api/stickers/recent` | `{ sticker: { url, emoji, packId } }` |

برچسب به‌عنوان پیام: `media = { url, kind: "sticker", emoji, packId }`.
تصویرها در سمت کلاینت به PNG ۵۱۲×۵۱۲ با پس‌زمینهٔ شفاف تبدیل می‌شوند (canvas) و سپس آپلود می‌شوند — بدون هیچ ابزار بیرونی.

---

## نسخهٔ ۷٫۸

### ویرایش زیرنویس مدیا

`POST /api/edit` — `{ chatId, seq, text }`

- اگر پیام دارای `media` باشد، `text` می‌تواند رشتهٔ خالی باشد (حذف زیرنویس).
- سقف طول متن: ۴۰۹۶ کاراکتر.
- فقط فرستندهٔ پیام اجازهٔ ویرایش دارد.
- پس از موفقیت، رویداد `msg.edited` برای همهٔ اعضای گفتگو منتشر می‌شود.

### یادآوری شکل دادهٔ روت‌های برچسب

| روت | شکل بدنه |
|---|---|
| `POST /api/stickers/add` | **سطح بالا**: `{ packId, url, emoji }` |
| `POST /api/stickers/recent` | **تودرتو**: `{ sticker: { url, emoji, packId } }` |

- `url` باید با الگوی `/uploads/<id>.<ext>` مطابقت داشته باشد.
- فقط سازندهٔ بسته می‌تواند برچسب اضافه کند. سقف هر بسته: ۱۲۰ برچسب.

### `window.EDITOR7`

```js
EDITOR7.open(file, (editedFile, caption) => { /* ارسال */ })
```

- `editedFile`: خروجی JPEG با کیفیت ۰٫۹۲ و حداکثر ضلع ۲۵۶۰ پیکسل.
- `caption`: متن زیرنویس واردشده در پایین ویرایشگر.

---

## نسخهٔ ۸٫۰

### `window.TG8`

ماژول ارتقای رابط کاربری. هیچ روت تازه‌ای در سرور اضافه نمی‌کند — فقط رفتار کلاینت را گسترش می‌دهد.

| تابع | کاربرد |
|---|---|
| `TG8.richText(str)` | تبدیل متن به HTML قالب‌بندی‌شده (جایگزین `linkify`) |
| `TG8.sendFiles(files)` | ارسال گروهی فایل (کشیدن/چسباندن) |
| `TG8.members(chatId)` | فهرست اعضا با کش داخلی |
| `TG8.refreshTitle()` | به‌روزرسانی شمارندهٔ عنوان پنجره |

### نحو قالب‌بندی متن پیام

| نحو | نتیجه |
|---|---|
| `**متن**` | پررنگ |
| `__متن__` | کج |
| `~~متن~~` | خط‌خورده |
| `` `کد` `` | کد درون‌خطی |
| ` ```کد``` ` | بلوک کد با دکمهٔ کپی |
| `\|\|متن\|\|` | متن مخفی (اسپویلر) |
| `@شناسه` | منشن کلیک‌پذیر |
| `#موضوع` | هشتگ قابل جست‌وجو |
| `> متن` | نقل‌قول |

### کلیدهای تازهٔ localStorage

| کلید | مقدار |
|---|---|
| `autoNight` | `'1'` برای فعال‌سازی حالت شب خودکار (۱۹ تا ۷) |

### میانبرهای صفحه‌کلید

| کلید | کار |
|---|---|
| `↑` (کادر خالی) | ویرایش آخرین پیام خود |
| `Esc` | لغو ویرایش / بستن نمایشگر |
| `Ctrl+Shift+E` | پنل ایموجی |
| `Ctrl+Shift+S` | پنل برچسب |
| `←` / `→` | عکس قبلی/بعدی در نمایشگر |
| `Ctrl+V` | چسباندن تصویر از کلیپ‌بورد |
