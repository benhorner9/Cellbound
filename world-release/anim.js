// Cellbound character animation: one pose library for every skill, shared by the 2D and 3D views. No DOM.
// A pose is a set of angles (radians) and amounts:
//   arm / armL  how far the front / back arm is raised: 0 hangs down, PI/2 points forward, PI points straight up
//   lean        upper body tilt toward the work (+ forward, - back)
//   crouch      knee bend, 0 standing to 1 deep
//   bend        how the held tool angles away from the line of the arm (+ curls forward/up)
// Each activity is a loop of keyframes over one stroke; `impact` is the moment the stroke lands (chips, sparks, splash).
'use strict';

// Tool drawn in the hand for each activity (combat uses the equipped weapon instead).
const ANIM_TOOL = { chop: 'axe', mine: 'pickaxe', net: 'net', rod: 'rod', harpoon: 'harpoon', cook: 'pan', smelt: 'tongs', hammer: 'hammer', bench: 'knife', eat: 'food' };
// What flies off when the stroke lands: [colour, count, kind]
const ANIM_FX = { chop: ['#c89a5a', 6, 'chips'], mine: ['#a8a098', 7, 'chips'], net: ['#cfe8ff', 8, 'splash'], rod: ['#cfe8ff', 5, 'splash'], harpoon: ['#cfe8ff', 9, 'splash'], cook: ['#e8e8e8', 4, 'steam'], smelt: ['#ffb040', 7, 'sparks'], hammer: ['#ffd060', 8, 'sparks'], bench: ['#b89060', 3, 'chips'] };

// Keyframes: [phase 0..1, { arm, armL, lean, crouch, bend }]. Missing values carry over from the previous key.
const K = (phase, pose) => [phase, pose];
const ANIMS = {
  // Two-handed axe: wind up over the shoulder, swing level into the trunk, wrench it free.
  chop: { twoHand: true, impact: 0.5, keys: [
    K(0, { arm: 1.1, armL: 1.0, lean: 0.05, crouch: 0.1, bend: 0.5 }), K(0.3, { arm: 2.7, armL: 2.5, lean: -0.18, crouch: 0.05, bend: 0.9 }),
    K(0.5, { arm: 1.35, armL: 1.25, lean: 0.28, crouch: 0.25, bend: 0.25 }), K(0.62, { arm: 1.3, armL: 1.2, lean: 0.3, crouch: 0.25, bend: 0.25 }),
    K(1, { arm: 1.1, armL: 1.0, lean: 0.05, crouch: 0.1, bend: 0.5 })] },
  // Pickaxe: high overhead, drive it down into the rock with the knees.
  mine: { twoHand: true, impact: 0.52, keys: [
    K(0, { arm: 1.0, armL: 0.9, lean: 0.1, crouch: 0.1, bend: 1.2 }), K(0.32, { arm: 3.0, armL: 2.85, lean: -0.22, crouch: 0, bend: 1.4 }),
    K(0.52, { arm: 0.75, armL: 0.7, lean: 0.42, crouch: 0.45, bend: 1.0 }), K(0.66, { arm: 0.8, armL: 0.75, lean: 0.38, crouch: 0.4, bend: 1.0 }),
    K(1, { arm: 1.0, armL: 0.9, lean: 0.1, crouch: 0.1, bend: 1.2 })] },
  // Hand net: crouch, dip it into the water, sweep, lift the catch out.
  net: { twoHand: false, impact: 0.3, keys: [
    K(0, { arm: 1.7, armL: 0.5, lean: 0, crouch: 0.1, bend: 0.2 }), K(0.3, { arm: 0.55, armL: 0.9, lean: 0.45, crouch: 0.6, bend: 0.6 }),
    K(0.6, { arm: 0.75, armL: 0.95, lean: 0.4, crouch: 0.6, bend: 0.7 }), K(0.85, { arm: 1.9, armL: 0.6, lean: -0.05, crouch: 0.15, bend: 0.1 }),
    K(1, { arm: 1.7, armL: 0.5, lean: 0, crouch: 0.1, bend: 0.2 })] },
  // Rod: quick cast from behind the head, then a still wait with small tugs, then a sharp strike to hook.
  rod: { twoHand: false, impact: 0.18, line: true, keys: [
    K(0, { arm: 2.6, armL: 0.9, lean: -0.12, crouch: 0, bend: 0.4 }), K(0.18, { arm: 1.05, armL: 1.0, lean: 0.15, crouch: 0.05, bend: 0.5 }),
    K(0.5, { arm: 1.15, armL: 1.0, lean: 0.08, crouch: 0.05, bend: 0.5 }), K(0.58, { arm: 1.05, armL: 1.0, lean: 0.12, crouch: 0.05, bend: 0.5 }),
    K(0.8, { arm: 1.15, armL: 1.0, lean: 0.08, crouch: 0.05, bend: 0.5 }), K(0.9, { arm: 2.0, armL: 1.1, lean: -0.15, crouch: 0, bend: 0.3 }),
    K(1, { arm: 2.6, armL: 0.9, lean: -0.12, crouch: 0, bend: 0.4 })] },
  // Harpoon: raise both hands, hold the aim, stab down into the water.
  harpoon: { twoHand: true, impact: 0.62, keys: [
    K(0, { arm: 1.3, armL: 1.2, lean: 0.05, crouch: 0.1, bend: -0.7 }), K(0.35, { arm: 2.2, armL: 2.0, lean: -0.1, crouch: 0.05, bend: -1.2 }),
    K(0.5, { arm: 2.15, armL: 1.95, lean: -0.08, crouch: 0.05, bend: -1.2 }), K(0.62, { arm: 0.6, armL: 0.55, lean: 0.5, crouch: 0.4, bend: -0.1 }),
    K(0.75, { arm: 0.65, armL: 0.6, lean: 0.45, crouch: 0.4, bend: -0.1 }), K(1, { arm: 1.3, armL: 1.2, lean: 0.05, crouch: 0.1, bend: -0.7 })] },
  // Cooking: pan held out over the heat, a toss, the other hand stirring.
  cook: { twoHand: false, impact: 0.5, keys: [
    K(0, { arm: 1.25, armL: 1.1, lean: 0.15, crouch: 0.05, bend: 1.3 }), K(0.4, { arm: 1.15, armL: 1.35, lean: 0.18, crouch: 0.05, bend: 1.4 }),
    K(0.5, { arm: 1.6, armL: 1.2, lean: 0.1, crouch: 0.05, bend: 1.0 }), K(0.6, { arm: 1.2, armL: 1.0, lean: 0.15, crouch: 0.05, bend: 1.4 }),
    K(1, { arm: 1.25, armL: 1.1, lean: 0.15, crouch: 0.05, bend: 1.3 })] },
  // Smelting: tongs push the ore into the furnace mouth, the other hand works the bellows.
  smelt: { twoHand: false, impact: 0.45, keys: [
    K(0, { arm: 1.0, armL: 0.6, lean: 0.05, crouch: 0.15, bend: 0.3 }), K(0.45, { arm: 1.45, armL: 0.3, lean: 0.35, crouch: 0.3, bend: 0.1 }),
    K(0.6, { arm: 1.4, armL: 0.7, lean: 0.32, crouch: 0.3, bend: 0.1 }), K(1, { arm: 1.0, armL: 0.6, lean: 0.05, crouch: 0.15, bend: 0.3 })] },
  // Smithing: tongs hold the bar on the anvil, two hammer blows per stroke.
  hammer: { twoHand: false, impact: 0.3, impact2: 0.8, keys: [
    K(0, { arm: 2.5, armL: 1.35, lean: 0.1, crouch: 0.1, bend: 1.4 }), K(0.3, { arm: 0.9, armL: 1.35, lean: 0.32, crouch: 0.2, bend: 1.2 }),
    K(0.5, { arm: 2.4, armL: 1.35, lean: 0.12, crouch: 0.1, bend: 1.4 }), K(0.8, { arm: 0.9, armL: 1.35, lean: 0.32, crouch: 0.2, bend: 1.2 }),
    K(1, { arm: 2.5, armL: 1.35, lean: 0.1, crouch: 0.1, bend: 1.4 })] },
  // Workbench: cutting and stitching at waist height, small back-and-forth strokes.
  bench: { twoHand: false, impact: 0.25, keys: [
    K(0, { arm: 0.95, armL: 1.05, lean: 0.3, crouch: 0.1, bend: 1.0 }), K(0.25, { arm: 1.3, armL: 1.05, lean: 0.34, crouch: 0.1, bend: 0.7 }),
    K(0.5, { arm: 0.95, armL: 1.1, lean: 0.3, crouch: 0.1, bend: 1.0 }), K(0.75, { arm: 1.3, armL: 1.1, lean: 0.34, crouch: 0.1, bend: 0.7 }),
    K(1, { arm: 0.95, armL: 1.05, lean: 0.3, crouch: 0.1, bend: 1.0 })] },
  // Eating (Vitality): food up to the mouth, a bite, arm back down.
  eat: { twoHand: false, once: true, keys: [
    K(0, { arm: 0.3, armL: 0.1, lean: 0, crouch: 0, bend: 0 }), K(0.35, { arm: 2.55, armL: 0.15, lean: -0.08, crouch: 0, bend: 0.4 }),
    K(0.6, { arm: 2.45, armL: 0.15, lean: -0.05, crouch: 0, bend: 0.4 }), K(1, { arm: 0.3, armL: 0.1, lean: 0, crouch: 0, bend: 0 })] },
};
// Combat swings by weapon family (Attack, Strength, Defence): the wind-up and follow-through change with the weapon.
// Combat style adds its own stance: Strength commits the body into the blow, Defence keeps the off arm up as a guard.
const SWINGS = {
  fists: [[0, { arm: 1.2, bend: 0 }], [0.45, { arm: 1.55, bend: 0 }], [1, { arm: 1.2, bend: 0 }]],
  dagger: [[0, { arm: 1.1, bend: 0.2 }], [0.35, { arm: 0.8, bend: 0.4 }], [0.55, { arm: 1.6, bend: 0 }], [1, { arm: 1.1, bend: 0.2 }]],
  spear: [[0, { arm: 1.1, bend: 0.35 }], [0.35, { arm: 0.9, bend: 0.6 }], [0.55, { arm: 1.55, bend: 0 }], [1, { arm: 1.1, bend: 0.35 }]],
  sword: [[0, { arm: 1.2, bend: 0.6 }], [0.35, { arm: 2.6, bend: 0.9 }], [0.55, { arm: 0.9, bend: 0.3 }], [1, { arm: 1.2, bend: 0.6 }]],
  waraxe: [[0, { arm: 1.2, bend: 0.6 }], [0.4, { arm: 2.9, bend: 1.0 }], [0.6, { arm: 0.6, bend: 0.2 }], [1, { arm: 1.2, bend: 0.6 }]],
  mace: [[0, { arm: 1.2, bend: 0.6 }], [0.4, { arm: 2.8, bend: 0.9 }], [0.6, { arm: 0.7, bend: 0.3 }], [1, { arm: 1.2, bend: 0.6 }]],
  greatsword: [[0, { arm: 1.0, bend: 0.5 }], [0.42, { arm: 3.0, bend: 1.0 }], [0.62, { arm: 0.5, bend: 0.2 }], [1, { arm: 1.0, bend: 0.5 }]],
};
const SWING_IMPACT = { fists: 0.45, dagger: 0.55, spear: 0.55, sword: 0.55, waraxe: 0.6, mace: 0.6, greatsword: 0.62 };
const TWO_HANDED_FAMILIES = ['greatsword', 'waraxe'];

const smooth = (x) => x * x * (3 - 2 * x);
function sampleKeys(keys, phase) {
  const out = {};
  let i = 0; while (i < keys.length - 2 && phase > keys[i + 1][0]) i++;
  const [p0, a] = keys[i], [p1, b] = keys[i + 1], k = p1 > p0 ? smooth(Math.min(1, Math.max(0, (phase - p0) / (p1 - p0)))) : 0;
  const full = (o) => { const r = {}; keys.slice(0, keys.indexOf(o) + 1).forEach(([, kv]) => Object.assign(r, kv)); return r; };
  const A = full(keys[i]), B = Object.assign({}, A, full(keys[i + 1]));
  Object.keys(B).forEach((n) => { out[n] = A[n] + (B[n] - A[n]) * k; });
  return out;
}

// The pose for an activity (from activityOf()) at time t, given when the current stroke started (ms).
// Returns { arm, armL, lean, crouch, bend, tool, twoHand, line, phase, impacts: [phases], guard }.
function poseFor(act, t, start) {
  const base = { arm: 0.15, armL: 0.15, lean: 0, crouch: 0, bend: 0.3, tool: null, twoHand: false, line: false, guard: false, impacts: [] };
  if (!act) return { ...base, phase: 0 };
  const cycle = Math.max(300, act.cycle || 1200);
  let phase = (t - start) / cycle;
  if (act.kind === 'attack') {
    // only animate the swing itself, then hold a ready stance until the next one
    const fam = SWINGS[act.family] ? act.family : 'fists', dur = Math.min(cycle, 700) / cycle;
    const p = phase - Math.floor(phase), sw = p < dur ? p / dur : 1;
    const s = sampleKeys(SWINGS[fam], sw);
    const commit = act.style === 'strength' ? 1.4 : act.style === 'defence' ? 0.6 : 1;
    const strike = Math.max(0, Math.sin(sw * Math.PI));
    return { ...base, ...s, lean: (s.arm < 1 ? 0.25 : 0.05) * commit * strike + 0.06, crouch: 0.15 + (act.style === 'strength' ? 0.1 : 0), armL: act.style === 'defence' ? 1.6 : TWO_HANDED_FAMILIES.includes(fam) ? s.arm - 0.15 : 0.6, guard: act.style === 'defence', twoHand: TWO_HANDED_FAMILIES.includes(fam), tool: 'weapon', family: fam, phase: sw, impacts: [SWING_IMPACT[fam] || 0.55] };
  }
  const A = ANIMS[act.kind]; if (!A) return { ...base, phase: 0 };
  phase = A.once ? Math.min(1, Math.max(0, phase)) : phase - Math.floor(phase);
  return { ...base, ...sampleKeys(A.keys, phase), tool: ANIM_TOOL[act.kind], twoHand: !!A.twoHand, line: !!A.line, phase, impacts: [A.impact, A.impact2].filter((x) => x !== undefined) };
}
// Idle and walking: arms swing opposite to the legs, a little breathing when still.
function idlePose(t, moving) {
  const w = moving ? Math.sin(t / 90) : 0;
  return { arm: 0.15 + w * 0.45, armL: 0.15 - w * 0.45, lean: moving ? 0.06 : Math.sin(t / 900) * 0.015, crouch: 0, bend: 0.3, tool: null, twoHand: false, line: false, guard: false, impacts: [], phase: 0, walk: w };
}
// Did a stroke land between two frames? Used to fire chips, sparks and splashes exactly once per impact.
function impactBetween(pose, prevPhase) {
  if (!pose.impacts.length) return false;
  return pose.impacts.some((ip) => (prevPhase <= pose.phase ? prevPhase < ip && pose.phase >= ip : prevPhase < ip || pose.phase >= ip));
}
