// Where players should be and what the computer-controlled side should do: formation anchors
// that shift with the ball, pressing, marking, goalkeeping, and the autopilot that steers a
// computer-controlled ball carrier (pass when pressed, shoot when close, dribble toward goal).
// Nothing here draws or owns state; it only answers questions about a world snapshot.
import { BALL, FORMATION, GOAL_HALF, PITCH, PLAYER } from './config.js';

function anchorOf(player, ball) {
  const base = FORMATION[player.slot];
  const home = player.team === 'home';
  const fx = home ? base.x : 1 - base.x;
  const ax = PITCH.x + fx * PITCH.width;
  const ay = PITCH.y + base.y * PITCH.height;
  if (base.role === 'GK') return { x: ax, y: ay };
  // The shape leans toward the ball: defenders drop, forwards push up, everyone drifts to it.
  const lean = (ball.x - (PITCH.x + PITCH.width / 2)) / PITCH.width;
  const push = base.role === 'FW' ? 0.16 : base.role === 'DF' ? -0.06 : 0.05;
  const shiftX = (home ? 1 : -1) * (lean * 90 + push * PITCH.width * 0.35);
  const shiftY = (ball.y - ay) * 0.22;
  return { x: ax + shiftX, y: ay + shiftY };
}

function goalTarget(player) {
  // The goal this player attacks: home attacks the right goal, away the left.
  const gx = player.team === 'home' ? PITCH.x + PITCH.width : PITCH.x;
  return { x: gx, y: PITCH.y + PITCH.height / 2 };
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Where `player` should run to right now, given the world snapshot `w`. */
export function targetFor(player, w) {
  const ball = w.ball;
  const mine = ball.owner && ball.owner.team === player.team;
  const anchor = anchorOf(player, ball);
  if (FORMATION[player.slot].role === 'GK') {
    // Track the ball along the goal line; rush out when it comes close.
    const goalX = player.team === 'home' ? PITCH.x + 16 : PITCH.x + PITCH.width - 16;
    const cy = PITCH.y + PITCH.height / 2;
    const ty = Math.max(cy - GOAL_HALF - 30, Math.min(cy + GOAL_HALF + 30, ball.y));
    const d = dist(ball, { x: goalX, y: ty });
    if (ball.owner === null && d < 170) return { x: ball.x, y: ball.y };
    return { x: goalX, y: ty };
  }
  if (mine) {
    if (ball.owner === player) return null; // the carrier is steered by its controller
    // Support: stay goal-side of the ball, spread across the pitch.
    const goal = goalTarget(player);
    const t = 0.35;
    return {
      x: ball.x + (goal.x - ball.x) * t + (player.slot % 2 === 0 ? -60 : 60),
      y: anchor.y * 0.6 + ball.y * 0.4,
    };
  }
  // Defending: the nearest outfield player presses the carrier; the rest hold shape.
  const presser = nearestOutfield(w, player.team, ball);
  if (presser === player) return { x: ball.x, y: ball.y };
  return anchor;
}

function nearestOutfield(w, team, point) {
  let best = null;
  let bestD = Infinity;
  for (const p of w.players) {
    if (p.team !== team || FORMATION[p.slot].role === 'GK') continue;
    const d = dist(p, point);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/**
 * The autopilot's decision for a computer-controlled carrier: { move, pass, shoot }.
 * It dribbles toward the goal, passes when an opponent closes in, shoots when in range.
 */
export function autopilotCarrier(player, w, random) {
  const goal = goalTarget(player);
  const toGoal = { x: goal.x - player.x, y: goal.y - player.y };
  const dGoal = Math.hypot(toGoal.x, toGoal.y);
  let press = Infinity;
  for (const p of w.players) {
    if (p.team === player.team) continue;
    press = Math.min(press, dist(p, player));
  }
  const decision = { move: { x: toGoal.x / (dGoal || 1), y: toGoal.y / (dGoal || 1) }, pass: false, shoot: false };
  if (dGoal < 250 && Math.abs(player.y - (PITCH.y + PITCH.height / 2)) < 130) {
    decision.shoot = true;
    return decision;
  }
  if (press < 55 && random() < 0.7) {
    decision.pass = true;
    return decision;
  }
  if (press < 90) decision.move = { x: decision.move.x * 0.7, y: decision.move.y - 0.5 * Math.sign(player.y - (PITCH.y + PITCH.height / 2)) };
  return decision;
}

/** The teammate a pass should go to: best aligned with `dir`, preferring forward, open players. */
export function passTarget(carrier, w, dir) {
  let best = null;
  let bestScore = -Infinity;
  for (const p of w.players) {
    if (p.team !== carrier.team || p === carrier || FORMATION[p.slot].role === 'GK') continue;
    const dx = p.x - carrier.x;
    const dy = p.y - carrier.y;
    const d = Math.hypot(dx, dy) || 1;
    const align = (dx * dir.x + dy * dir.y) / d;
    if (align < -0.2) continue;
    let pressure = 0;
    for (const q of w.players) if (q.team !== carrier.team) pressure += Math.max(0, 1 - dist(q, p) / 120);
    const score = align * 2 - d / 500 - pressure * 0.6 + (p.slot >= 3 ? 0.25 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

/** How fast the ball must travel to reach `to` from `from` (lead the receiver slightly). */
export function passVelocity(from, to, lead) {
  const tx = to.x + (lead ? lead.x : 0);
  const ty = to.y + (lead ? lead.y : 0);
  const dx = tx - from.x;
  const dy = ty - from.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = Math.min(BALL.passSpeed, 320 + d * 0.9);
  return { x: (dx / d) * speed, y: (dy / d) * speed };
}

export { FORMATION };
export const PLAYER_SPEED = PLAYER.speed;
