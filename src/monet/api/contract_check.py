"""API sözleşmesinin kabul testi; yalnızca standart kütüphane (urllib), sunucunun kodunu import etmez.

İki kullanım:
- Canlı: çalışan sunucuya istek atar, her senaryoyu sözleşmeye göre denetler.
- Sahte JSON: arayüzün sahte cevap dosyalarına aynı yapı denetimlerini uygular (ağ isteği yok).
Anahtar kümeleri ve kurallar sözleşmeden buraya ayrıca yazıldı; şemalardan okunsaydı test kendini doğrulardı.
Giriş noktası: scripts/check_api.py
"""
import json
import re
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path

# --- Sözleşmedeki anahtar kümeleri (her düzeyde birebir) ------------------------------------------------
META_KEYS = {"segment_count", "model", "languages", "sequences", "fields"}
SEQUENCE_KEYS = {"name", "scene", "has_telemetry", "segment_count"}
FIELD_KEYS = {"name", "label", "type", "unit", "min", "max", "values", "ops"}
SEARCH_KEYS = {"query", "translated_query", "visual_query", "filters", "total", "candidates", "took_ms", "results"}
FILTER_KEYS = {"field", "op", "value", "label", "source", "span"}
RESULT_KEYS = {"rank", "score", "clip", "seg", "video_url", "start_sec", "end_sec", "thumbnail_url",
               "captured_at_utc", "utc_offset_min", "sequence", "scene", "altitude_m", "pitch_deg", "sun_elev_deg"}
ERROR_KEYS = {"error"}

KNOWN_FIELDS = {"altitude_m", "pitch_deg", "sun_elev_deg", "scene", "captured_at_utc"}   # sözleşmenin bildiği alanlar
REQUIRED_FIELDS = {"altitude_m", "pitch_deg", "sun_elev_deg"}                           # şimdi olması gerekenler
ALL_OPS = {">=", "<=", ">", "<", "="}
OP_SYMBOLS = {">=": "≥", "<=": "≤", ">": ">", "<": "<", "=": "="}
UTC_OFFSET_MIN = 120            # MONET çekim yeri UTC+2
LANGUAGES = ["en"]
ISO_Z = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$")

# Disk yolu biçimi: sürücü harfi + bölü ("C:\", "C:/"), herhangi bir ters bölü ya da /Users/, /home/ ile başlayan yol.
# Genel "Users" alt dizesine bakılmaz (ör. bir etiket metninde geçebilir).
PATH_LEAK = re.compile(r"(?<![A-Za-z])[A-Za-z]:[\\/]|\\|(?:^|[\s\"'(=:])/(?:Users|home)/")
LEAK_KEYS = {"detail", "traceback", "embedding", "embeddings", "vector", "vectors"}

# Sahte dosya -> karşılık gelen uç/senaryo
MOCK_FILES = {
    "meta": "meta.json", "interpret": "search-interpret.json", "direct": "search-direct.json",
    "noscore": "search-noscore.json", "empty": "search-empty.json", "notelemetry": "search-notelemetry.json",
    "error": "error-400.json",
}


# --- Raporlama ---------------------------------------------------------------------------------------------

# Çıktı konsol kod sayfasından bağımsız okunsun diye Türkçe harfler ve ≥ ≤ ASCII'ye çevrilir
# (PowerShell 5.1'de yönlendirilen çıktı UTF-8 değil)
_ASCII = str.maketrans({"ç": "c", "ğ": "g", "ı": "i", "ö": "o", "ş": "s", "ü": "u", "Ç": "C", "Ğ": "G",
                        "İ": "I", "Ö": "O", "Ş": "S", "Ü": "U", "≥": ">=", "≤": "<=", "°": " deg"})

@dataclass
class Report:
    passed: int = 0
    failed: int = 0
    lines: list[str] = field(default_factory=list)

    def check(self, name: str, problems: list[str], comment: str, info: str = "") -> bool:
        """Tek satır: PASS/FAIL, kontrol adı, ne denetlendiği; FAIL'de ilk sorun ve kalan sorun sayısı."""
        ok = not problems
        line = f"{'PASS' if ok else 'FAIL'}  {name:<26} {comment}"
        if info:
            line += f" [{info}]"
        if not ok:
            line += f" -> {problems[0]}" + (f" (+{len(problems) - 1} more)" if len(problems) > 1 else "")
        print(line.translate(_ASCII), flush=True)
        if ok:
            self.passed += 1
        else:
            self.failed += 1
        return ok

    def summary(self) -> int:
        total = self.passed + self.failed
        print(f"\n{total} kontrol: {self.passed} PASS, {self.failed} FAIL")
        return 1 if self.failed else 0


# --- Yapı denetimleri (canlı ve sahte modda ortak) ---------------------------------------------------------

def key_diff(obj, expected: set[str], where: str) -> list[str]:
    """Eksik ya da fazla anahtar; mesajda hangi uç ve düzey olduğu yazılır (ör. search.results[3])."""
    if not isinstance(obj, dict):
        return [f"{where}: object expected, got {type(obj).__name__}"]
    keys = set(obj)
    out = []
    if expected - keys:
        out.append(f"{where}: missing keys {sorted(expected - keys)}")
    if keys - expected:
        out.append(f"{where}: extra keys {sorted(keys - expected)}")
    return out


def is_num(x) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def expected_label(fld: dict, op: str, value) -> str:
    """Sözleşmedeki label biçimi: "Altitude ≥ 90 m", "Sun elevation < 10°" (° bitişik, diğer birim boşluklu)."""
    v = str(int(value)) if is_num(value) and float(value).is_integer() else str(value)
    text = f"{fld['label']} {OP_SYMBOLS.get(op, op)} {v}"
    unit = fld.get("unit")
    if unit:
        text += unit if unit == "°" else f" {unit}"
    return text


def meta_key_problems(meta, where: str = "meta") -> list[str]:
    out = key_diff(meta, META_KEYS, where)
    if not isinstance(meta, dict):
        return out
    for i, s in enumerate(meta.get("sequences") or []):
        out += key_diff(s, SEQUENCE_KEYS, f"{where}.sequences[{i}]")
    for i, f in enumerate(meta.get("fields") or []):
        out += key_diff(f, FIELD_KEYS, f"{where}.fields[{i}]")
    return out


def meta_count_problems(meta: dict, segments: int | None, sequences: int | None) -> list[str]:
    out = []
    seqs = meta.get("sequences") or []
    n = meta.get("segment_count")
    if segments is not None and n != segments:
        out.append(f"segment_count={n}, expected {segments}")
    if sequences is not None and len(seqs) != sequences:
        out.append(f"{len(seqs)} sequences, expected {sequences}")
    total = sum(s.get("segment_count", 0) for s in seqs)
    if total != n:
        out.append(f"sum of sequences[].segment_count={total} != segment_count={n}")
    for s in seqs:
        if not isinstance(s.get("has_telemetry"), bool):
            out.append(f"sequence {s.get('name')}: has_telemetry not boolean")
    return out


def meta_field_problems(meta: dict) -> list[str]:
    out = []
    fields = meta.get("fields") or []
    names = {f.get("name") for f in fields}
    if names - KNOWN_FIELDS:
        out.append(f"fields not in contract: {sorted(names - KNOWN_FIELDS)}")
    if REQUIRED_FIELDS - names:
        out.append(f"required fields missing: {sorted(REQUIRED_FIELDS - names)}")
    for f in fields:
        name, typ, ops = f.get("name"), f.get("type"), f.get("ops")
        if typ not in ("number", "category", "datetime"):
            out.append(f"{name}: type={typ!r}")
        if not isinstance(ops, list) or not ops or set(ops) - ALL_OPS:
            out.append(f"{name}: ops={ops!r}")
        if typ == "number":
            if not (is_num(f.get("min")) and is_num(f.get("max"))):
                out.append(f"{name}: min/max not filled ({f.get('min')!r}, {f.get('max')!r})")
            elif f["min"] > f["max"]:
                out.append(f"{name}: min > max")
            if f.get("values") is not None:
                out.append(f"{name}: values must be null for number")
            if isinstance(ops, list) and "=" in ops:
                out.append(f"{name}: '=' not allowed on number fields")
        if typ == "category" and not isinstance(f.get("values"), list):
            out.append(f"{name}: category without values")
    return out


def _satisfies(value, op: str, target) -> bool:
    if value is None:
        return False                                    # bilinmeyen değer hiçbir koşulu sağlamaz
    return {">=": value >= target, "<=": value <= target, ">": value > target,
            "<": value < target, "=": value == target}[op]


def search_problems(resp, where: str, meta: dict | None = None, k: int | None = None,
                    offset: int = 0) -> list[str]:
    """Bir arama cevabının sözleşmeye uygunluğu: anahtarlar, tipler, rank, sıralama, filtreler, null kuralları."""
    out = key_diff(resp, SEARCH_KEYS, where)
    if out:
        return out
    fields = {f["name"]: f for f in (meta or {}).get("fields", [])}
    seqs = {s["name"]: s for s in (meta or {}).get("sequences", [])}
    q, tq, vq = resp["query"], resp["translated_query"], resp["visual_query"]
    if q is not None and not isinstance(q, str):
        out.append(f"{where}.query: not string/null")
    if not isinstance(vq, str):
        out.append(f"{where}.visual_query: not a string")
    for name in ("total", "candidates", "took_ms"):
        if not isinstance(resp[name], int) or isinstance(resp[name], bool) or resp[name] < 0:
            out.append(f"{where}.{name}: {resp[name]!r}")
    if out:
        return out

    # filters[]
    span_text = tq if tq is not None else q
    for i, f in enumerate(resp["filters"]):
        w = f"{where}.filters[{i}]"
        d = key_diff(f, FILTER_KEYS, w)
        if d:
            out += d
            continue
        if f["source"] == "user":
            if f["span"] is not None:
                out.append(f"{w}: source 'user' needs span null")
        elif f["source"] == "query":
            sp = f["span"]
            if not (isinstance(sp, list) and len(sp) == 2 and all(isinstance(x, int) for x in sp)
                    and span_text is not None and 0 <= sp[0] < sp[1] <= len(span_text)):
                out.append(f"{w}: span {sp!r} not a valid [start, end) range in the query text")
        else:
            out.append(f"{w}: source={f['source']!r}")
        if fields:
            fld = fields.get(f["field"])
            if fld is None:
                out.append(f"{w}: field {f['field']!r} not in meta.fields")
            else:
                if f["op"] not in fld["ops"]:
                    out.append(f"{w}: op {f['op']!r} not in meta ops {fld['ops']}")
                if f["label"] != expected_label(fld, f["op"], f["value"]):
                    out.append(f"{w}: label {f['label']!r} != {expected_label(fld, f['op'], f['value'])!r}")

    # Sayfa boyutu ve "daha fazla" tutarlılığı
    res = resp["results"]
    if not resp["candidates"] <= resp["total"]:
        out.append(f"{where}: candidates > total")
    if offset + len(res) > resp["candidates"]:
        out.append(f"{where}: offset + len(results) > candidates")
    if k is not None and len(res) != min(k, max(0, resp["candidates"] - offset)):
        out.append(f"{where}: {len(res)} results, expected {min(k, max(0, resp['candidates'] - offset))}")

    # results[]
    for i, r in enumerate(res):
        w = f"{where}.results[{i}]"
        d = key_diff(r, RESULT_KEYS, w)
        if d:
            out += d
            continue
        if r["rank"] != offset + i + 1:
            out.append(f"{w}: rank {r['rank']}, expected {offset + i + 1}")
        if not (isinstance(r["captured_at_utc"], str) and ISO_Z.match(r["captured_at_utc"])):
            out.append(f"{w}: captured_at_utc {r['captured_at_utc']!r} not ISO 8601 ...Z")
        if r["score"] is not None and not (is_num(r["score"]) and -1 <= r["score"] <= 1):
            out.append(f"{w}: score {r['score']!r}")
        if not (isinstance(r["video_url"], str) and r["video_url"].startswith("/videos/")
                and r["video_url"].endswith(".mp4")):
            out.append(f"{w}: video_url {r['video_url']!r}")
        if not (isinstance(r["thumbnail_url"], str) and r["thumbnail_url"].startswith("/thumbs/")
                and r["thumbnail_url"].endswith(".jpg")):
            out.append(f"{w}: thumbnail_url {r['thumbnail_url']!r}")
        if not (is_num(r["start_sec"]) and is_num(r["end_sec"]) and 0 <= r["start_sec"] < r["end_sec"]):
            out.append(f"{w}: start_sec/end_sec {r['start_sec']!r}/{r['end_sec']!r}")
        if not isinstance(r["seg"], int):
            out.append(f"{w}: seg not integer")
        if not is_num(r["sun_elev_deg"]):
            out.append(f"{w}: sun_elev_deg must always be filled")
        for name in ("altitude_m", "pitch_deg"):
            if r[name] is not None and not is_num(r[name]):
                out.append(f"{w}: {name} {r[name]!r}")
        s = seqs.get(r["sequence"])
        if seqs and s is None:
            out.append(f"{w}: sequence {r['sequence']!r} not in meta.sequences")
        elif s is not None:
            if r["scene"] != s["scene"]:
                out.append(f"{w}: scene {r['scene']!r} != meta {s['scene']!r}")
            if not s["has_telemetry"] and (r["altitude_m"] is not None or r["pitch_deg"] is not None):
                out.append(f"{w}: telemetry-less sequence needs altitude_m/pitch_deg null")
        # Her sonuç cevaptaki bütün filtreleri sağlamalı
        for f in resp["filters"]:
            if isinstance(f, dict) and f.get("field") in r and not _satisfies(r[f["field"]], f["op"], f["value"]):
                out.append(f"{w}: {f['field']}={r[f['field']]!r} fails filter {f['op']}{f['value']}")

    # Sıralama: skorlu ise azalan; skorsuz ise zaman, eşitlikte clip + seg
    scores = [r.get("score") for r in res if isinstance(r, dict)]
    if any(s is None for s in scores) and any(s is not None for s in scores):
        out.append(f"{where}: mixed null and numeric scores")
    elif scores and scores[0] is not None:
        if any(a < b for a, b in zip(scores, scores[1:])):
            out.append(f"{where}: scores not in descending order")
    elif scores:
        keys = [(r["captured_at_utc"], r["clip"], r["seg"]) for r in res]
        if keys != sorted(keys):
            out.append(f"{where}: score null but results not sorted by captured_at_utc, clip, seg")
    if scores and scores[0] is None and vq.strip():
        out.append(f"{where}: score null although visual_query is not empty")
    if scores and scores[0] is not None and not vq.strip():
        out.append(f"{where}: visual_query empty but scores present")
    return out


def error_problems(status: int | None, body, where: str, contains: str | None = None) -> list[str]:
    out = []
    if status is not None and status != 400:
        out.append(f"{where}: status {status}, expected 400")
    out += key_diff(body, ERROR_KEYS, where)
    if not out and not (isinstance(body["error"], str) and body["error"]):
        out.append(f"{where}: error must be a non-empty string")
    if not out and contains and contains not in body["error"]:
        out.append(f"{where}: message {body['error']!r} should contain {contains!r}")
    return out


def leak_problems(bodies: list[tuple[str, object]]) -> list[str]:
    """Cevaplarda disk yolu, yığın izi ya da embedding: bütün anahtar ve metin değerleri taranır."""
    out = []

    def walk(x, where):
        if isinstance(x, dict):
            for key, v in x.items():
                if str(key).lower() in LEAK_KEYS:
                    out.append(f"{where}: key {key!r}")
                walk(v, f"{where}.{key}")
        elif isinstance(x, list):
            if len(x) >= 64 and all(is_num(v) for v in x):
                out.append(f"{where}: long numeric list (embedding?)")
            for i, v in enumerate(x):
                walk(v, f"{where}[{i}]")
        elif isinstance(x, str):
            if PATH_LEAK.search(x):
                out.append(f"{where}: disk path in {x[:60]!r}")
            if "Traceback" in x:
                out.append(f"{where}: stack trace")

    for where, body in bodies:
        walk(body, where)
    return out


# --- HTTP (yalnızca urllib) -------------------------------------------------------------------------------

@dataclass
class Resp:
    status: int
    headers: dict
    body: bytes

    def json(self):
        return json.loads(self.body.decode("utf-8"))


class Client:
    def __init__(self, base: str, timeout: float = 60):
        self.base, self.timeout = base.rstrip("/"), timeout
        self.bodies: list[tuple[str, object]] = []     # sızıntı denetimi için bütün JSON cevaplar

    def get(self, path: str, params: list[tuple[str, str]] | None = None, headers: dict | None = None) -> Resp:
        url = self.base + path + ("?" + urllib.parse.urlencode(params) if params else "")
        req = urllib.request.Request(url, headers=headers or {})
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                resp = Resp(r.status, {k.lower(): v for k, v in r.headers.items()}, r.read())
        except urllib.error.HTTPError as e:            # 4xx/5xx da gövdesiyle denetlenir
            resp = Resp(e.code, {k.lower(): v for k, v in e.headers.items()}, e.read())
        if resp.headers.get("content-type", "").startswith("application/json"):
            self.bodies.append((f"{path}?{urllib.parse.urlencode(params or [])}", resp.json()))
        return resp

    def get_json(self, path: str, params: list[tuple[str, str]] | None = None) -> tuple[int, object]:
        r = self.get(path, params)
        try:
            return r.status, r.json()
        except ValueError:
            return r.status, None


# --- Canlı senaryolar -------------------------------------------------------------------------------------

INTERPRET_Q = "a car on the runway"
DIRECT_VQ = "people walking on a dirt road"
NOTELEMETRY_VQ = "an airport runway at night"


def run_live(base: str, segments: int | None, sequences: int | None) -> int:
    rep, c = Report(), Client(base)
    print(f"base: {base}\n")
    searches: list[dict] = []                       # dil/zaman denetimi için bütün başarılı arama cevapları

    def search(params, k=None, offset=0, where="search"):
        status, body = c.get_json("/api/search", params)
        probs = [] if status == 200 else [f"{where}: status {status} {body!r}"[:200]]
        if not probs:
            searches.append(body)
            probs = search_problems(body, where, meta, k=k, offset=offset)
        return body if status == 200 else None, probs

    # 1. meta
    status, meta = c.get_json("/api/meta")
    if status != 200 or not isinstance(meta, dict):
        rep.check("meta.status", [f"status {status}"], "GET /api/meta 200 döner")
        return rep.summary()
    rep.check("meta.keys", meta_key_problems(meta), "anahtarlar birebir: üst düzey, sequences[], fields[]")
    rep.check("meta.counts", meta_count_problems(meta, segments, sequences),
              "segment_count ve sekans sayısı beklenen; sekans toplamları segment_count'a eşit",
              f"{meta.get('segment_count')} segment, {len(meta.get('sequences', []))} sekans")
    rep.check("meta.fields", meta_field_problems(meta),
              "alanlar sözleşmede tanımlı, 3 sayısal alan var; min/max dolu; sayısalda '=' yok")
    total = meta.get("segment_count")
    fields = {f["name"]: f for f in meta.get("fields", [])}

    # 2. yorum modu, ilk sayfa
    p1, probs = search([("q", INTERPRET_Q)], k=12, where="search.interpret")
    if p1:
        if len(p1["results"]) != 12:
            probs.append(f"{len(p1['results'])} results, expected 12 (default k)")
        if p1["total"] != total or p1["candidates"] != total:
            probs.append(f"total/candidates {p1['total']}/{p1['candidates']}, expected {total}")
        if p1["filters"] != []:
            probs.append("filters must be [] in interpret mode for now")
        if p1["query"] != INTERPRET_Q or p1["visual_query"] != INTERPRET_Q:
            probs.append("query and visual_query must equal q")
    rep.check("search.interpret", probs, f"q='{INTERPRET_Q}': 12 sonuç, rank 1-12, skor azalan, anahtarlar birebir")

    # 3. sayfalama ("daha fazla")
    p2, probs = search([("q", INTERPRET_Q), ("offset", "12")], k=12, offset=12, where="search.page2")
    if p1 and p2:
        ranks = [r["rank"] for r in p2["results"]]
        if ranks != list(range(13, 25)):
            probs.append(f"ranks {ranks[:3]}..., expected 13-24")
        seen = {(r["clip"], r["seg"]) for r in p1["results"]}
        dup = [r for r in p2["results"] if (r["clip"], r["seg"]) in seen]
        if dup:
            probs.append(f"{len(dup)} segments repeated from page 1")
        if p1["results"] and p2["results"] and p2["results"][0]["score"] > p1["results"][-1]["score"]:
            probs.append("page 2 starts above the last score of page 1")
    rep.check("search.page2", probs, "offset=12: rank 13-24, ilk sayfayla ortak segment yok, skor sürüyor")

    # 4. doğrudan mod, filtreli
    flt = "altitude_m>=110"
    d1, probs = search([("vq", DIRECT_VQ), ("filter", flt)], k=12, where="search.direct")
    if d1:
        if not d1["candidates"] < d1["total"]:
            probs.append(f"candidates {d1['candidates']} not < total")
        exp = [{"field": "altitude_m", "op": ">=", "value": 110,
                "label": expected_label(fields["altitude_m"], ">=", 110), "source": "user", "span": None}]
        if d1["filters"] != exp:
            probs.append(f"filters {d1['filters']!r} != {exp!r}")
        if d1["query"] is not None or d1["visual_query"] != DIRECT_VQ:
            probs.append("query must be null and visual_query = vq")
    rep.check("search.direct", probs, f"vq + {flt}: candidates < total, altitude_m >= 110, filtre yansıtıldı",
              f"candidates={d1['candidates']}" if d1 else "")

    # 4b. birden çok koşul (aynı alanda iki koşul + başka alan), VE ile
    d2, probs = search([("vq", DIRECT_VQ), ("filter", "altitude_m>=90"), ("filter", "altitude_m<110"),
                        ("filter", "pitch_deg<=-20"), ("k", "20")], k=20, where="search.direct_multi")
    if d2 and len(d2["filters"]) != 3:
        probs.append("3 filters expected in response")
    rep.check("search.direct_multi", probs, "3 koşul VE ile: her sonuç hepsini sağlıyor, label'lar sözleşme biçiminde",
              f"candidates={d2['candidates']}" if d2 else "")

    # 4c. doğrudan modda lang yok sayılır
    d3, probs = search([("vq", DIRECT_VQ), ("lang", "xx"), ("k", "3")], k=3, where="search.direct_lang")
    rep.check("search.direct_lang", probs, "doğrudan modda lang=xx yok sayılır (200)")

    # 5. telemetrisiz sonuçlar
    nt, probs = search([("vq", NOTELEMETRY_VQ), ("k", "100")], k=100, where="search.notelemetry")
    if nt:
        no_tel = {s["name"] for s in meta["sequences"] if not s["has_telemetry"]}
        hits = [r for r in nt["results"] if r["sequence"] in no_tel]
        if not hits:
            probs.append("no result from a telemetry-less sequence in the first 100")
        elif any(r["altitude_m"] is not None or r["pitch_deg"] is not None or r["sun_elev_deg"] is None
                 for r in hits):
            probs.append("telemetry-less results need altitude_m/pitch_deg null and sun_elev_deg filled")
    rep.check("search.notelemetry", probs, "telemetrisiz sekans: altitude_m/pitch_deg null, sun_elev_deg dolu")

    # 6. skorsuz arama: boş vq + filtre
    ns, probs = search([("vq", ""), ("filter", flt)], k=12, where="search.noscore")
    if ns:
        if any(r["score"] is not None for r in ns["results"]) or not ns["results"]:
            probs.append("all scores must be null (and results non-empty)")
        if d1 and ns["candidates"] != d1["candidates"]:
            probs.append("candidates differ from the same filter with vq")
        if ns["visual_query"] != "":
            probs.append("visual_query must be empty")
    rep.check("search.noscore", probs, "vq boş + filtre: score null, sıralama captured_at_utc (+clip, seg)")

    # 6b. yorum modunda boş q da geçerli (skorsuz, filtre yok)
    eq, probs = search([("q", ""), ("k", "5")], k=5, where="search.empty_q")
    if eq and (eq["candidates"] != total or any(r["score"] is not None for r in eq["results"])):
        probs.append("empty q: candidates = total and scores null expected")
    rep.check("search.empty_q", probs, "q boş: geçerli istek, score null, zaman sırası")

    # 7. boş sonuç: alanın en büyük değerinin üstü
    hi = fields["altitude_m"]["max"] + 1000
    em, probs = search([("vq", DIRECT_VQ), ("filter", f"altitude_m>{hi:g}")], k=12, where="search.empty")
    if em and (em["candidates"] != 0 or em["results"] != []):
        probs.append(f"candidates {em['candidates']}, {len(em['results'])} results; expected 0 and []")
    rep.check("search.empty", probs, "hiçbir segmentin sağlamadığı filtre: candidates 0, results []")

    # 7b. son sayfa: offset adayların sonuna yakın
    if d1 and d1["candidates"] > 2:
        off = d1["candidates"] - 2
        last, probs = search([("vq", DIRECT_VQ), ("filter", flt), ("offset", str(off))], k=12, offset=off,
                             where="search.last_page")
        if last and len(last["results"]) != 2:
            probs.append(f"{len(last['results'])} results on the last page, expected 2")
        rep.check("search.last_page", probs, "son sayfa: offset + len(results) = candidates ('daha fazla' biter)")

    # 8. hatalar: hepsi 400 ve gövdede yalnızca "error"
    bad = [
        ("err.no_query", [("k", "5")], None, "q ve vq yok"),
        ("err.both_modes", [("q", "a"), ("vq", "b")], None, "q ile vq birlikte"),
        ("err.filter_in_q", [("q", "a"), ("filter", flt)], None, "yorum modunda filter"),
        ("err.unknown_field", [("vq", "a"), ("filter", "speed_ms>=1")], "speed_ms", "bilinmeyen alan"),
        ("err.unknown_op", [("vq", "a"), ("filter", "altitude_m!100")], ">=, <=, >, <",
         "bilinmeyen işleç; mesajda geçerli işleçler"),
        ("err.op_not_allowed", [("vq", "a"), ("filter", "altitude_m=100")], ">=, <=, >, <",
         "alanında geçersiz işleç (=); mesajda geçerli işleçler"),
        ("err.bad_value", [("vq", "a"), ("filter", "altitude_m>=abc")], None, "sayı olmayan değer"),
        ("err.k_zero", [("q", "a"), ("k", "0")], None, "k=0"),
        ("err.k_large", [("q", "a"), ("k", "101")], None, "k=101"),
        ("err.k_text", [("q", "a"), ("k", "abc")], None, "k sayı değil"),
        ("err.offset_neg", [("q", "a"), ("offset", "-1")], None, "offset=-1"),
        ("err.lang_tr", [("q", "a"), ("lang", "tr")], "Turkish queries are not supported yet", "lang=tr"),
        ("err.lang_xx", [("q", "a"), ("lang", "xx")], None, "lang=xx (desteklenmeyen dil)"),
    ]
    for name, params, contains, comment in bad:
        status, body = c.get_json("/api/search", params)
        rep.check(name, error_problems(status, body, name, contains), f"400 + yalnızca 'error': {comment}")

    status, body = c.get_json("/api/does-not-exist")
    probs = ([f"status {status}"] if status != 404 else []) + key_diff(body, ERROR_KEYS, "404")
    rep.check("err.not_found", probs, "bilinmeyen adres: 404 + yalnızca 'error'")

    # 9. video ve Range
    video = p1["results"][0]["video_url"] if p1 and p1["results"] else None
    if video is None:
        rep.check("video", ["no video_url to test"], "video uçları")
    else:
        full = c.get(video)
        size = int(full.headers.get("content-length", -1))
        probs = []
        if full.status != 200 or len(full.body) != size:
            probs.append(f"status {full.status}, Content-Length {size}, body {len(full.body)}")
        if full.headers.get("accept-ranges") != "bytes" or full.headers.get("content-type") != "video/mp4":
            probs.append(f"Accept-Ranges {full.headers.get('accept-ranges')!r}, "
                         f"Content-Type {full.headers.get('content-type')!r}")
        rep.check("video.full", probs, "Range'siz: 200, Content-Length = boyut, Accept-Ranges bytes, video/mp4",
                  f"{video}, {size} B")
        head = c.get(video, headers={"Range": "bytes=0-99"})
        probs = [] if (head.status == 206 and head.headers.get("content-range") == f"bytes 0-99/{size}"
                       and len(head.body) == 100 and head.body == full.body[:100]) else \
            [f"status {head.status}, Content-Range {head.headers.get('content-range')!r}, {len(head.body)} B"]
        rep.check("video.range_head", probs, "bytes=0-99: 206, Content-Range bytes 0-99/<boyut>, 100 bayt")
        tail = c.get(video, headers={"Range": "bytes=-100"})
        probs = [] if (tail.status == 206 and tail.headers.get("content-range") == f"bytes {size - 100}-{size - 1}/{size}"
                       and tail.body == full.body[-100:]) else \
            [f"status {tail.status}, Content-Range {tail.headers.get('content-range')!r}, {len(tail.body)} B"]
        rep.check("video.range_tail", probs, "bytes=-100: 206, son 100 bayt (moov sonda)")
    status, body = c.get_json("/videos/does-not-exist.mp4")
    rep.check("video.missing", ([f"status {status}"] if status != 404 else []) + key_diff(body, ERROR_KEYS, "404"),
              "olmayan video: 404 + yalnızca 'error'")

    # 10. küçük resimler
    probs = []
    for r in (p1 or {}).get("results", []):
        t = c.get(r["thumbnail_url"])
        if t.status != 200 or t.headers.get("content-type") != "image/jpeg" or not t.body.startswith(b"\xff\xd8"):
            probs.append(f"{r['thumbnail_url']}: status {t.status}, {t.headers.get('content-type')!r}")
    if not p1:
        probs.append("no results to test")
    rep.check("thumbs.page1", probs, "ilk sayfadaki her thumbnail_url: 200, image/jpeg")
    status, body = c.get_json("/thumbs/does-not-exist_0.jpg")
    rep.check("thumbs.missing", ([f"status {status}"] if status != 404 else []) + key_diff(body, ERROR_KEYS, "404"),
              "olmayan küçük resim: 404 + yalnızca 'error'")

    # 11. dil ve zaman, sızıntı, took_ms
    _common_checks(rep, meta, searches, c.bodies)
    return rep.summary()


def _common_checks(rep: Report, meta: dict | None, searches: list[dict], bodies: list[tuple[str, object]]):
    probs = []
    if meta is not None and meta.get("languages") != LANGUAGES:
        probs.append(f"meta.languages {meta.get('languages')!r}, expected {LANGUAGES}")
    for s in searches:
        if s.get("translated_query") is not None:
            probs.append("translated_query must be null")
        probs += [f"utc_offset_min {r.get('utc_offset_min')!r}" for r in s.get("results", [])
                  if r.get("utc_offset_min") != UTC_OFFSET_MIN]
    rep.check("lang_time", probs, f"languages {LANGUAGES}; translated_query null; utc_offset_min {UTC_OFFSET_MIN}",
              f"{len(searches)} arama cevabı")
    rep.check("no_leak", leak_problems(bodies), "cevaplarda disk yolu, yığın izi ya da embedding yok",
              f"{len(bodies)} JSON cevap")
    took = [s.get("took_ms") for s in searches]
    probs = [f"took_ms {t!r}" for t in took if not (isinstance(t, int) and t >= 0)]
    rep.check("took_ms", probs, "her arama cevabında took_ms var (bilgi amaçlı)",
              "ms: " + ", ".join(str(t) for t in took))


# --- Sahte JSON dosyaları ---------------------------------------------------------------------------------

def run_mock(folder: Path, segments: int | None, sequences: int | None) -> int:
    rep = Report()
    print(f"mock: {folder}\n")
    data, probs = {}, []
    for key, name in MOCK_FILES.items():
        try:
            data[key] = json.loads((folder / name).read_text(encoding="utf-8"))
        except (OSError, ValueError) as e:
            probs.append(f"{name}: {type(e).__name__}")
    rep.check("mock.files", probs, "7 sahte dosya okunuyor: " + ", ".join(MOCK_FILES.values()))

    meta = data.get("meta")
    if isinstance(meta, dict):
        rep.check("meta.keys", meta_key_problems(meta, "meta.json"), "meta.json anahtarları birebir")
        rep.check("meta.counts", meta_count_problems(meta, segments, sequences),
                  "segment_count ve sekans toplamları tutarlı")
        rep.check("meta.fields", meta_field_problems(meta),
                  "alanlar sözleşmede tanımlı, 3 sayısal alan var; min/max dolu; sayısalda '=' yok")
        meta_ok = not meta_key_problems(meta)
    else:
        rep.check("meta.keys", ["meta.json missing"], "meta.json anahtarları birebir")
        meta_ok = False
    m = meta if meta_ok else None

    def check_search(key, comment, extra):
        body = data.get(key)
        if body is None:
            rep.check(f"mock.{key}", [f"{MOCK_FILES[key]} missing"], comment)
            return
        probs = search_problems(body, MOCK_FILES[key], m)
        if not probs:
            probs = extra(body)
        rep.check(f"mock.{key}", probs, comment)

    check_search("interpret", "yorum araması: query dolu, filtreler source 'query' + geçerli span",
                 lambda b: ([] if b["query"] else ["query must be set"]) +
                 [f"filter source {f['source']!r}" for f in b["filters"] if f["source"] != "query"])
    check_search("direct", "doğrudan arama: query null, filters[] anahtarları ve source 'user'",
                 lambda b: ([] if b["query"] is None else ["query must be null"]) +
                 ([] if b["filters"] else ["filters expected"]) +
                 [f"filter source {f['source']!r}" for f in b["filters"] if f["source"] != "user"])
    check_search("noscore", "skorsuz arama: visual_query boş, tüm score null, zaman sırası",
                 lambda b: ([] if b["visual_query"] == "" else ["visual_query must be empty"]) +
                 ([] if b["results"] and all(r["score"] is None for r in b["results"]) else ["scores must be null"]))
    check_search("empty", "boş sonuç: candidates 0, results []",
                 lambda b: [] if b["candidates"] == 0 and b["results"] == [] else ["candidates 0 and [] expected"])
    no_tel = {s["name"] for s in (m or {}).get("sequences", []) if not s["has_telemetry"]}
    check_search("notelemetry", "telemetrisiz sonuç: altitude_m/pitch_deg null, sun_elev_deg dolu",
                 lambda b: [] if any(r["sequence"] in no_tel and r["altitude_m"] is None and r["pitch_deg"] is None
                                     for r in b["results"]) else ["no telemetry-less result with null fields"])
    rep.check("mock.error", error_problems(None, data.get("error"), MOCK_FILES["error"]),
              "hata gövdesi yalnızca 'error' (metin)")

    searches = [data[k] for k in ("interpret", "direct", "noscore", "empty", "notelemetry")
                if isinstance(data.get(k), dict)]
    _common_checks(rep, meta if isinstance(meta, dict) else None, searches,
                   [(MOCK_FILES[k], v) for k, v in data.items()])
    return rep.summary()
