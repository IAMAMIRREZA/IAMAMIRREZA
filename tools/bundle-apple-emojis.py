import os
import glob
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

src_dir = "C:/Users/novin/Downloads/messenger-full-14025-checkpoint-06/app/public/emoji-apple"
dst_dir = "C:/Users/novin/Downloads/messenger-full-14025-checkpoint-06/app/native/app/src/main/assets/emoji-apple"

os.makedirs(dst_dir, exist_ok=True)

pngs = glob.glob(os.path.join(src_dir, "*.png"))
print(f"Converting {len(pngs)} Apple emojis to WebP...")

def convert_one(p):
    base = os.path.splitext(os.path.basename(p))[0]
    out_path = os.path.join(dst_dir, base + ".webp")
    if os.path.exists(out_path):
        return
    try:
        im = Image.open(p)
        im.save(out_path, "WEBP", quality=88, method=4)
    except Exception as e:
        print(f"Error {p}: {e}")

with ThreadPoolExecutor(max_workers=16) as pool:
    list(pool.map(convert_one, pngs))

out_files = glob.glob(os.path.join(dst_dir, "*.webp"))
total_size = sum(os.path.getsize(f) for f in out_files)
print(f"Done! Converted {len(out_files)} Apple emojis to {dst_dir}")
print(f"Total size: {total_size / 1024 / 1024:.2f} MB")
