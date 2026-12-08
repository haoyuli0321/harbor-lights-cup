// Tactics: what every player who is not under the human's control does — hold a
// formation slot that slides with the ball, press the carrier, dribble up the
// pitch, pass when pressed and shoot when the angle is there. The same decisions
// drive the staged screenshot scenes, so a screenshot is a real match.
import { AI, BALL, FORMATION, GOAL, PITCH, PLAYER } from './config.js';

export function goalX(team) {
  return team === 0 ? PITCH.x + PITCH.w : PITCH.x;
}

export function ownGoalX(team) {
  return team === 0 ? PITCH.x : PITCH.x + PITCH.w;
}

function dirTo(x, y, tx, ty) {
  const dx = tx - x;
  const dy = ty - y;
  const d = Math.hypot(dx, dy) || 1;
  return { x: dx / d, y: dy / d, dist: d };
}

/** The formation slot a player holds, shifted toward the ball and up the pitch
 *  when their team has it. Goalkeepers stay home. */
export function formationSlot(player, state) {
  const slot = FORMATION[player.slot];
  const mirror = player.team === 0 ? 1 : -1;
  const attackShift = state.possessionTeam === player.team ? 0.1 : -0.04;
  const ballPull = state.possessionTeam === player.team ? 0 : AI.supportShift;
  let fx = slot.x + mirror * attackShift;
  let fy = slot.y;
  if (player.role !== 'GK') {
    fx += (state.ball.x - (PITCH.x + PITCH.w / 2)) / PITCH.w * ballPull * mirror;
    fy += (state.ball.y - (PITCH.y + PITCH.h / 2)) / PITCH.h * ballPull;
  }
  fx = Math.min(0.94, Math.max(0.06, fx));
  fy = Math.min(0.92, Math.max(0.08, fy));
  const x = player.team === 0
    ? PITCH.x + fx * PITCH.w
    : PITCH.x + (1 - fx) * PITCH.w;
  const y = PITCH.y + fy * PITCH.h;
  return { x, y };
}

/** The best teammate to pass to: forward progress first, then openness. */
export function choosePassTarget(state, passer) {
  const gx = goalX(passer.team);
  const forward = passer.team === 0 ? 1 : -1;
  let best = null;
  let bestScore = -Infinity;
  for (const mate of state.players) {
    if (mate.team !== passer.team || mate === passer || mate.role === 'GK') continue;
    const progress = (mate.x - passer.x) * forward;
    let pressure = 0;
    for (const opp of state.players) {
      if (opp.team === passer.team) continue;
      if (Math.hypot(opp.x - mate.x, opp.y - mate.y) < 90) pressure += 1;
    }
    const score = progress * 1.6 - Math.hypot(mate.x - passer.x, mate.y - passer.y) * 0.25 - pressure * 120;
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  return best;
}

/** Aim inside the mouth, away from the keeper, with a little error — and one
 *  shot in eight is dragged just wide, as a hurried finish is. */
export function chooseShotTarget(state, shooter, rng) {
  const gx = goalX(shooter.team);
  const cy = PITCH.y + PITCH.h / 2;
  const keeper = state.players.find((p) => p.team !== shooter.team && p.role === 'GK');
  const awayFromKeeper = keeper && keeper.y > cy ? -1 : 1;
  const pick = rng.range(0, 1) < 0.7 ? awayFromKeeper : -awayFromKeeper;
  if (rng.next() < 0.12) {
    return { x: gx, y: cy + pick * (GOAL.mouth / 2 + rng.range(10, 34)) };
  }
  const y = cy + pick * rng.range(GOAL.mouth * 0.12, GOAL.mouth * 0.38);
  return { x: gx, y };
}

function nearestOpponent(state, player) {
  let best = null;
  let bestD = Infinity;
  for (const opp of state.players) {
    if (opp.team === player.team) continue;
    const d = Math.hypot(opp.x - player.x, opp.y - player.y);
    if (d < bestD) { bestD = d; best = opp; }
  }
  return { player: best, dist: bestD };
}

/** One AI player's decision for this step. */
export function decideAI(state, player, rng, dt) {
  const ball = state.ball;
  const gx = goalX(player.team);
  const hasBall = ball.owner === player;
  const myTeamHasIt = state.possessionTeam === player.team;
  const out = { move: { x: 0, y: 0 }, sprint: false, pass: null, shoot: null };

  if (player.role === 'GK') {
    const gxOwn = ownGoalX(player.team);
    const homeX = player.team === 0 ? gxOwn + 34 : gxOwn - 34;
    const trackY = PITCH.y + PITCH.h / 2 + (ball.y - (PITCH.y + PITCH.h / 2)) * 0.42;
    const looseNear = !ball.owner && Math.hypot(ball.x - player.x, ball.y - player.y) < 150
      && Math.hypot(ball.vx, ball.vy) < 260;
    // A fast ball heading for this goal: dive for where it will cross the line.
    let dive = null;
    const speed = Math.hypot(ball.vx, ball.vy);
    const headingIn = player.team === 0 ? ball.vx < -80 : ball.vx > 80;
    if (!ball.owner && speed > BALL.captureSpeed && headingIn) {
      const t = (gxOwn - ball.x) / ball.vx;
      if (t > 0 && t < 0.7) {
        const projY = ball.y + ball.vy * t;
        if (Math.abs(projY - (PITCH.y + PITCH.h / 2)) < GOAL.mouth / 2 + 60) dive = projY;
      }
    }
    const target = looseNear
      ? { x: ball.x, y: ball.y }
      : dive !== null
        ? { x: homeX, y: dive }
        : { x: homeX, y: trackY };
    const d = dirTo(player.x, player.y, target.x, target.y);
    out.move = d.dist > 6 ? { x: d.x, y: d.y } : { x: 0, y: 0 };
    out.sprint = looseNear || (dive !== null && Math.abs(dive - player.y) > 40);
    return out;
  }

  if (hasBall) {
    const toGoal = dirTo(player.x, player.y, gx, PITCH.y + PITCH.h / 2);
    const press = nearestOpponent(state, player);
    const goalAngle = Math.atan2(
      Math.abs(PITCH.y + PITCH.h / 2 - player.y),
      Math.abs(gx - player.x),
    );
    const inRange = toGoal.dist < AI.shootRange && goalAngle < AI.shootAngle;
    // Shoot when the angle is there: from close in, shoot through the press.
    if (inRange && (press.dist > 42 || toGoal.dist < 200)) {
      out.shoot = chooseShotTarget(state, player, rng);
      return out;
    }
    // Just after receiving, settle and dribble — never pass straight back.
    if (player.passCooldown <= 0 && press.dist < AI.passUnderPressure) {
      const mate = choosePassTarget(state, player);
      if (mate) { out.pass = mate; return out; }
    }
    // Dribble up the pitch, veering away from the nearest opponent.
    let mx = toGoal.x;
    let my = toGoal.y;
    if (press.player && press.dist < 70) {
      const away = dirTo(press.player.x, press.player.y, player.x, player.y);
      mx = (mx + away.x * 0.7);
      my = (my + away.y * 0.7);
    }
    const len = Math.hypot(mx, my) || 1;
    out.move = { x: mx / len, y: my / len };
    out.sprint = toGoal.dist > 240 && player.stamina > PLAYER.tiredAt;
    return out;
  }

  if (myTeamHasIt) {
    const slot = formationSlot(player, state);
    const d = dirTo(player.x, player.y, slot.x, slot.y);
    out.move = d.dist > 10 ? { x: d.x, y: d.y } : { x: 0, y: 0 };
    return out;
  }

  // Defending: the closest outfield player presses the carrier, the rest hold.
  const carrier = ball.owner;
  const isPresser = carrier && state.presser === player;
  if (!ball.owner) {
    // A loose ball: the closest teammate to it chases, the rest hold shape.
    let closestMate = null;
    let closestD = Infinity;
    for (const mate of state.players) {
      if (mate.team !== player.team || mate.role === 'GK') continue;
      const d = Math.hypot(mate.x - ball.x, mate.y - ball.y);
      if (d < closestD) { closestD = d; closestMate = mate; }
    }
    const d = dirTo(player.x, player.y, ball.x, ball.y);
    if (closestMate === player) {
      out.move = { x: d.x, y: d.y };
      out.sprint = d.dist > 120 && player.stamina > PLAYER.tiredAt;
    } else {
      const slot = formationSlot(player, state);
      const s = dirTo(player.x, player.y, slot.x, slot.y);
      out.move = s.dist > 10 ? { x: s.x, y: s.y } : { x: 0, y: 0 };
    }
    return out;
  }
  if (isPresser) {
    const d = dirTo(player.x, player.y, carrier.x, carrier.y);
    out.move = { x: d.x, y: d.y };
    out.sprint = d.dist > 60 && player.stamina > PLAYER.tiredAt;
    return out;
  }
  const slot = formationSlot(player, state);
  const d = dirTo(player.x, player.y, slot.x, slot.y);
  out.move = d.dist > 10 ? { x: d.x, y: d.y } : { x: 0, y: 0 };
  return out;
}

/**
 * The autopilot that stands in for the human in staged scenes: it drives the
 * home team's active player with the same decisions an AI carrier makes, so the
 * screenshots show a match both sides are really playing.
 */
export function autopilotControl(state, rng) {
  const active = state.players[state.activeIndex];
  if (!active) return { move: { x: 0, y: 0 }, sprint: false, pass: false, shoot: false, click: null };
  const decision = decideAI(state, active, rng, 0);
  return {
    move: decision.move,
    sprint: decision.sprint,
    pass: decision.pass,
    shoot: decision.shoot,
    click: null,
  };
}
