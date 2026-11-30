import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* =========================================================
   Moving-company landing – scroll-driven Three.js scene
   Timeline value `t` (0 → ~4.6) is derived from scroll:
     0     hero – truck rolls in and parks, doors open
     0.2–1.4  boxes fly from the sidewalk into the truck
     1.45–1.75 doors close
     1.8–3.5  truck drives down the street
     3.5–4    arrives at the new house, camera cranes up
   ========================================================= */

const canvas = document.getElementById('scene');
const loaderEl = document.getElementById('loader');
const root = document.documentElement;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobile = matchMedia('(max-width: 720px), (pointer: coarse)').matches;

// ---------- helpers ----------
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const x = clamp((v - a) / (b - a)); return x * x * (3 - 2 * x); };
const easeInOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
const easeInOutSine = (x) => -(Math.cos(Math.PI * x) - 1) / 2;
let seed = 1337;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

try {
  main();
} catch (err) {
  console.error(err);
  root.classList.add('no-webgl');
  loaderEl.classList.add('done');
}

function main() {
  // ---------- constants ----------
  const D = 250;                 // distance the truck drives
  const LANE_X = 2.5;            // truck lane
  const ROAD_START = 70;
  const ROAD_END = -(D + 90);
  const ROAD_LEN = ROAD_START - ROAD_END;
  const ROAD_MID = (ROAD_START + ROAD_END) / 2;
  const BOX = 0.78;

  // ---------- renderer / scene / camera ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const HORIZON = new THREE.Color('#ffbf86');
  scene.fog = new THREE.Fog(HORIZON, 40, isMobile ? 150 : 190);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1200);

  // ---------- sky dome ----------
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(600, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color('#2a3566') },
        mid: { value: new THREE.Color('#d8746c') },
        bottom: { value: HORIZON.clone() },
        sunDir: { value: new THREE.Vector3(-0.45, 0.1, -1).normalize() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vDir = wp.xyz - cameraPosition;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 top, mid, bottom, sunDir;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(bottom, mid, smoothstep(0.0, 0.2, h));
          col = mix(col, top, smoothstep(0.2, 0.7, h));
          float s = max(dot(d, normalize(sunDir)), 0.0);
          col += vec3(1.0, 0.72, 0.42) * (pow(s, 600.0) * 4.0 + pow(s, 14.0) * 0.45);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  sky.renderOrder = -1;
  scene.add(sky);

  // ---------- lights ----------
  scene.add(new THREE.HemisphereLight('#ffe2c4', '#4a3b52', 0.9));
  const sun = new THREE.DirectionalLight('#ffc48c', 2.7);
  const SUN_OFFSET = new THREE.Vector3(-18, 26, -22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 90 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight('#9fb8ff', 0.75);
  fill.position.set(20, 12, 30);
  scene.add(fill);

  // ---------- canvas textures ----------
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    draw(ctx, w, h);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, maxAniso);
    tex.userData.redraw = () => { ctx.clearRect(0, 0, w, h); draw(ctx, w, h); tex.needsUpdate = true; };
    return tex;
  }

  const drawCardboard = (fragile) => (ctx, w, h) => {
    let s = fragile ? 99 : 42;
    const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    ctx.fillStyle = '#c69152';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = r() < 0.5 ? `rgba(95,58,22,${0.04 + r() * 0.08})` : `rgba(240,200,145,${0.04 + r() * 0.08})`;
      ctx.fillRect(r() * w, r() * h, 1 + r() * 4, 1);
    }
    const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(70,35,8,0.35)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // packing tape
    ctx.fillStyle = 'rgba(224,188,132,0.95)';
    ctx.fillRect(w * 0.41, 0, w * 0.18, h);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(w * 0.43, 0, w * 0.035, h);
    if (fragile) {
      ctx.fillStyle = '#b3261e';
      ctx.font = '900 46px Heebo, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.direction = 'rtl';
      ctx.fillText('שביר', w * 0.2, h * 0.84);
      ctx.strokeStyle = '#b3261e';
      ctx.lineWidth = 5;
      ctx.beginPath(); // wine glass icon
      ctx.moveTo(w * 0.74, h * 0.62); ctx.lineTo(w * 0.86, h * 0.62);
      ctx.quadraticCurveTo(w * 0.86, h * 0.76, w * 0.8, h * 0.77);
      ctx.quadraticCurveTo(w * 0.74, h * 0.76, w * 0.74, h * 0.62);
      ctx.moveTo(w * 0.8, h * 0.77); ctx.lineTo(w * 0.8, h * 0.88);
      ctx.moveTo(w * 0.75, h * 0.88); ctx.lineTo(w * 0.85, h * 0.88);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(45,22,6,0.6)';
      for (const ax of [0.14, 0.26]) {
        ctx.beginPath();
        ctx.moveTo(w * ax, h * 0.1); ctx.lineTo(w * (ax + 0.05), h * 0.18); ctx.lineTo(w * (ax + 0.02), h * 0.18);
        ctx.lineTo(w * (ax + 0.02), h * 0.3); ctx.lineTo(w * (ax - 0.02), h * 0.3); ctx.lineTo(w * (ax - 0.02), h * 0.18);
        ctx.lineTo(w * (ax - 0.05), h * 0.18); ctx.closePath(); ctx.fill();
      }
    }
  };

  function drawTruckSide(ctx, w, h) {
    ctx.fillStyle = '#f7f4ef';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ff6b1a';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.64);
    ctx.bezierCurveTo(w * 0.35, h * 0.5, w * 0.62, h * 0.95, w, h * 0.6);
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffa24a';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.56);
    ctx.bezierCurveTo(w * 0.35, h * 0.42, w * 0.62, h * 0.87, w, h * 0.52);
    ctx.lineTo(w, h * 0.57);
    ctx.bezierCurveTo(w * 0.62, h * 0.92, w * 0.35, h * 0.47, 0, h * 0.61);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#0e1a2b';
    ctx.fillRect(0, h * 0.94, w, h * 0.06);
    ctx.textAlign = 'center';
    ctx.direction = 'rtl';
    ctx.fillStyle = '#0e1a2b';
    ctx.font = '900 132px Heebo, Arial, sans-serif';
    ctx.fillText('אולג הובלות', w / 2, h * 0.3);
    ctx.fillStyle = '#4a5568';
    ctx.font = '500 44px Heebo, Arial, sans-serif';
    ctx.fillText('הובלת דירות ומשרדים · אריזה · אחסון', w / 2, h * 0.43);
    ctx.direction = 'ltr';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 54px Heebo, Arial, sans-serif';
    ctx.fillText('052-851-2977', w / 2, h * 0.86);
  }

  const sideTex = canvasTex(1024, 582, drawTruckSide);
  const boxTex = canvasTex(256, 256, drawCardboard(false));
  const fragileTex = canvasTex(256, 256, drawCardboard(true));
  // Redraw once the Hebrew web-font is ready so the canvas text uses it.
  if (document.fonts && document.fonts.load) {
    Promise.all([document.fonts.load('900 132px Heebo'), document.fonts.load('500 44px Heebo')])
      .then(() => { sideTex.userData.redraw(); fragileTex.userData.redraw(); })
      .catch(() => {});
  }

  // ---------- materials ----------
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    white: std({ color: '#f4f1ec', roughness: 0.42, metalness: 0.05 }),
    orange: std({ color: '#ff6b1a', roughness: 0.35, metalness: 0.15 }),
    dark: std({ color: '#1c2129', roughness: 0.7 }),
    grille: std({ color: '#2b313b', roughness: 0.4, metalness: 0.6 }),
    glass: std({ color: '#141c28', roughness: 0.05, metalness: 0.9, envMapIntensity: 1.6 }),
    tire: std({ color: '#131518', roughness: 0.92 }),
    hub: std({ color: '#d4d7dc', roughness: 0.25, metalness: 0.85 }),
    ply: std({ color: '#d9c29b', roughness: 0.9 }),
    head: std({ color: '#000000', emissive: '#fff4d6', emissiveIntensity: 3 }),
    tail: std({ color: '#300000', emissive: '#ff2a1a', emissiveIntensity: 2 }),
    side: std({ map: sideTex, roughness: 0.4, metalness: 0.05 }),
    box: std({ map: boxTex, roughness: 0.95 }),
    fragile: std({ map: fragileTex, roughness: 0.95 }),
  };

  function mesh(geo, mat, x = 0, y = 0, z = 0, parent) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  }
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const RB = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 3, r);

  // =========================================================
  //  TRUCK  (faces -z, rear doors at +z)
  // =========================================================
  const truck = new THREE.Group();
  const body = new THREE.Group();
  truck.add(body);
  truck.position.set(LANE_X, 0, 0);
  scene.add(truck);

  // chassis & cargo box
  mesh(B(2.1, 0.3, 6.7), M.dark, 0, 0.78, 0.05, body);
  mesh(B(2.3, 0.14, 4.4), M.ply, 0, 1.0, 1.15, body);
  mesh(B(0.08, 2.5, 4.4), [M.side, M.ply, M.white, M.white, M.white, M.white], 1.11, 2.32, 1.15, body);
  mesh(B(0.08, 2.5, 4.4), [M.ply, M.side, M.white, M.white, M.white, M.white], -1.11, 2.32, 1.15, body);
  mesh(RB(2.32, 0.12, 4.44, 0.05), M.white, 0, 3.6, 1.15, body);
  mesh(B(2.3, 2.5, 0.1), M.white, 0, 2.32, -1.0, body);
  // rear frame
  for (const sx of [-1, 1]) mesh(B(0.1, 2.62, 0.12), M.dark, sx * 1.12, 2.32, 3.37, body);
  mesh(B(2.34, 0.12, 0.14), M.dark, 0, 3.62, 3.37, body);
  mesh(B(2.3, 0.2, 0.3), M.dark, 0, 0.92, 3.47, body);
  for (const sx of [-1, 1]) mesh(B(0.26, 0.16, 0.06), M.tail, sx * 0.9, 0.95, 3.63, body);

  // rear doors (pivot groups so they swing open)
  function makeDoor(sx) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 1.1, 2.32, 3.43);
    body.add(pivot);
    mesh(B(1.1, 2.46, 0.06), M.white, -sx * 0.55, 0, 0, pivot);
    mesh(B(1.1, 0.16, 0.07), M.orange, -sx * 0.55, -0.75, 0, pivot);
    mesh(B(1.1, 0.06, 0.07), M.orange, -sx * 0.55, -0.55, 0, pivot);
    mesh(B(0.05, 0.6, 0.06), M.grille, -sx * 0.98, 0, 0.05, pivot);
    return pivot;
  }
  const doorR = makeDoor(1);
  const doorL = makeDoor(-1);

  // cab
  mesh(RB(2.3, 1.85, 2.0, 0.2), M.orange, 0, 1.95, -2.25, body);
  mesh(RB(2.2, 0.5, 1.25, 0.16), M.orange, 0, 3.1, -1.62, body).rotation.x = -0.32;
  mesh(RB(2.36, 0.5, 0.42, 0.08), M.dark, 0, 0.95, -3.22, body);
  mesh(B(2.0, 0.82, 0.06), M.glass, 0, 2.32, -3.26, body);
  for (const sx of [-1, 1]) {
    mesh(B(0.06, 0.7, 1.1), M.glass, sx * 1.16, 2.32, -2.35, body);
    mesh(B(0.38, 0.2, 0.06), M.head, sx * 0.8, 1.48, -3.27, body);
    mesh(B(0.07, 0.36, 0.2), M.dark, sx * 1.36, 2.25, -3.0, body);
    mesh(B(0.2, 0.05, 0.05), M.dark, sx * 1.24, 2.25, -3.0, body);
  }
  mesh(B(1.3, 0.34, 0.05), M.grille, 0, 1.48, -3.27, body);
  mesh(B(2.32, 0.08, 1.9), M.dark, 0, 1.06, -2.25, body);

  // wheels (not part of the bouncing body)
  const wheels = [];
  const tireGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.42, 28).rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.44, 16).rotateZ(Math.PI / 2);
  for (const z of [-2.35, 1.55, 2.62]) {
    for (const sx of [-1, 1]) {
      const w = new THREE.Group();
      w.position.set(sx * 1.02, 0.5, z);
      mesh(tireGeo, M.tire, 0, 0, 0, w);
      mesh(hubGeo, M.hub, 0, 0, 0, w);
      mesh(B(0.46, 0.4, 0.045), M.grille, 0, 0, 0, w);
      mesh(B(0.46, 0.045, 0.4), M.grille, 0, 0, 0, w);
      truck.add(w);
      wheels.push(w);
    }
  }

  // headlight beam (desktop only – it is the priciest light)
  if (!isMobile) {
    const beam = new THREE.SpotLight('#fff1d0', 40, 34, 0.5, 0.65, 1.4);
    beam.position.set(0, 1.5, -3.4);
    beam.target.position.set(0, 0, -18);
    truck.add(beam, beam.target);
  }

  // =========================================================
  //  BOXES – 16 cartons that fly from the sidewalk into the truck
  // =========================================================
  const boxGeo = RB(BOX, BOX, BOX, 0.05);
  const stack = [];
  for (let layer = 1; layer >= 0; layer--) {
    for (let c = 0; c < 4; c++) {
      for (const sx of [5.7, 6.55]) {
        stack.push(new THREE.Vector3(sx + (rand() - 0.5) * 0.08, 0.2 + BOX / 2 + layer * BOX, 4.8 + c * 0.85 + (rand() - 0.5) * 0.08));
      }
    }
  }
  const boxes = stack.map((start, k) => {
    const row = Math.floor(k / 4);
    const idx = k % 4;
    const slot = new THREE.Vector3(idx % 2 ? 0.52 : -0.52, 1.07 + BOX / 2 + (idx < 2 ? 0 : BOX), -0.5 + row * 0.82);
    const m = mesh(boxGeo, k % 5 === 2 ? M.fragile : M.box, start.x, start.y, start.z, scene);
    const startRot = new THREE.Euler(0, (rand() - 0.5) * 0.35, 0);
    m.rotation.copy(startRot);
    return {
      m, start, slot, startRot,
      spin: new THREE.Vector3((rand() - 0.5) * 2.4, (rand() - 0.5) * 3, (rand() - 0.5) * 2.4),
      t0: 0.22 + k * 0.06,
    };
  });
  const BOX_DUR = 0.3;

  // =========================================================
  //  WORLD – ground, road, buildings, trees, lights, house
  // =========================================================
  const flat = (w, d) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
  const ground = mesh(flat(700, ROAD_LEN + 400), std({ color: '#9b8f72', roughness: 1 }), 0, 0, ROAD_MID, scene);
  ground.castShadow = false;
  mesh(flat(10, ROAD_LEN), std({ color: '#2b2f37', roughness: 0.92 }), 0, 0.02, ROAD_MID, scene).castShadow = false;
  const lineMat = std({ color: '#efe9de', roughness: 0.8 });
  for (const sx of [-1, 1]) {
    mesh(flat(0.14, ROAD_LEN), lineMat, sx * 4.55, 0.03, ROAD_MID, scene).castShadow = false;
    mesh(B(3, 0.2, ROAD_LEN), std({ color: '#c9beb0', roughness: 0.95 }), sx * 6.5, 0.1, ROAD_MID, scene);
    mesh(B(0.22, 0.26, ROAD_LEN), std({ color: '#8f8679', roughness: 0.9 }), sx * 5.0, 0.13, ROAD_MID, scene);
    mesh(flat(2.6, ROAD_LEN), std({ color: '#7f8f55', roughness: 1 }), sx * 9.3, 0.015, ROAD_MID, scene).castShadow = false;
  }
  // lane dashes
  const dashCount = Math.floor(ROAD_LEN / 6);
  const dashes = new THREE.InstancedMesh(flat(0.18, 2.4), lineMat, dashCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < dashCount; i++) {
    dummy.position.set(0, 0.03, ROAD_START - i * 6);
    dummy.updateMatrix();
    dashes.setMatrixAt(i, dummy.matrix);
  }
  dashes.receiveShadow = true;
  scene.add(dashes);

  // buildings – one instanced mesh, windows drawn procedurally in the shader
  const bData = [];
  for (const side of [-1, 1]) {
    let z = ROAD_START;
    while (z > ROAD_END) {
      const wz = 5 + rand() * 5;
      const zc = z - wz / 2;
      z -= wz + 0.6 + rand() * 1.6;
      if (side === 1 && zc > -8 && zc < 28) continue;           // plaza where the boxes wait
      if (side === 1 && Math.abs(zc + D) < 15) continue;        // lot for the new house
      const dx = 6 + rand() * 7;
      const h = 5 + rand() * 6 + (rand() < 0.3 ? rand() * 22 : 0);
      bData.push({ x: side * (10.8 + rand() * 1.2 + dx / 2), z: zc, w: dx, h, d: wz });
    }
  }
  const bGeo = B(1, 1, 1).translate(0, 0.5, 0);
  const bMat = std({ roughness: 0.85 });
  bMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBW;\nvarying vec3 vBN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 bw = vec4(transformed, 1.0);
        vec3 bn = objectNormal;
        #ifdef USE_INSTANCING
          bw = instanceMatrix * bw;
          bn = mat3(instanceMatrix) * bn;
        #endif
        vBW = (modelMatrix * bw).xyz;
        vBN = normalize(mat3(modelMatrix) * bn);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBW;\nvarying vec3 vBN;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float bSide = 1.0 - step(0.5, abs(vBN.y));
        bool bFaceX = abs(vBN.x) > 0.5;
        float bH = bFaceX ? vBW.z : vBW.x;
        float bO = bFaceX ? vBW.x : vBW.z;
        vec2 bC = vec2(bH / 2.3, (vBW.y - 0.4) / 3.1);
        vec2 bF = fract(bC);
        float bWin = step(0.24, bF.x) * step(bF.x, 0.76) * step(0.3, bF.y) * step(bF.y, 0.82) * bSide * step(1.0, bC.y);
        float bR = fract(sin(dot(floor(bC) + floor(bO) * vec2(1.73, 3.17), vec2(12.9898, 78.233))) * 43758.5453);
        float bLit = bWin * step(0.6, bR);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.12, 0.16), bWin * 0.85);
        diffuseColor.rgb *= mix(0.82, 1.0, step(0.5, vBN.y));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.66, 0.34) * bLit * 1.5;`);
  };
  const buildings = new THREE.InstancedMesh(bGeo, bMat, bData.length);
  const palette = ['#efe0cc', '#dcbf9f', '#cf9672', '#a9b7c2', '#e6cba2', '#bfa9c9', '#f3e8d8', '#c7a58a'].map((c) => new THREE.Color(c));
  bData.forEach((b, i) => {
    dummy.position.set(b.x, 0, b.z);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.updateMatrix();
    buildings.setMatrixAt(i, dummy.matrix);
    buildings.setColorAt(i, palette[Math.floor(rand() * palette.length)]);
  });
  buildings.castShadow = true;
  buildings.receiveShadow = true;
  scene.add(buildings);
  dummy.scale.set(1, 1, 1);

  // trees
  const treeSpots = [];
  for (const side of [-1, 1]) {
    for (let z = ROAD_START; z > ROAD_END; z -= 7 + rand() * 5) {
      if (side === 1 && Math.abs(z + D) < 11) continue;
      treeSpots.push({ x: side * (9.3 + (rand() - 0.5) * 0.6), z, s: 0.8 + rand() * 0.5 });
    }
  }
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.17, 1.7, 6).translate(0, 0.85, 0), std({ color: '#5b4033', roughness: 1 }), treeSpots.length);
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.2, 0).translate(0, 2.5, 0), std({ roughness: 0.9, flatShading: true }), treeSpots.length);
  const greens = ['#6f8f4a', '#5c7d3e', '#88a157', '#a3a04c', '#7a9a5a'].map((c) => new THREE.Color(c));
  treeSpots.forEach((t, i) => {
    dummy.position.set(t.x, 0, t.z);
    dummy.scale.setScalar(t.s);
    dummy.rotation.y = rand() * Math.PI;
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    crowns.setMatrixAt(i, dummy.matrix);
    crowns.setColorAt(i, greens[Math.floor(rand() * greens.length)]);
  });
  for (const im of [trunks, crowns]) { im.castShadow = true; im.receiveShadow = true; scene.add(im); }
  dummy.scale.set(1, 1, 1);
  dummy.rotation.set(0, 0, 0);

  // street lights
  const lampSpots = [];
  for (let z = ROAD_START - 8, i = 0; z > ROAD_END; z -= 22, i++) lampSpots.push({ side: i % 2 ? 1 : -1, z });
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.09, 5, 8).translate(0, 2.5, 0), M.dark, lampSpots.length);
  const arms = new THREE.InstancedMesh(B(1.2, 0.08, 0.08), M.dark, lampSpots.length);
  const heads = new THREE.InstancedMesh(B(0.55, 0.1, 0.26), std({ color: '#222', emissive: '#ffd59a', emissiveIntensity: 2.2 }), lampSpots.length);
  lampSpots.forEach((l, i) => {
    const x = l.side * 5.4;
    dummy.position.set(x, 0, l.z); dummy.updateMatrix(); poles.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x - l.side * 0.55, 5, l.z); dummy.updateMatrix(); arms.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x - l.side * 1.05, 4.92, l.z); dummy.updateMatrix(); heads.setMatrixAt(i, dummy.matrix);
  });
  for (const im of [poles, arms, heads]) { im.castShadow = true; scene.add(im); }

  // destination house
  const house = new THREE.Group();
  house.position.set(13.6, 0, -D);
  scene.add(house);
  mesh(B(9, 5, 8), std({ color: '#f1e3cf', roughness: 0.85 }), 0, 2.5, 0, house);
  const roof = mesh(new THREE.ConeGeometry(6.9, 3.2, 4).rotateY(Math.PI / 4), std({ color: '#c4553a', roughness: 0.7, flatShading: true }), 0, 6.6, 0, house);
  roof.scale.set(1.02, 1, 0.9);
  mesh(B(0.12, 2.3, 1.3), std({ color: '#0e1a2b', roughness: 0.5 }), -4.52, 1.15, 0, house);
  const winMat = std({ color: '#000', emissive: '#ffcf8a', emissiveIntensity: 1.6 });
  for (const wz of [-2.6, 2.6]) {
    mesh(B(0.1, 1.2, 1.4), winMat, -4.52, 1.7, wz, house);
    mesh(B(0.1, 1.0, 1.2), winMat, -4.52, 3.9, wz, house);
  }
  mesh(flat(1.6, 1.6), std({ color: '#d8cfc2' }), -5.4, 0.03, 0, house).castShadow = false;
  // welcome balloons
  const balloons = [];
  ['#ff6b1a', '#f7f4ef', '#2a3f66'].forEach((c, i) => {
    const bl = mesh(new THREE.SphereGeometry(0.32, 20, 14), std({ color: c, roughness: 0.25 }), -5.0 + i * 0.25, 3.3 + i * 0.25, 1.1 + i * 0.32, house);
    bl.scale.y = 1.18;
    const string = mesh(new THREE.CylinderGeometry(0.008, 0.008, 2.2, 4), M.dark, 0, -1.4, 0, bl);
    string.castShadow = false;
    balloons.push({ m: bl, y: bl.position.y, ph: i * 1.7 });
  });

  // =========================================================
  //  SCROLL → TIMELINE
  // =========================================================
  const steps = [...document.querySelectorAll('[data-step]')];
  let tops = [];
  let maxScroll = 1;
  function measure() {
    tops = steps.map((el) => el.getBoundingClientRect().top + window.scrollY);
    maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  }
  function scrollT() {
    const y = window.scrollY;
    const n = steps.length;
    for (let i = 0; i < n - 1; i++) {
      if (y < tops[i + 1]) return i + clamp((y - tops[i]) / (tops[i + 1] - tops[i]));
    }
    const last = tops[n - 1];
    return n - 1 + clamp((y - last) / Math.max(1, maxScroll - last)) * 0.6;
  }

  // camera keyframes, relative to the truck's (parked/driving) anchor
  // p = camera offset, l = look-at offset, fx = horizontal framing shift (desktop)
  const KEYS = [
    { t: 0.0, p: [-9.6, 3.0, -10.2], l: [0.2, 1.6, 0.8], fx: 0.2 },
    { t: 0.55, p: [5.8, 4.0, 11.5], l: [1.4, 1.5, 3.6], fx: 0.17 },
    { t: 1.0, p: [3.4, 5.0, 10.8], l: [0.8, 1.7, 2.8], fx: 0.17 },
    { t: 1.5, p: [-2.4, 3.4, 10.6], l: [0, 1.8, 1.6], fx: 0.12 },
    { t: 2.0, p: [-9.5, 2.8, 8.0], pp: [-4.5, 3.0, 10], l: [0, 1.5, -2.5], fx: -0.15 },
    { t: 2.5, p: [-9.8, 1.5, -3.2], pp: [-4.5, 2.2, -8.5], l: [0, 1.6, -0.2], fx: -0.17 },
    { t: 3.0, p: [-2.8, 1.1, -13.5], l: [0, 1.7, 0], fx: -0.17 },
    { t: 3.5, p: [-10, 6.0, -7], l: [2, 1.2, -1.5], fx: 0 },
    { t: 4.0, p: [-7, 17, 8], l: [3.5, 0, -3], fx: 0 },
    { t: 4.6, p: [-6, 21, 11], l: [3.5, 0, -3], fx: 0 },
  ];
  // pp = portrait (phone) camera offset; side-on shots become 3/4 shots so the truck fits
  KEYS.forEach((k) => { k.pp = k.pp || k.p; });
  const cr = (p0, p1, p2, p3, u) => {
    const u2 = u * u, u3 = u2 * u;
    return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
  };
  function sample(t, prop) {
    const n = KEYS.length;
    if (t <= KEYS[0].t) return [].concat(KEYS[0][prop]);
    if (t >= KEYS[n - 1].t) return [].concat(KEYS[n - 1][prop]);
    let i = 0;
    while (t >= KEYS[i + 1].t) i++;
    const u = (t - KEYS[i].t) / (KEYS[i + 1].t - KEYS[i].t);
    const k0 = KEYS[Math.max(0, i - 1)][prop], k1 = KEYS[i][prop], k2 = KEYS[i + 1][prop], k3 = KEYS[Math.min(n - 1, i + 2)][prop];
    if (typeof k1 === 'number') return [cr(k0, k1, k2, k3, u)];
    return k1.map((_, j) => cr(k0[j], k1[j], k2[j], k3[j], u));
  }

  // ---------- resize ----------
  let W = 1, H = 1, portrait = false;
  function resize() {
    W = canvas.clientWidth || window.innerWidth;
    H = canvas.clientHeight || window.innerHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    portrait = camera.aspect < 0.85;
    camera.fov = portrait ? 64 : 42;
    camera.updateProjectionMatrix();
    measure();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('load', measure);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
  resize();

  // ---------- pointer parallax (desktop) ----------
  let px = 0, py = 0, pxS = 0, pyS = 0;
  if (!isMobile && !reduceMotion) {
    window.addEventListener('pointermove', (e) => {
      px = e.clientX / window.innerWidth - 0.5;
      py = e.clientY / window.innerHeight - 0.5;
    }, { passive: true });
  }

  // =========================================================
  //  RENDER LOOP
  // =========================================================
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
  const slotW = new THREE.Vector3();
  const look = new THREE.Vector3();
  let tCur = scrollT();
  let last = performance.now();
  let introStart = null;
  let prevZ = null;
  let speedS = 0;
  let shadeShown = -1;

  function bezier(a, b, c, d, u, out) {
    const iu = 1 - u;
    return out.set(0, 0, 0)
      .addScaledVector(a, iu * iu * iu)
      .addScaledVector(b, 3 * iu * iu * u)
      .addScaledVector(c, 3 * iu * u * u)
      .addScaledVector(d, u * u * u);
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const time = now / 1000;

    const tTarget = scrollT();
    tCur = reduceMotion ? tTarget : tCur + (tTarget - tCur) * (1 - Math.exp(-dt * 4.5));
    const t = tCur;

    // intro: truck rolls in and parks, then the doors swing open
    const elapsed = introStart === null ? 0 : now - introStart;
    const introOffset = reduceMotion ? 0 : 36 * (1 - easeOutCubic(clamp(elapsed / 2600)));
    const introDoor = reduceMotion ? 1 : smooth(2500, 3400, elapsed);

    // drive
    const anchorZ = -D * easeInOutSine(clamp((t - 1.8) / 1.7));
    const z = anchorZ + introOffset;
    truck.position.z = z;
    const dz = prevZ === null ? 0 : z - prevZ;
    prevZ = z;
    for (const w of wheels) w.rotation.x += dz / 0.5;
    const speed = Math.abs(dz) / Math.max(dt, 1e-3);
    speedS = lerp(speedS, speed, 1 - Math.exp(-dt * 6));
    const sp = clamp(speedS / 25);
    body.position.y = Math.sin(time * 22) * 0.02 * sp + (reduceMotion ? 0 : Math.sin(time * 1.6) * 0.005);
    body.rotation.z = Math.sin(time * 9.5) * 0.007 * sp;
    body.rotation.x = -clamp((speedS - speed) * 0.002, -0.03, 0.03);

    // doors: open after parking, close before driving, reopen on arrival
    const open = clamp(introDoor * (1 - smooth(1.45, 1.75, t)) + smooth(3.55, 3.9, t));
    doorR.rotation.y = open * 1.85;
    doorL.rotation.y = -open * 1.85;

    truck.updateMatrixWorld(true);

    // boxes
    const rearZ = z + 3.43;
    for (const b of boxes) {
      const uRaw = (t - b.t0) / BOX_DUR;
      const u = clamp(uRaw);
      const e = easeInOutCubic(u);
      body.localToWorld(slotW.copy(b.slot));
      if (u <= 0) {
        b.m.position.copy(b.start);
        b.m.rotation.copy(b.startRot);
      } else if (u >= 1) {
        b.m.position.copy(slotW);
        b.m.rotation.set(body.rotation.x, 0, body.rotation.z);
      } else {
        v0.copy(b.start);
        v1.copy(b.start).y += 3.4;
        v2.set(slotW.x, slotW.y + 0.5, rearZ + 2.6);
        v3.copy(slotW);
        bezier(v0, v1, v2, v3, e, b.m.position);
        const arc = Math.sin(Math.PI * e);
        b.m.rotation.set(
          b.startRot.x * (1 - e) + b.spin.x * arc,
          b.startRot.y * (1 - e) + b.spin.y * arc,
          b.startRot.z * (1 - e) + b.spin.z * arc
        );
      }
      const bump = Math.max(0, 1 - Math.abs(uRaw - 1) / 0.12);
      b.m.scale.set(1 + 0.08 * bump, 1 - 0.12 * bump, 1 + 0.08 * bump);
    }

    // camera
    const p = sample(t, portrait ? 'pp' : 'p');
    const l = sample(t, 'l');
    const fx = sample(t, 'fx')[0];
    const df = portrait ? 1.55 : 1;
    pxS = lerp(pxS, px, 1 - Math.exp(-dt * 3));
    pyS = lerp(pyS, py, 1 - Math.exp(-dt * 3));
    const idle = reduceMotion ? 0 : Math.sin(time * 0.5) * 0.12;
    // keep the camera inside the street corridor (out of buildings and tree crowns)
    const camX = clamp(LANE_X + p[0] * df + pxS * 1.2, -7.6, 7.6);
    camera.position.set(camX, p[1] * (portrait ? 1.25 : 1) + idle - pyS * 0.6, anchorZ + p[2] * df);
    look.set(LANE_X + l[0], l[1], anchorZ + l[2]);
    camera.lookAt(look);
    const offX = portrait ? 0 : fx * W;
    const offY = portrait ? 0.17 * (1 - smooth(3.7, 4.1, t)) * H : 0;
    camera.setViewOffset(W, H, offX, offY, W, H);

    // sun + shadows follow the truck
    sun.position.copy(truck.position).add(SUN_OFFSET);
    sun.target.position.copy(truck.position);
    sun.target.updateMatrixWorld();
    sky.position.copy(camera.position);

    for (const b of balloons) b.m.position.y = b.y + Math.sin(time * 1.4 + b.ph) * 0.12;

    // darken the scene behind the quote form
    const shade = Math.round(smooth(3.85, 4.3, t) * 75) / 100;
    if (shade !== shadeShown) {
      root.style.setProperty('--shade', shade);
      shadeShown = shade;
    }

    renderer.render(scene, camera);

    if (introStart === null) {
      introStart = now;
      loaderEl.classList.add('done');
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
