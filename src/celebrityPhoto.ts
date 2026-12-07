const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const JPEG_SOI = Buffer.from([0xff, 0xd8]);
const JPEG_EOI = Buffer.from([0xff, 0xd9]);
const JPEG_FRAME_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const JPEG_TABLE_MARKERS = new Set([0xc4, 0xcc, 0xdb, 0xdc, 0xdd]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_TEXT_CHUNKS = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf']);

export const CELEBRITY_CLOUDINARY_FOLDER = 'gamebuddy-celebrity';

export function isCelebrityPhotoUrl(value: unknown): value is string {
  return typeof value === 'string'
    && /^https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\/v\d+\/gamebuddy-celebrity\/[a-f0-9]{32}\.(?:jpe?g|png)$/.test(value);
}

// 掃描資料中的 FF00 是像素資料，FFD0 到 FFD7 是重新起始標記。
function nextJpegMarker(bytes: Buffer, offset: number): number {
  while (offset < bytes.length) {
    const marker = bytes.indexOf(0xff, offset);
    if (marker === -1) break;
    let codeOffset = marker + 1;
    while (bytes[codeOffset] === 0xff) codeOffset++;
    const code = bytes[codeOffset];
    if (code !== 0 && (code < 0xd0 || code > 0xd7)) return marker;
    offset = codeOffset + 1;
  }
  return -1;
}

function stripJpegMetadata(bytes: Buffer): Buffer {
  const segments: Buffer[] = [JPEG_SOI];
  let sawScan = false;
  for (let offset = JPEG_SOI.length; offset + 1 < bytes.length;) {
    if (bytes[offset] !== 0xff) break;
    while (bytes[offset + 1] === 0xff) offset++;
    const marker = bytes[offset + 1];
    if (marker === 0xd9 && sawScan) return Buffer.concat([...segments, JPEG_EOI]);
    if (marker < 0xc0 || (marker >= 0xd0 && marker <= 0xd9) || offset + 4 > bytes.length) break;
    const length = bytes.readUInt16BE(offset + 2);
    const end = offset + 2 + length;
    if (length < 2 || end > bytes.length) break;

    if (marker === 0xda) {
      const next = nextJpegMarker(bytes, end);
      if (next === -1) break;
      segments.push(bytes.subarray(offset, next));
      sawScan = true;
      offset = next;
      continue;
    }

    const segment = bytes.subarray(offset, end);
    if (JPEG_FRAME_MARKERS.has(marker) || JPEG_TABLE_MARKERS.has(marker)
      || (marker === 0xe2 && segment.length > 18 && segment.toString('latin1', 4, 16) === 'ICC_PROFILE\0'
        && segment[16] >= 1 && segment[16] <= segment[17])
      // Adobe 的固定長度色彩轉換資料用於 CMYK/YCCK，其他 APP14 資料會跳過。
      || (marker === 0xee && segment.length === 16 && segment.toString('latin1', 4, 9) === 'Adobe' && segment[15] <= 2)) {
      segments.push(segment);
    } else if (marker === 0xe0 && segment.length >= 18 && segment.toString('latin1', 4, 9) === 'JFIF\0') {
      const jfif = Buffer.from(segment.subarray(0, 18));
      jfif.writeUInt16BE(16, 2);
      jfif.fill(0, 16); // 保留 JFIF 版本和密度，移除內嵌縮圖。
      segments.push(jfif);
    }
    offset = end;
  }
  throw new Error('Invalid JPEG photo');
}

function stripPngMetadata(bytes: Buffer): Buffer {
  const chunks: Buffer[] = [PNG_SIGNATURE];
  for (let offset = PNG_SIGNATURE.length; offset + 12 <= bytes.length;) {
    const end = offset + 12 + bytes.readUInt32BE(offset);
    if (end > bytes.length) break;
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    if (!PNG_TEXT_CHUNKS.has(type)) chunks.push(bytes.subarray(offset, end));
    if (type === 'IEND') return Buffer.concat(chunks);
    offset = end;
  }
  throw new Error('Invalid PNG photo');
}

export async function downloadCelebrityPhoto(source: string, fetchPhoto: typeof fetch) {
  const url = new URL(source);
  if (url.protocol !== 'https:' || !['upload.wikimedia.org', 'thumb.wikimedia.org'].includes(url.hostname)) {
    throw new Error('Unexpected photo host');
  }
  const response = await fetchPhoto(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
    headers: { 'User-Agent': 'SlackGameBuddy (https://github.com/eric0324/slack-gamebuddy)' },
  });
  if (!response.ok || Number(response.headers.get('content-length')) > MAX_PHOTO_BYTES) {
    await response.body?.cancel();
    throw new Error(`Photo download failed (${response.status})`);
  }
  if (!response.body) throw new Error('Missing photo body');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_PHOTO_BYTES) {
        await reader.cancel();
        throw new Error('Photo exceeds the size limit');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = Buffer.concat(chunks, size);
  if (bytes.subarray(0, JPEG_SOI.length).equals(JPEG_SOI)) {
    return { file: stripJpegMetadata(bytes), filename: 'quiz-photo.jpg' };
  }
  if (bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return { file: stripPngMetadata(bytes), filename: 'quiz-photo.png' };
  }
  throw new Error('Photo is not a JPEG or PNG');
}
