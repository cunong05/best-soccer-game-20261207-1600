// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The pitch rectangle, inside the stands. Goals sit on its left and right edges. */
export const PITCH = { x: 90, y: 100, width: 1100, height: 520 };
export const GOAL_HALF = 42; // half the goal mouth, in pixels
export const GOAL_DEPTH = 26;

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A real second of play is this many seconds on the match clock (180 s of play = 90:00). */
export const CLOCK_RATE = 30;
/** Real seconds of play in a half; the match is two halves. */
export const HALF_SECONDS = 90;

export const PLAYER = {
  radius: 13,
  speed: 235,
  sprintSpeed: 325,
  sprintDrain: 26, // stamina per second while sprinting
  staminaRegen: 12,
  accel: 2600,
  tackleRadius: 22,
  tackleTime: 0.4, // seconds pressed on the carrier before the ball is won
  trapRadius: 20,
};

export const BALL = {
  radius: 8,
  friction: 1.35, // rolling deceleration, per second of speed
  passSpeed: 560,
  shootSpeed: 830,
  shootRise: 210, // upward velocity of a shot, so it visibly rises
  gravity: 900, // pulls the ball's height back to the ground
  bounce: 0.45,
  maxSpeed: 950,
};

export const TEAMS = {
  home: { key: 'home', name: 'Ember Rovers', short: 'EMB', attack: 1, shirt: '#e5484d', trim: '#ffd166', keeper: '#f2c94c' },
  away: { key: 'away', name: 'Azure Tide', short: 'AZU', attack: -1, shirt: '#3b82f6', trim: '#eef1f5', keeper: '#2fbf71' },
};

/** Formation anchors as fractions of the pitch (home team attacks right; away mirrors x). */
export const FORMATION = [
  { role: 'GK', x: 0.04, y: 0.5 },
  { role: 'DF', x: 0.28, y: 0.26 },
  { role: 'DF', x: 0.28, y: 0.74 },
  { role: 'FW', x: 0.52, y: 0.34 },
  { role: 'FW', x: 0.52, y: 0.66 },
];

export const PALETTE = {
  backdrop: '#0c1f14',
  stripeA: '#2e8b47',
  stripeB: '#27913f',
  line: 'rgba(255,255,255,0.92)',
  net: 'rgba(255,255,255,0.55)',
  stand: '#14261b',
  panel: 'rgba(12,20,15,0.88)',
  text: '#eef1f5',
  muted: '#aab4ad',
  gold: '#f2c94c',
  ball: '#f8fafc',
  crowd: ['#f2c94c', '#e5484d', '#3b82f6', '#f8fafc', '#ff8a5c', '#7dd3a8'],
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'pocket-cup-soccer.best';
