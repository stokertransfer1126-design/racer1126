export type DriveAssetCategory =
  | 'game_version'
  | 'car_frame'
  | 'character_frame'
  | 'sprite_sheet'
  | 'folder'
  | 'other_image';

export type DriveSearchMode =
  | 'game_versions'
  | 'car_frames'
  | 'character_frames'
  | 'browse_folders'
  | 'all_images';

export interface DriveFileRecord {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  parents?: string[];
  thumbnailLink?: string;
  webViewLink?: string;
  imageMediaMetadata?: {
    width?: number;
    height?: number;
  };
  /** Optional relative path discovered during deep folder or ZIP scan */
  relativePath?: string;
  /** Present when extracted from a .zip game version archive */
  sourceArchiveName?: string;
  /** Present when extracted from a .zip game version archive */
  zipEntryPath?: string;
}

export interface ClassifiedDriveAsset {
  file: DriveFileRecord;
  category: DriveAssetCategory;
  score: number;
  matchedKeywords: string[];
  isFolder: boolean;
  isZip: boolean;
  isImage: boolean;
}

export interface SpriteGridSpec {
  cols: number;
  rows: number;
  totalFrames: number;
}

export const FOLDER_MIME = 'application/vnd.google-apps.folder';

const ZIP_MIMES = new Set([
  'application/zip',
  'application/x-zip-compressed',
  'multipart/x-zip',
  'application/x-compressed',
]);

const IMAGE_EXTENSIONS = /\.(png|webp|jpe?g|gif|bmp|svg)$/i;
const ZIP_EXTENSION = /\.zip$/i;

const CAR_KEYWORDS = [
  'coche',
  'coches',
  'carro',
  'carros',
  'auto',
  'autos',
  'car',
  'cars',
  'kart',
  'karts',
  'vehiculo',
  'vehicle',
  'chassis',
  'chasis',
  'rueda',
  'llanta',
  'wheel',
  'f1',
  'racer',
  'racing',
  'buggy',
  'taxi',
  'gt',
  'turbo',
  'sedan',
  'van',
  'cochecito',
  'moto',
];

const CHARACTER_KEYWORDS = [
  'personaje',
  'personajes',
  'character',
  'characters',
  'piloto',
  'pilotos',
  'pilot',
  'pilots',
  'player',
  'jugador',
  'driver',
  'mario',
  'luigi',
  'peach',
  'bowser',
  'toad',
  'yoshi',
  'wario',
  'waluigi',
  'valkiria',
  'kuro',
  'mina',
  'martillo',
  'rafaga',
  'hero',
  'avatar',
  'cara',
  'face',
  'head',
  'cabeza',
  'idle',
  'walk',
  'run',
  'jump',
  'salto',
  'turn',
  'giro',
  'boost',
  'victory',
  'win',
  'hit',
  'spin',
  'throw',
  'char',
  'npc',
  'rival',
];

const SHEET_KEYWORDS = [
  'spritesheet',
  'sprite_sheet',
  'sprite-sheet',
  'sheet',
  'hoja',
  'frames',
  'frame',
  'atlas',
  'strip',
  'anim',
  'animation',
  'animacion',
  '4x8',
  '4x4',
  '8x4',
  'tiles',
  'sprite',
  'sprites',
];

const GAME_VERSION_KEYWORDS = [
  'version',
  'vercion',
  'ver',
  'v1',
  'v2',
  'v3',
  'v4',
  'v5',
  'v0',
  'juego',
  'juegos',
  'game',
  'games',
  'kart',
  'burnout',
  'mario',
  'apex',
  'race',
  'racing',
  'carrera',
  'carreras',
  'build',
  'release',
  'alpha',
  'beta',
  'demo',
  'proto',
  'prototipo',
  'backup',
  'proyecto',
  'project',
  'assets',
  'sprites',
  'frames',
  'coches',
  'personajes',
];

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function tokenize(input: string): string[] {
  return normalizeText(input)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function isDriveFolder(file: Pick<DriveFileRecord, 'mimeType'>): boolean {
  return file.mimeType === FOLDER_MIME;
}

export function isDriveZip(file: Pick<DriveFileRecord, 'name' | 'mimeType'>): boolean {
  return ZIP_MIMES.has(file.mimeType) || ZIP_EXTENSION.test(file.name);
}

export function isDriveImage(file: Pick<DriveFileRecord, 'name' | 'mimeType'>): boolean {
  return file.mimeType.startsWith('image/') || IMAGE_EXTENSIONS.test(file.name);
}

function matchKeywordList(
  normalizedFull: string,
  tokens: Set<string>,
  keywords: string[],
): string[] {
  const hits: string[] = [];
  for (const kw of keywords) {
    if (kw.length <= 3) {
      if (tokens.has(kw)) hits.push(kw);
    } else if (tokens.has(kw) || normalizedFull.includes(kw)) {
      hits.push(kw);
    }
  }
  return hits;
}

/**
 * Classifies a Google Drive file/folder or extracted ZIP image into game version,
 * car frame, character frame, sprite sheet, folder, or other image with a relevance score.
 */
export function classifyDriveAsset(file: DriveFileRecord): ClassifiedDriveAsset {
  const isFolder = isDriveFolder(file);
  const isZip = isDriveZip(file);
  const isImage = !isFolder && !isZip && isDriveImage(file);

  const combined = `${file.relativePath ?? ''} ${file.name} ${file.sourceArchiveName ?? ''}`;
  const normalized = normalizeText(combined);
  const tokens = new Set(tokenize(combined));

  const carHits = matchKeywordList(normalized, tokens, CAR_KEYWORDS);
  const charHits = matchKeywordList(normalized, tokens, CHARACTER_KEYWORDS);
  const sheetHits = matchKeywordList(normalized, tokens, SHEET_KEYWORDS);
  const versionHits = matchKeywordList(normalized, tokens, GAME_VERSION_KEYWORDS);

  // Detect version patterns like "v1.2", "ver_3", "0.5"
  const hasSemverPattern = /(?:^|[\s_\-.])v?\d+(?:\.\d+)+/i.test(file.name) || /\bv\d+\b/i.test(normalized);

  if (isFolder || isZip) {
    const score = versionHits.length * 14 + (hasSemverPattern ? 18 : 0) + (isZip ? 8 : 4);
    const isGameVersion = versionHits.length > 0 || hasSemverPattern || isZip;
    return {
      file,
      category: isGameVersion ? 'game_version' : 'folder',
      score,
      matchedKeywords: Array.from(new Set([...versionHits, ...(hasSemverPattern ? ['version'] : [])])),
      isFolder,
      isZip,
      isImage: false,
    };
  }

  if (isImage) {
    const w = file.imageMediaMetadata?.width ?? 0;
    const h = file.imageMediaMetadata?.height ?? 0;
    const looksLikeSheetByDims =
      w > 0 && h > 0 && (w / h >= 2.2 || h / w >= 1.8) && Math.max(w, h) >= 96;
    const looksLikeSheet =
      sheetHits.some((k) =>
        ['spritesheet', 'sprite_sheet', 'sprite-sheet', 'sheet', 'hoja', 'atlas', 'strip', '4x8', '4x4', '8x4'].includes(k),
      ) || looksLikeSheetByDims;

    const carScore = carHits.length > 0 ? carHits.length * 18 + sheetHits.length * 5 : 0;
    const charScore = charHits.length > 0 ? charHits.length * 18 + sheetHits.length * 5 : 0;

    let category: DriveAssetCategory = 'other_image';
    let score = sheetHits.length * 8 + versionHits.length * 3;

    if (carScore > 0 && carScore >= charScore) {
      category = 'car_frame';
      score += carScore + (looksLikeSheet ? 10 : 0);
    } else if (charScore > 0) {
      category = 'character_frame';
      score += charScore + (looksLikeSheet ? 10 : 0);
    } else if (looksLikeSheet || sheetHits.length > 0) {
      category = 'sprite_sheet';
      score += 14 + (looksLikeSheetByDims ? 10 : 0);
    } else {
      score += 2;
    }

    return {
      file,
      category,
      score,
      matchedKeywords: Array.from(new Set([...carHits, ...charHits, ...sheetHits])),
      isFolder: false,
      isZip: false,
      isImage: true,
    };
  }

  return {
    file,
    category: 'other_image',
    score: 0,
    matchedKeywords: [],
    isFolder: false,
    isZip: false,
    isImage: false,
  };
}

/**
 * Escapes user input safely for Google Drive v3 `q` query strings.
 */
export function escapeDriveQueryLiteral(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/'/g, "\\'").trim();
}

/**
 * Builds a valid Google Drive v3 `files.list` query string for the chosen search mode,
 * optional parent folder ID, and optional free-text search term.
 */
export function buildDriveQuery(options: {
  mode: DriveSearchMode;
  folderId?: string | null;
  searchText?: string;
  sharedOnly?: boolean;
}): string {
  const clauses: string[] = ['trashed = false'];
  const text = escapeDriveQueryLiteral(options.searchText ?? '');

  if (options.sharedOnly) {
    clauses.push('sharedWithMe = true');
  } else if (options.mode === 'browse_folders' && options.folderId) {
    clauses.push(`'${escapeDriveQueryLiteral(options.folderId)}' in parents`);
  }

  if (text) {
    clauses.push(`name contains '${text}'`);
  }

  if (options.mode === 'game_versions') {
    clauses.push(
      `(mimeType = '${FOLDER_MIME}' or mimeType = 'application/zip' or mimeType = 'application/x-zip-compressed' or name contains '.zip')`,
    );
    if (!text && !options.sharedOnly) {
      // Broad game/version terms in Spanish and English so we surface relevant game folders & ZIPs first
      const terms = [
        'juego',
        'game',
        'kart',
        'mario',
        'burnout',
        'apex',
        'coche',
        'car',
        'sprite',
        'frame',
        'personaje',
        'piloto',
        'version',
        'vercion',
        'build',
        'v1',
        'v2',
        'v3',
        'asset',
      ];
      clauses.push(`(${terms.map((t) => `name contains '${t}'`).join(' or ')})`);
    }
  } else if (options.mode === 'car_frames') {
    clauses.push(`mimeType contains 'image/'`);
    if (!text) {
      const terms = ['coche', 'carro', 'car', 'kart', 'auto', 'vehic', 'wheel', 'racer', 'gt', 'frame', 'sprite'];
      clauses.push(`(${terms.map((t) => `name contains '${t}'`).join(' or ')})`);
    }
  } else if (options.mode === 'character_frames') {
    clauses.push(`mimeType contains 'image/'`);
    if (!text) {
      const terms = [
        'personaje',
        'character',
        'piloto',
        'pilot',
        'player',
        'mario',
        'luigi',
        'sprite',
        'frame',
        'sheet',
        'avatar',
        'char',
        'idle',
        'jump',
      ];
      clauses.push(`(${terms.map((t) => `name contains '${t}'`).join(' or ')})`);
    }
  } else if (options.mode === 'all_images') {
    clauses.push(`mimeType contains 'image/'`);
  } else if (options.mode === 'browse_folders') {
    // Show folders, ZIP archives, and images inside the current directory
    clauses.push(
      `(mimeType = '${FOLDER_MIME}' or mimeType contains 'image/' or mimeType = 'application/zip' or mimeType = 'application/x-zip-compressed' or name contains '.zip')`,
    );
  }

  return clauses.join(' and ');
}

/**
 * Sorts classified Drive assets so folders/versions or best-matching frames appear first.
 */
export function sortClassifiedAssets(
  assets: ClassifiedDriveAsset[],
  preferredMode: DriveSearchMode,
): ClassifiedDriveAsset[] {
  return [...assets].sort((a, b) => {
    if (preferredMode === 'browse_folders') {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
      if (a.isZip !== b.isZip) return a.isZip ? -1 : 1;
    }

    const boost = (item: ClassifiedDriveAsset): number => {
      if (preferredMode === 'car_frames' && item.category === 'car_frame') return 50;
      if (preferredMode === 'character_frames' && item.category === 'character_frame') return 50;
      if (preferredMode === 'game_versions' && item.category === 'game_version') return 40;
      if (item.category === 'sprite_sheet') return 20;
      return 0;
    };

    const scoreDiff = b.score + boost(b) - (a.score + boost(a));
    if (scoreDiff !== 0) return scoreDiff;

    const timeA = a.file.modifiedTime ? Date.parse(a.file.modifiedTime) : 0;
    const timeB = b.file.modifiedTime ? Date.parse(b.file.modifiedTime) : 0;
    if (timeB !== timeA) return timeB - timeA;

    return a.file.name.localeCompare(b.file.name, 'es');
  });
}

/**
 * Infers a sensible default sprite-sheet grid (cols x rows) from filename hints or image dimensions.
 */
export function inferSpriteGrid(name: string, width: number, height: number): SpriteGridSpec {
  const dimMatch = name.match(/(\d{1,2})\s*[xX×]\s*(\d{1,2})/);
  if (dimMatch) {
    const cols = Math.min(16, Math.max(1, Number(dimMatch[1])));
    const rows = Math.min(16, Math.max(1, Number(dimMatch[2])));
    if (cols * rows > 1 && cols * rows <= 128) {
      return { cols, rows, totalFrames: cols * rows };
    }
  }

  if (width > 0 && height > 0) {
    // Classic 4x8 pilot sprite sheet exported by this engine (width / height == 0.5)
    if (height === width * 2 && width >= 128) {
      return { cols: 4, rows: 8, totalFrames: 32 };
    }
    // Horizontal sprite strip (e.g., 4 frames side by side)
    if (width >= height * 3 && width % height === 0) {
      const cols = Math.min(16, Math.max(2, Math.round(width / height)));
      return { cols, rows: 1, totalFrames: cols };
    }
    // Vertical sprite strip
    if (height >= width * 3 && height % width === 0) {
      const rows = Math.min(16, Math.max(2, Math.round(height / width)));
      return { cols: 1, rows, totalFrames: rows };
    }
  }

  return { cols: 1, rows: 1, totalFrames: 1 };
}

/**
 * Computes source crop rectangle for frameIdx inside a sprite sheet image.
 */
export function computeSpriteFrameRect(
  imgWidth: number,
  imgHeight: number,
  cols: number,
  rows: number,
  frameIdx: number,
): { sx: number; sy: number; sw: number; sh: number } {
  const safeCols = Math.max(1, Math.floor(cols));
  const safeRows = Math.max(1, Math.floor(rows));
  const total = safeCols * safeRows;
  const idx = ((Math.floor(frameIdx) % total) + total) % total;
  const col = idx % safeCols;
  const row = Math.floor(idx / safeCols);
  const sw = imgWidth / safeCols;
  const sh = imgHeight / safeRows;
  return {
    sx: col * sw,
    sy: row * sh,
    sw,
    sh,
  };
}

export function formatFileSize(bytesStr?: string): string {
  if (!bytesStr) return '';
  const bytes = Number(bytesStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
