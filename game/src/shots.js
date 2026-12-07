// The screenshot scenes behind ?shot=kickoff|play|goal|fulltime. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, both teams steered by the same
// autopilot that drives the computer side in a real match, so the frame is what a short game
// really looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { EVENT_GOAL, EVENT_OVER, PHASE_FULLTIME } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const KICKOFF_SECONDS = 4;
const PLAY_SECONDS = 52;
const GOAL_LIMIT_SECONDS = 180;
const FULLTIME_LIMIT_SECONDS = 400;

const IDLE = { steer: { x: 0, y: 0 }, sprint: false, pass: false, shoot: false, clickPoint: null, autopilot: true };

/** Set `world` to the named scene and return the screen to draw over it and the best line. */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'goal' && name !== 'fulltime') {
    for (let index = 0; index < KICKOFF_SECONDS / STEP; index += 1) world.step(STEP, IDLE);
    return { screen: SCREEN_TITLE, best: '' };
  }
  const limit = name === 'fulltime' ? FULLTIME_LIMIT_SECONDS : name === 'goal' ? GOAL_LIMIT_SECONDS : PLAY_SECONDS;
  let events = 0;
  for (let index = 0; index < limit / STEP; index += 1) {
    events = world.step(STEP, IDLE);
    if (name === 'goal' && events & EVENT_GOAL) break;
    if (name === 'fulltime' && (events & EVENT_OVER || world.state.phase === PHASE_FULLTIME)) break;
  }
  if (name === 'fulltime' || world.state.phase === PHASE_FULLTIME) {
    const s = world.state.score;
    const winner = s.home > s.away ? 'Ember Rovers take the cup' : s.away > s.home ? 'Azure Tide take the cup' : 'Honours even after ninety minutes';
    return { screen: SCREEN_OVER, best: winner };
  }
  return { screen: SCREEN_PLAY, best: '' };
}
