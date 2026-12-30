import * as THREE from "three";

export const FONTS = {
  serif: "/fonts/LibertinusSerif-Regular.ttf",
  serifBold: "/fonts/LibertinusSerif-Bold.ttf",
  note: "/fonts/Caveat.ttf",
};

const loader = new THREE.TextureLoader();
const cache = new Map<string, { promise: Promise<THREE.Texture>; refs: number }>();
let maxAnisotropy = 1;

export function setMaxAnisotropy(n: number): void {
  maxAnisotropy = n;
}

export function loadTexture(url: string): Promise<THREE.Texture> {
  const cached = cache.get(url);
  if (cached) {
    cached.refs++;
    return cached.promise;
  }
  const promise = loader.loadAsync(url).then(async (texture) => {
    await (texture.image as HTMLImageElement).decode() // otherwise the upload decodes on the main thread
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = maxAnisotropy;
    return texture;
  });
  cache.set(url, { promise, refs: 1 });
  return promise;
}

export type WoodMaps = { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture };

// tileable maps shared by every user; scale the grain through geometry UVs, not texture.repeat
export async function loadWood(wood: "walnut"): Promise<WoodMaps> {
  const [map, normalMap, roughnessMap] = await Promise.all(
    ["color", "normal", "roughness"].map((name) => loadTexture(`/desk/${wood}/${name}.jpg`)),
  );
  normalMap.colorSpace = roughnessMap.colorSpace = THREE.NoColorSpace;
  for (const texture of [map, normalMap, roughnessMap]) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return { map, normalMap, roughnessMap };
}

export function releaseTexture(url: string): void {
  const entry = cache.get(url);
  if (!entry || --entry.refs > 0) return;
  cache.delete(url);
  entry.promise.then((texture) => texture.dispose());
}
