"""Segment başına bir küçük resim (JPEG) üretir: thumbs/<klip>_<seg>.jpg

Kare: segment ortasına en yakın, gerçek (is_real) ve boş olmayan (lit >= min_lit) kare. Orta slot boşluk
dolgusu ya da sinyal kopması olabilir; o zaman küçük resim siyah çıkardı, bu yüzden ortaya en yakın iyi kare seçilir.
"""
from pathlib import Path

import pandas as pd
from PIL import Image, ImageOps

from monet.config import THUMBS_DIR, VIDEOS_DIR
from monet.indexing.frames import read_frames, select_frames

SIZE = (320, 240)      # videolarla aynı 4:3 oran
JPEG_QUALITY = 85


def thumb_name(clip: str, seg: int) -> str:
    """Dosya adı ve URL'deki ad aynı: <klip>_<seg>.jpg"""
    return f"{clip}_{int(seg)}.jpg"


def thumb_frames(segments: pd.DataFrame, slots: pd.DataFrame, quality: pd.DataFrame | None = None,
                 min_lit: float = 0.01) -> pd.DataFrame:
    """Segment başına tek kare: clip, seg, slot.

    select_frames n=1 ile tek hedef koyar: segmentin ortası. Uygun aday yoksa (hiç gerçek ya da aydınlık kare
    yoksa) filtresiz ortadaki kare alınır; böylece her segmentin bir küçük resmi olur.
    """
    best = select_frames(segments, slots, n=1, real_only=True, quality=quality, min_lit=min_lit)
    done = pd.MultiIndex.from_frame(best[["clip", "seg"]])
    rest = segments[~pd.MultiIndex.from_frame(segments[["clip", "seg"]]).isin(done)]
    if len(rest):
        best = pd.concat([best, select_frames(rest, slots, n=1, real_only=False)], ignore_index=True)
    return best[["clip", "seg", "slot"]]


def to_thumb(img: Image.Image) -> Image.Image:
    """Oranı koruyarak SIZE'a sığdırır; oran farklıysa kenarlar siyah dolgu (kırpma yok)."""
    return ImageOps.pad(img.convert("RGB"), SIZE, method=Image.Resampling.LANCZOS, color=(0, 0, 0))


def make_thumbs(segments: pd.DataFrame, slots: pd.DataFrame, quality: pd.DataFrame | None = None,
                video_dir: Path = VIDEOS_DIR, out_dir: Path = THUMBS_DIR, force: bool = False) -> dict:
    """Eksik küçük resimleri üretir (force=True ise hepsini). Her video yalnızca bir kez çözülür.

    Dönüş: {"written": yazılan, "skipped": zaten var olan, "missing_video": videosu olmayan segment}.
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    picks = thumb_frames(segments, slots, quality)
    picks["name"] = [thumb_name(c, s) for c, s in zip(picks["clip"], picks["seg"])]
    todo = picks if force else picks[[not (out_dir / n).exists() for n in picks["name"]]]
    stats = {"written": 0, "skipped": len(picks) - len(todo), "missing_video": 0}

    for clip, g in todo.groupby("clip", sort=False):
        path = video_dir / f"{clip}.mp4"
        if not path.exists():
            stats["missing_video"] += len(g)
            continue
        names = g.groupby("slot")["name"].apply(list).to_dict()   # slot -> o kareyi kullanan dosyalar
        for slot, img in read_frames(path, names):
            thumb = to_thumb(img)
            for name in names[slot]:
                # Önce geçici dosyaya yaz, sonra adlandır: yarıda kalan iş bozuk dosya bırakıp atlanmasın
                tmp = out_dir / f"{name}.tmp"
                thumb.save(tmp, format="JPEG", quality=JPEG_QUALITY)
                tmp.replace(out_dir / name)
                stats["written"] += 1
    return stats
