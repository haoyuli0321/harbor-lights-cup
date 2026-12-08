// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps, and the renderer paints what is there. The game moves between
// four screens: title, play, paused and full time.
//
// ?seed=N fixes the match. ?shot=start|play|goal|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.
import { BEST_KEY, MATCH_SECONDS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PASS, ACTION_PAUSE, ACTION_RESTART, ACTION_SHOOT, createInput } from './input.js';
import { EVENT_FULLTIME, EVENT_GOAL, EVENT_KICK, EVENT_POST, EVENT_STEAL, createWorld } from './world.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the cup count then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world, readBest());
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, audio.muted);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startMatch() {
    audio.unlock();
    audio.click();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Kick off. Ember Coast Rovers against North Pier Athletic.');
  }

  function endMatch() {
    screen = SCREEN_OVER;
    if (world.state.score[0] > world.state.score[1]) {
      best += 1;
      saveBest(best);
    }
    announce(`Full time. Rovers ${world.state.score[0]}, North Pier ${world.state.score[1]}.`);
  }

  function handleActions(actions) {
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_OVER || screen === SCREEN_PLAY || screen === SCREEN_PAUSED)) {
      startMatch();
      return;
    }
    if (actions & ACTION_CONFIRM && screen === SCREEN_TITLE) startMatch();
    else if (actions & ACTION_CONFIRM && screen === SCREEN_OVER) startMatch();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function playStep(actions) {
    const dir = input.direction();
    const click = input.takeClick();
    const control = {
      move: dir,
      sprint: input.sprinting(),
      pass: !!(actions & ACTION_PASS),
      shoot: !!(actions & ACTION_SHOOT),
      click,
    };
    const events = world.step(STEP, control);
    if (events & EVENT_KICK) audio.kick(!!(events & EVENT_POST));
    if (events & EVENT_POST) audio.post();
    if (events & EVENT_GOAL) {
      audio.cheer();
      audio.whistle(1);
      announce(`Goal! ${world.state.score[0]} - ${world.state.score[1]}.`);
    }
    if (events & EVENT_STEAL) audio.kick(false);
    if (events & EVENT_FULLTIME) {
      audio.whistle(3);
      endMatch();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    handleActions(actions);
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        playStep(actions);
        accumulator -= STEP;
      }
    } else if (screen === SCREEN_TITLE) {
      // Attract mode: the two sides play behind the title, but the clock and
      // the score stay frozen — the match has not kicked off yet.
      while (accumulator >= STEP) {
        world.step(STEP, world.autopilot());
        accumulator -= STEP;
        world.state.clock = MATCH_SECONDS;
        world.state.score = [0, 0];
        if (world.state.phase === 'fulltime') world.reset();
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, audio.muted);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Harbor Lights Cup. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
