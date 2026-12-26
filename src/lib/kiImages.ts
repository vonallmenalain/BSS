/**
 * Bilder für den KI Assistenten aufbereiten.
 *
 * Er bekommt eine Fassung in der Grösse, in der er Bilder überhaupt anschaut:
 * Grössere verkleinert der Anbieter ohnehin, und ein Handyfoto von zwölf
 * Megapixeln passte gar nicht durch die Function. Umgerechnet wird hier, im
 * Browser – das Original verlässt das Gerät nicht.
 */

/** Die KI teilt ein Bild in Felder von 28 Pixeln und nimmt davon nur so viele. */
const TILE = 28
const MAX_EDGE = 2576
const MAX_TILES = 4784
/** Breite, bei der die Schrift eines Handy-Screenshots gut lesbar bleibt. */
const READABLE = 1200
/** In so viele Stücke wird ein langer Screenshot höchstens geteilt. */
const MAX_PIECES = 4
/** So gross darf ein Bild höchstens werden – fünf davon passen in eine Frage. */
const TARGET_BYTES = 600_000

export interface ImageSize {
  width: number
  height: number
}

function fits({ width, height }: ImageSize): boolean {
  const across = Math.ceil(width / TILE)
  const down = Math.ceil(height / TILE)
  return Math.max(across, down) * TILE <= MAX_EDGE && across * down <= MAX_TILES
}

function scaled({ width, height }: ImageSize, factor: number): ImageSize {
  return {
    width: Math.max(1, Math.floor(width * factor)),
    height: Math.max(1, Math.floor(height * factor)),
  }
}

/** Die grösste Fassung im selben Seitenverhältnis, die die KI noch ganz anschaut. */
export function fitImage(size: ImageSize): ImageSize {
  if (fits(size)) return size
  let low = 0
  let high = 1
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2
    if (fits(scaled(size, middle))) low = middle
    else high = middle
  }
  return scaled(size, low)
}

export interface ImagePiece {
  top: number
  height: number
  target: ImageSize
}

/**
 * Ein langer Scroll-Screenshot wäre am Stück unlesbar klein. Er wird in Stücke
 * geteilt, die sich etwas überlappen, damit keine Zeile zerschnitten ist.
 * `null`: Dafür bräuchte es zu viele Stücke.
 */
export function cutImage({ width, height }: ImageSize): ImagePiece[] | null {
  const whole = fitImage({ width, height })
  const target = Math.min(width, READABLE)
  if (whole.width >= 0.7 * target) return [{ top: 0, height, target: whole }]

  const piece = Math.floor((MAX_EDGE * width) / target)
  const stride = Math.floor(piece * 0.94)
  const count = Math.ceil((height - piece) / stride) + 1
  if (count > MAX_PIECES) return null
  return Array.from({ length: count }, (_, index) => ({
    top: Math.min(index * stride, height - piece),
    height: piece,
    target: fitImage({ width: target, height: MAX_EDGE }),
  }))
}

/** Die Fassungen eines Bildes für die KI. Wirft, wenn der Browser es nicht öffnen kann. */
export async function imagesForKi(file: File): Promise<Blob[]> {
  const address = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = address
    await image.decode()
    const pieces = cutImage({ width: image.naturalWidth, height: image.naturalHeight })
    if (!pieces) throw new Error('Das Bild ist zu lang.')
    const blobs: Blob[] = []
    // Eines nach dem anderen: Jede Zeichenfläche belegt mehrere Megabyte.
    for (const piece of pieces) blobs.push(await draw(image, piece))
    return blobs
  } finally {
    URL.revokeObjectURL(address)
  }
}

/** Zuerst stärker komprimieren, erst dann verkleinern: Schrift verträgt das eher. */
const ATTEMPTS = [
  { scale: 1, quality: 0.88 },
  { scale: 1, quality: 0.72 },
  { scale: 0.8, quality: 0.72 },
  { scale: 0.65, quality: 0.65 },
  { scale: 0.5, quality: 0.6 },
]

async function draw(image: HTMLImageElement, { top, height, target }: ImagePiece): Promise<Blob> {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Keine Zeichenfläche')
  let blob: Blob | null = null
  let drawn = 0
  for (const { scale, quality } of ATTEMPTS) {
    if (scale !== drawn) {
      const size = scaled(target, scale)
      canvas.width = size.width
      canvas.height = size.height
      // Durchsichtiges würde in einem JPEG schwarz.
      context.fillStyle = '#fff'
      context.fillRect(0, 0, size.width, size.height)
      context.imageSmoothingQuality = 'high'
      context.drawImage(image, 0, top, image.naturalWidth, height, 0, 0, size.width, size.height)
      drawn = scale
    }
    blob = await toJpeg(canvas, quality)
    if (blob.size <= TARGET_BYTES) return blob
  }
  if (!blob) throw new Error('Bild nicht umgewandelt')
  return blob
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Bild nicht umgewandelt'))),
      'image/jpeg',
      quality,
    )
  })
}
