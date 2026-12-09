"""Tek komutla çalıştırma: API + derlenmiş arayüz, http://127.0.0.1:8000

Kullanım:  python scripts/serve.py            (önce bir kez: cd web; npm run build)
           python scripts/serve.py --open     (sunucu hazır olunca tarayıcıyı açar)
Model ağırlıkları önbellekten okunur (HF_HUB_OFFLINE=1); açılış birkaç saniye sürer.
"""
import argparse
import os
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

# Paket kurulu olmasa da monet bulunsun: src/ yolun başına
SRC_DIR = Path(__file__).resolve().parents[1] / "src"
sys.path.insert(0, str(SRC_DIR))

os.environ["HF_HUB_OFFLINE"] = "1"

import uvicorn  # noqa: E402

from monet.config import WEB_DIST_DIR  # noqa: E402

HOST, PORT = "127.0.0.1", 8000


def open_when_ready(url: str, timeout: float = 120.0) -> None:
    """Model yüklenip /api/meta cevap verince tarayıcıyı açar (erken açılan sekme hata görmesin)."""
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        try:
            with urllib.request.urlopen(f"{url}api/meta", timeout=2):
                webbrowser.open(url)
                return
        except OSError:
            time.sleep(0.5)


def main():
    p = argparse.ArgumentParser(description="API ve derlenmiş arayüzü tek sunucuda başlatır")
    p.add_argument("--open", action="store_true", help="sunucu hazır olunca tarayıcıyı aç")
    args = p.parse_args()

    url = f"http://{HOST}:{PORT}/"
    if not (WEB_DIST_DIR / "index.html").is_file():
        print("UYARI: web/dist bulunamadı; yalnızca API çalışacak. Arayüz için önce: cd web; npm run build")
    print(f"Adres: {url}  (durdurmak için Ctrl+C)")
    if args.open:
        threading.Thread(target=open_when_ready, args=(url,), daemon=True).start()
    uvicorn.run("monet.api.app:app", host=HOST, port=PORT, app_dir=str(SRC_DIR))


if __name__ == "__main__":
    main()
