// Cellbound 3D renderer (Block 06 prototype). Stylised low-poly, three-quarter camera that can rotate and zoom.
// It only READS game state (map, nodes, creatures, player...) and never changes it, so rendering stays separate
// from the rules. Loaded on demand when the player turns on "3D view" in Settings; the 2D view remains the default.
// All shapes are built from primitives in code: no external models or textures.
import * as THREE from './vendor/three/three.module.js';

const H = { 0: 0, 1: -0.14, 2: 0.01, 3: 0.7, 4: 0.03, 5: 0.0, 6: -0.02, 7: 0.04, 8: 0.12, 9: 0.0, 10: 0.75, 11: -0.1, 12: 0.0, 13: -0.1 }; // top height per tile type
const WATERY = new Set([1, 11, 13]);

export function createRenderer3D(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: devicePixelRatio < 2, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9cc4e0');
  scene.fog = new THREE.Fog('#9cc4e0', 18, 42);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  const hemi = new THREE.HemisphereLight('#eef6ff', '#6a7a50', 2.2); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff2d8', 2.0); sun.position.set(-20, 30, -10); scene.add(sun);

  const col = (c) => new THREE.Color(c);
  const lam = (c, extra = {}) => new THREE.MeshLambertMaterial({ color: col(c), ...extra });
  const tmp = new THREE.Object3D(), tmpC = new THREE.Color();

  // ---------- terrain: one instanced box per tile, grouped by tile type ----------
  const terrain = new THREE.Group(); scene.add(terrain);
  const tileGeo = new THREE.BoxGeometry(1, 1, 1); tileGeo.translate(0, -0.5, 0); // top face at y = 0
  const byType = {};
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) (byType[tileAt(x, y)] = byType[tileAt(x, y)] || []).push([x, y]);
  const waterMats = [];
  Object.entries(byType).forEach(([t, list]) => {
    t = +t;
    const mat = WATERY.has(t) ? new THREE.MeshPhongMaterial({ color: '#ffffff', shininess: 80, transparent: true, opacity: 0.88 }) : lam('#ffffff');
    if (WATERY.has(t)) waterMats.push(mat);
    const mesh = new THREE.InstancedMesh(tileGeo, mat, list.length);
    list.forEach(([x, y], i) => {
      const sh = shade[y * MAP_W + x] || 0, top = H[t] + (t === 8 ? sh * 0.18 : t === 0 ? sh * 0.03 : 0);
      tmp.position.set(x + 0.5, top, y + 0.5); tmp.scale.set(1, top + 1.2, 1); tmp.updateMatrix(); mesh.setMatrixAt(i, tmp.matrix);
      const base = t === 0 ? GRASS_C[((x * 73856093) ^ (y * 19349663)) >>> 0 & 3] : t === 3 ? '#a09080' : t === 10 ? '#3a6a2a' : TC[t];
      tmpC.set(base).offsetHSL(0, 0, (sh - 0.5) * 0.06); mesh.setColorAt(i, tmpC);
    });
    mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    terrain.add(mesh);
  });
  const groundY = (x, y) => Math.max(0, H[tileAt(Math.floor(x), Math.floor(y))] || 0) * (tileAt(Math.floor(x), Math.floor(y)) === 3 ? 0 : 1);

  // ---------- resource nodes: instanced trunks, foliage and rocks ----------
  const trees = nodes.filter((n) => NODES[n.type].tool === 'axe'), rocks = nodes.filter((n) => NODES[n.type].tool === 'pick'), spots = nodes.filter((n) => !['axe', 'pick'].includes(NODES[n.type].tool));
  const trunkI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.14, 1, 6).translate(0, 0.5, 0), lam('#ffffff'), trees.length);
  const leafI = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.42, 0), lam('#ffffff', { flatShading: true }), trees.length);
  const pineI = new THREE.InstancedMesh(new THREE.ConeGeometry(0.4, 1.1, 7), lam('#ffffff', { flatShading: true }), trees.length);
  [trunkI, leafI, pineI].forEach((m) => scene.add(m));
  const rockI = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.36, 0), lam('#7a7268', { flatShading: true }), rocks.length);
  const oreI = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.09, 0), lam('#ffffff', { emissive: '#222' }), rocks.length * 3);
  scene.add(rockI, oreI);
  const ringI = new THREE.InstancedMesh(new THREE.TorusGeometry(0.28, 0.025, 4, 16).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#e8f4ff', transparent: true, opacity: 0.7 }), spots.length * 2);
  scene.add(ringI);
  const ws = (kind, type, d) => (typeof worldScale === 'function' ? worldScale(kind, type) : d);
  const hide = (m, i) => { tmp.position.set(0, -50, 0); tmp.scale.set(0.001, 0.001, 0.001); tmp.updateMatrix(); m.setMatrixAt(i, tmp.matrix); };
  function placeNodes(t) {
    trees.forEach((n, i) => {
      const d = NODES[n.type], gone = tick < n.depletedUntil, s = ws('node', n.type, d.big ? 2.05 : 1.75) * 0.85, x = n.x + 0.5, z = n.y + 0.5;
      tmp.position.set(x, 0, z); tmp.rotation.set(0, 0, 0); tmp.scale.set(s, gone ? 0.25 : (d.pine ? 0.7 : 0.8) * s, s); tmp.updateMatrix(); trunkI.setMatrixAt(i, tmp.matrix); trunkI.setColorAt(i, tmpC.set(d.trunk || '#6a4a2a'));
      if (gone) { hide(leafI, i); hide(pineI, i); return; }
      const sway = Math.sin(t / 900 + n.x) * 0.03;
      if (d.pine) { hide(leafI, i); tmp.position.set(x, 1.05 * s, z); tmp.rotation.set(sway, 0, sway); tmp.scale.set(s, s, s); tmp.updateMatrix(); pineI.setMatrixAt(i, tmp.matrix); pineI.setColorAt(i, tmpC.set(d.leaf)); }
      else { hide(pineI, i); tmp.position.set(x, 0.95 * s, z); tmp.rotation.set(sway, n.x, sway); tmp.scale.set(s * 1.05, s * 0.95, s * 1.05); tmp.updateMatrix(); leafI.setMatrixAt(i, tmp.matrix); leafI.setColorAt(i, tmpC.set(d.leaf)); }
    });
    rocks.forEach((n, i) => {
      const d = NODES[n.type], gone = tick < n.depletedUntil, x = n.x + 0.5, z = n.y + 0.5;
      const k = ws('node', n.type, 1.3); tmp.position.set(x, 0.18 * k, z); tmp.rotation.set(0, n.x * 1.7 + n.y, 0); tmp.scale.set(1.1 * k, (gone ? 0.5 : 0.8) * k, k); tmp.updateMatrix(); rockI.setMatrixAt(i, tmp.matrix);
      for (let k = 0; k < 3; k++) {
        if (gone) { hide(oreI, i * 3 + k); continue; }
        const a = k * 2.1 + n.x, rk = ws('node', n.type, 1.3); tmp.position.set(x + Math.cos(a) * 0.22 * rk, (0.32 + k * 0.05) * rk, z + Math.sin(a) * 0.2 * rk); tmp.rotation.set(a, a, 0); tmp.scale.set(1, 1, 1); tmp.updateMatrix(); oreI.setMatrixAt(i * 3 + k, tmp.matrix); oreI.setColorAt(i * 3 + k, tmpC.set(d.ore || '#c8c0b0'));
      }
    });
    spots.forEach((n, i) => {
      for (let k = 0; k < 2; k++) { const ph = ((t / 1400 + k * 0.5 + n.x * 0.13) % 1); tmp.position.set(n.x + 0.5, -0.1, n.y + 0.5); tmp.rotation.set(0, 0, 0); tmp.scale.set(0.4 + ph, 1, 0.4 + ph); tmp.updateMatrix(); ringI.setMatrixAt(i * 2 + k, tmp.matrix); }
    });
    [trunkI, leafI, pineI, rockI, oreI, ringI].forEach((m) => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
  }

  // ---------- objects ----------
  const OBJ = {
    bank: () => box(0.7, 0.45, 0.5, '#8a5a2a', 0.22, [box(0.74, 0.08, 0.54, '#d8b048', 0.47)]),
    furnace: () => box(0.8, 0.9, 0.8, '#6a625a', 0.45, [box(0.3, 0.25, 0.05, '#ff7a2a', 0.3, [], 0.41, { emissive: '#ff5a1a' })]),
    anvil: () => box(0.6, 0.3, 0.3, '#3a3a44', 0.35, [box(0.3, 0.2, 0.25, '#2a2a30', 0.1)]),
    range: () => box(0.8, 0.6, 0.6, '#5a4a40', 0.3, [box(0.5, 0.05, 0.4, '#ff8a3a', 0.62, [], 0, { emissive: '#aa3a0a' })]),
    board: () => box(0.8, 0.6, 0.08, '#8a6a3a', 0.7, [box(0.08, 0.7, 0.08, '#5a3a1a', -0.35)]),
    bench: () => box(0.9, 0.12, 0.5, '#9a7040', 0.42, [box(0.1, 0.4, 0.1, '#6a4a2a', -0.2)]),
    sign: () => box(0.08, 1, 0.08, '#6a4a2a', 0.5, [box(0.6, 0.18, 0.04, '#c8a060', 0.35)]),
  };
  function box(w, h, d, c, y = 0, kids = [], z = 0, extra = {}) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(c, extra)); m.position.set(0, y, z); kids.forEach((k) => m.add(k)); return m; }
  // decorative props (visual only)
  const PROP = {
    lantern: () => box(0.08, 0.9, 0.08, '#3a2a1a', 0.45, [box(0.2, 0.18, 0.2, '#ffd27a', 0.5, [], 0, { emissive: '#d0902a' })]),
    fence: () => box(1, 0.08, 0.06, '#7a5a34', 0.35, [box(1, 0.08, 0.06, '#7a5a34', -0.18), box(0.08, 0.5, 0.08, '#6a4a2a', -0.1)]),
    crate: () => box(0.45, 0.4, 0.45, '#9a7040', 0.2),
    stall: () => box(0.9, 0.4, 0.5, '#7a5a34', 0.2, [box(1.0, 0.08, 0.7, '#c8402a', 0.55)]),
    flowers: () => { const g = new THREE.Group(); [['#f0e060', -0.2, 0.1], ['#e870a0', 0.1, -0.15], ['#ffffff', 0.2, 0.2]].forEach(([c, x, z]) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 5, 4), lam(c)); m.position.set(x, 0.08, z); g.add(m); }); return g; },
    log: () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.7, 6), lam('#6a4a2a')); m.rotation.z = Math.PI / 2; m.rotation.y = 0.4; m.position.y = 0.09; return m; },
    mushrooms: () => box(0.06, 0.1, 0.06, '#e8e0d0', 0.05, [box(0.16, 0.05, 0.16, '#c84a3a', 0.06)]),
  };
  // grow scenery around its base by the same player-relative table as the 2D view (WORLD_SCALE in game.js)
  const grow = (g, k) => { g.scale.multiplyScalar(k); g.position.y *= k; return g; };
  props.forEach((p) => { const g = grow((PROP[p.type] || (() => new THREE.Group()))(), ws('prop', p.type, 1)); g.position.x += p.x + 0.5; g.position.z += p.y + 0.5; scene.add(g); });
  objects.forEach((o) => { const g = grow((OBJ[o.type] || (() => box(0.6, 0.6, 0.6, '#888', 0.3)))(), ws('obj', o.type, 1)); g.position.x += o.x + 0.5; g.position.z += o.y + 0.5; scene.add(g); });
  // The Broken Pact ruins (lore.js): simple blocks in each people's stone and colour, a glowing mark on top.
  // Standing stones of the Concord Ring lie toppled until chapter V wakes it.
  const RC = { vaelthar: ['#4a3a34', '#ff7a3a'], durnakai: ['#7a7e86', '#e0a040'], sylvaren: ['#8a9a7a', '#5ad0c0'], human: ['#7a5a34', '#e8d8b0'], all: ['#8a8478', '#c8b0ff'] };
  const ruinTall = { pactstone: 0.9, great_door: 1.8, sealed_door: 0.9, statue: 0.8, banner: 1.3, memorial: 1.0, standing: 1.4, shrine: 1.1 };
  const ringStones = [];
  (typeof loreSpots !== 'undefined' ? loreSpots : []).forEach((s) => {
    const [stone, mark] = RC[s.civ] || RC.all, h = ruinTall[s.type] || 0.35;
    const g = new THREE.Group(); g.position.set(s.x + 0.5, 0, s.y + 0.5); g.scale.setScalar(ws('ruin', s.type, 1.2));
    if (s.type === 'standing') {
      const up = box(0.45, h, 0.3, stone, h / 2, [box(0.2, 0.2, 0.04, mark, h * 0.25, [], 0.16, { emissive: mark })]);
      const down = box(h, 0.3, 0.45, stone, 0.15); down.rotation.y = 0.4;
      g.add(up, down); ringStones.push([up, down]);
    } else if (s.type === 'shrine') {
      [-0.3, 0.3].forEach((dx) => { const leg = box(0.12, h, 0.12, stone, h / 2); leg.position.x = dx; g.add(leg); });
      g.add(box(0.8, 0.1, 0.14, stone, h, [box(0.14, 0.14, 0.04, mark, 0, [], 0.09, { emissive: mark })]));
    } else if (s.type === 'banner') {
      g.add(box(0.06, h, 0.06, '#2a2420', h / 2), box(0.45, 0.6, 0.03, '#8a2a1a', h - 0.4, [box(0.16, 0.16, 0.02, mark, 0, [], 0.02, { emissive: mark })], 0.0));
      g.children[1].position.x = 0.25;
    } else {
      g.add(box(s.type === 'great_door' ? 1.0 : 0.6, h, s.type.includes('door') ? 0.2 : 0.5, stone, h / 2, [box(0.18, 0.18, 0.04, mark, h * 0.2, [], s.type.includes('door') ? 0.11 : 0.26, { emissive: mark })]));
    }
    scene.add(g);
  });

  // ---------- characters ----------
  function human(o) {
    const g = new THREE.Group(), body = lam(o.body), skin = lam(o.skin || '#f0c8a0'), dark = lam(o.legs || '#3a2a1a');
    // the upper body pivots at the hips so it can lean into the work
    const upper = new THREE.Group(); upper.position.y = 0.44; g.add(upper);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.36, 0.2), body); torso.position.y = 0.18; upper.add(torso);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), skin); head.position.y = 0.48; upper.add(head);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.24), lam(o.hair || '#6a3a1a')); hair.position.y = 0.61; upper.add(hair);
    const leg = (x) => { const p = new THREE.Group(); p.position.set(x, 0.44, 0); const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.14), dark); m.position.y = -0.21; p.add(m); g.add(p); return p; };
    const arm = (x) => { const p = new THREE.Group(); p.position.set(x, 0.34, 0); const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.12), body); m.position.y = -0.16; p.add(m); upper.add(p); return p; };
    const parts = { g, upper, legL: leg(-0.09), legR: leg(0.09), armL: arm(-0.23), armR: arm(0.23), torso, body, skin, legsM: dark, hairM: hair.material, tools: {} };
    const helm = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.26), lam('#8a8a94')); helm.position.y = 0.62; helm.visible = false; upper.add(helm); parts.helm = helm;
    const cape = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.5, 0.03), lam('#8a2a2a')); cape.position.set(0, 0.1, -0.13); cape.visible = false; upper.add(cape); parts.cape = cape;
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.05), lam('#c8c8d0')); w.position.set(0, -0.45, 0.12); w.rotation.x = Math.PI / 2.3; parts.armR.add(w); parts.weapon = w; w.visible = false;
    const sh = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.26), lam('#8a8a94')); sh.position.set(-0.07, -0.2, 0.05); parts.armL.add(sh); parts.shield = sh; sh.visible = false;
    if (o.tools) {
      // skill tools: each built along -y from the hand, so "bend" tilts it forward like a wrist
      Object.entries(TOOL3D).forEach(([k, make]) => { const tg = new THREE.Group(); tg.position.y = -0.34; tg.add(make()); tg.visible = false; parts.armR.add(tg); parts.tools[k] = tg; });
      const tongs = new THREE.Group(); tongs.position.y = -0.34; tongs.add(TOOL3D.tongs()); tongs.visible = false; parts.armL.add(tongs); parts.backTongs = tongs;
      const work = box(0.16, 0.03, 0.12, '#9a7040', 0); work.position.set(0, -0.36, 0.06); work.visible = false; parts.armL.add(work); parts.backWork = work;
      const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      parts.line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#f0f0f0' })); parts.line.visible = false; parts.line.frustumCulled = false; scene.add(parts.line);
      parts.bobber = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), lam('#e84a3a')); parts.bobber.visible = false; scene.add(parts.bobber);
    }
    scene.add(g); return parts;
  }
  const stick = (len, r, col, y0 = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(r, len, r), lam(col)); m.position.y = y0 - len / 2; return m; };
  const grp = (...kids) => { const g = new THREE.Group(); kids.forEach((k) => g.add(k)); return g; };
  const at = (m, x, y, z) => { m.position.set(x, y, z); return m; };
  const TOOL3D = {
    axe: () => grp(stick(0.5, 0.04, '#7a5a34', 0.06), at(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.14), lam('#b8b8c0')), 0, -0.38, 0.07)),
    pickaxe: () => grp(stick(0.5, 0.04, '#7a5a34', 0.06), at(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.42), lam('#9a9aa2')), 0, -0.42, 0)),
    hammer: () => grp(stick(0.3, 0.035, '#7a5a34', 0.04), at(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.16), lam('#7a7a82')), 0, -0.26, 0.02)),
    harpoon: () => grp(stick(0.85, 0.03, '#b0b8c0', 0.15), at(new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 5).rotateX(Math.PI), lam('#d0d8e0')), 0, -0.76, 0)),
    rod: () => grp(stick(0.85, 0.022, '#a07a4a', 0.08)),
    net: () => grp(stick(0.4, 0.03, '#7a5a34', 0.05), at(new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.015, 5, 12).rotateX(Math.PI / 2), lam('#c8b88a')), 0, -0.48, 0)),
    pan: () => grp(stick(0.18, 0.03, '#3a3430', 0.02), at(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.03, 12), lam('#3a3a3e')), 0, -0.26, 0)),
    tongs: () => grp(at(stick(0.36, 0.018, '#7a7a82', 0), -0.02, 0, 0), at(stick(0.36, 0.018, '#7a7a82', 0), 0.02, 0, 0), at(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.05), lam('#ff8a2a', { emissive: '#c04a0a' })), 0, -0.38, 0)),
    knife: () => grp(stick(0.06, 0.03, '#5a3a1a', 0), at(new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.14, 0.04), lam('#d0d0d8')), 0, -0.13, 0)),
    food: () => grp(at(new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), lam('#e0904a')), 0, -0.04, 0.04)),
  };
  const SWING = { dagger: [0.3, -1.6], spear: [0.2, -1.7], sword: [-2.2, 0.3], waraxe: [-2.8, 0.6], mace: [-2.7, 0.7], greatsword: [-3.0, 0.8] };
  // o.pose (from anim.js) drives the player; NPCs keep the simple idle/walk.
  function poseHuman(p, x, z, t, o) {
    const P = o.pose, c = P ? P.crouch || 0 : 0;
    p.g.position.set(x, groundY(x, z) - c * 0.1, z);
    if (o.face !== undefined) p.g.rotation.y = o.face;
    const walk = o.moving ? Math.sin(t / 90) * 0.6 : 0;
    p.legL.rotation.x = walk - c * 0.5; p.legR.rotation.x = -walk - c * 0.5;
    if (P) {
      p.upper.rotation.x = (P.lean || 0) + c * 0.25;
      p.armR.rotation.x = -P.arm; p.armL.rotation.x = -P.armL;
      Object.entries(p.tools).forEach(([k, tg]) => { tg.visible = P.tool === k; tg.rotation.x = -(P.bend || 0); });
      p.weapon.visible = P.tool === 'weapon' && o.hasWeapon; p.weapon.rotation.x = Math.PI / 2.3 - (P.bend || 0) * 0.6;
      if (p.backTongs) { p.backTongs.visible = o.kind === 'hammer'; p.backTongs.rotation.x = -0.6; p.backWork.visible = o.kind === 'bench'; }
      return;
    }
    p.upper.rotation.x = 0; p.armL.rotation.x = -walk * 0.6;
    if (o.swing) { const [a0, a1] = SWING[o.family] || [-2.0, 0.3]; p.armR.rotation.x = a0 + (a1 - a0) * Math.sin(o.swing * Math.PI / 2); }
    else p.armR.rotation.x = o.gathering ? -1.2 + Math.sin(t / 150) * 0.6 : walk * 0.6;
    p.torso.position.y = 0.18 + (o.moving ? Math.abs(Math.sin(t / 90)) * 0.03 : Math.sin(t / 700) * 0.008);
  }
  const npcParts = npcs.map((n) => ({ n, p: human({ body: n.color, hair: n.hair }) }));
  const me = human({ body: '#2a5aa8', hair: '#6a3a1a', legs: '#4a3a2a', tools: true });
  let lastPX = player.px, lastPY = player.py, face = 0;

  // ---------- creatures (each archetype built from primitives, coloured by the creature) ----------
  const ARCH = { briar_boar: 'quad', gnarltusk: 'quad', rat: 'quad', wolf: 'quad', ashhound: 'quad', pine_stalker: 'quad', thornling: 'blob', cinderling: 'flame', crawler: 'bug', shale_beetle: 'bug', cave_lurker: 'spider', mirewyrm: 'serpent', golem: 'giant', grove_warden: 'tree', mist_wraith: 'ghost', maren: 'ghost', sable: 'ghost', isolde: 'ghost', hexmote: 'flame' };
  function creature(m) {
    const d = m.def, g = new THREE.Group(), c = d.color, s = Math.max(0.5, d.size);
    const add = (geo, c2, x, y, z, extra) => { const mesh = new THREE.Mesh(geo, lam(c2, extra)); mesh.position.set(x, y, z); g.add(mesh); return mesh; };
    const a = ARCH[m.type] || 'blob';
    if (a === 'quad') { add(new THREE.BoxGeometry(0.28, 0.22, 0.6), c, 0, 0.32, 0); add(new THREE.BoxGeometry(0.22, 0.2, 0.24), c, 0, 0.44, 0.36); [[-0.1, 0.2], [0.1, 0.2], [-0.1, -0.2], [0.1, -0.2]].forEach(([x, z]) => add(new THREE.BoxGeometry(0.07, 0.22, 0.07), '#3a3028', x, 0.11, z)); add(new THREE.BoxGeometry(0.05, 0.05, 0.3), c, 0, 0.42, -0.42).rotation.x = -0.6; if (m.type === 'ashhound') add(new THREE.ConeGeometry(0.08, 0.25, 5), '#ff7a2a', 0, 0.55, -0.32, { emissive: '#aa3a0a' }); }
    else if (a === 'blob') { add(new THREE.IcosahedronGeometry(0.28, 0), c, 0, 0.3, 0, { flatShading: true }); for (let i = 0; i < 6; i++) { const sp = add(new THREE.ConeGeometry(0.05, 0.18, 4), '#3a5a1a', Math.cos(i) * 0.26, 0.3 + Math.sin(i * 2) * 0.1, Math.sin(i) * 0.26); sp.lookAt(0, 0.3, 0); sp.rotateX(-Math.PI / 2); } }
    else if (a === 'flame') { add(new THREE.ConeGeometry(0.28, 0.7, 7), '#ff5a1a', 0, 0.4, 0, { emissive: '#c03a0a', flatShading: true }); add(new THREE.SphereGeometry(0.14, 8, 6), '#ffd04a', 0, 0.32, 0.12, { emissive: '#c09a2a' }); }
    else if (a === 'bug' || a === 'spider') { add(new THREE.SphereGeometry(0.3, 8, 6).scale(1, 0.55, 1.2), c, 0, 0.25, 0, { flatShading: true }); add(new THREE.SphereGeometry(0.14, 6, 5), c, 0, 0.24, 0.38); for (let i = 0; i < (a === 'spider' ? 4 : 3); i++) [-1, 1].forEach((sd) => { const l = add(new THREE.BoxGeometry(0.4, 0.04, 0.04), '#1a1a22', sd * 0.3, 0.18, -0.2 + i * 0.18); l.rotation.z = sd * 0.5; }); }
    else if (a === 'serpent') { for (let i = 0; i < 7; i++) add(new THREE.SphereGeometry(0.42 - i * 0.04, 8, 6), i % 2 ? '#2f8a4a' : '#3a9a5a', Math.sin(i) * 0.3, 0.4 + i * 0.12, -i * 0.3); add(new THREE.BoxGeometry(0.5, 0.36, 0.6), '#2a7a3a', 0, 1.4, 0.4); }
    else if (a === 'giant') { add(new THREE.BoxGeometry(1.0, 1.0, 0.7), c, 0, 0.95, 0, { flatShading: true }); add(new THREE.BoxGeometry(0.55, 0.45, 0.5), c, 0, 1.7, 0); [-0.7, 0.7].forEach((x) => add(new THREE.BoxGeometry(0.3, 0.9, 0.35), c, x, 0.85, 0)); [-0.3, 0.3].forEach((x) => add(new THREE.BoxGeometry(0.35, 0.5, 0.4), c, x, 0.25, 0)); g.userData.glow = add(new THREE.BoxGeometry(0.4, 0.08, 0.02), '#ff7a2a', 0, 1.72, 0.26, { emissive: '#ff5a1a' }); }
    else if (a === 'tree') { add(new THREE.BoxGeometry(0.4, 1.0, 0.35), '#4a3a22', 0, 0.6, 0); add(new THREE.IcosahedronGeometry(0.55, 0), '#5a8a3a', 0, 1.35, 0, { flatShading: true }); [-0.4, 0.4].forEach((x) => { const b = add(new THREE.BoxGeometry(0.12, 0.6, 0.12), '#4a3a22', x, 0.9, 0); b.rotation.z = -Math.sign(x) * 0.6; }); }
    else if (a === 'ghost') { add(new THREE.ConeGeometry(0.32, 0.9, 8, 1, true), c, 0, 0.6, 0, { transparent: true, opacity: 0.6, side: THREE.DoubleSide }); add(new THREE.SphereGeometry(0.2, 8, 6), '#f0f8ff', 0, 1.1, 0, { transparent: true, opacity: 0.75 }); }
    g.scale.setScalar((a === 'giant' || a === 'serpent' ? s * 0.8 : s * 1.2) * (typeof MON_EXTRA !== 'undefined' && MON_EXTRA[m.type] ? Math.sqrt(MON_EXTRA[m.type]) : 1));
    g.traverse((o) => { if (o.isMesh) { o.userData.monster = m; o.material = o.material.clone(); } });
    scene.add(g); return g;
  }
  const mons = new Map();

  // ---------- ground items, hazards ----------
  const itemGeo = new THREE.BoxGeometry(0.18, 0.12, 0.18), itemPool = [], hazPool = [];
  const hazGeo = new THREE.PlaneGeometry(0.94, 0.94).rotateX(-Math.PI / 2);

  // ---------- camera ----------
  let yaw = 0.0, camX = player.px + 0.5, camZ = player.py + 0.5;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  function resize() { const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  new ResizeObserver(resize).observe(canvas); resize();

  function render(t) {
    // camera follows the player; zoom (0.7..2.2) sets the distance, yaw rotates around the player
    camX += (player.px + 0.5 - camX) * 0.15; camZ += (player.py + 0.5 - camZ) * 0.15;
    const dist = 24 / zoom, pitch = 0.95;
    camera.position.set(camX + Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, camZ + Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(camX, 0, camZ);
    // regional atmosphere
    const tt = tileAt(player.x, player.y), fogC = tt === 9 ? '#1a1612' : tt === 12 ? '#b8a898' : tt === 11 || tt === 6 ? '#8aa08a' : '#9cc4e0';
    const lt3 = typeof skyState === 'function' && settings.sky !== false ? skyState().light : 1; scene.fog.color.lerp(tmpC.set(fogC).multiplyScalar(0.25 + 0.75 * lt3), 0.05); scene.background.copy(scene.fog.color);
    scene.fog.near = tt === 9 ? 6 : 18; scene.fog.far = tt === 9 ? 18 : 42;
    waterMats.forEach((m) => m.color.setHSL(0.57, 0.5, 0.42 + Math.sin(t / 900) * 0.03));
    placeNodes(t);
    if (ringStones.length) { const up = typeof pactRingUp === 'function' && pactRingUp(); ringStones.forEach(([u, d]) => { u.visible = up; d.visible = !up; }); }
    // player
    const dx = player.px - lastPX, dz = player.py - lastPY; if (Math.abs(dx) + Math.abs(dz) > 0.001) face = Math.atan2(dx, dz); lastPX = player.px; lastPY = player.py;
    const moving = player.px !== player.x || player.py !== player.y || player.path.length > 0;
    const { A, pose } = playerPose(t, moving); // shared with the 2D view (anim.js)
    if (A && A.at && !(Math.abs(dx) + Math.abs(dz) > 0.001)) face = Math.atan2(A.at[0] - player.px, A.at[1] - player.py);
    const e = player.equip;
    me.body.color.set(e.body ? ITEMS[e.body].c : LOOKS.shirt[player.look.shirt]); me.skin.color.set(LOOKS.skin[player.look.skin]); me.hairM.color.set(LOOKS.hair[player.look.hair]); if (e.weapon) { me.weapon.material.color.set(ITEMS[e.weapon].c); me.weapon.scale.y = { dagger: 0.6, spear: 1.8, greatsword: 1.6 }[weapon().family] || 1; }
    me.shield.visible = !!e.offhand; if (e.offhand) me.shield.material.color.set(ITEMS[e.offhand].c);
    me.legsM.color.set(e.legs ? ITEMS[e.legs].c : '#4a3a2a');
    me.helm.visible = !!e.head; if (e.head) me.helm.material.color.set(ITEMS[e.head].c);
    me.cape.visible = !!e.cape; if (e.cape) me.cape.material.color.set(ITEMS[e.cape].c);
    if (typeof skyState === 'function') { const S = settings.sky !== false ? skyState() : { light: 1 }; hemi.intensity = 0.5 + 1.7 * S.light; sun.intensity = 0.25 + 1.75 * S.light; }
    if (A && A.tool && ITEMS[A.tool] && me.tools.food) me.tools.food.children[0].children[0].material.color.set(ITEMS[A.tool].c);
    me.g.visible = !player.dead;
    poseHuman(me, player.px + 0.5, player.py + 0.5, t, { face, moving, pose, kind: A ? A.kind : null, hasWeapon: !!e.weapon });
    // fishing line from the rod tip to a bobber on the water
    const fishing = pose.line && A && A.at && pose.phase > 0.12 && pose.phase < 0.9;
    me.line.visible = me.bobber.visible = !!fishing;
    if (fishing) {
      const tip = me.tools.rod.localToWorld(new THREE.Vector3(0, -0.77, 0)), bx = A.at[0] + 0.5, bz = A.at[1] + 0.5, by = groundY(bx, bz) + 0.05 + Math.sin(t / 160) * 0.02;
      me.line.geometry.setFromPoints([tip, new THREE.Vector3(bx, by, bz)]); me.bobber.position.set(bx, by, bz);
    }
    npcParts.forEach(({ n, p }) => poseHuman(p, n.x + 0.5, n.y + 0.5, t, { face: Math.atan2(player.x - n.x, player.y - n.y) }));
    // creatures
    monsters.forEach((m) => {
      let g = mons.get(m); if (!g) { g = creature(m); mons.set(m, g); }
      const dying = m.dead && m.diedAt && performance.now() - m.diedAt < 600;
      g.visible = !m.dead || dying;
      if (!g.visible) return;
      const x = m.px + 0.5, z = m.py + 0.5, hitAge = t - (m.hitAt || 0), swAge = t - (m.swingAt || 0);
      g.position.set(x, groundY(x, z) + (m.type === 'mist_wraith' ? 0.25 + Math.sin(t / 400) * 0.08 : 0) - (dying ? (performance.now() - m.diedAt) / 900 : 0), z);
      if (m.target) g.rotation.y = Math.atan2(player.px - m.px, player.py - m.py);
      if (swAge < 220 && !settings.reducedMotion) { const k = Math.sin(swAge / 220 * Math.PI) * 0.15; g.position.x += Math.sin(g.rotation.y) * k; g.position.z += Math.cos(g.rotation.y) * k; }
      const flash = hitAge < 140 && settings.effects !== 'off' ? 1 - hitAge / 140 : 0, warn = m.windupAt && t - m.windupAt < 1800 ? 0.5 + 0.5 * Math.sin(t / 90) : 0;
      g.traverse((o) => { if (o.isMesh && o.material.emissive) { o.material.emissive.setRGB(flash * 0.8 + warn * 0.5, flash * 0.8, flash * 0.8); } });
    });
    // ground items
    groundItems.forEach((it, i) => { let mesh = itemPool[i]; if (!mesh) { mesh = new THREE.Mesh(itemGeo, lam('#fff')); itemPool[i] = mesh; scene.add(mesh); } mesh.visible = true; mesh.material.color.set(ITEMS[it.id].c || '#ddd'); mesh.position.set(it.x + 0.5, 0.08 + Math.sin(t / 300 + i) * 0.03, it.y + 0.5); mesh.rotation.y = t / 800 + i; });
    for (let i = groundItems.length; i < itemPool.length; i++) itemPool[i].visible = false;
    // hazards: glowing tiles that brighten as the hit approaches
    let k = 0;
    hazards.forEach((h) => { const left = clamp((h.at - tick) / 3, 0, 1); h.tiles.forEach(([x, y]) => { let mesh = hazPool[k]; if (!mesh) { mesh = new THREE.Mesh(hazGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })); hazPool[k] = mesh; scene.add(mesh); } mesh.visible = true; const [r, gg, b] = (h.color || '255,80,40').split(',').map((v) => v / 255); mesh.material.color.setRGB(r, gg, b); mesh.material.opacity = 0.3 + 0.45 * (1 - left) + Math.sin(t / 80) * 0.08; mesh.position.set(x + 0.5, groundY(x + 0.5, y + 0.5) + 0.03, y + 0.5); k++; }); });
    for (let i = k; i < hazPool.length; i++) hazPool[i].visible = false;
    renderer.render(scene, camera);
  }

  // Screen position (CSS pixels within the canvas) of a world tile position, for the 2D overlay (numbers, bars).
  const v = new THREE.Vector3();
  function project(x, y, h = 1.1) { v.set(x + 0.5, groundY(x + 0.5, y + 0.5) + h, y + 0.5).project(camera); return { x: (v.x + 1) / 2 * canvas.clientWidth, y: (1 - v.y) / 2 * canvas.clientHeight, behind: v.z > 1 }; }
  // Tile under a screen point: creatures first (they stand taller than their tile), then the ground.
  function pick(clientX, clientY) {
    const r = canvas.getBoundingClientRect(); ndc.set((clientX - r.left) / r.width * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects([...mons.values()].filter((g) => g.visible), true);
    if (hits.length) { const m = hits[0].object.userData.monster; if (m && !m.dead) return { x: m.x, y: m.y }; }
    ray.ray.intersectPlane(plane, hit);
    return { x: Math.floor(hit.x), y: Math.floor(hit.z) };
  }
  function rotate(d) { yaw += d; }
  function dispose() { renderer.dispose(); scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
  return { render, pick, project, rotate, dispose, get yaw() { return yaw; } };
}
