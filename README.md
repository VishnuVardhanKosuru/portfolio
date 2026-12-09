# Portfolio

Personal site of Vishnu Vardhan Kosuru, AI Engineer.

Live at https://vishnuvardhankosuru.github.io/portfolio/

## How it's built

Plain HTML, CSS and JavaScript modules. There is no build step: GitHub Pages serves the `main` branch as it is.

| Path | What it holds |
| :-- | :-- |
| `index.html` | All page content |
| `css/site.css` | Styles |
| `js/main.js` | Starts the hero scene |
| `js/scene.js` | The Three.js scene, generated in code: a page-wide starfield with shooting stars, plus the brain and its orbitals in the hero |
| `vendor/` | Three.js r187, vendored so the site has no runtime CDN dependency for scripts |
| `assets/` | Photo, favicon and resume PDF |

## Run it locally

ES modules need a web server, so opening `index.html` from disk won't load the 3D scene.

```bash
python3 -m http.server 4173
```

Then open http://localhost:4173.

## Updating content

Edit `index.html`. The words that orbit the brain are the `label` values in the `ORBITS` list at the top of `js/scene.js`.
