import { computeSpriteFrameRect } from './driveFrameSearch';

export interface CustomPilotSpriteOverride {
  pilotId: string;
  sourceName: string;
  objectUrl: string;
  image: HTMLImageElement;
  cols: number;
  rows: number;
  pixelated: boolean;
}

export interface CustomCarTextureOverride {
  sourceName: string;
  objectUrl: string;
  image: HTMLImageElement;
  cols: number;
  rows: number;
  selectedFrame: number;
}

type StoreListener = () => void;

const pilotOverrides = new Map<string, CustomPilotSpriteOverride>();
let carOverride: CustomCarTextureOverride | null = null;
const listeners = new Set<StoreListener>();

function emitChange(): void {
  for (const fn of listeners) {
    fn();
  }
}

export function subscribeCustomFrames(listener: StoreListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen seleccionada.'));
    img.src = src;
  });
}

export async function assignDriveFrameToPilot(options: {
  pilotId: string;
  sourceName: string;
  objectUrl: string;
  cols: number;
  rows: number;
  pixelated: boolean;
}): Promise<CustomPilotSpriteOverride> {
  const image = await loadImageElement(options.objectUrl);
  const entry: CustomPilotSpriteOverride = {
    pilotId: options.pilotId,
    sourceName: options.sourceName,
    objectUrl: options.objectUrl,
    image,
    cols: Math.max(1, Math.floor(options.cols)),
    rows: Math.max(1, Math.floor(options.rows)),
    pixelated: options.pixelated,
  };
  pilotOverrides.set(options.pilotId, entry);
  emitChange();
  return entry;
}

export function clearPilotOverride(pilotId: string): void {
  if (pilotOverrides.delete(pilotId)) {
    emitChange();
  }
}

export function getPilotOverride(pilotId: string): CustomPilotSpriteOverride | null {
  return pilotOverrides.get(pilotId) ?? null;
}

export function listPilotOverrides(): CustomPilotSpriteOverride[] {
  return Array.from(pilotOverrides.values());
}

export async function assignDriveFrameToPlayerCar(options: {
  sourceName: string;
  objectUrl: string;
  cols: number;
  rows: number;
  selectedFrame: number;
}): Promise<CustomCarTextureOverride> {
  const image = await loadImageElement(options.objectUrl);
  carOverride = {
    sourceName: options.sourceName,
    objectUrl: options.objectUrl,
    image,
    cols: Math.max(1, Math.floor(options.cols)),
    rows: Math.max(1, Math.floor(options.rows)),
    selectedFrame: Math.max(0, Math.floor(options.selectedFrame)),
  };
  emitChange();
  return carOverride;
}

export function clearCarOverride(): void {
  if (carOverride !== null) {
    carOverride = null;
    emitChange();
  }
}

export function getCarOverride(): CustomCarTextureOverride | null {
  return carOverride;
}

/**
 * Extracts a single frame from a custom pilot override or sprite sheet and draws it
 * centered with aspect-ratio preservation onto the target canvas context.
 */
export function drawCustomPilotOverrideFrame(
  ctx: CanvasRenderingContext2D,
  override: CustomPilotSpriteOverride,
  rowHint: number,
  frameIdx: number,
  destX: number,
  destY: number,
  destSize: number,
  includeBackdrop: boolean,
): void {
  ctx.save();
  ctx.imageSmoothingEnabled = !override.pixelated;

  if (includeBackdrop) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(destX, destY, destSize, destSize);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(destX + 1, destY + 1, destSize - 2, destSize - 2);
  }

  const totalFrames = override.cols * override.rows;
  let targetFrame = 0;
  if (override.rows >= 8 && override.cols >= 4) {
    // Standard 4x8 pilot sprite sheet: map animation row directly!
    const clampedRow = Math.min(override.rows - 1, Math.max(0, rowHint));
    const col = ((frameIdx % override.cols) + override.cols) % override.cols;
    targetFrame = clampedRow * override.cols + col;
  } else if (totalFrames > 1) {
    targetFrame = ((frameIdx % totalFrames) + totalFrames) % totalFrames;
  }

  const rect = computeSpriteFrameRect(
    override.image.naturalWidth || override.image.width,
    override.image.naturalHeight || override.image.height,
    override.cols,
    override.rows,
    targetFrame,
  );

  // Preserve frame aspect ratio cleanly inside square avatar slot
  const pad = includeBackdrop ? Math.max(1, Math.floor(destSize * 0.05)) : 0;
  const avail = destSize - pad * 2;
  const aspect = rect.sw / Math.max(1, rect.sh);
  let drawW = avail;
  let drawH = avail;
  if (aspect > 1) {
    drawH = avail / aspect;
  } else if (aspect < 1) {
    drawW = avail * aspect;
  }
  const ox = destX + pad + (avail - drawW) * 0.5;
  const oy = destY + pad + (avail - drawH) * 0.5;

  ctx.drawImage(
    override.image,
    rect.sx,
    rect.sy,
    rect.sw,
    rect.sh,
    ox,
    oy,
    drawW,
    drawH,
  );
  ctx.restore();
}

/**
 * Renders the chosen car frame from Drive onto a clean 512x512 canvas ready for Three.js texture mapping.
 */
export function buildCarDecalCanvas(override: CustomCarTextureOverride): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);

  const rect = computeSpriteFrameRect(
    override.image.naturalWidth || override.image.width,
    override.image.naturalHeight || override.image.height,
    override.cols,
    override.rows,
    override.selectedFrame,
  );

  const aspect = rect.sw / Math.max(1, rect.sh);
  let drawW = 480;
  let drawH = 480;
  if (aspect > 1) {
    drawH = 480 / aspect;
  } else if (aspect < 1) {
    drawW = 480 * aspect;
  }

  ctx.imageSmoothingEnabled = rect.sw >= 96 && rect.sh >= 96;
  ctx.drawImage(
    override.image,
    rect.sx,
    rect.sy,
    rect.sw,
    rect.sh,
    (512 - drawW) * 0.5,
    (512 - drawH) * 0.5,
    drawW,
    drawH,
  );
  return canvas;
}
