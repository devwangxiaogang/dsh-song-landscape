# Third-Party Notices & Asset Provenance

## Code & Painting Assets

The plugin code and offline preparation tools use the [MIT license](./LICENSE). The four source photographs are CC0 1.0 museum open-access images. The distributed WebPs are cropped, silk-ground-extended and color-graded UI adaptations. The Summer Mountains detail is mirrored.

| Plate | Work, artist and date | Museum and accession |
| --- | --- | --- |
| Qinglv | *Retreats in the Spring Hills* (别苑春山图), unidentified artist, first half of the 12th century | [The Met, 1989.363.8](https://www.metmuseum.org/art/collection/search/40056) |
| Jubei | *Summer Mountains* (夏山图), attributed to Qu Ding, ca. 1050 | [The Met, 1973.120.1](https://www.metmuseum.org/art/collection/search/39915) |
| Bianjiao | *Landscape with Flying Geese* (春郊回雁图), Ma Lin, mid-1200s | [Cleveland Museum of Art, 1952.285](https://www.clevelandart.org/art/1952.285) |
| Xuejing | *Snowy landscape with rustic riverside retreat* (溪山雪意图), attributed to Liu Songnian, traditionally attributed to Gao Keming, late 12th century | [The Met, 1984.274](https://www.metmuseum.org/art/collection/search/40987) |

Both institutions publish these images under the [CC0 1.0 dedication](https://creativecommons.org/publicdomain/zero/1.0/). See [The Met Open Access](https://www.metmuseum.org/hubs/open-access) and [Cleveland Open Access](https://www.clevelandart.org/open-access).

- **Typography**: Zero bundled font files. The stylesheet declares system CJK serif/kai font stacks (`Source Han Serif SC`, `Noto Serif SC`, `Songti SC`, `LXGW WenKai`, `Kaiti SC`, etc.) and falls back gracefully to system `serif` or DSH's default sans-serif when `[宋体]` is toggled off.
- **Optional Live Weather Data**: When the user explicitly selects `实况` (Live) mode in Settings, the client queries [Open-Meteo](https://open-meteo.com/) (`api.open-meteo.com`, `geocoding-api.open-meteo.com`, CC BY 4.0 weather data) using only latitude/longitude or the user-entered city name with `credentials: "omit"`. Default mode is `晴` (manual/offline) with zero external network requests.
