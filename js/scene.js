// Hero scene: a point-cloud brain with orbiting satellites, a starfield and
// shooting stars. Everything is generated in code, so there is no model file.
import * as THREE from '../vendor/three.module.min.js';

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
    let z = d.z * 1.24;
    if (y < 0) y *= 0.7;                                   // flatter underside
    const temporal = Math.exp(-((y + 0.26) ** 2) / 0.05 - ((z - 0.18) ** 2) / 0.35);
    x += Math.sign(x) * 0.1 * temporal;                    // temporal lobes
    y -= 0.07 * temporal;
    const mid = Math.exp(-(x * x) / 0.012);
    if (y > -0.1) y -= 0.17 * mid;                         // fissure between hemispheres
    x += Math.sign(x) * 0.035;

    const ridge = fold(x, y, z);
    if (Math.random() > Math.pow(ridge, 1.6)) continue;     // leave the folds almost empty
    const k = 1 + 0.075 * (ridge - 0.6);
    push(x * k, y * k, z * k, 0.22 + 0.78 * ridge * ridge);
    made++;
  }

  // Cerebellum: tucked under the back, with fine horizontal striations.
  made = 0;
  while (made < 2400) {
    d.randomDirection();
    const x = d.x * 0.6, y = d.y * 0.3 - 0.52, z = d.z * 0.4 - 0.8;
    const stripe = 0.5 + 0.5 * Math.sin(y * 70 + Math.sin(x * 6) * 1.5);
    if (Math.random() > 0.15 + 0.85 * stripe) continue;
    push(x, y, z, 0.25 + 0.6 * stripe);
    made++;
  }

  // Brain stem.
  for (let i = 0; i < 600; i++) {
    const t = Math.random();
    const ang = Math.random() * Math.PI * 2;
    const r = 0.15 - 0.05 * t;
    push(Math.cos(ang) * r, -0.5 - t * 0.7, -0.38 + t * 0.12 + Math.sin(ang) * r, 0.45);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  return geo;
}

// Short lines between nearby surface points, read as neural wiring.
function buildSynapses(brainGeo) {
  const p = brainGeo.getAttribute('position');
  const pick = Array.from({ length: 1100 }, () => Math.floor(Math.random() * CEREBRUM));
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const pts = [];
  for (const i of pick) {
    a.fromBufferAttribute(p, i);
    for (let k = 0; k < 30; k++) {
      b.fromBufferAttribute(p, pick[Math.floor(Math.random() * pick.length)]);
      const dist = a.distanceTo(b);
      if (dist > 0.12 && dist < 0.34) { pts.push(a.x, a.y, a.z, b.x, b.y, b.z); break; }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

const BRAIN_VERT = /* glsl */ `
  attribute float aShade;
  attribute float aSeed;
  uniform float uTime;
  uniform float uScale;
  uniform float uWave;
  uniform vec3 uOrigin;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normalize(position));
    float facing = mix(0.14, 1.0, smoothstep(-0.35, 0.55, n.z));
    float twinkle = 0.78 + 0.22 * sin(uTime * 1.7 + aSeed * 6.2831);
    float wave = exp(-pow((length(position - uOrigin) - uWave) * 5.5, 2.0));
    vAlpha = (aShade * twinkle + wave * 1.1) * facing;
    float size = 0.019 * (0.7 + 0.6 * fract(aSeed * 7.31)) * (1.0 + wave * 1.3);
    gl_PointSize = size * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const BRAIN_FRAG = /* glsl */ `
  varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.08, r) * vAlpha;
    gl_FragColor = vec4(vec3(1.0), a);
  }
`;

export function createScene({ host, canvas, labelLayer, reducedMotion }) {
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
    },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  brain.add(new THREE.Points(brainGeo, brainMat));
  brain.add(new THREE.LineSegments(buildSynapses(brainGeo), new THREE.LineBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending,
  })));

  // Soft halo behind the brain.
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dot, color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending,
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
  let w = 1, h = 1, dirty = true;
  function resize() {
    const r = host.getBoundingClientRect();
    w = Math.max(1, r.width); h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const visH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const visW = visH * camera.aspect;
    if (camera.aspect > 1.15) {
      // Wide: brain sits right of the copy.
      world.scale.setScalar(Math.min(1, (visW * 0.265) / 3.3));
      world.position.set(visW * 0.2, 0.05, 0);
    } else {
      // Tall: brain sits above the copy.
      world.scale.setScalar(Math.min(0.85, (visW * 0.5) / 3.0));
      world.position.set(0, visH * 0.2, 0);
    }
    brainMat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    dirty = true;
    schedule();
  }
  new ResizeObserver(resize).observe(host);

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
  let visible = true, running = false, last = 0, time = 0, waveT = 9;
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
    if (running || !visible || document.hidden) return;
    if (reducedMotion && !dirty) return;
    running = true;
    requestAnimationFrame(frame);
  }

  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; schedule(); }).observe(host);
  document.addEventListener('visibilitychange', schedule);

  resize();
  return true;
}
