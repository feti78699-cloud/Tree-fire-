export type GamePhase =
  | 'title'
  | 'drop'
  | 'parachute'
  | 'playing'
  | 'paused'
  | 'victory'
  | 'gameover';

export type GameMode = 'solo' | 'blitz';

export type WeaponId = 'm4a1' | 'ak47' | 'mp40' | 'm1014' | 'awm' | 'pistol';

export type AmmoType = 'ar' | 'smg' | 'sg' | 'sr' | 'pistol';

export type LootKind =
  | 'weapon'
  | 'ammo'
  | 'medkit'
  | 'gloowall'
  | 'vest'
  | 'helmet'
  | 'mushroom';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  category: string;
  ammoType: AmmoType;
  damage: number;
  headshotMult: number;
  fireRate: number; // shots per second
  magSize: number;
  reloadTime: number; // seconds
  range: number;
  pellets: number;
  spreadHip: number; // radians
  spreadAds: number; // radians
  recoilPitch: number; // radians
  adsFov: number;
  auto: boolean;
  muzzleColor: number;
  tracerSpeed: number;
  bodyColor: number;
  accentColor: number;
}

export interface WeaponSlotState {
  weaponId: WeaponId;
  mag: number;
}

export interface KillFeedEntry {
  id: number;
  killer: string;
  victim: string;
  weapon: string;
  headshot: boolean;
  isPlayerInvolved: boolean;
  createdAt: number;
}

export interface DamageNumber {
  id: number;
  value: number;
  x: number; // screen px
  y: number; // screen px
  kind: 'body' | 'head' | 'gloo' | 'heal';
  createdAt: number;
}

export interface NearbyLootPrompt {
  id: string;
  label: string;
  detail: string;
  kind: LootKind;
}

export interface MatchStats {
  kills: number;
  headshots: number;
  damage: number;
  placement: number;
  totalPlayers: number;
  survivalTime: number;
  glooWallsUsed: number;
  mode: GameMode;
}

export interface CareerStats {
  booyahs: number;
  matches: number;
  totalKills: number;
  bestKills: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  hp: number;
  maxHp: number;
  ep: number;
  maxEp: number;
  vestLevel: number;
  vestDurability: number;
  helmetLevel: number;
  helmetDurability: number;
  alive: number;
  totalPlayers: number;
  kills: number;
  headshots: number;
  damageDealt: number;
  slots: (WeaponSlotState | null)[];
  activeSlot: number;
  reserveAmmo: Record<AmmoType, number>;
  medkits: number;
  glooWalls: number;
  isReloading: boolean;
  reloadProgress: number;
  isHealing: boolean;
  healProgress: number;
  isAds: boolean;
  isCrouching: boolean;
  isSprinting: boolean;
  activeWeaponId: WeaponId | null;
  pointerLocked: boolean;
  muted: boolean;
  yaw: number;
  zonePhase: number;
  zoneState: 'waiting' | 'shrinking';
  zoneTimer: number;
  outsideZone: boolean;
  zoneBearing: number | null; // relative angle in radians to next safe zone center
  airdropBearing: number | null;
  airdropActive: boolean;
  hitMarkerKind: 'none' | 'body' | 'head' | 'kill';
  damageFlash: number; // 0..1
  damageDirection: number; // radians relative to player forward
  killBannerText: string | null;
  killBannerSub: string | null;
  killFeed: KillFeedEntry[];
  damageNumbers: DamageNumber[];
  nearbyLoot: NearbyLootPrompt | null;
  dropAltitude: number;
  landmarkName: string;
  crosshairSpread: number;
  stats: MatchStats | null;
  career: CareerStats;
  webglError: boolean;
}
