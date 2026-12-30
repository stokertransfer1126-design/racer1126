import { ItemType } from '../engine/types';

export function getItemMeta(item: ItemType): { name: string; hint: string; accent: string } {
  switch (item) {
    case 'homing_shell':
      return { name: 'Caparazón', hint: 'Buscador Takedown', accent: '#ef4444' };
    case 'scrap_mine':
      return { name: 'Mina Chatarra', hint: 'Trampa trasera', accent: '#f97316' };
    case 'armor_shield':
      return { name: 'Escudo Choque', hint: 'Blindaje + Slam', accent: '#38bdf8' };
    case 'star_overdrive':
      return { name: 'Sobrevoltaje', hint: 'Invulnerable + Nitro', accent: '#facc15' };
    default:
      return { name: 'Sin Ítem', hint: 'Recoge cajas ?', accent: '#64748b' };
  }
}

export function ItemSvgIcon({ item, className = 'w-8 h-8' }: { item: ItemType; className?: string }) {
  switch (item) {
    case 'homing_shell':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            d="M4 15.5C4 9.8 7.6 5.5 12 5.5C16.4 5.5 20 9.8 20 15.5C20 17.6 17.5 19 12 19C6.5 19 4 17.6 4 15.5Z"
            fill="#dc2626"
            stroke="#090d16"
            strokeWidth="1.8"
          />
          <path
            d="M8.5 10.5L12 8L15.5 10.5L14.2 14.5H9.8L8.5 10.5Z"
            fill="#fca5a5"
            stroke="#7f1d1d"
            strokeWidth="1.1"
          />
          <path d="M5.5 15.8H18.5" stroke="#fef2f2" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'scrap_mine':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="6.2" fill="#ea580c" stroke="#090d16" strokeWidth="1.8" />
          <path
            d="M12 2.5V5.5M12 18.5V21.5M2.5 12H5.5M18.5 12H21.5M5.3 5.3L7.4 7.4M16.6 16.6L18.7 18.7M18.7 5.3L16.6 7.4M7.4 16.6L5.3 18.7"
            stroke="#fdba74"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="12" cy="12" r="2.3" fill="#fef08a" />
        </svg>
      );
    case 'armor_shield':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            d="M12 3L19.5 6.2V11.8C19.5 16.4 16.3 19.8 12 21.3C7.7 19.8 4.5 16.4 4.5 11.8V6.2L12 3Z"
            fill="#0284c7"
            stroke="#090d16"
            strokeWidth="1.8"
          />
          <path
            d="M12 5.4L17 7.6V11.7C17 15 14.8 17.5 12 18.7V5.4Z"
            fill="#7dd3fc"
            fillOpacity="0.65"
          />
        </svg>
      );
    case 'star_overdrive':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            d="M12 2.6L14.8 8.4L21.2 9.3L16.5 13.8L17.6 20.2L12 17.2L6.4 20.2L7.5 13.8L2.8 9.3L9.2 8.4L12 2.6Z"
            fill="#facc15"
            stroke="#090d16"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M12 6.8L13.5 10.2L17 10.7L14.4 13.1L15 16.6L12 14.9" fill="#fef9c3" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect
            x="4"
            y="4"
            width="16"
            height="16"
            rx="3"
            fill="none"
            stroke="#475569"
            strokeWidth="1.8"
            strokeDasharray="3 3"
          />
          <text
            x="12"
            y="16"
            textAnchor="middle"
            fill="#64748b"
            fontSize="12"
            fontWeight="700"
            fontFamily="Chakra Petch, sans-serif"
          >
            ?
          </text>
        </svg>
      );
  }
}
