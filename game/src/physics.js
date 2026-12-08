// The ball and the bodies: movement with acceleration, the loose ball's flight
// and bounce, the goal mouths, and who ends up with the ball. Pure functions over
// the world state — no drawing, no sound — so the same code can be stepped in a
// test harness or a browser.
import { BALL, GOAL, PITCH, PLAYER } from './config.js';

export const WALL_NONE = 0;
export const WALL_GOAL_HOME = 1; // the ball crossed the home (left) line: away scores
export const WALL_GOAL_AWAY = 2; // crossed the away (right) line: home scores
export const WALL_POST = 3;

const goalCenterY = () => PITCH.y + PITCH.h / 2;
const inMouth = (y) => Math.abs(y - goalCenterY()) <= GOAL.mouth / 2;

/** Accelerate a player toward a direction at up to `speed`, with a hard cap. */
export function movePlayer(player, dir, speed, dt) {
  player.vx += dir.x * PLAYER.accel * dt;
  player.vy += dir.y * PLAYER.accel * dt;
  const v = Math.hypot(player.vx, player.vy);
  if (v > speed) {
    player.vx = (player.vx / v) * speed;
    player.vy = (player.vy / v) * speed;
  }
  // Friction when no input: players stop instead of gliding.
  if (dir.x === 0 && dir.y === 0) {
    player.vx *= Math.max(0, 1 - 8 * dt);
    player.vy *= Math.max(0, 1 - 8 * dt);
  }
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.x = Math.min(PITCH.x + PITCH.w - PLAYER.radius, Math.max(PITCH.x + PLAYER.radius, player.x));
  player.y = Math.min(PITCH.y + PITCH.h - PLAYER.radius, Math.max(PITCH.y + PLAYER.radius, player.y));
  if (v > 12) {
    player.faceX = player.vx / v;
    player.faceY = player.vy / v;
  }
}

/** Push overlapping players apart so the pack never collapses into one dot. */
export function separatePlayers(players) {
  for (let i = 0; i < players.length; i += 1) {
    for (let j = i + 1; j < players.length; j += 1) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER.radius * 2 - 1;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}

/** Launch the ball from `from` toward a target point, optionally rising. */
export function kickBall(ball, from, targetX, targetY, speed, rise, rng) {
  const dx = targetX - from.x;
  const dy = targetY - from.y;
  const d = Math.hypot(dx, dy) || 1;
  ball.owner = null;
  ball.x = from.x + (dx / d) * (PLAYER.radius + BALL.radius + 1);
  ball.y = from.y + (dy / d) * (PLAYER.radius + BALL.radius + 1);
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.vz = rise + (rng ? rng.range(-12, 12) : 0);
  ball.z = Math.max(ball.z, 0);
}

/** Advance the loose ball one step: flight, bounce, posts, and the goal lines. */
export function stepBall(ball, dt) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  ball.vz -= BALL.gravity * dt;
  if (ball.z < 0) {
    ball.z = 0;
    ball.vz = Math.abs(ball.vz) * 0.32;
    if (ball.vz < 24) ball.vz = 0;
  }
  const drag = Math.max(0, 1 - BALL.friction * dt);
  ball.vx *= drag;
  ball.vy *= drag;
  const cy = goalCenterY();
  // Top and bottom touchlines always bounce.
  if (ball.y < PITCH.y + BALL.radius) { ball.y = PITCH.y + BALL.radius; ball.vy = Math.abs(ball.vy) * BALL.wallBounce; }
  if (ball.y > PITCH.y + PITCH.h - BALL.radius) { ball.y = PITCH.y + PITCH.h - BALL.radius; ball.vy = -Math.abs(ball.vy) * BALL.wallBounce; }
  // Goal lines: through the mouth and under the bar is a goal; the post and the
  // frame bounce the ball back; everywhere else the line is a wall.
  if (ball.x < PITCH.x + BALL.radius) {
    if (inMouth(ball.y) && ball.z < GOAL.barHeight) return WALL_GOAL_HOME;
    if (inMouth(ball.y) && ball.z >= GOAL.barHeight) {
      ball.x = PITCH.x + BALL.radius;
      ball.vx = Math.abs(ball.vx) * BALL.wallBounce;
      return WALL_POST;
    }
    ball.x = PITCH.x + BALL.radius;
    ball.vx = Math.abs(ball.vx) * BALL.wallBounce;
  }
  if (ball.x > PITCH.x + PITCH.w - BALL.radius) {
    if (inMouth(ball.y) && ball.z < GOAL.barHeight) return WALL_GOAL_AWAY;
    if (inMouth(ball.y) && ball.z >= GOAL.barHeight) {
      ball.x = PITCH.x + PITCH.w - BALL.radius;
      ball.vx = -Math.abs(ball.vx) * BALL.wallBounce;
      return WALL_POST;
    }
    ball.x = PITCH.x + PITCH.w - BALL.radius;
    ball.vx = -Math.abs(ball.vx) * BALL.wallBounce;
  }
  return WALL_NONE;
}

/**
 * A loose ball slow enough to trap is claimed by the nearest player inside the
 * capture radius. Goalkeepers claim a wider radius inside their own box.
 */
export function tryCapture(ball, players) {
  if (ball.owner) return null;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > BALL.captureSpeed) return null;
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    const reach = p.role === 'GK' ? BALL.captureRadius + 14 : BALL.captureRadius;
    const d = Math.hypot(ball.x - p.x, ball.y - p.y);
    if (d < reach && d < bestD) { best = p; bestD = d; }
  }
  if (best) {
    ball.owner = best;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.z = 0;
  }
  return best;
}

/** The ball rides a stride ahead of its owner while they dribble. */
export function carryBall(ball, owner) {
  ball.x = owner.x + owner.faceX * (PLAYER.radius + BALL.radius + 2);
  ball.y = owner.y + owner.faceY * (PLAYER.radius + BALL.radius + 2);
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
}
