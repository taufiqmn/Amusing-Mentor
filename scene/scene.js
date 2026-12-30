// Interactive glass objects behind the site. Build with: cd scene && npm install && npm run build
// Each object can be dragged, thrown and tapped. On pages with a .stage they stand in it as doors
// to other pages; elsewhere three of them drift quietly behind the cards.
import { WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, InstancedMesh, Object3D, ShaderMaterial, Color, Vector2, Vector3, Shape, Path, ExtrudeGeometry, SphereGeometry, CylinderGeometry, TorusGeometry, LatheGeometry, CapsuleGeometry, Raycaster } from 'three';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const touch = matchMedia('(pointer: coarse)').matches;
const canvas = document.createElement('canvas');
canvas.id = 'scene'; canvas.setAttribute('aria-hidden', 'true');

let renderer;
try { renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' }); } catch (e) { /* no 3D here: the page works without it */ }
if (renderer) start();

function start() {
  document.body.prepend(canvas);
  let last = 0, busyUntil = 0, raf = 0, slow = 0, frames = 0, skip = false, grab = null, hover = null;
  const scene = new Scene(), camera = new PerspectiveCamera(32, 1, 1, 4000);
  const tint = { a: { value: new Color('#7d78ff') }, b: { value: new Color('#e58bff') }, c: { value: new Color('#59b6ff') }, d: { value: new Color('#ffd08a') }, t: { value: 0 } };

  // Glass without a second render pass: each pixel bends its view ray through the surface and looks
  // up a small studio made of soft light strips. Red, green and blue bend by different amounts.
  const glass = (hue, warm = 0) => new ShaderMaterial({
    transparent: true, uniforms: { uA: tint.a, uB: tint.b, uC: tint.c, uD: tint.d, uHue: { value: hue }, uWarm: { value: warm }, uGlow: { value: 0 }, uFade: { value: 1 }, uMid: { value: new Vector3() } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec3 vO; uniform vec3 uMid;
      void main(){ mat4 m = modelMatrix;
      #ifdef USE_INSTANCING
        m = modelMatrix * instanceMatrix;
      #endif
      vec4 w = m * vec4(position,1.); vW = w.xyz; vO = uMid; vN = normalize(mat3(m) * normal); vV = normalize(w.xyz - cameraPosition); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `precision highp float; varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec3 vO; uniform vec3 uA,uB,uC,uD; uniform float uHue,uWarm,uGlow,uFade;
      vec3 studio(vec3 d){
        vec3 c = mix(uC*.10, uA*.62, smoothstep(-.8,.75,d.y));
        c += uB*.55*smoothstep(.2,1.,dot(d,normalize(vec3(.85,-.25,.1))));
        c += vec3(1.5)*smoothstep(.955,.985,dot(d,normalize(vec3(-.5,.72,.48))));
        c += vec3(.95)*smoothstep(.075,.03,abs(d.x*.5+d.y-.5))*smoothstep(-.1,.5,d.z);
        c += uC*.9*smoothstep(.12,.0,abs(d.y+.5+d.x*.3));
        return c; }
      void main(){
        vec3 n = normalize(vN), v = normalize(vV); if(!gl_FrontFacing) n = -n;
        // Flat faces are given a slight dome, so light travels across them as they turn.
        n = normalize(n + (vW - vO) * .0085);
        float f = pow(1. - clamp(abs(dot(n,v)),0.,1.), 2.2);
        vec3 body = vec3(studio(refract(v,n,1./1.30)).r, studio(refract(v,n,1./1.36)).g, studio(refract(v,n,1./1.43)).b);
        vec3 ink = mix(mix(uA, uHue < .5 ? uC : uB, abs(uHue - .5) * 1.5), uD, uWarm);
        body = body * .62 + ink * (.30 + .34 * smoothstep(-60., 60., vW.y - vO.y));
        vec3 col = mix(body, studio(reflect(v,n)) + .22, clamp(.10 + f*.95,0.,1.)) + uGlow*.2;
        col = max(mix(vec3(dot(col, vec3(.25,.6,.15))), col, 1.55), 0.); col = pow(col, vec3(1.32)) * 1.12;
        gl_FragColor = vec4(col, clamp(.86 + f*.3, 0., 1.) * uFade);
        #include <colorspace_fragment>
      }` });

  /* ---- the objects ---- */
  const soft = { bevelEnabled: true, bevelThickness: 7, bevelSize: 7, bevelSegments: touch ? 5 : 8, curveSegments: touch ? 14 : 24 };
  const slab = (w, h, r, d, o = soft) => { const s = new Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); const g = new ExtrudeGeometry(s, { depth: d, ...o }); g.translate(0, 0, -d / 2); return g; };
  const part = (g, geo, mat, p = [0, 0, 0], r = [0, 0, 0], s) => { const m = new Mesh(geo, mat); m.position.set(...p); m.rotation.set(...r); if (s) m.scale.set(...s); g.add(m); return m; };
  const make = {
    cap(g, m, k) {
      part(g, slab(92, 92, 10, 5), m, [0, 14, 0], [-Math.PI / 2, 0, Math.PI / 4]);
      part(g, new CylinderGeometry(33, 36, 32, 32, 1), k, [0, -10, 0]);
      part(g, new SphereGeometry(6, 16, 12), k, [0, 25, 0]);
      part(g, new CapsuleGeometry(2.6, 40, 4, 8), k, [56, -8, 14]); part(g, new SphereGeometry(7, 14, 10), k, [56, -32, 14]);
      g.rotation.set(.42, -.35, 0);
    },
    book(g, m, k) {
      [-1, 1].forEach((s) => { part(g, slab(54, 78, 8, 7), m, [s * 31, 0, 0], [0, -s * .42, 0]); part(g, slab(44, 66, 5, 5, { ...soft, bevelThickness: 4, bevelSize: 4 }), k, [s * 30, 1, 11], [0, -s * .34, 0]); });
      part(g, new CapsuleGeometry(6, 74, 6, 12), m, [0, 0, -11]);
      g.rotation.set(-.42, .3, .08);
    },
    talk(g, m, k) {
      part(g, slab(98, 66, 28, 14), m, [0, 8, 0]); part(g, new SphereGeometry(11, 20, 14), m, [-30, -36, 2]); part(g, new SphereGeometry(6, 16, 12), m, [-43, -51, 4]);
      [-24, 0, 24].forEach((x) => part(g, new SphereGeometry(7, 18, 14), k, [x, 8, 17]));
      g.rotation.set(.08, -.32, .04);
    },
    pencil(g, m, k) {
      part(g, new CylinderGeometry(15, 15, 82, 6), m, [0, 4, 0]); part(g, new CylinderGeometry(15, 3.5, 26, 6), k, [0, -50, 0]); part(g, new CylinderGeometry(16.5, 16.5, 9, 24), k, [0, 48, 0]); part(g, new CapsuleGeometry(14, 6, 8, 20), m, [0, 60, 0]);
      g.rotation.set(.2, .3, -.62);
    },
    clock(g, m, k) {
      part(g, new TorusGeometry(42, 9, 18, 48), m); part(g, new CylinderGeometry(38, 38, 7, 40), k, [0, 0, -4], [Math.PI / 2, 0, 0]);
      g.userData.hand = part(g, new CapsuleGeometry(3.4, 22, 4, 10).translate(0, 12, 0), m, [0, 0, 8]); g.userData.long = part(g, new CapsuleGeometry(2.6, 30, 4, 10).translate(0, 16, 0), m, [0, 0, 10], [0, 0, -1.9]);
      part(g, new SphereGeometry(5, 14, 10), m, [0, 0, 11]); part(g, new CapsuleGeometry(6, 8, 4, 10), m, [0, 58, 0]);
      g.rotation.set(-.1, .42, .06);
    },
    bulb(g, m, k) {
      const pts = [[0, 50], [16, 47], [30, 37], [36, 20], [33, 2], [22, -14], [15, -26], [14, -32], [0, -32]].map((p) => new Vector2(...p)); part(g, new LatheGeometry(pts, 36), m, [0, 8, 0]);
      [-32, -41, -50].forEach((y, i) => part(g, new TorusGeometry(13 - i, 4, 10, 28), k, [0, y, 0], [Math.PI / 2, 0, 0])); part(g, new SphereGeometry(10, 18, 14), k, [0, 20, 0]);
      g.rotation.set(.1, 0, -.2);
    }
  };
  const names = Object.keys(make), things = names.map((name, i) => {
    const g = new Group(), inner = new Group(), m = glass([.1, .8, .5, .25, .95, .6][i]), k = glass(.5, .78); make[name](inner, m, k); g.add(inner); scene.add(g);
    // x,y are page pixels from the middle of the screen; sx is a spring for squash and size
    return { name, g, inner, mats: [m, k], base: inner.rotation.clone(), x: 0, y: 900, vx: 0, vy: 0, rx: 0, ry: 0, wx: 0, wy: 0, s: 0, vs: 0, seed: i * 1.7, hx: 0, hy: 0, size: 1, on: false, held: false };
  });
  const by = Object.fromEntries(things.map((t) => [t.name, t]));

  // Droplets for small celebrations.
  const N = 46, drops = new InstancedMesh(new SphereGeometry(6, 12, 9), glass(.5, .5), N), dd = [], dummy = new Object3D(); drops.frustumCulled = false; drops.count = 0; scene.add(drops);

  /* ---- size, colours, layout ---- */
  let W = 0, H = 0, dpr = Math.min(devicePixelRatio || 1, touch ? 1.6 : 2);
  function size() { const w = innerWidth, h = canvas.clientHeight || innerHeight; if (w === W && Math.abs(h - H) < 2) return; W = w; H = h; renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); camera.aspect = W / H; camera.position.z = H / 2 / Math.tan(camera.fov * Math.PI / 360); camera.updateProjectionMatrix(); wake(); }
  const palette = { '': ['#4f86ff', '#35c9e8', '#7f9dff', '#ffd95a'], ewu: ['#2fe0bd', '#8ee05c', '#38aaff', '#ffd978'], bracu: ['#ff8f4d', '#ff5f8f', '#b98aff', '#ffe08f'] };
  let want = palette[''].map((c) => new Color(c));
  function colours() { want = (palette[document.body.dataset.campus || ''] || palette['']).map((c) => new Color(c)); wake(); }
  new MutationObserver(colours).observe(document.body, { attributes: true, attributeFilter: ['data-campus'] }); colours();

  let stage = null, doors = [];
  function look() {
    const el = document.querySelector('.stage');
    if (el !== stage) { stage = el; doors = el ? [...el.querySelectorAll('[data-obj]')] : []; if (el && el.classList.contains('one')) things.forEach((t) => { if (t.name === doors[0].dataset.obj) t.wy += .35; }); }
    wake();
  }
  new MutationObserver(look).observe(document.getElementById('app'), { childList: true });
  addEventListener('resize', size); size(); look();
  document.documentElement.classList.add('has-scene');

  function home(t) {
    const d = stage && doors.find((x) => x.dataset.obj === t.name);
    if (d) { const r = d.getBoundingClientRect(); t.hx = r.left + r.width / 2 - W / 2; t.hy = H / 2 - (r.top + (r.height - 26) / 2); t.size = Math.min(r.width / 128, (r.height - 30) / 128); t.on = true; t.dim = 1; t.near = r.bottom > -80 && r.top < H + 80; return; }
    // Away from the stage: three stay as company, near the edges and further back.
    const i = stage ? -1 : ['book', 'bulb', 'talk'].indexOf(t.name);
    if (i < 0) { t.on = false; t.near = t.s > .01; return; }
    const wide = W > 1480; if (!wide) { t.on = false; t.near = t.s > .01; return; }
    const sy = scrollY * (.10 + i * .05), span = H + 320, px = [wide ? -.45 : -.5, wide ? .455 : .49, wide ? -.44 : .5][i] * W, py = [.2, -.05, -.34][i] * H;
    t.hx = px; t.hy = ((py + sy + span / 2) % span + span) % span - span / 2; t.size = wide ? .95 : .72; t.dim = wide ? 1 : .42; t.on = true; t.near = true;
  }

  /* ---- hands ---- */
  const ray = new Raycaster(), ptr = new Vector2(9, 9), mouse = { x: 0, y: 0, moved: false };
  const at = (e) => { ptr.set(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2); ray.setFromCamera(ptr, camera); const h = ray.intersectObjects(things.filter((t) => t.on && t.s > .2).map((t) => t.g), true)[0]; return h ? things.find((t) => { let o = h.object; while (o) { if (o === t.g) return true; o = o.parent; } return false; }) : null; };
  const free = (el) => el.closest('.stage') || !el.closest('a,button,input,select,textarea,summary,label,.card,.cc,.feed,.hero,.pitch,.money,.bar,#bottomBar,#sidenav,.modal-bg,.notif-panel,#helper,#helperBtn');
  addEventListener('pointerdown', (e) => {
    if (e.button || !(e.target instanceof Element) || !free(e.target)) return;
    const d = e.target.closest('[data-obj]'), t = d ? by[d.dataset.obj] : at(e); if (!t) return;
    grab = { t, id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, d, far: 0, ox: t.x - (e.clientX - W / 2), oy: t.y - (H / 2 - e.clientY) }; t.held = true; t.vs -= 2.2; wake();
    if (!d) e.preventDefault();
  });
  addEventListener('pointermove', (e) => {
    mouse.x = e.clientX / W - .5; mouse.y = e.clientY / H - .5;
    if (grab && e.pointerId === grab.id) {
      const dx = e.clientX - grab.x, dy = e.clientY - grab.y; grab.x = e.clientX; grab.y = e.clientY; grab.far = Math.max(grab.far, Math.hypot(e.clientX - grab.x0, e.clientY - grab.y0));
      grab.t.wy += dx * .006; grab.t.wx += dy * .006;
    } else if (!touch && e.target instanceof Element) { const d = e.target.closest('[data-obj]'), n = d ? by[d.dataset.obj] : free(e.target) ? at(e) : null; if (n !== hover) { if (n) n.vs += 1.4; hover = n; document.documentElement.classList.toggle('can-grab', !!n); } }
    wake();
  }, { passive: true });
  let dragged = 0;
  const drop = (e) => { if (!grab || e.pointerId !== grab.id) return; const t = grab.t; t.held = false; if (grab.far > 8) dragged = performance.now(); else if (!grab.d) { t.vs += 5; t.wy += .3; burst(t.x + W / 2, H / 2 - t.y, 7); } else t.vs += 5; grab = null; wake(); };
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  // Letting go after a drag must not open the page under the finger.
  addEventListener('click', (e) => { if (performance.now() - dragged < 300 && e.target instanceof Element && e.target.closest('[data-obj]')) { e.preventDefault(); e.stopPropagation(); } }, true);
  addEventListener('dragstart', (e) => { if (e.target instanceof Element && e.target.closest('[data-obj]')) e.preventDefault(); });
  let lastY = scrollY; addEventListener('scroll', () => { const d = scrollY - lastY; lastY = scrollY; things.forEach((t, i) => { if (t.on) t.wx += Math.max(-60, Math.min(60, d)) * .0009 * (i % 2 ? 1 : -1); }); wake(); }, { passive: true });

  function burst(px, py, n = 24) {
    if (calm.matches) return;
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 160 + Math.random() * 420; dd.push({ x: px - W / 2, y: H / 2 - py, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 220, s: .5 + Math.random() * 1.1, life: 1 }); }
    while (dd.length > N) dd.shift(); wake();
  }

  /* ---- the loop: sleeps when nothing moves or the tab is hidden ---- */
  function wake() { busyUntil = performance.now() + 2500; if (!raf && !document.hidden) { last = 0; raf = requestAnimationFrame(tick); } }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else wake(); });
  function tick(now) {
    raf = 0; const idle = now > busyUntil;
    // Idle drift runs at half speed on phones, to spare the battery.
    if (idle && touch && (skip = !skip)) { raf = requestAnimationFrame(tick); return; }
    const raw = last ? now - last : 16; last = now; const dt = Math.min(raw, 140) / 1000, steps = Math.ceil(dt / .017), sd = dt / steps; tint.t.value += dt;
    if (!idle && raw < 200 && ++frames < 400) { slow += raw > 30 ? 1 : 0; if (frames % 60 === 0) { if (slow > 30 && dpr > .8) { dpr = Math.max(.8, dpr * .75); W = 0; size(); } slow = 0; } }
    [tint.a, tint.b, tint.c, tint.d].forEach((u, i) => u.value.lerp(want[i], Math.min(1, dt * 3)));
    let shown = 0;
    for (const t of things) {
      home(t);
      const still = calm.matches, bob = still ? 0 : Math.sin(tint.t.value * .9 + t.seed) * 5;
      let gx = t.hx + (still ? 0 : mouse.x * 14), gy = t.hy + bob - (still ? 0 : mouse.y * 10), k = 70, c = 9.5;
      if (t.held && grab) { gx = grab.x - W / 2 + grab.ox; gy = H / 2 - grab.y + grab.oy; k = 420; c = 30; }
      if (t.on && t.s < .01 && !t.held) { t.x = gx; t.y = gy - 46; t.vx = t.vy = 0; t.py = t.hy; }
      if (still && !t.held) { t.x = gx; t.y = gy; t.vx = t.vy = 0; }
      else { // moving with the page must not look like lag, so scrolling shifts the object at once
        if (stage && t.on && !t.held && t.py !== undefined) t.y += t.hy - t.py;
        t.py = t.hy; for (let i = 0; i < steps; i++) { t.vx += ((gx - t.x) * k - t.vx * c) * sd; t.vy += ((gy - t.y) * k - t.vy * c) * sd; t.x += t.vx * sd; t.y += t.vy * sd; }
      }
      const to = t.on ? 1 : 0; for (let i = 0; i < steps; i++) { t.vs += ((to * (t === hover || t.held ? 1.12 : 1) - t.s) * 190 - t.vs * 14) * sd; t.s = Math.max(0, t.s + t.vs * sd); } if (still) t.s = to;
      t.wx *= Math.pow(.08, dt); t.wy *= Math.pow(.08, dt); t.rx += t.wx * dt * 9; t.ry += t.wy * dt * 9; t.rx *= Math.pow(.25, dt); t.ry *= Math.pow(.35, dt);
      t.g.visible = t.near && t.s > .01; if (!t.g.visible) continue; shown++;
      t.g.position.set(t.x, t.y, stage ? 0 : -120); const z = t.s * t.size, q = Math.max(-.16, Math.min(.16, t.vs * .03)); t.g.scale.set(z * (1 - q), z * (1 + q), z);
      t.inner.rotation.set(t.base.x + t.rx + (still ? 0 : mouse.y * .3) - t.vy * .0006, t.base.y + t.ry + (still ? 0 : mouse.x * .5 + Math.sin(tint.t.value * .5 + t.seed) * .16) + t.vx * .0006, t.base.z);
      t.mats.forEach((m) => { m.uniforms.uMid.value.copy(t.g.position); m.uniforms.uFade.value += ((t.held || t === hover ? 1 : t.dim || 1) - m.uniforms.uFade.value) * Math.min(1, dt * 6); const g = m.uniforms.uGlow; g.value += ((t === hover || t.held ? 1 : 0) - g.value) * Math.min(1, dt * 8); });
      if (t.inner.userData.hand && !still) { t.inner.userData.hand.rotation.z = -tint.t.value * .12; t.inner.userData.long.rotation.z = -1.9 - tint.t.value * .9; }
    }
    for (let i = dd.length - 1; i >= 0; i--) { const p = dd[i]; p.vy -= 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt * .85; if (p.life <= 0) dd.splice(i, 1); }
    drops.count = dd.length; dd.forEach((p, i) => { dummy.position.set(p.x, p.y, 40); dummy.scale.setScalar(p.s * Math.min(1, p.life * 2.5)); dummy.updateMatrix(); drops.setMatrixAt(i, dummy.matrix); }); if (dd.length) drops.instanceMatrix.needsUpdate = true;
    renderer.render(scene, camera);
    if (!document.hidden && !(calm.matches && idle) && (shown || dd.length || !idle)) raf = requestAnimationFrame(tick);
  }
  canvas.addEventListener('webglcontextlost', () => { cancelAnimationFrame(raf); canvas.remove(); document.documentElement.classList.remove('has-scene'); });
  window.AMScene = { burst, poke(name) { const t = by[name]; if (t) { t.vs += 6; t.wy += .5; wake(); } }, info: () => ({ dpr, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, things: things.map((t) => [t.name, Math.round(t.x + W / 2), Math.round(H / 2 - t.y), +t.s.toFixed(2)]) }) };
  wake();
}
