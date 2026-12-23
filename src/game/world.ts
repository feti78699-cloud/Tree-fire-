import * as THREE from 'three';
import { ISLAND_HALF, ISLAND_SIZE, LANDMARKS, WATER_LEVEL } from './config';
import { buildExplosiveBarrel } from './models';
import { ProceduralTextureSet } from './textures';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  mesh?: THREE.Object3D;
}

export interface BarrelEntity {
  id: string;
  mesh: THREE.Group;
  hitMesh: THREE.Mesh;
  pos: THREE.Vector3;
  hp: number;
  exploded: boolean;
}

export interface MinimapBuilding {
  x: number;
  z: number;
  w: number;
  d: number;
  color: string;
}

export interface IslandWorld {
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  waterMesh: THREE.Mesh;
  colliders: BoxCollider[];
  shootBlockers: THREE.Object3D[];
  barrels: BarrelEntity[];
  lootSpawns: THREE.Vector3[];
  mushroomSpawns: THREE.Vector3[];
  minimapBuildings: MinimapBuilding[];
  groundHeightAt: (x: number, z: number) => number;
  nearestLandmark: (x: number, z: number) => string;
  dispose: () => void;
}

// Deterministic pseudo-random helper
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function groundHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  // Smooth coastal falloff so outer perimeter slopes into tropical sea
  const edge = Math.max(0, Math.min(1, (r - 102) / 52));
  const islandMask = 1 - edge * edge * (3 - 2 * edge);

  // Gentle rolling island hills
  const n1 = Math.sin(x * 0.028 + 0.4) * Math.cos(z * 0.025 - 0.3) * 3.8;
  const n2 = Math.sin((x + z) * 0.052) * 1.4;
  const centerHill = Math.exp(-(r * r) / (86 * 86)) * 5.2;
  let h = (n1 + n2 + centerHill + 1.4) * islandMask - 3.6 * (1 - islandMask);

  // Flatten landmark plateaus cleanly so buildings never float
  const plateaus: { x: number; z: number; rad: number; target: number }[] = [
    { x: 0, z: 0, rad: 22, target: 6.4 }, // Clock Tower
    { x: -58, z: -46, rad: 22, target: 3.1 }, // Factory
    { x: 56, z: -40, rad: 22, target: 3.8 }, // Pochinok
    { x: -54, z: 54, rad: 20, target: 3.4 }, // Mill
    { x: 54, z: 52, rad: 20, target: 5.0 }, // Peak
    { x: 0, z: 86, rad: 16, target: 1.6 }, // Cape Town
  ];
  for (const p of plateaus) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.rad + 14) {
      const t = Math.max(0, Math.min(1, (d - p.rad) / 14));
      const blend = 1 - t * t * (3 - 2 * t);
      h = h * (1 - blend) + p.target * blend;
    }
  }
  return h;
}

function isOnRoad(x: number, z: number): boolean {
  // Simple cross/ring dirt tracks between landmarks
  const distToX = Math.abs(x + Math.sin(z * 0.03) * 8);
  const distToZ = Math.abs(z + Math.cos(x * 0.03) * 8);
  const r = Math.hypot(x, z);
  if (r < 95 && (distToX < 3.6 || distToZ < 3.6)) return true;
  if (Math.abs(r - 68) < 3.2) return true;
  return false;
}

export function buildIslandWorld(textures: ProceduralTextureSet): IslandWorld {
  const rand = mulberry32(202607);
  const group = new THREE.Group();
  const colliders: BoxCollider[] = [];
  const shootBlockers: THREE.Object3D[] = [];
  const barrels: BarrelEntity[] = [];
  const lootSpawns: THREE.Vector3[] = [];
  const mushroomSpawns: THREE.Vector3[] = [];
  const minimapBuildings: MinimapBuilding[] = [];

  // 1. Sky Dome (tropical sunlit horizon)
  const skyGeo = new THREE.SphereGeometry(520, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x2d7ec2) },
      midColor: { value: new THREE.Color(0x8ecae6) },
      horizonColor: { value: new THREE.Color(0xffe6bd) },
      sunDir: { value: new THREE.Vector3(0.55, 0.42, -0.7).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
        col = mix(col, topColor, smoothstep(0.22, 0.85, h));
        float sun = max(dot(dir, sunDir), 0.0);
        col += vec3(1.0, 0.88, 0.65) * pow(sun, 42.0) * 0.45;
        col += vec3(1.0, 0.96, 0.84) * pow(sun, 260.0) * 0.9;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  group.add(new THREE.Mesh(skyGeo, skyMat));

  // 2. Terrain Mesh with vertex colors
  const segs = 112;
  const terrainGeo = new THREE.PlaneGeometry(ISLAND_SIZE, ISLAND_SIZE, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z);
    posAttr.setY(i, y);

    if (y < WATER_LEVEL + 0.55) {
      cTmp.setHex(0xd6be8a); // wet sand
    } else if (y < 0.85) {
      cTmp.setHex(0xe5cfa0); // dry beach sand
    } else if (isOnRoad(x, z)) {
      cTmp.setHex(0xb49567); // dusty dirt road
    } else if (y > 6.8) {
      cTmp.setHex(0x6d7c49); // sunlit ridge grass
    } else {
      const patch = Math.sin(x * 0.09) * Math.cos(z * 0.08);
      cTmp.setHex(patch > 0.25 ? 0x5c8b43 : patch < -0.25 ? 0x4f7c3c : 0x678f4a);
    }
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.groundDetail,
    roughness: 0.94,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  shootBlockers.push(terrainMesh);

  // 3. Ocean Water Ring extending far beyond island
  const waterGeo = new THREE.PlaneGeometry(980, 980, 1, 1);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    map: textures.water,
    color: 0x26a6bf,
    roughness: 0.22,
    metalness: 0.18,
    transparent: true,
    opacity: 0.88,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = WATER_LEVEL;
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // Shared materials for structures
  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concrete,
    roughness: 0.88,
    metalness: 0.05,
  });
  const stuccoMat = new THREE.MeshStandardMaterial({
    map: textures.stucco,
    roughness: 0.85,
    metalness: 0.04,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.corrugated,
    roughness: 0.58,
    metalness: 0.45,
  });
  const roofTerracotta = new THREE.MeshStandardMaterial({
    color: 0x9b4b32,
    roughness: 0.78,
    metalness: 0.08,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    roughness: 0.82,
    metalness: 0.06,
  });
  const sandbagMat = new THREE.MeshStandardMaterial({
    map: textures.sandbag,
    roughness: 0.92,
    metalness: 0.02,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x374151,
    roughness: 0.46,
    metalness: 0.68,
  });
  const containerMats = [
    new THREE.MeshStandardMaterial({ map: textures.containerRed, roughness: 0.55, metalness: 0.4 }),
    new THREE.MeshStandardMaterial({ map: textures.containerBlue, roughness: 0.55, metalness: 0.4 }),
    new THREE.MeshStandardMaterial({ map: textures.containerAmber, roughness: 0.55, metalness: 0.4 }),
  ];

  // Helper to place solid box with automatic collider & raycast blocker
  const addSolidBox = (
    x: number,
    yBase: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    registerMinimap = false,
    minimapColor = '#7d7a72'
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, yBase + h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: yBase - 1,
      maxY: yBase + h,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      mesh,
    });
    shootBlockers.push(mesh);
    if (registerMinimap) {
      minimapBuildings.push({ x, z, w, d, color: minimapColor });
    }
    return mesh;
  };

  // Multi-part tropical bungalow with open doorway sides so players can walk right in and loot!
  const addBungalow = (cx: number, cz: number, w: number, d: number, h: number, rot = 0) => {
    const by = groundHeightAt(cx, cz);
    const doorW = 2.6;
    const wallT = 0.45;
    // Floor slab
    const floor = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.4, d + 0.4), concreteMat);
    floor.position.set(cx, by + 0.1, cz);
    floor.receiveShadow = true;
    group.add(floor);

    if (rot === 0) {
      // Back solid wall
      addSolidBox(cx, by, cz - d / 2 + wallT / 2, w, h, wallT, stuccoMat);
      // Left & right side walls
      addSolidBox(cx - w / 2 + wallT / 2, by, cz, wallT, h, d, stuccoMat);
      addSolidBox(cx + w / 2 - wallT / 2, by, cz, wallT, h, d, stuccoMat);
      // Front wall split with doorway
      const sideW = (w - doorW) / 2;
      addSolidBox(cx - w / 2 + sideW / 2, by, cz + d / 2 - wallT / 2, sideW, h, wallT, stuccoMat);
      addSolidBox(cx + w / 2 - sideW / 2, by, cz + d / 2 - wallT / 2, sideW, h, wallT, stuccoMat);
    } else {
      // Alternate doorway on +X side
      addSolidBox(cx, by, cz - d / 2 + wallT / 2, w, h, wallT, stuccoMat);
      addSolidBox(cx, by, cz + d / 2 - wallT / 2, w, h, wallT, stuccoMat);
      addSolidBox(cx - w / 2 + wallT / 2, by, cz, wallT, h, d, stuccoMat);
      const sideD = (d - doorW) / 2;
      addSolidBox(cx + w / 2 - wallT / 2, by, cz - d / 2 + sideD / 2, wallT, h, sideD, stuccoMat);
      addSolidBox(cx + w / 2 - wallT / 2, by, cz + d / 2 - sideD / 2, wallT, h, sideD, stuccoMat);
    }

    // Sloped pitched roof + fascia trim
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(w + 1.1, 0.35, d + 1.1),
      rand() > 0.45 ? roofTerracotta : roofMat
    );
    roof.position.set(cx, by + h + 0.16, cz);
    roof.castShadow = true;
    roof.receiveShadow = true;
    group.add(roof);
    shootBlockers.push(roof);

    const ridge = new THREE.Mesh(
      new THREE.ConeGeometry(Math.max(w, d) * 0.68, 1.9, 4),
      rand() > 0.5 ? roofTerracotta : roofMat
    );
    ridge.rotation.y = Math.PI / 4;
    ridge.position.set(cx, by + h + 1.18, cz);
    ridge.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
    ridge.castShadow = true;
    group.add(ridge);

    minimapBuildings.push({ x: cx, z: cz, w, d, color: '#c4b393' });
    lootSpawns.push(new THREE.Vector3(cx, by + 0.3, cz));
    lootSpawns.push(new THREE.Vector3(cx + (rot === 0 ? 1.8 : -1.8), by + 0.3, cz + 0.8));
  };

  // Multi-part watchtower/cover barricade
  const addCoverWall = (x: number, z: number, w: number, d: number, h = 1.45, isSandbag = true) => {
    const by = groundHeightAt(x, z);
    addSolidBox(x, by - 0.15, z, w, h, d, isSandbag ? sandbagMat : concreteMat);
  };

  const addContainer = (x: number, z: number, rot90: boolean, colorIdx = 0) => {
    const by = groundHeightAt(x, z);
    const w = rot90 ? 2.8 : 6.8;
    const d = rot90 ? 6.8 : 2.8;
    addSolidBox(x, by - 0.1, z, w, 2.7, d, containerMats[colorIdx % 3], true, '#8c4438');
  };

  const addCrateStack = (x: number, z: number) => {
    const by = groundHeightAt(x, z);
    addSolidBox(x, by - 0.1, z, 1.5, 1.35, 1.5, woodMat);
    addSolidBox(x + 1.45, by - 0.1, z + 0.3, 1.1, 1.0, 1.1, woodMat);
  };

  const addBarrel = (x: number, z: number) => {
    const by = groundHeightAt(x, z);
    const mesh = buildExplosiveBarrel();
    mesh.position.set(x, by, z);
    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 1.35, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.y = 0.68;
    const id = `barrel_${barrels.length}`;
    hitMesh.userData = { barrelId: id };
    mesh.add(hitMesh);
    group.add(mesh);
    shootBlockers.push(hitMesh);
    barrels.push({
      id,
      mesh,
      hitMesh,
      pos: new THREE.Vector3(x, by, z),
      hp: 55,
      exploded: false,
    });
  };

  // --- LANDMARK 1: CLOCK TOWER (Center 0, 0) ---
  {
    const by = groundHeightAt(0, 0);
    // Raised courtyard plinth
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(24, 0.6, 24), concreteMat);
    plaza.position.set(0, by - 0.1, 0);
    plaza.receiveShadow = true;
    group.add(plaza);

    // 4 heavy corner pillars forming open archway base
    const pOff = 3.2;
    [
      [-pOff, -pOff],
      [pOff, -pOff],
      [-pOff, pOff],
      [pOff, pOff],
    ].forEach(([ox, oz]) => {
      addSolidBox(ox, by, oz, 2.2, 5.2, 2.2, concreteMat);
    });
    // Mid tower shaft
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(7.8, 12.5, 7.8), stuccoMat);
    shaft.position.set(0, by + 11.4, 0);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    group.add(shaft);
    shootBlockers.push(shaft);

    // Clock trim band & 4 clock faces
    const trim = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.7, 8.5), darkSteelMat);
    trim.position.set(0, by + 17.5, 0);
    group.add(trim);
    const dialMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    const handMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    [
      [0, 14.5, 3.96, 0],
      [0, 14.5, -3.96, Math.PI],
      [3.96, 14.5, 0, Math.PI / 2],
      [-3.96, 14.5, 0, -Math.PI / 2],
    ].forEach(([cx, cy, cz, ry]) => {
      const clock = new THREE.Group();
      clock.position.set(cx, by + cy, cz);
      clock.rotation.y = ry;
      const face = new THREE.Mesh(new THREE.CircleGeometry(1.75, 16), dialMat);
      const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 0.08), handMat);
      h1.position.set(0, 0.4, 0.04);
      const h2 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.16, 0.08), handMat);
      h2.position.set(0.35, 0, 0.04);
      clock.add(face, h1, h2);
      group.add(clock);
    });

    // Spire roof
    const spire = new THREE.Mesh(new THREE.ConeGeometry(6.1, 6.2, 4), roofTerracotta);
    spire.rotation.y = Math.PI / 4;
    spire.position.set(0, by + 20.9, 0);
    spire.castShadow = true;
    group.add(spire);
    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 3.2, 6), darkSteelMat);
    finial.position.set(0, by + 25.0, 0);
    group.add(finial);

    minimapBuildings.push({ x: 0, z: 0, w: 9, d: 9, color: '#e8b93a' });

    // Courtyard cover & loot
    addCoverWall(-9, 8, 5, 1.1, 1.5, true);
    addCoverWall(9, -8, 5, 1.1, 1.5, true);
    addCoverWall(9, 8, 1.1, 5, 1.5, false);
    addCoverWall(-9, -8, 1.1, 5, 1.5, false);
    addCrateStack(-6, -12);
    addCrateStack(12, 3);
    addBarrel(5.5, -5.5);
    addBarrel(-5.5, 5.5);
    lootSpawns.push(
      new THREE.Vector3(0, by + 0.25, 0),
      new THREE.Vector3(5.5, by + 0.25, 5.5),
      new THREE.Vector3(-5.5, by + 0.25, -5.5),
      new THREE.Vector3(0, by + 0.25, 9),
      new THREE.Vector3(0, by + 0.25, -9)
    );
  }

  // --- LANDMARK 2: FACTORY (-58, -46) ---
  {
    const fx = -58;
    const fz = -46;
    const fy = groundHeightAt(fx, fz);
    // Open-bay steel factory shed
    const shedFloor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.4, 15), concreteMat);
    shedFloor.position.set(fx, fy + 0.08, fz);
    shedFloor.receiveShadow = true;
    group.add(shedFloor);
    addSolidBox(fx, fy, fz - 7.2, 19.8, 6.2, 0.6, concreteMat);
    addSolidBox(fx - 9.6, fy, fz, 0.6, 6.2, 14.8, concreteMat);
    addSolidBox(fx + 9.6, fy, fz - 4, 0.6, 6.2, 6.8, concreteMat);
    const shedRoof = new THREE.Mesh(new THREE.BoxGeometry(21, 0.45, 16), roofMat);
    shedRoof.position.set(fx, fy + 6.4, fz);
    shedRoof.castShadow = true;
    group.add(shedRoof);
    shootBlockers.push(shedRoof);
    minimapBuildings.push({ x: fx, z: fz, w: 20, d: 15, color: '#6b7280' });

    // Yard shipping containers
    addContainer(fx - 8, fz + 13, false, 0);
    addContainer(fx + 6, fz + 12, true, 1);
    addContainer(fx + 14, fz - 5, true, 2);
    addCrateStack(fx - 2, fz - 2);
    addBarrel(fx + 2, fz + 4);
    addBarrel(fx - 12, fz + 8);
    lootSpawns.push(
      new THREE.Vector3(fx - 5, fy + 0.3, fz),
      new THREE.Vector3(fx + 4, fy + 0.3, fz - 2),
      new THREE.Vector3(fx, fy + 0.3, fz + 11),
      new THREE.Vector3(fx + 11, fy + 0.3, fz + 4)
    );
  }

  // --- LANDMARK 3: POCHINOK VILLAGE (56, -40) ---
  {
    addBungalow(48, -46, 9, 8, 3.6, 0);
    addBungalow(65, -42, 8.5, 9, 3.6, 1);
    addBungalow(56, -28, 10, 7.5, 3.6, 0);
    addCoverWall(56, -39, 5, 1, 1.35, true);
    addCrateStack(44, -34);
    addBarrel(62, -32);
    addBarrel(49, -37);
  }

  // --- LANDMARK 4: MILL (-54, 54) ---
  {
    addBungalow(-58, 50, 10, 8, 3.8, 1);
    addContainer(-43, 58, false, 2);
    addContainer(-56, 66, false, 1);
    addCoverWall(-48, 45, 5, 1, 1.4, true);
    addCrateStack(-45, 52);
    addBarrel(-51, 61);
    lootSpawns.push(
      new THREE.Vector3(-44, groundHeightAt(-44, 54) + 0.3, 54),
      new THREE.Vector3(-56, groundHeightAt(-56, 62) + 0.3, 62)
    );
  }

  // --- LANDMARK 5: PEAK (54, 52) ---
  {
    addBungalow(52, 46, 11, 8.5, 3.9, 0);
    addBungalow(62, 60, 8.5, 8.5, 3.6, 1);
    addCoverWall(44, 58, 6, 1.1, 1.5, false);
    addCoverWall(60, 42, 1.1, 5, 1.45, true);
    addCrateStack(46, 48);
    addBarrel(56, 56);
    addBarrel(43, 54);
  }

  // --- LANDMARK 6: CAPE TOWN (0, 86) ---
  {
    addBungalow(-8, 86, 8, 7.5, 3.4, 0);
    addBungalow(10, 84, 8, 7.5, 3.4, 1);
    addContainer(0, 96, false, 0);
    addBarrel(2, 82);
  }

  // Extra tactical roadside cover & crates across the island
  [
    [-26, -20],
    [26, -18],
    [-24, 24],
    [28, 22],
    [0, -48],
    [-78, 4],
    [78, 6],
    [0, 42],
  ].forEach(([cx, cz], i) => {
    if (i % 2 === 0) addCoverWall(cx, cz, 4.8, 1.0, 1.4, true);
    else addContainer(cx, cz, i % 4 === 1, i);
    if (i % 3 === 0) addBarrel(cx + 3.8, cz + 1.5);
    lootSpawns.push(new THREE.Vector3(cx, groundHeightAt(cx, cz) + 0.3, cz + 2.8));
  });

  // Scatter EP Mushroom spawns around hills, trees, and roads
  for (let i = 0; i < 24; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 16 + rand() * 82;
    const mx = Math.cos(angle) * dist;
    const mz = Math.sin(angle) * dist;
    const my = groundHeightAt(mx, mz);
    if (my > WATER_LEVEL + 0.9) {
      mushroomSpawns.push(new THREE.Vector3(mx, my, mz));
    }
  }

  // Check if a point is clear of landmark plazas/buildings
  const isClearForProp = (x: number, z: number, minPad = 3.2): boolean => {
    if (groundHeightAt(x, z) < WATER_LEVEL + 0.9) return false;
    if (isOnRoad(x, z)) return false;
    for (const c of colliders) {
      if (
        x > c.minX - minPad &&
        x < c.maxX + minPad &&
        z > c.minZ - minPad &&
        z < c.maxZ + minPad
      ) {
        return false;
      }
    }
    return true;
  };

  // 4. Instanced Tropical Trees (Multi-part: trunk + 2 tiered foliage cones)
  const treePositions: { x: number; y: number; z: number; s: number; rot: number; tint: THREE.Color }[] = [];
  for (let i = 0; i < 190; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 18 + rand() * 86;
    const tx = Math.cos(angle) * dist;
    const tz = Math.sin(angle) * dist;
    if (!isClearForProp(tx, tz, 4.2)) continue;
    // Keep Clock Tower courtyard open
    if (Math.hypot(tx, tz) < 22) continue;
    treePositions.push({
      x: tx,
      y: groundHeightAt(tx, tz),
      z: tz,
      s: 0.85 + rand() * 0.35,
      rot: rand() * Math.PI * 2,
      tint: new THREE.Color().setHSL(0.28 + (rand() - 0.5) * 0.06, 0.42, 0.28 + rand() * 0.1),
    });
  }

  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 3.6, 7);
  trunkGeo.translate(0, 1.8, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4028, roughness: 0.92, metalness: 0.02 });
  const canopyLowGeo = new THREE.ConeGeometry(2.3, 3.4, 7);
  canopyLowGeo.translate(0, 4.3, 0);
  const canopyTopGeo = new THREE.ConeGeometry(1.7, 2.9, 7);
  canopyTopGeo.translate(0, 6.2, 0);
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, metalness: 0.02 });

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
  const lowInst = new THREE.InstancedMesh(canopyLowGeo, foliageMat, treePositions.length);
  const topInst = new THREE.InstancedMesh(canopyTopGeo, foliageMat, treePositions.length);
  trunkInst.castShadow = true;
  lowInst.castShadow = true;
  lowInst.receiveShadow = true;
  topInst.castShadow = true;

  const dummy = new THREE.Object3D();
  treePositions.forEach((tp, idx) => {
    dummy.position.set(tp.x, tp.y - 0.2, tp.z);
    dummy.rotation.set(0, tp.rot, 0);
    dummy.scale.setScalar(tp.s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);
    lowInst.setMatrixAt(idx, dummy.matrix);
    topInst.setMatrixAt(idx, dummy.matrix);
    lowInst.setColorAt(idx, tp.tint);
    topInst.setColorAt(idx, tp.tint.clone().offsetHSL(0, 0.03, 0.06));

    // Tree trunk collider
    const r = 0.42 * tp.s;
    colliders.push({
      minX: tp.x - r,
      maxX: tp.x + r,
      minY: tp.y - 1,
      maxY: tp.y + 4.5,
      minZ: tp.z - r,
      maxZ: tp.z + r,
    });
  });
  trunkInst.computeBoundingSphere();
  lowInst.computeBoundingSphere();
  topInst.computeBoundingSphere();
  if (lowInst.instanceColor) lowInst.instanceColor.needsUpdate = true;
  if (topInst.instanceColor) topInst.instanceColor.needsUpdate = true;
  group.add(trunkInst, lowInst, topInst);
  shootBlockers.push(trunkInst);

  // 5. Instanced Granite Boulders / Cover Rocks
  const rocks: { x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number; tint: THREE.Color }[] = [];
  for (let i = 0; i < 65; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 20 + rand() * 88;
    const rx = Math.cos(angle) * dist;
    const rz = Math.sin(angle) * dist;
    if (!isClearForProp(rx, rz, 3.6)) continue;
    const s = 0.9 + rand() * 1.3;
    rocks.push({
      x: rx,
      y: groundHeightAt(rx, rz),
      z: rz,
      sx: s * (0.9 + rand() * 0.4),
      sy: s * (0.7 + rand() * 0.35),
      sz: s * (0.9 + rand() * 0.4),
      rot: rand() * Math.PI * 2,
      tint: new THREE.Color().setHSL(0.08, 0.08, 0.46 + rand() * 0.14),
    });
  }
  const rockGeo = new THREE.DodecahedronGeometry(1.3, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.08, flatShading: true });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  rocks.forEach((rk, idx) => {
    dummy.position.set(rk.x, rk.y + rk.sy * 0.32, rk.z);
    dummy.rotation.set(rand() * 0.4, rk.rot, rand() * 0.4);
    dummy.scale.set(rk.sx, rk.sy, rk.sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(idx, dummy.matrix);
    rockInst.setColorAt(idx, rk.tint);
    const rx = rk.sx * 1.05;
    const rz = rk.sz * 1.05;
    colliders.push({
      minX: rk.x - rx,
      maxX: rk.x + rx,
      minY: rk.y - 1,
      maxY: rk.y + rk.sy * 1.4,
      minZ: rk.z - rz,
      maxZ: rk.z + rz,
    });
  });
  rockInst.computeBoundingSphere();
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  group.add(rockInst);
  shootBlockers.push(rockInst);

  // 6. Coastal Palms near beaches (dist 88..112)
  const palms: { x: number; y: number; z: number; s: number; rot: number }[] = [];
  for (let i = 0; i < 42; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 90 + rand() * 20;
    const px = Math.cos(angle) * dist;
    const pz = Math.sin(angle) * dist;
    const py = groundHeightAt(px, pz);
    if (py > WATER_LEVEL + 0.35 && py < 2.4) {
      palms.push({ x: px, y: py, z: pz, s: 0.85 + rand() * 0.35, rot: rand() * Math.PI * 2 });
    }
  }
  const palmTrunkGeo = new THREE.CylinderGeometry(0.16, 0.32, 6.2, 6);
  palmTrunkGeo.translate(0, 3.1, 0);
  const palmTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, trunkMat, palms.length);
  const palmHeadGeo = new THREE.ConeGeometry(2.6, 1.4, 6);
  palmHeadGeo.translate(0, 6.3, 0);
  const palmHeadMat = new THREE.MeshStandardMaterial({ color: 0x4f9439, roughness: 0.78 });
  const palmHeadInst = new THREE.InstancedMesh(palmHeadGeo, palmHeadMat, palms.length);
  palms.forEach((p, idx) => {
    dummy.position.set(p.x, p.y - 0.15, p.z);
    dummy.rotation.set(0.08, p.rot, 0.05);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    palmTrunkInst.setMatrixAt(idx, dummy.matrix);
    palmHeadInst.setMatrixAt(idx, dummy.matrix);
  });
  palmTrunkInst.computeBoundingSphere();
  palmHeadInst.computeBoundingSphere();
  group.add(palmTrunkInst, palmHeadInst);

  // Guard perimeter clamp
  const nearestLandmark = (x: number, z: number): string => {
    let best = LANDMARKS[0];
    let bestD = Infinity;
    for (const lm of LANDMARKS) {
      const d = Math.hypot(x - lm.x, z - lm.z);
      if (d < bestD) {
        bestD = d;
        best = lm;
      }
    }
    return best.name;
  };

  return {
    group,
    terrainMesh,
    waterMesh,
    colliders,
    shootBlockers,
    barrels,
    lootSpawns,
    mushroomSpawns,
    minimapBuildings,
    groundHeightAt: (x: number, z: number) =>
      groundHeightAt(
        Math.max(-ISLAND_HALF, Math.min(ISLAND_HALF, x)),
        Math.max(-ISLAND_HALF, Math.min(ISLAND_HALF, z))
      ),
    nearestLandmark,
    dispose: () => {
      group.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material.dispose();
        }
      });
    },
  };
}
