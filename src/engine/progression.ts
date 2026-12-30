import { RaceResult, TrackId } from './types';

export type MedalTier = 'none' | 'bronze' | 'silver' | 'gold';

export type StyleRank = 'S' | 'A' | 'B' | 'C';

export interface TrackRecord {
  bestTime: number | null;
  bestLap: number | null;
  bestRank: number | null;
  medal: MedalTier;
  wins: number;
  races: number;
}

export interface CareerProfile {
  records: Record<TrackId, TrackRecord>;
  totalRaces: number;
  totalWins: number;
  totalTakedowns: number;
  totalMiniTurbos: number;
  totalNearMisses: number;
}

const STORAGE_KEY = 'apex_burnout_kart_career_v1';

const TRACK_ORDER: TrackId[] = ['calzada-olimpica', 'coastal-solar', 'volcanic-overpass'];

export function createEmptyTrackRecord(): TrackRecord {
  return {
    bestTime: null,
    bestLap: null,
    bestRank: null,
    medal: 'none',
    wins: 0,
    races: 0,
  };
}

export function createDefaultCareerProfile(): CareerProfile {
  return {
    records: {
      'calzada-olimpica': createEmptyTrackRecord(),
      'coastal-solar': createEmptyTrackRecord(),
      'volcanic-overpass': createEmptyTrackRecord(),
    },
    totalRaces: 0,
    totalWins: 0,
    totalTakedowns: 0,
    totalMiniTurbos: 0,
    totalNearMisses: 0,
  };
}

export function evaluateMedal(rank: number): MedalTier {
  if (rank === 1) return 'gold';
  if (rank === 2) return 'silver';
  if (rank === 3) return 'bronze';
  return 'none';
}

export function evaluateStyleRank(rank: number, styleScore: number, takedowns: number): StyleRank {
  const composite = styleScore + takedowns * 350 + Math.max(0, 4 - rank) * 600;
  if (rank === 1 && composite >= 2800) return 'S';
  if (rank <= 2 && composite >= 1650) return 'A';
  if (rank <= 4 || composite >= 800) return 'B';
  return 'C';
}

function medalValue(m: MedalTier): number {
  if (m === 'gold') return 3;
  if (m === 'silver') return 2;
  if (m === 'bronze') return 1;
  return 0;
}

export function getNextTrackId(current: TrackId): TrackId {
  const idx = TRACK_ORDER.indexOf(current);
  return TRACK_ORDER[(idx + 1) % TRACK_ORDER.length];
}

export function recordRaceInProfile(
  profile: CareerProfile,
  trackId: TrackId,
  result: RaceResult,
): { profile: CareerProfile; isNewBestTime: boolean; earnedMedal: MedalTier } {
  const prev = profile.records[trackId] ?? createEmptyTrackRecord();
  const earnedMedal = evaluateMedal(result.rank);

  const isNewBestTime =
    result.raceTime > 0 && (prev.bestTime === null || result.raceTime < prev.bestTime);
  const nextBestTime = isNewBestTime ? result.raceTime : prev.bestTime;

  const hasValidLap = result.bestLapTime !== null && result.bestLapTime > 0;
  const nextBestLap =
    hasValidLap && (prev.bestLap === null || result.bestLapTime! < prev.bestLap)
      ? result.bestLapTime!
      : prev.bestLap;

  const nextBestRank =
    prev.bestRank === null || result.rank < prev.bestRank ? result.rank : prev.bestRank;

  const nextMedal =
    medalValue(earnedMedal) > medalValue(prev.medal) ? earnedMedal : prev.medal;

  const updatedRecord: TrackRecord = {
    bestTime: nextBestTime,
    bestLap: nextBestLap,
    bestRank: nextBestRank,
    medal: nextMedal,
    wins: prev.wins + (result.rank === 1 ? 1 : 0),
    races: prev.races + 1,
  };

  return {
    profile: {
      records: {
        ...profile.records,
        [trackId]: updatedRecord,
      },
      totalRaces: profile.totalRaces + 1,
      totalWins: profile.totalWins + (result.rank === 1 ? 1 : 0),
      totalTakedowns: profile.totalTakedowns + result.takedowns,
      totalMiniTurbos: profile.totalMiniTurbos + result.miniTurbos,
      totalNearMisses: profile.totalNearMisses + result.nearMisses,
    },
    isNewBestTime,
    earnedMedal,
  };
}

export function loadCareerProfile(): CareerProfile {
  const fallback = createDefaultCareerProfile();
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<CareerProfile>;
    return {
      records: {
        'calzada-olimpica': {
          ...createEmptyTrackRecord(),
          ...(parsed.records?.['calzada-olimpica'] ?? {}),
        },
        'coastal-solar': {
          ...createEmptyTrackRecord(),
          ...(parsed.records?.['coastal-solar'] ?? {}),
        },
        'volcanic-overpass': {
          ...createEmptyTrackRecord(),
          ...(parsed.records?.['volcanic-overpass'] ?? {}),
        },
      },
      totalRaces: Number(parsed.totalRaces) || 0,
      totalWins: Number(parsed.totalWins) || 0,
      totalTakedowns: Number(parsed.totalTakedowns) || 0,
      totalMiniTurbos: Number(parsed.totalMiniTurbos) || 0,
      totalNearMisses: Number(parsed.totalNearMisses) || 0,
    };
  } catch {
    return fallback;
  }
}

export function saveCareerProfile(profile: CareerProfile): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function formatRaceClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const tenths = Math.floor((sec * 10) % 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths}`;
}
