// Everything the eye sees: the stands and the crowd, the striped pitch and its
// markings, the goals and nets, the players in readable kits, the ball with its
// shadow and rise, the scoreboard and clock, and the title, goal and full-time
// overlays. One canvas, drawn from the world state, nothing else.
import { GOAL, PITCH, PLAYER, TEAMS, VIEW } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPitch(ctx) {
  const { x, y, w, h } = PITCH;
  // Mowing stripes.
  for (let i = 0; i < 12; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? '#3d9b4f' : '#358a45';
    ctx.fillRect(x + (w / 12) * i, y, w / 12 + 1, h);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(x + w / 2, y + h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, 74, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, 4, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes, six-yard boxes and spots, both ends.
  for (const side of [0, 1]) {
    const gx = side === 0 ? x : x + w;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(side === 0 ? x : x + w - 168, y + h / 2 - 190, 168, 380);
    ctx.strokeRect(side === 0 ? x : x + w - 72, y + h / 2 - 116, 72, 232);
    ctx.beginPath();
    ctx.arc(gx + dir * 118, y + h / 2, 74, side === 0 ? -Math.PI / 3 : Math.PI * 1.67, side === 0 ? Math.PI / 3 : Math.PI * 1.33);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(gx + dir * 118, y + h / 2, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Corner arcs.
  for (const [cx, cy, a0, a1] of [
    [x, y, 0, Math.PI / 2], [x + w, y, Math.PI / 2, Math.PI],
    [x + w, y + h, Math.PI, Math.PI * 1.5], [x, y + h, Math.PI * 1.5, Math.PI * 2],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 18, a0, a1);
    ctx.stroke();
  }
}

function drawGoals(ctx) {
  const cy = PITCH.y + PITCH.h / 2;
  for (const side of [0, 1]) {
    const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
    const out = side === 0 ? -1 : 1;
    const x0 = side === 0 ? gx - GOAL.depth : gx;
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(x0, cy - GOAL.mouth / 2, GOAL.depth, GOAL.mouth);
    ctx.strokeStyle = '#f4f1e8';
    ctx.lineWidth = 4;
    ctx.strokeRect(x0, cy - GOAL.mouth / 2, GOAL.depth, GOAL.mouth);
    // Net mesh.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x0 + (GOAL.depth / 5) * i, cy - GOAL.mouth / 2);
      ctx.lineTo(x0 + (GOAL.depth / 5) * i, cy + GOAL.mouth / 2);
      ctx.stroke();
    }
    for (let i = 1; i < 8; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x0, cy - GOAL.mouth / 2 + (GOAL.mouth / 8) * i);
      ctx.lineTo(x0 + GOAL.depth, cy - GOAL.mouth / 2 + (GOAL.mouth / 8) * i);
      ctx.stroke();
    }
    void out;
  }
}

function drawCrowd(ctx, state) {
  for (const dot of state.crowdDots) {
    const bounce = Math.sin(state.time * dot.speed + dot.phase) * state.crowd * 7;
    ctx.fillStyle = dot.color;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y + bounce - 4, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.arc(dot.x, dot.y + 4, 4.5, 0, Math.PI);
    ctx.fill();
  }
}

function drawPlayers(ctx, state, screen) {
  const active = state.players[state.activeIndex];
  for (const p of state.players) {
    const team = TEAMS[p.team];
    const shirt = p.role === 'GK' ? '#f2c14e' : team.shirt;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + 9, 13, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Active-player ring.
    if (p === active && screen === SCREEN_PLAY) {
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Kit: shirt circle, shorts band, head.
    ctx.fillStyle = shirt;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.shirtDark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = team.skin[p.index % team.skin.length];
    ctx.beginPath();
    ctx.arc(p.x + p.faceX * 3, p.y + p.faceY * 3 - 2, 5.5, 0, Math.PI * 2);
    ctx.fill();
    // Facing tick.
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(p.x + p.faceX * 8, p.y + p.faceY * 8);
    ctx.lineTo(p.x + p.faceX * 16, p.y + p.faceY * 16);
    ctx.stroke();
    // Number.
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), p.x, p.y + 1);
  }
}

function drawBall(ctx, state) {
  const b = state.ball;
  const lift = b.z * 0.9;
  const scale = 1 + b.z / 260;
  // Shadow stays on the grass; the ball rises above it.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(b.x, b.y + 5, 9, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8f8f8';
  ctx.beginPath();
  ctx.arc(b.x, b.y - lift, 7 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(b.x, b.y - lift, 7 * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(b.x, b.y - lift, 2.4 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(b.x - 4.4 * scale, b.y - lift - 3.4 * scale, 1.4 * scale, 0, Math.PI * 2);
  ctx.arc(b.x + 4.4 * scale, b.y - lift - 3.4 * scale, 1.4 * scale, 0, Math.PI * 2);
  ctx.arc(b.x - 4.4 * scale, b.y - lift + 3.4 * scale, 1.4 * scale, 0, Math.PI * 2);
  ctx.arc(b.x + 4.4 * scale, b.y - lift + 3.4 * scale, 1.4 * scale, 0, Math.PI * 2);
  ctx.fill();
}

function drawScoreboard(ctx, state) {
  ctx.fillStyle = '#101820';
  roundRect(ctx, 300, 8, 680, 72, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, 300, 8, 680, 72, 12);
  ctx.stroke();
  ctx.textBaseline = 'middle';
  // Home side.
  ctx.fillStyle = TEAMS[0].shirt;
  roundRect(ctx, 316, 20, 30, 28, 6);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(TEAMS[0].short, 331, 35);
  ctx.textAlign = 'left';
  ctx.font = '600 16px sans-serif';
  ctx.fillText(TEAMS[0].name, 354, 35);
  // Score.
  ctx.textAlign = 'center';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(`${state.score[0]}  -  ${state.score[1]}`, 640, 35);
  // Away side.
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'right';
  ctx.font = '600 16px sans-serif';
  ctx.fillText(TEAMS[1].name, 926, 35);
  ctx.fillStyle = TEAMS[1].shirt;
  roundRect(ctx, 934, 20, 30, 28, 6);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(TEAMS[1].short, 949, 35);
  // Clock and cup label, second row.
  ctx.font = 'bold 19px monospace';
  ctx.fillStyle = state.clock <= 10 ? '#ff5a5a' : '#ffd23f';
  ctx.fillText(formatClock(state.clock), 640, 64);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '600 11px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('HARBOR LIGHTS CUP', 316, 64);
  ctx.textAlign = 'right';
  ctx.fillText('2:00 MATCH', 964, 64);
}

function drawHud(ctx, state, screen, muted) {
  const active = state.players[state.activeIndex];
  // Stamina of the player you control.
  if (screen === SCREEN_PLAY && active) {
    ctx.fillStyle = 'rgba(16,24,32,0.85)';
    roundRect(ctx, 56, 742, 220, 40, 8);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '600 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`YOU  ·  #${active.number} ${TEAMS[0].short}`, 68, 756);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    roundRect(ctx, 68, 766, 196, 8, 4);
    ctx.fill();
    ctx.fillStyle = active.stamina > PLAYER.tiredAt ? '#7ed957' : '#ff5a5a';
    roundRect(ctx, 68, 766, 196 * (active.stamina / 100), 8, 4);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '13px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('WASD / arrows move   ·   SHIFT sprint   ·   SPACE pass   ·   X shoot   ·   click to pass   ·   P pause   ·   M mute', 640, 792);
  if (muted) {
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('MUTED', 1224, 756);
  }
}

function overlay(ctx, title, lines, accent) {
  ctx.fillStyle = 'rgba(8,14,20,0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = accent;
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, VIEW.width / 2, 300);
  ctx.fillStyle = '#fff';
  ctx.font = '22px sans-serif';
  lines.forEach((line, i) => {
    ctx.fillText(line, VIEW.width / 2, 380 + i * 36);
  });
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;

  return {
    draw(state, screen, best, muted) {
      ctx.fillStyle = '#0d1a12';
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      drawCrowd(ctx, state);
      drawPitch(ctx);
      drawGoals(ctx);
      drawPlayers(ctx, state, screen);
      drawBall(ctx, state);
      drawScoreboard(ctx, state);
      drawHud(ctx, state, screen, muted);

      if (screen === SCREEN_TITLE) {
        overlay(ctx, 'HARBOR LIGHTS CUP', [
          `${TEAMS[0].name}  vs  ${TEAMS[1].name}`,
          'A two-minute cup tie under the lights. Pass, sprint, shoot —',
          'shape the move, then finish it. First to the final whistle wins.',
          best > 0 ? `Cup wins so far: ${best}` : 'No cup won yet — make this the one.',
          '',
          'Press SPACE or click to kick off',
        ], '#ffd23f');
      } else if (state.phase === 'goal' && screen === SCREEN_PLAY) {
        ctx.save();
        ctx.translate(VIEW.width / 2, 330);
        const pop = 1 + Math.sin(Math.min(1, (2.8 - state.goalTimer) * 3)) * 0.06;
        ctx.scale(pop, pop);
        ctx.fillStyle = 'rgba(8,14,20,0.55)';
        roundRect(ctx, -260, -52, 520, 104, 18);
        ctx.fill();
        ctx.fillStyle = '#ffd23f';
        ctx.font = 'bold 58px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('GOAL!', 0, -8);
        ctx.fillStyle = '#fff';
        ctx.font = '20px sans-serif';
        ctx.fillText(`${TEAMS[state.goalTeam].name}  ·  ${state.score[0]} - ${state.score[1]}`, 0, 32);
        ctx.restore();
      } else if (screen === SCREEN_PAUSED) {
        overlay(ctx, 'PAUSED', ['Take a breath. The clock is stopped.', 'Press P or SPACE to play on.'], '#fff');
      } else if (screen === SCREEN_OVER) {
        const winner = state.score[0] > state.score[1] ? 0 : state.score[1] > state.score[0] ? 1 : -1;
        const result = winner === -1
          ? 'A draw under the lights — honours even.'
          : winner === 0
            ? `${TEAMS[0].name} lift the cup!`
            : `${TEAMS[1].name} take it. Demand a rematch.`;
        overlay(ctx, 'FULL TIME', [
          `${TEAMS[0].short}  ${state.score[0]}  -  ${state.score[1]}  ${TEAMS[1].short}`,
          result,
          `Passes ${state.stats.passes[0]} - ${state.stats.passes[1]}   ·   Shots ${state.stats.shots[0]} - ${state.stats.shots[1]}   ·   Tackles ${state.stats.steals[0]} - ${state.stats.steals[1]}`,
          '',
          'Press R for a rematch',
        ], '#ffd23f');
      }
    },
  };
}
