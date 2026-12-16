type Entry = { image: HTMLImageElement; ready: boolean; listeners: Set<() => void> }

const cache = new Map<string, Entry>()

// Returns the image once decoded; otherwise null and `onReady` fires when it arrives.
export function getImage(url: string, onReady?: () => void): HTMLImageElement | null {
  let entry = cache.get(url)
  if (!entry) {
    const image = new Image()
    const created: Entry = { image, ready: false, listeners: new Set() }
    entry = created
    cache.set(url, created)
    image.onload = () => {
      created.ready = true
      created.listeners.forEach((listener) => listener())
      created.listeners.clear()
    }
    image.src = url
  }
  if (entry.ready) return entry.image
  if (onReady) entry.listeners.add(onReady)
  return null
}
