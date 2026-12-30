/// <reference types="vite/client" />
import pilotApexImg from '../assets/images/pilot_apex_1798665707811.jpg';
import pilotValkiriaImg from '../assets/images/pilot_valkiria_1798665707856.jpg';
import pilotKuroImg from '../assets/images/pilot_kuro_1798665707554.jpg';
import pilotMinaImg from '../assets/images/pilot_mina_1798665710269.jpg';
import pilotRafagaImg from '../assets/images/pilot_rafaga_1798665709961.jpg';
import pilotMartilloImg from '../assets/images/pilot_martillo_1798665712773.jpg';

export interface PilotPortraitMeta {
  id: string;
  src: string;
  inmateCode: string;
  callsign: string;
  accentHex: string;
  fallbackGradient: string;
  initials: string;
}

export const PILOT_PORTRAITS: Record<string, PilotPortraitMeta> = {
  player: {
    id: 'player',
    src: pilotApexImg,
    inmateCode: 'D2-8842',
    callsign: 'Fugitivo Apex',
    accentHex: '#f59e0b',
    fallbackGradient: 'linear-gradient(135deg, #271a09 0%, #7c3f0b 55%, #0f172a 100%)',
    initials: 'AP',
  },
  'rival-1': {
    id: 'rival-1',
    src: pilotValkiriaImg,
    inmateCode: 'UNIT-734',
    callsign: 'Fuga Roja',
    accentHex: '#ef4444',
    fallbackGradient: 'linear-gradient(135deg, #2d0b10 0%, #8f1d28 55%, #0f172a 100%)',
    initials: 'VN',
  },
  'rival-2': {
    id: 'rival-2',
    src: pilotKuroImg,
    inmateCode: 'PRIS-047',
    callsign: 'Túnel Nocturno',
    accentHex: '#06b6d4',
    fallbackGradient: 'linear-gradient(135deg, #071d29 0%, #0e5a72 55%, #0f172a 100%)',
    initials: 'KA',
  },
  'rival-3': {
    id: 'rival-3',
    src: pilotMinaImg,
    inmateCode: 'UNIT-4B',
    callsign: 'Saboteadora',
    accentHex: '#a855f7',
    fallbackGradient: 'linear-gradient(135deg, #210c2e 0%, #6b21a8 55%, #0f172a 100%)',
    initials: 'MT',
  },
  'rival-4': {
    id: 'rival-4',
    src: pilotRafagaImg,
    inmateCode: 'C-BLOCK',
    callsign: 'Estratega',
    accentHex: '#10b981',
    fallbackGradient: 'linear-gradient(135deg, #062119 0%, #0f684c 55%, #0f172a 100%)',
    initials: 'RG',
  },
  'rival-5': {
    id: 'rival-5',
    src: pilotMartilloImg,
    inmateCode: 'MAX-09',
    callsign: 'Ariete V8',
    accentHex: '#f97316',
    fallbackGradient: 'linear-gradient(135deg, #2b1206 0%, #9a3412 55%, #0f172a 100%)',
    initials: 'MV',
  },
};

export function getPilotPortrait(pilotId: string): PilotPortraitMeta {
  return PILOT_PORTRAITS[pilotId] ?? PILOT_PORTRAITS.player;
}
