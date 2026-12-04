const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const JPEG_SOI = Buffer.from([0xff, 0xd8]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_TEXT_CHUNKS = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf']);

// 保留像素資料與色彩描述，拿掉可能含有姓名的 EXIF、XMP、IPTC 和註解。
function stripJpegMetadata(bytes: Buffer): Buffer {
  const segments: Buffer[] = [JPEG_SOI];
  for (let offset = 2; offset + 4 <= bytes.length;) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1];
    if (marker === 0xda) return Buffer.concat([...segments, bytes.subarray(offset)]);
    const length = bytes.readUInt16BE(offset + 2);
    const end = offset + 2 + length;
    if (length < 2 || end > bytes.length) break;
    if (marker !== 0xe1 && marker !== 0xed && marker !== 0xfe) segments.push(bytes.subarray(offset, end));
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
    signal: AbortSignal.timeout(8_000),
    headers: { 'User-Agent': 'SlackGameBuddy (https://github.com/eric0324/slack-gamebuddy)' },
  });
  if (!response.ok || Number(response.headers.get('content-length')) > MAX_PHOTO_BYTES) {
    await response.body?.cancel();
    throw new Error(`Photo download failed (${response.status})`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_PHOTO_BYTES) throw new Error('Photo exceeds the size limit');
  if (bytes.subarray(0, JPEG_SOI.length).equals(JPEG_SOI)) {
    return { file: stripJpegMetadata(bytes), filename: 'quiz-photo.jpg' };
  }
  if (bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return { file: stripPngMetadata(bytes), filename: 'quiz-photo.png' };
  }
  throw new Error('Photo is not a JPEG or PNG');
}
