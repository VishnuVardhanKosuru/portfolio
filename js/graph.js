// 3D agent graph for the hero. One central "agent" node wired to the seven
// things an agent run touches; the trace panel drives which node is lit.
import * as THREE from '../vendor/three.module.min.js';

const SIGNAL = 0xffb224;
const COOL = 0x8fd0ff;
const EDGE = 0xa4b6ff;

export const NODES = [
  { key: 'plan', label: 'Plan' },
  { key: 'llm', label: 'LLM' },
  { key: 'tools', label: 'Tools' },
  { key: 'apis', label: 'APIs' },
  { key: 'memory', label: 'Memory' },
  { key: 'evals', label: 'Evals' },
  { key: 'deploy', label: 'Deploy' },
];

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function createGraph({ stage, canvas, labelLayer, reducedMotion }) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch {
    stage.classList.add('no-webgl');
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60);
  const rig = new THREE.Group();
  scene.add(rig);

  const glow = glowTexture();
  const R = 2.35;

  // Outer shell: gives the cluster a readable volume as it turns.
  const shell = new THREE.LineSegments(
    new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(R, 1)),
    new THREE.LineBasicMaterial({ color: EDGE, transparent: true, opacity: 0.09 })
  );
  rig.add(shell);

  // Core agent node.
  const core = new THREE.Group();
  core.add(new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.5, 1),
    new THREE.MeshBasicMaterial({ color: 0x16245c })
  ));
  const coreWire = new THREE.LineSegments(
    new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(0.62, 1)),
    new THREE.LineBasicMaterial({ color: SIGNAL, transparent: true, opacity: 0.9 })
  );
  core.add(coreWire);
  const coreGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glow, color: SIGNAL, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  coreGlow.scale.setScalar(3.2);
  core.add(coreGlow);
  rig.add(core);

  // Satellite nodes on a Fibonacci sphere so they never bunch up.
  const nodeGeo = new THREE.SphereGeometry(0.15, 24, 16);
  const nodes = NODES.map((spec, i) => {
    const t = (i + 0.5) / NODES.length;
    const phi = Math.acos(1 - 2 * t);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const pos = new THREE.Vector3(
      R * Math.sin(phi) * Math.cos(theta),
      R * Math.cos(phi) * 0.82,
      R * Math.sin(phi) * Math.sin(theta)
    );

    const mesh = new THREE.Mesh(nodeGeo, new THREE.MeshBasicMaterial({ color: COOL }));
    mesh.position.copy(pos);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glow, color: COOL, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    halo.scale.setScalar(1.1);
    mesh.add(halo);
    rig.add(mesh);

    const edge = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), pos]),
      new THREE.LineBasicMaterial({ color: EDGE, transparent: true, opacity: 0.32 })
    );
    rig.add(edge);

    const label = document.createElement('span');
    label.textContent = spec.label;
    labelLayer.appendChild(label);

    return { ...spec, pos, mesh, halo, edge, label, heat: 0, target: 0 };
  });

  // A ring of faint cross-links between neighbouring nodes.
  const ringPts = [];
  nodes.forEach((n, i) => { ringPts.push(n.pos, nodes[(i + 1) % nodes.length].pos); });
  rig.add(new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(ringPts),
    new THREE.LineBasicMaterial({ color: EDGE, transparent: true, opacity: 0.12 })
  ));

  // Distant points for depth.
  const starPos = new Float32Array(260 * 3);
  for (let i = 0; i < 260; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(4.5 + Math.random() * 6);
    starPos.set([v.x, v.y, v.z], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
    color: EDGE, size: 0.035, transparent: true, opacity: 0.55, sizeAttenuation: true,
  }));
  scene.add(stars);

  // Pulse that travels core -> node when a step fires.
  const pulse = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glow, color: SIGNAL, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  pulse.scale.setScalar(0.7);
  rig.add(pulse);
  let pulseNode = null;
  let pulseT = 1;

  const cSignal = new THREE.Color(SIGNAL);
  const cCool = new THREE.Color(COOL);
  const cEdge = new THREE.Color(EDGE);

  function setActive(key) {
    nodes.forEach((n) => {
      n.target = n.key === key ? 1 : 0;
      n.label.classList.toggle('is-active', n.key === key);
    });
  }

  function fire(key) {
    const n = nodes.find((x) => x.key === key);
    if (!n) return;
    if (reducedMotion) { setActive(key); return; }
    setActive(null);
    pulseNode = n;
    pulseT = 0;
  }

  // Size
  let w = 1, h = 1;
  function resize() {
    const r = stage.getBoundingClientRect();
    w = Math.max(1, r.width); h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep the whole cluster (radius ~2.9 with labels) in frame at any aspect.
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.position.set(0, 0, Math.max(2.9 / t, 3.1 / (t * camera.aspect)));
    camera.updateProjectionMatrix();
    dirty = true;
  }
  new ResizeObserver(resize).observe(stage);

  // Pointer: drag to rotate, hover to tilt.
  let rotY = 0.5, rotX = 0.18, velY = 0, tiltX = 0, tiltY = 0;
  let dragging = false, lastX = 0, lastY = 0;
  stage.addEventListener('pointerdown', (e) => {
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (dragging) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      rotY += dx * 0.008; velY = dx * 0.008;
      rotX = THREE.MathUtils.clamp(rotX + dy * 0.006, -0.9, 0.9);
      lastX = e.clientX; lastY = e.clientY;
      dirty = true;
    } else if (e.pointerType === 'mouse') {
      const r = stage.getBoundingClientRect();
      tiltY = ((e.clientX - r.left) / r.width - 0.5) * 0.35;
      tiltX = ((e.clientY - r.top) / r.height - 0.5) * 0.25;
    }
  });
  const endDrag = () => { dragging = false; };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('pointerleave', () => { tiltX = 0; tiltY = 0; });

  // Loop, paused while the hero is off screen or the tab is hidden.
  let visible = true, running = false, dirty = true, last = 0;
  let easedTiltX = 0, easedTiltY = 0;
  const v = new THREE.Vector3();

  function frame(now) {
    running = false;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;

    if (!reducedMotion) {
      if (!dragging) { rotY += 0.11 * dt + velY; velY *= 0.92; }
      core.rotation.y -= 0.35 * dt;
      core.rotation.x += 0.2 * dt;
      stars.rotation.y += 0.01 * dt;
      easedTiltX += (tiltX - easedTiltX) * 0.06;
      easedTiltY += (tiltY - easedTiltY) * 0.06;
    }
    rig.rotation.set(rotX + easedTiltX, rotY + easedTiltY, 0);

    if (pulseNode) {
      pulseT = Math.min(1, pulseT + dt / 0.55);
      const e = 1 - Math.pow(1 - pulseT, 3);
      pulse.position.copy(pulseNode.pos).multiplyScalar(e);
      pulse.material.opacity = Math.sin(Math.PI * Math.min(1, pulseT * 1.05)) * 0.95;
      if (pulseT >= 1) { setActive(pulseNode.key); pulseNode = null; pulse.material.opacity = 0; }
    }

    rig.updateMatrixWorld();
    for (const n of nodes) {
      n.heat += (n.target - n.heat) * (reducedMotion ? 1 : 0.14);
      n.mesh.material.color.copy(cCool).lerp(cSignal, n.heat);
      n.halo.material.color.copy(n.mesh.material.color);
      n.halo.material.opacity = 0.3 + n.heat * 0.55;
      n.mesh.scale.setScalar(1 + n.heat * 0.7);
      n.edge.material.color.copy(cEdge).lerp(cSignal, n.heat);
      n.edge.material.opacity = 0.32 + n.heat * 0.6;

      v.copy(n.pos).applyMatrix4(rig.matrixWorld);
      const depth = v.z; // camera looks down -z; larger z is nearer
      v.project(camera);
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (-v.y * 0.5 + 0.5) * h;
      n.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -190%)`;
      n.label.style.opacity = n.target ? 1 : THREE.MathUtils.clamp(0.72 + depth * 0.14, 0.35, 1).toFixed(2);
      n.label.style.zIndex = Math.round(depth * 10) + 50;
    }

    renderer.render(scene, camera);
    dirty = false;
    schedule();
  }

  function schedule() {
    if (running || !visible || document.hidden) return;
    if (reducedMotion && !dirty && !nodes.some((n) => Math.abs(n.target - n.heat) > 0.01)) return;
    running = true;
    requestAnimationFrame(frame);
  }

  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; schedule(); }).observe(stage);
  document.addEventListener('visibilitychange', schedule);

  resize();
  schedule();

  return {
    fire,
    setActive(key) { setActive(key); dirty = true; schedule(); },
    poke() { dirty = true; schedule(); },
  };
}
