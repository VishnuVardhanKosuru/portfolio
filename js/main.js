// Starts the 3D scene (page-wide sky plus the hero's brain). The page is plain HTML and reads fine without it.
const hero = document.getElementById('top');

try {
  const { createScene } = await import('./scene.js?v=4');
  createScene({
    host: hero,
    sky: document.getElementById('sky'),
    canvas: document.getElementById('scene'),
    labelLayer: document.getElementById('labels'),
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
} catch (err) {
  console.warn('3D scene unavailable:', err);
  hero.classList.add('no-webgl');
}
