export type SharedImage = { bitmap: ImageBitmap | null; ready: Promise<void> }

const cache = new Map<string, SharedImage & { refs: number }>()

// decoded off the main thread and kept only while something retains it
export function retainImage(url: string): SharedImage {
  const cached = cache.get(url)
  if (cached) {
    cached.refs++
    return cached
  }
  const entry = { bitmap: null as ImageBitmap | null, refs: 1, ready: Promise.resolve() }
  entry.ready = fetch(url)
    .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(response.statusText))))
    .then((blob) => createImageBitmap(blob))
    .then((bitmap) => {
      if (entry.refs > 0) entry.bitmap = bitmap
      else bitmap.close()
    })
    .catch((error) => console.warn(`Could not load ${url}`, error))
  cache.set(url, entry)
  return entry
}

export function releaseImage(url: string): void {
  const entry = cache.get(url)
  if (!entry || --entry.refs > 0) return
  cache.delete(url)
  entry.bitmap?.close()
}
