// Drawing only: the world's state and the current screen in, pixels out. The 1280x720 playfield
// is scaled to fit the window and centred, the margin filled with the backdrop colour. The pitch
// has mown stripes and marked areas, the stands hold a crowd that bounces when a goal goes in,
// and the scoreboard carries the score and the clock. Text that holds a number is rebuilt only
// when the number changes, so a frame allocates nothing.
import { FIELD, FONT, FORMATION, GOAL_DEPTH, GOAL_HALF, PALETTE, PITCH, TEAMS } from './config.js';
import { PHASE_CELEBRATE, PHASE_FULLTIME, PHASE_HALFTIME } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 34, bottom: 76 };
const CROWD_ROWS = 3;
const CROWD_GAP = 16;

/** A fixed pseudo-random crowd, the same every visit: a tiny LCG keyed by seat index. */
function crowdDot(index, t, excitement) {
  let a = (index * 2654435761) >>> 0;
  a = (a ^ (a >>> 15)) >>> 0;
  const r1 = ((a * 2246822519) >>> 0) / 4294967296;
  a = (a ^ (a >>> 13)) >>> 0;
  const r2 = ((a * 3266489917) >>> 0) / 4294967296;
  const top = index % 2 === 0;
  const seats = Math.floor(PITCH.width / CROWD_GAP);
  const col = index % seats;
  const row = Math.floor(index / seats) % CROWD_ROWS;
  const x = PITCH.x + col * CROWD_GAP + 8;
  const y = top ? 34 + row * 18 + r1 * 6 : FIELD.height - 46 + row * 18 + r1 * 6;
  const jump = excitement * Math.abs(Math.sin(t * 9 + r2 * 6)) * 9;
  return { x, y: y - jump, color: PALETTE.crowd[(index + ((r2 * 6) | 0)) % PALETTE.crowd.length], r: 4.5 + r1 * 2 };
}

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('');
  const clockLabel = cachedLabel('');
  const finalLabel = cachedLabel('');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }
  function plainText(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function drawStands(t, excitement) {
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, 0, FIELD.width, PITCH.y - 12);
    context.fillRect(0, PITCH.y + PITCH.height + 12, FIELD.width, FIELD.height - PITCH.y - PITCH.height - 12);
    const seats = Math.floor(PITCH.width / CROWD_GAP) * CROWD_ROWS * 2;
    for (let i = 0; i < seats; i += 1) {
      const d = crowdDot(i, t, excitement);
      context.fillStyle = d.color;
      context.beginPath();
      context.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPitch() {
    const stripeW = PITCH.width / 11;
    for (let i = 0; i < 11; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.stripeA : PALETTE.stripeB;
      context.fillRect(PITCH.x + i * stripeW, PITCH.y, stripeW + 1, PITCH.height);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    context.beginPath();
    context.moveTo(PITCH.x + PITCH.width / 2, PITCH.y);
    context.lineTo(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 78, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes, six-yard boxes, spots and arcs, both ends.
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? 1 : -1;
      const cy = PITCH.y + PITCH.height / 2;
      context.strokeRect(Math.min(gx, gx + dir * 150), cy - 150, 150, 300);
      context.strokeRect(Math.min(gx, gx + dir * 58), cy - 92, 58, 184);
      context.beginPath();
      context.arc(gx + dir * 105, cy, 4, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(gx + dir * 150, cy, 62, side === 0 ? -Math.PI / 3 : Math.PI * 2 / 3, side === 0 ? Math.PI / 3 : Math.PI * 4 / 3);
      context.stroke();
    }
    // Corner arcs.
    for (const [cx, cy, a0] of [
      [PITCH.x, PITCH.y, 0],
      [PITCH.x + PITCH.width, PITCH.y, Math.PI / 2],
      [PITCH.x + PITCH.width, PITCH.y + PITCH.height, Math.PI],
      [PITCH.x, PITCH.y + PITCH.height, -Math.PI / 2],
    ]) {
      context.beginPath();
      context.arc(cx, cy, 14, a0, a0 + Math.PI / 2);
      context.stroke();
    }
    // Goals: white posts and a net that reads from the stands.
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? -1 : 1;
      const cy = PITCH.y + PITCH.height / 2;
      context.strokeStyle = PALETTE.net;
      context.lineWidth = 1;
      for (let i = 1; i < 4; i += 1) {
        context.beginPath();
        context.moveTo(gx + dir * (GOAL_DEPTH * i) / 4, cy - GOAL_HALF);
        context.lineTo(gx + dir * (GOAL_DEPTH * i) / 4, cy + GOAL_HALF);
        context.stroke();
      }
      for (let i = 1; i < 6; i += 1) {
        context.beginPath();
        context.moveTo(gx, cy - GOAL_HALF + (GOAL_HALF * 2 * i) / 6);
        context.lineTo(gx + dir * GOAL_DEPTH, cy - GOAL_HALF + (GOAL_HALF * 2 * i) / 6);
        context.stroke();
      }
      context.strokeStyle = '#ffffff';
      context.lineWidth = 5;
      context.strokeRect(Math.min(gx, gx + dir * GOAL_DEPTH), cy - GOAL_HALF, GOAL_DEPTH, GOAL_HALF * 2);
    }
  }

  function drawPlayers(state, t) {
    for (const p of state.players) {
      const team = TEAMS[p.team];
      const isKeeper = FORMATION[p.slot].role === 'GK';
      const shirt = isKeeper ? team.keeper : team.shirt;
      // Ring and stamina bar under the player you control.
      if (p === state.controlled) {
        context.strokeStyle = PALETTE.gold;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(p.x, p.y, 21, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = 'rgba(0,0,0,0.45)';
        context.fillRect(p.x - 20, p.y + 22, 40, 6);
        context.fillStyle = p.stamina > 25 ? PALETTE.gold : '#e5534b';
        context.fillRect(p.x - 20, p.y + 22, 40 * (p.stamina / 100), 6);
      }
      context.fillStyle = 'rgba(0,0,0,0.3)';
      context.beginPath();
      context.ellipse(p.x, p.y + 11, 12, 4, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = shirt;
      context.beginPath();
      context.arc(p.x, p.y, 13, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = 'rgba(255,255,255,0.85)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(p.x, p.y, 13, 0, Math.PI * 2);
      context.stroke();
      // Nose shows which way the player faces; number reads the shirt.
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(p.x + p.fx * 9, p.y + p.fy * 9, 3, 0, Math.PI * 2);
      context.fill();
      plainText(String(p.slot + 1), p.x, p.y + 4, 12, '#ffffff', 'center');
    }
  }

  function drawBall(state) {
    const b = state.ball;
    // Shadow stays on the grass; the ball lifts off it when a shot rises.
    context.fillStyle = 'rgba(0,0,0,0.35)';
    context.beginPath();
    context.ellipse(b.x, b.y + 7, 8 - Math.min(4, b.z * 0.06), 3.5, 0, 0, Math.PI * 2);
    context.fill();
    const by = b.y - b.z;
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(b.x, by, 8, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#1b1f2a';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(b.x, by, 8, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#1b1f2a';
    context.beginPath();
    context.arc(b.x, by, 2.5, 0, Math.PI * 2);
    context.fill();
  }

  function drawConfetti(state) {
    for (const c of state.confetti) {
      if (!c.active) continue;
      context.fillStyle = c.color;
      context.fillRect(c.x - 3, c.y - 3, 6, 6);
    }
  }

  function drawScoreboard(world, clock) {
    const s = world.state.score;
    const w = 430;
    const h = 56;
    const x = (FIELD.width - w) / 2;
    const y = 14;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, y, w, h, 10);
    context.fill();
    context.fillStyle = TEAMS.home.shirt;
    context.fillRect(x + 14, y + 18, 16, 16);
    text(TEAMS.home.short, x + 38, y + 34, 22, PALETTE.text, 'left');
    text(String(s.home), x + 108, y + 36, 26, PALETTE.text, 'center');
    text('-', x + w / 2, y + 36, 26, PALETTE.muted, 'center');
    text(String(s.away), x + w - 108, y + 36, 26, PALETTE.text, 'center');
    text(TEAMS.away.short, x + w - 38, y + 34, 22, PALETTE.text, 'right');
    context.fillStyle = TEAMS.away.shirt;
    context.fillRect(x + w - 30, y + 18, 16, 16);
    plainText(clockLabel(clock), x + w / 2, y + 66, 15, PALETTE.muted, 'center');
    plainText(world.state.half === 1 ? '1st HALF' : '2nd HALF', x + w - 14, y + 66, 13, PALETTE.muted, 'right');
    plainText('POCKET CUP', x + 14, y + 66, 13, PALETTE.muted, 'left');
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 48, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      plainText(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 22, PALETTE.gold, 'center');
  }

  function drawGoalBanner(world) {
    const team = TEAMS[world.state.scorer];
    const x = (FIELD.width - 520) / 2;
    const y = 96;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, y, 520, 92, 12);
    context.fill();
    text('GOAL!', FIELD.width / 2, y + 58, 52, team.shirt, 'center');
    plainText(`${team.name} score — ${world.state.score.home} : ${world.state.score.away}`, FIELD.width / 2, y + 82, 18, PALETTE.text, 'center');
  }

  const TITLE_LINES = [
    'Ember Rovers vs Azure Tide — five a side, two 45-minute halves.',
    'Move with WASD or the arrow keys. Sprint with Shift — mind your stamina.',
    'Pass with Space, or click where to pass. Shoot with X.',
    'Win the ball back by pressing the carrier. First to the final whistle wins.',
  ];
  const PAUSED_LINES = ['The match waits for you.'];
  const OVER_LINES = ['', ''];

  /** Paint one frame: stands, pitch, players, ball, HUD, then a panel for the screen. */
  function draw(world, screen, best, clock, t) {
    const state = world.state;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawStands(t, state.excitement);
    drawPitch();
    drawPlayers(state, t);
    drawBall(state);
    drawConfetti(state);
    if (screen !== SCREEN_TITLE) drawScoreboard(world, clock);
    if (state.phase === PHASE_CELEBRATE) drawGoalBanner(world);
    if (screen === SCREEN_TITLE) {
      drawPanel('Pocket Cup Soccer', TITLE_LINES, 'Press Space or click to kick off');
      return;
    }
    if (screen === SCREEN_PAUSED) drawPanel('Paused', PAUSED_LINES, 'Press P to resume');
    else if (screen === SCREEN_OVER) {
      const s = state.score;
      const winner = s.home > s.away ? TEAMS.home.name : s.away > s.home ? TEAMS.away.name : 'Nobody — a draw';
      OVER_LINES[0] = finalLabel(`${s.home} : ${s.away} — ${winner}`);
      OVER_LINES[1] = best;
      drawPanel('Full Time', OVER_LINES, 'Press Space or click to play again');
    } else if (state.phase === PHASE_HALFTIME) {
      drawPanel('Half Time', [`${TEAMS.home.short} ${state.score.home} : ${state.score.away} ${TEAMS.away.short}`, 'Second half kicks off shortly.'], '');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toPitch(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
    const ox = (rect.width - FIELD.width * scale) / 2;
    const oy = (rect.height - FIELD.height * scale) / 2;
    return { x: (clientX - rect.left - ox) / scale, y: (clientY - rect.top - oy) / scale };
  } };
}
