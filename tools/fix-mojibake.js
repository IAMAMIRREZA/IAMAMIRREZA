/* one-shot repair of the 51 literal U+FFFD replacement characters that were
   baked into the sources by an earlier bad round-trip. Each rule matches the
   surviving Persian context around the hole, so a rule can never fire twice. */
const fs = require('fs')
const path = require('path')
const R = '�'
const H = R + '+'

const RULES = [
  ['public/app.js', [
    ['لا' + H + 'م است', 'لازم است'],
    ['مع' + H + 'فی', 'معرفی'],
    ['همه ' + H + 'اک شود', 'همه پاک شود'],
    ['کاربر' + H + 'ن', 'کاربران'],
    ['از ' + H + 'اخل', 'از داخل'],
    ['آ' + H + 'لاین', 'آنلاین'],
    ['بفر' + H + 'تید', 'بفرستید'],
    ['با' + H + ' می‌شود', 'باز می‌شود'],
    ['کلی' + H + ' دارد', 'کلید دارد'],
    ['؛ ' + H + 'قط گره', '؛ فقط گره'],
    ['رأی‌گیر' + H + ' آشکار', 'رأی‌گیری آشکار'],
    ['پی' + H + 'رفته', 'پیشرفته'],
    ['رأی‌گی' + H + 'ی ناشناس', 'رأی‌گیری ناشناس'],
    ['گزینه' + H + 'های خالی', 'گزینه‌های خالی'],
    ["'" + H + "هم'", "'مهم'"],
    ['برداش' + H + 'ن سنجاق', 'برداشتن سنجاق'],
    ['عکس ' + H + 'ا ویرایشگر', 'عکس با ویرایشگر'],
    ['پیام ' + H + 'وتی', 'پیام صوتی'],
    ['می‌' + H + "هم'", "می‌دهم'"],
    ['جداگ' + H + 'نهٔ', 'جداگانهٔ'],
    ['اطلا' + H + 'ات', 'اطلاعات', true],
    ['مث' + H + 'اً', 'مثلاً']
  ]],
  ['public/index.html', [
    ['بارگذاری می‌' + H + 'ود', 'بارگذاری می‌شود'],
    ['آفلاین ' + H + 'وسته', 'آفلاین پیوسته']
  ]],
  ['public/style.css', [
    ['و ' + H + 'نل‌ها', 'و پنل‌ها'],
    ['حرک' + H + ' دیده', 'حرکت دیده'],
    ['داش' + H + 'ند', 'داشتند'],
    ['فاز ' + H + '۸', 'فاز ۱۸']
  ]],
  ['public/tg8.js', [
    ['شمارن' + H + 'هٔ', 'شمارندهٔ']
  ]],
  ['worker/src/index.js', [
    ['سرو می‌' + H + 'وند', 'سرو می‌شوند']
  ]],
  ['server.js', [
    ['پس ' + H + 'ز آماده', 'پس از آماده'],
    [H + '۶ بیت', '۹۶ بیت'],
    ['به کار' + H + 'ر نشان', 'به کاربر نشان'],
    ['همگام‌سا' + H + 'ی کامل', 'همگام‌سازی کامل'],
    ["'" + H + 'ناسه باید', "'شناسه باید"],
    ['بسته یافت نش' + H, 'بسته یافت نشد'],
    ['از ' + H + 'اده‌های', 'از داده‌های'],
    ['به‌عن' + H + 'ان خوانده', 'به‌عنوان خوانده'],
    ['امکا' + H + ' تماس', 'امکان تماس'],
    ['ساخ' + H + ' گروه جدید', 'ساخت گروه جدید'],
    ['این کارب' + H + ' را مسدود', 'این کاربر را مسدود'],
    ['قابل ویرایش ' + H + 'یست', 'قابل ویرایش نیست'],
    ['گفتگو یافت ' + H + 'شد', 'گفتگو یافت نشد', true],
    ["'" + H + 'فتگوی عمومی', "'گفتگوی عمومی"],
    ['محروم ش' + H + 'ه‌اید', 'محروم شده‌اید'],
    ['گفتگوی مبدأ یافت نش' + H, 'گفتگوی مبدأ یافت نشد'],
    ['گفتگو یا' + H + 'ت نشد', 'گفتگو یافت نشد'],
    ['کا' + H + 'بر یافت نشد', 'کاربر یافت نشد'],
    ['بازیابی ' + H + 'جود ندارد', 'بازیابی وجود ندارد']
  ]],
  ['native/app/src/main/java/ir/local/messenger/ChatActivity.kt', [
    ['دوبار' + H + '‌نویسی', 'دوباره‌نویسی'],
    ['در لیست ' + H + 'ست', 'در لیست هست'],
    ['"ف' + H + 'وردین"', '"فروردین"']
  ]]
]

let fixed = 0
const problems = []
for (const [rel, rules] of RULES) {
  const p = path.join(__dirname, '..', rel)
  let t = fs.readFileSync(p, 'utf8')
  for (const [bad, good, all] of rules) {
    const re = new RegExp(bad, all ? 'g' : '')
    if (!re.test(t)) { problems.push(rel + ' :: no match :: ' + JSON.stringify(bad)); continue }
    t = t.replace(new RegExp(bad, all ? 'g' : ''), good)
    fixed++
  }
  fs.writeFileSync(p, t)
  const left = (t.match(new RegExp(R, 'g')) || []).length
  if (left) problems.push(rel + ' :: still has ' + left + ' U+FFFD')
}
console.log('rules applied: ' + fixed)
if (problems.length) console.log('PROBLEMS:\n' + problems.join('\n'))
else console.log('all clean')
