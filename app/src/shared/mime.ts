/**
 * Map a MIME type to a file extension (including the dot), case-insensitively.
 * Returns '' for unknown types.
 */
export function mimeToExt (mime: string | undefined): string {
  if (!mime) return ''
  const map: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/heic': '.heic',
    'image/heif': '.heif',
    'image/avif': '.avif',
    'image/tiff': '.tiff',
    'image/svg+xml': '.svg',
    'image/x-adobe-dng': '.dng',
    'video/mp4': '.mp4',
    'video/quicktime': '.mov',
    'video/webm': '.webm',
    'video/x-msvideo': '.avi',
    'video/x-matroska': '.mkv'
  }
  return map[mime.toLowerCase()] || ''
}
