"""Filtrelenebilir alanların tek listesi: API adı -> segments.parquet sütunu, etiket, birim, işleçler.

meta.fields bu listeden kurulur; arama ucu da filtreyi ayrıştırırken ve label üretirken bunu kullanır.
Yeni alan eklemek için buraya bir satır yeterli (sütunun filters.py izin listesinde olması gerekir).
"""
from dataclasses import dataclass

# Sayısal alanlarda eşitlik yok: ölçümler sürekli, "= 100" pratikte boş sonuç verir
NUMBER_OPS = (">=", "<=", ">", "<")
OP_SYMBOLS = {">=": "≥", "<=": "≤", ">": ">", "<": "<", "=": "="}


@dataclass(frozen=True)
class FieldSpec:
    name: str       # API'deki ad (birim adda): altitude_m
    column: str     # segments.parquet sütunu: altitude
    label: str      # arayüzde görünen İngilizce ad
    type: str       # number | category | datetime
    unit: str | None
    ops: tuple[str, ...]


FIELDS = [
    FieldSpec("altitude_m", "altitude", "Altitude", "number", "m", NUMBER_OPS),
    FieldSpec("pitch_deg", "gimbal_pitch", "Camera pitch", "number", "°", NUMBER_OPS),
    FieldSpec("sun_elev_deg", "sun_elev", "Sun elevation", "number", "°", NUMBER_OPS),
]
FIELDS_BY_NAME = {f.name: f for f in FIELDS}


def format_value(value: float) -> str:
    """Tam sayı ".0" olmadan yazılır: 90.0 -> "90", 47.5 -> "47.5"."""
    return str(int(value)) if float(value).is_integer() else str(value)


def format_label(field: FieldSpec, op: str, value: float) -> str:
    """Okunur etiket: "Altitude ≥ 90 m", "Sun elevation < 10°" (derece işareti bitişik, diğer birimler boşluklu)."""
    text = f"{field.label} {OP_SYMBOLS[op]} {format_value(value)}"
    if field.unit:
        text += field.unit if field.unit == "°" else f" {field.unit}"
    return text
