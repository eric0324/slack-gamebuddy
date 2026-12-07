import { readFile } from 'node:fs/promises';
import { CELEBRITY_QUESTIONS } from './celebrityQuestions.js';

export const DEFAULT_CELEBRITY_PHOTO_MANIFEST = 'data/celebrity-photos.json';
export const CELEBRITY_CLOUDINARY_FOLDER = 'gamebuddy-celebrity';

export type CelebrityPhotoManifest = Record<string, { sourceUrl: string; imageUrl: string }>;

export function isCelebrityPhotoUrl(value: unknown): value is string {
  return typeof value === 'string'
    && /^https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\/v\d+\/gamebuddy-celebrity\/[a-f0-9]{32}\.(?:jpe?g|png)$/.test(value);
}

export async function readCelebrityPhotoUrls(path: string): Promise<ReadonlyMap<string, string>> {
  const manifest: unknown = JSON.parse(await readFile(path, 'utf8'));
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Invalid celebrity photo manifest');
  }

  const urls = new Map<string, string>();
  const used = new Set<string>();
  for (const { wikidataId, photo } of CELEBRITY_QUESTIONS) {
    const entry = (manifest as Partial<CelebrityPhotoManifest>)[wikidataId];
    if (entry?.sourceUrl !== photo.url || !isCelebrityPhotoUrl(entry.imageUrl) || used.has(entry.imageUrl)) {
      throw new Error('Missing, outdated or duplicate celebrity photo for ' + wikidataId);
    }
    urls.set(wikidataId, entry.imageUrl);
    used.add(entry.imageUrl);
  }
  return urls;
}
