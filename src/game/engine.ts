import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import {
  AMMO_LABELS,
  AMMO_PICKUP_AMOUNT,
  BOT_NAMES,
  BOT_PALETTES,
  CROUCH_SPEED,
  GLOO_DEPLOY_DIST,
  GLOO_HEIGHT,
  GLOO_MAX_HP,
  GLOO_WIDTH,
  GRAVITY,
  HELMET_REDUCTION,
  ISLAND_HALF,
  ISLAND_SIZE,
  JUMP_VELOCITY,
  LANDMARKS,
  MEDKIT_HEAL,
  MEDKIT_TIME,
  MODE_PLAYER_COUNTS,
  PLAYER_CROUCH_HEIGHT,
  PLAYER_HEIGHT,
  PLAYER_MAX_EP,
  PLAYER_MAX_HP,
  PLAYER_RADIUS,
  SPRINT_SPEED,
  VEST_REDUCTION,
  WALK_SPEED,
  WATER_LEVEL,
  WEAPONS,
  ZONE_PHASES,
} from './config';
import {
  buildAirdropCrate,
  buildCharacterRig,
  buildGlooWallMesh,
  buildLootMesh,
  buildTransportPlane,
  CharacterRig,
} from './models';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import {
  AmmoType,
  CareerStats,
  DamageNumber,
  GameMode,
  GamePhase,
  HudSnapshot,
  KillFeedEntry,
  LootKind,
  MatchStats,
  NearbyLootPrompt,
  WeaponId,
  WeaponSlotState,
} from './types';
import { BoxCollider, buildIslandWorld, IslandWorld } from './world';

// Pre-allocated math helpers (zero GC inside animation loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _proj = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _yAxis = new THREE.Vector3(0, 1, 0);

const CAREER_KEY = 'bermuda_drop_career_v1';

interface LootEntity {
  id: string;
  kind: LootKind;
  weaponId?: WeaponId;
  ammoType?: AmmoType;
  amount: number;
  level: number;
  pos: THREE.Vector3;
  mesh: THREE.Group;
  collected: boolean;
  phaseOffset: number;
}

interface GlooWallEntity {
  id: string;
  mesh: THREE.Group;
  hitMesh: THREE.Mesh;
  pos: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  collider: BoxCollider;
  destroyed: boolean;
}

interface TracerFX {
  line: THREE.Line;
  pos: THREE.Vector3;
  end: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
}

interface ParticleFX {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  scale0: number;
  active: boolean;
}

interface BotEntity {
  id: string;
  name: string;
  rig: CharacterRig;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  hp: number;
  ep: number;
  vestLevel: number;
  vestDurability: number;
  helmetLevel: number;
  helmetDurability: number;
  weaponId: WeaponId;
  mag: number;
  fireCooldown: number;
  reloadTimer: number;
  alive: boolean;
  state: 'drop' | 'roam' | 'combat' | 'retreat';
  targetPos: THREE.Vector3;
  targetEntityId: string | null;
  stateTimer: number;
  strafeDir: number;
  aimTelegraphTimer: number;
  telegraphLine: THREE.Line;
  glooWalls: number;
  medkits: number;
  healTimer: number;
  hitFlashTimer: number;
  muzzleTimer: number;
  walkPhase: number;
  lastShotRadarTime: number;
  skill: number; // 0.35..0.92
  crouching: boolean;
  onGround: boolean;
}

interface AirdropEntity {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  targetY: number;
  landed: boolean;
  looted: boolean;
  active: boolean;
}

function loadCareer(): CareerStats {
  try {
    const raw = localStorage.getItem(CAREER_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<CareerStats>;
      return {
        booyahs: p.booyahs ?? 0,
        matches: p.matches ?? 0,
        totalKills: p.totalKills ?? 0,
        bestKills: p.bestKills ?? 0,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { booyahs: 0, matches: 0, totalKills: 0, bestKills: 0 };
}

function saveCareer(c: CareerStats): void {
  try {
    localStorage.setItem(CAREER_KEY, JSON.stringify(c));
  } catch {
    // ignore
  }
}

export class GameEngine {
  private container: HTMLElement;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private sound = new SoundEngine();

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private textures!: ProceduralTextureSet;
  private world!: IslandWorld;
  private isSoftwareGl = false;
  private frameId = 0;
  private disposed = false;
  private webglError = false;

  private lastTime = 0;
  private elapsedTime = 0;
  private hudTimer = 0;
  private hitstopTimer = 0;

  // Game state
  private phase: GamePhase = 'title';
  private mode: GameMode = 'solo';
  private matchStartTime = 0;
  private survivalTime = 0;
  private career: CareerStats = loadCareer();
  private lastStats: MatchStats | null = null;

  // Player state
  private playerRig!: CharacterRig;
  private playerPos = new THREE.Vector3(0, 6.6, 10);
  private playerVel = new THREE.Vector3();
  private playerYaw = 0; // 0 looks toward -Z
  private playerPitch = -0.06;
  private playerOnGround = true;
  private playerHp = PLAYER_MAX_HP;
  private playerEp = 0;
  private playerVestLv = 0;
  private playerVestDur = 0;
  private playerHelmetLv = 0;
  private playerHelmetDur = 0;
  private slots: (WeaponSlotState | null)[] = [null, null, null];
  private activeSlot = 0;
  private reserveAmmo: Record<AmmoType, number> = {
    ar: 60,
    smg: 60,
    sg: 12,
    sr: 10,
    pistol: 36,
  };
  private medkits = 1;
  private glooWalls = 2;
  private glooWallsUsed = 0;
  private isReloading = false;
  private reloadTimer = 0;
  private reloadDuration = 1;
  private isHealing = false;
  private healTimer = 0;
  private fireCooldown = 0;
  private muzzleTimer = 0;
  private hitFlashTimer = 0;
  private walkPhase = 0;
  private stepTimer = 0;
  private kills = 0;
  private headshots = 0;
  private damageDealt = 0;
  private crosshairSpread = 0;
  private camShake = 0;
  private currentCamPos = new THREE.Vector3(0, 12, 22);
  private currentCamLook = new THREE.Vector3(0, 7.8, 0);
  private currentFov = 58;
  private recoilKick = 0;

  // Drop plane
  private planeMesh!: THREE.Group;
  private planeStart = new THREE.Vector3();
  private planeEnd = new THREE.Vector3();
  private planeProgress = 0;

  // Entities
  private bots: BotEntity[] = [];
  private lootItems: LootEntity[] = [];
  private glooEntities: GlooWallEntity[] = [];
  private airdrop!: AirdropEntity;
  private airdropSpawnTimer = 28;
  private tracers: TracerFX[] = [];
  private particles: ParticleFX[] = [];

  // Safe Zone (Blue Zone)
  private zoneCenter = new THREE.Vector2(0, 0);
  private zoneRadius = 152;
  private startZoneCenter = new THREE.Vector2(0, 0);
  private startZoneRadius = 152;
  private nextZoneCenter = new THREE.Vector2(0, 0);
  private nextZoneRadius = 92;
  private zonePhase = 0;
  private zoneState: 'waiting' | 'shrinking' = 'waiting';
  private zoneTimer = 26;
  private zoneWallMesh!: THREE.Mesh;

  // Combat feedback overlays
  private hitMarkerKind: 'none' | 'body' | 'head' | 'kill' = 'none';
  private hitMarkerTimer = 0;
  private damageFlash = 0;
  private damageDirection = 0;
  private killBannerText: string | null = null;
  private killBannerSub: string | null = null;
  private killBannerTimer = 0;
  private killFeed: KillFeedEntry[] = [];
  private damageNumbers: DamageNumber[] = [];
  private nearbyLoot: NearbyLootPrompt | null = null;
  private nearbyLootEntity: LootEntity | null = null;
  private nextUiId = 1;
  private radarBlips: { x: number; z: number; time: number }[] = [];

  // Input state (held vs edge-triggered)
  private keys = new Set<string>();
  private fireHeld = false;
  private adsHeld = false;
  private crouchToggled = false;
  private pointerLocked = false;
  private dragAiming = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private mobileMoveX = 0;
  private mobileMoveY = 0;
  private lootCounter = 0;
  private glooCounter = 0;
  private keyLight!: THREE.DirectionalLight;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    try {
      this.initScene();
      this.bindEvents();
      this.lastTime = performance.now();
      this.emitHud();
      this.scheduleNextFrame();
    } catch {
      this.webglError = true;
      this.emitHud();
    }
  }

  public setMinimapCanvas(canvas: HTMLCanvasElement | null): void {
    this.minimapCanvas = canvas;
  }

  private initScene(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x8ecae6);
    this.scene.fog = new THREE.FogExp2(0xc4dce6, 0.0042);

    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.15, 760);

    // Mandatory RoomEnvironment IBL
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Warm/Cool 3-point outdoor daylight rig
    const hemi = new THREE.HemisphereLight(0xaadbf5, 0x7b6a4e, 0.78);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight(0xfff0d4, 1.85);
    this.keyLight.position.set(62, 84, -48);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    const d = 52;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 210;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.03;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x8ac9ef, 0.52);
    rimLight.position.set(-55, 34, 60);
    this.scene.add(rimLight);

    // Textures & Island
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.world = buildIslandWorld(this.textures);
    this.scene.add(this.world.group);

    // Safe Zone Blue Storm Wall
    const zoneGeo = new THREE.CylinderGeometry(1, 1, 95, 48, 1, true);
    const zoneMat = new THREE.MeshBasicMaterial({
      color: 0x1d9bf0,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.zoneWallMesh = new THREE.Mesh(zoneGeo, zoneMat);
    this.zoneWallMesh.position.y = 32;
    this.scene.add(this.zoneWallMesh);

    // Transport plane
    this.planeMesh = buildTransportPlane();
    this.planeMesh.visible = false;
    this.scene.add(this.planeMesh);

    // Airdrop crate (reused)
    const crateMesh = buildAirdropCrate(this.textures.crate);
    crateMesh.visible = false;
    this.scene.add(crateMesh);
    this.airdrop = {
      mesh: crateMesh,
      pos: new THREE.Vector3(),
      targetY: 0,
      landed: false,
      looted: false,
      active: false,
    };

    // Player Character Rig (posed hero on title screen)
    this.playerRig = buildCharacterRig({
      id: 'player',
      bodyColor: 0x1f2937,
      accentColor: 0xf97316,
      skinColor: 0xd9a77e,
      shadowTex: this.textures.contactShadow,
      isPlayer: true,
    });
    this.playerRig.setWeapon('m4a1');
    this.playerRig.setArmor(2, 1);
    const heroY = this.world.groundHeightAt(0, 12);
    this.playerPos.set(0, heroY, 12);
    this.playerRig.root.position.copy(this.playerPos);
    this.scene.add(this.playerRig.root);

    // Pre-allocate pools for tracers & particles
    for (let i = 0; i < 36; i++) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(0, 0, -1),
      ]);
      const mat = new THREE.LineBasicMaterial({
        color: 0xffea9f,
        transparent: true,
        opacity: 0.9,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      this.scene.add(line);
      this.tracers.push({
        line,
        pos: new THREE.Vector3(),
        end: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.1,
        active: false,
      });
    }

    const pGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    for (let i = 0; i < 120; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const mesh = new THREE.Mesh(pGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.4,
        gravity: 12,
        scale0: 1,
        active: false,
      });
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Spawn ambient island loot right away so the title island feels alive
    this.populateLoot();
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('contextmenu', this.handleContextMenu);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    this.renderer.domElement.addEventListener(
      'webglcontextlost',
      this.handleContextLost
    );
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.handleContextRestored
    );
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    document.removeEventListener(
      'pointerlockchange',
      this.handlePointerLockChange
    );
    this.renderer?.domElement.removeEventListener(
      'webglcontextlost',
      this.handleContextLost
    );
    this.renderer?.domElement.removeEventListener(
      'webglcontextrestored',
      this.handleContextRestored
    );
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.webglError = true;
    this.emitHud();
  };

  private handleContextRestored = (): void => {
    this.webglError = false;
    this.emitHud();
  };

  private handleResize = (): void => {
    if (!this.renderer || this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.fireHeld = false;
    this.adsHeld = false;
    this.dragAiming = false;
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing' || this.phase === 'parachute') {
      e.preventDefault();
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      [
        'Space',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
      ].includes(code)
    ) {
      e.preventDefault();
    }

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startMatch(this.mode);
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.phase === 'playing' || this.phase === 'drop' || this.phase === 'parachute') {
        this.pauseGame();
      } else if (this.phase === 'paused') {
        this.resumeGame();
      }
      return;
    }

    if (this.phase === 'drop' && (code === 'Space' || code === 'Enter' || code === 'KeyF')) {
      this.ejectFromPlane();
      return;
    }

    if (this.phase !== 'playing' && this.phase !== 'parachute') return;

    this.keys.add(code);

    if (this.phase === 'playing') {
      if (code === 'Digit1') this.selectSlot(0);
      else if (code === 'Digit2') this.selectSlot(1);
      else if (code === 'Digit3') this.selectSlot(2);
      else if (code === 'Digit4' || code === 'KeyH') this.startMedkit();
      else if (code === 'KeyR') this.startReload();
      else if (code === 'KeyQ' || code === 'KeyG') this.deployGlooWall();
      else if (code === 'KeyC') this.crouchToggled = !this.crouchToggled;
      else if (code === 'KeyF' || code === 'KeyE') this.pickupNearbyWeapon();
      else if (code === 'Space' && this.playerOnGround) {
        this.playerVel.y = JUMP_VELOCITY;
        this.playerOnGround = false;
        this.crouchToggled = false;
        this.cancelHeal();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing' && this.phase !== 'parachute' && this.phase !== 'drop') {
      return;
    }
    const sens = this.adsHeld && this.getActiveWeapon()?.id === 'awm' ? 0.0012 : this.adsHeld ? 0.0019 : 0.0026;
    if (this.pointerLocked) {
      this.playerYaw -= e.movementX * sens;
      this.playerPitch = THREE.MathUtils.clamp(
        this.playerPitch - e.movementY * sens,
        -0.78,
        0.65
      );
    } else if (this.dragAiming) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.playerYaw -= dx * sens * 1.45;
      this.playerPitch = THREE.MathUtils.clamp(
        this.playerPitch - dy * sens * 1.45,
        -0.78,
        0.65
      );
    }
  };

  private handleMouseDown = (e: MouseEvent): void => {
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    this.sound.unlock();

    if (this.phase === 'drop') {
      if (e.button === 0) {
        this.ejectFromPlane();
      }
      return;
    }

    if (this.phase !== 'playing' && this.phase !== 'parachute') return;

    if (target === this.renderer.domElement && !this.pointerLocked) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // fallback drag aim works seamlessly
      }
    }

    if (e.button === 0) {
      this.fireHeld = true;
      this.dragAiming = !this.pointerLocked;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      if (this.phase === 'playing') {
        this.tryFirePlayer();
      }
    } else if (e.button === 2) {
      this.adsHeld = true;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.fireHeld = false;
      this.dragAiming = false;
    } else if (e.button === 2) {
      this.adsHeld = false;
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing') return;
    const dir = e.deltaY > 0 ? 1 : -1;
    let next = (this.activeSlot + dir + 3) % 3;
    for (let i = 0; i < 3; i++) {
      if (this.slots[next]) {
        this.selectSlot(next);
        break;
      }
      next = (next + dir + 3) % 3;
    }
  };

  // --- Public UI Controls ---
  public setMode(m: GameMode): void {
    this.mode = m;
    this.emitHud();
  }

  public toggleMute(): void {
    this.sound.unlock();
    this.sound.setMuted(!this.sound.muted);
    this.emitHud();
  }

  public startMatch(mode: GameMode = this.mode): void {
    this.sound.unlock();
    this.mode = mode;
    this.lastStats = null;
    this.clearDynamicEntities();
    this.populateLoot();

    // Reset player stats & iconic starter kit (M4A1 + USP + 2 Gloo Walls + 1 Medkit so action starts fast!)
    this.playerHp = PLAYER_MAX_HP;
    this.playerEp = 40;
    this.playerVestLv = 1;
    this.playerVestDur = 100;
    this.playerHelmetLv = 1;
    this.playerHelmetDur = 80;
    this.slots = [
      { weaponId: 'm4a1', mag: WEAPONS.m4a1.magSize },
      { weaponId: 'mp40', mag: WEAPONS.mp40.magSize },
      { weaponId: 'pistol', mag: WEAPONS.pistol.magSize },
    ];
    this.activeSlot = 0;
    this.reserveAmmo = { ar: 90, smg: 72, sg: 12, sr: 10, pistol: 36 };
    this.medkits = 2;
    this.glooWalls = 3;
    this.glooWallsUsed = 0;
    this.kills = 0;
    this.headshots = 0;
    this.damageDealt = 0;
    this.isReloading = false;
    this.isHealing = false;
    this.crouchToggled = false;
    this.fireHeld = false;
    this.adsHeld = false;
    this.killFeed = [];
    this.damageNumbers = [];
    this.radarBlips = [];
    this.hitMarkerKind = 'none';
    this.damageFlash = 0;
    this.killBannerText = null;
    this.survivalTime = 0;
    this.matchStartTime = this.elapsedTime;
    this.playerRig.setWeapon('m4a1');
    this.playerRig.setArmor(1, 1);
    this.playerRig.parachuteGroup.visible = false;
    this.playerRig.root.visible = false;

    // Setup safe zone
    const firstPhase = ZONE_PHASES[this.mode][0];
    this.zoneCenter.set(0, 0);
    this.zoneRadius = 152;
    this.startZoneCenter.set(0, 0);
    this.startZoneRadius = 152;
    const angle = Math.random() * Math.PI * 2;
    const off = 14 + Math.random() * 24;
    this.nextZoneCenter.set(Math.cos(angle) * off, Math.sin(angle) * off);
    this.nextZoneRadius = firstPhase.targetRadius;
    this.zonePhase = 0;
    this.zoneState = 'waiting';
    this.zoneTimer = firstPhase.waitTime;
    this.updateZoneWall();

    // Setup drop plane flight path
    const pAngle = Math.random() * Math.PI * 2;
    const startR = 138;
    this.planeStart.set(Math.cos(pAngle) * startR, 68, Math.sin(pAngle) * startR);
    this.planeEnd.set(-Math.cos(pAngle) * startR, 68, -Math.sin(pAngle) * startR);
    this.planeProgress = 0.08;
    this.planeMesh.visible = true;
    this.planeMesh.position.copy(this.planeStart).lerp(this.planeEnd, this.planeProgress);
    this.planeMesh.lookAt(this.planeEnd);
    this.playerYaw = Math.atan2(
      this.planeStart.x - this.planeEnd.x,
      this.planeStart.z - this.planeEnd.z
    );
    this.playerPitch = -0.58;
    this.phase = 'drop';
    this.sound.setPlaneHum(true);

    // Spawn AI bots
    this.spawnBots(MODE_PLAYER_COUNTS[this.mode] - 1);

    // Airdrop timer
    this.airdrop.active = false;
    this.airdrop.mesh.visible = false;
    this.airdropSpawnTimer = this.mode === 'blitz' ? 16 : 26;

    this.emitHud();
  }

  public ejectFromPlane(): void {
    if (this.phase !== 'drop') return;
    this.sound.unlock();
    this.sound.setPlaneHum(false);
    this.playerPos.copy(this.planeMesh.position);
    this.playerPos.y -= 3;
    this.playerVel.set(0, -14, 0);
    this.playerRig.root.visible = true;
    this.playerRig.parachuteGroup.visible = true;
    this.phase = 'parachute';
    this.playerPitch = -0.35;
    this.sound.playGlooDeploy();
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // ok
    }
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.phase === 'playing' || this.phase === 'drop' || this.phase === 'parachute') {
      this.phase = 'paused';
      this.sound.setPlaneHum(false);
      this.keys.clear();
      this.fireHeld = false;
      this.adsHeld = false;
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.emitHud();
    }
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.phase = this.playerRig.parachuteGroup.visible ? 'parachute' : 'playing';
    this.lastTime = performance.now();
    this.emitHud();
  }

  public returnToTitle(): void {
    this.sound.setPlaneHum(false);
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.clearDynamicEntities();
    this.planeMesh.visible = false;
    this.airdrop.mesh.visible = false;
    this.airdrop.active = false;
    this.zoneWallMesh.visible = false;
    this.playerRig.root.visible = true;
    this.playerRig.parachuteGroup.visible = false;
    this.playerRig.setWeapon('m4a1');
    this.playerRig.setArmor(2, 1);
    const hy = this.world.groundHeightAt(0, 12);
    this.playerPos.set(0, hy, 12);
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = 0.25;
    this.phase = 'title';
    this.emitHud();
  }

  public selectSlot(idx: number): void {
    if (idx < 0 || idx > 2) return;
    if (!this.slots[idx]) return;
    if (this.activeSlot === idx) return;
    this.activeSlot = idx;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.cancelHeal();
    this.playerRig.setWeapon(this.slots[idx]!.weaponId);
    this.sound.playPickup();
    this.emitHud();
  }

  public triggerGlooWall(): void {
    if (this.phase === 'playing') this.deployGlooWall();
  }

  public triggerMedkit(): void {
    if (this.phase === 'playing') this.startMedkit();
  }

  public triggerReload(): void {
    if (this.phase === 'playing') this.startReload();
  }

  public triggerPickup(): void {
    if (this.phase === 'playing') this.pickupNearbyWeapon();
  }

  public setMobileInput(mx: number, my: number): void {
    this.mobileMoveX = mx;
    this.mobileMoveY = my;
  }

  public setMobileFire(firing: boolean): void {
    this.sound.unlock();
    this.fireHeld = firing;
    if (firing && this.phase === 'playing') this.tryFirePlayer();
  }

  public toggleAds(): void {
    this.adsHeld = !this.adsHeld;
  }

  public triggerJump(): void {
    if (this.phase === 'playing' && this.playerOnGround) {
      this.playerVel.y = JUMP_VELOCITY;
      this.playerOnGround = false;
      this.crouchToggled = false;
    }
  }

  // --- World Population ---
  private clearDynamicEntities(): void {
    for (const b of this.bots) {
      this.scene.remove(b.rig.root);
      this.scene.remove(b.telegraphLine);
    }
    this.bots = [];

    for (const l of this.lootItems) {
      this.scene.remove(l.mesh);
    }
    this.lootItems = [];

    for (const gw of this.glooEntities) {
      this.scene.remove(gw.mesh);
      const idx = this.world.colliders.indexOf(gw.collider);
      if (idx >= 0) this.world.colliders.splice(idx, 1);
      const sb = this.world.shootBlockers.indexOf(gw.hitMesh);
      if (sb >= 0) this.world.shootBlockers.splice(sb, 1);
    }
    this.glooEntities = [];

    // Restore barrels
    for (const br of this.world.barrels) {
      br.hp = 55;
      br.exploded = false;
      br.mesh.visible = true;
      if (!this.world.shootBlockers.includes(br.hitMesh)) {
        this.world.shootBlockers.push(br.hitMesh);
      }
    }
  }

  private spawnLootItem(
    kind: LootKind,
    pos: THREE.Vector3,
    weaponId?: WeaponId,
    level = 1
  ): void {
    const mesh = buildLootMesh(kind, weaponId, level);
    mesh.position.set(pos.x, this.world.groundHeightAt(pos.x, pos.z), pos.z);
    this.scene.add(mesh);
    let ammoType: AmmoType | undefined;
    let amount = 1;
    if (kind === 'ammo') {
      const types: AmmoType[] = ['ar', 'smg', 'sg', 'sr'];
      ammoType = types[Math.floor(Math.random() * types.length)];
      amount = AMMO_PICKUP_AMOUNT[ammoType];
    } else if (kind === 'mushroom') {
      amount = 65;
    }
    this.lootItems.push({
      id: `loot_${this.lootCounter++}`,
      kind,
      weaponId,
      ammoType,
      amount,
      level,
      pos: mesh.position.clone(),
      mesh,
      collected: false,
      phaseOffset: Math.random() * Math.PI * 2,
    });
  }

  private populateLoot(): void {
    const weaponPool: WeaponId[] = ['m4a1', 'ak47', 'mp40', 'm1014', 'awm'];
    for (const sp of this.world.lootSpawns) {
      const r = Math.random();
      if (r < 0.36) {
        const w = weaponPool[Math.floor(Math.random() * weaponPool.length)];
        this.spawnLootItem('weapon', sp, w);
        // Scatter a small ammo pack beside guns
        const off = sp.clone().add(new THREE.Vector3(1.1, 0, -0.7));
        this.spawnLootItem('ammo', off);
      } else if (r < 0.56) {
        this.spawnLootItem('medkit', sp);
      } else if (r < 0.74) {
        this.spawnLootItem('gloowall', sp);
      } else if (r < 0.87) {
        this.spawnLootItem('vest', sp, undefined, Math.random() > 0.68 ? 3 : 2);
      } else {
        this.spawnLootItem('helmet', sp, undefined, Math.random() > 0.72 ? 3 : 2);
      }
    }
    for (const mp of this.world.mushroomSpawns) {
      this.spawnLootItem('mushroom', mp);
    }
  }

  private spawnBots(count: number): void {
    const shuffled = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    const weapons: WeaponId[] = ['m4a1', 'ak47', 'mp40', 'm1014', 'awm'];
    for (let i = 0; i < count; i++) {
      const pal = BOT_PALETTES[i % BOT_PALETTES.length];
      const id = `bot_${i}`;
      const rig = buildCharacterRig({
        id,
        bodyColor: pal.body,
        accentColor: pal.accent,
        skinColor: pal.skin,
        shadowTex: this.textures.contactShadow,
      });
      const wId = weapons[i % weapons.length];
      rig.setWeapon(wId);
      const vestLv = Math.random() > 0.55 ? 2 : 1;
      const helmLv = Math.random() > 0.65 ? 2 : 1;
      rig.setArmor(vestLv, helmLv);

      const lm = LANDMARKS[i % LANDMARKS.length];
      const ang = Math.random() * Math.PI * 2;
      const dist = 10 + Math.random() * 24;
      const bx = THREE.MathUtils.clamp(lm.x + Math.cos(ang) * dist, -104, 104);
      const bz = THREE.MathUtils.clamp(lm.z + Math.sin(ang) * dist, -104, 104);
      const by = this.world.groundHeightAt(bx, bz);
      const startAir = i % 3 === 0;
      const pos = new THREE.Vector3(bx, startAir ? by + 22 + Math.random() * 18 : by, bz);
      rig.root.position.copy(pos);
      rig.parachuteGroup.visible = startAir;
      this.scene.add(rig.root);

      const tGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      const tMat = new THREE.LineBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.72,
      });
      const telegraphLine = new THREE.Line(tGeo, tMat);
      telegraphLine.visible = false;
      this.scene.add(telegraphLine);

      this.bots.push({
        id,
        name: shuffled[i % shuffled.length],
        rig,
        pos,
        vel: new THREE.Vector3(),
        yaw: Math.random() * Math.PI * 2,
        hp: 150 + Math.floor(Math.random() * 50),
        ep: 0,
        vestLevel: vestLv,
        vestDurability: 80,
        helmetLevel: helmLv,
        helmetDurability: 60,
        weaponId: wId,
        mag: WEAPONS[wId].magSize,
        fireCooldown: 0.4 + Math.random() * 0.6,
        reloadTimer: 0,
        alive: true,
        state: startAir ? 'drop' : 'roam',
        targetPos: new THREE.Vector3(
          (Math.random() - 0.5) * 80,
          0,
          (Math.random() - 0.5) * 80
        ),
        targetEntityId: null,
        stateTimer: 1 + Math.random() * 3,
        strafeDir: Math.random() > 0.5 ? 1 : -1,
        aimTelegraphTimer: 0,
        telegraphLine,
        glooWalls: 1,
        medkits: 1,
        healTimer: 0,
        hitFlashTimer: 0,
        muzzleTimer: 0,
        walkPhase: Math.random() * Math.PI * 2,
        lastShotRadarTime: -10,
        skill: 0.35 + (i / Math.max(1, count)) * 0.48,
        crouching: false,
        onGround: !startAir,
      });
    }
  }

  private spawnAirdrop(): void {
    const angle = Math.random() * Math.PI * 2;
    const rad = Math.random() * Math.max(12, this.zoneRadius * 0.65);
    const ax = THREE.MathUtils.clamp(this.zoneCenter.x + Math.cos(angle) * rad, -95, 95);
    const az = THREE.MathUtils.clamp(this.zoneCenter.y + Math.sin(angle) * rad, -95, 95);
    const targetY = this.world.groundHeightAt(ax, az);
    this.airdrop.pos.set(ax, targetY + 62, az);
    this.airdrop.targetY = targetY;
    this.airdrop.landed = false;
    this.airdrop.looted = false;
    this.airdrop.active = true;
    this.airdrop.mesh.position.copy(this.airdrop.pos);
    this.airdrop.mesh.visible = true;
    const chute = this.airdrop.mesh.getObjectByName('chute');
    if (chute) chute.visible = true;
    const flare = this.airdrop.mesh.getObjectByName('flare');
    if (flare) flare.visible = true;
  }

  // --- Player Actions ---
  private getActiveWeapon() {
    const s = this.slots[this.activeSlot];
    return s ? WEAPONS[s.weaponId] : null;
  }

  private cancelHeal(): void {
    this.isHealing = false;
    this.healTimer = 0;
  }

  private startMedkit(): void {
    if (this.isHealing || this.medkits <= 0 || this.playerHp >= PLAYER_MAX_HP) return;
    this.isHealing = true;
    this.healTimer = MEDKIT_TIME;
    this.isReloading = false;
    this.sound.playPickup();
  }

  private startReload(): void {
    const slot = this.slots[this.activeSlot];
    if (!slot || this.isReloading) return;
    const w = WEAPONS[slot.weaponId];
    if (slot.mag >= w.magSize) return;
    if (this.reserveAmmo[w.ammoType] <= 0) return;
    this.cancelHeal();
    this.isReloading = true;
    this.reloadDuration = w.reloadTime;
    this.reloadTimer = w.reloadTime;
    this.sound.playReload();
  }

  private deployGlooWall(): void {
    if (this.glooWalls <= 0) return;
    this.glooWalls--;
    this.glooWallsUsed++;
    this.cancelHeal();

    const forwardX = -Math.sin(this.playerYaw);
    const forwardZ = -Math.cos(this.playerYaw);
    const gx = this.playerPos.x + forwardX * GLOO_DEPLOY_DIST;
    const gz = this.playerPos.z + forwardZ * GLOO_DEPLOY_DIST;
    this.createGlooWall(gx, gz, this.playerYaw);
    this.sound.playGlooDeploy();
    this.spawnBurst(
      new THREE.Vector3(gx, this.world.groundHeightAt(gx, gz) + 1.2, gz),
      0x7dd3fc,
      14,
      6.5
    );
  }

  private createGlooWall(x: number, z: number, yaw: number): void {
    const gy = this.world.groundHeightAt(x, z);
    const mesh = buildGlooWallMesh(this.textures.gloo);
    mesh.position.set(x, gy - 0.1, z);
    mesh.rotation.y = yaw;
    this.scene.add(mesh);

    const id = `gloo_${this.glooCounter++}`;
    const hitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(GLOO_WIDTH, GLOO_HEIGHT, 0.7),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.set(0, GLOO_HEIGHT / 2, 0);
    hitMesh.userData = { glooId: id };
    mesh.add(hitMesh);

    const cos = Math.abs(Math.cos(yaw));
    const sin = Math.abs(Math.sin(yaw));
    const halfX = (GLOO_WIDTH / 2) * cos + 0.35 * sin;
    const halfZ = (GLOO_WIDTH / 2) * sin + 0.35 * cos;
    const collider: BoxCollider = {
      minX: x - halfX,
      maxX: x + halfX,
      minY: gy - 0.5,
      maxY: gy + GLOO_HEIGHT,
      minZ: z - halfZ,
      maxZ: z + halfZ,
    };

    this.world.colliders.push(collider);
    this.world.shootBlockers.push(hitMesh);
    this.glooEntities.push({
      id,
      mesh,
      hitMesh,
      pos: new THREE.Vector3(x, gy, z),
      yaw,
      hp: GLOO_MAX_HP,
      maxHp: GLOO_MAX_HP,
      collider,
      destroyed: false,
    });
  }

  private pickupNearbyWeapon(): void {
    const item = this.nearbyLootEntity;
    if (!item || item.collected || item.kind !== 'weapon' || !item.weaponId) return;
    item.collected = true;
    item.mesh.visible = false;
    const wDef = WEAPONS[item.weaponId];
    // Fill empty slot if any, else swap active slot
    const emptyIdx = this.slots.findIndex((s) => s === null);
    const targetSlot = emptyIdx >= 0 ? emptyIdx : this.activeSlot;
    this.slots[targetSlot] = { weaponId: item.weaponId, mag: wDef.magSize };
    this.reserveAmmo[wDef.ammoType] += wDef.magSize;
    this.activeSlot = targetSlot;
    this.playerRig.setWeapon(item.weaponId);
    this.isReloading = false;
    this.sound.playPickup();
    this.nearbyLoot = null;
    this.nearbyLootEntity = null;
  }

  private tryFirePlayer(): void {
    const slot = this.slots[this.activeSlot];
    if (!slot || this.isReloading || this.fireCooldown > 0) return;
    const w = WEAPONS[slot.weaponId];
    if (slot.mag <= 0) {
      this.startReload();
      return;
    }

    this.cancelHeal();
    slot.mag--;
    this.fireCooldown = 1 / w.fireRate;
    this.muzzleTimer = 0.055;
    this.playerRig.muzzleFlash.visible = true;
    this.sound.playGunshot(w.id, 1.0);
    this.radarBlips.push({
      x: this.playerPos.x,
      z: this.playerPos.z,
      time: this.elapsedTime,
    });

    // Camera recoil & spread feel
    this.recoilKick = Math.min(0.085, this.recoilKick + w.recoilPitch * 0.9);
    this.playerPitch = THREE.MathUtils.clamp(
      this.playerPitch + w.recoilPitch * (this.adsHeld ? 0.52 : 0.72),
      -0.78,
      0.65
    );
    this.camShake = Math.min(0.45, this.camShake + (w.id === 'awm' ? 0.24 : w.id === 'm1014' ? 0.19 : 0.06));
    this.crosshairSpread = Math.min(28, this.crosshairSpread + (w.id === 'm1014' ? 14 : 6.5));

    // Raycast from camera center with gentle tactical aim assist
    _rayOrigin.copy(this.camera.position);
    this.camera.getWorldDirection(_rayDir);

    // Subtle magnetism toward closest visible enemy head/chest inside a tiny cone
    if (w.pellets === 1) {
      let bestDot = this.adsHeld ? 0.9965 : 0.992;
      let assistTarget: THREE.Vector3 | null = null;
      for (const b of this.bots) {
        if (!b.alive) continue;
        _v1.set(b.pos.x, b.pos.y + 1.25, b.pos.z).sub(_rayOrigin);
        const dist = _v1.length();
        if (dist > w.range || dist < 1.5) continue;
        _v1.divideScalar(dist);
        const dot = _v1.dot(_rayDir);
        if (dot > bestDot) {
          bestDot = dot;
          assistTarget = new THREE.Vector3(b.pos.x, b.pos.y + 1.28, b.pos.z);
        }
      }
      if (assistTarget) {
        _v2.copy(assistTarget).sub(_rayOrigin).normalize();
        _rayDir.lerp(_v2, 0.32).normalize();
      }
    }

    // Build hit target list
    const targets: THREE.Object3D[] = [...this.world.shootBlockers];
    for (const b of this.bots) {
      if (!b.alive) continue;
      targets.push(b.rig.headHitMesh, ...b.rig.bodyHitMeshes);
    }

    const muzzlePos = _v4.copy(this.playerRig.muzzleFlash.getWorldPosition(_v3));
    const spread = this.adsHeld ? w.spreadAds : w.spreadHip;

    for (let p = 0; p < w.pellets; p++) {
      _dir.copy(_rayDir);
      _dir.x += (Math.random() - 0.5) * spread * 2;
      _dir.y += (Math.random() - 0.5) * spread * 2;
      _dir.z += (Math.random() - 0.5) * spread * 2;
      _dir.normalize();

      _raycaster.set(_rayOrigin, _dir);
      _raycaster.far = w.range;
      const hits = _raycaster.intersectObjects(targets, false);

      let endPoint = _v1.copy(_rayOrigin).addScaledVector(_dir, w.range).clone();

      for (const hit of hits) {
        // Skip player's own hitboxes or camera-behind hits
        if (hit.distance < 1.6) continue;
        endPoint = hit.point.clone();

        const ud = hit.object.userData;
        if (ud.entityId && ud.entityId.startsWith('bot_')) {
          const bot = this.bots.find((b) => b.id === ud.entityId);
          if (bot && bot.alive) {
            const isHead = Boolean(ud.isHead);
            this.damageBot(bot, w.damage, isHead, w.headshotMult, w.name, 'player', hit.point);
            this.spawnBurst(hit.point, isHead ? 0xff4444 : 0xfbbf24, isHead ? 10 : 6, 4.8);
          }
          break;
        } else if (ud.glooId) {
          this.damageGlooWall(ud.glooId, w.damage * 1.15, hit.point, true);
          this.spawnBurst(hit.point, 0x7dd3fc, 6, 4.2);
          break;
        } else if (ud.barrelId) {
          this.damageBarrel(ud.barrelId, w.damage, 'player');
          this.spawnBurst(hit.point, 0xfbbf24, 5, 4.0);
          break;
        } else {
          // Terrain / wall impact spark
          this.spawnBurst(hit.point, 0xe5e0d5, 4, 3.2);
          break;
        }
      }

      this.spawnTracer(muzzlePos, endPoint, w.tracerSpeed, w.muzzleColor);
    }

    if (slot.mag <= 0 && this.reserveAmmo[w.ammoType] > 0) {
      this.startReload();
    }
  }

  private damageGlooWall(id: string, dmg: number, point: THREE.Vector3, fromPlayer: boolean): void {
    const gw = this.glooEntities.find((g) => g.id === id);
    if (!gw || gw.destroyed) return;
    gw.hp -= dmg;
    if (fromPlayer) {
      this.spawnDamageNumber(point, Math.round(dmg), 'gloo');
    }
    const frac = Math.max(0.2, gw.hp / gw.maxHp);
    gw.mesh.scale.y = 0.78 + frac * 0.22;
    if (gw.hp <= 0) {
      gw.destroyed = true;
      this.scene.remove(gw.mesh);
      const ci = this.world.colliders.indexOf(gw.collider);
      if (ci >= 0) this.world.colliders.splice(ci, 1);
      const si = this.world.shootBlockers.indexOf(gw.hitMesh);
      if (si >= 0) this.world.shootBlockers.splice(si, 1);
      this.spawnBurst(
        new THREE.Vector3(gw.pos.x, gw.pos.y + 1.2, gw.pos.z),
        0xa5f3fc,
        20,
        8.5
      );
      this.sound.playGlooDeploy();
    }
  }

  private damageBarrel(id: string, dmg: number, attacker: string): void {
    const br = this.world.barrels.find((b) => b.id === id);
    if (!br || br.exploded) return;
    br.hp -= dmg;
    if (br.hp <= 0) {
      br.exploded = true;
      br.mesh.visible = false;
      const si = this.world.shootBlockers.indexOf(br.hitMesh);
      if (si >= 0) this.world.shootBlockers.splice(si, 1);

      const distToPlayer = this.playerPos.distanceTo(br.pos);
      this.sound.playExplosion(THREE.MathUtils.clamp(1 - distToPlayer / 110, 0.08, 1));
      this.spawnBurst(
        new THREE.Vector3(br.pos.x, br.pos.y + 1, br.pos.z),
        0xf97316,
        26,
        12
      );
      this.spawnBurst(
        new THREE.Vector3(br.pos.x, br.pos.y + 1.2, br.pos.z),
        0xfef08a,
        14,
        8
      );
      if (distToPlayer < 26) {
        this.camShake = Math.min(0.6, this.camShake + 0.35);
      }

      // Splash damage radius 7.5m
      const rad = 7.5;
      if (this.phase === 'playing' && distToPlayer < rad) {
        const fall = 1 - distToPlayer / rad;
        this.damagePlayer(115 * fall, br.pos, attacker === 'player' ? 'Barrel' : 'Explosion', false);
      }
      for (const b of this.bots) {
        if (!b.alive) continue;
        const d = b.pos.distanceTo(br.pos);
        if (d < rad) {
          this.damageBot(b, 135 * (1 - d / rad), false, 1, 'Barrel', attacker, b.pos.clone().add(new THREE.Vector3(0, 1.2, 0)));
        }
      }
    }
  }

  private damageBot(
    bot: BotEntity,
    baseDmg: number,
    isHead: boolean,
    headMult: number,
    weaponName: string,
    attackerId: string,
    hitPoint: THREE.Vector3
  ): void {
    if (!bot.alive) return;
    let dmg = baseDmg * (isHead ? headMult : 1);
    if (isHead && bot.helmetLevel > 0) {
      dmg *= 1 - HELMET_REDUCTION[bot.helmetLevel] * 0.65;
      bot.helmetDurability -= 18;
      if (bot.helmetDurability <= 0) bot.helmetLevel = 0;
    } else if (!isHead && bot.vestLevel > 0) {
      dmg *= 1 - VEST_REDUCTION[bot.vestLevel] * 0.65;
      bot.vestDurability -= 16;
      if (bot.vestDurability <= 0) bot.vestLevel = 0;
    }

    const finalDmg = Math.max(4, Math.round(dmg));
    bot.hp -= finalDmg;
    bot.hitFlashTimer = 0.11;
    bot.rig.setHitFlash(true);

    // Alert bot to fight back
    if (bot.state !== 'combat' && attackerId === 'player') {
      bot.state = 'combat';
      bot.targetEntityId = 'player';
      bot.aimTelegraphTimer = 0.36;
    }

    if (attackerId === 'player') {
      this.damageDealt += finalDmg;
      this.sound.playHit(isHead);
      this.spawnDamageNumber(hitPoint, finalDmg, isHead ? 'head' : 'body');
      this.hitMarkerKind = bot.hp <= 0 ? 'kill' : isHead ? 'head' : 'body';
      this.hitMarkerTimer = isHead || bot.hp <= 0 ? 0.24 : 0.14;
      if (isHead && !this.isSoftwareGl) {
        this.hitstopTimer = 0.032;
      }
    }

    if (bot.hp <= 0) {
      bot.alive = false;
      bot.telegraphLine.visible = false;
      bot.rig.root.visible = false;
      this.spawnBurst(
        new THREE.Vector3(bot.pos.x, bot.pos.y + 1, bot.pos.z),
        0xf97316,
        16,
        6.5
      );
      // Drop loot crate contents!
      this.spawnLootItem('medkit', bot.pos.clone().add(new THREE.Vector3(0.6, 0, 0)));
      this.spawnLootItem('gloowall', bot.pos.clone().add(new THREE.Vector3(-0.6, 0, 0.4)));
      if (Math.random() > 0.45) {
        this.spawnLootItem('weapon', bot.pos, bot.weaponId);
      }

      const killerName =
        attackerId === 'player'
          ? 'YOU'
          : this.bots.find((b) => b.id === attackerId)?.name ?? attackerId;

      this.pushKillFeed(killerName, bot.name, weaponName, isHead, attackerId === 'player');

      if (attackerId === 'player') {
        this.kills++;
        if (isHead) this.headshots++;
        this.sound.playKill();
        this.killBannerText = isHead ? 'HEADSHOT!' : 'ELIMINATED';
        this.killBannerSub = `${bot.name} · ${this.kills} ${this.kills === 1 ? 'KILL' : 'KILLS'}`;
        this.killBannerTimer = 2.0;
        if (!this.isSoftwareGl) this.hitstopTimer = 0.048;
      }

      this.checkVictory();
    } else if (bot.hp < 58 && bot.glooWalls > 0 && Math.random() < 0.45) {
      // Smart bot deploys its own Gloo Wall when hurt!
      bot.glooWalls--;
      const dirToPlayer = _v1.copy(this.playerPos).sub(bot.pos).normalize();
      this.createGlooWall(
        bot.pos.x + dirToPlayer.x * 3.2,
        bot.pos.z + dirToPlayer.z * 3.2,
        Math.atan2(-dirToPlayer.x, -dirToPlayer.z)
      );
      bot.state = 'retreat';
      bot.stateTimer = 2.4;
    }
  }

  private damagePlayer(
    baseDmg: number,
    sourcePos: THREE.Vector3 | null,
    attackerName: string,
    isZone = false
  ): void {
    if (this.phase !== 'playing') return;
    let dmg = baseDmg;
    if (!isZone && this.playerVestLv > 0) {
      dmg *= 1 - VEST_REDUCTION[this.playerVestLv] * 0.72;
      this.playerVestDur = Math.max(0, this.playerVestDur - baseDmg * 0.65);
      if (this.playerVestDur <= 0) {
        this.playerVestLv = 0;
        this.playerRig.setArmor(0, this.playerHelmetLv);
      }
    }
    this.playerHp = Math.max(0, this.playerHp - dmg);
    if (!isZone) {
      this.damageFlash = Math.min(1, this.damageFlash + 0.65);
      this.camShake = Math.min(0.45, this.camShake + 0.16);
      this.sound.playHurt();
      this.hitFlashTimer = 0.12;
      this.playerRig.setHitFlash(true);
      if (sourcePos) {
        const dx = sourcePos.x - this.playerPos.x;
        const dz = sourcePos.z - this.playerPos.z;
        const worldAng = Math.atan2(-dx, -dz);
        this.damageDirection = worldAng - this.playerYaw;
      }
    }

    if (this.playerHp <= 0) {
      this.finishMatch(false, attackerName);
    }
  }

  private pushKillFeed(
    killer: string,
    victim: string,
    weapon: string,
    headshot: boolean,
    isPlayerInvolved: boolean
  ): void {
    this.killFeed.unshift({
      id: this.nextUiId++,
      killer,
      victim,
      weapon,
      headshot,
      isPlayerInvolved,
      createdAt: this.elapsedTime,
    });
    if (this.killFeed.length > 4) this.killFeed.pop();
  }

  private spawnDamageNumber(
    worldPos: THREE.Vector3,
    value: number,
    kind: 'body' | 'head' | 'gloo' | 'heal'
  ): void {
    _proj.copy(worldPos).project(this.camera);
    if (_proj.z > 1) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const sx = (_proj.x * 0.5 + 0.5) * w + (Math.random() - 0.5) * 18;
    const sy = (-_proj.y * 0.5 + 0.5) * h - 10;
    this.damageNumbers.push({
      id: this.nextUiId++,
      value,
      x: sx,
      y: sy,
      kind,
      createdAt: this.elapsedTime,
    });
    if (this.damageNumbers.length > 12) this.damageNumbers.shift();
  }

  private checkVictory(): void {
    if (this.phase !== 'playing' && this.phase !== 'parachute') return;
    const aliveBots = this.bots.filter((b) => b.alive).length;
    if (aliveBots === 0) {
      this.finishMatch(true, '');
    }
  }

  private finishMatch(won: boolean, killerName: string): void {
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.sound.setPlaneHum(false);
    const aliveBots = this.bots.filter((b) => b.alive).length;
    const total = MODE_PLAYER_COUNTS[this.mode];
    const placement = won ? 1 : aliveBots + 1;

    this.lastStats = {
      kills: this.kills,
      headshots: this.headshots,
      damage: Math.round(this.damageDealt),
      placement,
      totalPlayers: total,
      survivalTime: Math.round(this.survivalTime),
      glooWallsUsed: this.glooWallsUsed,
      mode: this.mode,
    };

    this.career = {
      booyahs: this.career.booyahs + (won ? 1 : 0),
      matches: this.career.matches + 1,
      totalKills: this.career.totalKills + this.kills,
      bestKills: Math.max(this.career.bestKills, this.kills),
    };
    saveCareer(this.career);

    if (won) {
      this.phase = 'victory';
      this.sound.playBooyah();
    } else {
      this.phase = 'gameover';
      if (killerName) {
        this.pushKillFeed(killerName, 'YOU', 'Eliminated', false, true);
      }
    }
    this.emitHud();
  }

  // --- FX Pools ---
  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, speed: number, color: number): void {
    const t = this.tracers.find((tr) => !tr.active);
    if (!t) return;
    t.active = true;
    t.pos.copy(start);
    t.end.copy(end);
    const dist = start.distanceTo(end);
    t.vel.copy(end).sub(start).normalize().multiplyScalar(speed);
    t.maxLife = Math.min(0.28, Math.max(0.06, dist / speed));
    t.life = t.maxLife;
    (t.line.material as THREE.LineBasicMaterial).color.setHex(color);
    t.line.visible = true;
    const attr = t.line.geometry.attributes.position as THREE.BufferAttribute;
    attr.setXYZ(0, start.x, start.y, start.z);
    attr.setXYZ(1, end.x, end.y, end.z);
    attr.needsUpdate = true;
  }

  private spawnBurst(pos: THREE.Vector3, color: number, count: number, speed: number): void {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      p.active = true;
      p.mesh.visible = true;
      p.mesh.position.copy(pos);
      (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
      p.vel.set(
        (Math.random() - 0.5) * speed * 2,
        Math.random() * speed * 1.15 + 1.2,
        (Math.random() - 0.5) * speed * 2
      );
      p.scale0 = 0.65 + Math.random() * 1.15;
      p.maxLife = 0.28 + Math.random() * 0.34;
      p.life = p.maxLife;
      p.gravity = 16;
      spawned++;
      if (spawned >= count) break;
    }
  }

  // --- Collision Helper ---
  private resolveHorizontalCollisions(pos: THREE.Vector3, radius: number, height: number): void {
    // Clamp inside island coastal boundary
    const maxR = 114;
    const r = Math.hypot(pos.x, pos.z);
    if (r > maxR) {
      pos.x = (pos.x / r) * maxR;
      pos.z = (pos.z / r) * maxR;
    }

    for (const c of this.world.colliders) {
      if (pos.y + height <= c.minY || pos.y >= c.maxY - 0.15) continue;
      const closestX = THREE.MathUtils.clamp(pos.x, c.minX, c.maxX);
      const closestZ = THREE.MathUtils.clamp(pos.z, c.minZ, c.maxZ);
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
          // Inside box edge fallback
          const dl = Math.abs(pos.x - c.minX);
          const dr = Math.abs(c.maxX - pos.x);
          const dt = Math.abs(pos.z - c.minZ);
          const db = Math.abs(c.maxZ - pos.z);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) pos.x = c.minX - radius;
          else if (m === dr) pos.x = c.maxX + radius;
          else if (m === dt) pos.z = c.minZ - radius;
          else pos.z = c.maxZ + radius;
        }
      }
    }
  }

  // --- Main Simulation Tick ---
  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(this.tick, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.renderer.render(this.scene, this.camera);
      this.scheduleNextFrame();
      return;
    }

    this.elapsedTime += dt;

    // Gentle ocean shimmer
    this.textures.water.offset.x = (this.elapsedTime * 0.018) % 1;
    this.textures.water.offset.y = (this.elapsedTime * 0.012) % 1;

    if (this.phase === 'title') {
      this.updateTitleCamera(dt);
    } else if (this.phase === 'drop') {
      this.updateDropPhase(dt);
      this.updateBots(dt);
    } else if (this.phase === 'parachute') {
      this.survivalTime += dt;
      this.updateParachutePhase(dt);
      this.updateBots(dt);
      this.updateLootBob(dt);
      this.updateZone(dt);
    } else if (this.phase === 'playing') {
      this.survivalTime += dt;
      this.updatePlayer(dt);
      this.updateBots(dt);
      this.updateLootAndAirdrop(dt);
      this.updateZone(dt);
      this.updateCamera(dt);
    }

    this.updateFX(dt);
    this.updateKeyLightFollow();

    if (this.phase === 'playing' || this.phase === 'parachute' || this.phase === 'drop') {
      this.renderMinimap();
    }

    this.renderer.render(this.scene, this.camera);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.065) {
      this.hudTimer = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  };

  private updateKeyLightFollow(): void {
    const cx = this.phase === 'title' ? 0 : this.playerPos.x;
    const cz = this.phase === 'title' ? 4 : this.playerPos.z;
    this.keyLight.target.position.set(cx, 2, cz);
    this.keyLight.position.set(cx + 58, 82, cz - 46);
  }

  private updateTitleCamera(dt: number): void {
    this.zoneWallMesh.visible = false;
    const a = this.elapsedTime * 0.14;
    const hy = this.world.groundHeightAt(0, 12);
    this.playerRig.root.position.set(0, hy, 12);
    this.playerRig.root.rotation.y = Math.sin(this.elapsedTime * 0.4) * 0.18 + 0.25;
    // Slight idle breathing pose
    this.playerRig.rightArm.rotation.x = 0.72 + Math.sin(this.elapsedTime * 1.4) * 0.03;
    this.playerRig.leftArm.rotation.x = 0.48;
    this.playerRig.leftLeg.rotation.x = 0;
    this.playerRig.rightLeg.rotation.x = 0;

    // Dramatic sweeping view placing hero on the right-center while left side stays calm for title lockup
    const camX = Math.sin(a) * 14 + 4.5;
    const camZ = 12 + Math.cos(a) * 11 + 2;
    this.currentCamPos.set(camX, hy + 4.2 + Math.sin(a * 1.5) * 0.6, camZ);
    this.currentCamLook.set(-1.5, hy + 2.4, 2);
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentCamLook);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 4, dt);
    this.camera.updateProjectionMatrix();

    this.updateLootBob(dt);
  }

  private updateDropPhase(dt: number): void {
    this.zoneWallMesh.visible = true;
    this.planeProgress += dt * 0.085;
    if (this.planeProgress >= 0.92) {
      this.ejectFromPlane();
      return;
    }
    this.planeMesh.position.lerpVectors(this.planeStart, this.planeEnd, this.planeProgress);
    this.planeMesh.lookAt(this.planeEnd);
    this.playerPos.copy(this.planeMesh.position);

    // Chase camera angled nicely below & behind the transport plane
    _v1.set(0, 14, 34).applyAxisAngle(_yAxis, this.playerYaw);
    _v2.copy(this.planeMesh.position).add(_v1);
    this.currentCamPos.lerp(_v2, 1 - Math.exp(-6 * dt));
    this.currentCamLook.lerp(this.planeMesh.position, 1 - Math.exp(-8 * dt));
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentCamLook);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 64, 4, dt);
    this.camera.updateProjectionMatrix();
  }

  private updateParachutePhase(dt: number): void {
    // Steer gently in air toward chosen landmark
    let mx = this.mobileMoveX;
    let mz = this.mobileMoveY;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) mz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) mz += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
    const len = Math.hypot(mx, mz);
    if (len > 0) {
      mx /= len;
      mz /= len;
    }

    const glideSpeed = 19.5;
    _v1.set(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    _right.set(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));
    const moveX = (-_v1.x * mz + _right.x * mx) * glideSpeed;
    const moveZ = (-_v1.z * mz + _right.z * mx) * glideSpeed;

    this.playerPos.x = THREE.MathUtils.clamp(this.playerPos.x + moveX * dt, -108, 108);
    this.playerPos.z = THREE.MathUtils.clamp(this.playerPos.z + moveZ * dt, -108, 108);
    const groundY = Math.max(WATER_LEVEL + 0.1, this.world.groundHeightAt(this.playerPos.x, this.playerPos.z));
    const fallRate = this.playerPos.y - groundY > 24 ? 14.5 : 8.5;
    this.playerPos.y -= fallRate * dt;

    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.bodyPivot.rotation.x = THREE.MathUtils.damp(
      this.playerRig.bodyPivot.rotation.x,
      len > 0 ? 0.28 : 0.08,
      6,
      dt
    );

    if (this.playerPos.y <= groundY + 0.2) {
      this.playerPos.y = groundY;
      this.playerVel.y = 0;
      this.playerOnGround = true;
      this.playerRig.parachuteGroup.visible = false;
      this.playerRig.bodyPivot.rotation.x = 0;
      this.phase = 'playing';
      this.sound.playFootstep();
      this.spawnBurst(this.playerPos.clone(), 0xd8c9a8, 10, 4.5);
    }

    this.updateCamera(dt);
  }

  private updatePlayer(dt: number): void {
    // Decrement timers
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.9);
    this.camShake = Math.max(0, this.camShake - dt * 1.6);
    this.recoilKick = THREE.MathUtils.damp(this.recoilKick, 0, 12, dt);
    this.crosshairSpread = THREE.MathUtils.damp(this.crosshairSpread, this.adsHeld ? 0 : 4, 12, dt);

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) this.playerRig.muzzleFlash.visible = false;
    }
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      if (this.hitFlashTimer <= 0) this.playerRig.setHitFlash(false);
    }
    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer -= dt;
      if (this.hitMarkerTimer <= 0) this.hitMarkerKind = 'none';
    }
    if (this.killBannerTimer > 0) {
      this.killBannerTimer -= dt;
      if (this.killBannerTimer <= 0) {
        this.killBannerText = null;
        this.killBannerSub = null;
      }
    }

    // Continuous EP -> HP conversion (iconic Free Fire mechanic!)
    if (this.playerEp > 0 && this.playerHp < PLAYER_MAX_HP) {
      const conv = Math.min(this.playerEp, 3.2 * dt, PLAYER_MAX_HP - this.playerHp);
      this.playerEp -= conv;
      this.playerHp += conv;
    }

    // Reload timer
    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const slot = this.slots[this.activeSlot];
        if (slot) {
          const w = WEAPONS[slot.weaponId];
          const needed = w.magSize - slot.mag;
          const take = Math.min(needed, this.reserveAmmo[w.ammoType]);
          slot.mag += take;
          this.reserveAmmo[w.ammoType] -= take;
        }
        this.isReloading = false;
      }
    }

    // Medkit healing progress
    if (this.isHealing) {
      this.healTimer -= dt;
      if (this.healTimer <= 0) {
        this.isHealing = false;
        this.medkits = Math.max(0, this.medkits - 1);
        const healed = Math.min(MEDKIT_HEAL, PLAYER_MAX_HP - this.playerHp);
        this.playerHp += healed;
        this.sound.playHealDone();
        this.spawnDamageNumber(
          this.playerPos.clone().add(new THREE.Vector3(0, 1.9, 0)),
          Math.round(healed),
          'heal'
        );
      }
    }

    // Automatic firing when holding LMB
    const activeW = this.getActiveWeapon();
    if (this.fireHeld && activeW?.auto && !this.isReloading && this.fireCooldown <= 0) {
      this.tryFirePlayer();
    }

    // Horizontal movement input
    let ix = this.mobileMoveX;
    let iz = this.mobileMoveY;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iz += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
    const moving = Math.hypot(ix, iz) > 0.05;
    if (moving) {
      const m = Math.hypot(ix, iz);
      ix /= m;
      iz /= m;
    }

    const sprinting =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) &&
      moving &&
      !this.adsHeld &&
      !this.isHealing &&
      iz < 0;
    if (sprinting) this.crouchToggled = false;

    const speed = this.isHealing
      ? 2.2
      : sprinting
        ? SPRINT_SPEED
        : this.crouchToggled
          ? CROUCH_SPEED
          : this.adsHeld
            ? WALK_SPEED * 0.65
            : WALK_SPEED;

    _v1.set(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    _right.set(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));
    this.playerVel.x = (-_v1.x * iz + _right.x * ix) * speed;
    this.playerVel.z = (-_v1.z * iz + _right.z * ix) * speed;

    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.z += this.playerVel.z * dt;
    const curHeight = this.crouchToggled ? PLAYER_CROUCH_HEIGHT : PLAYER_HEIGHT;
    this.resolveHorizontalCollisions(this.playerPos, PLAYER_RADIUS, curHeight);

    // Gravity & ground snap
    this.playerVel.y -= GRAVITY * dt;
    this.playerPos.y += this.playerVel.y * dt;
    const groundY = Math.max(WATER_LEVEL + 0.05, this.world.groundHeightAt(this.playerPos.x, this.playerPos.z));
    if (this.playerPos.y <= groundY) {
      this.playerPos.y = groundY;
      this.playerVel.y = 0;
      this.playerOnGround = true;
    }

    // Footstep sound cadence
    if (moving && this.playerOnGround) {
      this.walkPhase += dt * (sprinting ? 14 : 9.5);
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = sprinting ? 0.28 : 0.42;
        this.sound.playFootstep();
      }
    } else {
      this.walkPhase = THREE.MathUtils.damp(this.walkPhase, 0, 10, dt);
    }

    // Animate player rig
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    const swing = moving && this.playerOnGround ? Math.sin(this.walkPhase) * (sprinting ? 0.72 : 0.48) : 0;
    this.playerRig.leftLeg.rotation.x = swing;
    this.playerRig.rightLeg.rotation.x = -swing;
    this.playerRig.bodyPivot.position.y = THREE.MathUtils.damp(
      this.playerRig.bodyPivot.position.y,
      this.crouchToggled ? -0.34 : 0,
      12,
      dt
    );
    // Aim weapon arm forward & slightly pitched
    this.playerRig.rightArm.rotation.x = 1.48 + this.playerPitch * 0.5 + this.recoilKick * 2.2;
    this.playerRig.leftArm.rotation.x = 1.1;
  }

  private updateCamera(dt: number): void {
    const activeW = this.getActiveWeapon();
    const isSniperAds = this.adsHeld && activeW?.id === 'awm';

    const targetFov =
      this.phase === 'parachute'
        ? 68
        : this.adsHeld && activeW
          ? activeW.adsFov
          : 58;
    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 12, dt);
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();

    // Third-person over-the-right-shoulder offset
    const camDist =
      this.phase === 'parachute'
        ? 9.2
        : isSniperAds
          ? 0.0
          : this.adsHeld
            ? 2.45
            : 5.1;
    const shoulderOffset = isSniperAds ? 0 : this.adsHeld ? 0.58 : 0.88;
    const headHeight = this.crouchToggled ? 1.18 : 1.62;

    // Hide local rig body only when zoomed into sniper scope
    this.playerRig.root.visible = !isSniperAds;

    const pivot = _v1.set(
      this.playerPos.x + Math.cos(this.playerYaw) * shoulderOffset,
      this.playerPos.y + headHeight,
      this.playerPos.z - Math.sin(this.playerYaw) * shoulderOffset
    );

    const cosP = Math.cos(this.playerPitch);
    const sinP = Math.sin(this.playerPitch);
    const backDir = _v2.set(
      Math.sin(this.playerYaw) * cosP,
      -sinP,
      Math.cos(this.playerYaw) * cosP
    );

    let finalDist = camDist;
    if (camDist > 0.4) {
      // Camera collision pull-in against buildings & terrain so we never clip through walls
      _raycaster.set(pivot, backDir);
      _raycaster.far = camDist + 0.35;
      const hits = _raycaster.intersectObjects(this.world.shootBlockers, false);
      if (hits.length > 0) {
        finalDist = Math.max(0.85, hits[0].distance - 0.35);
      }
    }

    const desiredPos = _v3.copy(pivot).addScaledVector(backDir, finalDist);
    const floorHere = this.world.groundHeightAt(desiredPos.x, desiredPos.z) + 0.55;
    if (desiredPos.y < floorHere) desiredPos.y = floorHere;

    // Subtle decaying screen shake
    if (this.camShake > 0.001) {
      desiredPos.x += (Math.random() - 0.5) * this.camShake * 0.45;
      desiredPos.y += (Math.random() - 0.5) * this.camShake * 0.45;
    }

    this.currentCamPos.lerp(desiredPos, 1 - Math.exp(-18 * dt));
    const lookTarget = _v4
      .copy(pivot)
      .addScaledVector(backDir, -48);
    this.currentCamLook.lerp(lookTarget, 1 - Math.exp(-24 * dt));

    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentCamLook);
  }

  private updateLootBob(dt: number): void {
    for (const item of this.lootItems) {
      if (item.collected) continue;
      const bob = item.mesh.getObjectByName('bobItem');
      if (bob && item.kind !== 'mushroom') {
        bob.rotation.y += dt * 1.4;
        bob.position.y = Math.sin(this.elapsedTime * 2.4 + item.phaseOffset) * 0.09;
      }
    }
  }

  private updateLootAndAirdrop(dt: number): void {
    this.updateLootBob(dt);

    // Check nearby loot for auto-pickup or weapon swap prompt
    this.nearbyLoot = null;
    this.nearbyLootEntity = null;
    let bestPromptDist = 2.6;

    for (const item of this.lootItems) {
      if (item.collected) continue;
      const d = Math.hypot(item.pos.x - this.playerPos.x, item.pos.z - this.playerPos.z);
      if (d > 2.6 || Math.abs(item.pos.y - this.playerPos.y) > 2.6) continue;

      if (item.kind === 'ammo' && item.ammoType) {
        item.collected = true;
        item.mesh.visible = false;
        this.reserveAmmo[item.ammoType] += item.amount;
        this.sound.playPickup();
      } else if (item.kind === 'medkit' && this.medkits < 6) {
        item.collected = true;
        item.mesh.visible = false;
        this.medkits++;
        this.sound.playPickup();
      } else if (item.kind === 'gloowall' && this.glooWalls < 8) {
        item.collected = true;
        item.mesh.visible = false;
        this.glooWalls++;
        this.sound.playPickup();
      } else if (item.kind === 'mushroom' && this.playerEp < PLAYER_MAX_EP) {
        item.collected = true;
        item.mesh.visible = false;
        this.playerEp = Math.min(PLAYER_MAX_EP, this.playerEp + item.amount);
        this.sound.playHealDone();
      } else if (item.kind === 'vest' && item.level > this.playerVestLv) {
        item.collected = true;
        item.mesh.visible = false;
        this.playerVestLv = item.level;
        this.playerVestDur = item.level * 65 + 40;
        this.playerRig.setArmor(this.playerVestLv, this.playerHelmetLv);
        this.sound.playPickup();
      } else if (item.kind === 'helmet' && item.level > this.playerHelmetLv) {
        item.collected = true;
        item.mesh.visible = false;
        this.playerHelmetLv = item.level;
        this.playerHelmetDur = item.level * 55 + 30;
        this.playerRig.setArmor(this.playerVestLv, this.playerHelmetLv);
        this.sound.playPickup();
      } else if (item.kind === 'weapon' && item.weaponId) {
        // Auto-equip if there's an empty slot
        const emptyIdx = this.slots.findIndex((s) => s === null);
        if (emptyIdx >= 0) {
          item.collected = true;
          item.mesh.visible = false;
          const wd = WEAPONS[item.weaponId];
          this.slots[emptyIdx] = { weaponId: item.weaponId, mag: wd.magSize };
          this.reserveAmmo[wd.ammoType] += wd.magSize;
          this.sound.playPickup();
        } else if (d < bestPromptDist) {
          bestPromptDist = d;
          const wd = WEAPONS[item.weaponId];
          this.nearbyLootEntity = item;
          this.nearbyLoot = {
            id: item.id,
            label: wd.name,
            detail: `${wd.category} · ${AMMO_LABELS[wd.ammoType]}`,
            kind: 'weapon',
          };
        }
      }
    }

    // Periodic Airdrop supply drop
    if (!this.airdrop.active) {
      this.airdropSpawnTimer -= dt;
      if (this.airdropSpawnTimer <= 0 && this.zoneRadius > 20) {
        this.spawnAirdrop();
        this.airdropSpawnTimer = this.mode === 'blitz' ? 32 : 48;
      }
    } else if (!this.airdrop.landed) {
      this.airdrop.pos.y -= 9.5 * dt;
      if (this.airdrop.pos.y <= this.airdrop.targetY) {
        this.airdrop.pos.y = this.airdrop.targetY;
        this.airdrop.landed = true;
        const chute = this.airdrop.mesh.getObjectByName('chute');
        if (chute) chute.visible = false;
        this.spawnBurst(this.airdrop.pos.clone(), 0xd4c4a2, 14, 5.5);
      }
      this.airdrop.mesh.position.copy(this.airdrop.pos);
    } else if (!this.airdrop.looted) {
      const ad = Math.hypot(
        this.airdrop.pos.x - this.playerPos.x,
        this.airdrop.pos.z - this.playerPos.z
      );
      if (ad < 3.4) {
        this.airdrop.looted = true;
        const flare = this.airdrop.mesh.getObjectByName('flare');
        if (flare) flare.visible = false;
        // Legendary Airdrop reward: AWM + Lv3 armor + Medkits + Gloo Walls!
        this.playerVestLv = 3;
        this.playerVestDur = 235;
        this.playerHelmetLv = 3;
        this.playerHelmetDur = 195;
        this.playerRig.setArmor(3, 3);
        this.medkits = Math.min(8, this.medkits + 2);
        this.glooWalls = Math.min(10, this.glooWalls + 3);
        this.reserveAmmo.sr += 15;
        this.reserveAmmo.ar += 60;
        const awmSlot = this.slots.findIndex((s) => s === null);
        const slotIdx = awmSlot >= 0 ? awmSlot : this.activeSlot;
        this.slots[slotIdx] = { weaponId: 'awm', mag: WEAPONS.awm.magSize };
        this.activeSlot = slotIdx;
        this.playerRig.setWeapon('awm');
        this.sound.playHealDone();
        this.killBannerText = 'AIRDROP LOOTED';
        this.killBannerSub = 'AWM · Lv.3 Armor · +3 Gloo Walls';
        this.killBannerTimer = 2.4;
      }
    }
  }

  private updateZone(dt: number): void {
    const phases = ZONE_PHASES[this.mode];
    const currentDef = phases[Math.min(this.zonePhase, phases.length - 1)];

    this.zoneTimer -= dt;
    if (this.zoneState === 'waiting') {
      if (this.zoneTimer <= 0) {
        this.zoneState = 'shrinking';
        this.zoneTimer = currentDef.shrinkTime;
        this.startZoneCenter.copy(this.zoneCenter);
        this.startZoneRadius = this.zoneRadius;
      }
    } else {
      const progress = THREE.MathUtils.clamp(
        1 - this.zoneTimer / currentDef.shrinkTime,
        0,
        1
      );
      this.zoneRadius = THREE.MathUtils.lerp(
        this.startZoneRadius,
        this.nextZoneRadius,
        progress
      );
      this.zoneCenter.lerpVectors(
        this.startZoneCenter,
        this.nextZoneCenter,
        progress
      );
      if (this.zoneTimer <= 0) {
        this.zonePhase++;
        const nextDef = phases[Math.min(this.zonePhase, phases.length - 1)];
        this.zoneState = 'waiting';
        this.zoneTimer = nextDef.waitTime;
        const offAngle = Math.random() * Math.PI * 2;
        const maxShift = Math.max(0, (this.zoneRadius - nextDef.targetRadius) * 0.45);
        this.nextZoneCenter.set(
          THREE.MathUtils.clamp(this.zoneCenter.x + Math.cos(offAngle) * maxShift, -60, 60),
          THREE.MathUtils.clamp(this.zoneCenter.y + Math.sin(offAngle) * maxShift, -60, 60)
        );
        this.nextZoneRadius = nextDef.targetRadius;
      }
    }

    this.updateZoneWall();

    // Outside blue zone damage
    if (this.phase === 'playing') {
      const dist = Math.hypot(
        this.playerPos.x - this.zoneCenter.x,
        this.playerPos.z - this.zoneCenter.y
      );
      if (dist > this.zoneRadius) {
        this.damagePlayer(currentDef.damagePerSec * dt, null, 'Blue Zone', true);
      }
    }
  }

  private updateZoneWall(): void {
    this.zoneWallMesh.visible = this.zoneRadius > 0.5;
    this.zoneWallMesh.position.set(this.zoneCenter.x, 32, this.zoneCenter.y);
    this.zoneWallMesh.scale.set(
      Math.max(0.1, this.zoneRadius),
      1,
      Math.max(0.1, this.zoneRadius)
    );
  }

  private updateBots(dt: number): void {
    const phases = ZONE_PHASES[this.mode];
    const zoneDmg = phases[Math.min(this.zonePhase, phases.length - 1)].damagePerSec;

    for (const bot of this.bots) {
      if (!bot.alive) continue;

      if (bot.hitFlashTimer > 0) {
        bot.hitFlashTimer -= dt;
        if (bot.hitFlashTimer <= 0) bot.rig.setHitFlash(false);
      }
      if (bot.muzzleTimer > 0) {
        bot.muzzleTimer -= dt;
        if (bot.muzzleTimer <= 0) bot.rig.muzzleFlash.visible = false;
      }

      // Zone damage for bots too (feels authentic!)
      const zDist = Math.hypot(bot.pos.x - this.zoneCenter.x, bot.pos.z - this.zoneCenter.y);
      if (zDist > this.zoneRadius && bot.state !== 'drop') {
        bot.hp -= zoneDmg * dt * 0.72;
        if (bot.hp <= 0) {
          this.damageBot(bot, 999, false, 1, 'Blue Zone', 'Blue Zone', bot.pos);
          continue;
        }
      }

      // Skydiving bots
      if (bot.state === 'drop') {
        bot.pos.y -= 9.5 * dt;
        const gy = this.world.groundHeightAt(bot.pos.x, bot.pos.z);
        if (bot.pos.y <= gy) {
          bot.pos.y = gy;
          bot.onGround = true;
          bot.rig.parachuteGroup.visible = false;
          bot.state = 'roam';
        }
        bot.rig.root.position.copy(bot.pos);
        continue;
      }

      bot.fireCooldown = Math.max(0, bot.fireCooldown - dt);
      bot.stateTimer -= dt;

      // Retreating to heal
      if (bot.state === 'retreat') {
        if (bot.medkits > 0 && bot.hp < 140) {
          bot.healTimer += dt;
          if (bot.healTimer > 2.2) {
            bot.healTimer = 0;
            bot.medkits--;
            bot.hp = Math.min(200, bot.hp + 70);
            bot.state = 'roam';
          }
        } else {
          bot.state = 'roam';
        }
        bot.telegraphLine.visible = false;
        bot.rig.root.position.copy(bot.pos);
        continue;
      }

      // Find nearest visible enemy (player or another bot)
      let nearestId: string | null = null;
      let nearestPos: THREE.Vector3 | null = null;
      let nearestDist = 56;

      if (this.phase === 'playing') {
        const dp = bot.pos.distanceTo(this.playerPos);
        if (dp < nearestDist) {
          nearestDist = dp;
          nearestId = 'player';
          nearestPos = this.playerPos;
        }
      }
      for (const other of this.bots) {
        if (!other.alive || other.id === bot.id || other.state === 'drop') continue;
        const d = bot.pos.distanceTo(other.pos);
        if (d < nearestDist) {
          nearestDist = d;
          nearestId = other.id;
          nearestPos = other.pos;
        }
      }

      if (nearestId && nearestPos && (this.phase === 'playing' || nearestId !== 'player')) {
        // Check line of sight cheaply
        _v1.set(bot.pos.x, bot.pos.y + 1.45, bot.pos.z);
        _v2.set(nearestPos.x, nearestPos.y + 1.25, nearestPos.z).sub(_v1);
        const dist = _v2.length();
        _v2.divideScalar(Math.max(0.001, dist));
        _raycaster.set(_v1, _v2);
        _raycaster.far = dist - 0.5;
        const blocked = _raycaster.intersectObjects(this.world.shootBlockers, false).length > 0;

        if (!blocked) {
          if (bot.state !== 'combat' || bot.targetEntityId !== nearestId) {
            bot.aimTelegraphTimer = 0.42; // visible telegraph glint before first shot!
          }
          bot.state = 'combat';
          bot.targetEntityId = nearestId;
        } else {
          bot.telegraphLine.visible = false;
          if (bot.stateTimer <= 0) {
            bot.state = 'roam';
            bot.targetEntityId = null;
          }
        }
      } else {
        bot.state = 'roam';
        bot.targetEntityId = null;
        bot.telegraphLine.visible = false;
      }

      if (bot.state === 'combat' && nearestPos) {
        const dx = nearestPos.x - bot.pos.x;
        const dz = nearestPos.z - bot.pos.z;
        const desiredYaw = Math.atan2(-dx, -dz);
        bot.yaw = THREE.MathUtils.damp(bot.yaw, desiredYaw, 8, dt);

        // Strafe & keep optimal engagement range
        if (bot.stateTimer <= 0) {
          bot.strafeDir = Math.random() > 0.5 ? 1 : -1;
          bot.stateTimer = 1.2 + Math.random() * 1.4;
        }
        const preferredDist = bot.weaponId === 'm1014' ? 12 : bot.weaponId === 'awm' ? 38 : 22;
        const moveSign = nearestDist > preferredDist + 4 ? 1 : nearestDist < preferredDist - 4 ? -0.6 : 0;
        const spd = 4.4;
        const fx = -Math.sin(bot.yaw);
        const fz = -Math.cos(bot.yaw);
        const rx = Math.cos(bot.yaw);
        const rz = -Math.sin(bot.yaw);
        bot.pos.x += (fx * moveSign + rx * bot.strafeDir * 0.72) * spd * dt;
        bot.pos.z += (fz * moveSign + rz * bot.strafeDir * 0.72) * spd * dt;
        bot.walkPhase += dt * 9;

        // Visible telegraph aim line for player fairness
        if (bot.aimTelegraphTimer > 0) {
          bot.aimTelegraphTimer -= dt;
          if (bot.targetEntityId === 'player') {
            bot.telegraphLine.visible = true;
            const attr = bot.telegraphLine.geometry.attributes.position as THREE.BufferAttribute;
            attr.setXYZ(0, bot.pos.x, bot.pos.y + 1.45, bot.pos.z);
            attr.setXYZ(1, nearestPos.x, nearestPos.y + 1.25, nearestPos.z);
            attr.needsUpdate = true;
          }
        } else {
          bot.telegraphLine.visible = false;
          if (bot.fireCooldown <= 0) {
            this.fireBotWeapon(bot, nearestPos, nearestId!);
          }
        }
      } else {
        // Roam inward toward safe zone center
        bot.telegraphLine.visible = false;
        if (bot.stateTimer <= 0 || zDist > this.zoneRadius * 0.85) {
          const ang = Math.random() * Math.PI * 2;
          const r = Math.random() * Math.max(10, this.zoneRadius * 0.65);
          bot.targetPos.set(
            this.zoneCenter.x + Math.cos(ang) * r,
            0,
            this.zoneCenter.y + Math.sin(ang) * r
          );
          bot.stateTimer = 3.5 + Math.random() * 4;
        }
        const dx = bot.targetPos.x - bot.pos.x;
        const dz = bot.targetPos.z - bot.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 2.2) {
          bot.yaw = Math.atan2(-dx, -dz);
          const roamSpeed = zDist > this.zoneRadius * 0.9 ? 6.8 : 4.2;
          bot.pos.x += (dx / d) * roamSpeed * dt;
          bot.pos.z += (dz / d) * roamSpeed * dt;
          bot.walkPhase += dt * 7.5;
        }
      }

      this.resolveHorizontalCollisions(bot.pos, PLAYER_RADIUS, PLAYER_HEIGHT);
      bot.pos.y = Math.max(WATER_LEVEL + 0.05, this.world.groundHeightAt(bot.pos.x, bot.pos.z));
      bot.rig.root.position.copy(bot.pos);
      bot.rig.root.rotation.y = bot.yaw;
      const swing = Math.sin(bot.walkPhase) * 0.42;
      bot.rig.leftLeg.rotation.x = swing;
      bot.rig.rightLeg.rotation.x = -swing;
      bot.rig.rightArm.rotation.x = bot.state === 'combat' ? 1.45 : 0.72;
      bot.rig.leftArm.rotation.x = bot.state === 'combat' ? 1.1 : 0.45;
    }
  }

  private fireBotWeapon(bot: BotEntity, targetPos: THREE.Vector3, targetId: string): void {
    const w = WEAPONS[bot.weaponId];
    bot.fireCooldown = (1 / w.fireRate) * (2.6 - bot.skill * 1.1);
    bot.muzzleTimer = 0.06;
    bot.rig.muzzleFlash.visible = true;
    bot.lastShotRadarTime = this.elapsedTime;
    this.radarBlips.push({ x: bot.pos.x, z: bot.pos.z, time: this.elapsedTime });

    const distToPlayer = this.playerPos.distanceTo(bot.pos);
    this.sound.playGunshot(
      w.id,
      THREE.MathUtils.clamp(1 - distToPlayer / 95, 0.04, 0.55)
    );

    const origin = _v1.set(bot.pos.x, bot.pos.y + 1.42, bot.pos.z);
    const toTarget = _v2.set(targetPos.x, targetPos.y + 1.25, targetPos.z).sub(origin).normalize();
    const spread = 0.14 - bot.skill * 0.08;
    toTarget.x += (Math.random() - 0.5) * spread;
    toTarget.y += (Math.random() - 0.5) * spread;
    toTarget.z += (Math.random() - 0.5) * spread;
    toTarget.normalize();

    const range = Math.min(w.range, 68);
    _raycaster.set(origin, toTarget);
    _raycaster.far = range;
    const blockHits = _raycaster.intersectObjects(this.world.shootBlockers, false);
    const targetDist = origin.distanceTo(targetPos);

    let endPoint = _v3.copy(origin).addScaledVector(toTarget, Math.min(range, targetDist)).clone();
    if (blockHits.length > 0 && blockHits[0].distance < targetDist) {
      endPoint = blockHits[0].point.clone();
      const glooId = blockHits[0].object.userData.glooId;
      if (glooId) {
        this.damageGlooWall(glooId, w.damage * 0.65, endPoint, false);
        this.spawnBurst(endPoint, 0x7dd3fc, 4, 3.2);
      }
    } else if (Math.random() < 0.28 + bot.skill * 0.32) {
      if (targetId === 'player' && this.phase === 'playing') {
        this.damagePlayer(w.damage * 0.52, bot.pos, bot.name, false);
      } else {
        const other = this.bots.find((b) => b.id === targetId);
        if (other && other.alive) {
          this.damageBot(other, w.damage * 0.62, Math.random() < 0.14, w.headshotMult, w.name, bot.id, endPoint);
        }
      }
    }

    this.spawnTracer(origin, endPoint, w.tracerSpeed * 0.85, w.muzzleColor);
  }

  private updateFX(dt: number): void {
    // Update tracers
    for (const tr of this.tracers) {
      if (!tr.active) continue;
      tr.life -= dt;
      if (tr.life <= 0) {
        tr.active = false;
        tr.line.visible = false;
      } else {
        const mat = tr.line.material as THREE.LineBasicMaterial;
        mat.opacity = tr.life / tr.maxLife;
      }
    }

    // Update particles
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
      } else {
        p.vel.y -= p.gravity * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        const s = p.scale0 * (p.life / p.maxLife);
        p.mesh.scale.setScalar(Math.max(0.01, s));
      }
    }

    // Prune UI transient lists
    this.damageNumbers = this.damageNumbers.filter(
      (d) => this.elapsedTime - d.createdAt < 0.72
    );
    this.killFeed = this.killFeed.filter(
      (k) => this.elapsedTime - k.createdAt < 4.5
    );
    this.radarBlips = this.radarBlips.filter(
      (r) => this.elapsedTime - r.time < 2.2
    );
  }

  // --- Minimap 2D Canvas Renderer ---
  private renderMinimap(): void {
    const canvas = this.minimapCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const half = w / 2;
    const worldScale = (w / ISLAND_SIZE) * 1.18;

    ctx.clearRect(0, 0, w, h);

    // Ocean base
    ctx.fillStyle = '#155b72';
    ctx.fillRect(0, 0, w, h);

    const toX = (wx: number) => half + wx * worldScale;
    const toY = (wz: number) => half + wz * worldScale;

    // Island landmass circle approximation
    ctx.save();
    ctx.beginPath();
    ctx.arc(toX(0), toY(0), 114 * worldScale, 0, Math.PI * 2);
    ctx.fillStyle = '#d6be8a'; // beach ring
    ctx.fill();
    ctx.beginPath();
    ctx.arc(toX(0), toY(0), 102 * worldScale, 0, Math.PI * 2);
    ctx.fillStyle = '#4e753b';
    ctx.fill();

    // Dirt roads
    ctx.strokeStyle = 'rgba(196,166,118,0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(toX(0), toY(0), 68 * worldScale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(toX(-95), toY(0));
    ctx.lineTo(toX(95), toY(0));
    ctx.moveTo(toX(0), toY(-95));
    ctx.lineTo(toX(0), toY(95));
    ctx.stroke();

    // Buildings
    for (const b of this.world.minimapBuildings) {
      ctx.fillStyle = b.color;
      ctx.fillRect(
        toX(b.x - b.w / 2),
        toY(b.z - b.d / 2),
        Math.max(2.5, b.w * worldScale),
        Math.max(2.5, b.d * worldScale)
      );
    }

    // Current Blue Zone mask ring
    ctx.beginPath();
    ctx.arc(
      toX(this.zoneCenter.x),
      toY(this.zoneCenter.y),
      Math.max(1, this.zoneRadius * worldScale),
      0,
      Math.PI * 2
    );
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Next White Safe Zone circle
    if (this.nextZoneRadius > 1) {
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(
        toX(this.nextZoneCenter.x),
        toY(this.nextZoneCenter.y),
        this.nextZoneRadius * worldScale,
        0,
        Math.PI * 2
      );
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    // Drop plane flight line
    if (this.phase === 'drop') {
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(toX(this.planeStart.x), toY(this.planeStart.z));
      ctx.lineTo(toX(this.planeEnd.x), toY(this.planeEnd.z));
      ctx.stroke();
      ctx.restore();
    }

    // Airdrop marker
    if (this.airdrop.active && !this.airdrop.looted) {
      const ax = toX(this.airdrop.pos.x);
      const ay = toY(this.airdrop.pos.z);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(ax - 3.5, ay - 3.5, 7, 7);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(ax - 3.5, ay - 3.5, 7, 7);
    }

    // Enemy gunfire radar blips (signature Free Fire red dots!)
    for (const blip of this.radarBlips) {
      if (Math.hypot(blip.x - this.playerPos.x, blip.z - this.playerPos.z) < 2) continue;
      const age = this.elapsedTime - blip.time;
      const alpha = Math.max(0, 1 - age / 2.2);
      ctx.fillStyle = `rgba(239,68,68,${alpha})`;
      ctx.beginPath();
      ctx.arc(toX(blip.x), toY(blip.z), 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player directional cone + arrow
    const px = toX(this.playerPos.x);
    const py = toY(this.playerPos.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-this.playerYaw);
    ctx.fillStyle = 'rgba(255,245,200,0.22)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 18, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(0, -5.5);
    ctx.lineTo(4.2, 4.2);
    ctx.lineTo(0, 2);
    ctx.lineTo(-4.2, 4.2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  private emitHud(): void {
    const aliveBots = this.bots.filter((b) => b.alive).length;
    const alive = this.phase === 'title' ? MODE_PLAYER_COUNTS[this.mode] : aliveBots + (this.playerHp > 0 ? 1 : 0);
    const distFromZone = Math.hypot(
      this.playerPos.x - this.zoneCenter.x,
      this.playerPos.z - this.zoneCenter.y
    );

    const zDx = this.nextZoneCenter.x - this.playerPos.x;
    const zDz = this.nextZoneCenter.y - this.playerPos.z;
    const zoneBearing =
      Math.hypot(zDx, zDz) > this.nextZoneRadius
        ? Math.atan2(-zDx, -zDz) - this.playerYaw
        : null;

    let airdropBearing: number | null = null;
    if (this.airdrop.active && !this.airdrop.looted) {
      const adx = this.airdrop.pos.x - this.playerPos.x;
      const adz = this.airdrop.pos.z - this.playerPos.z;
      airdropBearing = Math.atan2(-adx, -adz) - this.playerYaw;
    }

    const activeSlotObj = this.slots[this.activeSlot];
    const groundHere = this.world ? this.world.groundHeightAt(this.playerPos.x, this.playerPos.z) : 0;

    this.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      hp: Math.ceil(this.playerHp),
      maxHp: PLAYER_MAX_HP,
      ep: Math.round(this.playerEp),
      maxEp: PLAYER_MAX_EP,
      vestLevel: this.playerVestLv,
      vestDurability: Math.round(this.playerVestDur),
      helmetLevel: this.playerHelmetLv,
      helmetDurability: Math.round(this.playerHelmetDur),
      alive,
      totalPlayers: MODE_PLAYER_COUNTS[this.mode],
      kills: this.kills,
      headshots: this.headshots,
      damageDealt: Math.round(this.damageDealt),
      slots: this.slots.map((s) => (s ? { ...s } : null)),
      activeSlot: this.activeSlot,
      reserveAmmo: { ...this.reserveAmmo },
      medkits: this.medkits,
      glooWalls: this.glooWalls,
      isReloading: this.isReloading,
      reloadProgress: this.isReloading
        ? 1 - Math.max(0, this.reloadTimer) / this.reloadDuration
        : 0,
      isHealing: this.isHealing,
      healProgress: this.isHealing ? 1 - Math.max(0, this.healTimer) / MEDKIT_TIME : 0,
      isAds: this.adsHeld,
      isCrouching: this.crouchToggled,
      isSprinting:
        (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) &&
        this.keys.has('KeyW') &&
        !this.adsHeld,
      activeWeaponId: activeSlotObj ? activeSlotObj.weaponId : null,
      pointerLocked: this.pointerLocked,
      muted: this.sound.muted,
      yaw: this.playerYaw,
      zonePhase: this.zonePhase + 1,
      zoneState: this.zoneState,
      zoneTimer: Math.max(0, Math.ceil(this.zoneTimer)),
      outsideZone: distFromZone > this.zoneRadius,
      zoneBearing,
      airdropBearing,
      airdropActive: this.airdrop.active && !this.airdrop.looted,
      hitMarkerKind: this.hitMarkerKind,
      damageFlash: this.damageFlash,
      damageDirection: this.damageDirection,
      killBannerText: this.killBannerText,
      killBannerSub: this.killBannerSub,
      killFeed: [...this.killFeed],
      damageNumbers: [...this.damageNumbers],
      nearbyLoot: this.nearbyLoot,
      dropAltitude: Math.max(0, Math.round(this.playerPos.y - groundHere)),
      landmarkName: this.world ? this.world.nearestLandmark(this.playerPos.x, this.playerPos.z) : 'Clock Tower',
      crosshairSpread: this.crosshairSpread,
      stats: this.lastStats,
      career: { ...this.career },
      webglError: this.webglError,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.sound.setPlaneHum(false);
    this.unbindEvents();
    this.clearDynamicEntities();
    this.world?.dispose();
    this.textures?.dispose();
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
    // Unused helper reference guard
    void _quat;
    void ISLAND_HALF;
  }
}
