from pathlib import Path
import json,zipfile,hashlib,sys
base=Path(__file__).resolve().parents[2]
stage=sys.argv[1] if len(sys.argv)>1 else '02'
readme='نقطه ذخیره '+stage+' — ۱۴۰۲۴\nاین بسته نسخه نهایی نصب نیست.\nتمام سورس در app/ و داده بازیابی بدون تغییر در recovery-original/ است.\nپایهٔ اصلاحات: قفل مستقل حساب وب/اندروید با ۱۵ تست موفق، ابزار ایمن بازیابی، اصلاح سورس آماده‌سازی MediaPlayer، حذف دوطرفه پیام خصوصی/ادمین در انتخاب موبایل، حذف بی‌اثر پیام تایمردار، جستجو با نگه‌داشتن عنوان، وسط‌چین نوار محدودیت ارسال.\nاصلاحات وب و رابط اندروید و ادغام مرحله‌ای جدید در app/PROGRESS-14024.md ثبت شده است.\nسورسی که فقط بررسی ایستا شده، تست روی گوشی محسوب نمی‌شود. APK جدید ساخته نشده.\napp/release/ فعلاً آرشیو قدیمی ورودی است؛ برای نصب تغییرات این نقطه استفاده نکنید.\nهرگز data.json یا .secret یا uploads بازیابی را روی نصب فعلی بازنویسی نکنید.\nاین فایل داده و کلیدهای خصوصی دارد؛ عمومی منتشر نکنید.\n'
(base/'CHECKPOINT-README-fa.txt').write_text(readme)
files={str(p.relative_to(base)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(base.rglob('*')) if p.is_file() and p.name!='CHECKPOINT-MANIFEST.json'}
(base/'CHECKPOINT-MANIFEST.json').write_text(json.dumps({'build':'14024','stage':stage,'files':files},indent=2))
out=Path('/data')/('messenger-full-14024-checkpoint-'+stage+'.zip')
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
 for p in sorted(base.rglob('*')):
  if p.is_file():z.write(p,str(p.relative_to(base)))
with zipfile.ZipFile(out) as z:assert z.testzip() is None
print(json.dumps({'name':out.name,'bytes':out.stat().st_size,'files':len(files)}))
