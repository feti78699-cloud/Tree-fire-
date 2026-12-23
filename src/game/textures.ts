import * as THREE from 'three';

export interface ProceduralTextureSet {
  concrete: THREE.CanvasTexture;
  stucco: THREE.CanvasTexture;
  corrugated: THREE.CanvasTexture;
  containerRed: THREE.CanvasTexture;
  containerBlue: THREE.CanvasTexture;
  containerAmber: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  sandbag: THREE.CanvasTexture;
  gloo: THREE.CanvasTexture;
  groundDetail: THREE.CanvasTexture;
  water: THREE.CanvasTexture;
  crate: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, maxAniso);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function sprinkleNoise(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
  alpha = 0.08,
  dark = true
): void {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const s = 1 + Math.random() * 2.5;
    ctx.fillStyle = dark ? `rgba(0,0,0,${Math.random() * alpha})` : `rgba(255,255,255,${Math.random() * alpha})`;
    ctx.fillRect(x, y, s, s);
  }
}

export function createProceduralTextures(maxAniso: number): ProceduralTextureSet {
  // 1. Concrete
  const [concC, concCtx] = makeCanvas(256, 256);
  concCtx.fillStyle = '#a8a29a';
  concCtx.fillRect(0, 0, 256, 256);
  sprinkleNoise(concCtx, 256, 256, 2600, 0.09, true);
  sprinkleNoise(concCtx, 256, 256, 1200, 0.06, false);
  concCtx.strokeStyle = 'rgba(40,36,32,0.18)';
  concCtx.lineWidth = 2;
  for (let y = 0; y < 256; y += 64) {
    concCtx.beginPath();
    concCtx.moveTo(0, y);
    concCtx.lineTo(256, y);
    concCtx.stroke();
  }
  const concrete = finalizeTex(concC, maxAniso, 2, 2);

  // 2. Warm tropical stucco
  const [stucC, stucCtx] = makeCanvas(256, 256);
  stucCtx.fillStyle = '#d9ccb2';
  stucCtx.fillRect(0, 0, 256, 256);
  sprinkleNoise(stucCtx, 256, 256, 2200, 0.06, true);
  stucCtx.fillStyle = 'rgba(92,76,56,0.12)';
  stucCtx.fillRect(0, 210, 256, 46); // weathered base band
  const stucco = finalizeTex(stucC, maxAniso, 1, 1);

  // 3. Corrugated roof metal
  const [corrC, corrCtx] = makeCanvas(256, 256);
  for (let x = 0; x < 256; x += 16) {
    const grad = corrCtx.createLinearGradient(x, 0, x + 16, 0);
    grad.addColorStop(0, '#5d6368');
    grad.addColorStop(0.5, '#899096');
    grad.addColorStop(1, '#4a4f54');
    corrCtx.fillStyle = grad;
    corrCtx.fillRect(x, 0, 16, 256);
  }
  sprinkleNoise(corrCtx, 256, 256, 1200, 0.08, true);
  const corrugated = finalizeTex(corrC, maxAniso, 2, 2);

  // 4. Shipping container generator
  const makeContainer = (base: string, light: string, dark: string) => {
    const [c, ctx] = makeCanvas(256, 128);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 128);
    for (let x = 8; x < 248; x += 12) {
      ctx.fillStyle = light;
      ctx.fillRect(x, 12, 4, 104);
      ctx.fillStyle = dark;
      ctx.fillRect(x + 4, 12, 4, 104);
    }
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, 256, 10);
    ctx.fillRect(0, 118, 256, 10);
    ctx.fillRect(0, 0, 8, 128);
    ctx.fillRect(248, 0, 8, 128);
    sprinkleNoise(ctx, 256, 128, 900, 0.09, true);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = 'bold 14px monospace';
    ctx.fillText('BR-04', 20, 32);
    return finalizeTex(c, maxAniso, 1, 1);
  };
  const containerRed = makeContainer('#9c3329', '#b84337', '#6f221b');
  const containerBlue = makeContainer('#27547a', '#356a96', '#1b3b57');
  const containerAmber = makeContainer('#a66c21', '#c4832d', '#754b14');

  // 5. Wood planks
  const [woodC, woodCtx] = makeCanvas(256, 256);
  woodCtx.fillStyle = '#8a623c';
  woodCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    woodCtx.fillStyle = `rgba(0,0,0,${0.06 + (y % 64 === 0 ? 0.04 : 0)})`;
    woodCtx.fillRect(0, y, 256, 30);
    woodCtx.fillStyle = '#4e351e';
    woodCtx.fillRect(0, y + 30, 256, 2);
  }
  sprinkleNoise(woodCtx, 256, 256, 1500, 0.07, true);
  const wood = finalizeTex(woodC, maxAniso, 1, 1);

  // 6. Sandbag weave
  const [sbC, sbCtx] = makeCanvas(128, 128);
  sbCtx.fillStyle = '#9e8f70';
  sbCtx.fillRect(0, 0, 128, 128);
  sbCtx.strokeStyle = 'rgba(65,54,36,0.28)';
  sbCtx.lineWidth = 2;
  for (let i = 0; i < 128; i += 8) {
    sbCtx.beginPath();
    sbCtx.moveTo(i, 0);
    sbCtx.lineTo(i, 128);
    sbCtx.stroke();
    sbCtx.beginPath();
    sbCtx.moveTo(0, i);
    sbCtx.lineTo(128, i);
    sbCtx.stroke();
  }
  const sandbag = finalizeTex(sbC, maxAniso, 2, 1);

  // 7. Gloo wall hexagonal tactical shield
  const [glooC, glooCtx] = makeCanvas(256, 256);
  const gGrad = glooCtx.createLinearGradient(0, 0, 0, 256);
  gGrad.addColorStop(0, '#a8e4ff');
  gGrad.addColorStop(0.5, '#59b5e6');
  gGrad.addColorStop(1, '#266d9e');
  glooCtx.fillStyle = gGrad;
  glooCtx.fillRect(0, 0, 256, 256);
  glooCtx.strokeStyle = 'rgba(230,248,255,0.48)';
  glooCtx.lineWidth = 3;
  const r = 24;
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 10; col++) {
      const cx = col * r * 1.7 + (row % 2 === 0 ? 0 : r * 0.85);
      const cy = row * r * 1.48;
      glooCtx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k + Math.PI / 6;
        const px = cx + Math.cos(a) * (r - 2);
        const py = cy + Math.sin(a) * (r - 2);
        if (k === 0) glooCtx.moveTo(px, py);
        else glooCtx.lineTo(px, py);
      }
      glooCtx.closePath();
      glooCtx.stroke();
    }
  }
  const gloo = finalizeTex(glooC, maxAniso, 1.5, 1);

  // 8. Ground micro-detail (neutral bright grayscale multiplied by vertex colors)
  const [grC, grCtx] = makeCanvas(256, 256);
  grCtx.fillStyle = '#e8e8e8';
  grCtx.fillRect(0, 0, 256, 256);
  sprinkleNoise(grCtx, 256, 256, 3600, 0.14, true);
  sprinkleNoise(grCtx, 256, 256, 1800, 0.12, false);
  const groundDetail = finalizeTex(grC, maxAniso, 28, 28);

  // 9. Tropical ocean ripples
  const [waC, waCtx] = makeCanvas(256, 256);
  waCtx.fillStyle = '#1b8ca8';
  waCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    waCtx.strokeStyle = `rgba(180,242,255,${0.08 + Math.random() * 0.14})`;
    waCtx.lineWidth = 1.5 + Math.random() * 2;
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const len = 14 + Math.random() * 28;
    waCtx.beginPath();
    waCtx.moveTo(x, y);
    waCtx.quadraticCurveTo(x + len * 0.5, y - 4, x + len, y);
    waCtx.stroke();
  }
  const water = finalizeTex(waC, maxAniso, 18, 18);

  // 10. Airdrop / supply crate
  const [crC, crCtx] = makeCanvas(256, 256);
  crCtx.fillStyle = '#c83e2b';
  crCtx.fillRect(0, 0, 256, 256);
  crCtx.fillStyle = '#e8b93a';
  crCtx.fillRect(0, 0, 256, 24);
  crCtx.fillRect(0, 232, 256, 24);
  crCtx.fillRect(0, 0, 24, 256);
  crCtx.fillRect(232, 0, 24, 256);
  crCtx.strokeStyle = '#6e1f14';
  crCtx.lineWidth = 6;
  crCtx.strokeRect(26, 26, 204, 204);
  crCtx.fillStyle = '#f8f3e3';
  crCtx.fillRect(62, 108, 132, 40);
  crCtx.fillStyle = '#1f2937';
  crCtx.font = 'bold 26px sans-serif';
  crCtx.textAlign = 'center';
  crCtx.fillText('SUPPLY', 128, 137);
  const crate = finalizeTex(crC, maxAniso, 1, 1);

  // 11. Soft radial contact shadow
  const [shC, shCtx] = makeCanvas(128, 128);
  const shGrad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  shGrad.addColorStop(0, 'rgba(0,0,0,0.52)');
  shGrad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  shGrad.addColorStop(1, 'rgba(0,0,0,0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shC);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.needsUpdate = true;

  const all = [
    concrete,
    stucco,
    corrugated,
    containerRed,
    containerBlue,
    containerAmber,
    wood,
    sandbag,
    gloo,
    groundDetail,
    water,
    crate,
    contactShadow,
  ];

  return {
    concrete,
    stucco,
    corrugated,
    containerRed,
    containerBlue,
    containerAmber,
    wood,
    sandbag,
    gloo,
    groundDetail,
    water,
    crate,
    contactShadow,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
