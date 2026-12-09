"""Derlenmiş arayüzün (web/dist) sunumu: statik dosyalar + SPA geri dönüşü.

Arayüz arama durumunu adreste tuttuğundan (/?q=...&lang=en) bilinmeyen GET yolları index.html'e düşer;
yönlendirmeyi tarayıcıdaki uygulama yapar. API ve medya önekleri bu geri dönüşe hiç düşmez: oradaki
bilinmeyen adres yine 404 {"error"} döner. Bu yüzden yönlendirici en son eklenir (önce API ve medya eşleşir).
web/dist her istekte kontrol edilir; sunucu açıkken alınan derleme yeniden başlatmadan görünür.
"""
from pathlib import Path

from fastapi import APIRouter, FastAPI
from fastapi.responses import FileResponse, HTMLResponse

from monet.api.errors import ApiError
from monet.config import WEB_DIST_DIR

# Geri dönüşe düşmeyen önekler (API ve medya)
_RESERVED = ("api", "videos", "thumbs")

# index.html her açılışta yeniden okunsun; assets/ altındaki dosyaların adı içerik özetini taşır
_NO_CACHE = {"Cache-Control": "no-cache"}
_IMMUTABLE = {"Cache-Control": "public, max-age=31536000, immutable"}

_NOT_BUILT = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Web UI not built</title></head>
<body style="font-family: sans-serif; max-width: 40em; margin: 3em auto">
<h1>Web UI not built</h1>
<p>The API is running, but the compiled web UI (<code>web/dist</code>) was not found. Build it once:</p>
<pre>cd web
npm install
npm run build</pre>
<p>then reload this page. The API itself is available under <a href="/api/meta">/api/meta</a>
and <a href="/docs">/docs</a>.</p>
</body></html>
"""

router = APIRouter(include_in_schema=False)


def _dist_file(path: str) -> Path | None:
    """web/dist içindeki dosya; yoksa ya da yol klasörün dışına çıkıyorsa (../) None."""
    if not path:
        return None
    root = WEB_DIST_DIR.resolve()
    f = (root / path).resolve()
    return f if f.is_relative_to(root) and f.is_file() else None


# Yalnızca GET/HEAD: başka metotları da burada karşılamak, var olan uçların 405'ini (ör. POST /api/search) 404'e
# çevirirdi. Bedeli: bilinmeyen bir yola POST da 405 {"error"} alır.
@router.api_route("/{path:path}", methods=["GET", "HEAD"])
def web_app(path: str):
    if path.split("/", 1)[0] in _RESERVED:
        raise ApiError(404, "Not Found")
    index = WEB_DIST_DIR / "index.html"
    if not index.is_file():
        # Derleme yoksa uygulama çalışmaya devam eder; kök adres nasıl derleneceğini söyler
        if path == "":
            return HTMLResponse(_NOT_BUILT)
        raise ApiError(404, "Not Found")
    f = _dist_file(path)
    if f is not None:
        headers = _IMMUTABLE if path.startswith("assets/") else _NO_CACHE
        return FileResponse(f, headers=headers)
    if path.startswith("assets/"):
        # Eksik derleme dosyası index.html ile cevaplanmaz (tarayıcı HTML'i betik sanmasın)
        raise ApiError(404, "Not Found")
    return FileResponse(index, media_type="text/html", headers=_NO_CACHE)


def install_web(app: FastAPI) -> None:
    """Arayüz yönlendiricisini en sona ekler; API ve medya yollarından sonra çağrılmalı."""
    app.include_router(router)
