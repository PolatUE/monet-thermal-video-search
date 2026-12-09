"""Cevap şemaları. Alan adları API sözleşmesindekiyle birebir aynı; /docs sayfası bunlardan üretilir."""
from typing import Literal

from pydantic import BaseModel


class ErrorResponse(BaseModel):
    """Bütün hataların (400, 404, 500) tek biçimi."""
    error: str


class SequenceInfo(BaseModel):
    name: str
    scene: str | None
    has_telemetry: bool
    segment_count: int


class FieldInfo(BaseModel):
    name: str
    label: str
    type: Literal["number", "category", "datetime"]
    unit: str | None
    min: float | str | None          # number: sayı, datetime: ISO 8601 UTC metni; category: null
    max: float | str | None
    values: list[str] | None         # yalnızca category alanlarında dolu
    ops: list[str]


class MetaResponse(BaseModel):
    segment_count: int
    model: str
    languages: list[str]
    sequences: list[SequenceInfo]
    fields: list[FieldInfo]


class FilterInfo(BaseModel):
    """Uygulanan tek koşul. label backend'de üretilir; arayüz olduğu gibi gösterir."""
    field: str
    op: str
    value: int | float | str          # sayı (tam sayı .0'sız) ya da ileride ISO 8601 tarih
    label: str
    source: Literal["query", "user"]
    span: list[int] | None            # [başlangıç, bitiş) karakter aralığı; source "user" ise null


class SearchResult(BaseModel):
    rank: int                         # tüm sonuçlar içindeki sıra, 1 tabanlı: offset + i + 1
    score: float | None               # kosinüs benzerliği; görsel ifade boşsa null
    clip: str
    seg: int
    video_url: str
    start_sec: float                  # klip videosu içindeki saniye
    end_sec: float
    thumbnail_url: str
    captured_at_utc: str              # ISO 8601 UTC, Z ile biter
    utc_offset_min: int
    sequence: str
    scene: str | None
    altitude_m: float | None          # telemetrisiz sekansta null
    pitch_deg: float | None
    sun_elev_deg: float | None


class SearchResponse(BaseModel):
    query: str | None                 # yorum modunda q, doğrudan modda null
    translated_query: str | None      # tr→en çeviri yapıldıysa İngilizce metin
    visual_query: str                 # CLIP'e giden görsel ifade (boş olabilir)
    filters: list[FilterInfo]
    total: int                        # indeksteki segment sayısı
    candidates: int                   # filtreden geçen segment sayısı
    took_ms: int
    results: list[SearchResult]
