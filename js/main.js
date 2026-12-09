// Plays the hero's agent run and keeps the 3D graph in step with it.
// The trace is plain HTML, so the page reads fine if this script never loads.
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const stage = document.getElementById('stage');
const steps = [...document.querySelectorAll('.trace__steps li')];
const replay = document.getElementById('replay');

let graph = null;
try {
  const { createGraph } = await import('./graph.js');
  graph = createGraph({
    stage,
    canvas: document.getElementById('graph'),
    labelLayer: document.getElementById('labels'),
    reducedMotion,
  });
} catch (err) {
  console.warn('3D graph unavailable:', err);
  stage.classList.add('no-webgl');
}

const STEP_MS = 1150;
let timer = null;
let current = -1;

function mark(i) {
  current = i;
  steps.forEach((li, n) => li.classList.toggle('is-current', n === i));
}

function finish() {
  clearTimeout(timer);
  timer = null;
  steps.forEach((li) => li.classList.remove('is-pending'));
  mark(steps.length - 1);
  graph?.setActive(steps.at(-1).dataset.node);
  replay.hidden = false;
}

function play() {
  clearTimeout(timer);
  replay.hidden = true;
  steps.forEach((li) => li.classList.add('is-pending'));
  mark(-1);
  graph?.setActive(null);

  let i = 0;
  const next = () => {
    const li = steps[i];
    li.classList.remove('is-pending');
    mark(i);
    graph?.fire(li.dataset.node);
    i += 1;
    if (i < steps.length) timer = setTimeout(next, STEP_MS);
    else { timer = null; replay.hidden = false; }
  };
  timer = setTimeout(next, 500);
}

// Pointing at a finished step lights its node; leaving restores the last one.
steps.forEach((li, i) => {
  li.addEventListener('pointerenter', () => {
    if (timer || li.classList.contains('is-pending')) return;
    steps.forEach((x, n) => x.classList.toggle('is-current', n === i));
    graph?.setActive(li.dataset.node);
  });
  li.addEventListener('pointerleave', () => {
    if (timer) return;
    mark(current);
    graph?.setActive(steps[current]?.dataset.node ?? null);
  });
});

replay.addEventListener('click', play);

if (reducedMotion) {
  finish();
} else {
  // Hold the run until the graph is on screen (on phones it sits below the fold).
  steps.forEach((li) => li.classList.add('is-pending'));
  const io = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    io.disconnect();
    play();
  }, { threshold: 0.35 });
  io.observe(stage.classList.contains('no-webgl') ? document.getElementById('trace') : stage);
}
