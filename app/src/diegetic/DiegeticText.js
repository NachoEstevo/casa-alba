import * as THREE from 'three';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Creates a crisp high-DPI 3D editorial architectural plaque sprite/plane.
 */
export function createEditorialLabelMesh(
  title,
  subtitle = '',
  { worldWidth = 0.52, active = false, depthTest = false } = {}
) {
  const w = 512;
  const h = subtitle ? 136 : 92;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, w, h);
  roundRect(ctx, 8, 8, w - 16, h - 16, 22);
  ctx.fillStyle = active ? 'rgba(32, 26, 20, 0.90)' : 'rgba(18, 15, 12, 0.82)';
  ctx.fill();
  ctx.lineWidth = active ? 2.5 : 1.5;
  ctx.strokeStyle = active ? 'rgba(244, 211, 150, 0.85)' : 'rgba(244, 211, 150, 0.36)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8f3eb';
  ctx.font = '500 34px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(title, w / 2, subtitle ? h * 0.38 : h * 0.51, w - 48);

  if (subtitle) {
    ctx.fillStyle = '#d4b783';
    ctx.font = '400 20px Inter, -apple-system, sans-serif';
    ctx.fillText(subtitle, w / 2, h * 0.70, w - 48);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const worldHeight = worldWidth * (h / w);
  const geo = new THREE.PlaneGeometry(worldWidth, worldHeight);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthTest,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 20;
  mesh.raycast = () => {};
  return mesh;
}
