import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDriveQuery,
  classifyDriveAsset,
  computeSpriteFrameRect,
  escapeDriveQueryLiteral,
  FOLDER_MIME,
  inferSpriteGrid,
  sortClassifiedAssets,
} from './driveFrameSearch';

test('escapeDriveQueryLiteral escapes single quotes and backslashes', () => {
  assert.equal(escapeDriveQueryLiteral("mario's\\v2"), "mario\\'s\\\\v2");
});

test('classifyDriveAsset identifies game version folders and zip archives', () => {
  const folder = classifyDriveAsset({
    id: 'f1',
    name: 'Juego Kart v2.1',
    mimeType: FOLDER_MIME,
  });
  assert.equal(folder.category, 'game_version');
  assert.equal(folder.isFolder, true);
  assert.ok(folder.score > 20);

  const zip = classifyDriveAsset({
    id: 'z1',
    name: 'apex-kart-backup-v3.zip',
    mimeType: 'application/zip',
  });
  assert.equal(zip.category, 'game_version');
  assert.equal(zip.isZip, true);
});

test('classifyDriveAsset distinguishes car frames, character frames, and sprite sheets', () => {
  const car = classifyDriveAsset({
    id: 'img1',
    name: 'coche_rojo_frame_01.png',
    mimeType: 'image/png',
    relativePath: 'Juego v2/sprites/coches/coche_rojo_frame_01.png',
  });
  assert.equal(car.category, 'car_frame');
  assert.equal(car.isImage, true);

  const character = classifyDriveAsset({
    id: 'img2',
    name: 'piloto_mario_jump.png',
    mimeType: 'image/png',
  });
  assert.equal(character.category, 'character_frame');

  const sheet = classifyDriveAsset({
    id: 'img3',
    name: 'atlas_anim_4x8.png',
    mimeType: 'image/png',
    imageMediaMetadata: { width: 384, height: 768 },
  });
  assert.equal(sheet.category, 'sprite_sheet');
});

test('buildDriveQuery produces safe Drive v3 queries for each mode', () => {
  const qVersions = buildDriveQuery({ mode: 'game_versions' });
  assert.ok(qVersions.includes('trashed = false'));
  assert.ok(qVersions.includes(FOLDER_MIME));
  assert.ok(qVersions.includes("name contains 'juego'"));

  const qCars = buildDriveQuery({ mode: 'car_frames', searchText: "kart's" });
  assert.ok(qCars.includes("mimeType contains 'image/'"));
  assert.ok(qCars.includes("name contains 'kart\\'s'"));

  const qFolder = buildDriveQuery({ mode: 'browse_folders', folderId: 'folder_123' });
  assert.ok(qFolder.includes("'folder_123' in parents"));
});

test('sortClassifiedAssets prioritizes matching category and folders in browse mode', () => {
  const folder = classifyDriveAsset({ id: '1', name: 'assets', mimeType: FOLDER_MIME });
  const imgCar = classifyDriveAsset({ id: '2', name: 'kart_turbo.png', mimeType: 'image/png' });
  const imgOther = classifyDriveAsset({ id: '3', name: 'background.png', mimeType: 'image/png' });

  const sortedBrowse = sortClassifiedAssets([imgOther, imgCar, folder], 'browse_folders');
  assert.equal(sortedBrowse[0].file.id, '1');

  const sortedCars = sortClassifiedAssets([imgOther, imgCar], 'car_frames');
  assert.equal(sortedCars[0].file.id, '2');
});

test('inferSpriteGrid and computeSpriteFrameRect detect 4x8 sheets and horizontal strips', () => {
  const sheet4x8 = inferSpriteGrid('player_mario_spritesheet_4x8.png', 384, 768);
  assert.deepEqual(sheet4x8, { cols: 4, rows: 8, totalFrames: 32 });

  const strip = inferSpriteGrid('car_turn.png', 256, 64);
  assert.deepEqual(strip, { cols: 4, rows: 1, totalFrames: 4 });

  const rect = computeSpriteFrameRect(256, 128, 4, 2, 5);
  assert.deepEqual(rect, { sx: 64, sy: 64, sw: 64, sh: 64 });
});
