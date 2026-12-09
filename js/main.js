// Starts the hero's 3D scene. The page is plain HTML and reads fine without it.
const hero = document.getElementById('top');

try {
  const { createScene } = await import('./scene.js');
  createScene({
    host: hero,
    canvas: document.getElementById('scene'),
    labelLayer: document.getElementById('labels'),
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
} catch (err) {
  console.warn('3D scene unavailable:', err);
  hero.classList.add('no-webgl');
}
