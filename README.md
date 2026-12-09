# Portfolio

Personal site of Vishnu Vardhan Kosuru, AI Engineer.

Live at https://vishnuvardhankosuru.github.io/portfolio/

## How it's built

Plain HTML, CSS and JavaScript modules. There is no build step: GitHub Pages serves the `main` branch as it is.

| Path | What it holds |
| :-- | :-- |
| `index.html` | All page content |
| `css/site.css` | Styles |
| `js/main.js` | Plays the agent run in the hero |
| `js/graph.js` | The Three.js agent graph |
| `vendor/` | Three.js r187, vendored so the site has no runtime CDN dependency for scripts |
| `assets/` | Photo, favicon and resume PDF |

## Run it locally

ES modules need a web server, so opening `index.html` from disk won't load the 3D graph.

```bash
python3 -m http.server 4173
```

Then open http://localhost:4173.

## Updating content

Edit `index.html`. The steps of the hero's agent run are the `<li>` items inside `.trace__steps`; each one names the graph node it lights in `data-node`.
