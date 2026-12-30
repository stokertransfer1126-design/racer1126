import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Car,
  CheckCircle2,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderSearch,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Loader2,
  LogOut,
  Package,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Users,
} from 'lucide-react';
import {
  assignDriveFrameToPilot,
  assignDriveFrameToPlayerCar,
  clearCarOverride,
  clearPilotOverride,
  getCarOverride,
  listPilotOverrides,
  subscribeCustomFrames,
} from '../engine/customFramesStore';
import {
  ClassifiedDriveAsset,
  computeSpriteFrameRect,
  DriveAssetCategory,
  DriveFileRecord,
  DriveSearchMode,
  formatFileSize,
  inferSpriteGrid,
} from '../engine/driveFrameSearch';
import { PILOT_ROSTER } from '../engine/pilotAnimationLogic';
import {
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
  invalidateCachedAccessToken,
} from '../services/googleAuth';
import {
  clearDrivePreviewCache,
  deepScanDriveFolder,
  DriveAuthExpiredError,
  fetchDriveImageObjectUrl,
  getCachedPreviewUrl,
  inspectDriveZipGameVersion,
  listDriveRootFoldersAndZips,
  searchDriveAssets,
} from '../services/googleDriveClient';

interface BreadcrumbNode {
  id: string;
  name: string;
}

const MODE_TABS: Array<{
  id: DriveSearchMode;
  label: string;
  shortLabel: string;
  icon: typeof Folder;
}> = [
  { id: 'game_versions', label: 'Versiones de Juegos', shortLabel: 'Versiones', icon: Package },
  { id: 'car_frames', label: 'Frames de Coches', shortLabel: 'Coches', icon: Car },
  { id: 'character_frames', label: 'Frames de Personajes', shortLabel: 'Personajes', icon: Users },
  { id: 'browse_folders', label: 'Explorar Carpetas', shortLabel: 'Carpetas', icon: FolderOpen },
  { id: 'all_images', label: 'Todas las Imágenes', shortLabel: 'Imágenes', icon: ImageIcon },
];

function getCategoryBadge(cat: DriveAssetCategory): { label: string; className: string } {
  switch (cat) {
    case 'car_frame':
      return {
        label: 'COCHE',
        className: 'bg-amber-500/20 text-amber-300 border-amber-400/45',
      };
    case 'character_frame':
      return {
        label: 'PERSONAJE',
        className: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/45',
      };
    case 'sprite_sheet':
      return {
        label: 'SPRITE SHEET',
        className: 'bg-purple-500/20 text-purple-300 border-purple-400/45',
      };
    case 'game_version':
      return {
        label: 'VERSIÓN JUEGO',
        className: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/45',
      };
    case 'folder':
      return {
        label: 'CARPETA',
        className: 'bg-slate-700/60 text-slate-300 border-slate-600/70',
      };
    default:
      return {
        label: 'IMAGEN',
        className: 'bg-slate-800 text-slate-300 border-slate-700',
      };
  }
}

function DriveImageThumbnail({
  file,
  accessToken,
  onAuthExpired,
}: {
  file: DriveFileRecord;
  accessToken: string;
  onAuthExpired: () => void;
}) {
  const [url, setUrl] = useState<string | null>(() => getCachedPreviewUrl(file.id));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const cached = getCachedPreviewUrl(file.id);
    if (cached) {
      setUrl(cached);
      setFailed(false);
      return;
    }
    if (file.id.startsWith('zip:')) {
      setFailed(true);
      return;
    }

    let cancelled = false;
    fetchDriveImageObjectUrl(accessToken, file.id)
      .then((objUrl) => {
        if (!cancelled) {
          setUrl(objUrl);
          setFailed(false);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof DriveAuthExpiredError) {
          onAuthExpired();
        } else {
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [accessToken, file.id, onAuthExpired]);

  if (url) {
    return (
      <img
        src={url}
        alt={file.name}
        className="w-full h-full object-contain"
        style={{ imageRendering: 'pixelated' }}
      />
    );
  }

  if (failed) {
    return <ImageIcon className="w-6 h-6 text-slate-500" />;
  }

  return <Loader2 className="w-5 h-5 text-cyan-400/70 animate-spin" />;
}

export function DriveFramesStudio() {
  // Google Workspace Auth State Machine
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Search & Explorer State
  const [mode, setMode] = useState<DriveSearchMode>('game_versions');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [sharedOnly, setSharedOnly] = useState(false);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbNode[]>([
    { id: 'root', name: 'Mi Unidad' },
  ]);
  const [activeContextLabel, setActiveContextLabel] = useState<string | null>(null);
  const [assets, setAssets] = useState<ClassifiedDriveAsset[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Inspector & Sprite-Sheet Slicer State
  const [selectedAsset, setSelectedAsset] = useState<ClassifiedDriveAsset | null>(null);
  const [selectedImageUrl, setSelectedImageUrl] = useState<string | null>(null);
  const [selectedImageEl, setSelectedImageEl] = useState<HTMLImageElement | null>(null);
  const [loadingInspector, setLoadingInspector] = useState(false);
  const [gridCols, setGridCols] = useState(1);
  const [gridRows, setGridRows] = useState(1);
  const [pixelated, setPixelated] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [activeFrame, setActiveFrame] = useState(0);
  const [targetPilotId, setTargetPilotId] = useState<string>(PILOT_ROSTER[0].id);
  const [applyFeedback, setApplyFeedback] = useState<string | null>(null);
  const [overrideVersion, setOverrideVersion] = useState(0);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Subscribe to custom pilot/car overrides so status strip stays synced
  useEffect(() => {
    return subscribeCustomFrames(() => setOverrideVersion((v) => v + 1));
  }, []);

  const activePilotOverrides = useMemo(
    () => listPilotOverrides(),
    [overrideVersion],
  );
  const activeCarOverride = useMemo(() => getCarOverride(), [overrideVersion]);

  const handleAuthExpired = useCallback(() => {
    invalidateCachedAccessToken();
    setToken(null);
    setNeedsAuth(true);
    setAuthNotice('Tu sesión de Google Drive expiró. Inicia sesión de nuevo para continuar buscando frames.');
  }, []);

  // Initialize Firebase Auth state listener
  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      },
    );
    return unsubscribe;
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        setAuthNotice('Se cerró la ventana de acceso antes de terminar. Intenta de nuevo.');
      } else {
        setAuthNotice(
          'No se pudo iniciar sesión con Google. Permite las ventanas emergentes e intenta de nuevo.',
        );
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    clearDrivePreviewCache();
    await googleSignOut();
    setAssets([]);
    setSelectedAsset(null);
    setSelectedImageUrl(null);
    setSelectedImageEl(null);
    setActiveContextLabel(null);
    setBreadcrumbs([{ id: 'root', name: 'Mi Unidad' }]);
    setToken(null);
    setUser(null);
    setNeedsAuth(true);
  };

  const currentFolderId = breadcrumbs[breadcrumbs.length - 1]?.id ?? 'root';

  const runSearch = useCallback(
    async (opts?: {
      nextMode?: DriveSearchMode;
      nextFolderId?: string;
      nextSearch?: string;
      nextShared?: boolean;
      appendPageToken?: string | null;
    }) => {
      if (!token) return;
      const targetMode = opts?.nextMode ?? mode;
      const targetFolder = opts?.nextFolderId ?? currentFolderId;
      const targetSearch = opts?.nextSearch ?? appliedSearch;
      const targetShared = opts?.nextShared ?? sharedOnly;
      const appendToken = opts?.appendPageToken ?? null;

      if (appendToken) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setActiveContextLabel(null);
      }
      setErrorMsg(null);
      setProgressText(null);

      try {
        if (targetMode === 'browse_folders' && targetFolder === 'root' && !targetSearch && !targetShared && !appendToken) {
          const rootItems = await listDriveRootFoldersAndZips(token);
          setAssets(rootItems);
          setNextPageToken(null);
        } else {
          const result = await searchDriveAssets(token, {
            mode: targetMode,
            folderId: targetMode === 'browse_folders' ? targetFolder : null,
            searchText: targetSearch,
            sharedOnly: targetShared,
            pageToken: appendToken,
          });
          setAssets((prev) => (appendToken ? [...prev, ...result.assets] : result.assets));
          setNextPageToken(result.nextPageToken);
        }
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          handleAuthExpired();
        } else {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Error al consultar archivos en Google Drive.',
          );
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [token, mode, currentFolderId, appliedSearch, sharedOnly, handleAuthExpired],
  );

  // Fetch live Drive items automatically once signed in or when mode/folder/search changes
  useEffect(() => {
    if (!token || needsAuth) return;
    void runSearch();
  }, [token, needsAuth, mode, currentFolderId, appliedSearch, sharedOnly, runSearch]);

  const handleOpenFolder = (folder: DriveFileRecord) => {
    setMode('browse_folders');
    setSharedOnly(false);
    setAppliedSearch('');
    setSearchInput('');
    setBreadcrumbs((prev) => {
      const existingIdx = prev.findIndex((b) => b.id === folder.id);
      if (existingIdx >= 0) return prev.slice(0, existingIdx + 1);
      return [...prev, { id: folder.id, name: folder.name }];
    });
  };

  const handleDeepScanFolder = async (folder: DriveFileRecord) => {
    if (!token) return;
    setLoading(true);
    setErrorMsg(null);
    setNextPageToken(null);
    setActiveContextLabel(`Escaneo profundo: ${folder.name}`);
    setProgressText(`Escaneando subcarpetas dentro de "${folder.name}"...`);

    try {
      const scanned = await deepScanDriveFolder(
        token,
        folder.id,
        folder.name,
        (foldersCount, foundCount) => {
          setProgressText(
            `Escaneando "${folder.name}": ${foldersCount} carpetas · ${foundCount} frames/archivos encontrados`,
          );
        },
      );
      setAssets(scanned);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        handleAuthExpired();
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'No se pudo escanear la carpeta seleccionada.',
        );
      }
    } finally {
      setLoading(false);
      setProgressText(null);
    }
  };

  const handleInspectZip = async (zipFile: DriveFileRecord) => {
    if (!token) return;
    setLoading(true);
    setErrorMsg(null);
    setNextPageToken(null);
    setActiveContextLabel(`Versión ZIP: ${zipFile.name}`);
    setProgressText(`Descargando y extrayendo frames de "${zipFile.name}"...`);

    try {
      const extracted = await inspectDriveZipGameVersion(
        token,
        zipFile,
        (done, total) => {
          setProgressText(`Extrayendo imágenes de "${zipFile.name}" (${done}/${total})...`);
        },
      );
      setAssets(extracted.map((e) => e.asset));
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        handleAuthExpired();
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'No se pudo descomprimir el archivo ZIP de la versión del juego.',
        );
      }
    } finally {
      setLoading(false);
      setProgressText(null);
    }
  };

  const handleSelectImageAsset = useCallback(
    async (asset: ClassifiedDriveAsset) => {
      if (!token) return;
      setSelectedAsset(asset);
      setApplyFeedback(null);
      setLoadingInspector(true);
      setActiveFrame(0);

      try {
        const cached = getCachedPreviewUrl(asset.file.id);
        const objUrl = cached ?? (await fetchDriveImageObjectUrl(token, asset.file.id));
        setSelectedImageUrl(objUrl);

        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('No se pudo decodificar la imagen.'));
          el.src = objUrl;
        });

        setSelectedImageEl(img);
        const inferred = inferSpriteGrid(
          asset.file.name,
          img.naturalWidth,
          img.naturalHeight,
        );
        setGridCols(inferred.cols);
        setGridRows(inferred.rows);
        setPixelated(Math.max(img.naturalWidth, img.naturalHeight) <= 512);
        setPlaying(inferred.totalFrames > 1);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          handleAuthExpired();
        } else {
          setErrorMsg(
            err instanceof Error ? err.message : 'No se pudo cargar la vista previa.',
          );
        }
      } finally {
        setLoadingInspector(false);
      }
    },
    [token, handleAuthExpired],
  );

  // Animate sliced frames in the right-hand inspector preview
  const totalFrames = Math.max(1, gridCols * gridRows);
  useEffect(() => {
    setActiveFrame((prev) => prev % totalFrames);
  }, [totalFrames]);

  useEffect(() => {
    if (!playing || totalFrames <= 1) return;
    const id = window.setInterval(() => {
      setActiveFrame((prev) => (prev + 1) % totalFrames);
    }, 125);
    return () => window.clearInterval(id);
  }, [playing, totalFrames]);

  // Draw live sliced preview frame onto inspector canvas
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !selectedImageEl) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 160;
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = !pixelated;

    const rect = computeSpriteFrameRect(
      selectedImageEl.naturalWidth,
      selectedImageEl.naturalHeight,
      gridCols,
      gridRows,
      activeFrame,
    );

    const aspect = rect.sw / Math.max(1, rect.sh);
    let dw = size - 16;
    let dh = size - 16;
    if (aspect > 1) dh = dw / aspect;
    else if (aspect < 1) dw = dh * aspect;

    ctx.drawImage(
      selectedImageEl,
      rect.sx,
      rect.sy,
      rect.sw,
      rect.sh,
      (size - dw) * 0.5,
      (size - dh) * 0.5,
      dw,
      dh,
    );
  }, [selectedImageEl, gridCols, gridRows, activeFrame, pixelated]);

  const handleApplyToPilot = async () => {
    if (!selectedAsset || !selectedImageUrl) return;
    await assignDriveFrameToPilot({
      pilotId: targetPilotId,
      sourceName: selectedAsset.file.name,
      objectUrl: selectedImageUrl,
      cols: gridCols,
      rows: gridRows,
      pixelated,
    });
    const pilotName = PILOT_ROSTER.find((p) => p.id === targetPilotId)?.name ?? targetPilotId;
    setApplyFeedback(`Frame aplicado a ${pilotName} en el HUD y selector de pilotos.`);
  };

  const handleApplyToCar = async () => {
    if (!selectedAsset || !selectedImageUrl) return;
    await assignDriveFrameToPlayerCar({
      sourceName: selectedAsset.file.name,
      objectUrl: selectedImageUrl,
      cols: gridCols,
      rows: gridRows,
      selectedFrame: activeFrame,
    });
    setApplyFeedback(`Frame aplicado al coche 3D del jugador (${selectedAsset.file.name}).`);
  };

  // 1. Auth Checking Spinner
  if (isCheckingAuth) {
    return (
      <div
        className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3 p-8 bg-[#0b101b]"
        data-testid="drive-auth-checking"
      >
        <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
        <p className="text-sm text-slate-300 font-medium">
          Verificando conexión con Google Drive...
        </p>
      </div>
    );
  }

  // 2. Signed-Out Connect Screen (Official Sign in with Google button, zero fake data)
  if (needsAuth) {
    return (
      <div
        className="flex-1 min-h-0 flex flex-col p-4 sm:p-8 overflow-y-auto bg-[#0b101b]"
        data-testid="drive-signed-out"
      >
        <div className="my-auto mx-auto w-full max-w-lg rounded-2xl border border-slate-700/80 bg-[#0d1424] p-5 sm:p-8 flex flex-col items-center text-center gap-4 sm:gap-5 shadow-xl">
          <div className="w-14 h-14 rounded-2xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center">
            <HardDrive className="w-7 h-7 text-cyan-300" />
          </div>

          <div className="space-y-2">
            <h3 className="font-display text-xl sm:text-2xl font-bold text-white">
              Conectar con Google Drive
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Inicia sesión con tu cuenta de Google para explorar las carpetas y archivos{' '}
              <span className="font-mono-code text-cyan-300">.zip</span> de tus versiones de juegos
              en Google Drive, encontrar frames de coches y personajes, recortar sprite sheets y
              cargarlos directamente en la carrera.
            </p>
          </div>

          <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-2 text-left text-[11px]">
            <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
              <div className="font-display font-bold text-emerald-300 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5" />
                <span>Versiones y ZIPs</span>
              </div>
              <p className="text-slate-400 mt-1">
                Escanea carpetas de juegos y abre backups .zip sin salir del juego.
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
              <div className="font-display font-bold text-amber-300 flex items-center gap-1.5">
                <Car className="w-3.5 h-3.5" />
                <span>Frames Coches</span>
              </div>
              <p className="text-slate-400 mt-1">
                Detecta sprites y texturas de autos para aplicarlos a tu coche 3D.
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
              <div className="font-display font-bold text-cyan-300 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                <span>Personajes</span>
              </div>
              <p className="text-slate-400 mt-1">
                Recorta hojas de frames y asígnalas en vivo a cualquier piloto.
              </p>
            </div>
          </div>

          {authNotice && (
            <div
              className="w-full px-3.5 py-2.5 rounded-lg border border-amber-400/50 bg-amber-500/15 text-amber-200 text-xs flex items-start gap-2 text-left"
              role="alert"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              <span>{authNotice}</span>
            </div>
          )}

          {/* Official-style Sign in with Google button */}
          <button
            type="button"
            onClick={handleLogin}
            disabled={isLoggingIn}
            data-testid="btn-google-signin"
            className="gsi-material-button inline-flex items-center justify-center gap-3 px-5 py-2.5 rounded-full bg-white hover:bg-slate-100 active:bg-slate-200 text-[#1f1f1f] border border-[#747775] font-medium text-sm shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
          >
            {isLoggingIn ? (
              <Loader2 className="w-5 h-5 animate-spin text-[#4285F4]" />
            ) : (
              <svg
                version="1.1"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                className="w-5 h-5 block shrink-0"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
                <path fill="none" d="M0 0h48v48H0z" />
              </svg>
            )}
            <span>{isLoggingIn ? 'Conectando...' : 'Sign in with Google'}</span>
          </button>

          <p className="text-[11px] text-slate-400">
            Acceso de solo lectura en Google Drive: tus archivos y carpetas nunca se modifican ni se eliminan.
          </p>
        </div>
      </div>
    );
  }

  // 3. Authenticated Google Drive Frames Explorer & Importer
  return (
    <div
      className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#0b101b]"
      data-testid="drive-authenticated-studio"
    >
      {/* Top Toolbar: Account + Mode Filters + Search Box */}
      <div className="px-4 py-3 border-b border-slate-800 bg-[#0a0f1a] flex flex-col gap-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Smart Search Mode Tabs */}
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Modos de búsqueda en Google Drive">
            {MODE_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id && !activeContextLabel;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveContextLabel(null);
                    setMode(tab.id);
                    if (tab.id === 'browse_folders') {
                      setBreadcrumbs([{ id: 'root', name: 'Mi Unidad' }]);
                    }
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-display font-bold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                      : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Signed-in Google Account Strip */}
          <div className="flex items-center gap-2 text-xs">
            <span className="hidden md:inline font-mono-code text-[11px] text-slate-400 truncate max-w-[200px]">
              {user?.email ?? user?.displayName ?? 'Google Drive'}
            </span>
            <button
              type="button"
              onClick={() => void runSearch()}
              aria-label="Actualizar archivos de Google Drive"
              className="p-1.5 rounded-md border border-slate-700 bg-slate-900 text-slate-300 hover:text-white hover:border-slate-500 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="px-2.5 py-1.5 rounded-md border border-slate-700 bg-slate-900 text-slate-300 hover:text-rose-300 hover:border-rose-400/50 flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Salir</span>
            </button>
          </div>
        </div>

        {/* Search Input + Shared Toggle + Breadcrumbs */}
        <div className="flex flex-wrap items-center gap-2">
          <form
            className="flex-1 min-w-[210px] flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              setActiveContextLabel(null);
              setAppliedSearch(searchInput.trim());
            }}
          >
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar en Drive (ej. kart, v2, coche, mario, sprite...)"
                aria-label="Buscar archivos o carpetas en Google Drive"
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0d1424] border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs cursor-pointer"
            >
              Buscar
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              setActiveContextLabel(null);
              setSharedOnly((prev) => !prev);
            }}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              sharedOnly
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
            }`}
          >
            Compartidos conmigo
          </button>
        </div>

        {/* Folder Breadcrumbs OR Deep-Scan / ZIP Context Strip */}
        {(mode === 'browse_folders' || activeContextLabel) && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-0.5">
            <div className="flex flex-wrap items-center gap-1 text-slate-300">
              {activeContextLabel ? (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 font-semibold">
                  {activeContextLabel}
                </span>
              ) : (
                breadcrumbs.map((node, idx) => (
                  <div key={node.id} className="flex items-center gap-1">
                    {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-500" />}
                    <button
                      type="button"
                      onClick={() => setBreadcrumbs((prev) => prev.slice(0, idx + 1))}
                      className={`px-1.5 py-0.5 rounded hover:bg-slate-800 cursor-pointer ${
                        idx === breadcrumbs.length - 1
                          ? 'text-cyan-300 font-bold'
                          : 'text-slate-400'
                      }`}
                    >
                      {node.name}
                    </button>
                  </div>
                ))
              )}
            </div>

            {activeContextLabel ? (
              <button
                type="button"
                onClick={() => {
                  setActiveContextLabel(null);
                  void runSearch();
                }}
                className="text-[11px] text-cyan-300 hover:underline cursor-pointer"
              >
                Volver a resultados
              </button>
            ) : (
              breadcrumbs.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    void handleDeepScanFolder({
                      id: currentFolderId,
                      name: breadcrumbs[breadcrumbs.length - 1].name,
                      mimeType: 'application/vnd.google-apps.folder',
                    })
                  }
                  className="px-2.5 py-1 rounded-md bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30 font-display font-bold text-[11px] flex items-center gap-1.5 cursor-pointer"
                >
                  <FolderSearch className="w-3.5 h-3.5" />
                  <span>Escanear subcarpetas</span>
                </button>
              )
            )}
          </div>
        )}
      </div>

      {/* Main Split Workspace: Left Results Grid + Right Frame Inspector & Importer */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left Results List / Grid */}
        <div className="flex-1 min-w-0 overflow-y-auto p-4 flex flex-col gap-3">
          {errorMsg && (
            <div
              className="p-3 rounded-lg border border-rose-500/50 bg-rose-500/15 text-rose-200 text-xs flex items-center justify-between gap-2"
              role="alert"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-300" />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => void runSearch()}
                className="px-2.5 py-1 rounded bg-rose-500/30 hover:bg-rose-500/45 text-white font-semibold shrink-0 cursor-pointer"
              >
                Reintentar
              </button>
            </div>
          )}

          {progressText && (
            <div className="p-3 rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-200 text-xs flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin shrink-0 text-cyan-300" />
              <span>{progressText}</span>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 animate-pulse flex flex-col gap-2"
                >
                  <div className="h-24 rounded-lg bg-slate-800/80" />
                  <div className="h-3 w-3/4 rounded bg-slate-800" />
                  <div className="h-2.5 w-1/2 rounded bg-slate-800/70" />
                </div>
              ))}
            </div>
          ) : assets.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 gap-3 rounded-xl border border-dashed border-slate-800 bg-[#0d1322]/60">
              <FolderSearch className="w-9 h-9 text-slate-500" />
              <div className="space-y-1 max-w-sm">
                <p className="font-display text-sm font-bold text-slate-200">
                  No se encontraron archivos con este filtro
                </p>
                <p className="text-xs text-slate-400">
                  Prueba explorar tus carpetas manualmente desde Mi Unidad, activar "Compartidos conmigo" o buscar por otro nombre.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveContextLabel(null);
                    setAppliedSearch('');
                    setSearchInput('');
                    setSharedOnly(false);
                    setBreadcrumbs([{ id: 'root', name: 'Mi Unidad' }]);
                    setMode('browse_folders');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-xs cursor-pointer"
                >
                  Explorar Mi Unidad
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveContextLabel(null);
                    setAppliedSearch('');
                    setSearchInput('');
                    setMode('all_images');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500 font-display font-bold text-xs cursor-pointer"
                >
                  Ver todas las imágenes
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  {assets.length} {assets.length === 1 ? 'resultado' : 'resultados'} reales en Google Drive
                </span>
                {appliedSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setAppliedSearch('');
                    }}
                    className="text-cyan-300 hover:underline cursor-pointer"
                  >
                    Limpiar búsqueda "{appliedSearch}"
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
                {assets.map((asset) => {
                  const badge = getCategoryBadge(asset.category);
                  const isSelected = selectedAsset?.file.id === asset.file.id;

                  if (asset.isFolder) {
                    return (
                      <div
                        key={asset.file.id}
                        className="rounded-xl border border-slate-800 hover:border-cyan-400/60 bg-[#0d1424] p-3 flex flex-col justify-between gap-2.5 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenFolder(asset.file)}
                          className="text-left flex flex-col gap-2 cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Folder className="w-7 h-7 text-amber-400 shrink-0" />
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[9px] font-mono-code font-bold ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <div className="font-display text-xs font-bold text-white line-clamp-2 break-words">
                            {asset.file.name}
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 pt-1 border-t border-slate-800/80">
                          <button
                            type="button"
                            onClick={() => handleOpenFolder(asset.file)}
                            className="flex-1 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-slate-200 cursor-pointer"
                          >
                            Abrir
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeepScanFolder(asset.file)}
                            className="flex-1 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-[10px] font-semibold text-emerald-200 cursor-pointer"
                          >
                            Escanear
                          </button>
                        </div>
                      </div>
                    );
                  }

                  if (asset.isZip) {
                    return (
                      <div
                        key={asset.file.id}
                        className="rounded-xl border border-purple-500/35 hover:border-purple-400 bg-[#121226] p-3 flex flex-col justify-between gap-2.5 transition-colors"
                      >
                        <div className="flex flex-col gap-2">
                          <div className="flex items-center justify-between gap-2">
                            <Package className="w-7 h-7 text-purple-300 shrink-0" />
                            <span className="px-1.5 py-0.5 rounded border bg-purple-500/20 text-purple-200 border-purple-400/45 text-[9px] font-mono-code font-bold">
                              ZIP JUEGO
                            </span>
                          </div>
                          <div className="font-display text-xs font-bold text-white line-clamp-2 break-words">
                            {asset.file.name}
                          </div>
                          {asset.file.size && (
                            <div className="font-mono-code text-[10px] text-slate-400">
                              {formatFileSize(asset.file.size)}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleInspectZip(asset.file)}
                          className="w-full py-1.5 rounded-lg bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400/50 text-purple-100 font-display font-bold text-[11px] cursor-pointer"
                        >
                          Buscar frames en ZIP
                        </button>
                      </div>
                    );
                  }

                  // Image Frame Card
                  return (
                    <button
                      key={asset.file.id}
                      type="button"
                      onClick={() => void handleSelectImageAsset(asset)}
                      className={`rounded-xl border p-2 text-left flex flex-col gap-2 transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-amber-400 bg-amber-500/15'
                          : 'border-slate-800 bg-[#0d1322] hover:border-slate-600'
                      }`}
                    >
                      <div className="w-full h-24 rounded-lg bg-[#070b14] border border-slate-800/90 flex items-center justify-center overflow-hidden p-1">
                        {token && (
                          <DriveImageThumbnail
                            file={asset.file}
                            accessToken={token}
                            onAuthExpired={handleAuthExpired}
                          />
                        )}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[9px] font-mono-code font-bold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          {asset.file.imageMediaMetadata?.width &&
                            asset.file.imageMediaMetadata?.height && (
                              <span className="font-mono-code text-[9px] text-slate-400 tabular-nums">
                                {asset.file.imageMediaMetadata.width}×
                                {asset.file.imageMediaMetadata.height}
                              </span>
                            )}
                        </div>
                        <div className="font-display text-xs font-bold text-white truncate">
                          {asset.file.name}
                        </div>
                        {asset.file.relativePath && (
                          <div className="text-[10px] text-slate-400 truncate">
                            {asset.file.relativePath}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {nextPageToken && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void runSearch({ appendPageToken: nextPageToken })}
                    className="px-4 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:border-cyan-400 text-xs font-display font-bold text-slate-200 flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Cargar más resultados</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Right Inspector Panel: Preview, Sprite-Sheet Grid Slicer & Apply to Game */}
        <aside className="lg:w-80 shrink-0 border-t lg:border-t-0 lg:border-l border-slate-800 bg-[#0a0f1a] p-4 flex flex-col gap-3.5 overflow-y-auto">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold tracking-wider text-slate-400 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-amber-400" />
              <span>INSPECTOR Y CARGA AL JUEGO</span>
            </span>
          </div>

          {!selectedAsset ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-[#0d1322] p-5 text-center space-y-2">
              <ImageIcon className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-xs font-semibold text-slate-300">
                Selecciona una imagen o frame de la izquierda
              </p>
              <p className="text-[11px] text-slate-400">
                Podrás recortar hojas de sprites, previsualizar la animación y cargarla directo en tu piloto o coche 3D.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-[#0d1322] p-3.5 flex flex-col gap-3">
              <div className="min-w-0">
                <div className="font-display text-sm font-bold text-white truncate">
                  {selectedAsset.file.name}
                </div>
                {selectedImageEl && (
                  <div className="font-mono-code text-[10px] text-slate-400">
                    {selectedImageEl.naturalWidth}×{selectedImageEl.naturalHeight} px ·{' '}
                    {totalFrames} {totalFrames === 1 ? 'frame' : 'frames'}
                  </div>
                )}
              </div>

              {/* Live Canvas Preview */}
              <div className="rounded-xl border border-cyan-400/35 bg-[#070b14] p-2 flex items-center justify-center relative min-h-[176px]">
                {loadingInspector ? (
                  <Loader2 className="w-6 h-6 text-cyan-400 animate-spin" />
                ) : (
                  <canvas
                    ref={previewCanvasRef}
                    width={160}
                    height={160}
                    className="w-40 h-40 rounded"
                    style={{ imageRendering: pixelated ? 'pixelated' : 'auto' }}
                  />
                )}
                {totalFrames > 1 && (
                  <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 font-mono-code text-[10px] font-bold text-amber-300 tabular-nums">
                    F{activeFrame + 1}/{totalFrames}
                  </span>
                )}
              </div>

              {/* Grid Slicer Presets + Playback */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400">
                  <span>CUADRÍCULA DE FRAMES (COLS × FILAS)</span>
                  <button
                    type="button"
                    onClick={() => setPixelated((p) => !p)}
                    className="text-cyan-300 hover:underline cursor-pointer"
                  >
                    {pixelated ? 'Modo Pixel Art' : 'Modo Suave'}
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1">
                  {[
                    { label: '1×1', c: 1, r: 1 },
                    { label: '4×1', c: 4, r: 1 },
                    { label: '4×4', c: 4, r: 4 },
                    { label: '4×8', c: 4, r: 8 },
                  ].map((preset) => {
                    const active = gridCols === preset.c && gridRows === preset.r;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setGridCols(preset.c);
                          setGridRows(preset.r);
                          setPlaying(preset.c * preset.r > 1);
                        }}
                        className={`py-1 rounded border text-[11px] font-mono-code font-bold cursor-pointer ${
                          active
                            ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                            : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <label className="flex-1 flex items-center justify-between px-2 py-1 rounded bg-slate-900 border border-slate-800 text-[11px]">
                    <span className="text-slate-400">Cols</span>
                    <input
                      type="number"
                      min={1}
                      max={16}
                      value={gridCols}
                      onChange={(e) =>
                        setGridCols(Math.max(1, Math.min(16, Number(e.target.value) || 1)))
                      }
                      className="w-10 bg-transparent text-right font-mono-code text-white focus:outline-none"
                    />
                  </label>
                  <label className="flex-1 flex items-center justify-between px-2 py-1 rounded bg-slate-900 border border-slate-800 text-[11px]">
                    <span className="text-slate-400">Filas</span>
                    <input
                      type="number"
                      min={1}
                      max={16}
                      value={gridRows}
                      onChange={(e) =>
                        setGridRows(Math.max(1, Math.min(16, Number(e.target.value) || 1)))
                      }
                      className="w-10 bg-transparent text-right font-mono-code text-white focus:outline-none"
                    />
                  </label>
                  {totalFrames > 1 && (
                    <button
                      type="button"
                      onClick={() => setPlaying((p) => !p)}
                      aria-label={playing ? 'Pausar animación' : 'Reproducir animación'}
                      className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white cursor-pointer"
                    >
                      {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              </div>

              {/* Assign to Pilot */}
              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <label className="block text-[10px] font-semibold tracking-wider text-slate-400">
                  ASIGNAR COMO PERSONAJE / PILOTO
                </label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={targetPilotId}
                    onChange={(e) => setTargetPilotId(e.target.value)}
                    aria-label="Seleccionar piloto destino"
                    className="flex-1 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-cyan-400"
                  >
                    {PILOT_ROSTER.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleApplyToPilot()}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-xs whitespace-nowrap cursor-pointer"
                  >
                    Cargar
                  </button>
                </div>
              </div>

              {/* Apply to 3D Car */}
              <button
                type="button"
                onClick={() => void handleApplyToCar()}
                className="w-full py-2 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Car className="w-3.5 h-3.5" />
                <span>Aplicar Frame al Coche 3D</span>
              </button>

              {applyFeedback && (
                <div className="p-2 rounded-lg bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 text-[11px] flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-300" />
                  <span>{applyFeedback}</span>
                </div>
              )}
            </div>
          )}

          {/* Active Imported Overrides Summary */}
          {(activePilotOverrides.length > 0 || activeCarOverride) && (
            <div className="rounded-xl border border-slate-800 bg-[#0d1322] p-3 space-y-2">
              <div className="text-[10px] font-semibold tracking-wider text-amber-300">
                FRAMES ACTIVOS DESDE DRIVE
              </div>
              {activeCarOverride && (
                <div className="flex items-center justify-between gap-2 text-[11px] bg-slate-900/80 px-2 py-1.5 rounded border border-slate-800">
                  <span className="truncate text-slate-200">
                    Coche 3D: {activeCarOverride.sourceName}
                  </span>
                  <button
                    type="button"
                    onClick={() => clearCarOverride()}
                    aria-label="Restaurar coche 3D original"
                    className="text-slate-400 hover:text-rose-300 shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              {activePilotOverrides.map((ov) => {
                const pilotName = PILOT_ROSTER.find((p) => p.id === ov.pilotId)?.shortName ?? ov.pilotId;
                return (
                  <div
                    key={ov.pilotId}
                    className="flex items-center justify-between gap-2 text-[11px] bg-slate-900/80 px-2 py-1.5 rounded border border-slate-800"
                  >
                    <span className="truncate text-slate-200">
                      {pilotName}: {ov.sourceName}
                    </span>
                    <button
                      type="button"
                      onClick={() => clearPilotOverride(ov.pilotId)}
                      aria-label={`Restaurar frames de ${pilotName}`}
                      className="text-slate-400 hover:text-rose-300 shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
