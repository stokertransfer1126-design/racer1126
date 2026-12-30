/// <reference types="vite/client" />
import * as THREE from 'three';
import { TrackId } from './types';
import texAsphaltStreetUrl from '../assets/images/tex_asphalt_street_1798666968711.jpg';
import texGrassTurfUrl from '../assets/images/tex_grass_turf_1798666969408.jpg';
import texTreeFoliageUrl from '../assets/images/tex_tree_foliage_1798666969944.jpg';
import texTreeBarkUrl from '../assets/images/tex_tree_bark_1798666970894.jpg';
import texBuildingFacadeUrl from '../assets/images/tex_building_facade_1798666971699.jpg';
import texHouseFacadeUrl from '../assets/images/tex_house_facade_1798666973559.jpg';

export interface TrackTextureBundle {
  roadAlbedo: THREE.CanvasTexture;
  roadBump: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  sidewalkBump: THREE.CanvasTexture;
  boostPadMap: THREE.CanvasTexture;
  rampMap: THREE.CanvasTexture;
  checkeredStartMap: THREE.CanvasTexture;
  crosswalkMap: THREE.CanvasTexture;
  chevronSignMap: THREE.CanvasTexture;
  groundDetailMap: THREE.CanvasTexture;
  groundBumpMap: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  barkBumpMap: THREE.CanvasTexture;
  foliageMap: THREE.CanvasTexture;
  foliageBumpMap: THREE.CanvasTexture;
  jacarandaFoliageMap: THREE.CanvasTexture;
  buildingFacadeMap: THREE.CanvasTexture;
  buildingFacadeBumpMap: THREE.CanvasTexture;
  houseFacadeMap: THREE.CanvasTexture;
  houseFacadeBumpMap: THREE.CanvasTexture;
  roofTileMap: THREE.CanvasTexture;
  gantryBannerMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  underglowMap: THREE.CanvasTexture;
  sunHaloMap: THREE.CanvasTexture;
}

const decodedImageCache = new Map<string, HTMLImageElement>();

function loadPhotoImage(url: string, onLoad: (img: HTMLImageElement) => void): void {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  const cached = decodedImageCache.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    onLoad(cached);
    return;
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    decodedImageCache.set(url, img);
    onLoad(img);
  };
  img.src = url;
}

/**
 * Generates a high-contrast linear grayscale bump canvas from a photographic source canvas
 * by reading pixel luminance and stretching micro-contrast for tactile PBR bump depth.
 */
function writeLuminanceBump(
  sourceCanvas: HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  contrast = 1.65,
): void {
  const w = targetCanvas.width;
  const h = targetCanvas.height;
  const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    const boosted = Math.max(0, Math.min(255, 128 + (lum - 128) * contrast));
    d[i] = boosted;
    d[i + 1] = boosted;
    d[i + 2] = boosted;
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Paints realistic weathered asphalt road lane markings, curbs, rubber tire grooves,
 * and subtle bitumen tar cracks over a 1024x1024 asphalt base canvas.
 */
function paintRoadMarkingsOverlay(
  ctx: CanvasRenderingContext2D,
  isGuadalajara: boolean,
  isVolcanic: boolean,
): void {
  const W = 1024;
  const H = 1024;

  // Realistic dark rubber tire wear streaks along the 4 lanes
  const drawTrackGroove = (cx: number, width: number, alpha: number) => {
    const g = ctx.createLinearGradient(cx - width * 0.5, 0, cx + width * 0.5, 0);
    g.addColorStop(0, 'rgba(6, 9, 14, 0)');
    g.addColorStop(0.5, `rgba(6, 9, 14, ${alpha})`);
    g.addColorStop(1, 'rgba(6, 9, 14, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - width * 0.5, 0, width, H);
  };
  drawTrackGroove(175, 118, 0.32);
  drawTrackGroove(380, 118, 0.28);
  drawTrackGroove(644, 118, 0.28);
  drawTrackGroove(849, 118, 0.32);

  // Subtle realistic sealed tar repair cracks meandering across asphalt
  ctx.save();
  ctx.strokeStyle = 'rgba(12, 14, 18, 0.55)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let c = 0; c < 4; c++) {
    const sy = 90 + c * 245;
    ctx.beginPath();
    ctx.moveTo(90 + c * 150, sy);
    ctx.lineTo(155 + c * 150, sy + 42);
    ctx.lineTo(220 + c * 145, sy + 28);
    ctx.lineTo(290 + c * 140, sy + 76);
    ctx.stroke();
  }
  ctx.restore();

  // Subtle curb gutter shading along both edges
  const leftGutter = ctx.createLinearGradient(36, 0, 108, 0);
  leftGutter.addColorStop(0, 'rgba(10, 12, 16, 0.42)');
  leftGutter.addColorStop(1, 'rgba(10, 12, 16, 0)');
  ctx.fillStyle = leftGutter;
  ctx.fillRect(36, 0, 72, H);

  const rightGutter = ctx.createLinearGradient(W - 36, 0, W - 108, 0);
  rightGutter.addColorStop(0, 'rgba(10, 12, 16, 0.42)');
  rightGutter.addColorStop(1, 'rgba(10, 12, 16, 0)');
  ctx.fillStyle = rightGutter;
  ctx.fillRect(W - 108, 0, 72, H);

  if (isGuadalajara) {
    // Authentic weathered Mexican boulevard curbstone (concrete + traffic yellow paint)
    const stripeCount = 8;
    const stripeH = H / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(234, 179, 8, 0.90)' : 'rgba(203, 213, 225, 0.88)';
      ctx.fillRect(0, i * stripeH, 44, stripeH);
      ctx.fillRect(W - 44, i * stripeH, 44, stripeH);
      // Concrete curbstone expansion joint groove
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.fillRect(0, i * stripeH, 44, 4);
      ctx.fillRect(W - 44, i * stripeH, 44, 4);
    }

    // Slightly weathered outer white boulevard shoulder lines
    ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
    ctx.fillRect(54, 0, 11, H);
    ctx.fillRect(W - 65, 0, 11, H);

    // Double-yellow Mexican avenue median lines + reflective vialetas (cat's-eyes)
    ctx.fillStyle = 'rgba(250, 204, 21, 0.92)';
    ctx.fillRect(492, 0, 14, H);
    ctx.fillRect(518, 0, 14, H);
    ctx.fillStyle = '#fef9c3';
    for (let y = 44; y < H; y += 256) {
      ctx.fillRect(507, y, 10, 22);
    }

    // Crisp slightly worn white dashed lane dividers for 4-lane avenue
    ctx.fillStyle = 'rgba(241, 245, 249, 0.86)';
    for (let y = 30; y < H; y += 170) {
      ctx.fillRect(274, y, 12, 82);
      ctx.fillRect(738, y, 12, 82);
    }

    // Subtle asphalt grit speckles over paint lines so paint looks bonded to real asphalt
    ctx.fillStyle = 'rgba(28, 32, 38, 0.32)';
    for (let i = 0; i < 620; i++) {
      const px = ((i * 197) % 3) === 0 ? 490 + (i % 44) : ((i % 2 === 0) ? 272 + (i % 16) : 736 + (i % 16));
      const py = (i * 131) % H;
      ctx.fillRect(px, py, 3, 3);
    }
  } else {
    const stripeCount = 8;
    const stripeH = H / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      const colorA = isVolcanic ? 'rgba(245, 158, 11, 0.92)' : 'rgba(220, 38, 38, 0.92)';
      const colorB = isVolcanic ? 'rgba(30, 41, 59, 0.92)' : 'rgba(241, 245, 249, 0.90)';
      ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
      ctx.fillRect(0, i * stripeH, 52, stripeH);
      ctx.fillRect(W - 52, i * stripeH, 52, stripeH);
    }

    ctx.fillStyle = isVolcanic ? 'rgba(251, 191, 36, 0.88)' : 'rgba(226, 232, 240, 0.88)';
    ctx.fillRect(62, 0, 10, H);
    ctx.fillRect(W - 72, 0, 10, H);

    ctx.fillStyle = isVolcanic ? 'rgba(249, 115, 22, 0.9)' : 'rgba(250, 204, 21, 0.9)';
    for (let y = 32; y < H; y += 128) {
      ctx.fillRect(502, y, 20, 68);
    }
  }
}

export function createTrackTextures(
  trackId: TrackId,
  maxAnisotropy: number,
): TrackTextureBundle {
  const isVolcanic = trackId === 'volcanic-overpass';
  const isGuadalajara = trackId === 'calzada-olimpica';

  // =========================================================================
  // 1. REAL PHOTOGRAPHIC ASPHALT ROAD ALBEDO + BUMP (1024x1024)
  // =========================================================================
  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = 1024;
  roadCanvas.height = 1024;
  const ctx = roadCanvas.getContext('2d')!;

  // Immediate high-detail fallback base until photographic asphalt finishes decoding (~10ms)
  ctx.fillStyle = isVolcanic ? '#20242c' : '#262b33';
  ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 16000; i++) {
    const x = (i * 73) % 1024;
    const y = (i * 197 + Math.floor(i / 7) * 17) % 1024;
    const lum = 26 + (i % 34);
    ctx.fillStyle = `rgb(${lum},${lum + 1},${lum + 3})`;
    ctx.fillRect(x, y, 2, 2);
  }
  paintRoadMarkingsOverlay(ctx, isGuadalajara, isVolcanic);

  const roadAlbedo = new THREE.CanvasTexture(roadCanvas);
  roadAlbedo.colorSpace = THREE.SRGBColorSpace;
  roadAlbedo.wrapS = THREE.RepeatWrapping;
  roadAlbedo.wrapT = THREE.RepeatWrapping;
  roadAlbedo.repeat.set(1, 56);
  roadAlbedo.anisotropy = maxAnisotropy;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  writeLuminanceBump(roadCanvas, bumpCanvas, 1.5);
  const roadBump = new THREE.CanvasTexture(bumpCanvas);
  roadBump.wrapS = THREE.RepeatWrapping;
  roadBump.wrapT = THREE.RepeatWrapping;
  roadBump.repeat.set(2, 112);
  roadBump.anisotropy = maxAnisotropy;

  loadPhotoImage(texAsphaltStreetUrl, (img) => {
    // Tile photographic asphalt 2x2 cleanly across the 4-lane boulevard width for sharp close-up stone grain
    ctx.drawImage(img, 0, 0, 512, 512);
    ctx.drawImage(img, 512, 0, 512, 512);
    ctx.drawImage(img, 0, 512, 512, 512);
    ctx.drawImage(img, 512, 512, 512, 512);

    // Subtle track atmosphere tint so volcanic stays moody dark basalt while Guadalajara stays authentic sunlit grey-black asphalt
    if (isVolcanic) {
      ctx.fillStyle = 'rgba(14, 16, 26, 0.34)';
      ctx.fillRect(0, 0, 1024, 1024);
    } else if (isGuadalajara) {
      ctx.fillStyle = 'rgba(26, 30, 36, 0.14)';
      ctx.fillRect(0, 0, 1024, 1024);
    }

    // Derive crisp asphalt mineral aggregate bump BEFORE painting flat road lines
    writeLuminanceBump(roadCanvas, bumpCanvas, 2.0);
    roadBump.needsUpdate = true;

    paintRoadMarkingsOverlay(ctx, isGuadalajara, isVolcanic);
    roadAlbedo.needsUpdate = true;
  });

  // =========================================================================
  // 2. REALISTIC TEXTURED CONCRETE SIDEWALK PAVERS + CURB JOINTS (512x512)
  // =========================================================================
  const swCanvas = document.createElement('canvas');
  swCanvas.width = 512;
  swCanvas.height = 512;
  const swCtx = swCanvas.getContext('2d')!;
  swCtx.fillStyle = '#c8c3b8';
  swCtx.fillRect(0, 0, 512, 512);
  // Subtle concrete aggregate noise & weathering patches
  for (let i = 0; i < 8000; i++) {
    const sx = (i * 83) % 512;
    const sy = (i * 157 + Math.floor(i / 11) * 13) % 512;
    const v = 172 + (i % 46);
    swCtx.fillStyle = `rgb(${v},${v - 4},${v - 11})`;
    swCtx.fillRect(sx, sy, 2, 2);
  }
  // Concrete sidewalk paver slab grid (2 columns x 4 rows) with bevel highlights & shadowed joints
  for (let row = 0; row < 4; row++) {
    const y = row * 128;
    // Slight slab-to-slab concrete tone variation
    swCtx.fillStyle = row % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(60,55,48,0.05)';
    swCtx.fillRect(0, y, 512, 128);
    swCtx.fillStyle = 'rgba(52, 58, 66, 0.58)';
    swCtx.fillRect(0, y, 512, 4);
    swCtx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    swCtx.fillRect(0, y + 4, 512, 2);
  }
  // Center longitudinal concrete expansion seam + inner curb edge
  swCtx.fillStyle = 'rgba(52, 58, 66, 0.52)';
  swCtx.fillRect(254, 0, 4, 512);
  swCtx.fillStyle = 'rgba(92, 96, 102, 0.65)';
  swCtx.fillRect(0, 0, 26, 512); // curb coping lip

  const sidewalkMap = new THREE.CanvasTexture(swCanvas);
  sidewalkMap.colorSpace = THREE.SRGBColorSpace;
  sidewalkMap.wrapS = THREE.RepeatWrapping;
  sidewalkMap.wrapT = THREE.RepeatWrapping;
  sidewalkMap.repeat.set(1, 95);
  sidewalkMap.anisotropy = maxAnisotropy;

  const swBumpCanvas = document.createElement('canvas');
  swBumpCanvas.width = 256;
  swBumpCanvas.height = 256;
  writeLuminanceBump(swCanvas, swBumpCanvas, 1.9);
  const sidewalkBump = new THREE.CanvasTexture(swBumpCanvas);
  sidewalkBump.wrapS = THREE.RepeatWrapping;
  sidewalkBump.wrapT = THREE.RepeatWrapping;
  sidewalkBump.repeat.set(1, 95);
  sidewalkBump.anisotropy = maxAnisotropy;

  // =========================================================================
  // 3. REAL PHOTOGRAPHIC GRASS TURF & TERRAIN ALBEDO + BUMP (512x512)
  // =========================================================================
  const gndCanvas = document.createElement('canvas');
  gndCanvas.width = 512;
  gndCanvas.height = 512;
  const gdCtx = gndCanvas.getContext('2d')!;
  const gndBumpCanvas = document.createElement('canvas');
  gndBumpCanvas.width = 256;
  gndBumpCanvas.height = 256;

  if (isGuadalajara) {
    gdCtx.fillStyle = '#3f6a2f';
    gdCtx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 6500; i++) {
      const gx = (i * 89) % 512;
      const gy = (i * 173 + Math.floor(i / 9) * 17) % 512;
      gdCtx.fillStyle = i % 3 === 0 ? '#55873a' : '#2e5422';
      gdCtx.fillRect(gx, gy, 2, 4);
    }
    writeLuminanceBump(gndCanvas, gndBumpCanvas, 1.7);
  } else if (isVolcanic) {
    gdCtx.fillStyle = '#15121d';
    gdCtx.fillRect(0, 0, 512, 512);
    gdCtx.strokeStyle = '#ea580c';
    gdCtx.lineWidth = 7;
    gdCtx.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const sx = (i * 73) % 512;
      const sy = (i * 119) % 512;
      gdCtx.beginPath();
      gdCtx.moveTo(sx, sy);
      gdCtx.lineTo((sx + 110) % 512, (sy + 68) % 512);
      gdCtx.lineTo((sx + 195) % 512, (sy + 140) % 512);
      gdCtx.stroke();
    }
    gdCtx.strokeStyle = '#facc15';
    gdCtx.lineWidth = 2.5;
    for (let i = 0; i < 14; i++) {
      const sx = (i * 73) % 512;
      const sy = (i * 119) % 512;
      gdCtx.beginPath();
      gdCtx.moveTo(sx, sy);
      gdCtx.lineTo((sx + 110) % 512, (sy + 68) % 512);
      gdCtx.stroke();
    }
    writeLuminanceBump(gndCanvas, gndBumpCanvas, 1.5);
  } else {
    gdCtx.fillStyle = '#0a6584';
    gdCtx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 22) {
      gdCtx.strokeStyle = y % 44 === 0 ? 'rgba(186, 230, 253, 0.32)' : 'rgba(14, 165, 233, 0.25)';
      gdCtx.lineWidth = 4;
      gdCtx.beginPath();
      for (let x = 0; x <= 512; x += 32) {
        const wy = y + Math.sin((x / 512) * Math.PI * 4 + y * 0.2) * 5;
        if (x === 0) gdCtx.moveTo(x, wy);
        else gdCtx.lineTo(x, wy);
      }
      gdCtx.stroke();
    }
    writeLuminanceBump(gndCanvas, gndBumpCanvas, 1.2);
  }

  const groundDetailMap = new THREE.CanvasTexture(gndCanvas);
  groundDetailMap.colorSpace = THREE.SRGBColorSpace;
  groundDetailMap.wrapS = THREE.RepeatWrapping;
  groundDetailMap.wrapT = THREE.RepeatWrapping;
  groundDetailMap.repeat.set(isGuadalajara ? 180 : 22, isGuadalajara ? 180 : 22);
  groundDetailMap.anisotropy = maxAnisotropy;

  const groundBumpMap = new THREE.CanvasTexture(gndBumpCanvas);
  groundBumpMap.wrapS = THREE.RepeatWrapping;
  groundBumpMap.wrapT = THREE.RepeatWrapping;
  groundBumpMap.repeat.set(isGuadalajara ? 180 : 22, isGuadalajara ? 180 : 22);
  groundBumpMap.anisotropy = maxAnisotropy;

  if (isGuadalajara) {
    loadPhotoImage(texGrassTurfUrl, (img) => {
      gdCtx.drawImage(img, 0, 0, 512, 512);
      // Natural rich shadow depth so photographic turf feels grounded next to sunlit concrete sidewalks
      gdCtx.fillStyle = 'rgba(18, 40, 14, 0.14)';
      gdCtx.fillRect(0, 0, 512, 512);
      groundDetailMap.needsUpdate = true;

      writeLuminanceBump(gndCanvas, gndBumpCanvas, 2.0);
      groundBumpMap.needsUpdate = true;
    });
  }

  // =========================================================================
  // 4. REAL PHOTOGRAPHIC TREE BARK + BOTANICAL FOLIAGE (GREEN & JACARANDA)
  // =========================================================================
  const barkCanvas = document.createElement('canvas');
  barkCanvas.width = 512;
  barkCanvas.height = 512;
  const bkCtx = barkCanvas.getContext('2d')!;
  bkCtx.fillStyle = '#4a3525';
  bkCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 420; i++) {
    bkCtx.fillStyle = i % 2 === 0 ? '#322217' : '#634a36';
    bkCtx.fillRect((i * 29) % 512, 0, 4, 512);
  }
  const barkMap = new THREE.CanvasTexture(barkCanvas);
  barkMap.colorSpace = THREE.SRGBColorSpace;
  barkMap.wrapS = THREE.RepeatWrapping;
  barkMap.wrapT = THREE.RepeatWrapping;
  barkMap.repeat.set(2, 3);
  barkMap.anisotropy = maxAnisotropy;

  const barkBumpCanvas = document.createElement('canvas');
  barkBumpCanvas.width = 256;
  barkBumpCanvas.height = 256;
  writeLuminanceBump(barkCanvas, barkBumpCanvas, 2.0);
  const barkBumpMap = new THREE.CanvasTexture(barkBumpCanvas);
  barkBumpMap.wrapS = THREE.RepeatWrapping;
  barkBumpMap.wrapT = THREE.RepeatWrapping;
  barkBumpMap.repeat.set(2, 3);
  barkBumpMap.anisotropy = maxAnisotropy;

  loadPhotoImage(texTreeBarkUrl, (img) => {
    bkCtx.drawImage(img, 0, 0, 512, 512);
    barkMap.needsUpdate = true;
    writeLuminanceBump(barkCanvas, barkBumpCanvas, 2.2);
    barkBumpMap.needsUpdate = true;
  });

  const foliageCanvas = document.createElement('canvas');
  foliageCanvas.width = 512;
  foliageCanvas.height = 512;
  const flCtx = foliageCanvas.getContext('2d')!;
  flCtx.fillStyle = '#2d6628';
  flCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1600; i++) {
    flCtx.fillStyle = i % 3 === 0 ? '#488d3a' : i % 3 === 1 ? '#1c471b' : '#3a7a2e';
    flCtx.beginPath();
    flCtx.arc((i * 67) % 512, (i * 113) % 512, 7, 0, Math.PI * 2);
    flCtx.fill();
  }
  const foliageMap = new THREE.CanvasTexture(foliageCanvas);
  foliageMap.colorSpace = THREE.SRGBColorSpace;
  foliageMap.wrapS = THREE.RepeatWrapping;
  foliageMap.wrapT = THREE.RepeatWrapping;
  foliageMap.repeat.set(2, 2);
  foliageMap.anisotropy = maxAnisotropy;

  const foliageBumpCanvas = document.createElement('canvas');
  foliageBumpCanvas.width = 256;
  foliageBumpCanvas.height = 256;
  writeLuminanceBump(foliageCanvas, foliageBumpCanvas, 1.9);
  const foliageBumpMap = new THREE.CanvasTexture(foliageBumpCanvas);
  foliageBumpMap.wrapS = THREE.RepeatWrapping;
  foliageBumpMap.wrapT = THREE.RepeatWrapping;
  foliageBumpMap.repeat.set(2, 2);
  foliageBumpMap.anisotropy = maxAnisotropy;

  // Authentic blooming Guadalajara Jacaranda canopy (derived from the real botanical leaf photo,
  // preserving deep natural leaf crevices while shifting green chlorophyll into organic violet-lilac blossoms)
  const jacCanvas = document.createElement('canvas');
  jacCanvas.width = 512;
  jacCanvas.height = 512;
  const jacCtx = jacCanvas.getContext('2d', { willReadFrequently: true })!;
  jacCtx.fillStyle = '#6d4fa8';
  jacCtx.fillRect(0, 0, 512, 512);
  const jacarandaFoliageMap = new THREE.CanvasTexture(jacCanvas);
  jacarandaFoliageMap.colorSpace = THREE.SRGBColorSpace;
  jacarandaFoliageMap.wrapS = THREE.RepeatWrapping;
  jacarandaFoliageMap.wrapT = THREE.RepeatWrapping;
  jacarandaFoliageMap.repeat.set(2, 2);
  jacarandaFoliageMap.anisotropy = maxAnisotropy;

  loadPhotoImage(texTreeFoliageUrl, (img) => {
    flCtx.drawImage(img, 0, 0, 512, 512);
    foliageMap.needsUpdate = true;

    writeLuminanceBump(foliageCanvas, foliageBumpCanvas, 2.1);
    foliageBumpMap.needsUpdate = true;

    // Remap real leaf luminance into realistic blooming purple-lavender jacaranda blossoms with dark leaf shadows
    jacCtx.drawImage(img, 0, 0, 512, 512);
    const data = jacCtx.getImageData(0, 0, 512, 512);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i];
      const g = px[i + 1];
      const b = px[i + 2];
      const lum = (r * 0.25 + g * 0.62 + b * 0.13) / 255;
      // Deep shadowed crevices stay dark indigo-green; sunlit canopy tips bloom rich lilac-violet
      px[i] = Math.min(255, Math.round(lum * 172 + lum * lum * 56));
      px[i + 1] = Math.min(255, Math.round(lum * 112 + lum * lum * 42));
      px[i + 2] = Math.min(255, Math.round(lum * 228 + lum * lum * 36));
    }
    jacCtx.putImageData(data, 0, 0);
    jacarandaFoliageMap.needsUpdate = true;
  });

  // =========================================================================
  // 5. REAL PHOTOGRAPHIC URBAN BUILDING & RESIDENTIAL HOUSE FACADES + ROOF TILES
  // =========================================================================
  const bldCanvas = document.createElement('canvas');
  bldCanvas.width = 512;
  bldCanvas.height = 512;
  const blCtx = bldCanvas.getContext('2d')!;
  blCtx.fillStyle = '#9ea4ad';
  blCtx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      blCtx.fillStyle = '#1f334a';
      blCtx.fillRect(col * 128 + 20, row * 128 + 18, 88, 86);
      blCtx.fillStyle = '#64748b';
      blCtx.fillRect(col * 128 + 16, row * 128 + 104, 96, 10);
    }
  }
  const buildingFacadeMap = new THREE.CanvasTexture(bldCanvas);
  buildingFacadeMap.colorSpace = THREE.SRGBColorSpace;
  buildingFacadeMap.wrapS = THREE.RepeatWrapping;
  buildingFacadeMap.wrapT = THREE.RepeatWrapping;
  buildingFacadeMap.anisotropy = maxAnisotropy;

  const bldBumpCanvas = document.createElement('canvas');
  bldBumpCanvas.width = 256;
  bldBumpCanvas.height = 256;
  writeLuminanceBump(bldCanvas, bldBumpCanvas, 1.8);
  const buildingFacadeBumpMap = new THREE.CanvasTexture(bldBumpCanvas);
  buildingFacadeBumpMap.wrapS = THREE.RepeatWrapping;
  buildingFacadeBumpMap.wrapT = THREE.RepeatWrapping;
  buildingFacadeBumpMap.anisotropy = maxAnisotropy;

  loadPhotoImage(texBuildingFacadeUrl, (img) => {
    blCtx.drawImage(img, 0, 0, 512, 512);
    buildingFacadeMap.needsUpdate = true;
    writeLuminanceBump(bldCanvas, bldBumpCanvas, 1.9);
    buildingFacadeBumpMap.needsUpdate = true;
  });

  const houseCanvas = document.createElement('canvas');
  houseCanvas.width = 512;
  houseCanvas.height = 512;
  const hsCtx = houseCanvas.getContext('2d')!;
  hsCtx.fillStyle = '#d4b285';
  hsCtx.fillRect(0, 0, 512, 512);
  hsCtx.fillStyle = '#9e8b73';
  hsCtx.fillRect(0, 448, 512, 64);
  for (let col = 0; col < 3; col++) {
    hsCtx.fillStyle = '#5a3a22';
    hsCtx.fillRect(col * 165 + 32, 185, 100, 128);
    hsCtx.fillStyle = '#253240';
    hsCtx.fillRect(col * 165 + 48, 200, 68, 98);
  }
  const houseFacadeMap = new THREE.CanvasTexture(houseCanvas);
  houseFacadeMap.colorSpace = THREE.SRGBColorSpace;
  houseFacadeMap.wrapS = THREE.RepeatWrapping;
  houseFacadeMap.wrapT = THREE.RepeatWrapping;
  houseFacadeMap.anisotropy = maxAnisotropy;

  const houseBumpCanvas = document.createElement('canvas');
  houseBumpCanvas.width = 256;
  houseBumpCanvas.height = 256;
  writeLuminanceBump(houseCanvas, houseBumpCanvas, 1.7);
  const houseFacadeBumpMap = new THREE.CanvasTexture(houseBumpCanvas);
  houseFacadeBumpMap.wrapS = THREE.RepeatWrapping;
  houseFacadeBumpMap.wrapT = THREE.RepeatWrapping;
  houseFacadeBumpMap.anisotropy = maxAnisotropy;

  loadPhotoImage(texHouseFacadeUrl, (img) => {
    hsCtx.drawImage(img, 0, 0, 512, 512);
    houseFacadeMap.needsUpdate = true;
    writeLuminanceBump(houseCanvas, houseBumpCanvas, 1.8);
    houseFacadeBumpMap.needsUpdate = true;
  });

  // Procedural Terracotta Clay Roof Tile Texture (corrugated Spanish/Mexican teja roof)
  const roofCanvas = document.createElement('canvas');
  roofCanvas.width = 256;
  roofCanvas.height = 256;
  const rfCtx = roofCanvas.getContext('2d')!;
  rfCtx.fillStyle = '#8f3f27';
  rfCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const ry = row * 32;
    for (let col = 0; col < 12; col++) {
      const rx = col * (256 / 12);
      const grad = rfCtx.createLinearGradient(rx, ry, rx + 22, ry);
      grad.addColorStop(0, '#5d2616');
      grad.addColorStop(0.35, '#b65436');
      grad.addColorStop(0.75, '#9d4329');
      grad.addColorStop(1, '#4c1e10');
      rfCtx.fillStyle = grad;
      rfCtx.fillRect(rx, ry + 2, 22, 28);
    }
    // Cast lip shadow between overlapping tile rows
    rfCtx.fillStyle = 'rgba(26, 10, 6, 0.55)';
    rfCtx.fillRect(0, ry + 28, 256, 4);
  }
  const roofTileMap = new THREE.CanvasTexture(roofCanvas);
  roofTileMap.colorSpace = THREE.SRGBColorSpace;
  roofTileMap.wrapS = THREE.RepeatWrapping;
  roofTileMap.wrapT = THREE.RepeatWrapping;
  roofTileMap.repeat.set(3, 2);
  roofTileMap.anisotropy = maxAnisotropy;

  // =========================================================================
  // 6. BOOST PADS, RAMPS, START LINE, ZEBRA CROSSWALK & SIGNS
  // =========================================================================
  const padCanvas = document.createElement('canvas');
  padCanvas.width = 256;
  padCanvas.height = 512;
  const pCtx = padCanvas.getContext('2d')!;
  pCtx.fillStyle = '#091526';
  pCtx.fillRect(0, 0, 256, 512);
  const grad = pCtx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#f59e0b');
  grad.addColorStop(0.5, '#06b6d4');
  grad.addColorStop(1, '#38bdf8');
  pCtx.strokeStyle = grad;
  pCtx.lineWidth = 26;
  pCtx.lineCap = 'round';
  pCtx.lineJoin = 'round';
  for (let y = 70; y < 512; y += 110) {
    pCtx.beginPath();
    pCtx.moveTo(36, y + 48);
    pCtx.lineTo(128, y - 16);
    pCtx.lineTo(220, y + 48);
    pCtx.stroke();
  }
  const boostPadMap = new THREE.CanvasTexture(padCanvas);
  boostPadMap.colorSpace = THREE.SRGBColorSpace;
  boostPadMap.anisotropy = maxAnisotropy;

  const rampCanvas = document.createElement('canvas');
  rampCanvas.width = 256;
  rampCanvas.height = 512;
  const rCtx = rampCanvas.getContext('2d')!;
  rCtx.fillStyle = '#141925';
  rCtx.fillRect(0, 0, 256, 512);
  rCtx.fillStyle = '#facc15';
  rCtx.fillRect(0, 0, 22, 512);
  rCtx.fillRect(234, 0, 22, 512);
  rCtx.fillStyle = '#0f172a';
  for (let y = 0; y < 512; y += 48) {
    rCtx.fillRect(0, y, 22, 24);
    rCtx.fillRect(234, y, 22, 24);
  }
  const rGrad = rCtx.createLinearGradient(0, 512, 0, 0);
  rGrad.addColorStop(0, '#f97316');
  rGrad.addColorStop(0.5, '#facc15');
  rGrad.addColorStop(1, '#38bdf8');
  rCtx.strokeStyle = rGrad;
  rCtx.lineWidth = 24;
  rCtx.lineCap = 'round';
  rCtx.lineJoin = 'round';
  for (let y = 64; y < 512; y += 104) {
    rCtx.beginPath();
    rCtx.moveTo(42, y + 44);
    rCtx.lineTo(128, y - 18);
    rCtx.lineTo(214, y + 44);
    rCtx.stroke();
  }
  const rampMap = new THREE.CanvasTexture(rampCanvas);
  rampMap.colorSpace = THREE.SRGBColorSpace;
  rampMap.anisotropy = maxAnisotropy;

  const chkCanvas = document.createElement('canvas');
  chkCanvas.width = 512;
  chkCanvas.height = 128;
  const cCtx = chkCanvas.getContext('2d')!;
  const sqSize = 32;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 16; col++) {
      cCtx.fillStyle = (row + col) % 2 === 0 ? '#f8fafc' : '#111827';
      cCtx.fillRect(col * sqSize, row * sqSize, sqSize, sqSize);
    }
  }
  cCtx.fillStyle = '#f59e0b';
  cCtx.fillRect(0, 0, 512, 6);
  cCtx.fillRect(0, 122, 512, 6);
  const checkeredStartMap = new THREE.CanvasTexture(chkCanvas);
  checkeredStartMap.colorSpace = THREE.SRGBColorSpace;
  checkeredStartMap.anisotropy = maxAnisotropy;

  // Weathered Urban Pedestrian Zebra Crosswalk Strip (transparent gaps so real asphalt shows through)
  const cwCanvas = document.createElement('canvas');
  cwCanvas.width = 512;
  cwCanvas.height = 128;
  const cwCtx = cwCanvas.getContext('2d')!;
  cwCtx.clearRect(0, 0, 512, 128);
  cwCtx.fillStyle = 'rgba(241, 245, 249, 0.84)';
  for (let x = 22; x < 490; x += 48) {
    cwCtx.fillRect(x, 16, 26, 96);
  }
  // Subtle tire wear scuffs across zebra bars
  cwCtx.clearRect(82, 16, 18, 96);
  cwCtx.fillStyle = 'rgba(241, 245, 249, 0.35)';
  cwCtx.fillRect(82, 16, 18, 96);
  const crosswalkMap = new THREE.CanvasTexture(cwCanvas);
  crosswalkMap.colorSpace = THREE.SRGBColorSpace;
  crosswalkMap.anisotropy = maxAnisotropy;

  const chevCanvas = document.createElement('canvas');
  chevCanvas.width = 128;
  chevCanvas.height = 128;
  const chCtx = chevCanvas.getContext('2d')!;
  chCtx.fillStyle = '#0f172a';
  chCtx.fillRect(0, 0, 128, 128);
  chCtx.strokeStyle = '#facc15';
  chCtx.lineWidth = 6;
  chCtx.strokeRect(4, 4, 120, 120);
  chCtx.fillStyle = '#facc15';
  chCtx.beginPath();
  chCtx.moveTo(32, 22);
  chCtx.lineTo(68, 22);
  chCtx.lineTo(100, 64);
  chCtx.lineTo(68, 106);
  chCtx.lineTo(32, 106);
  chCtx.lineTo(64, 64);
  chCtx.closePath();
  chCtx.fill();
  const chevronSignMap = new THREE.CanvasTexture(chevCanvas);
  chevronSignMap.colorSpace = THREE.SRGBColorSpace;
  chevronSignMap.anisotropy = maxAnisotropy;

  const banCanvas = document.createElement('canvas');
  banCanvas.width = 512;
  banCanvas.height = 128;
  const gCtx = banCanvas.getContext('2d')!;
  gCtx.fillStyle = '#0f172a';
  gCtx.fillRect(0, 0, 512, 128);
  const sq = 32;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 16; c++) {
      gCtx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#111827';
      gCtx.fillRect(c * sq, r * sq, sq, sq);
    }
  }
  if (isGuadalajara) {
    gCtx.fillStyle = '#065f46';
    gCtx.fillRect(0, 64, 512, 64);
    gCtx.strokeStyle = '#f8fafc';
    gCtx.lineWidth = 4;
    gCtx.strokeRect(4, 67, 504, 58);
    gCtx.fillStyle = '#ffffff';
    gCtx.font = 'bold 26px "Chakra Petch", sans-serif';
    gCtx.textAlign = 'center';
    gCtx.textBaseline = 'middle';
    gCtx.fillText('CALZADA OLÍMPICA · GUADALAJARA', 256, 97);
  } else {
    gCtx.fillStyle = '#0b1120';
    gCtx.fillRect(0, 64, 512, 64);
    gCtx.fillStyle = '#f59e0b';
    gCtx.fillRect(0, 62, 512, 5);
    gCtx.fillStyle = '#fbbf24';
    gCtx.font = 'bold 34px "Chakra Petch", sans-serif';
    gCtx.textAlign = 'center';
    gCtx.textBaseline = 'middle';
    gCtx.fillText('APEX BURNOUT · META', 256, 98);
  }
  const gantryBannerMap = new THREE.CanvasTexture(banCanvas);
  gantryBannerMap.colorSpace = THREE.SRGBColorSpace;
  gantryBannerMap.anisotropy = maxAnisotropy;

  const shCanvas = document.createElement('canvas');
  shCanvas.width = 128;
  shCanvas.height = 128;
  const sCtx = shCanvas.getContext('2d')!;
  const rad = sCtx.createRadialGradient(64, 64, 12, 64, 64, 62);
  rad.addColorStop(0, 'rgba(0,0,0,0.85)');
  rad.addColorStop(0.58, 'rgba(0,0,0,0.45)');
  rad.addColorStop(1, 'rgba(0,0,0,0)');
  sCtx.fillStyle = rad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadowMap = new THREE.CanvasTexture(shCanvas);

  const ugCanvas = document.createElement('canvas');
  ugCanvas.width = 128;
  ugCanvas.height = 128;
  const uCtx = ugCanvas.getContext('2d')!;
  const uRad = uCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
  uRad.addColorStop(0, 'rgba(255,255,255,0.95)');
  uRad.addColorStop(0.45, 'rgba(255,255,255,0.42)');
  uRad.addColorStop(1, 'rgba(255,255,255,0)');
  uCtx.fillStyle = uRad;
  uCtx.fillRect(0, 0, 128, 128);
  const underglowMap = new THREE.CanvasTexture(ugCanvas);

  const sunCanvas = document.createElement('canvas');
  sunCanvas.width = 256;
  sunCanvas.height = 256;
  const snCtx = sunCanvas.getContext('2d')!;
  const snRad = snCtx.createRadialGradient(128, 128, 4, 128, 128, 126);
  snRad.addColorStop(0.0, 'rgba(255, 253, 240, 1.0)');
  snRad.addColorStop(0.16, 'rgba(255, 247, 205, 0.98)');
  snRad.addColorStop(0.24, 'rgba(253, 224, 130, 0.72)');
  snRad.addColorStop(0.46, 'rgba(251, 191, 36, 0.28)');
  snRad.addColorStop(0.75, 'rgba(245, 158, 11, 0.08)');
  snRad.addColorStop(1.0, 'rgba(245, 158, 11, 0)');
  snCtx.fillStyle = snRad;
  snCtx.fillRect(0, 0, 256, 256);
  const sunHaloMap = new THREE.CanvasTexture(sunCanvas);
  sunHaloMap.colorSpace = THREE.SRGBColorSpace;

  return {
    roadAlbedo,
    roadBump,
    sidewalkMap,
    sidewalkBump,
    boostPadMap,
    rampMap,
    checkeredStartMap,
    crosswalkMap,
    chevronSignMap,
    groundDetailMap,
    groundBumpMap,
    barkMap,
    barkBumpMap,
    foliageMap,
    foliageBumpMap,
    jacarandaFoliageMap,
    buildingFacadeMap,
    buildingFacadeBumpMap,
    houseFacadeMap,
    houseFacadeBumpMap,
    roofTileMap,
    gantryBannerMap,
    contactShadowMap,
    underglowMap,
    sunHaloMap,
  };
}
