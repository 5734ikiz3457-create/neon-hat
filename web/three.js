// Three.js'i CDN'den çeker; erişilemezse klasördeki kopyadan yükler.
let mod;
try {
  mod = await import('https://cdn.jsdelivr.net/npm/three@0.168.0/build/three.module.js');
} catch {
  mod = await import('./vendor/three.module.js');
}
export const THREE = mod;
