import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { getAssetBlob, storeAssetBlob } from '../io/storage';

const loadedModelCache = new Map<string, THREE.Group>();

let gltfLoader: GLTFLoader | null = null;
function getGLTFLoader(): GLTFLoader {
  if (!gltfLoader) {
    gltfLoader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    gltfLoader.setDRACOLoader(draco);
  }
  return gltfLoader;
}

/**
 * Normalizes an imported 3D scene so its bottom sits at y=0, centered in XZ,
 * and returns its natural dimensions in meters.
 */
function normalizeImportedObject(root: THREE.Object3D): { group: THREE.Group; w: number; h: number; d: number } {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  // Auto-scale mm or cm exports into realistic meters
  let scale = 1;
  if (maxDim > 40) scale = 0.001;
  else if (maxDim > 5) scale = 0.01;

  const wrapper = new THREE.Group();
  root.scale.multiplyScalar(scale);
  root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  wrapper.add(root);

  return {
    group: wrapper,
    w: Math.max(0.05, Math.min(6, size.x * scale)),
    h: Math.max(0.05, Math.min(4, size.y * scale)),
    d: Math.max(0.05, Math.min(6, size.z * scale)),
  };
}

export async function importExternal3DFile(
  file: File,
): Promise<{ hash: string; name: string; w: number; h: number; d: number }> {
  if (file.size > 25 * 1024 * 1024) {
    throw new Error('Arquivo acima de 25 MB. Otimize o GLB/OBJ antes de importar.');
  }
  const { hash } = await storeAssetBlob(file);
  const loaded = await loadAssetGroupByHash(hash);
  if (!loaded) throw new Error('Falha ao interpretar geometria 3D.');

  const box = new THREE.Box3().setFromObject(loaded);
  const size = new THREE.Vector3();
  box.getSize(size);
  return {
    hash,
    name: file.name.replace(/\.(glb|gltf|obj)$/i, '').slice(0, 50),
    w: Math.max(0.05, Math.round(size.x * 100) / 100),
    h: Math.max(0.05, Math.round(size.y * 100) / 100),
    d: Math.max(0.05, Math.round(size.z * 100) / 100),
  };
}

export async function loadAssetGroupByHash(hash: string): Promise<THREE.Group | null> {
  const cached = loadedModelCache.get(hash);
  if (cached) return cached.clone(true);

  const rec = await getAssetBlob(hash);
  if (!rec) return null;

  const isObj = /\.obj$/i.test(rec.filename);
  let normalized: THREE.Group;

  if (isObj) {
    const text = await rec.blob.text();
    const obj = new OBJLoader().parse(text);
    normalized = normalizeImportedObject(obj).group;
  } else {
    const buf = await rec.blob.arrayBuffer();
    const gltf = await getGLTFLoader().parseAsync(buf, '');
    normalized = normalizeImportedObject(gltf.scene).group;
  }

  loadedModelCache.set(hash, normalized);
  return normalized.clone(true);
}
