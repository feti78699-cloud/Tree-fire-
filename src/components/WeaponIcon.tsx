import { WeaponId } from '../game/types';

export function WeaponIcon({
  id,
  className = 'w-12 h-5',
}: {
  id: WeaponId;
  className?: string;
}) {
  switch (id) {
    case 'awm':
      return (
        <svg viewBox="0 0 64 22" fill="none" className={className} aria-hidden="true">
          <rect x="2" y="10" width="12" height="5" rx="1" fill="currentColor" />
          <rect x="14" y="9" width="24" height="5" rx="0.8" fill="currentColor" />
          <rect x="38" y="10.2" width="22" height="2.4" fill="currentColor" />
          <rect x="58" y="9.5" width="4" height="3.8" rx="0.5" fill="currentColor" />
          <rect x="21" y="4" width="16" height="3.8" rx="1" fill="#f59e0b" />
          <rect x="25" y="7.5" width="2" height="2" fill="currentColor" />
          <rect x="33" y="7.5" width="2" height="2" fill="currentColor" />
          <path d="M23 14h4l-1 6h-3l0-6z" fill="currentColor" opacity="0.85" />
        </svg>
      );
    case 'm1014':
      return (
        <svg viewBox="0 0 64 22" fill="none" className={className} aria-hidden="true">
          <path d="M3 12l12-3v6L3 16v-4z" fill="currentColor" />
          <rect x="15" y="8.5" width="24" height="5.2" rx="1" fill="currentColor" />
          <rect x="39" y="9" width="20" height="3" fill="currentColor" />
          <rect x="32" y="12.2" width="14" height="3" rx="0.8" fill="#f59e0b" />
        </svg>
      );
    case 'mp40':
      return (
        <svg viewBox="0 0 64 22" fill="none" className={className} aria-hidden="true">
          <path d="M8 9h10v2H8zM16 9l-2 7" stroke="currentColor" strokeWidth="1.8" />
          <rect x="18" y="7.5" width="26" height="5.2" rx="1" fill="currentColor" />
          <rect x="44" y="8.8" width="12" height="2.4" fill="currentColor" />
          <rect x="30" y="12.5" width="3.8" height="8" rx="0.5" fill="currentColor" />
          <rect x="22" y="12.5" width="3.2" height="5.5" transform="rotate(12 22 12.5)" fill="#f59e0b" />
        </svg>
      );
    case 'ak47':
      return (
        <svg viewBox="0 0 64 22" fill="none" className={className} aria-hidden="true">
          <path d="M3 11.5l12-2.5v5.5L3 16v-4.5z" fill="#b45309" />
          <rect x="15" y="8" width="26" height="5" rx="0.8" fill="currentColor" />
          <rect x="31" y="8.3" width="11" height="4.4" rx="0.5" fill="#d97706" />
          <rect x="41" y="9.2" width="17" height="2.4" fill="currentColor" />
          <path d="M29 13h4.2l2.4 7h-3.8l-2.8-7z" fill="currentColor" />
        </svg>
      );
    case 'pistol':
      return (
        <svg viewBox="0 0 64 22" fill="none" className={className} aria-hidden="true">
          <rect x="20" y="6" width="24" height="5.5" rx="1" fill="currentColor" />
          <rect x="20" y="11" width="16" height="2.5" fill="currentColor" opacity="0.8" />
          <path d="M21 13h6l-2 7h-5.5l1.5-7z" fill="currentColor" />
          <rect x="40" y="7" width="4" height="2" fill="#f59e0b" />
        </svg>
      );
    case 'm4a1':
    default:
      return (
        <svg viewBox="0 0 64 22" fill="none" className={className} aria-hidden="true">
          <path d="M3 8.5h12v6H9l-6 1.5V8.5z" fill="currentColor" />
          <rect x="15" y="8" width="28" height="5" rx="0.8" fill="currentColor" />
          <rect x="43" y="9.2" width="16" height="2.4" fill="currentColor" />
          <rect x="24" y="5" width="12" height="3" rx="0.6" fill="#f59e0b" />
          <path d="M29 13h4l1.2 6.8h-3.6L29 13z" fill="currentColor" />
        </svg>
      );
  }
}
