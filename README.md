# NEON KURIR // Labirint

Projektna naloga 3: HTML5 labirint v cyberpunk slogu. Neonski kurir na motorju dostavi podatkovni paket od vhoda do izhoda, pot za njim pa se pobarva s svetlečo sledjo.

Link do projekta: [https://paco208.github.io/maze/]((https://paco208.github.io/maze/))

## Kaj zna

- **Potovanje lika od začetka do cilja**: animiran sprite (4 sličice), ki se gladko obrača v smer vožnje.
- **Barvanje poti**: neonska sled od vhoda do trenutnega položaja. Po prihodu na cilj po rešitvi steče še svetlobni impulz.
- **Autopilot z dvema algoritmoma**:
  - *BFS (iskanje v širino)*: najprej prikaže val iskanja po mreži, nato pelje po najkrajši poti.
  - *Leva roka na steni*: algoritem iz učbenika (I. Fajfar, *Algoritmi in podatkovne strukture*, razdelek 3.6). Obišče tudi slepe odcepe.
- **Ročna vožnja** s puščicami ali WASD. Vrnitev po isti poti pobriše sled, podobno kot pri vzvratnem sledenju.
- **Kontrole**: zagon in pavza, ponastavitev, izbira algoritma in hitrost.
- **Zvok**: synthwave glasba in zvočni efekti, sintetizirani z Web Audio API (brez zvočnih datotek).
- Telemetrija (čas, koraki, optimalno število korakov) in prilagoditev za telefon (potegi s prstom, smerne tipke).

## Tipke

| Tipka | Dejanje |
|---|---|
| `←` `↑` `→` `↓` / `WASD` | ročna vožnja |
| `Space` | zaženi ali ustavi autopilot |
| `R` | ponastavi |

## Labirint

Labirint je generiran na [mazegenerator.net](https://www.mazegenerator.net/) (Rectangular, Orthogonal, 30 × 30). Izvirna slika je v `assets/labirint-mazegenerator.png`. Pretvorjen je v tabelo `MAZE.cells` v `js/maze-data.js`: vsaka celica je bitna maska zidov (`1` zgoraj, `2` desno, `4` spodaj, `8` levo). Labirint je popoln, kar pomeni 899 prehodov med 900 celicami, med katerimi je vsaka dosegljiva.

## Struktura

```
index.html            stran
css/style.css         cyberpunk izgled
js/maze-data.js       podatki labirinta
js/game.js            iskanje poti, animacija, risanje na canvas, vnos
js/audio.js           glasba in zvočni efekti (Web Audio API)
assets/runner.png     sprite sheet lika (4 × 24 px)
```

## Zagon

Gre za statično stran brez gradnje. Lokalno zadostuje, da odpreš `index.html` ali zaženeš `python3 -m http.server`.

Objava na **GitHub Pages**: *Settings → Pages → Build and deployment → Deploy from a branch*, izberi vejo `main` in mapo `/ (root)`.
