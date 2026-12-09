"""FastAPI uygulaması. Çalıştırma: python scripts/serve.py (ya da uvicorn monet.api.app:app --port 8000)

Model, embedding'ler ve segment tablosu açılışta (lifespan) bir kez yüklenir; istekler yalnızca bunları kullanır.
"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI

from monet.api import media, routes
from monet.api.errors import install_error_handlers
from monet.api.service import AppState
from monet.api.web import install_web

log = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(app: FastAPI):
    state = AppState.load()
    app.state.monet = state
    log.info("index loaded: %d segments, %d videos, startup %.1f s",
             len(state.engine.vectors), len(state.videos), state.startup_seconds)
    yield


app = FastAPI(title="Thermal video segment search", version="0.1.0", lifespan=lifespan)
install_error_handlers(app)
app.include_router(routes.router)
app.include_router(media.router)
# Derlenmiş arayüz ve SPA geri dönüşü en sonda: /api, /videos, /thumbs önce eşleşir
install_web(app)
