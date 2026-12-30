import {
  PILOT_ANIMATION_SPECS,
  PilotAnimState,
  PilotVisualSpec,
} from './pilotAnimationLogic';

const GRID = 32;

const OUTLINE = '#0f172a';
const WHITE = '#ffffff';
const GLOVE_SHADE = '#cbd5e1';
const WHEEL_DARK = '#1e293b';
const WHEEL_RIM = '#64748b';
const GOLD = '#facc15';
const GOLD_LIGHT = '#fef08a';
const CYAN = '#38bdf8';
const ORANGE = '#fb923c';
const RED_SHELL = '#ef4444';

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawSparkleStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  color: string,
  big = false,
): void {
  px(ctx, cx, cy, 1, 1, WHITE);
  px(ctx, cx - 1, cy, 1, 1, color);
  px(ctx, cx + 1, cy, 1, 1, color);
  px(ctx, cx, cy - 1, 1, 1, color);
  px(ctx, cx, cy + 1, 1, 1, color);
  if (big) {
    px(ctx, cx - 2, cy, 1, 1, color);
    px(ctx, cx + 2, cy, 1, 1, color);
    px(ctx, cx, cy - 2, 1, 1, color);
    px(ctx, cx, cy + 2, 1, 1, color);
  }
}

function drawGlovedHand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  raised = false,
): void {
  // Classic plump white Mario Bros racing glove with dark outline
  px(ctx, x - 1, y, 5, 4, OUTLINE);
  px(ctx, x, y - 1, 3, 6, OUTLINE);
  px(ctx, x, y, 3, 4, WHITE);
  px(ctx, x, y + 3, 3, 1, GLOVE_SHADE);
  if (raised) {
    px(ctx, x - 1, y + 1, 1, 2, WHITE);
  }
}

function drawSteerWheel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  tilt: -1 | 0 | 1,
): void {
  const x = cx - 4;
  px(ctx, x, cy, 9, 4, OUTLINE);
  px(ctx, x + 1, cy + 1, 7, 2, WHEEL_DARK);
  px(ctx, cx - 1 + tilt, cy + 1, 3, 2, WHEEL_RIM);
}

function drawCapHead(
  ctx: CanvasRenderingContext2D,
  pilot: PilotVisualSpec,
  cx: number,
  cy: number,
  facing: 'front' | 'left' | 'right' | 'back',
  blink: boolean,
  happy: boolean,
): void {
  const tallBonus = pilot.accessory === 'tall_cap' ? 1 : 0;

  // Back of head / spin-out rear view
  if (facing === 'back') {
    px(ctx, cx - 6, cy - 7 - tallBonus, 12, 7 + tallBonus, OUTLINE);
    px(ctx, cx - 5, cy - 6 - tallBonus, 10, 5 + tallBonus, pilot.capHex);
    px(ctx, cx - 4, cy - 5 - tallBonus, 4, 2, WHITE);
    px(ctx, cx - 5, cy - 2, 10, 2, pilot.capDarkHex);
    // Hair at nape
    px(ctx, cx - 5, cy, 10, 5, OUTLINE);
    px(ctx, cx - 4, cy, 8, 4, pilot.hairHex);
    if (pilot.accessory === 'ponytail') {
      px(ctx, cx - 2, cy + 1, 4, 5, pilot.hairHex);
    }
    if (pilot.accessory === 'horns') {
      px(ctx, cx - 7, cy - 7, 2, 3, WHITE);
      px(ctx, cx + 5, cy - 7, 2, 3, WHITE);
    }
    return;
  }

  const shiftX = facing === 'left' ? -1 : facing === 'right' ? 1 : 0;

  // 1. Face & head outline
  px(ctx, cx - 5, cy - 2, 10, 8, OUTLINE);
  px(ctx, cx - 4, cy - 1, 8, 6, pilot.skinHex);
  px(ctx, cx - 4, cy + 4, 8, 1, pilot.skinShadeHex);

  // Sideburns / hair tufts
  px(ctx, cx - 5, cy, 2, 3, pilot.hairHex);
  px(ctx, cx + 3, cy, 2, 3, pilot.hairHex);

  // Flowing ponytail for Valkiria
  if (pilot.accessory === 'ponytail') {
    const tailX = facing === 'right' ? cx - 8 : cx + 5;
    px(ctx, tailX, cy - 1, 3, 5, OUTLINE);
    px(ctx, tailX + (facing === 'right' ? 1 : 0), cy, 2, 3, pilot.hairHex);
  }

  // 2. Classic Mario Bros Peaked Cap
  px(ctx, cx - 6, cy - 7 - tallBonus, 12, 6 + tallBonus, OUTLINE);
  px(ctx, cx - 5, cy - 6 - tallBonus, 10, 4 + tallBonus, pilot.capHex);
  px(ctx, cx - 5, cy - 3, 10, 1, pilot.capDarkHex);

  // Cap Brim extending toward facing side
  const brimX = facing === 'left' ? cx - 7 : facing === 'right' ? cx - 4 : cx - 6;
  px(ctx, brimX, cy - 2, 11, 2, OUTLINE);
  px(ctx, brimX + 1, cy - 2, 9, 1, pilot.capDarkHex);

  // White Circular Mario-Style Cap Emblem Badge
  px(ctx, cx - 2 + shiftX, cy - 6 - tallBonus, 4, 3, WHITE);
  px(ctx, cx - 1 + shiftX, cy - 5 - tallBonus, 2, 1, pilot.capDarkHex);

  // Horns for Martillo V8 (Bowser style)
  if (pilot.accessory === 'horns') {
    px(ctx, cx - 7, cy - 8, 2, 4, OUTLINE);
    px(ctx, cx - 6, cy - 7, 1, 2, WHITE);
    px(ctx, cx + 5, cy - 8, 2, 4, OUTLINE);
    px(ctx, cx + 5, cy - 7, 1, 2, WHITE);
  }

  // Crown accent for Mina Turbo
  if (pilot.accessory === 'crown_grin') {
    px(ctx, cx - 3, cy - 9, 6, 2, GOLD);
    px(ctx, cx - 1, cy - 10, 2, 1, GOLD_LIGHT);
  }

  // 3. Expressive Mario-Style Eyes / Visor
  if (pilot.accessory === 'visor') {
    px(ctx, cx - 4 + shiftX, cy, 8, 2, OUTLINE);
    px(ctx, cx - 3 + shiftX, cy, 3, 1, CYAN);
    px(ctx, cx + 1 + shiftX, cy, 2, 1, WHITE);
  } else if (blink) {
    px(ctx, cx - 3 + shiftX, cy + 1, 2, 1, OUTLINE);
    px(ctx, cx + 1 + shiftX, cy + 1, 2, 1, OUTLINE);
  } else if (happy) {
    // Joyful '^ ^' Mario eyes
    px(ctx, cx - 3 + shiftX, cy, 2, 1, OUTLINE);
    px(ctx, cx + 1 + shiftX, cy, 2, 1, OUTLINE);
    px(ctx, cx - 4 + shiftX, cy + 1, 1, 1, OUTLINE);
    px(ctx, cx + 3 + shiftX, cy + 1, 1, 1, OUTLINE);
  } else {
    px(ctx, cx - 3 + shiftX, cy, 2, 2, WHITE);
    px(ctx, cx + 1 + shiftX, cy, 2, 2, WHITE);
    px(ctx, cx - 2 + shiftX, cy, 1, 2, OUTLINE);
    px(ctx, cx + 1 + shiftX, cy, 1, 2, OUTLINE);
  }

  // Iconic Mario nose + mustache or determined grin
  px(ctx, cx - 1 + shiftX, cy + 2, 2, 2, pilot.skinShadeHex);
  if (pilot.accessory === 'mustache' || pilot.accessory === 'tall_cap') {
    px(ctx, cx - 3 + shiftX, cy + 3, 6, 2, pilot.hairHex);
  } else if (happy || pilot.accessory === 'crown_grin') {
    px(ctx, cx - 2 + shiftX, cy + 3, 4, 2, WHITE);
    px(ctx, cx - 2 + shiftX, cy + 4, 4, 1, OUTLINE);
  } else {
    px(ctx, cx - 1 + shiftX, cy + 4, 3, 1, OUTLINE);
  }
}

function drawTorsoAndOveralls(
  ctx: CanvasRenderingContext2D,
  pilot: PilotVisualSpec,
  cx: number,
  cy: number,
  leanX: number,
): void {
  const bx = cx - 5 + leanX;
  // Torso jacket + overalls with iconic Mario golden buttons!
  px(ctx, bx - 1, cy, 12, 9, OUTLINE);
  px(ctx, bx, cy + 1, 10, 7, pilot.suitHex);
  px(ctx, bx, cy + 6, 10, 2, pilot.suitDarkHex);
  // Overalls bib
  px(ctx, bx + 2, cy + 2, 6, 6, pilot.overallHex);
  // Two iconic gold Mario overall buttons
  px(ctx, bx + 3, cy + 3, 1, 1, GOLD);
  px(ctx, bx + 6, cy + 3, 1, 1, GOLD);
}

function drawKartSeatRim(
  ctx: CanvasRenderingContext2D,
  pilot: PilotVisualSpec,
  bounceY: number,
): void {
  // Grounded open-cockpit GT-Kart nose / cowl at bottom of 32x32 frame
  const y = 24 + bounceY;
  px(ctx, 4, y, 24, 7, OUTLINE);
  px(ctx, 5, y + 1, 22, 5, pilot.suitHex);
  px(ctx, 13, y + 1, 6, 5, pilot.accentHex);
  px(ctx, 6, y + 4, 20, 2, pilot.suitDarkHex);
  // Front corner tires peeking out (classic Super Mario Kart silhouette!)
  px(ctx, 2, y + 2, 4, 5, OUTLINE);
  px(ctx, 3, y + 3, 2, 3, WHEEL_DARK);
  px(ctx, 26, y + 2, 4, 5, OUTLINE);
  px(ctx, 27, y + 3, 2, 3, WHEEL_DARK);
}

/**
 * Draws one crisp 32x32 Mario Bros-style pixel frame onto a dedicated 32x32 canvas buffer.
 */
function renderRaw32x32Frame(
  pilot: PilotVisualSpec,
  state: PilotAnimState,
  frameIdx: number,
  includeBackdrop: boolean,
): HTMLCanvasElement {
  const buf = document.createElement('canvas');
  buf.width = GRID;
  buf.height = GRID;
  const ctx = buf.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const f = ((frameIdx % 4) + 4) % 4;

  if (includeBackdrop) {
    // Clean retro arcade sky backdrop card (no blurry gradients)
    px(ctx, 0, 0, GRID, GRID, '#0f172a');
    px(ctx, 1, 1, GRID - 2, GRID - 2, '#1e293b');
    px(ctx, 1, 22, GRID - 2, 9, '#0f172a');
  }

  const kartBounce = f === 1 ? -1 : f === 3 ? 1 : 0;

  if (state === 'idle_drive') {
    const headY = 11 + (f === 1 ? -1 : f === 3 ? 0 : 0);
    drawKartSeatRim(ctx, pilot, kartBounce);
    drawTorsoAndOveralls(ctx, pilot, 16, 16 + kartBounce, 0);
    drawCapHead(ctx, pilot, 16, headY + kartBounce, 'front', f === 3, false);
    drawSteerWheel(ctx, 16, 21 + kartBounce, 0);
    // Both white-gloved hands gripping the wheel
    drawGlovedHand(ctx, 10, 20 + kartBounce);
    drawGlovedHand(ctx, 19, 20 + kartBounce);
  } else if (state === 'turn_left') {
    const lean = f === 0 ? -1 : -2;
    drawKartSeatRim(ctx, pilot, kartBounce);
    drawTorsoAndOveralls(ctx, pilot, 16, 16 + kartBounce, lean);
    drawCapHead(ctx, pilot, 15 + lean, 11 + kartBounce, 'left', false, false);
    drawSteerWheel(ctx, 15, 21 + kartBounce, -1);
    drawGlovedHand(ctx, 9, 21 + kartBounce);
    drawGlovedHand(ctx, 18, 19 + kartBounce);
    // Mario Kart Drift Sparks popping on outside (right) wheel
    const sparkColor = f % 2 === 0 ? CYAN : ORANGE;
    drawSparkleStar(ctx, 27, 25 - (f % 2) * 2, sparkColor, f === 2);
    if (f >= 1) drawSparkleStar(ctx, 29, 22 - f, GOLD_LIGHT, false);
  } else if (state === 'turn_right') {
    const lean = f === 0 ? 1 : 2;
    drawKartSeatRim(ctx, pilot, kartBounce);
    drawTorsoAndOveralls(ctx, pilot, 16, 16 + kartBounce, lean);
    drawCapHead(ctx, pilot, 17 + lean, 11 + kartBounce, 'right', false, false);
    drawSteerWheel(ctx, 17, 21 + kartBounce, 1);
    drawGlovedHand(ctx, 11, 19 + kartBounce);
    drawGlovedHand(ctx, 20, 21 + kartBounce);
    // Mario Kart Drift Sparks popping on outside (left) wheel
    const sparkColor = f % 2 === 0 ? CYAN : ORANGE;
    drawSparkleStar(ctx, 4, 25 - (f % 2) * 2, sparkColor, f === 2);
    if (f >= 1) drawSparkleStar(ctx, 2, 22 - f, GOLD_LIGHT, false);
  } else if (state === 'boost_fist') {
    // Classic Mario Bros "WAHOO!" fist pump while turbo flames streak past!
    const punchLift = f === 0 ? 1 : f === 1 ? -2 : f === 2 ? -3 : -1;
    // Speed lines behind pilot
    px(ctx, 2 + (f % 2), 6, 4, 1, CYAN);
    px(ctx, 26 - (f % 2), 8, 4, 1, CYAN);
    px(ctx, 1, 14 + (f % 2), 5, 1, GOLD_LIGHT);
    px(ctx, 26, 16 - (f % 2), 5, 1, GOLD_LIGHT);

    drawKartSeatRim(ctx, pilot, f % 2 === 0 ? 0 : -1);
    drawTorsoAndOveralls(ctx, pilot, 16, 15, 0);
    // Raised right arm sleeve
    px(ctx, 22, 9 + punchLift, 3, 8 - punchLift, OUTLINE);
    px(ctx, 23, 10 + punchLift, 1, 6 - punchLift, pilot.suitHex);
    drawCapHead(ctx, pilot, 15, 10, 'front', false, true);
    drawSteerWheel(ctx, 15, 21, 0);
    // Left hand on wheel, Right white glove punching high!
    drawGlovedHand(ctx, 9, 20);
    drawGlovedHand(ctx, 22, 5 + punchLift, true);
    if (f === 1 || f === 2) {
      drawSparkleStar(ctx, 27, 4, GOLD, true);
    }
  } else if (state === 'jump_trick') {
    // Iconic Super Mario Bros mid-air jump pose (arm straight up, knees tucked!)
    const jumpArc = [0, -3, -5, -2][f];
    drawKartSeatRim(ctx, pilot, 1);
    // Mario Jump sparkle burst beneath
    if (f === 1 || f === 2) {
      drawSparkleStar(ctx, 7, 22, GOLD_LIGHT, false);
      drawSparkleStar(ctx, 25, 22, GOLD_LIGHT, false);
    }
    drawTorsoAndOveralls(ctx, pilot, 16, 15 + jumpArc, 0);
    // Raised iconic Mario jump arm!
    px(ctx, 21, 8 + jumpArc, 3, 8, OUTLINE);
    px(ctx, 22, 9 + jumpArc, 1, 6, pilot.suitHex);
    // Trailing left arm out for balance
    px(ctx, 6, 15 + jumpArc, 5, 3, OUTLINE);
    px(ctx, 7, 16 + jumpArc, 3, 1, pilot.suitHex);

    drawCapHead(ctx, pilot, 16, 10 + jumpArc, 'front', false, true);
    drawGlovedHand(ctx, 21, 4 + jumpArc, true);
    drawGlovedHand(ctx, 5, 14 + jumpArc);
  } else if (state === 'item_throw') {
    // Throwing a Mario-style homing shell forward!
    drawKartSeatRim(ctx, pilot, kartBounce);
    drawTorsoAndOveralls(ctx, pilot, 16, 16 + kartBounce, f >= 1 ? 1 : -1);
    drawCapHead(ctx, pilot, 16, 11 + kartBounce, f === 0 ? 'left' : 'right', false, false);
    drawSteerWheel(ctx, 15, 21 + kartBounce, 0);
    drawGlovedHand(ctx, 9, 20 + kartBounce);

    // Throwing hand + Red Mario Shell projectile arc
    if (f === 0) {
      drawGlovedHand(ctx, 21, 14);
      px(ctx, 22, 10, 4, 4, OUTLINE);
      px(ctx, 23, 11, 2, 2, RED_SHELL);
    } else if (f === 1) {
      px(ctx, 20, 14, 5, 3, pilot.suitHex);
      drawGlovedHand(ctx, 24, 13, true);
      px(ctx, 26, 8, 5, 4, OUTLINE);
      px(ctx, 27, 9, 3, 2, RED_SHELL);
      px(ctx, 27, 11, 3, 1, WHITE);
    } else if (f === 2) {
      drawGlovedHand(ctx, 25, 11, true);
      drawSparkleStar(ctx, 28, 6, GOLD, true);
      px(ctx, 28, 3, 3, 3, RED_SHELL);
    } else {
      drawGlovedHand(ctx, 22, 16);
      drawSparkleStar(ctx, 27, 7, CYAN, false);
    }
  } else if (state === 'hit_spin') {
    // Classic 4-frame 360-degree Mario Kart dizzy spin-out with orbiting yellow stars!
    const facings: Array<'front' | 'left' | 'back' | 'right'> = [
      'front',
      'left',
      'back',
      'right',
    ];
    const wobble = f % 2 === 0 ? -1 : 1;
    drawKartSeatRim(ctx, pilot, wobble);
    drawTorsoAndOveralls(ctx, pilot, 16, 16 + wobble, wobble);
    drawCapHead(ctx, pilot, 16, 11 + wobble, facings[f], true, false);
    // Flailing arms in shock
    drawGlovedHand(ctx, 6, 13 + (f % 2) * 2);
    drawGlovedHand(ctx, 23, 15 - (f % 2) * 2);

    // Orbiting dizzy Mario stars around cap!
    const starPositions = [
      [8, 3, 24, 5],
      [13, 2, 19, 6],
      [23, 3, 9, 5],
      [18, 2, 14, 6],
    ][f];
    drawSparkleStar(ctx, starPositions[0], starPositions[1], GOLD, true);
    drawSparkleStar(ctx, starPositions[2], starPositions[3], GOLD_LIGHT, false);
  } else {
    // victory_cheer: Double white-gloved fists jumping & celebrating with golden stars!
    const hop = f === 1 || f === 3 ? -2 : 0;
    drawKartSeatRim(ctx, pilot, 0);
    drawTorsoAndOveralls(ctx, pilot, 16, 15 + hop, 0);
    // Both arms raised high in classic Mario Bros victory pose!
    px(ctx, 7, 9 + hop, 3, 8, OUTLINE);
    px(ctx, 8, 10 + hop, 1, 6, pilot.suitHex);
    px(ctx, 22, 9 + hop, 3, 8, OUTLINE);
    px(ctx, 23, 10 + hop, 1, 6, pilot.suitHex);

    drawCapHead(ctx, pilot, 16, 10 + hop, 'front', false, true);
    drawGlovedHand(ctx, 7, 5 + hop, true);
    drawGlovedHand(ctx, 22, 5 + hop, true);

    // Twinkling victory stars
    if (f % 2 === 0) {
      drawSparkleStar(ctx, 4, 4, GOLD, true);
      drawSparkleStar(ctx, 28, 7, CYAN, false);
    } else {
      drawSparkleStar(ctx, 28, 4, GOLD, true);
      drawSparkleStar(ctx, 4, 8, GOLD_LIGHT, false);
    }
  }

  return buf;
}

// Cache rendered 32x32 frames so HUD and Studio render at ~0ms per frame (zero GC!)
const frameCache = new Map<string, HTMLCanvasElement>();

export function getCachedPilotFrame32(
  pilot: PilotVisualSpec,
  state: PilotAnimState,
  frameIdx: number,
  includeBackdrop = false,
): HTMLCanvasElement {
  const f = ((frameIdx % 4) + 4) % 4;
  const key = `${pilot.id}:${state}:${f}:${includeBackdrop ? 1 : 0}`;
  const hit = frameCache.get(key);
  if (hit) return hit;

  const built = renderRaw32x32Frame(pilot, state, f, includeBackdrop);
  frameCache.set(key, built);
  return built;
}

/**
 * Draws a crisp nearest-neighbor pixel-art Mario Bros pilot frame to any destination canvas.
 */
export function drawPilotPixelFrame(
  ctx: CanvasRenderingContext2D,
  pilot: PilotVisualSpec,
  state: PilotAnimState,
  frameIdx: number,
  destX: number,
  destY: number,
  destSize: number,
  includeBackdrop = false,
): void {
  const frame32 = getCachedPilotFrame32(pilot, state, frameIdx, includeBackdrop);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(frame32, 0, 0, GRID, GRID, destX, destY, destSize, destSize);
  ctx.restore();
}

/**
 * Builds a complete 4-column x 8-row transparent PNG Sprite Sheet canvas (32 frames total)
 * ready for visual inspection or export into Unity / Godot / C# engines.
 */
export function buildPilotSpriteSheetCanvas(
  pilot: PilotVisualSpec,
  cellSize = 64,
): HTMLCanvasElement {
  const cols = 4;
  const rows = PILOT_ANIMATION_SPECS.length;
  const sheet = document.createElement('canvas');
  sheet.width = cols * cellSize;
  sheet.height = rows * cellSize;
  const ctx = sheet.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, sheet.width, sheet.height);

  for (let row = 0; row < rows; row++) {
    const spec = PILOT_ANIMATION_SPECS[row];
    for (let col = 0; col < cols; col++) {
      drawPilotPixelFrame(
        ctx,
        pilot,
        spec.id,
        col,
        col * cellSize,
        row * cellSize,
        cellSize,
        false,
      );
    }
  }
  return sheet;
}

export function downloadPilotSpriteSheetPng(pilot: PilotVisualSpec): void {
  const sheet = buildPilotSpriteSheetCanvas(pilot, 96);
  const url = sheet.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${pilot.id}_mario_style_spritesheet_4x8.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
