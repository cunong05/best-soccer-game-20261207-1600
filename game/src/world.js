// The game's rules and state, with no drawing and no browser in it: two teams of five, the ball,
// passing, shooting, tackling, stamina, the clock, halves, goals and restarts. step() advances
// one fixed step and returns what happened as bit flags, so the caller can react without the
// world knowing about screens or sound. Nothing here allocates after createWorld returns.
import { BALL, CLOCK_RATE, FORMATION, GOAL_DEPTH, GOAL_HALF, HALF_SECONDS, PITCH, PLAYER, STEP, TEAMS } from './config.js';
import { autopilotCarrier, passTarget, passVelocity, targetFor } from './tactics.js';

export const EVENT_GOAL = 1;
export const EVENT_SAVE = 2;
export const EVENT_OVER = 4;
export const EVENT_HALFTIME = 8;
export const EVENT_KICK = 16;
export const EVENT_WHISTLE = 32;

export const PHASE_PLAY = 'play';
export const PHASE_CELEBRATE = 'celebrate';
export const PHASE_HALFTIME = 'halftime';
export const PHASE_FULLTIME = 'fulltime';

const CROSSBAR_Z = 46;
const CELEBRATE_SECONDS = 2.6;
const HALFTIME_SECONDS = 3;
const CONFETTI_N = 90;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function createWorld(random) {
  const players = [];
  for (const team of ['home', 'away']) {
    for (let slot = 0; slot < FORMATION.length; slot += 1) {
      players.push({
        team, slot,
        x: 0, y: 0, vx: 0, vy: 0,
        fx: team === 'home' ? 1 : -1, fy: 0,
        stamina: 100, tackleMark: 0,
      });
    }
  }
  const ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: 'home', kickCooldown: 0 };
  const confetti = [];
  for (let i = 0; i < CONFETTI_N; i += 1) confetti.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, color: '#fff' });
  const state = {
    players, ball, confetti,
    score: { home: 0, away: 0 },
    elapsed: 0, half: 1,
    phase: PHASE_PLAY, phaseTimer: 0,
    scorer: null, controlled: null,
    tackleProgress: 0, excitement: 0, freeze: 0,
  };

  function formationSpot(player) {
    const base = FORMATION[player.slot];
    const fx = player.team === 'home' ? base.x : 1 - base.x;
    return { x: PITCH.x + fx * PITCH.width, y: PITCH.y + base.y * PITCH.height };
  }

  function kickoff(team) {
    for (const p of players) {
      const spot = formationSpot(p);
      p.x = spot.x;
      p.y = spot.y;
      p.vx = 0;
      p.vy = 0;
      p.fx = p.team === 'home' ? 1 : -1;
      p.fy = 0;
      p.stamina = 100;
    }
    // The kickoff taker stands beside the ball at the centre spot.
    const taker = players.find((p) => p.team === team && p.slot === 3);
    taker.x = PITCH.x + PITCH.width / 2 - (team === 'home' ? 26 : -26);
    taker.y = PITCH.y + PITCH.height / 2;
    ball.x = PITCH.x + PITCH.width / 2;
    ball.y = PITCH.y + PITCH.height / 2;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.owner = taker;
    ball.lastTouch = team;
    ball.kickCooldown = 0.4;
    state.tackleProgress = 0;
    state.phase = PHASE_PLAY;
    state.phaseTimer = 0;
  }

  function reset() {
    state.score.home = 0;
    state.score.away = 0;
    state.elapsed = 0;
    state.half = 1;
    state.scorer = null;
    state.excitement = 0;
    state.freeze = 0;
    for (const c of confetti) c.active = false;
    kickoff('home');
  }

  function goalMouthY() {
    return PITCH.y + PITCH.height / 2;
  }

  function burstConfetti(x, y, team) {
    const colors = team === 'home' ? ['#e5484d', '#ffd166', '#f8fafc'] : ['#3b82f6', '#eef1f5', '#f2c94c'];
    for (const c of confetti) {
      c.active = true;
      c.x = x;
      c.y = y;
      c.vx = (random() - 0.5) * 420;
      c.vy = -random() * 320 - 60;
      c.life = 1.4 + random() * 0.8;
      c.color = colors[(random() * colors.length) | 0];
    }
  }

  function awardThrowIn(atX, atY) {
    const team = ball.lastTouch === 'home' ? 'away' : 'home';
    let best = null;
    let bestD = Infinity;
    for (const p of players) {
      if (p.team !== team || FORMATION[p.slot].role === 'GK') continue;
      const d = dist(p, { x: atX, y: atY });
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    ball.x = clamp(atX, PITCH.x + 10, PITCH.x + PITCH.width - 10);
    ball.y = clamp(atY, PITCH.y + 16, PITCH.y + PITCH.height - 16);
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.owner = best;
    ball.lastTouch = team;
    ball.kickCooldown = 0.4;
    state.freeze = 0.5;
  }

  function awardGoalKick(defending) {
    const keeper = players.find((p) => p.team === defending && FORMATION[p.slot].role === 'GK');
    ball.x = keeper.x;
    ball.y = keeper.y;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.owner = keeper;
    ball.lastTouch = defending;
    ball.kickCooldown = 0.4;
    state.freeze = 0.5;
  }

  function doGoal(team) {
    state.score[team] += 1;
    state.scorer = team;
    state.phase = PHASE_CELEBRATE;
    state.phaseTimer = CELEBRATE_SECONDS;
    state.excitement = 1;
    burstConfetti(ball.x, ball.y, team);
    ball.owner = null;
    ball.vx = 0;
    ball.vy = 0;
  }

  function movePlayer(p, tx, ty, dt, sprint) {
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    const want = (sprint && p.stamina > 0 ? PLAYER.sprintSpeed : PLAYER.speed) * (p.stamina < 25 ? 0.85 : 1);
    let vx = 0;
    let vy = 0;
    if (d > 4) {
      vx = (dx / d) * want;
      vy = (dy / d) * want;
    }
    p.vx += clamp(vx - p.vx, -PLAYER.accel * dt, PLAYER.accel * dt);
    p.vy += clamp(vy - p.vy, -PLAYER.accel * dt, PLAYER.accel * dt);
    p.x = clamp(p.x + p.vx * dt, PITCH.x - GOAL_DEPTH, PITCH.x + PITCH.width + GOAL_DEPTH);
    p.y = clamp(p.y + p.vy * dt, PITCH.y - 14, PITCH.y + PITCH.height + 14);
    if (Math.hypot(p.vx, p.vy) > 30) {
      const len = Math.hypot(p.vx, p.vy);
      p.fx = p.vx / len;
      p.fy = p.vy / len;
    }
    if (sprint && d > 4 && p.stamina > 0) p.stamina = Math.max(0, p.stamina - PLAYER.sprintDrain * dt);
    else p.stamina = Math.min(100, p.stamina + PLAYER.staminaRegen * dt);
  }

  function controlledPlayer() {
    if (ball.owner && ball.owner.team === 'home' && FORMATION[ball.owner.slot].role !== 'GK') return ball.owner;
    let best = null;
    let bestD = Infinity;
    for (const p of players) {
      if (p.team !== 'home' || FORMATION[p.slot].role === 'GK') continue;
      const d = dist(p, ball);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  function tryPass(carrier, clickPoint) {
    let dir = { x: carrier.fx, y: carrier.fy };
    if (clickPoint) {
      const dx = clickPoint.x - carrier.x;
      const dy = clickPoint.y - carrier.y;
      const d = Math.hypot(dx, dy) || 1;
      dir = { x: dx / d, y: dy / d };
    }
    const target = passTarget(carrier, state, dir);
    if (!target) return false;
    const lead = { x: target.vx * 0.25, y: target.vy * 0.25 };
    const v = passVelocity(carrier, target, lead);
    ball.owner = null;
    ball.vx = v.x;
    ball.vy = v.y;
    ball.vz = 0;
    ball.lastTouch = carrier.team;
    ball.kickCooldown = 0.25;
    return true;
  }

  function tryShoot(shooter) {
    const cy = goalMouthY();
    const goalX = shooter.team === 'home' ? PITCH.x + PITCH.width : PITCH.x;
    const spread = (random() - 0.5) * (GOAL_HALF * 1.4);
    const tx = goalX;
    const ty = clamp(cy + spread, cy - GOAL_HALF + 6, cy + GOAL_HALF - 6);
    const dx = tx - shooter.x;
    const dy = ty - shooter.y;
    const d = Math.hypot(dx, dy) || 1;
    ball.owner = null;
    ball.vx = (dx / d) * BALL.shootSpeed;
    ball.vy = (dy / d) * BALL.shootSpeed;
    ball.vz = BALL.shootRise * (0.7 + random() * 0.6);
    ball.lastTouch = shooter.team;
    ball.kickCooldown = 0.3;
    return true;
  }

  /** One fixed step. `control` steers the home side's controlled player (or its autopilot). */
  function step(dt, control) {
    let events = 0;
    if (state.phase === PHASE_CELEBRATE) {
      state.phaseTimer -= dt;
      updateConfetti(dt);
      state.excitement = Math.max(0, state.excitement - dt * 0.3);
      if (state.phaseTimer <= 0) kickoff(state.scorer === 'home' ? 'away' : 'home');
      return events;
    }
    if (state.phase === PHASE_HALFTIME) {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        state.half = 2;
        kickoff('away');
      }
      return events;
    }
    if (state.phase === PHASE_FULLTIME) return events;
    if (state.freeze > 0) {
      state.freeze -= dt;
      return events;
    }

    state.elapsed += dt;
    state.excitement = Math.max(0, state.excitement - dt * 0.05);
    state.controlled = controlledPlayer();
    if (ball.kickCooldown > 0) ball.kickCooldown -= dt;

    // --- move the players -------------------------------------------------
    for (const p of players) {
      const isCarrier = ball.owner === p;
      const isControlled = p === state.controlled;
      if (isCarrier && isControlled && !control.autopilot) {
        const s = control.steer;
        const sprint = control.sprint && p.stamina > 0;
        movePlayer(p, p.x + s.x * 60, p.y + s.y * 60, dt, sprint);
      } else if (isCarrier) {
        const decision = autopilotCarrier(p, state, random);
        if (decision.shoot) tryShoot(p);
        else if (decision.pass) tryPass(p, null);
        else movePlayer(p, p.x + decision.move.x * 60, p.y + decision.move.y * 60, dt, false);
      } else {
        const target = targetFor(p, state);
        const pressing = target && ball.owner && ball.owner.team !== p.team && dist(p, ball) < 260;
        movePlayer(p, target.x, target.y, dt, pressing && FORMATION[p.slot].role !== 'GK');
      }
    }

    // --- the human's pass / shoot ----------------------------------------
    if (ball.owner && ball.owner.team === 'home' && ball.owner === state.controlled && !control.autopilot) {
      if (control.pass) {
        if (tryPass(ball.owner, control.clickPoint)) events |= EVENT_KICK;
      } else if (control.shoot) {
        if (tryShoot(ball.owner)) events |= EVENT_KICK;
      }
    }

    // --- tackling: an opponent pressed on the carrier wins the ball -------
    if (ball.owner && ball.kickCooldown <= 0) {
      let pressed = false;
      for (const p of players) {
        if (p.team === ball.owner.team) continue;
        if (dist(p, ball.owner) < PLAYER.tackleRadius) {
          pressed = true;
          break;
        }
      }
      if (pressed) {
        state.tackleProgress += dt;
        if (state.tackleProgress >= PLAYER.tackleTime) {
          let thief = null;
          let bestD = Infinity;
          for (const p of players) {
            if (p.team === ball.owner.team) continue;
            const d = dist(p, ball.owner);
            if (d < bestD) {
              bestD = d;
              thief = p;
            }
          }
          ball.owner = thief;
          ball.lastTouch = thief.team;
          ball.kickCooldown = 0.4;
          state.tackleProgress = 0;
          events |= EVENT_KICK;
        }
      } else {
        state.tackleProgress = Math.max(0, state.tackleProgress - dt * 2);
      }
    }

    // --- the ball ----------------------------------------------------------
    if (ball.owner) {
      const o = ball.owner;
      ball.x = o.x + o.fx * (PLAYER.radius + BALL.radius + 2);
      ball.y = o.y + o.fy * (PLAYER.radius + BALL.radius + 2);
      ball.z = 0;
      ball.vx = o.vx;
      ball.vy = o.vy;
      ball.vz = 0;
    } else {
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.z += ball.vz * dt;
      ball.vz -= BALL.gravity * dt;
      if (ball.z < 0) {
        ball.z = 0;
        ball.vz = -ball.vz * BALL.bounce;
        if (Math.abs(ball.vz) < 40) ball.vz = 0;
      }
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed > 0) {
        const ns = Math.max(0, speed - BALL.friction * speed * dt - 60 * dt);
        ball.vx = (ball.vx / speed) * ns;
        ball.vy = (ball.vy / speed) * ns;
      }
      // Trapping: a player the loose ball rolls into takes it.
      if (ball.kickCooldown <= 0) {
        let trapper = null;
        let bestD = Infinity;
        for (const p of players) {
          const d = dist(p, ball);
          const reach = FORMATION[p.slot].role === 'GK' ? PLAYER.trapRadius + 12 : PLAYER.trapRadius;
          if (d < reach && d < bestD && ball.z < 40) {
            bestD = d;
            trapper = p;
          }
        }
        if (trapper) {
          // A keeper smothers a shot on target instead of letting it through.
          if (FORMATION[trapper.slot].role === 'GK') events |= EVENT_SAVE;
          ball.owner = trapper;
          ball.lastTouch = trapper.team;
          ball.kickCooldown = 0.25;
          ball.vx = 0;
          ball.vy = 0;
          ball.vz = 0;
          ball.z = 0;
        }
      }
    }

    updateConfetti(dt);

    // --- goals, throw-ins and goal kicks ----------------------------------
    const cy = goalMouthY();
    const inMouth = Math.abs(ball.y - cy) < GOAL_HALF;
    if (ball.owner === null) {
      if (ball.x < PITCH.x && inMouth && ball.z < CROSSBAR_Z) {
        doGoal('away');
        return EVENT_GOAL;
      }
      if (ball.x > PITCH.x + PITCH.width && inMouth && ball.z < CROSSBAR_Z) {
        doGoal('home');
        return EVENT_GOAL;
      }
      if (ball.x < PITCH.x - 4) {
        awardGoalKick('home');
      } else if (ball.x > PITCH.x + PITCH.width + 4) {
        awardGoalKick('away');
      } else if (ball.y < PITCH.y - 4 || ball.y > PITCH.y + PITCH.height + 4) {
        awardThrowIn(ball.x, ball.y);
      }
    }

    // --- the clock ----------------------------------------------------------
    if (state.half === 1 && state.elapsed >= HALF_SECONDS) {
      state.phase = PHASE_HALFTIME;
      state.phaseTimer = HALFTIME_SECONDS;
      return EVENT_HALFTIME | EVENT_WHISTLE;
    }
    if (state.elapsed >= HALF_SECONDS * 2) {
      state.phase = PHASE_FULLTIME;
      state.phaseTimer = 0;
      return EVENT_OVER | EVENT_WHISTLE;
    }
    return events;
  }

  function updateConfetti(dt) {
    for (const c of confetti) {
      if (!c.active) continue;
      c.life -= dt;
      if (c.life <= 0) {
        c.active = false;
        continue;
      }
      c.vy += 500 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
    }
  }

  /** The match clock as mm:ss of game time. */
  function clockText() {
    const total = Math.floor(state.elapsed * CLOCK_RATE);
    const mm = String(Math.floor(total / 60)).padStart(2, '0');
    const ss = String(total % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  reset();
  return { state, reset, step, kickoff, clockText };
}
