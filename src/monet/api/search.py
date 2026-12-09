"""Arama ucunun mantığı: parametre doğrulama -> mod seçimi -> filtre -> vektör araması -> sayfalama -> cevap.

Sıralama SearchEngine'den gelir (scripts/search.py ile aynı sıra ve skor); burada yalnızca istek doğrulanır,
filtre API biçiminden iç biçime çevrilir ve sonuç sözleşmedeki alanlara dönüştürülür.
"""
import math
import re
import time
from dataclasses import dataclass

import pandas as pd

from monet.api.errors import ApiError
from monet.api.fields import FIELDS, FIELDS_BY_NAME, FieldSpec, format_label
from monet.api.schemas import FilterInfo, SearchResponse, SearchResult
from monet.api.service import LANGUAGES, UTC_OFFSET_MIN, AppState, _num, scene_of
from monet.indexing.thumbs import thumb_name

# "<alan><işleç><değer>": alan bir tanımlayıcı, işleç karşılaştırma karakterlerinden oluşan bir dizi.
# İşleç geniş yakalanır (ör. "=>", "!="), böylece geçersiz işleç "anlaşılamadı" yerine geçerli listeyle reddedilir.
_FILTER_RE = re.compile(r"^\s*(?P<field>[A-Za-z_]\w*)\s*(?P<op>[<>=!~]*)\s*(?P<value>.*?)\s*$")


@dataclass(frozen=True)
class Condition:
    field: FieldSpec
    op: str
    value: float


def parse_filter(text: str) -> Condition:
    """"altitude_m>=90" -> Condition; bilinmeyen alan, alanda geçersiz işleç ya da sayı olmayan değer -> 400."""
    m = _FILTER_RE.match(text)
    if not m or not m["op"]:
        raise ApiError(400, f"Invalid filter '{text}': expected <field><operator><value>, e.g. altitude_m>=90")
    field = FIELDS_BY_NAME.get(m["field"])
    if field is None:
        valid = ", ".join(f.name for f in FIELDS)
        raise ApiError(400, f"Unknown filter field: {m['field']}. Valid fields: {valid}")
    if m["op"] not in field.ops:
        raise ApiError(400, f"Invalid operator '{m['op']}' for {field.name}. "
                            f"Valid operators: {', '.join(field.ops)}")
    try:
        value = float(m["value"])
    except ValueError:
        value = math.nan
    if not math.isfinite(value):        # "nan" ve "inf" de float() ile geçer; filtrede anlamsız
        raise ApiError(400, f"Invalid value in filter '{text}': expected a number")
    return Condition(field, m["op"], value)


def _filter_info(c: Condition) -> FilterInfo:
    # Tam sayı değer .0'sız döner (label ile aynı yazım): 110 -> 110, 47.5 -> 47.5
    value = int(c.value) if c.value.is_integer() else c.value
    return FilterInfo(field=c.field.name, op=c.op, value=value, label=format_label(c.field, c.op, c.value),
                      source="user", span=None)


def _engine_filters(conds: list[Condition]) -> dict:
    """API koşulları -> filters.py biçimi: {"altitude": [(">=", 90.0), ...]}; aynı alanın koşulları VE ile."""
    out: dict[str, list] = {}
    for c in conds:
        out.setdefault(c.field.column, []).append((c.op, c.value))
    return out


def _check_mode(q: str | None, vq: str | None, lang: str, filters: list[str]) -> None:
    """Mod kuralları: q ya da vq'dan yalnızca biri; yorum modunda filter yok ve lang desteklenmeli."""
    if q is not None and vq is not None:
        raise ApiError(400, "Send either q (interpret mode) or vq (direct mode), not both")
    if q is None and vq is None:
        raise ApiError(400, "Missing query: send q (interpret mode) or vq (direct mode)")
    if q is not None:
        if filters:
            raise ApiError(400, "filter is not allowed with q; use vq with filter for direct mode")
        if lang not in LANGUAGES:
            if lang == "tr":
                raise ApiError(400, "Turkish queries are not supported yet")
            raise ApiError(400, f"Unsupported language: {lang}. Supported: {', '.join(LANGUAGES)}")
    # Doğrudan modda lang yok sayılır (vq her zaman İngilizce)


def _result(state: AppState, rank: int, clip: str, seg: int, score: float | None) -> SearchResult:
    r = state.rows.loc[(clip, seg)]
    seq = str(r["seq"])
    return SearchResult(
        # Skor motorda float32 ile 4 basamağa yuvarlanmış; float64'te yeniden yuvarlanır (JSON'da 0.2397, 0.23970000445... değil)
        rank=rank, score=None if score is None else round(float(score), 4), clip=clip, seg=int(seg),
        video_url=f"/videos/{clip}.mp4",
        start_sec=round(float(r["video_bas"]), 2), end_sec=round(float(r["video_son"]), 2),
        thumbnail_url=f"/thumbs/{thumb_name(clip, int(seg))}",
        captured_at_utc=pd.Timestamp(r["t_bas"]).tz_convert("UTC").strftime("%Y-%m-%dT%H:%M:%SZ"),
        utc_offset_min=UTC_OFFSET_MIN, sequence=seq, scene=scene_of(seq),
        altitude_m=_num(r["altitude"]), pitch_deg=_num(r["gimbal_pitch"]), sun_elev_deg=_num(r["sun_elev"]),
    )


def run_search(state: AppState, q: str | None, vq: str | None, lang: str, filters: list[str],
               k: int, offset: int) -> SearchResponse:
    t0 = time.perf_counter()
    _check_mode(q, vq, lang, filters)

    # Yorum modu: doğal dilden filtre çıkarımı henüz yok -> filtre yok, görsel ifade q'nun kendisi
    if q is not None:
        query, visual, conds = q, q.strip(), []
    else:
        query, visual, conds = None, vq.strip(), [parse_filter(s) for s in filters]

    engine = state.engine
    total = len(engine.vectors)
    where = _engine_filters(conds)
    mask = engine.mask(where) if where else None            # DuckDB filtresi (filters.py)
    candidates = total if mask is None else int(mask.sum())

    if offset >= candidates:
        hits = []                                           # sayfa adayların dışında: model hiç çalışmaz
    elif visual:
        # Sıralama SearchEngine'den: ilk offset + k alınır, sayfa dilimlenir (argsort tüm diziyi sıraladığı
        # için k'dan bağımsız aynı sırayı verir; sayfalar arasında tekrar ya da boşluk olmaz)
        top = engine.search(visual, k=offset + k, filters=where or None).iloc[offset:offset + k]
        hits = list(zip(top["clip"], top["seg"], top["score"]))
    else:
        # Görsel ifade boş: skor yok, zamana göre (eşitlikte clip + seg) sıralanır
        rows = engine.meta if mask is None else engine.meta[mask]
        page = rows.sort_values(["t_bas", "clip", "seg"], kind="stable").iloc[offset:offset + k]
        hits = [(c, s, None) for c, s in zip(page["clip"], page["seg"])]

    results = [_result(state, offset + i + 1, c, s, sc) for i, (c, s, sc) in enumerate(hits)]
    return SearchResponse(
        query=query, translated_query=None, visual_query=visual, filters=[_filter_info(c) for c in conds],
        total=total, candidates=candidates, took_ms=round((time.perf_counter() - t0) * 1000), results=results,
    )
