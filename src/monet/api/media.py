"""Medya uçları: /videos/<klip>.mp4 ve /thumbs/<klip>_<seg>.jpg

Range desteği Starlette'in FileResponse'undan gelir: Range başlığı yoksa 200 + Accept-Ranges: bytes,
tek aralıkta 206 + Content-Range (ör. bytes=-100: son 100 bayt). Videolarda moov kutusu sonda olduğundan
tarayıcı önce sonu ister; ileri sarma da aralık istekleriyle çalışır.
"""
from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse

from monet.api.errors import ERROR_RESPONSES
from monet.api.service import AppState, get_state

router = APIRouter(tags=["media"])

_MEDIA_ERRORS = {404: ERROR_RESPONSES[404]}


@router.get("/videos/{clip}.mp4", response_class=FileResponse, responses=_MEDIA_ERRORS,
            summary="Clip video (supports Range requests)")
def video(clip: str, state: AppState = Depends(get_state)):
    return FileResponse(state.video_path(clip), media_type="video/mp4")


@router.get("/thumbs/{name}.jpg", response_class=FileResponse, responses=_MEDIA_ERRORS,
            summary="Segment thumbnail (320x240 JPEG)")
def thumbnail(name: str, state: AppState = Depends(get_state)):
    return FileResponse(state.thumb_path(f"{name}.jpg"), media_type="image/jpeg")
