"""Hata işleyiciler: her hata yalnızca {"error": "..."} döner; FastAPI'nin 422'si 400'e çevrilir."""
import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from monet.api.schemas import ErrorResponse

log = logging.getLogger("uvicorn.error")

# Hata cevaplarının /docs'ta görünmesi için uçlara verilen ortak tanım
ERROR_RESPONSES = {
    400: {"model": ErrorResponse, "description": "Invalid request"},
    404: {"model": ErrorResponse, "description": "Not found"},
    500: {"model": ErrorResponse, "description": "Internal server error"},
}


class ApiError(Exception):
    """Uçların bilerek döndürdüğü hata (ör. geçersiz filtre -> 400, bilinmeyen klip -> 404)."""

    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code, self.message = status_code, message


def error(status_code: int, message: str) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"error": message})


def _validation_message(exc: RequestValidationError) -> str:
    """İlk doğrulama hatasından tek satırlık mesaj: parametre adı + pydantic'in açıklaması."""
    errs = exc.errors()
    if not errs:
        return "Invalid request"
    e = errs[0]
    name = ".".join(str(p) for p in e.get("loc", ()) if p not in ("query", "path", "body", "header"))
    return f"Invalid parameter '{name}': {e.get('msg', 'invalid value')}" if name else e.get("msg", "Invalid request")


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def _api_error(request: Request, exc: ApiError):
        return error(exc.status_code, exc.message)

    @app.exception_handler(RequestValidationError)
    async def _validation(request: Request, exc: RequestValidationError):
        return error(400, _validation_message(exc))

    @app.exception_handler(StarletteHTTPException)
    async def _http(request: Request, exc: StarletteHTTPException):
        # Bilinmeyen adres (404), yanlış metot (405) vb.; detail Starlette'in kısa İngilizce metni
        msg = exc.detail if isinstance(exc.detail, str) else "Request failed"
        return error(exc.status_code, msg)

    @app.exception_handler(Exception)
    async def _unexpected(request: Request, exc: Exception):
        # Ayrıntı yalnızca sunucu günlüğüne; cevaba yığın izi ya da disk yolu girmez
        log.exception("unhandled error on %s", request.url.path)
        return error(500, "Internal server error")
