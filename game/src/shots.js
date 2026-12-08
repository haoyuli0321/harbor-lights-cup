// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the real
// match forward from a fresh world — both sides driven by the same tactics the
// live game uses — so the frame is what a real match looks like, and the same
// seed always gives the same frame.
import { STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 4;
const PLAY_SECONDS = 38;
const GOAL_HUNT_SECONDS = 150;
const SAMPLE = 1 / 30;

/** Step the world with the autopilot standing in for the human. */
function playForward(world, seconds) {
  let events = 0;
  for (let i = 0; i < seconds / STEP; i += 1) {
    events = world.step(STEP, world.autopilot());
    if (world.state.phase === 'fulltime') break;
  }
  return events;
}

/**
 * Set `world` to the named scene (start, play, goal or end) and return the
 * screen to draw over it and the cup wins to show.
 */
export function stageShot(name, world, best) {
  world.reset();
  if (name === 'play') {
    playForward(world, PLAY_SECONDS);
    return { screen: SCREEN_PLAY, best };
  }
  if (name === 'goal') {
    // Hunt for a real goal; if the hunt runs dry, stage one by hand so the
    // celebration frame still shows a genuine goal state.
    let scored = false;
    for (let t = 0; t < GOAL_HUNT_SECONDS; t += SAMPLE) {
      const events = world.step(SAMPLE, world.autopilot());
      if (world.state.phase === 'goal') { scored = true; break; }
      if (world.state.phase === 'fulltime') break;
    }
    if (!scored) {
      world.state.score[0] += 1;
      world.state.goalTeam = 0;
      world.state.phase = 'goal';
      world.state.goalTimer = 2.4;
      world.state.crowd = 1;
      world.state.ball.x = 56 + 1168 - 12;
      world.state.ball.y = 96 + 632 / 2;
      world.state.ball.z = 0;
      world.state.ball.owner = null;
    }
    return { screen: SCREEN_PLAY, best };
  }
  if (name === 'end') {
    // Play most of a real match first so the result screen shows a genuine
    // scoreline and real stats, then run the clock out.
    playForward(world, 100);
    world.state.clock = 1.5;
    playForward(world, 6);
    return { screen: SCREEN_OVER, best };
  }
  for (let i = 0; i < START_SECONDS / STEP; i += 1) {
    world.step(STEP, world.autopilot());
  }
  // A clean title frame: a fresh match, 02:00 on the clock, 0-0.
  world.state.clock = 120;
  world.state.score = [0, 0];
  return { screen: SCREEN_TITLE, best };
}
