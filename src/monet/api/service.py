"""Sunucu durumu: açılışta bir kez yüklenen arama motoru, segment tablosu ve medya dosyalarının listesi."""
import math
import time
from dataclasses import dataclass, field
from pathlib import Path

import pandas as pd
from fastapi import Request

from monet.api.errors import ApiError
from monet.api.fields import FIELDS
from monet.api.schemas import FieldInfo, MetaResponse, SequenceInfo
from monet.config import OUTPUT_DIR, THUMBS_DIR, VIDEOS_DIR
from monet.indexing.thumbs import thumb_name
from monet.search.engine import DEFAULT_INDEX, SearchEngine

LANGUAGES = ["en"]          # desteklenen sorgu dilleri; tr→en çeviri eklenince "tr" de girer
UTC_OFFSET_MIN = 120        # MONET çekim yeri UTC+2; sonuç düzeyinde verilir (ileride kaynak başına değişebilir)

# İndeks adı -> arayüzde gösterilen model adı; listede yoksa indeks adı gösterilir
MODEL_LABELS = {"ViT-B-32__laion2b_s34b_b79k": "OpenCLIP ViT-B/32 (LAION-2B)"}


def scene_of(seq: str) -> str | None:
    """MONET'te sahne sekans adının ilk parçası: dirtroad_04 -> dirtroad. Ayrı sahne etiketi yok."""
    head = seq.split("_", 1)[0]
    return head or None


def _num(x) -> float | None:
    """NaN JSON'a girmez: bilinmeyen değer null olur."""
    return None if x is None or (isinstance(x, float) and math.isnan(x)) else round(float(x), 2)


@dataclass
class AppState:
    engine: SearchEngine
    segments: pd.DataFrame                      # segments.parquet (meta ve sonuç alanları için tam tablo)
    videos: dict[str, Path]                     # klip -> mp4 yolu (yalnızca diskte olanlar)
    thumbs: set[str] = field(default_factory=set)   # geçerli küçük resim adları: <klip>_<seg>.jpg
    startup_seconds: float = 0.0
    rows: pd.DataFrame = field(init=False)      # sonuç alanları, (clip, seg) ile: indeks meta'sı + sun_elev

    def __post_init__(self):
        # engine.meta'da sun_elev yok; segments.parquet'ten eklenir. Arama yalnızca (clip, seg) döndürür,
        # sonuç alanları buradan okunur
        sun = self.segments[["clip", "seg", "sun_elev"]]
        self.rows = (self.engine.meta.merge(sun, on=["clip", "seg"], how="left", validate="one_to_one")
                     .set_index(["clip", "seg"]))

    @classmethod
    def load(cls, index_name: str = DEFAULT_INDEX) -> "AppState":
        t0 = time.time()
        engine = SearchEngine(index_name)       # model + embedding'ler burada bir kez yüklenir
        seg = pd.read_parquet(OUTPUT_DIR / "segments.parquet")
        # Medya adları yalnızca indeksteki segmentlerden gelir; istek bu listede yoksa 404 (yol dışına çıkılamaz)
        clips = sorted(set(engine.meta["clip"]))
        videos = {c: VIDEOS_DIR / f"{c}.mp4" for c in clips if (VIDEOS_DIR / f"{c}.mp4").is_file()}
        thumbs = {thumb_name(c, s) for c, s in zip(engine.meta["clip"], engine.meta["seg"])}
        return cls(engine, seg, videos, thumbs, round(time.time() - t0, 1))

    # --- medya -------------------------------------------------------------------------------------------

    def video_path(self, clip: str) -> Path:
        path = self.videos.get(clip)
        if path is None or not _inside(path, VIDEOS_DIR):
            raise ApiError(404, f"Video not found: {clip}.mp4")
        return path

    def thumb_path(self, name: str) -> Path:
        path = THUMBS_DIR / name
        # Ad önce izin listesinde aranır; dosya sunucu açıkken üretilmiş olabileceği için varlığı her istekte bakılır
        if name not in self.thumbs or not _inside(path, THUMBS_DIR) or not path.is_file():
            raise ApiError(404, f"Thumbnail not found: {name}")
        return path

    # --- meta --------------------------------------------------------------------------------------------

    def meta(self) -> MetaResponse:
        seg = self.segments[self.segments.set_index(["clip", "seg"]).index.isin(
            self.engine.meta.set_index(["clip", "seg"]).index)]     # yalnızca indeksteki segmentler
        sequences = [
            SequenceInfo(name=name, scene=scene_of(name), has_telemetry=bool(g["altitude"].notna().any()),
                         segment_count=len(g))
            for name, g in seg.groupby("seq", sort=True)
        ]
        fields = [
            FieldInfo(name=f.name, label=f.label, type=f.type, unit=f.unit,
                      min=_num(seg[f.column].min()), max=_num(seg[f.column].max()), values=None, ops=list(f.ops))
            for f in FIELDS
        ]
        model = MODEL_LABELS.get(self.engine.index_name, self.engine.index_name)
        return MetaResponse(segment_count=len(self.engine.vectors), model=model, languages=LANGUAGES,
                            sequences=sequences, fields=fields)


def _inside(path: Path, root: Path) -> bool:
    """Yol kök klasörün içinde mi (sembolik bağ ya da '..' ile dışarı çıkmayı engeller)."""
    return path.resolve().is_relative_to(root.resolve())


def get_state(request: Request) -> AppState:
    """Uçlara açılışta yüklenen durumu verir (FastAPI bağımlılığı)."""
    return request.app.state.monet
