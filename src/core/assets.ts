import * as THREE from "three";

export const FONTS = {
  serif: "/fonts/LibertinusSerif-Regular.ttf",
  serifBold: "/fonts/LibertinusSerif-Bold.ttf",
  note: "/fonts/ChelseaMarket-Regular.ttf",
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
  const promise = loader.loadAsync(url).then((texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = maxAnisotropy;
    return texture;
  });
  cache.set(url, { promise, refs: 1 });
  return promise;
}

export function releaseTexture(url: string): void {
  const entry = cache.get(url);
  if (!entry || --entry.refs > 0) return;
  cache.delete(url);
  entry.promise.then((texture) => texture.dispose());
}

export function createVideoTexture(url: string) {
  const video = document.createElement("video");
  video.src = url;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.crossOrigin = "anonymous";
  video.preload = "metadata";

  const texture = new THREE.VideoTexture(video);
  texture.colorSpace = THREE.SRGBColorSpace;

  return {
    texture,
    video,
    dispose() {
      video.pause();
      video.removeAttribute("src");
      video.load();
      texture.dispose();
    },
  };
}
