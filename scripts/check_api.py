"""API kabul testi: sözleşmedeki uçları ve kuralları dener, her kontrol için tek satır PASS/FAIL yazar.

Sunucu açıkken:   python scripts/check_api.py [--base http://127.0.0.1:8000]
Sahte JSON'larla: python scripts/check_api.py --mock web/src/mocks   (ağ isteği yok, yapı denetimleri)
Çıkış kodu: FAIL varsa 1. Yalnızca standart kütüphane kullanır.
"""
import argparse
import sys
from pathlib import Path

from monet.api.contract_check import run_live, run_mock


def main():
    p = argparse.ArgumentParser(description="API sözleşmesi kabul testi")
    p.add_argument("--base", default="http://127.0.0.1:8000", help="sunucu adresi")
    p.add_argument("--mock", type=Path, help="sahte JSON klasörü; verilirse sunucuya istek atılmaz")
    p.add_argument("--segments", type=int, default=383, help="beklenen segment sayısı (MONET indeksi)")
    p.add_argument("--sequences", type=int, default=7, help="beklenen sekans sayısı (MONET)")
    args = p.parse_args()
    # Etiketlerdeki ≥ gibi karakterler konsol kod sayfasında yoksa çökmesin
    sys.stdout.reconfigure(errors="backslashreplace")
    if args.mock:
        code = run_mock(args.mock, args.segments, args.sequences)
    else:
        code = run_live(args.base, args.segments, args.sequences)
    sys.exit(code)


if __name__ == "__main__":
    main()
