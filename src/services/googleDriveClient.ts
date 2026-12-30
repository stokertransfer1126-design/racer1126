import JSZip from 'jszip';
import {
  buildDriveQuery,
  ClassifiedDriveAsset,
  classifyDriveAsset,
  DriveFileRecord,
  DriveSearchMode,
  FOLDER_MIME,
  isDriveImage,
  sortClassifiedAssets,
} from '../engine/driveFrameSearch';

export class DriveAuthExpiredError extends Error {
  constructor(message = 'La sesión de Google Drive expiró. Inicia sesión de nuevo.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

export class DriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

const DRIVE_FILES_ENDPOINT = 'https://www.googleapis.com/drive/v3/files';
const FILE_FIELDS =
  'nextPageToken,files(id,name,mimeType,size,modifiedTime,parents,thumbnailLink,webViewLink,imageMediaMetadata(width,height))';

// In-memory cache of authenticated blob Object URLs for fast image previews
const previewUrlCache = new Map<string, string>();
const blobInFlight = new Map<string, Promise<string>>();

async function driveFetch(url: string, accessToken: string): Promise<Response> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (!res.ok) {
    let detail = `Error ${res.status} al consultar Google Drive.`;
    try {
      const errJson = await res.json();
      if (errJson?.error?.message) {
        detail = errJson.error.message;
      }
    } catch {
      // Ignore parse failure
    }
    throw new DriveApiError(detail, res.status);
  }
  return res;
}

export interface ListDriveFilesResult {
  assets: ClassifiedDriveAsset[];
  nextPageToken: string | null;
}

export async function searchDriveAssets(
  accessToken: string,
  options: {
    mode: DriveSearchMode;
    folderId?: string | null;
    searchText?: string;
    sharedOnly?: boolean;
    pageToken?: string | null;
    pageSize?: number;
  },
): Promise<ListDriveFilesResult> {
  const q = buildDriveQuery({
    mode: options.mode,
    folderId: options.folderId,
    searchText: options.searchText,
    sharedOnly: options.sharedOnly,
  });

  const params = new URLSearchParams({
    q,
    fields: FILE_FIELDS,
    pageSize: String(options.pageSize ?? 60),
    orderBy: options.mode === 'browse_folders' ? 'folder,modifiedTime desc' : 'modifiedTime desc',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  if (options.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const res = await driveFetch(`${DRIVE_FILES_ENDPOINT}?${params.toString()}`, accessToken);
  const data = (await res.json()) as {
    files?: DriveFileRecord[];
    nextPageToken?: string;
  };

  const classified = (data.files ?? []).map((f) => classifyDriveAsset(f));
  const sorted = sortClassifiedAssets(classified, options.mode);

  return {
    assets: sorted,
    nextPageToken: data.nextPageToken ?? null,
  };
}

/**
 * Lists top-level folders or recent folders as a clean fallback when the user
 * clicks "Explorar Carpetas" or when no game-keyword folder matches directly.
 */
export async function listDriveRootFoldersAndZips(
  accessToken: string,
): Promise<ClassifiedDriveAsset[]> {
  const params = new URLSearchParams({
    q: `trashed = false and 'root' in parents and (mimeType = '${FOLDER_MIME}' or mimeType contains 'image/' or mimeType = 'application/zip' or mimeType = 'application/x-zip-compressed' or name contains '.zip')`,
    fields: FILE_FIELDS,
    pageSize: '80',
    orderBy: 'folder,modifiedTime desc',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await driveFetch(`${DRIVE_FILES_ENDPOINT}?${params.toString()}`, accessToken);
  const data = (await res.json()) as { files?: DriveFileRecord[] };
  return sortClassifiedAssets((data.files ?? []).map(classifyDriveAsset), 'browse_folders');
}

/**
 * Recursively scans a game version folder (up to maxDepth) to find all car & character
 * image frames and nested ZIP archives inside subfolders like assets/, sprites/, img/.
 */
export async function deepScanDriveFolder(
  accessToken: string,
  rootFolderId: string,
  rootFolderName: string,
  onProgress?: (scannedFolders: number, foundImages: number) => void,
  maxDepth = 4,
  maxFolders = 36,
): Promise<ClassifiedDriveAsset[]> {
  const collected: ClassifiedDriveAsset[] = [];
  const queue: Array<{ id: string; path: string; depth: number }> = [
    { id: rootFolderId, path: rootFolderName, depth: 0 },
  ];
  const visited = new Set<string>([rootFolderId]);
  let scannedFolders = 0;

  while (queue.length > 0 && scannedFolders < maxFolders) {
    const current = queue.shift()!;
    scannedFolders++;

    const params = new URLSearchParams({
      q: `trashed = false and '${current.id.replace(/'/g, "\\'")}' in parents and (mimeType = '${FOLDER_MIME}' or mimeType contains 'image/' or mimeType = 'application/zip' or mimeType = 'application/x-zip-compressed' or name contains '.zip')`,
      fields: FILE_FIELDS,
      pageSize: '100',
      includeItemsFromAllDrives: 'true',
      supportsAllDrives: 'true',
    });

    const res = await driveFetch(`${DRIVE_FILES_ENDPOINT}?${params.toString()}`, accessToken);
    const data = (await res.json()) as { files?: DriveFileRecord[] };

    for (const f of data.files ?? []) {
      const relPath = `${current.path}/${f.name}`;
      if (f.mimeType === FOLDER_MIME) {
        if (current.depth < maxDepth && !visited.has(f.id)) {
          visited.add(f.id);
          queue.push({ id: f.id, path: relPath, depth: current.depth + 1 });
        }
      } else {
        collected.push(
          classifyDriveAsset({
            ...f,
            relativePath: relPath,
          }),
        );
      }
    }

    onProgress?.(scannedFolders, collected.length);
  }

  return sortClassifiedAssets(collected, 'all_images');
}

/**
 * Fetches an authenticated Google Drive image file as an Object URL (cached in memory).
 */
export async function fetchDriveImageObjectUrl(
  accessToken: string,
  fileId: string,
): Promise<string> {
  const cached = previewUrlCache.get(fileId);
  if (cached) return cached;

  const existing = blobInFlight.get(fileId);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const res = await driveFetch(
        `${DRIVE_FILES_ENDPOINT}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
        accessToken,
      );
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      previewUrlCache.set(fileId, url);
      return url;
    } finally {
      blobInFlight.delete(fileId);
    }
  })();

  blobInFlight.set(fileId, promise);
  return promise;
}

export interface ExtractedZipFrame {
  asset: ClassifiedDriveAsset;
  objectUrl: string;
  width: number;
  height: number;
}

function guessMimeFromFilename(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'image/png';
}

function readImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = url;
  });
}

/**
 * Downloads a .zip game version archive from Google Drive and extracts all image frames
 * inside it in-memory (skipping macOS __MACOSX junk files).
 */
export async function inspectDriveZipGameVersion(
  accessToken: string,
  zipFile: DriveFileRecord,
  onProgress?: (extracted: number, total: number) => void,
): Promise<ExtractedZipFrame[]> {
  const res = await driveFetch(
    `${DRIVE_FILES_ENDPOINT}/${encodeURIComponent(zipFile.id)}?alt=media&supportsAllDrives=true`,
    accessToken,
  );
  const buffer = await res.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  const imageEntries: JSZip.JSZipObject[] = [];
  zip.forEach((relPath, entry) => {
    if (entry.dir) return;
    if (relPath.startsWith('__MACOSX/') || relPath.includes('/._')) return;
    const baseName = relPath.split('/').pop() ?? relPath;
    if (isDriveImage({ name: baseName, mimeType: '' })) {
      imageEntries.push(entry);
    }
  });

  // Cap at 120 images per archive to keep browser memory snappy
  const limited = imageEntries.slice(0, 120);
  const results: ExtractedZipFrame[] = [];

  for (let i = 0; i < limited.length; i++) {
    const entry = limited[i];
    const relPath = entry.name;
    const baseName = relPath.split('/').pop() ?? relPath;
    const mimeType = guessMimeFromFilename(baseName);
    const cacheKey = `zip:${zipFile.id}:${relPath}`;

    let objectUrl = previewUrlCache.get(cacheKey);
    if (!objectUrl) {
      const rawBlob = await entry.async('blob');
      const typedBlob = new Blob([rawBlob], { type: mimeType });
      objectUrl = URL.createObjectURL(typedBlob);
      previewUrlCache.set(cacheKey, objectUrl);
    }

    const dims = await readImageDimensions(objectUrl);
    const record: DriveFileRecord = {
      id: cacheKey,
      name: baseName,
      mimeType,
      relativePath: `${zipFile.name}/${relPath}`,
      sourceArchiveName: zipFile.name,
      zipEntryPath: relPath,
      imageMediaMetadata: dims.width > 0 ? dims : undefined,
    };

    results.push({
      asset: classifyDriveAsset(record),
      objectUrl,
      width: dims.width,
      height: dims.height,
    });

    onProgress?.(i + 1, limited.length);
  }

  results.sort((a, b) => b.asset.score - a.asset.score);
  return results;
}

export function getCachedPreviewUrl(id: string): string | null {
  return previewUrlCache.get(id) ?? null;
}

export function clearDrivePreviewCache(): void {
  for (const url of previewUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  previewUrlCache.clear();
  blobInFlight.clear();
}
