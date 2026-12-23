import { AmmoType, GameMode, WeaponDef, WeaponId } from './types';

export const ISLAND_SIZE = 320;
export const ISLAND_HALF = ISLAND_SIZE / 2;
export const WATER_LEVEL = -1.2;

export const PLAYER_MAX_HP = 200;
export const PLAYER_MAX_EP = 200;
export const PLAYER_RADIUS = 0.52;
export const PLAYER_HEIGHT = 1.78;
export const PLAYER_CROUCH_HEIGHT = 1.22;

export const WALK_SPEED = 7.4;
export const SPRINT_SPEED = 11.4;
export const CROUCH_SPEED = 4.6;
export const JUMP_VELOCITY = 9.4;
export const GRAVITY = 24.5;

export const GLOO_MAX_HP = 320;
export const GLOO_WIDTH = 4.2;
export const GLOO_HEIGHT = 2.65;
export const GLOO_DEPLOY_DIST = 4.2;
export const MEDKIT_TIME = 2.4;
export const MEDKIT_HEAL = 75;

export const VEST_REDUCTION = [0, 0.25, 0.4, 0.55];
export const HELMET_REDUCTION = [0, 0.25, 0.4, 0.55];

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  m4a1: {
    id: 'm4a1',
    name: 'M4A1',
    category: 'Assault Rifle',
    ammoType: 'ar',
    damage: 29,
    headshotMult: 2.35,
    fireRate: 7.8,
    magSize: 30,
    reloadTime: 1.75,
    range: 145,
    pellets: 1,
    spreadHip: 0.022,
    spreadAds: 0.0045,
    recoilPitch: 0.008,
    adsFov: 38,
    auto: true,
    muzzleColor: 0xffd27a,
    tracerSpeed: 190,
    bodyColor: 0x2f353d,
    accentColor: 0x4b5563,
  },
  ak47: {
    id: 'ak47',
    name: 'AK47',
    category: 'Assault Rifle',
    ammoType: 'ar',
    damage: 38,
    headshotMult: 2.4,
    fireRate: 5.6,
    magSize: 30,
    reloadTime: 2.0,
    range: 140,
    pellets: 1,
    spreadHip: 0.032,
    spreadAds: 0.0065,
    recoilPitch: 0.014,
    adsFov: 40,
    auto: true,
    muzzleColor: 0xffa64d,
    tracerSpeed: 185,
    bodyColor: 0x2c2d30,
    accentColor: 0x8b4a26,
  },
  mp40: {
    id: 'mp40',
    name: 'MP40',
    category: 'SMG',
    ammoType: 'smg',
    damage: 22,
    headshotMult: 2.1,
    fireRate: 13.0,
    magSize: 24,
    reloadTime: 1.35,
    range: 75,
    pellets: 1,
    spreadHip: 0.036,
    spreadAds: 0.014,
    recoilPitch: 0.0065,
    adsFov: 48,
    auto: true,
    muzzleColor: 0xffe296,
    tracerSpeed: 170,
    bodyColor: 0x3b3f45,
    accentColor: 0xf59e0b,
  },
  m1014: {
    id: 'm1014',
    name: 'M1014',
    category: 'Shotgun',
    ammoType: 'sg',
    damage: 24,
    headshotMult: 1.85,
    fireRate: 1.65,
    magSize: 6,
    reloadTime: 2.15,
    range: 34,
    pellets: 6,
    spreadHip: 0.072,
    spreadAds: 0.048,
    recoilPitch: 0.038,
    adsFov: 52,
    auto: false,
    muzzleColor: 0xff8b3d,
    tracerSpeed: 145,
    bodyColor: 0x272b30,
    accentColor: 0xd97706,
  },
  awm: {
    id: 'awm',
    name: 'AWM',
    category: 'Sniper',
    ammoType: 'sr',
    damage: 118,
    headshotMult: 2.7,
    fireRate: 0.78,
    magSize: 5,
    reloadTime: 2.35,
    range: 240,
    pellets: 1,
    spreadHip: 0.04,
    spreadAds: 0.0008,
    recoilPitch: 0.042,
    adsFov: 17,
    auto: false,
    muzzleColor: 0xfff0b8,
    tracerSpeed: 280,
    bodyColor: 0x3e4c36,
    accentColor: 0x1f2421,
  },
  pistol: {
    id: 'pistol',
    name: 'USP',
    category: 'Sidearm',
    ammoType: 'pistol',
    damage: 24,
    headshotMult: 2.15,
    fireRate: 4.5,
    magSize: 12,
    reloadTime: 1.15,
    range: 65,
    pellets: 1,
    spreadHip: 0.025,
    spreadAds: 0.01,
    recoilPitch: 0.01,
    adsFov: 50,
    auto: false,
    muzzleColor: 0xffdd94,
    tracerSpeed: 165,
    bodyColor: 0x31363d,
    accentColor: 0x9ca3af,
  },
};

export const AMMO_LABELS: Record<AmmoType, string> = {
  ar: 'AR Ammo',
  smg: 'SMG Ammo',
  sg: 'SG Shells',
  sr: 'SR Ammo',
  pistol: 'Pistol',
};

export const AMMO_PICKUP_AMOUNT: Record<AmmoType, number> = {
  ar: 45,
  smg: 48,
  sg: 12,
  sr: 10,
  pistol: 24,
};

export interface ZonePhaseDef {
  waitTime: number;
  shrinkTime: number;
  targetRadius: number;
  damagePerSec: number;
}

export const ZONE_PHASES: Record<GameMode, ZonePhaseDef[]> = {
  solo: [
    { waitTime: 26, shrinkTime: 24, targetRadius: 92, damagePerSec: 3 },
    { waitTime: 20, shrinkTime: 20, targetRadius: 48, damagePerSec: 7 },
    { waitTime: 16, shrinkTime: 16, targetRadius: 18, damagePerSec: 13 },
    { waitTime: 12, shrinkTime: 14, targetRadius: 0, damagePerSec: 22 },
  ],
  blitz: [
    { waitTime: 14, shrinkTime: 16, targetRadius: 72, damagePerSec: 5 },
    { waitTime: 12, shrinkTime: 14, targetRadius: 34, damagePerSec: 10 },
    { waitTime: 10, shrinkTime: 12, targetRadius: 10, damagePerSec: 18 },
    { waitTime: 8, shrinkTime: 10, targetRadius: 0, damagePerSec: 28 },
  ],
};

export const MODE_PLAYER_COUNTS: Record<GameMode, number> = {
  solo: 16,
  blitz: 12,
};

export interface LandmarkDef {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
}

export const LANDMARKS: LandmarkDef[] = [
  { id: 'clocktower', name: 'Clock Tower', x: 0, z: 0, radius: 34 },
  { id: 'factory', name: 'Factory', x: -58, z: -46, radius: 34 },
  { id: 'village', name: 'Pochinok', x: 56, z: -40, radius: 34 },
  { id: 'mill', name: 'Mill', x: -54, z: 54, radius: 32 },
  { id: 'peak', name: 'Peak', x: 54, z: 52, radius: 32 },
  { id: 'coast', name: 'Cape Town', x: 0, z: 86, radius: 26 },
];

export const BOT_NAMES = [
  'Kairo',
  'Vex7',
  'Raze',
  'NovaX',
  'Blaze',
  'Sora',
  'Krypt',
  'Drago',
  'Jinx9',
  'Tango',
  'Zane',
  'Viper',
  'Echo',
  'Cobra',
  'Orion',
  'Reaper',
  'Maverick',
  'Ghost',
  'Raven',
  'Apex',
];

export const BOT_PALETTES = [
  { body: 0x3b4d3b, accent: 0xd97706, skin: 0xd4a373 },
  { body: 0x2f3e4f, accent: 0xe11d48, skin: 0xc68b59 },
  { body: 0x4b3b34, accent: 0xf59e0b, skin: 0xe0b692 },
  { body: 0x2d2d34, accent: 0x0ea5e9, skin: 0xa47148 },
  { body: 0x4a4236, accent: 0x84cc16, skin: 0xd6a67d },
  { body: 0x3a2f46, accent: 0xf97316, skin: 0xbf8962 },
];
