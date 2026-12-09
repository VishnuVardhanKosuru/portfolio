// Page-wide sky (starfield and shooting stars) on a fixed canvas, plus the
// hero's point-cloud brain with orbiting satellites. Everything is generated
// in code, so there is no model file.
import * as THREE from '../vendor/three.module.min.js';

// The brain is the one coloured thing on the page: violet at the base, cyan on top.
const COL_A = 0x8a5cff;
const COL_B = 0x35e0ff;

const ORBITS = [
  { r: 2.25, tilt: [1.15, 0.0, 0.35], speed: 0.55, sats: [{ a: 0.0, label: 'Agents' }, { a: Math.PI, label: 'LLMs' }] },
  { r: 2.75, tilt: [1.45, 0.0, -0.75], speed: -0.4, sats: [{ a: 1.2, label: 'Tools' }, { a: 1.2 + Math.PI, label: 'Evals' }] },
  { r: 3.25, tilt: [0.55, 0.0, 1.05], speed: 0.3, sats: [{ a: 2.4, label: 'Cloud' }] },
];

function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.2, 'rgba(255,255,255,.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// ── Brain geometry ─────────────────────────────────────────────────────────
// z runs back (-) to front (+), y is up. Returns 0..1 "ridge" value: folds
// (sulci) sit where the warped sine field crosses zero.
function fold(x, y, z) {
  const a = Math.sin(x * 6.4 + 2.8 * Math.sin(y * 5.0 + z * 2.2));
  const b = Math.sin(y * 7.2 + 2.8 * Math.sin(z * 4.4 + x * 3.0));
  const c = Math.sin(z * 5.8 + 2.8 * Math.sin(x * 3.6 + y * 4.4));
  return Math.min(1, Math.abs(a + b + c) / 0.75);
}

const CEREBRUM = 24000;

function buildBrain() {
  const pos = [], shade = [], seed = [];
  const d = new THREE.Vector3();
  const push = (x, y, z, s) => { pos.push(x, y, z); shade.push(s); seed.push(Math.random()); };

  // Cerebrum: a lumpy ellipsoid split down the middle.
  let made = 0;
  while (made < CEREBRUM) {
    d.randomDirection();
    let x = d.x * (1.0 - 0.12 * d.z);
    let y = d.y * (0.84 - 0.05 * d.z);
    let z = d.z * 1.16;
    if (y < 0) y *= 0.86;                                  // slightly flatter underside
    const temporal = Math.exp(-((y + 0.26) ** 2) / 0.05 - ((z - 0.18) ** 2) / 0.35);
    x += Math.sign(x) * 0.04 * temporal;                   // soften the sides
    const mid = Math.exp(-(x * x) / 0.012);
    if (y > -0.1) y -= 0.17 * mid;                         // fissure between hemispheres
    x += Math.sign(x) * 0.035;

    const ridge = fold(x, y, z);
    if (Math.random() > Math.pow(ridge, 1.6)) continue;     // leave the folds almost empty
    const k = 1 + 0.075 * (ridge - 0.6);
    push(x * k, y * k, z * k, 0.22 + 0.78 * ridge * ridge);
    made++;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  return geo;
}

// A sparse network laid over the surface: bright nodes joined to their
// nearest neighbours.
function buildNetwork(brainGeo) {
  const p = brainGeo.getAttribute('position');
  const nodes = Array.from({ length: 150 }, () => new THREE.Vector3().fromBufferAttribute(p, Math.floor(Math.random() * CEREBRUM)).multiplyScalar(1.02));
  const nodePos = [], linkPos = [];
  nodes.forEach((a, i) => {
    nodePos.push(a.x, a.y, a.z);
    nodes
      .map((b, j) => ({ j, d: a.distanceTo(b) }))
      .filter((o) => o.j !== i && o.d < 0.6)
      .sort((x, y) => x.d - y.d)
      .slice(0, 3)
      .forEach(({ j }) => { if (j > i) { const b = nodes[j]; linkPos.push(a.x, a.y, a.z, b.x, b.y, b.z); } });
  });
  const nodeGeo = new THREE.BufferGeometry();
  nodeGeo.setAttribute('position', new THREE.Float32BufferAttribute(nodePos, 3));
  const linkGeo = new THREE.BufferGeometry();
  linkGeo.setAttribute('position', new THREE.Float32BufferAttribute(linkPos, 3));
  return { nodeGeo, linkGeo };
}

const BRAIN_VERT = /* glsl */ `
  attribute float aShade;
  attribute float aSeed;
  uniform float uTime;
  uniform float uScale;
  uniform float uWave;
  uniform vec3 uOrigin;
  uniform vec3 uColA;
  uniform vec3 uColB;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normalize(position));
    float facing = mix(0.14, 1.0, smoothstep(-0.35, 0.55, n.z));
    float twinkle = 0.78 + 0.22 * sin(uTime * 1.7 + aSeed * 6.2831);
    float wave = exp(-pow((length(position - uOrigin) - uWave) * 5.5, 2.0));
    vAlpha = (aShade * twinkle + wave * 1.1) * facing;
    float t = smoothstep(-0.9, 0.9, position.y * 0.9 + position.z * 0.55 + position.x * 0.25);
    vColor = mix(mix(uColA, uColB, t), vec3(1.0), clamp(wave * 0.85, 0.0, 1.0));
    float size = 0.019 * (0.7 + 0.6 * fract(aSeed * 7.31)) * (1.0 + wave * 1.3);
    gl_PointSize = size * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const BRAIN_FRAG = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.08, r) * vAlpha;
    gl_FragColor = vec4(vColor, a);
  }
`;

export function createScene({ host, sky, canvas, labelLayer, reducedMotion }) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch {
    host.classList.add('no-webgl');
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 1);

  const FOV = 40;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.set(0, 0, 9.4);
  const dot = softDot();

  // world: placed and scaled per layout. brain spins inside it.
  const world = new THREE.Group();
  scene.add(world);
  const brain = new THREE.Group();
  brain.scale.setScalar(1.3);
  world.add(brain);

  const brainGeo = buildBrain();
  const brainMat = new THREE.ShaderMaterial({
    vertexShader: BRAIN_VERT,
    fragmentShader: BRAIN_FRAG,
    uniforms: {
      uTime: { value: 0 }, uScale: { value: 1 }, uWave: { value: -1 }, uOrigin: { value: new THREE.Vector3(0, 0.5, 1) },
      uColA: { value: new THREE.Color(COL_A) }, uColB: { value: new THREE.Color(COL_B) },
    },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  brain.add(new THREE.Points(brainGeo, brainMat));
  const { nodeGeo, linkGeo } = buildNetwork(brainGeo);
  brain.add(new THREE.LineSegments(linkGeo, new THREE.LineBasicMaterial({
    color: 0x9fd8ff, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending,
  })));
  brain.add(new THREE.Points(nodeGeo, new THREE.PointsMaterial({
    map: dot, color: 0xd8f4ff, size: 0.13, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  })));

  // Soft halo behind the brain.
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dot, color: 0x5a7dff, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  halo.scale.setScalar(7.5);
  world.add(halo);

  // ── Orbitals ──
  const ringPts = [];
  for (let i = 0; i <= 160; i++) { const a = (i / 160) * Math.PI * 2; ringPts.push(Math.cos(a), 0, Math.sin(a)); }
  const ringGeo = new THREE.BufferGeometry();
  ringGeo.setAttribute('position', new THREE.Float32BufferAttribute(ringPts, 3));

  // Comet-like trail: a fading arc that rides behind each satellite.
  function trailGeo(dir) {
    const N = 70, p = [], c = [];
    for (let i = 0; i < N; i++) {
      const a = -dir * i * 0.016;
      p.push(Math.cos(a), 0, Math.sin(a));
      const f = Math.pow(1 - i / N, 2.2);
      c.push(f, f, f);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    return g;
  }
  const trailMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });

  const sats = [];
  for (const o of ORBITS) {
    const plane = new THREE.Group();
    plane.rotation.set(...o.tilt);
    world.add(plane);

    const ring = new THREE.Line(ringGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.17 }));
    ring.scale.setScalar(o.r);
    plane.add(ring);

    for (const s of o.sats) {
      const carrier = new THREE.Group();
      carrier.rotation.y = -s.a;
      plane.add(carrier);

      const trail = new THREE.Line(trailGeo(Math.sign(o.speed)), trailMat);
      trail.scale.setScalar(o.r);
      carrier.add(trail);

      const body = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      body.position.set(o.r, 0, 0);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: dot, color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      glow.scale.setScalar(0.55);
      body.add(glow);
      carrier.add(body);

      const label = document.createElement('span');
      label.textContent = s.label;
      labelLayer.appendChild(label);
      sats.push({ carrier, body, label, speed: o.speed, angle: s.a });
    }
  }

  // ── Starfield ──
  const starPos = [], starCol = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < 2200; i++) {
    v.randomDirection().multiplyScalar(16 + Math.random() * 30);
    starPos.push(v.x, v.y, v.z);
    const b = 0.35 + Math.pow(Math.random(), 2.5) * 0.65;
    starCol.push(b, b, b);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.Float32BufferAttribute(starCol, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
    size: 0.2, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  }));
  scene.add(stars);

  // ── Shooting stars ── a tapered streak (bright head, fading tail) on a quad.
  const streakTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 32;
    const g = c.getContext('2d');
    const along = g.createLinearGradient(0, 0, 256, 0);
    along.addColorStop(0, 'rgba(255,255,255,0)');
    along.addColorStop(0.75, 'rgba(255,255,255,.45)');
    along.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = along;
    g.fillRect(0, 0, 256, 32);
    const across = g.createLinearGradient(0, 0, 0, 32);
    across.addColorStop(0, 'rgba(0,0,0,1)');
    across.addColorStop(0.5, 'rgba(0,0,0,0)');
    across.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = across;
    g.fillRect(0, 0, 256, 32);
    return new THREE.CanvasTexture(c);
  })();
  const streakGeo = new THREE.PlaneGeometry(1, 1).translate(-0.5, 0, 0); // origin at the head
  const shooters = Array.from({ length: 4 }, () => {
    const streak = new THREE.Mesh(streakGeo, new THREE.MeshBasicMaterial({
      map: streakTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    streak.frustumCulled = false;
    const head = new THREE.Sprite(new THREE.SpriteMaterial({
      map: dot, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    head.scale.setScalar(0.45);
    scene.add(streak, head);
    return { streak, head, t: 1, life: 1, from: new THREE.Vector3(), vel: new THREE.Vector3(), tail: 3 };
  });
  let nextShot = 1.2;

  function launch(s) {
    // Fly across a plane well behind the brain, top to bottom at a slant.
    const z = -5 - Math.random() * 7;
    const halfH = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * (camera.position.z - z);
    const halfW = halfH * camera.aspect;
    const side = Math.random() < 0.5 ? -1 : 1;
    s.from.set(THREE.MathUtils.randFloatSpread(halfW * 1.6), halfH * (0.35 + Math.random() * 0.7), z);
    const ang = THREE.MathUtils.degToRad(18 + Math.random() * 22);
    const speed = 16 + Math.random() * 10;
    s.vel.set(side * Math.cos(ang) * speed, -Math.sin(ang) * speed, 0);
    s.tail = 2.6 + Math.random() * 2.4;
    s.streak.scale.set(s.tail, 0.075, 1);
    s.streak.rotation.z = Math.atan2(s.vel.y, s.vel.x);
    s.life = 0.9 + Math.random() * 0.5;
    s.t = 0;
  }

  // ── Layout ──
  let w = 1, h = 1, dirty = true, baseY = 0, unitsPerPx = 0;
  function resize() {
    const r = sky.getBoundingClientRect();
    w = Math.max(1, r.width); h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const visH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const visW = visH * camera.aspect;
    if (camera.aspect > 1.15) {
      // Wide: brain sits right of the copy.
      world.scale.setScalar(Math.min(1, (visW * 0.265) / 3.3));
      world.position.set(visW * 0.2, 0, 0);
      baseY = 0.05;
    } else {
      // Tall: brain sits above the copy.
      world.scale.setScalar(Math.min(0.85, (visW * 0.5) / 3.0));
      world.position.set(0, 0, 0);
      baseY = visH * 0.23;
    }
    unitsPerPx = visH / h;
    brainMat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    dirty = true;
    schedule();
  }
  new ResizeObserver(resize).observe(sky);
  window.addEventListener('scroll', () => { dirty = true; schedule(); }, { passive: true });

  // ── Pointer: drag to spin the brain, move to tilt the whole system ──
  let rotY = -0.6, rotX = 0.12, velY = 0, tiltX = 0, tiltY = 0, eTiltX = 0, eTiltY = 0;
  let dragging = false, lastX = 0, lastY = 0;
  host.addEventListener('pointerdown', (e) => {
    if (e.target.closest('a, button')) return;
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    host.classList.add('is-dragging');
  });
  window.addEventListener('pointermove', (e) => {
    if (dragging) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      rotY += dx * 0.008; velY = dx * 0.008;
      rotX = THREE.MathUtils.clamp(rotX + dy * 0.006, -0.8, 0.8);
      lastX = e.clientX; lastY = e.clientY;
      dirty = true; schedule();
    } else if (e.pointerType === 'mouse') {
      tiltY = (e.clientX / window.innerWidth - 0.5) * 0.3;
      tiltX = (e.clientY / window.innerHeight - 0.5) * 0.2;
    }
  });
  const endDrag = () => { dragging = false; host.classList.remove('is-dragging'); };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  // ── Loop ──
  let running = false, last = 0, time = 0, waveT = 9;
  const p = brainGeo.getAttribute('position');

  function frame(now) {
    running = false;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;

    if (!reducedMotion) {
      time += dt;
      if (!dragging) { rotY += 0.16 * dt + velY; velY *= 0.93; }
      eTiltX += (tiltX - eTiltX) * 0.05;
      eTiltY += (tiltY - eTiltY) * 0.05;
      stars.rotation.y += 0.006 * dt;
      stars.rotation.x += 0.002 * dt;

      for (const s of sats) { s.angle += s.speed * dt; s.carrier.rotation.y = -s.angle; }

      // A pulse of activity spreads from a random spot every few seconds.
      waveT += dt;
      if (waveT > 3.4) {
        waveT = 0;
        brainMat.uniforms.uOrigin.value.fromBufferAttribute(p, Math.floor(Math.random() * CEREBRUM));
      }
      brainMat.uniforms.uWave.value = waveT * 1.15;
      brainMat.uniforms.uTime.value = time;

      nextShot -= dt;
      if (nextShot <= 0) {
        const free = shooters.find((s) => s.t >= 1);
        if (free) launch(free);
        nextShot = 1.0 + Math.random() * 2.4;
      }
      for (const s of shooters) {
        if (s.t >= 1) continue;
        s.t = Math.min(1, s.t + dt / s.life);
        const head = v.copy(s.from).addScaledVector(s.vel, s.t * s.life);
        const env = Math.sin(Math.PI * s.t);
        s.streak.position.copy(head);
        s.streak.material.opacity = env;
        s.head.material.opacity = env;
        s.head.position.copy(head);
      }
    }

    // The canvas is fixed to the viewport, so move the brain up as the page scrolls.
    world.position.y = baseY + window.scrollY * unitsPerPx;
    world.visible = window.scrollY < h * 1.3;
    labelLayer.style.visibility = world.visible ? 'visible' : 'hidden';
    brain.rotation.set(rotX, rotY, 0);
    world.rotation.set(eTiltX, eTiltY, 0);

    // Labels follow their satellites; dim when they pass behind the brain.
    world.updateMatrixWorld();
    for (const s of sats) {
      s.body.getWorldPosition(v);
      const depth = v.z;
      v.project(camera);
      const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
      s.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(14px, -50%)`;
      s.label.style.opacity = THREE.MathUtils.clamp(0.55 + depth * 0.2, 0.2, 0.95).toFixed(2);
    }

    renderer.render(scene, camera);
    dirty = false;
    schedule();
  }

  function schedule() {
    if (running || document.hidden) return;
    if (reducedMotion && !dirty) return;
    running = true;
    requestAnimationFrame(frame);
  }

  document.addEventListener('visibilitychange', schedule);

  resize();
  return true;
}
