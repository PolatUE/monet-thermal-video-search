"""14: Segment küçük resimlerini üretir -> outputs/thumbs/<klip>_<seg>.jpg (320x240 JPEG)

Örnek: python scripts/14_thumbs.py            (yalnızca eksikleri üretir)
       python scripts/14_thumbs.py --force    (hepsini yeniden üretir)
"""
import argparse
import time

import pandas as pd

from monet.config import OUTPUT_DIR, THUMBS_DIR
from monet.indexing.thumbs import make_thumbs


def main():
    p = argparse.ArgumentParser(description="Segment küçük resimlerini üret")
    p.add_argument("--force", action="store_true", help="var olan küçük resimleri de yeniden üret")
    args = p.parse_args()

    t0 = time.time()
    seg = pd.read_parquet(OUTPUT_DIR / "segments.parquet")
    slots = pd.read_parquet(OUTPUT_DIR / "slots.parquet")
    quality = pd.read_parquet(OUTPUT_DIR / "frame_quality.parquet")   # 12 numaralı adımın çıktısı
    stats = make_thumbs(seg, slots, quality, force=args.force)

    n_files = len(list(THUMBS_DIR.glob("*.jpg")))
    print(f"yazilan: {stats['written']} | atlanan (var): {stats['skipped']} | videosu yok: {stats['missing_video']}")
    print(f"klasorde: {n_files} jpg | segment: {len(seg)} | sure: {time.time() - t0:.1f} sn")


if __name__ == "__main__":
    main()
