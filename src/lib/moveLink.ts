import type { EshterakinoExport } from './export.ts'

/**
 * The parcel that travels from the old address to the new one inside a link.
 * It sits after the `#`, which browsers never send to a server. No sync key or
 * device token goes in: synced users get a one-time code that expires instead.
 */
export interface MoveParcel {
  v: 1
  data: EshterakinoExport
  /** one-time code that connects the new address to the same synced space */
  code?: string
  /** was synced, whether or not a code could be issued */
  synced?: boolean
  /** was signed in: the session cookie cannot travel, so they sign in again */
  account?: boolean
  /** turned anonymous analytics off, and that choice has to travel too */
  noAnalytics?: boolean
}

/** Longer links than this are not safe in every browser. */
export const MAX_PARCEL = 900_000

async function pipe(bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(through)).arrayBuffer())
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
}

/** `z` marks gzip, `j` plain JSON for browsers without CompressionStream. */
export async function packParcel(parcel: MoveParcel): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(parcel))
  const packed =
    typeof CompressionStream === 'undefined'
      ? 'j' + toBase64(bytes)
      : 'z' + toBase64(await pipe(bytes, new CompressionStream('gzip')))
  if (packed.length > MAX_PARCEL) throw new Error('parcel too large')
  return packed
}

/** Accepts the parcel itself or a whole pasted link. Anything unreadable is null. */
export async function unpackParcel(text: string): Promise<MoveParcel | null> {
  const packed = text.trim().split('#').pop() ?? ''
  if (packed.length > MAX_PARCEL || !/^[zj][\w-]+$/.test(packed)) return null
  try {
    const bytes = fromBase64(packed.slice(1))
    const json = new TextDecoder().decode(
      packed[0] === 'z' ? await pipe(bytes, new DecompressionStream('gzip')) : bytes,
    )
    const parcel = JSON.parse(json) as MoveParcel
    if (parcel?.v !== 1 || !Array.isArray(parcel.data?.subscriptions)) return null
    return parcel
  } catch {
    return null
  }
}
