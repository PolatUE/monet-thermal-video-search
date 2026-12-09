"""Puan tablosunun sade özeti: filtresiz ve filtreli aramada ilk 10, ilk 20 ve filtre içi AUC.

Örnek: python scripts/summary.py
"""
import pandas as pd

from monet.config import OUTPUT_DIR
from monet.eval.ground_truth import load_queries

SCORES_PATH = OUTPUT_DIR / "eval" / "scores.csv"
COL_NAMES = {"altitude": ("irtifa", "m"), "gimbal_pitch": ("kamera açısı", "°"), "sun_elev": ("güneş yüksekliği", "°")}


def describe(filt: dict) -> str:
    """{'altitude': [['>=', 110]]} -> 'irtifa >= 110 m'"""
    parts = []
    for col, conds in filt.items():
        name, unit = COL_NAMES.get(col, (col, ""))
        parts += [f"{name} {op} {val:g} {unit}".strip() for op, val in conds]
    return " ve ".join(parts)


def main():
    s = pd.read_csv(SCORES_PATH, encoding="utf-8")
    h = s[(s["label"] == "v1") & s["filtre"].notna()]
    h = h[h["created_utc"] == h["created_utc"].max()]       # yalnızca son v1 çalıştırması
    pd.set_option("display.width", 200)

    print("ilk 10            : ilk 10 sonuçta araçlı segment sayısı")
    print("ilk 20'de bulunan : araçlı segmentlerin kaçı ilk 20 sonuçta (ilk 20'ye en fazla 20 sığar)")
    print("AUC filtre içi    : filtre içinde araçlıyı araçsızdan ayırma; 0.5 rastgele, 1.0 mükemmel")

    for item in load_queries()["hybrid"]:
        d = h[h["filtre"] == item["id"]]
        n_pos = int(d["n_dogru_F"].iloc[0])
        n_all = n_pos + int(d["n_yanlis_F"].iloc[0])
        rnd = d[d["yontem"] == "filtre_rastgele"].iloc[0]
        vec = d[d["yontem"] == "vektor"].set_index("text")
        hyb = d[d["yontem"] == "hibrit"].set_index("text")

        t = pd.DataFrame({
            "ilk 10 filtresiz": (vec["P@10"] * 10).round().astype(int).astype(str) + "/10",
            "ilk 10 filtreli": (hyb["P@10"] * 10).round().astype(int).astype(str) + "/10",
            "ilk 20'de bulunan filtresiz": (vec["R@20"] * n_pos).round().astype(int).astype(str) + f"/{n_pos}",
            "ilk 20'de bulunan filtreli": (hyb["R@20"] * n_pos).round().astype(int).astype(str) + f"/{n_pos}",
            "AUC filtre içi": hyb["AUC_filtre_ici"].round(2),
        })
        t.index = [x[:40] for x in t.index]

        print(f"\nFiltre: {describe(item['filter'])}  ({n_all} segment, {n_pos} tanesinde araç)")
        print(f"Filtre içinden rastgele seçilse: ilk 10'da {rnd['P@10'] * 10:.1f} araç, "
              f"ilk 20'de {rnd['R@20'] * n_pos:.1f}/{n_pos}, AUC 0.50")
        print(t.to_string())


if __name__ == "__main__":
    main()