// Cellbound ruins: how the three old peoples' work looks (browser only, cosmetic).
// Vaelthar: angular, volcanic black stone, bronze, flame engravings, wing shapes.
// Durnakai: heavy squared blocks, slate and silver, amber inlay, gears, monumental doors.
// Sylvaren: curved stone grown through with roots, antler arches, ivory and turquoise, water.
// Shapes differ as well as colours, so the three read apart even without colour.
'use strict';

// The three symbols, drawn at (cx, cy) with radius r.
function drawCivSymbol(g, civ, cx, cy, r, col, lw = 1.4) {
  g.save(); g.strokeStyle = col; g.fillStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
  if (civ === 'vaelthar') { // three rising flames inside a broken circle
    g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2 + 0.45, Math.PI * 1.5 - 0.45); g.stroke();
    [-1, 0, 1].forEach((k) => { const x = cx + k * r * 0.42, h = k ? r * 0.75 : r * 1.0, b = cy + r * 0.45; g.beginPath(); g.moveTo(x - r * 0.17, b); g.quadraticCurveTo(x - r * 0.2, b - h * 0.6, x, b - h); g.quadraticCurveTo(x + r * 0.2, b - h * 0.6, x + r * 0.17, b); g.closePath(); g.fill(); });
  } else if (civ === 'durnakai') { // a mountain split down the middle holding one diamond
    g.beginPath(); g.moveTo(cx - r, cy + r * 0.7); g.lineTo(cx - r * 0.12, cy - r * 0.8); g.lineTo(cx - r * 0.12, cy + r * 0.7); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(cx + r, cy + r * 0.7); g.lineTo(cx + r * 0.12, cy - r * 0.8); g.lineTo(cx + r * 0.12, cy + r * 0.7); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(cx, cy - r * 0.15); g.lineTo(cx + r * 0.22, cy + r * 0.12); g.lineTo(cx, cy + r * 0.42); g.lineTo(cx - r * 0.22, cy + r * 0.12); g.closePath(); g.fill();
  } else if (civ === 'sylvaren') { // two antlers curving round a leaf
    [-1, 1].forEach((k) => {
      g.beginPath(); g.moveTo(cx + k * r * 0.15, cy + r * 0.8); g.quadraticCurveTo(cx + k * r * 1.1, cy + r * 0.2, cx + k * r * 0.55, cy - r * 0.9); g.stroke();
      g.beginPath(); g.moveTo(cx + k * r * 0.78, cy - r * 0.05); g.lineTo(cx + k * r * 1.05, cy - r * 0.45); g.moveTo(cx + k * r * 0.7, cy - r * 0.5); g.lineTo(cx + k * r * 0.95, cy - r * 0.85); g.stroke();
    });
    g.beginPath(); g.moveTo(cx, cy + r * 0.45); g.quadraticCurveTo(cx - r * 0.38, cy, cx, cy - r * 0.5); g.quadraticCurveTo(cx + r * 0.38, cy, cx, cy + r * 0.45); g.fill();
  } else { // all three, small, around a point: the Pact
    drawCivSymbol(g, 'vaelthar', cx, cy - r * 0.55, r * 0.42, col, lw * 0.8); drawCivSymbol(g, 'durnakai', cx - r * 0.55, cy + r * 0.4, r * 0.42, col, lw * 0.8); drawCivSymbol(g, 'sylvaren', cx + r * 0.55, cy + r * 0.4, r * 0.42, col, lw * 0.8);
  }
  g.restore();
}
const RUIN = {
  vaelthar: { stone: '#3a3034', edge: '#5a4a4a', metal: '#b07a3a', mark: '#ff8a3a' },
  durnakai: { stone: '#7a7e86', edge: '#a0a4ac', metal: '#c8ccd4', mark: '#e0a040' },
  sylvaren: { stone: '#b8b4a0', edge: '#d8d4c0', metal: '#5ad0c0', mark: '#5ad0c0' },
  all: { stone: '#8a8478', edge: '#aaa496', metal: '#c8b070', mark: '#e8d8a0' },
  human: { stone: '#7a5a34', edge: '#9a7a4a', metal: '#c8c8c8', mark: '#f0e0b0' },
};
// Glows softly once read, so players can see at a glance what they have found.
function drawLoreSpot(g, s, x, y, t) {
  const cx = x + 16, P = RUIN[s.civ] || RUIN.all, read = (LORE_INDEX['spot:' + s.id] || []).every(loreKnown), pact = typeof pactSpotGlow === 'function' && pactSpotGlow(s.id);
  const ol = (fill, path) => { g.fillStyle = fill; g.strokeStyle = '#1a1208'; g.lineWidth = 1.2; g.beginPath(); path(); g.fill(); g.stroke(); };
  g.save();
  g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(cx, y + 27, 12, 4, 0, 0, 7); g.fill();
  switch (s.type) {
    case 'pactstone': case 'ringstone': {
      if (s.type === 'ringstone') {
        const woke = typeof pactRingUp === 'function' && pactRingUp();
        if (woke) { // the Concord Ring stands: a faint circle of light joins the three stones
          const pu = 0.5 + 0.5 * Math.sin(t / 900);
          g.strokeStyle = `rgba(200,176,255,${0.25 + pu * 0.2})`; g.lineWidth = 3; g.beginPath(); g.ellipse(cx, y + 16, 68, 66, 0, 0, 7); g.stroke();
          g.strokeStyle = `rgba(255,230,160,${0.15 + pu * 0.15})`; g.lineWidth = 1.2; g.beginPath(); g.ellipse(cx, y + 16, 62, 60, 0, 0, 7); g.stroke();
        }
        ol(woke ? '#a8a294' : P.stone, () => g.rect(x + 3, y + 14, 26, 13));
        if (woke) { g.shadowColor = P.mark; g.shadowBlur = 8; }
        drawCivSymbol(g, 'all', cx, y + 20.5, woke ? 6 : 5, P.mark, woke ? 1.4 : 1); g.shadowBlur = 0; break;
      }
      ol(P.stone, () => { g.moveTo(x + 8, y + 28); g.lineTo(x + 6, y + 6); g.quadraticCurveTo(cx, y - 2, x + 26, y + 6); g.lineTo(x + 24, y + 28); g.closePath(); });
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 8, y + 7, 4, 18);
      drawCivSymbol(g, 'all', cx, y + 15, 7, P.mark, 1.1); break;
    }
    case 'standing': { // toppled until the Ring wakes; then upright with its people's symbol
      const up = typeof pactRingUp === 'function' && pactRingUp();
      const C = RUIN[s.civ];
      if (!up) { ol(C.stone, () => { g.moveTo(x + 2, y + 26); g.lineTo(x + 6, y + 18); g.lineTo(x + 30, y + 20); g.lineTo(x + 28, y + 28); g.closePath(); }); g.fillStyle = 'rgba(80,120,50,.5)'; g.fillRect(x + 8, y + 24, 16, 3); break; }
      if (s.civ === 'vaelthar') ol(C.stone, () => { g.moveTo(x + 8, y + 28); g.lineTo(x + 10, y - 6); g.lineTo(cx, y - 14); g.lineTo(x + 22, y - 6); g.lineTo(x + 24, y + 28); g.closePath(); });
      else if (s.civ === 'durnakai') ol(C.stone, () => g.rect(x + 7, y - 10, 18, 38));
      else ol(C.stone, () => { g.moveTo(x + 8, y + 28); g.quadraticCurveTo(x + 4, y - 4, cx, y - 12); g.quadraticCurveTo(x + 28, y - 4, x + 24, y + 28); g.closePath(); });
      const pu = 0.6 + 0.4 * Math.sin(t / 500 + s.x);
      g.shadowColor = C.mark; g.shadowBlur = 10 * pu; drawCivSymbol(g, s.civ, cx, y + 4, 7, C.mark, 1.6); g.shadowBlur = 0; break;
    }
    case 'inscription': ol(P.stone, () => g.rect(x + 4, y + 18, 24, 9)); g.strokeStyle = P.mark; g.lineWidth = 1; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(x + 7, y + 20.5 + i * 2.4); g.lineTo(x + 25 - (i % 2) * 5, y + 20.5 + i * 2.4); g.stroke(); } drawCivSymbol(g, s.civ, x + 26, y + 15, 3.5, P.mark, 1); break;
    case 'foundation': [[3, 18, 12, 9], [16, 20, 13, 7], [8, 12, 10, 7]].forEach(([a, b, w, h]) => { ol(P.stone, () => g.rect(x + a, y + b, w, h)); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + a + 1, y + b + 1, w - 2, 2); }); g.strokeStyle = P.mark; g.lineWidth = 0.8; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(x + 5 + i * 2.4, y + 21); g.lineTo(x + 5 + i * 2.4, y + 25); g.stroke(); } break;
    case 'memorial': ol('#6a4a2a', () => g.rect(x + 12, y + 2, 8, 26)); ol('#7a5a34', () => g.rect(x + 9, y + 2, 14, 6)); g.fillStyle = '#e8d8b0'; for (let i = 0; i < 4; i++) g.fillRect(x + 14, y + 11 + i * 3.5, 4, 1.4); g.fillStyle = '#d84a3a'; g.beginPath(); g.arc(x + 11, y + 27, 2, 0, 7); g.arc(x + 21, y + 27, 2, 0, 7); g.fill(); break;
    case 'sealed_door': case 'great_door': {
      const big = s.type === 'great_door', w = big ? 30 : 22, h = big ? 40 : 24, x0 = cx - w / 2, y0 = y + 28 - h;
      ol(RUIN.durnakai.edge, () => g.rect(x0 - 2, y0 - 3, w + 4, h + 3));
      ol(RUIN.durnakai.stone, () => (big ? g.rect(x0, y0, w, h) : g.arc(cx, y + 17, 10, 0, 7)));
      if (big) { g.strokeStyle = '#1a1208'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx, y0); g.lineTo(cx, y + 28); g.stroke(); g.strokeStyle = '#5a5e66'; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(x0, y0 + i * h / 4); g.lineTo(x0 + w, y0 + i * h / 4); g.stroke(); } }
      else { g.strokeStyle = '#2a2a2a'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(cx - 6, y + 10); g.lineTo(cx - 1, y + 17); g.lineTo(cx - 4, y + 24); g.stroke(); }
      const open = typeof pactDoorOpen === 'function' && pactDoorOpen(s.id);
      g.shadowColor = RUIN.durnakai.mark; g.shadowBlur = open ? 10 : 0; drawCivSymbol(g, 'durnakai', cx, big ? y0 + 12 : y + 17, big ? 8 : 5, RUIN.durnakai.mark, 1.4); g.shadowBlur = 0; break;
    }
    case 'machinery': {
      const a = t / 4000;
      [[cx - 5, y + 16, 9, a], [cx + 8, y + 20, 6, -a * 1.5]].forEach(([gx, gy, r, rot]) => {
        g.save(); g.translate(gx, gy); g.rotate(rot); g.fillStyle = RUIN.durnakai.stone; g.strokeStyle = '#1a1208'; g.lineWidth = 1.1; g.beginPath();
        for (let i = 0; i < 16; i++) { const rr = i % 2 ? r : r + 2.5, th = i / 16 * Math.PI * 2; g.lineTo(Math.cos(th) * rr, Math.sin(th) * rr); }
        g.closePath(); g.fill(); g.stroke(); g.fillStyle = RUIN.durnakai.mark; g.beginPath(); g.arc(0, 0, r * 0.3, 0, 7); g.fill(); g.restore();
      }); break;
    }
    case 'shrine': { // antler arch: two curved horns meeting over the path
      g.strokeStyle = '#1a1208'; g.lineWidth = 6; g.lineCap = 'round';
      const arch = () => { g.beginPath(); g.moveTo(x + 5, y + 28); g.quadraticCurveTo(x + 2, y + 2, cx, y + 2); g.moveTo(x + 27, y + 28); g.quadraticCurveTo(x + 30, y + 2, cx, y + 2); g.stroke(); };
      arch(); g.strokeStyle = RUIN.sylvaren.stone; g.lineWidth = 4; arch();
      g.strokeStyle = RUIN.sylvaren.edge; g.lineWidth = 2; [[x + 5, y + 12, -1], [x + 27, y + 12, 1]].forEach(([ax, ay, k]) => { g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + k * 5, ay - 5); g.stroke(); });
      g.strokeStyle = 'rgba(70,110,50,.8)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x + 6, y + 26); g.quadraticCurveTo(x + 10, y + 18, x + 7, y + 12); g.stroke();
      drawCivSymbol(g, 'sylvaren', cx, y + 9, 4, RUIN.sylvaren.mark, 1.1); break;
    }
    case 'spring': ol(RUIN.sylvaren.stone, () => g.ellipse(cx, y + 20, 13, 7, 0, 0, 7)); g.fillStyle = '#6a5a3a'; g.beginPath(); g.ellipse(cx, y + 20, 9, 4.5, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(cx - 5 + Math.sin(t / 600) * 2, y + 18, 4, 1.2); break;
    case 'battlefield': ol('#5a4030', () => g.ellipse(x + 11, y + 22, 9, 6, -0.3, 0, 7)); drawCivSymbol(g, 'vaelthar', x + 11, y + 22, 3.5, '#8a5a3a', 1); g.strokeStyle = '#1a1208'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 18, y + 28); g.lineTo(x + 28, y + 8); g.stroke(); g.strokeStyle = '#8a8a90'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x + 18, y + 28); g.lineTo(x + 28, y + 8); g.stroke(); g.fillStyle = '#e8e0d0'; g.beginPath(); g.moveTo(x + 4, y + 12); g.quadraticCurveTo(x + 10, y + 4, x + 16, y + 10); g.lineTo(x + 14, y + 11); g.quadraticCurveTo(x + 10, y + 7, x + 6, y + 13); g.fill(); break;
    case 'bridge_ruin': ol(RUIN.durnakai.stone, () => { g.moveTo(x + 2, y + 28); g.lineTo(x + 2, y + 12); g.lineTo(x + 22, y + 12); g.lineTo(x + 18, y + 18); g.lineTo(x + 24, y + 20); g.lineTo(x + 14, y + 28); g.closePath(); }); g.strokeStyle = '#5a5e66'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + 2, y + 18); g.lineTo(x + 18, y + 18); g.moveTo(x + 10, y + 12); g.lineTo(x + 10, y + 18); g.stroke(); break;
    case 'banner': { const w = Math.sin(t / 500) * 1.5; g.strokeStyle = '#1a1208'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(x + 10, y + 28); g.lineTo(x + 10, y - 6); g.stroke(); g.strokeStyle = RUIN.vaelthar.metal; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 10, y + 28); g.lineTo(x + 10, y - 6); g.stroke(); ol(RUIN.vaelthar.metal, () => { g.moveTo(x + 4, y - 6); g.lineTo(x + 28, y - 6); g.lineTo(x + 24, y - 1); g.lineTo(x + 4, y - 1); g.closePath(); }); ol('#8a1a14', () => { g.moveTo(x + 11, y - 1); g.lineTo(x + 25, y - 1); g.lineTo(x + 24 + w, y + 14); g.lineTo(x + 18, y + 10); g.lineTo(x + 12 + w, y + 16); g.closePath(); }); drawCivSymbol(g, 'vaelthar', x + 18, y + 5, 4, RUIN.vaelthar.mark, 1); break; }
    case 'tablet': ol(RUIN.vaelthar.stone, () => { g.moveTo(x + 6, y + 28); g.lineTo(x + 9, y + 18); g.lineTo(x + 23, y + 18); g.lineTo(x + 26, y + 28); g.closePath(); }); ol(RUIN.vaelthar.metal, () => { g.moveTo(x + 9, y + 18); g.lineTo(x + 8, y + 2); g.lineTo(cx, y - 3); g.lineTo(x + 24, y + 2); g.lineTo(x + 23, y + 18); g.closePath(); }); drawCivSymbol(g, 'vaelthar', cx, y + 8, 5, '#3a1a10', 1.2); break;
    case 'statue': { // a kneeling stag, antlers snapped
      const C = RUIN.sylvaren; ol(C.stone, () => g.ellipse(cx + 2, y + 21, 11, 6, 0, 0, 7)); ol(C.stone, () => { g.moveTo(x + 8, y + 18); g.lineTo(x + 4, y + 6); g.lineTo(x + 10, y + 4); g.lineTo(x + 13, y + 16); g.closePath(); });
      g.strokeStyle = '#1a1208'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 6, y + 5); g.lineTo(x + 2, y - 2); g.moveTo(x + 9, y + 4); g.lineTo(x + 12, y - 1); g.stroke(); g.strokeStyle = C.edge; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x + 6, y + 5); g.lineTo(x + 2, y - 2); g.moveTo(x + 9, y + 4); g.lineTo(x + 12, y - 1); g.stroke();
      g.fillStyle = '#4a7a3a'; g.beginPath(); g.ellipse(x + 7, y + 7, 2, 1.2, 0.4, 0, 7); g.fill(); break;
    }
    case 'graves': [[x + 7, y + 22], [x + 18, y + 25], [x + 25, y + 17]].forEach(([gx, gy], i) => { ol('#5a6a4a', () => g.ellipse(gx, gy, 6, 3.5, 0, 0, 7)); ol(['#3a3034', '#7a7e86', '#b8b4a0'][i], () => g.rect(gx - 2, gy - 9, 4, 7)); }); break;
    default: drawCivSymbol(g, s.civ, cx, y + 16, 7, P.mark);
  }
  if (read || pact) { // a faint shimmer once read; brighter when the story needs it
    const pu = 0.5 + 0.5 * Math.sin(t / 700 + s.x * 3);
    g.fillStyle = pact ? `rgba(255,220,120,${0.55 + pu * 0.35})` : `rgba(200,176,255,${0.18 + pu * 0.15})`;
    g.beginPath(); g.arc(cx + 11, y + 2, pact ? 3 : 2, 0, 7); g.fill();
  }
  g.restore();
}
