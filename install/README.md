# نصبِ یک‌مرحله‌ای

سه فایل، سه سیستم‌عامل. Node لازم **نیست**: اگر نبود، نصاب نسخهٔ
قابل‌حملش را کنارِ خودِ پروژه باز می‌کند (بدون root، بدون apt، بدون
دست‌زدن به Nodeِ سیستم). پروژه هیچ پکیج npm نمی‌خواهد، پس همین کافی است.

| سیستم | چه چیزی را اجرا کنم |
|---|---|
| ویندوز (شخصی یا سرور) | دو بار کلیک روی `install\install.bat` |
| لینوکس / مک (شخصی) | `sh install/install.sh` |
| سرورِ لینوکس (VPS) | `sudo sh install/install.sh --server` |
| هر جا که داکر دارد | `docker compose up -d` |

بی هیچ گزینه‌ای، نصاب یک منویِ چهارگزینه‌ای نشان می‌دهد؛ برای اسکریپت‌نویسی
و نصبِ بی‌سؤال، گزینه‌ها را دستی بدهید.

## چهار حالت

**۱) سرورِ همیشه‌روشن** — برای VPS و هر دستگاهی که باید بی‌حضورِ کاربر بالا
بماند. روی لینوکس یک یونیتِ `systemd` با `Restart=always` می‌سازد، روی مک یک
`LaunchAgent` با `KeepAlive`، روی ویندوز یک `Scheduled Task` با `ONSTART`.
هر سه بعد از ری‌استارتِ دستگاه خودشان بالا می‌آیند و پورت را در فایروال
(`ufw`/`firewalld`/`netsh`) باز می‌کنند.

```bash
sudo sh install/install.sh --server --port 3000
```

**۲) نصب روی کامپیوترِ شخصی** — پروژه را در پوشهٔ کاربر می‌گذارد و میان‌بر
می‌سازد: منویِ برنامه‌ها و `~/.local/bin/messenger` در لینوکس،
`Messenger.command` روی میزکارِ مک، میان‌برِ میزکار و منویِ استارت در ویندوز.
با هر بار زدنش سرور بالا می‌آید و مرورگر خودش باز می‌شود.

**۳) فقط همین حالا اجرا کن** — چیزی نصب نمی‌کند؛ Node را (اگر لازم بود)
می‌گیرد و سرور را در همان ترمینال بالا می‌آورد. برای «همین یک بار».

**۴) حذف** — سرویس، میان‌برها و قانونِ فایروال را برمی‌دارد. **داده‌ها را
دست نمی‌زند**: `data.json`، `uploads/` و `.secret` همان‌جا می‌مانند.

```bash
sudo sh install/install.sh --uninstall
powershell -ExecutionPolicy Bypass -File install\install.ps1 -Mode uninstall
```
## گزینه‌ها

```
--server | --desktop | --run | --uninstall
--dir <مسیر>     مسیرِ نصب
--port <شماره>   پیش‌فرض ۳۰۰۰
--user <کاربر>   کاربرِ سرویسِ لینوکس (پیش‌فرض messenger)
```

ویندوز همان‌ها را با نامِ پارامتر می‌گیرد:

```powershell
powershell -ExecutionPolicy Bypass -File install\install.ps1 -Mode service -Port 8080 -Dir D:\messenger
```

مسیرهای پیش‌فرضِ نصب: `/opt/messenger` (سرورِ لینوکس)،
`~/.local/share/messenger` (لینوکس و مکِ شخصی)،
`%ProgramData%\Messenger` (سرویسِ ویندوز)، `%LOCALAPPDATA%\Messenger` (ویندوزِ شخصی).

## بعد از نصب

نصاب خودش نشانی‌ها را چاپ می‌کند: `http://localhost:3000` برای همین دستگاه و
`http://<IPِ شبکه>:3000` برای بقیه. همان نشانیِ دوم را در اپِ اندروید هم
به‌عنوان «آدرس سرور» بدهید.

```bash
journalctl -u messenger -f          # لاگ در لینوکس
systemctl restart messenger
tail -f ~/.local/share/messenger/messenger.log     # مک
schtasks /Query /TN Messenger       # ویندوز
```

## داکر

`Dockerfile` و `docker-compose.yml` در ریشهٔ پروژه‌اند. هر سه‌ی
`data.json` و `uploads/` و `.secret` volume شده‌اند، پس بازسازیِ ایمیج
داده‌ها را نمی‌برد.

```bash
docker compose up -d && docker compose logs -f
```

## نسخهٔ ابری (کلاودفلر)

اگر می‌خواهید بی‌سرورِ خودتان و روی اینترنتِ عمومی بالا بیاید، همتای همین
نصاب برای Workers هست:

```bash
sh worker/deploy.sh          # ویندوز: دو بار کلیک روی worker\deploy.cmd
```

ورود، ساختِ D1، جدول‌ها، کلیدِ امضا و انتشار را یک‌جا انجام می‌دهد.

## چیزهایی که نصاب انجام **نمی‌دهد**

دامنه، HTTPS و nginx را دستی می‌خواهید — بخشِ ۴ فایلِ `DEPLOY.md`. تا وقتی
روی `http://` هستید، تماسِ صوتی/تصویری و اعلانِ مرورگر فقط روی
`localhost` کار می‌کنند؛ این محدودیتِ خودِ مرورگرهاست، نه سرور.

