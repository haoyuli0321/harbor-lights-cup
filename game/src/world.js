// The match itself: the state every module reads, kickoff and reset, and the one
// step that advances a frame — clock, control, AI, physics, tackles, goals and
// the crowd's mood. It returns an event bitmask the loop turns into sound and
// announcements; it never touches the screen or the speakers itself.
import { AI, BALL, FORMATION, GOAL, MATCH_SECONDS, PITCH, PLAYER, STEP, TEAMS } from './config.js';
import { autopilotControl, choosePassTarget, chooseShotTarget, decideAI, formationSlot, goalX } from './ai.js';
import { carryBall, kickBall, movePlayer, separatePlayers, stepBall, tryCapture, WALL_GOAL_AWAY, WALL_GOAL_HOME, WALL_POST } from './physics.js';

export const EVENT_NONE = 0;
export const EVENT_GOAL = 1;
export const EVENT_FULLTIME = 2;
export const EVENT_KICK = 4;
export const EVENT_POST = 8;
export const EVENT_STEAL = 16;
export const EVENT_SAVE = 32;

const GOAL_CELEBRATION = 2.8;

function makePlayer(team, slot, index) {
  return {
    team,
    slot,
    index,
    role: FORMATION[slot].role,
    number: slot + 1,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    faceX: team === 0 ? 1 : -1,
    faceY: 0,
    stamina: PLAYER.staminaMax,
    stealTimer: 0,
    stealCooldown: 0,
    passCooldown: 0,
    sprinting: false,
  };
}

export function createWorld(random) {
  const state = {
    players: [],
    ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, owner: null },
    score: [0, 0],
    clock: MATCH_SECONDS,
    phase: 'play',
    goalTimer: 0,
    goalTeam: -1,
    goalScorer: null,
    crowd: 0.25,
    possessionTeam: null,
    activeIndex: 4,
    presser: null,
    chaser: null,
    stats: { passes: [0, 0], shots: [0, 0], steals: [0, 0] },
    crowdDots: [],
    time: 0,
  };
  for (let team = 0; team < 2; team += 1) {
    for (let slot = 0; slot < FORMATION.length; slot += 1) {
      state.players.push(makePlayer(team, slot, team * FORMATION.length + slot));
    }
  }
  // The stands: a ring of supporters around the pitch, each with a seat, a shirt
  // colour and a bounce phase, so a goal visibly lifts the crowd.
  const crowdColors = ['#e4572e', '#2e6fb7', '#f4f1e8', '#f2c14e', '#7fb069', '#e07a9a'];
  for (let i = 0; i < 260; i += 1) {
    const side = i % 4;
    const t = random.next();
    let x;
    let y;
    if (side === 0) { x = PITCH.x + t * PITCH.w; y = PITCH.y - 26 - random.next() * 34; }
    else if (side === 1) { x = PITCH.x + t * PITCH.w; y = PITCH.y + PITCH.h + 26 + random.next() * 34; }
    else if (side === 2) { x = PITCH.x - 26 - random.next() * 30; y = PITCH.y + t * PITCH.h; }
    else { x = PITCH.x + PITCH.w + 26 + random.next() * 30; y = PITCH.y + t * PITCH.h; }
    state.crowdDots.push({
      x, y,
      color: crowdColors[Math.floor(random.next() * crowdColors.length)],
      phase: random.next() * Math.PI * 2,
      speed: 6 + random.next() * 5,
    });
  }

  function placeAtFormation() {
    for (const p of state.players) {
      const slot = formationSlot(p, state);
      p.x = slot.x;
      p.y = slot.y;
      p.vx = 0;
      p.vy = 0;
      p.faceX = p.team === 0 ? 1 : -1;
      p.faceY = 0;
    }
  }

  function kickoff(kickingTeam) {
    placeAtFormation();
    const taker = state.players.find((p) => p.team === kickingTeam && p.role === 'FW');
    state.ball.x = PITCH.x + PITCH.w / 2;
    state.ball.y = PITCH.y + PITCH.h / 2;
    state.ball.z = 0;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.ball.vz = 0;
    state.ball.owner = taker;
    taker.x = PITCH.x + PITCH.w / 2 - (kickingTeam === 0 ? 26 : -26);
    taker.y = PITCH.y + PITCH.h / 2;
    taker.faceX = kickingTeam === 0 ? 1 : -1;
    taker.passCooldown = AI.receiveSettle;
    state.possessionTeam = kickingTeam;
    state.activeIndex = taker.index;
    state.phase = 'play';
    state.goalTimer = 0;
    state.goalTeam = -1;
  }

  function reset() {
    state.score = [0, 0];
    state.clock = MATCH_SECONDS;
    state.crowd = 0.25;
    state.stats = { passes: [0, 0], shots: [0, 0], steals: [0, 0] };
    state.time = 0;
    kickoff(0);
  }

  function pickActive() {
    let best = null;
    let bestD = Infinity;
    for (const p of state.players) {
      if (p.team !== 0 || p.role === 'GK') continue;
      const d = Math.hypot(p.x - state.ball.x, p.y - state.ball.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best) state.activeIndex = best.index;
  }

  function pickPresserAndChaser() {
    const carrier = state.ball.owner;
    let presser = null;
    let pressD = Infinity;
    let chaser = null;
    let chaseD = Infinity;
    for (const p of state.players) {
      if (p.team !== 0 || p.role === 'GK') continue;
      const d = Math.hypot(p.x - state.ball.x, p.y - state.ball.y);
      if (d < chaseD) { chaseD = d; chaser = p; }
    }
    if (carrier) {
      for (const p of state.players) {
        if (p.team === carrier.team || p.role === 'GK') continue;
        const d = Math.hypot(p.x - carrier.x, p.y - carrier.y);
        if (d < pressD) { pressD = d; presser = p; }
      }
    }
    state.presser = presser;
    state.chaser = chaser;
  }

  function doPass(player, target) {
    const lead = 0.32;
    const tx = target.x + target.vx * lead;
    const ty = target.y + target.vy * lead;
    const dist = Math.hypot(tx - player.x, ty - player.y);
    const speed = Math.min(BALL.passMax, Math.max(BALL.passMin, dist * 1.15));
    kickBall(state.ball, player, tx, ty, speed, 0, random);
    state.stats.passes[player.team] += 1;
  }

  function doShoot(player, target) {
    const dist = Math.hypot(target.x - player.x, target.y - player.y);
    const speed = BALL.shootSpeed + Math.min(90, dist * 0.15);
    kickBall(state.ball, player, target.x, target.y, speed, random.range(BALL.shootRiseMin, BALL.shootRiseMax), random);
    state.stats.shots[player.team] += 1;
  }

  /**
   * A shot too fast to trap is still a keeper's ball when the keeper is on its
   * line: project where the ball crosses the goal line and parry it when the
   * keeper is close enough to that spot to reach it.
   */
  function trySave() {
    const ball = state.ball;
    if (ball.owner) return false;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed < BALL.captureSpeed) return false;
    for (const keeper of state.players) {
      if (keeper.role !== 'GK') continue;
      const goalLineX = keeper.team === 0 ? PITCH.x : PITCH.x + PITCH.w;
      const towardGoal = keeper.team === 0 ? ball.vx < 0 : ball.vx > 0;
      if (!towardGoal) continue;
      const t = (goalLineX - ball.x) / ball.vx;
      if (t <= 0 || t > 0.7) continue;
      const projY = ball.y + ball.vy * t;
      if (Math.abs(projY - (PITCH.y + PITCH.h / 2)) > GOAL.mouth / 2 + 24) continue;
      if (Math.abs(keeper.y - projY) > 34) continue;
      const away = keeper.team === 0 ? 1 : -1;
      const spread = random.range(-0.7, 0.7);
      ball.vx = away * speed * 0.45;
      ball.vy = spread * speed * 0.5;
      ball.vz = 70;
      return true;
    }
    return false;
  }

  function step(dt, control) {
    let events = EVENT_NONE;
    state.time += dt;
    if (state.phase === 'fulltime') return events;

    if (state.phase === 'goal') {
      state.goalTimer -= dt;
      state.crowd = Math.min(1, state.crowd + dt * 0.8);
      if (state.goalTimer <= 0) kickoff(state.goalTeam === 0 ? 1 : 0);
      return events;
    }

    state.clock = Math.max(0, state.clock - dt);
    state.crowd = Math.max(0.12, state.crowd - dt * 0.06);
    pickPresserAndChaser();

    const active = state.players[state.activeIndex];
    const human = control && state.phase === 'play' ? control : null;

    for (const p of state.players) {
      p.stealCooldown = Math.max(0, p.stealCooldown - dt);
      p.passCooldown = Math.max(0, p.passCooldown - dt);
      const isActive = p === active;
      let decision;
      if (isActive && human) {
        decision = {
          move: human.move || { x: 0, y: 0 },
          sprint: !!human.sprint,
          pass: human.pass || null,
          shoot: human.shoot || null,
        };
        if (human.click && state.ball.owner === p) {
          // A click on the pitch passes toward the pointer; near the goal it shoots.
          const gx = goalX(p.team);
          const nearGoal = Math.hypot(gx - p.x, PITCH.y + PITCH.h / 2 - p.y) < 300;
          if (nearGoal) decision.shoot = { x: gx, y: PITCH.y + PITCH.h / 2 };
          else decision.pass = { x: human.click.x, y: human.click.y, point: true };
        }
      } else {
        decision = decideAI(state, p, random, dt);
      }

      const hasBall = state.ball.owner === p;
      if (hasBall && decision.pass) {
        if (decision.pass.point) {
          const tx = decision.pass.x;
          const ty = decision.pass.y;
          const dist = Math.hypot(tx - p.x, ty - p.y);
          kickBall(state.ball, p, tx, ty, Math.min(BALL.passMax, Math.max(BALL.passMin, dist * 1.15)), 0, random);
          state.stats.passes[p.team] += 1;
          events |= EVENT_KICK;
        } else {
          // A bare key press (true) means "best teammate"; a player object is a
          // named target from the AI.
          const mate = decision.pass === true ? choosePassTarget(state, p) : decision.pass;
          if (mate) {
            doPass(p, mate);
            events |= EVENT_KICK;
          }
        }
      } else if (hasBall && decision.shoot) {
        const target = decision.shoot === true ? chooseShotTarget(state, p, random) : decision.shoot;
        doShoot(p, target);
        events |= EVENT_KICK;
      }

      const wantSprint = decision.sprint && p.stamina > PLAYER.tiredAt;
      const top = hasBall
        ? PLAYER.dribbleSpeed
        : wantSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
      if (wantSprint) p.stamina = Math.max(0, p.stamina - PLAYER.sprintDrain * dt);
      else p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
      p.sprinting = wantSprint;
      movePlayer(p, decision.move, top, dt);
    }

    separatePlayers(state.players);

    // Tackles: an opponent glued to the carrier for a moment either wins the
    // ball clean or pokes it loose.
    const carrier = state.ball.owner;
    if (carrier) {
      for (const opp of state.players) {
        if (opp.team === carrier.team || opp.stealCooldown > 0) continue;
        const d = Math.hypot(opp.x - carrier.x, opp.y - carrier.y);
        if (d < PLAYER.radius * 2 + 4) {
          opp.stealTimer += dt;
          if (opp.stealTimer > AI.stealTime) {
            opp.stealTimer = 0;
            opp.stealCooldown = AI.stealCooldown;
            if (random.next() < AI.stealChance) {
              state.ball.owner = opp;
              state.possessionTeam = opp.team;
              opp.passCooldown = AI.receiveSettle;
              state.stats.steals[opp.team] += 1;
              events |= EVENT_STEAL;
            } else {
              const angle = random.range(0, Math.PI * 2);
              kickBall(state.ball, carrier, carrier.x + Math.cos(angle) * 120, carrier.y + Math.sin(angle) * 120, 230, 0, random);
              state.possessionTeam = null;
              events |= EVENT_KICK;
            }
            break;
          }
        } else {
          opp.stealTimer = 0;
        }
      }
    }

    if (state.ball.owner) carryBall(state.ball, state.ball.owner);
    else {
      const wall = stepBall(state.ball, dt);
      if (wall === WALL_GOAL_HOME || wall === WALL_GOAL_AWAY) {
        const scoringTeam = wall === WALL_GOAL_AWAY ? 0 : 1;
        state.score[scoringTeam] += 1;
        state.goalTeam = scoringTeam;
        state.goalScorer = state.ball.owner;
        state.phase = 'goal';
        state.goalTimer = GOAL_CELEBRATION;
        state.crowd = 1;
        state.possessionTeam = null;
        events |= EVENT_GOAL;
        return events;
      }
      if (wall === WALL_POST) events |= EVENT_POST;
      if (trySave()) events |= EVENT_SAVE;
      const claimed = tryCapture(state.ball, state.players);
      if (claimed) {
        state.possessionTeam = claimed.team;
        claimed.passCooldown = AI.receiveSettle;
      }
    }

    if (!state.ball.owner) state.possessionTeam = null;
    pickActive();

    if (state.clock <= 0) {
      state.phase = 'fulltime';
      state.ball.owner = null;
      state.ball.vx = 0;
      state.ball.vy = 0;
      events |= EVENT_FULLTIME;
    }
    return events;
  }

  reset();

  return {
    state,
    random,
    reset,
    kickoff,
    step,
    autopilot: () => autopilotControl(state, random),
  };
}
