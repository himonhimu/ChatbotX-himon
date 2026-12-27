const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"])
const TRAILING_SLASHES = /\/+$/

/**
 * Turns a presigned storage URL into one the browser can actually reach.
 *
 * A presigned URL is signed for `S3_ENDPOINT`. When that endpoint is a
 * loopback address (storage running beside the app, as in local/tunnelled
 * setups) the browser cannot use it: from any other device `localhost` is the
 * visitor's own machine, and from an https page it is a blocked cross-origin
 * request. The app already proxies `/storage/*` to the bucket, and that proxy
 * forwards with the storage host — the host the signature was made for — so
 * the same signed query works through it.
 *
 * Any non-loopback endpoint is returned untouched.
 */
export function toBrowserUploadUrl(
  presignedUrl: string,
  storage: { endpoint?: string; bucket: string },
): string {
  if (!storage.endpoint) {
    return presignedUrl
  }
  let endpoint: URL
  let signed: URL
  try {
    endpoint = new URL(storage.endpoint)
    signed = new URL(presignedUrl)
  } catch {
    return presignedUrl
  }
  if (!LOOPBACK_HOSTS.has(endpoint.hostname) || signed.host !== endpoint.host) {
    return presignedUrl
  }
  const bucketPrefix = `${endpoint.pathname.replace(TRAILING_SLASHES, "")}/${storage.bucket}/`
  if (!signed.pathname.startsWith(bucketPrefix)) {
    return presignedUrl
  }
  return `/storage/${signed.pathname.slice(bucketPrefix.length)}${signed.search}`
}
