import { createHmac, randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { CELEBRITY_CLOUDINARY_FOLDER, downloadCelebrityPhoto, isCelebrityPhotoUrl } from '../src/celebrityPhoto.js';
import { CELEBRITY_QUESTIONS, type CelebrityQuestion } from '../src/celebrityQuestions.js';

function readCloudinaryConfig() {
  const { CLOUDINARY_URL, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  let url: URL | undefined;
  if (CLOUDINARY_URL) {
    try {
      url = new URL(CLOUDINARY_URL);
      if (url.protocol !== 'cloudinary:') throw new Error();
    } catch {
      throw new Error('CLOUDINARY_URL must be a valid cloudinary:// URL');
    }
  }
  const cloud = CLOUDINARY_CLOUD_NAME || url?.hostname;
  const key = CLOUDINARY_API_KEY || decodeURIComponent(url?.username ?? '');
  const secret = CLOUDINARY_API_SECRET || decodeURIComponent(url?.password ?? '');
  if (!cloud || !/^[a-z0-9_-]+$/.test(cloud) || !key || !secret) {
    throw new Error('Set CLOUDINARY_URL or CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET');
  }
  return { cloud, key, secret };
}

async function publish(question: CelebrityQuestion, config: ReturnType<typeof readCloudinaryConfig>) {
  const photo = await downloadCelebrityPhoto(question.photo.url, fetch);
  const digest = createHmac('sha256', config.secret)
    .update(question.wikidataId).update('\0').update(photo.file).digest('hex').slice(0, 32);
  const publicId = CELEBRITY_CLOUDINARY_FOLDER + '/' + digest;
  const mime = photo.filename.endsWith('.png') ? 'image/png' : 'image/jpeg';
  const form = new FormData();
  form.set('file', new Blob([new Uint8Array(photo.file)], { type: mime }), photo.filename);
  form.set('public_id', publicId);
  form.set('filename_override', 'quiz-photo');
  form.set('overwrite', 'false');
  const response = await fetch('https://api.cloudinary.com/v1_1/' + config.cloud + '/image/upload', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(config.key + ':' + config.secret).toString('base64') },
    body: form,
    redirect: 'error',
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('Cloudinary upload failed (' + response.status + ')');
  }
  const asset: { public_id?: string; secure_url?: string } = await response.json();
  const imageUrl = asset.secure_url;
  if (asset.public_id !== publicId || !isCelebrityPhotoUrl(imageUrl)
    || !new URL(imageUrl).pathname.startsWith('/' + config.cloud + '/image/upload/')) {
    throw new Error('Cloudinary returned an unexpected image URL');
  }

  const delivered = await fetch(imageUrl, { redirect: 'error', signal: AbortSignal.timeout(12_000) });
  if (!delivered.ok || delivered.headers.get('content-type') !== mime) {
    await delivered.body?.cancel();
    throw new Error('Cloudinary image could not be read (' + delivered.status + ')');
  }
  if (!Buffer.from(await delivered.arrayBuffer()).equals(photo.file)) {
    throw new Error('Cloudinary image does not match the sanitized upload');
  }
  return imageUrl;
}

function updatePhotoUrls(source: string, urls: ReadonlyMap<string, string>) {
  const seen = new Set<string>();
  const updated = source.replace(/^    wikidataId: "(Q\d+)",\r?\n[\s\S]*?^  },(?=\r?$)/gm, (entry, id: string) => {
    const url = urls.get(id);
    const urlLine = /^      imageUrl: "[^"\r\n]*",(?=\r?$)/m;
    if (!url || seen.has(id) || !urlLine.test(entry)) throw new Error('Invalid photo entry for ' + id);
    seen.add(id);
    return entry.replace(urlLine, () => '      imageUrl: ' + JSON.stringify(url) + ',');
  });
  if (seen.size !== urls.size) throw new Error('Some published photos do not match the question bank');
  return updated;
}

async function main() {
  const { values } = parseArgs({ options: { sample: { type: 'boolean' } } });
  const config = readCloudinaryConfig();
  if (values.sample) {
    console.log(await publish(CELEBRITY_QUESTIONS[0], config));
    return;
  }

  const destination = new URL('../src/celebrityQuestions.ts', import.meta.url);
  const source = await readFile(destination, 'utf8');
  const urls = new Map<string, string>();
  const failures: string[] = [];
  for (let offset = 0; offset < CELEBRITY_QUESTIONS.length; offset += 6) {
    const batch = CELEBRITY_QUESTIONS.slice(offset, offset + 6);
    const results = await Promise.allSettled(batch.map((question) => publish(question, config)));
    results.forEach((result, index) => {
      const { wikidataId } = batch[index];
      if (result.status === 'fulfilled') urls.set(wikidataId, result.value);
      else failures.push(wikidataId + ' ' + (result.reason instanceof Error ? result.reason.message : 'Publish failed'));
    });
    const processed = Math.min(offset + batch.length, CELEBRITY_QUESTIONS.length);
    if (processed % 30 === 0 || processed === CELEBRITY_QUESTIONS.length) {
      console.log('Checked ' + processed + '/' + CELEBRITY_QUESTIONS.length + ' photos');
    }
  }
  if (failures.length) throw new Error(failures.join('\n'));

  const updated = updatePhotoUrls(source, urls);
  if (updated !== source) {
    const temporary = new URL('celebrityQuestions.' + randomUUID() + '.tmp', destination);
    try {
      await writeFile(temporary, updated, { flag: 'wx' });
      if (await readFile(destination, 'utf8') !== source) {
        throw new Error('The question bank changed while publishing. Run the command again.');
      }
      await rename(temporary, destination);
    } finally {
      await rm(temporary, { force: true });
    }
  }
  console.log('Verified ' + urls.size + ' anonymous photos in src/celebrityQuestions.ts');
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Photo publishing failed');
  process.exitCode = 1;
}
