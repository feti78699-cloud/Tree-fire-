import * as THREE from 'three';
import { GLOO_HEIGHT, GLOO_WIDTH, WEAPONS } from './config';
import { LootKind, WeaponId } from './types';

export interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  headHitMesh: THREE.Mesh;
  bodyHitMeshes: THREE.Mesh[];
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  weaponMount: THREE.Group;
  muzzleFlash: THREE.Mesh;
  vestMesh: THREE.Mesh;
  helmetMesh: THREE.Mesh;
  helmetVisor: THREE.Mesh;
  parachuteGroup: THREE.Group;
  shadowDisc: THREE.Mesh;
  setWeapon: (id: WeaponId | null) => void;
  setArmor: (vestLv: number, helmetLv: number) => void;
  setHitFlash: (active: boolean) => void;
}

const _sharedWeaponCache = new Map<WeaponId, THREE.Group>();

export function buildWeaponMesh(id: WeaponId): THREE.Group {
  const def = WEAPONS[id];
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({
    color: def.bodyColor,
    roughness: 0.42,
    metalness: 0.65,
  });
  const accent = new THREE.MeshStandardMaterial({
    color: def.accentColor,
    roughness: 0.62,
    metalness: 0.2,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x1b1f24,
    roughness: 0.85,
    metalness: 0.08,
  });

  if (id === 'awm') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.13, 0.72), accent);
    body.position.set(0, 0, -0.18);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.62, 8), metal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, -0.68);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.34, 10), gripMat);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.11, -0.2);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.11), metal);
    mag.position.set(0, -0.09, -0.18);
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.09), gripMat);
    muzzle.position.set(0, 0.03, -1.0);
    g.add(body, barrel, scope, mag, muzzle);
  } else if (id === 'm1014') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.12, 0.54), metal);
    body.position.set(0, 0, -0.14);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.48, 8), metal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, -0.45);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.24), accent);
    pump.position.set(0, -0.025, -0.36);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.28), gripMat);
    stock.position.set(0, -0.03, 0.22);
    g.add(body, barrel, pump, stock);
  } else if (id === 'mp40') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.42), metal);
    body.position.set(0, 0, -0.12);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.26, 8), metal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.38);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.24, 0.065), gripMat);
    mag.position.set(0, -0.14, -0.2);
    mag.rotation.x = 0.08;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.045, 0.18), accent);
    trim.position.set(0, -0.015, -0.1);
    g.add(body, barrel, mag, trim);
  } else if (id === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.075, 0.26), metal);
    slide.position.set(0, 0.04, -0.08);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.08), gripMat);
    grip.position.set(0, -0.04, 0.0);
    grip.rotation.x = 0.2;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.1), accent);
    rail.position.set(0, 0.0, -0.12);
    g.add(slide, grip, rail);
  } else {
    // M4A1 / AK47
    const isAk = id === 'ak47';
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.125, 0.5), metal);
    body.position.set(0, 0, -0.14);
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.09, 0.26), accent);
    handguard.position.set(0, 0.005, -0.34);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.34, 8), metal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.025, -0.52);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.24), isAk ? accent : gripMat);
    stock.position.set(0, -0.025, 0.2);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.2, 0.085), gripMat);
    mag.position.set(0, -0.13, -0.18);
    mag.rotation.x = isAk ? 0.26 : 0.06;
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.08), gripMat);
    sight.position.set(0, 0.085, -0.08);
    g.add(body, handguard, barrel, stock, mag, sight);
  }

  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
    }
  });
  return g;
}

export function buildCharacterRig(options: {
  id: string;
  bodyColor: number;
  accentColor: number;
  skinColor: number;
  shadowTex: THREE.CanvasTexture;
  isPlayer?: boolean;
}): CharacterRig {
  const { id, bodyColor, accentColor, skinColor, shadowTex, isPlayer } = options;

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const skinMat = new THREE.MeshStandardMaterial({
    color: skinColor,
    roughness: 0.78,
    metalness: 0.02,
  });
  const outfitMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.72,
    metalness: 0.08,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.5,
    metalness: 0.22,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x1d2024,
    roughness: 0.85,
    metalness: 0.12,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x2a313a,
    roughness: 0.82,
    metalness: 0.04,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: 0x3b444f,
    roughness: 0.65,
    metalness: 0.25,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: 0x2e353d,
    roughness: 0.45,
    metalness: 0.42,
  });

  // Ground contact shadow
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.03;
  root.add(shadowDisc);

  // Legs (pivoted at hip y = 0.82)
  const makeLeg = (xOffset: number) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(xOffset, 0.82, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.46, 0.22), pantsMat);
    thigh.position.y = -0.22;
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.19), pantsMat);
    shin.position.y = -0.56;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.28), bootMat);
    boot.position.set(0, -0.75, -0.04);
    thigh.castShadow = true;
    shin.castShadow = true;
    boot.castShadow = true;
    legGroup.add(thigh, shin, boot);
    return legGroup;
  };
  const leftLeg = makeLeg(-0.145);
  const rightLeg = makeLeg(0.145);
  bodyPivot.add(leftLeg, rightLeg);

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.58, 0.28), outfitMat);
  torso.position.y = 1.1;
  torso.castShadow = true;
  bodyPivot.add(torso);

  // Scarf / collar accent (iconic tactical silhouette)
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.1, 0.31), accentMat);
  collar.position.set(0, 1.35, 0);
  collar.castShadow = true;
  bodyPivot.add(collar);

  // Belt
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.09, 0.3), bootMat);
  belt.position.set(0, 0.84, 0);
  bodyPivot.add(belt);

  // Tactical Vest (scales/colors by armor level)
  const vestMesh = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.46, 0.34), vestMat);
  vestMesh.position.set(0, 1.12, 0);
  vestMesh.visible = false;
  vestMesh.castShadow = true;
  bodyPivot.add(vestMesh);

  // Backpack
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.18), accentMat);
  backpack.position.set(0, 1.13, 0.22);
  backpack.castShadow = true;
  const packPocket = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.06), bootMat);
  packPocket.position.set(0, 1.04, 0.32);
  bodyPivot.add(backpack, packPocket);

  // Head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.48, 0);
  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.33, 0.31), skinMat);
  headMesh.position.y = 0.16;
  headMesh.castShadow = true;
  // Hair / headband
  const hair = new THREE.Mesh(
    new THREE.BoxGeometry(0.33, 0.12, 0.33),
    new THREE.MeshStandardMaterial({
      color: isPlayer ? 0x1a1c20 : 0x2a241f,
      roughness: 0.9,
      metalness: 0.04,
    })
  );
  hair.position.set(0, 0.3, 0.01);
  const bandana = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.065, 0.34), accentMat);
  bandana.position.set(0, 0.24, 0);
  // Subtle visor glasses/eyes on front (-Z is forward!)
  const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.065, 0.04), bootMat);
  eyes.position.set(0, 0.17, -0.155);

  // Helmet (tiered armor)
  const helmetMesh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.26, 0.39), helmetMat);
  helmetMesh.position.set(0, 0.24, 0.01);
  helmetMesh.visible = false;
  helmetMesh.castShadow = true;
  const helmetVisor = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.08, 0.05),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.25,
      metalness: 0.75,
    })
  );
  helmetVisor.position.set(0, 0.2, -0.19);
  helmetVisor.visible = false;

  headGroup.add(headMesh, hair, bandana, eyes, helmetMesh, helmetVisor);
  bodyPivot.add(headGroup);

  // Arms
  const makeArm = (xOffset: number) => {
    const arm = new THREE.Group();
    arm.position.set(xOffset, 1.32, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.3, 0.17), outfitMat);
    sleeve.position.y = -0.14;
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.26, 0.14), skinMat);
    forearm.position.y = -0.39;
    const glove = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.1, 0.14), bootMat);
    glove.position.y = -0.52;
    sleeve.castShadow = true;
    forearm.castShadow = true;
    arm.add(sleeve, forearm, glove);
    return arm;
  };
  const leftArm = makeArm(-0.34);
  const rightArm = makeArm(0.34);
  bodyPivot.add(leftArm, rightArm);

  // Weapon mount attached to right arm
  const weaponMount = new THREE.Group();
  weaponMount.position.set(-0.04, -0.36, -0.14);
  rightArm.add(weaponMount);

  // Muzzle flash sprite-like octahedron
  const muzzleFlash = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.14, 0),
    new THREE.MeshBasicMaterial({ color: 0xffe48a })
  );
  muzzleFlash.visible = false;
  muzzleFlash.position.set(0, 0.03, -0.78);
  weaponMount.add(muzzleFlash);

  // Parachute canopy (shown only during parachute descent)
  const parachuteGroup = new THREE.Group();
  parachuteGroup.position.set(0, 2.35, 0);
  parachuteGroup.visible = false;
  const canopyMat = new THREE.MeshStandardMaterial({
    color: isPlayer ? 0xf97316 : 0x3b82f6,
    roughness: 0.78,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0x181c22,
    roughness: 0.75,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.55, 1.55), canopyMat);
  canopy.position.y = 1.6;
  const wingL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 1.4), stripeMat);
  wingL.position.set(-2.1, 1.4, 0);
  wingL.rotation.z = 0.35;
  const wingR = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 1.4), stripeMat);
  wingR.position.set(2.1, 1.4, 0);
  wingR.rotation.z = -0.35;
  const cordMat = new THREE.LineBasicMaterial({ color: 0x1f2429 });
  [
    [-1.4, 1.4, -0.5],
    [1.4, 1.4, -0.5],
    [-1.4, 1.4, 0.5],
    [1.4, 1.4, 0.5],
  ].forEach(([cx, cy, cz]) => {
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(cx * 0.14, -0.8, 0),
      new THREE.Vector3(cx, cy, cz),
    ]);
    parachuteGroup.add(new THREE.Line(lineGeo, cordMat));
  });
  parachuteGroup.add(canopy, wingL, wingR);
  bodyPivot.add(parachuteGroup);

  // Invisible crisp raycast hitboxes (accurate & fast)
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const headHitMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), hitMat);
  headHitMesh.position.set(0, 0.19, 0);
  headHitMesh.userData = { entityId: id, isHead: true };
  headGroup.add(headHitMesh);

  const torsoHit = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.72, 0.46), hitMat);
  torsoHit.position.set(0, 1.08, 0);
  torsoHit.userData = { entityId: id, isHead: false };
  const legsHit = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.78, 0.44), hitMat);
  legsHit.position.set(0, 0.4, 0);
  legsHit.userData = { entityId: id, isHead: false };
  bodyPivot.add(torsoHit, legsHit);

  let currentWeaponMesh: THREE.Group | null = null;
  const flashMaterials = [outfitMat, accentMat, pantsMat, vestMat];
  const origColors = flashMaterials.map((m) => m.emissive.getHex());

  const setWeapon = (wId: WeaponId | null) => {
    if (currentWeaponMesh) {
      weaponMount.remove(currentWeaponMesh);
      currentWeaponMesh = null;
    }
    if (!wId) return;
    let template = _sharedWeaponCache.get(wId);
    if (!template) {
      template = buildWeaponMesh(wId);
      _sharedWeaponCache.set(wId, template);
    }
    currentWeaponMesh = template.clone();
    weaponMount.add(currentWeaponMesh);
    muzzleFlash.position.set(
      0,
      0.03,
      wId === 'awm' ? -1.08 : wId === 'pistol' ? -0.32 : -0.74
    );
    (muzzleFlash.material as THREE.MeshBasicMaterial).color.setHex(
      WEAPONS[wId].muzzleColor
    );
  };

  const setArmor = (vestLv: number, helmetLv: number) => {
    vestMesh.visible = vestLv > 0;
    if (vestLv === 1) vestMat.color.setHex(0x6b7280);
    else if (vestLv === 2) vestMat.color.setHex(0x3b4d3b);
    else if (vestLv >= 3) vestMat.color.setHex(0x1e242c);

    helmetMesh.visible = helmetLv > 0;
    helmetVisor.visible = helmetLv >= 2;
    if (helmetLv === 1) helmetMat.color.setHex(0x6b7280);
    else if (helmetLv === 2) helmetMat.color.setHex(0x364935);
    else if (helmetLv >= 3) helmetMat.color.setHex(0x1d2229);
  };

  const setHitFlash = (active: boolean) => {
    flashMaterials.forEach((m, i) => {
      m.emissive.setHex(active ? 0xaa3322 : origColors[i]);
    });
  };

  return {
    root,
    bodyPivot,
    headGroup,
    headHitMesh,
    bodyHitMeshes: [torsoHit, legsHit],
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    weaponMount,
    muzzleFlash,
    vestMesh,
    helmetMesh,
    helmetVisor,
    parachuteGroup,
    shadowDisc,
    setWeapon,
    setArmor,
    setHitFlash,
  };
}

export function buildGlooWallMesh(glooTex: THREE.CanvasTexture): THREE.Group {
  const g = new THREE.Group();
  const mainMat = new THREE.MeshStandardMaterial({
    map: glooTex,
    roughness: 0.25,
    metalness: 0.15,
    emissive: 0x0b4a6e,
    emissiveIntensity: 0.28,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xe6f4ff,
    roughness: 0.3,
    metalness: 0.55,
  });

  // Curved 3-panel tactical barrier
  const center = new THREE.Mesh(
    new THREE.BoxGeometry(GLOO_WIDTH * 0.52, GLOO_HEIGHT, 0.36),
    mainMat
  );
  center.position.set(0, GLOO_HEIGHT / 2, 0);
  center.castShadow = true;
  center.receiveShadow = true;

  const left = new THREE.Mesh(
    new THREE.BoxGeometry(GLOO_WIDTH * 0.32, GLOO_HEIGHT * 0.94, 0.34),
    mainMat
  );
  left.position.set(-GLOO_WIDTH * 0.38, GLOO_HEIGHT * 0.47, 0.22);
  left.rotation.y = 0.34;
  left.castShadow = true;

  const right = new THREE.Mesh(
    new THREE.BoxGeometry(GLOO_WIDTH * 0.32, GLOO_HEIGHT * 0.94, 0.34),
    mainMat
  );
  right.position.set(GLOO_WIDTH * 0.38, GLOO_HEIGHT * 0.47, 0.22);
  right.rotation.y = -0.34;
  right.castShadow = true;

  const topCap = new THREE.Mesh(
    new THREE.BoxGeometry(GLOO_WIDTH * 0.54, 0.14, 0.42),
    frameMat
  );
  topCap.position.set(0, GLOO_HEIGHT + 0.04, 0);
  const baseCap = new THREE.Mesh(
    new THREE.BoxGeometry(GLOO_WIDTH * 0.56, 0.2, 0.46),
    frameMat
  );
  baseCap.position.set(0, 0.1, 0);

  g.add(center, left, right, topCap, baseCap);
  return g;
}

export function buildLootMesh(
  kind: LootKind,
  weaponId?: WeaponId,
  level = 1
): THREE.Group {
  const g = new THREE.Group();

  // Subtle glowing ground halo ring so pickups read cleanly like Free Fire
  const ringColors: Record<LootKind, number> = {
    weapon: 0xf59e0b,
    ammo: 0xeab308,
    medkit: 0x22c55e,
    gloowall: 0x38bdf8,
    vest: 0x60a5fa,
    helmet: 0xa78bfa,
    mushroom: 0xf97316,
  };

  if (kind !== 'mushroom') {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.56, 20),
      new THREE.MeshBasicMaterial({
        color: ringColors[kind],
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    g.add(ring);
  }

  const item = new THREE.Group();
  item.name = 'bobItem';

  if (kind === 'weapon' && weaponId) {
    const wm = buildWeaponMesh(weaponId);
    wm.scale.setScalar(1.32);
    wm.rotation.set(0, Math.PI / 4, -0.2);
    wm.position.y = 0.55;
    item.add(wm);
  } else if (kind === 'medkit') {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.34, 0.44),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45, metalness: 0.1 })
    );
    box.position.y = 0.35;
    const crossV = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.22, 0.46),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 })
    );
    crossV.position.y = 0.35;
    const crossH = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.09, 0.46),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 })
    );
    crossH.position.y = 0.35;
    item.add(box, crossV, crossH);
  } else if (kind === 'gloowall') {
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 1),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.4,
        roughness: 0.2,
        metalness: 0.5,
      })
    );
    orb.position.y = 0.45;
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.16, 0.14, 8),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.3 })
    );
    cap.position.y = 0.72;
    item.add(orb, cap);
  } else if (kind === 'ammo') {
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.28, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x4d5b37, roughness: 0.72, metalness: 0.22 })
    );
    crate.position.y = 0.3;
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.08, 0.36),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 })
    );
    stripe.position.y = 0.3;
    item.add(crate, stripe);
  } else if (kind === 'vest') {
    const vestColor = level >= 3 ? 0x1e242c : level === 2 ? 0x3b4d3b : 0x6b7280;
    const vest = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.52, 0.28),
      new THREE.MeshStandardMaterial({ color: vestColor, roughness: 0.55, metalness: 0.35 })
    );
    vest.position.y = 0.48;
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.26, 0.31),
      new THREE.MeshStandardMaterial({
        color: level >= 3 ? 0xf59e0b : 0x9ca3af,
        roughness: 0.35,
        metalness: 0.65,
      })
    );
    plate.position.y = 0.5;
    item.add(vest, plate);
  } else if (kind === 'helmet') {
    const hColor = level >= 3 ? 0x1d2229 : level === 2 ? 0x364935 : 0x6b7280;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
      new THREE.MeshStandardMaterial({ color: hColor, roughness: 0.38, metalness: 0.5 })
    );
    dome.position.y = 0.38;
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.27, 0.29, 0.08, 10),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.7 })
    );
    rim.position.y = 0.36;
    item.add(dome, rim);
  } else if (kind === 'mushroom') {
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.15, 0.34, 8),
      new THREE.MeshStandardMaterial({ color: 0xf5e8cf, roughness: 0.8 })
    );
    stem.position.y = 0.17;
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xc2410c,
        emissiveIntensity: 0.48,
        roughness: 0.45,
      })
    );
    cap.position.y = 0.28;
    const spot1 = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xfef3c7 })
    );
    spot1.position.set(0.16, 0.52, 0.14);
    const spot2 = spot1.clone();
    spot2.position.set(-0.18, 0.48, -0.06);
    item.add(stem, cap, spot1, spot2);
  }

  g.add(item);
  return g;
}

export function buildTransportPlane(): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x3b4856,
    roughness: 0.52,
    metalness: 0.45,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.42,
    metalness: 0.25,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.15,
    metalness: 0.85,
  });

  const fuselage = new THREE.Mesh(new THREE.BoxGeometry(3.6, 3.2, 18), hullMat);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(2.2, 4.4, 8), hullMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -11;
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 2.2), glassMat);
  cockpit.position.set(0, 0.9, -9.2);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(24, 0.45, 3.6), hullMat);
  wing.position.set(0, 1.35, -1);
  const wingTipL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.48, 3.62), stripeMat);
  wingTipL.position.set(-10.8, 1.35, -1);
  const wingTipR = wingTipL.clone();
  wingTipR.position.x = 10.8;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.6, 3.4), stripeMat);
  tail.position.set(0, 3.1, 7.6);
  const hStab = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.35, 2.2), hullMat);
  hStab.position.set(0, 1.1, 7.8);

  const engMat = new THREE.MeshStandardMaterial({ color: 0x1f242b, metalness: 0.7, roughness: 0.4 });
  [-5.2, 5.2].forEach((ex) => {
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.6, 2.4, 10), engMat);
    eng.rotation.x = Math.PI / 2;
    eng.position.set(ex, 0.65, -2.2);
    g.add(eng);
  });

  g.add(fuselage, nose, cockpit, wing, wingTipL, wingTipR, tail, hStab);
  return g;
}

export function buildAirdropCrate(crateTex: THREE.CanvasTexture): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 1.6, 1.9),
    new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.55, metalness: 0.25 })
  );
  box.position.y = 0.8;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);

  // Parachute attached while descending
  const chute = new THREE.Group();
  chute.name = 'chute';
  chute.position.y = 1.6;
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      roughness: 0.8,
      side: THREE.DoubleSide,
    })
  );
  canopy.position.y = 3.2;
  const stripe = new THREE.Mesh(
    new THREE.TorusGeometry(2.45, 0.14, 6, 16),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 })
  );
  stripe.rotation.x = Math.PI / 2;
  stripe.position.y = 3.2;
  chute.add(canopy, stripe);
  g.add(chute);

  // Tall translucent red smoke flare column
  const flare = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.55, 22, 8, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xf87171,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  flare.name = 'flare';
  flare.position.y = 12;
  g.add(flare);

  return g;
}

export function buildExplosiveBarrel(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.46, 1.24, 12),
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.48,
      metalness: 0.35,
    })
  );
  body.position.y = 0.62;
  body.castShadow = true;
  body.receiveShadow = true;

  const bandMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.5,
    metalness: 0.25,
  });
  const topBand = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.14, 12), bandMat);
  topBand.position.y = 0.96;
  const botBand = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.14, 12), bandMat);
  botBand.position.y = 0.28;
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.04, 6, 12),
    new THREE.MeshStandardMaterial({ color: 0x3f1515, metalness: 0.6, roughness: 0.4 })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.22;

  g.add(body, topBand, botBand, rim);
  return g;
}
