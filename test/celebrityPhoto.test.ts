import { describe, expect, it, vi } from 'vitest';
import { downloadCelebrityPhoto } from '../src/celebrityPhoto.js';

const url = 'https://upload.wikimedia.org/wikipedia/commons/example.jpg';

function segment(marker: number, payload: Buffer): Buffer {
  const header = Buffer.from([0xff, marker, 0, 0]);
  header.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([header, payload]);
}

describe('看圖猜名人題圖', () => {
  it('移除 PNG 中繼資料裡的題目姓名', async () => {
    const input = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAAEnRFWHRUaXRsZQBUYXlsb3IgU3dpZnT3Np6LAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC', 'base64');
    const photo = await downloadCelebrityPhoto(url, async () => new Response(new Uint8Array(input)));

    expect(input.toString()).toContain('Taylor Swift');
    expect(photo.file.toString()).not.toContain('Taylor Swift');
    expect(photo.filename).toBe('quiz-photo.png');
  });

  it('保留多段 JPEG 掃描和色彩資料，清除各段的附加資料、縮圖及 EOI 後的內容', async () => {
    const soi = Buffer.from([0xff, 0xd8]);
    const eoi = Buffer.from([0xff, 0xd9]);
    const name = Buffer.from('Taylor Swift');
    const jfif = Buffer.concat([Buffer.from('JFIF\0'), Buffer.from([1, 2, 0, 0, 1, 0, 1, 0, 0])]);
    const thumbnailHeader = Buffer.from(jfif);
    thumbnailHeader.set([2, 2], 12);
    const icc = segment(0xe2, Buffer.concat([Buffer.from('ICC_PROFILE\0'), Buffer.from([1, 1, 23])]));
    const frame = segment(0xc2, Buffer.from([8, 0, 1, 0, 1, 1, 1, 0x11, 0]));
    const firstScan = Buffer.concat([segment(0xda, Buffer.from([1, 1, 0, 0, 0, 0])), Buffer.from([1, 0xff, 0, 0xd9, 0xff, 0xd0, 2])]);
    const secondScan = Buffer.concat([segment(0xda, Buffer.from([1, 1, 0, 1, 63, 0])), Buffer.from([3, 4])]);
    const input = Buffer.concat([
      soi, segment(0xe0, Buffer.concat([thumbnailHeader, name])), icc,
      segment(0xec, Buffer.concat([name, eoi])), frame, firstScan,
      segment(0xee, name), segment(0xfe, name), secondScan, eoi, name,
    ]);
    const fetchPhoto = vi.fn(async () => new Response(new Uint8Array(input)));

    const photo = await downloadCelebrityPhoto(url, fetchPhoto);

    expect(fetchPhoto).toHaveBeenCalledWith(new URL(url), expect.objectContaining({ redirect: 'error' }));
    expect(photo.filename).toBe('quiz-photo.jpg');
    expect(photo.file).toEqual(Buffer.concat([soi, segment(0xe0, jfif), icc, frame, firstScan, secondScan, eoi]));
  });

  it('拒絕缺少 EOI 的 JPEG', async () => {
    const incomplete = Uint8Array.of(0xff, 0xd8, 0xff, 0xda, 0, 2, 1);
    await expect(downloadCelebrityPhoto(url, async () => new Response(incomplete))).rejects.toThrow('Invalid JPEG photo');
  });

  it('無 Content-Length 的圖片超過 2 MiB 時取消串流', async () => {
    const chunk = new Uint8Array(1024 * 1024);
    const pull = vi.fn((controller: ReadableStreamDefaultController<Uint8Array>) => controller.enqueue(chunk));
    const cancel = vi.fn();
    const body = new ReadableStream({ pull, cancel }, { highWaterMark: 0 });

    await expect(downloadCelebrityPhoto(url, async () => new Response(body))).rejects.toThrow('Photo exceeds the size limit');
    expect(pull).toHaveBeenCalledTimes(3);
    expect(cancel).toHaveBeenCalledOnce();
  });
});
