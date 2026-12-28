import { uploader } from "@chatbotx.io/filesystem"

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"])
const TRAILING_SLASHES = /\/+$/

const parseUrl = (value: string): URL | null => {
  try {
    return new URL(value)
  } catch {
    return null
  }
}

/**
 * Turns a presigned storage URL into one a browser (and the image optimizer)
 * can reach.
 *
 * A presigned URL is signed for `S3_ENDPOINT`. When storage runs beside the
 * app on a loopback address, that URL only works on the server itself: for a
 * visitor `localhost` is their own device, and the image optimizer refuses
 * private addresses in production. The public `/storage/*` proxy forwards to
 * the bucket with the storage host — the host the signature was made for — so
 * the same signed query is valid through it.
 *
 * Returned untouched when the endpoint is publicly reachable, when the public
 * storage URL is itself a loopback address, or when anything fails to parse.
 */
export function toReachableSignedUrl(
  signedUrl: string,
  storage: { endpoint?: string; bucket?: string; storageUrl: string },
): string {
  if (!(storage.endpoint && storage.bucket)) {
    return signedUrl
  }
  const endpoint = parseUrl(storage.endpoint)
  const signed = parseUrl(signedUrl)
  const publicBase = parseUrl(storage.storageUrl)
  if (!(endpoint && signed && publicBase)) {
    return signedUrl
  }
  if (
    !LOOPBACK_HOSTS.has(endpoint.hostname) ||
    signed.host !== endpoint.host ||
    LOOPBACK_HOSTS.has(publicBase.hostname)
  ) {
    return signedUrl
  }
  const bucketPrefix = `${endpoint.pathname.replace(TRAILING_SLASHES, "")}/${storage.bucket}/`
  if (!signed.pathname.startsWith(bucketPrefix)) {
    return signedUrl
  }
  const base = storage.storageUrl.replace(TRAILING_SLASHES, "")
  return `${base}/${signed.pathname.slice(bucketPrefix.length)}${signed.search}`
}

/** Presigns a download and makes the result reachable from outside the server. */
export async function presignReachableDownload(
  path: string,
  storageUrl: string,
  expiresInSeconds?: number,
): Promise<string> {
  const signedUrl =
    expiresInSeconds === undefined
      ? await uploader.getPresignedDownload(path)
      : await uploader.getPresignedDownload(path, expiresInSeconds)
  return toReachableSignedUrl(signedUrl, {
    endpoint: uploader.endpoint,
    bucket: uploader.bucketName,
    storageUrl,
  })
}
