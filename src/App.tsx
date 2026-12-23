import { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { WeaponIcon } from './components/WeaponIcon';
import { AMMO_LABELS, WEAPONS } from './game/config';
import { GameEngine } from './game/engine';
import { GameMode, HudSnapshot } from './game/types';

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function getCardinal(yaw: number): string {
  // yaw = 0 faces -Z (North)
  const deg = (((-yaw * 180) / Math.PI) % 360 + 360) % 360;
  const labels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return labels[Math.round(deg / 45) % 8];
}

function bearingToCompassOffset(angle: number | null): number | null {
  if (angle === null) return null;
  // normalize to -PI..PI
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return Math.max(-1, Math.min(1, a / (Math.PI / 2.2)));
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  mode: 'solo',
  hp: 200,
  maxHp: 200,
  ep: 40,
  maxEp: 200,
  vestLevel: 1,
  vestDurability: 100,
  helmetLevel: 1,
  helmetDurability: 80,
  alive: 16,
  totalPlayers: 16,
  kills: 0,
  headshots: 0,
  damageDealt: 0,
  slots: [null, null, null],
  activeSlot: 0,
  reserveAmmo: { ar: 0, smg: 0, sg: 0, sr: 0, pistol: 0 },
  medkits: 0,
  glooWalls: 0,
  isReloading: false,
  reloadProgress: 0,
  isHealing: false,
  healProgress: 0,
  isAds: false,
  isCrouching: false,
  isSprinting: false,
  activeWeaponId: null,
  pointerLocked: false,
  muted: false,
  yaw: 0,
  zonePhase: 1,
  zoneState: 'waiting',
  zoneTimer: 26,
  outsideZone: false,
  zoneBearing: null,
  airdropBearing: null,
  airdropActive: false,
  hitMarkerKind: 'none',
  damageFlash: 0,
  damageDirection: 0,
  killBannerText: null,
  killBannerSub: null,
  killFeed: [],
  damageNumbers: [],
  nearbyLoot: null,
  dropAltitude: 0,
  landmarkName: 'Clock Tower',
  crosshairSpread: 4,
  stats: null,
  career: { booyahs: 0, matches: 0, totalKills: 0, bestKills: 0 },
  webglError: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    setIsTouchDevice(
      typeof window !== 'undefined' &&
        ('ontouchstart' in window || window.matchMedia('(pointer: coarse)').matches)
    );
  }, []);

  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new GameEngine(mountRef.current, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    if (minimapRef.current) {
      engine.setMinimapCanvas(minimapRef.current);
    }
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Re-bind minimap canvas when entering gameplay states
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setMinimapCanvas(minimapRef.current);
    }
  }, [hud.phase]);

  const handleStart = (m?: GameMode) => {
    engineRef.current?.startMatch(m ?? hud.mode);
  };

  const activeSlot = hud.slots[hud.activeSlot];
  const activeWeapon = activeSlot ? WEAPONS[activeSlot.weaponId] : null;
  const isSniperScope = hud.phase === 'playing' && hud.isAds && activeWeapon?.id === 'awm';
  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const epPct = Math.max(0, Math.min(100, (hud.ep / hud.maxEp) * 100));
  const zoneCompOffset = bearingToCompassOffset(hud.zoneBearing);
  const airdropCompOffset = bearingToCompassOffset(hud.airdropBearing);
  const isCombatHud =
    hud.phase === 'playing' || hud.phase === 'parachute' || hud.phase === 'drop';

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#10161e] text-white">
      {/* Isolated WebGL canvas container (never re-rendered by React state) */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* WebGL unavailable fallback */}
      {hud.webglError && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#121820] p-8 text-center">
          <p className="font-display text-4xl font-bold tracking-tight text-amber-400">
            3D Graphics Unavailable
          </p>
          <p className="mt-2 max-w-md text-sm text-slate-300">
            Hardware or WebGL rendering could not start in this browser session. Reload or enable WebGL to drop into Bermuda.
          </p>
        </div>
      )}

      {/* ============ TITLE SCREEN ============ */}
      {hud.phase === 'title' && !hud.webglError && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
          {/* Directional contrast scrim keeping hero & island bright on the right */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(100deg, rgba(12,18,26,0.86) 0%, rgba(12,18,26,0.52) 38%, rgba(12,18,26,0.08) 70%, rgba(12,18,26,0.18) 100%)',
            }}
          />

          {/* Quiet top-right utility toggle */}
          <div className="relative z-10 flex items-center justify-end p-6">
            <button
              type="button"
              onClick={() => engineRef.current?.toggleMute()}
              className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0f161f]/80 text-white/90 transition-colors hover:border-amber-400/60 hover:text-amber-300 cursor-pointer"
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            >
              {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>

          {/* Left negative-space title lockup + primary action */}
          <div className="relative z-10 flex max-w-xl flex-col gap-6 px-8 pb-10 sm:px-14 sm:pb-14">
            {/* Bespoke SVG Title Lockup */}
            <svg
              viewBox="0 0 420 124"
              className="w-full max-w-[390px] drop-shadow-[0_6px_22px_rgba(0,0,0,0.45)]"
              role="img"
              aria-label="Bermuda Drop"
            >
              <defs>
                <linearGradient id="bdGold" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#fef08a" />
                  <stop offset="48%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#ea580c" />
                </linearGradient>
              </defs>
              {/* Subtle chevron emblem */}
              <polygon points="0,12 18,12 24,22 6,22" fill="#f97316" />
              <polygon points="24,12 34,12 40,22 30,22" fill="#fef08a" />
              <text
                x="48"
                y="22"
                fill="#e2e8f0"
                fontFamily="Barlow Condensed, sans-serif"
                fontSize="16"
                fontWeight="700"
                letterSpacing="4"
              >
                ISLAND BATTLE ROYALE
              </text>
              <text
                x="0"
                y="84"
                fill="#f8fafc"
                fontFamily="Barlow Condensed, sans-serif"
                fontSize="74"
                fontWeight="800"
                letterSpacing="1.5"
              >
                BERMUDA
              </text>
              <text
                x="2"
                y="118"
                fill="url(#bdGold)"
                fontFamily="Barlow Condensed, sans-serif"
                fontSize="44"
                fontWeight="800"
                letterSpacing="10"
              >
                DROP
              </text>
            </svg>

            {/* Mode selector */}
            <div className="pointer-events-auto inline-flex w-fit items-center gap-1 rounded-lg border border-white/15 bg-[#0e151e]/85 p-1">
              {(['solo', 'blitz'] as GameMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => engineRef.current?.setMode(m)}
                  className={`whitespace-nowrap rounded-md px-4 py-1.5 text-sm font-semibold transition-colors cursor-pointer ${
                    hud.mode === m
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {m === 'solo' ? 'Classic · 16 Alive' : 'Blitz · 12 Alive'}
                </button>
              ))}
            </div>

            {/* Primary CTA */}
            <div className="pointer-events-auto flex items-center gap-5">
              <button
                type="button"
                onClick={() => handleStart(hud.mode)}
                className="group inline-flex h-14 items-center gap-3 rounded-lg bg-[#f97316] px-10 font-display text-2xl font-extrabold tracking-wider text-slate-950 shadow-[0_10px_28px_rgba(249,115,22,0.42)] transition-transform duration-150 hover:scale-[1.03] hover:bg-[#fb923c] active:scale-[0.98] cursor-pointer"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>PLAY</span>
              </button>
              {hud.career.matches > 0 && (
                <div className="flex items-center gap-4 text-xs text-slate-200/90">
                  <div>
                    <div className="font-mono-num text-lg font-bold text-amber-400">
                      {hud.career.booyahs}
                    </div>
                    <div className="text-[11px] text-slate-300">Booyahs</div>
                  </div>
                  <div className="h-7 w-px bg-white/15" />
                  <div>
                    <div className="font-mono-num text-lg font-bold text-white">
                      {hud.career.totalKills}
                    </div>
                    <div className="text-[11px] text-slate-300">Kills</div>
                  </div>
                  <div className="h-7 w-px bg-white/15" />
                  <div>
                    <div className="font-mono-num text-lg font-bold text-white">
                      {hud.career.bestKills}
                    </div>
                    <div className="text-[11px] text-slate-300">Best</div>
                  </div>
                </div>
              )}
            </div>

            {/* Flat control hint line */}
            <p className="text-xs tracking-wide text-slate-300/85">
              WASD Move · Mouse Aim · LMB Fire · RMB Scope · Q Gloo Wall · 4 Medkit · F Swap · Esc Pause
            </p>
          </div>
        </div>
      )}

      {/* ============ ACTIVE COMBAT & DROP HUD ============ */}
      {isCombatHud && (
        <div className="pointer-events-none fixed inset-0 z-10">
          {/* Damage Flash & Blue Zone Edge Vignette */}
          <div
            className="absolute inset-0 transition-opacity duration-100"
            style={{
              opacity: hud.damageFlash * 0.72,
              background:
                'radial-gradient(circle at center, transparent 48%, rgba(220,38,38,0.88) 100%)',
            }}
          />
          {hud.outsideZone && (
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(circle at center, transparent 52%, rgba(29,155,240,0.68) 100%)',
              }}
            />
          )}

          {/* Directional Damage Arc */}
          {hud.damageFlash > 0.12 && (
            <div
              className="absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2"
              style={{
                transform: `translate(-50%, -50%) rotate(${(-hud.damageDirection * 180) / Math.PI}deg)`,
                opacity: Math.min(1, hud.damageFlash),
              }}
            >
              <div className="mx-auto h-3 w-12 rounded-full bg-red-500 shadow-[0_0_12px_rgba(239,68,68,0.9)]" />
            </div>
          )}

          {/* AWM Optical Sniper Scope Overlay */}
          {isSniperScope && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div
                className="h-full w-full"
                style={{
                  background:
                    'radial-gradient(circle at center, transparent 27%, #080c11 31%)',
                }}
              />
              <div className="absolute h-px w-[64vh] bg-black/80" />
              <div className="absolute h-[64vh] w-px bg-black/80" />
              <div className="absolute h-2 w-2 rounded-full bg-red-500" />
            </div>
          )}

          {/* Floating Damage Numbers */}
          {hud.damageNumbers.map((d) => (
            <div
              key={d.id}
              className={`animate-dmg-pop font-display absolute font-extrabold tracking-tight ${
                d.kind === 'head'
                  ? 'text-3xl text-[#ff3b30] drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]'
                  : d.kind === 'gloo'
                    ? 'text-xl text-sky-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]'
                    : d.kind === 'heal'
                      ? 'text-2xl text-emerald-400 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]'
                      : 'text-2xl text-[#fef08a] drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]'
              }`}
              style={{ left: `${d.x}px`, top: `${d.y}px` }}
            >
              {d.kind === 'heal' ? `+${d.value}` : d.value}
            </div>
          ))}

          {/* Top-Left: Crisp 2D Minimap & Safe Zone Timer */}
          <div className="absolute left-3 top-3 flex flex-col gap-1.5 sm:left-4 sm:top-4">
            <div className="overflow-hidden rounded-lg border-2 border-white/25 bg-[#0e151d]/90 shadow-lg">
              <canvas
                ref={minimapRef}
                width={142}
                height={142}
                className="block h-[116px] w-[116px] sm:h-[142px] sm:w-[142px]"
              />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-md border border-white/15 bg-[#0e151d]/88 px-2.5 py-1 text-[11px]">
              <span className="font-medium text-slate-200 truncate">{hud.landmarkName}</span>
              <span
                className={`font-mono-num shrink-0 font-bold ${
                  hud.zoneState === 'shrinking' || hud.outsideZone
                    ? 'text-sky-400'
                    : 'text-amber-300'
                }`}
              >
                {hud.zoneState === 'shrinking' ? 'Zone ' : ''}
                {formatTimer(hud.zoneTimer)}
              </span>
            </div>
          </div>

          {/* Top-Center: Cardinal Compass Ribbon */}
          <div className="absolute left-1/2 top-3 hidden -translate-x-1/2 flex-col items-center sm:flex">
            <div className="relative flex h-8 w-[260px] items-center justify-center overflow-hidden rounded-md border border-white/15 bg-[#0e151d]/85">
              <span className="font-display text-lg font-bold tracking-wider text-white">
                {getCardinal(hud.yaw)}
              </span>
              {zoneCompOffset !== null && (
                <div
                  className="absolute bottom-1 h-2 w-2 rounded-full bg-sky-400"
                  style={{ left: `${50 + zoneCompOffset * 42}%` }}
                  title="Safe Zone"
                />
              )}
              {airdropCompOffset !== null && (
                <div
                  className="absolute top-1 h-2 w-2 rotate-45 bg-red-500"
                  style={{ left: `${50 + airdropCompOffset * 42}%` }}
                  title="Airdrop"
                />
              )}
              <div className="absolute bottom-0 h-1 w-0.5 bg-amber-400" />
            </div>
          </div>

          {/* Top-Right: Alive / Kills counters, Controls & Kill Feed */}
          <div className="absolute right-3 top-3 flex flex-col items-end gap-2 sm:right-4 sm:top-4">
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-3 rounded-md border border-white/15 bg-[#0e151d]/88 px-3 py-1.5">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[11px] font-medium text-slate-400">Alive</span>
                  <span className="font-mono-num text-lg font-bold leading-none text-white">
                    {hud.alive}
                  </span>
                </div>
                <div className="h-4 w-px bg-white/15" />
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[11px] font-medium text-slate-400">Kills</span>
                  <span className="font-mono-num text-lg font-bold leading-none text-amber-400">
                    {hud.kills}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-md border border-white/15 bg-[#0e151d]/88 text-white/90 hover:border-amber-400/60 hover:text-amber-300 cursor-pointer"
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              >
                {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.pauseGame()}
                className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-md border border-white/15 bg-[#0e151d]/88 text-white/90 hover:border-amber-400/60 hover:text-amber-300 cursor-pointer"
                aria-label="Pause game"
              >
                <Pause className="h-4 w-4" />
              </button>
            </div>

            {/* Live Kill Feed */}
            <div className="flex flex-col items-end gap-1">
              {hud.killFeed.map((kf) => (
                <div
                  key={kf.id}
                  className={`animate-kill-feed flex items-center gap-1.5 rounded px-2.5 py-0.5 text-xs ${
                    kf.isPlayerInvolved
                      ? 'border border-amber-400/50 bg-[#1a1510]/92 text-amber-100'
                      : 'bg-[#0e151d]/80 text-slate-200'
                  }`}
                >
                  <span className="font-semibold">{kf.killer}</span>
                  <span className="text-[10px] text-amber-400">
                    {kf.headshot ? 'HS' : '·'} {kf.weapon}
                  </span>
                  <span className="text-slate-300">{kf.victim}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Drop Plane Eject Banner */}
          {hud.phase === 'drop' && (
            <div className="pointer-events-auto absolute bottom-20 left-1/2 flex -translate-x-1/2 flex-col items-center gap-3">
              <div className="text-center text-sm font-medium text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
                Over <span className="font-bold text-amber-300">{hud.landmarkName}</span> · Altitude{' '}
                <span className="font-mono-num">{hud.dropAltitude}m</span>
              </div>
              <button
                type="button"
                onClick={() => engineRef.current?.ejectFromPlane()}
                className="h-12 rounded-lg bg-[#f97316] px-10 font-display text-xl font-extrabold tracking-widest text-slate-950 shadow-lg hover:bg-[#fb923c] cursor-pointer"
              >
                EJECT (SPACE)
              </button>
            </div>
          )}

          {/* Parachute Altitude Readout */}
          {hud.phase === 'parachute' && (
            <div className="absolute bottom-24 left-1/2 -translate-x-1/2 rounded-md border border-white/15 bg-[#0e151d]/85 px-4 py-1.5 text-xs text-slate-200">
              Steer with WASD · Altitude{' '}
              <span className="font-mono-num font-bold text-amber-300">{hud.dropAltitude}m</span>
            </div>
          )}

          {/* Center Tactical Crosshair & Hitmarkers */}
          {hud.phase === 'playing' && !isSniperScope && (
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
              <div className="relative h-12 w-12">
                <div
                  className="absolute left-1/2 top-1/2 h-2.5 w-[2px] -translate-x-1/2 bg-white shadow-[0_0_2px_#000]"
                  style={{ marginTop: `${-11 - hud.crosshairSpread * 0.45}px` }}
                />
                <div
                  className="absolute left-1/2 top-1/2 h-2.5 w-[2px] -translate-x-1/2 bg-white shadow-[0_0_2px_#000]"
                  style={{ marginTop: `${2 + hud.crosshairSpread * 0.45}px` }}
                />
                <div
                  className="absolute left-1/2 top-1/2 h-[2px] w-2.5 -translate-y-1/2 bg-white shadow-[0_0_2px_#000]"
                  style={{ marginLeft: `${-11 - hud.crosshairSpread * 0.45}px` }}
                />
                <div
                  className="absolute left-1/2 top-1/2 h-[2px] w-2.5 -translate-y-1/2 bg-white shadow-[0_0_2px_#000]"
                  style={{ marginLeft: `${2 + hud.crosshairSpread * 0.45}px` }}
                />
                <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-300" />

                {/* Hitmarker X (White body / Red headshot!) */}
                {hud.hitMarkerKind !== 'none' && (
                  <svg
                    viewBox="0 0 32 32"
                    className={`absolute left-1/2 top-1/2 h-7 w-7 -translate-x-1/2 -translate-y-1/2 ${
                      hud.hitMarkerKind === 'head' || hud.hitMarkerKind === 'kill'
                        ? 'text-red-500'
                        : 'text-white'
                    }`}
                  >
                    <path
                      d="M6 6l6 6M26 6l-6 6M6 26l6-6M26 26l-6-6"
                      stroke="currentColor"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                    />
                  </svg>
                )}
              </div>
            </div>
          )}

          {/* Kill / Headshot / Airdrop Celebration Banner */}
          {hud.killBannerText && (
            <div className="absolute left-1/2 top-[22%] -translate-x-1/2 text-center">
              <div
                className={`font-display text-3xl font-extrabold tracking-widest drop-shadow-[0_3px_10px_rgba(0,0,0,0.85)] ${
                  hud.killBannerText === 'HEADSHOT!' ? 'text-red-400' : 'text-amber-300'
                }`}
              >
                {hud.killBannerText}
              </div>
              {hud.killBannerSub && (
                <div className="text-xs font-semibold text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                  {hud.killBannerSub}
                </div>
              )}
            </div>
          )}

          {/* Reloading / Medkit Healing Progress Bar */}
          {(hud.isReloading || hud.isHealing) && (
            <div className="absolute left-1/2 top-[59%] w-44 -translate-x-1/2">
              <div className="mb-1 text-center text-[11px] font-semibold tracking-wide text-white drop-shadow">
                {hud.isHealing ? 'Using Medkit…' : 'Reloading…'}
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/70">
                <div
                  className={`h-full transition-none ${
                    hud.isHealing ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                  style={{
                    width: `${Math.round((hud.isHealing ? hud.healProgress : hud.reloadProgress) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Nearby Weapon Swap Prompt */}
          {hud.nearbyLoot && hud.phase === 'playing' && (
            <div className="pointer-events-auto absolute bottom-28 left-1/2 -translate-x-1/2">
              <button
                type="button"
                onClick={() => engineRef.current?.triggerPickup()}
                className="flex items-center gap-2 rounded-lg border border-amber-400/60 bg-[#121820]/92 px-4 py-2 text-xs font-semibold text-white shadow-lg cursor-pointer"
              >
                <span className="rounded bg-amber-500 px-1.5 py-0.5 font-mono-num text-[11px] font-bold text-slate-950">
                  F
                </span>
                <span>Swap {hud.nearbyLoot.label}</span>
                <span className="text-slate-400">· {hud.nearbyLoot.detail}</span>
              </button>
            </div>
          )}

          {/* Bottom-Center: Iconic Free Fire EP + HP Status Cluster */}
          {hud.phase === 'playing' && (
            <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 flex-col gap-1 sm:bottom-4">
              <div className="flex items-center justify-between gap-4 px-0.5 text-[11px]">
                <div className="flex items-center gap-3 text-slate-200">
                  <span className="inline-flex items-center gap-1">
                    <Shield className="h-3.5 w-3.5 text-sky-400" />
                    <span className="font-mono-num font-semibold">
                      V{hud.vestLevel}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Crosshair className="h-3.5 w-3.5 text-amber-300" />
                    <span className="font-mono-num font-semibold">
                      H{hud.helmetLevel}
                    </span>
                  </span>
                </div>
                <div className="font-mono-num text-xs font-bold">
                  <span className="text-amber-400">EP {hud.ep}</span>
                  <span className="mx-1.5 text-white/30">·</span>
                  <span className={hpPct < 35 ? 'text-red-400' : 'text-white'}>
                    HP {hud.hp}/{hud.maxHp}
                  </span>
                </div>
              </div>
              {/* EP Bar */}
              <div className="h-1.5 w-[216px] overflow-hidden rounded-sm bg-[#0b1017]/90 sm:w-[270px]">
                <div
                  className="h-full bg-[#f59e0b]"
                  style={{ width: `${epPct}%` }}
                />
              </div>
              {/* HP Bar */}
              <div className="h-3 w-[216px] overflow-hidden rounded-sm border border-white/20 bg-[#0b1017]/90 sm:w-[270px]">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    hpPct < 35 ? 'bg-red-500' : 'bg-[#f8fafc]'
                  }`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Bottom-Left: Utility Action Buttons (Gloo Wall & Medkit) */}
          {hud.phase === 'playing' && (
            <div className="pointer-events-auto absolute bottom-3 left-3 flex items-center gap-2 sm:bottom-4 sm:left-4">
              <button
                type="button"
                onClick={() => engineRef.current?.triggerGlooWall()}
                className="flex h-12 min-w-[66px] items-center justify-center gap-2 rounded-lg border border-sky-400/50 bg-[#0e1924]/90 px-3 text-white hover:border-sky-300 cursor-pointer"
                title="Deploy Gloo Wall (Q)"
              >
                <Shield className="h-4 w-4 text-sky-400" />
                <div className="text-left leading-tight">
                  <div className="font-mono-num text-sm font-bold text-sky-300">
                    {hud.glooWalls}
                  </div>
                  <div className="text-[10px] text-slate-300">Q Gloo</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.triggerMedkit()}
                className="flex h-12 min-w-[66px] items-center justify-center gap-2 rounded-lg border border-emerald-400/45 bg-[#0e1e19]/90 px-3 text-white hover:border-emerald-300 cursor-pointer"
                title="Use Medkit (4)"
              >
                <Heart className="h-4 w-4 text-emerald-400" />
                <div className="text-left leading-tight">
                  <div className="font-mono-num text-sm font-bold text-emerald-300">
                    {hud.medkits}
                  </div>
                  <div className="text-[10px] text-slate-300">4 Med</div>
                </div>
              </button>
            </div>
          )}

          {/* Bottom-Right: Weapon Slots Dock */}
          {hud.phase === 'playing' && (
            <div className="pointer-events-auto absolute bottom-3 right-3 flex items-end gap-1.5 sm:bottom-4 sm:right-4">
              {hud.slots.map((slot, idx) => {
                if (!slot) return null;
                const w = WEAPONS[slot.weaponId];
                const isActive = idx === hud.activeSlot;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => engineRef.current?.selectSlot(idx)}
                    className={`flex flex-col justify-between rounded-lg border px-2.5 py-1.5 transition-colors cursor-pointer ${
                      isActive
                        ? 'h-14 min-w-[92px] border-amber-400 bg-[#1a1610]/94 text-white sm:min-w-[110px]'
                        : 'h-12 min-w-[62px] border-white/15 bg-[#0e151d]/85 text-slate-300 hover:border-white/35'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2 text-[10px]">
                      <span className={isActive ? 'font-bold text-amber-300' : 'text-slate-400'}>
                        {idx + 1} · {w.name}
                      </span>
                    </div>
                    <div className="flex w-full items-end justify-between gap-1.5">
                      <WeaponIcon
                        id={w.id}
                        className={isActive ? 'h-4 w-10 text-white' : 'h-3.5 w-8 text-slate-400'}
                      />
                      <div className="font-mono-num text-right leading-none">
                        <span className={isActive ? 'text-sm font-bold text-white' : 'text-xs'}>
                          {slot.mag}
                        </span>
                        {isActive && (
                          <span className="text-[10px] text-slate-400">
                            /{hud.reserveAmmo[w.ammoType]}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Pointer Lock Subtle Resume Hint (only shown on non-touch desktop when unlocked) */}
          {hud.phase === 'playing' && !hud.pointerLocked && !isTouchDevice && (
            <div className="absolute right-4 top-[118px] text-[11px] text-slate-200/80 drop-shadow">
              Click canvas to lock mouse · Drag to aim · {activeWeapon ? AMMO_LABELS[activeWeapon.ammoType] : ''}
            </div>
          )}

          {/* Touch Controls for Mobile / Tablet */}
          {hud.phase === 'playing' && isTouchDevice && (
            <div className="pointer-events-auto absolute bottom-24 right-4 flex flex-col gap-2">
              <button
                type="button"
                onTouchStart={() => engineRef.current?.setMobileFire(true)}
                onTouchEnd={() => engineRef.current?.setMobileFire(false)}
                className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-amber-400 bg-amber-500/80 font-display text-sm font-extrabold text-slate-950"
              >
                FIRE
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleAds()}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-white/30 bg-[#0e151d]/85 text-[10px] font-bold"
                >
                  ADS
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.triggerJump()}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-white/30 bg-[#0e151d]/85 text-[10px] font-bold"
                >
                  JMP
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============ PAUSE MODAL ============ */}
      {hud.phase === 'paused' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090d12]/72 p-6">
          <div className="flex w-full max-w-sm flex-col gap-5 rounded-xl border border-white/15 bg-[#121922] p-7 text-center shadow-2xl">
            <h2 className="font-display text-4xl font-extrabold tracking-wide text-white">
              PAUSED
            </h2>
            <p className="text-xs text-slate-300">
              {hud.landmarkName} · {hud.alive} Alive · {hud.kills} Kills
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.resumeGame()}
                className="h-12 rounded-lg bg-[#f97316] font-display text-xl font-bold tracking-wider text-slate-950 hover:bg-[#fb923c] cursor-pointer"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={() => handleStart(hud.mode)}
                className="h-11 rounded-lg border border-white/15 bg-white/5 text-sm font-semibold text-white hover:bg-white/10 cursor-pointer"
              >
                Restart Match
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="h-11 rounded-lg text-sm font-medium text-slate-300 hover:text-white cursor-pointer"
              >
                Return to Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============ VICTORY (BOOYAH!) / GAME OVER MODAL ============ */}
      {(hud.phase === 'victory' || hud.phase === 'gameover') && hud.stats && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#080c11]/78 p-6">
          <div className="flex w-full max-w-md flex-col gap-6 rounded-xl border border-white/15 bg-[#111821] p-8 text-center shadow-2xl">
            <div>
              <div
                className={`font-display text-6xl font-extrabold tracking-wider ${
                  hud.phase === 'victory' ? 'text-amber-400' : 'text-red-400'
                }`}
              >
                {hud.phase === 'victory' ? 'BOOYAH!' : 'ELIMINATED'}
              </div>
              <p className="mt-1 text-sm text-slate-300">
                Rank #{hud.stats.placement} of {hud.stats.totalPlayers} ·{' '}
                {hud.stats.mode === 'blitz' ? 'Blitz' : 'Classic'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-white/10 bg-white/10">
              <div className="bg-[#151e29] p-4">
                <div className="font-mono-num text-2xl font-bold text-amber-400">
                  {hud.stats.kills}
                </div>
                <div className="text-xs text-slate-400">Kills</div>
              </div>
              <div className="bg-[#151e29] p-4">
                <div className="font-mono-num text-2xl font-bold text-white">
                  {hud.stats.damage}
                </div>
                <div className="text-xs text-slate-400">Damage</div>
              </div>
              <div className="bg-[#151e29] p-4">
                <div className="font-mono-num text-2xl font-bold text-red-400">
                  {hud.stats.headshots}
                </div>
                <div className="text-xs text-slate-400">Headshots</div>
              </div>
              <div className="bg-[#151e29] p-4">
                <div className="font-mono-num text-2xl font-bold text-sky-300">
                  {formatTimer(hud.stats.survivalTime)}
                </div>
                <div className="text-xs text-slate-400">Survived</div>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => handleStart(hud.mode)}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-[#f97316] font-display text-xl font-extrabold tracking-wider text-slate-950 hover:bg-[#fb923c] cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Play Again</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="h-12 rounded-lg border border-white/15 bg-white/5 px-5 text-sm font-semibold text-white hover:bg-white/10 cursor-pointer"
              >
                Title
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
