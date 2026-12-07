// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and full time. Behind the title the match
// already plays itself, both teams on autopilot, so the pitch is alive before you kick off.
//
// ?seed=N fixes the match. ?shot=kickoff|play|goal|fulltime (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_GOAL, EVENT_HALFTIME, EVENT_KICK, EVENT_OVER, EVENT_WHISTLE } from './world.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { playCheer, playKick, playWhistle } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, scene.best, world.clockText(), 12);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, renderer.toPitch);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Ember Rovers kick off.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const s = world.state.score;
    const line = `Last result: Ember Rovers ${s.home} : ${s.away} Azure Tide`;
    if (line !== best) {
      best = line;
      saveBest(best);
    }
    announce(`Full time. Ember Rovers ${s.home}, Azure Tide ${s.away}.`);
  }

  function react(events) {
    if (events & EVENT_GOAL) {
      playCheer();
      const s = world.state.score;
      announce(`Goal! Ember Rovers ${s.home}, Azure Tide ${s.away}.`);
    } else if (events & EVENT_WHISTLE) {
      playWhistle(events & EVENT_OVER ? true : false);
      if (events & EVENT_HALFTIME) announce('Half time.');
    } else if (events & EVENT_KICK) {
      playKick();
    }
    if (events & EVENT_OVER) endGame();
  }

  function stepWorld(control) {
    const events = world.step(STEP, control);
    react(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }

    if (screen === SCREEN_TITLE) {
      // Attract mode: the match plays itself behind the title panel.
      while (accumulator >= STEP) {
        stepWorld({ steer: { x: 0, y: 0 }, sprint: false, pass: false, shoot: false, clickPoint: null, autopilot: true });
        accumulator -= STEP;
        if (world.state.phase === 'fulltime') world.reset();
      }
    } else if (screen === SCREEN_PLAY) {
      let pass = Boolean(actions & ACTION_PASS);
      let shoot = Boolean(actions & ACTION_SHOOT);
      const clickPoint = pass ? input.takeClick() : null;
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        stepWorld({
          steer: input.steering(),
          sprint: input.sprinting(),
          pass,
          shoot,
          clickPoint,
          autopilot: false,
        });
        pass = false;
        shoot = false;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world, screen, best, world.clockText(), now / 1000);
  }

  // Leaving the tab pauses a running game rather than letting the match run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Pocket Cup Soccer. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
