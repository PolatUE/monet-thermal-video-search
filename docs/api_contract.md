# API sözleşmesi

## GET /api/search — iki mod
- Yorum modu: `?q=<doğal dil>&lang=en&k=12&offset=0`. Backend `q`'dan filtreleri ve görsel ifadeyi çıkarır. `lang` = `en` (varsayılan) | `tr`; yalnızca bu modda gönderilir ve yalnızca `meta.languages` içindeki bir değer olabilir.
- Doğrudan mod: `?vq=<görsel ifade>&filter=<koşul>&filter=<koşul>&k=12&offset=0`. Backend yorum yapmaz, verilenleri uygular. `vq` her zaman İngilizce; `lang` gönderilmez. Arayüz bu modu kullanıcı bir filtreyi ya da görsel ifadeyi değiştirince kullanır.
- Doğrudan modda `lang` gönderilirse yok sayılır (hata değil).
- 400: `q` ile `vq` birlikte ya da ikisi de yok; yorum modunda `filter`; desteklenmeyen `lang`; `k` 1–100 dışında; `offset` < 0; bilinmeyen alan; alanın `ops` listesinde olmayan işleç.
- `q` ya da `vq` gönderilmiş ama boşsa geçerli: `score: null`, sıralama `captured_at_utc`, eşitlikte `clip` + `seg`. Arayüz boş arama kutusuyla istek göndermez (Enter hiçbir şey yapmaz); boş `vq` yalnızca kullanıcı doğrudan modda görsel ifadeyi silip filtreyle ararsa oluşur.
- Koşul yazımı: `<alan><işleç><değer>`, örn. `altitude_m>=90`. Geçerli işleçler alan başına `meta.fields[].ops` listesindedir ve bağlayıcıdır (sayısal alanlarda `=` yok). Koşullar VE ile birleşir. Tarih değerleri ISO 8601 UTC. Parametreler `URLSearchParams` ile kodlanır.

Cevap:
- `query`: yorum modunda gönderilen `q`, doğrudan modda `null`
- `translated_query`: tr→en çeviri yapıldıysa sorgunun İngilizcesi, yapılmadıysa `null`
- `visual_query`: CLIP'e giden görsel ifade (boş olabilir)
- `filters`, `total` (indeksteki segment sayısı), `candidates` (filtreden geçen segment sayısı), `took_ms`, `results`
- "Daha fazla" yalnızca `offset + len(results) < candidates` iken görünür.

Filtre nesnesi: `{field, op, value, label, source, span}`
- `value`: sayısal alanlarda JSON sayısı; tam sayıysa `.0` olmadan (`110`), datetime alanlarında ISO 8601 metni.
- `label`: İngilizce okunur etiket, örn. `Altitude ≥ 110 m`. Backend üretir; arayüz label üretmez ve çevirmez, olduğu gibi gösterir.
  - Biçim: `<alan etiketi> <işleç> <değer>[ birim]`, örn. `Altitude ≥ 90 m`, `Sun elevation < 10°`. Alan etiketi `meta.fields[].label`; işleç sembolle (`≥`, `≤`, `>`, `<`); `°` değere bitişik, diğer birimler (`m`) bir boşlukla; tam sayı değer `.0` olmadan yazılır (`90`, `47.5`).
- `source`: `"query"` (sorgudan çıkarıldı) | `"user"` (kullanıcı verdi)
- `span`: `[başlangıç, bitiş)` karakter aralığı (0 tabanlı); `translated_query` doluysa onun içinde, değilse `q` içinde; `source` `"user"` ise `null`

Her sonuç: `rank`, `score`, `clip`, `seg`, `video_url`, `start_sec`, `end_sec`, `thumbnail_url`, `captured_at_utc`, `utc_offset_min`, `sequence`, `scene`, `altitude_m`, `pitch_deg`, `sun_elev_deg`
- `rank` = `offset + i + 1` (2. sayfa 13'ten başlar).
- `score`: kosinüs benzerliği (tipik 0,15–0,35). Görsel ifade boşsa `null`; kartta skor ve çubuk yerine hiçbir şey gösterilmez.
- `start_sec` / `end_sec`: klip videosu içindeki saniye. Klip başına tek MP4; segment bu aralıktır.
- `captured_at_utc`: segmentin ilk gerçek karesinin zamanı, her zaman dolu, `...Z`. `utc_offset_min`: çekim yerinin UTC farkı (MONET'te 120).
- `altitude_m`, `pitch_deg` telemetrisiz sekanslarda `null`; `sun_elev_deg` her zaman dolu.
- `scene`: sekansın sahne etiketi (örn. `dirtroad`, `runway`); veri setinde sahne etiketi yoksa `null`.
- `captured_at_utc` kaynağı `segments.parquet`'teki `t_bas` (UTC), ISO 8601, `Z` ile biter (örn. `2022-12-15T12:41:31Z`).

## GET /api/meta
`segment_count`, `model` (gösterim metni: `OpenCLIP ViT-B/32 (LAION-2B)`), `languages` (desteklenen sorgu dilleri; şimdi `["en"]`), `sequences: [{name, scene, has_telemetry, segment_count}]`, `fields: [{name, label, type, unit, min, max, values, ops}]`
- `type`: `number` | `category` | `datetime`; kullanılmayan alt alanlar `null`.
- Filtre düzenleyici alanları, alan adlarını (`label`) ve işleç seçeneklerini (`ops`) yalnızca buradan kurar; kodda sabit alan ya da işleç listesi yok (yeni alan eklenince arayüz değişmeden görünmeli).

## Medya ve hatalar
- `GET /videos/<klip>.mp4` (Range destekli), `GET /thumbs/<klip>_<seg>.jpg`. URL'ler cevaptan alınır, arayüzde üretilmez. Bulunamayan medya → 404.
- Bütün hatalar (400, 404, 500) yalnızca `{"error": "..."}` döner; başka anahtar (`detail` vb.) yok.
- Kurallar: bilinmeyen değer `null` (0 değil), birim alan adında, zaman ISO 8601 UTC.
