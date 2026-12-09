"""Komut satırından arama.

Tek sorgu:  python scripts/search.py "an aerial photo of a paved road with dashed lane markings"
Filtreli:   python scripts/search.py "a thermal image of a car" --filter "altitude>=110"
            (birden fazla --filter VE ile birleşir; PowerShell'de tırnak şart, yoksa > yönlendirme olur)
Döngü:      python scripts/search.py           (boş satır ya da q ile çıkılır; --filter tüm sorgulara uygulanır)
"""
import argparse
import re
import time

import pandas as pd

from monet.search.engine import DEFAULT_INDEX, SearchEngine

# "altitude>=110" -> sütun, işleç, sayı; sütun ve işlecin izinli olup olmadığına filters.py bakar
FILTER_RE = re.compile(r"^\s*(\w+)\s*(<=|>=|<|>|=)\s*(-?\d+(?:\.\d+)?)\s*$")


def parse_filters(items: list[str] | None) -> dict | None:
    """['altitude>=90', 'altitude<110'] -> {'altitude': [('>=', 90.0), ('<', 110.0)]}"""
    if not items:
        return None
    f = {}
    for s in items:
        m = FILTER_RE.match(s)
        if not m:
            raise SystemExit(f"Filtre anlaşılamadı: {s!r} (örnek: altitude>=110)")
        col, op, val = m.groups()
        f.setdefault(col, []).append((op, float(val)))
    return f


def mmss(sec: float) -> str:
    # Video saniyesini oynatıcıda aranacak biçime çevir: 83.4 -> 01:23
    return f"{int(sec // 60):02d}:{int(sec % 60):02d}"


def show(engine: SearchEngine, query: str, k: int, filters: dict | None):
    t = time.time()
    res = engine.search(query, k=k, filters=filters)
    dt = time.time() - t
    out = pd.DataFrame({
        "#": res["rank"], "skor": res["score"], "video": res["clip"] + ".mp4",
        "bas": res["video_bas"].map(mmss), "son": res["video_son"].map(mmss),
        "gercek_saat_utc": res["t_bas"].dt.strftime("%Y-%m-%d %H:%M:%S"), "kare": res["n_frames"],
        "irtifa_m": res["altitude"].round(0), "aci_derece": res["gimbal_pitch"],   # telemetrisizde boş (NaN)
    })
    print(f"\n'{query}'  ({dt * 1000:.0f} ms)")
    print(out.to_string(index=False))


def main():
    p = argparse.ArgumentParser(description="Metinle segment ara")
    p.add_argument("query", nargs="?", help="sorgu metni (verilmezse döngü açılır)")
    p.add_argument("-k", type=int, default=10, help="kaç sonuç")
    p.add_argument("--index", default=DEFAULT_INDEX, help="indeks klasör adı")
    p.add_argument("--filter", action="append", help='telemetri filtresi, ör. "altitude>=110" (tekrarlanabilir)')
    args = p.parse_args()
    filters = parse_filters(args.filter)

    t = time.time()
    engine = SearchEngine(args.index)
    print(f"indeks: {args.index} | {len(engine.vectors)} segment | acilis: {time.time() - t:.1f} sn")
    if filters:
        try:
            print(f"filtre: {filters} | filtreden gecen: {int(engine.mask(filters).sum())} segment")
        except ValueError as e:                     # izinsiz sütun ya da işleç (filters.py)
            raise SystemExit(f"Filtre hatası: {e}")

    if args.query:
        show(engine, args.query, args.k, filters)
        return
    while (q := input("\nsorgu> ").strip()) not in ("", "q"):
        show(engine, q, args.k, filters)


if __name__ == "__main__":
    main()