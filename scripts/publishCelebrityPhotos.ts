import { createHmac, randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { downloadCelebrityPhoto } from '../src/celebrityPhoto.js';
import {
  CELEBRITY_CLOUDINARY_FOLDER, DEFAULT_CELEBRITY_PHOTO_MANIFEST, isCelebrityPhotoUrl,
  type CelebrityPhotoManifest,
} from '../src/celebrityPhotoUrls.js';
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
  const cloud = CLOUDINARY_CLOUD_NAME ?? url?.hostname;
  const key = CLOUDINARY_API_KEY ?? decodeURIComponent(url?.username ?? '');
  const secret = CLOUDINARY_API_SECRET ?? decodeURIComponent(url?.password ?? '');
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
  return { sourceUrl: question.photo.url, imageUrl };
}

async function main() {
  const { values } = parseArgs({ options: { sample: { type: 'boolean' } } });
  const config = readCloudinaryConfig();
  if (values.sample) {
    const { imageUrl } = await publish(CELEBRITY_QUESTIONS[0], config);
    console.log(imageUrl);
    return;
  }

  const manifest: CelebrityPhotoManifest = {};
  const failures: string[] = [];
  for (let offset = 0; offset < CELEBRITY_QUESTIONS.length; offset += 6) {
    const batch = CELEBRITY_QUESTIONS.slice(offset, offset + 6);
    const results = await Promise.allSettled(batch.map((question) => publish(question, config)));
    results.forEach((result, index) => {
      const { wikidataId } = batch[index];
      if (result.status === 'fulfilled') manifest[wikidataId] = result.value;
      else failures.push(wikidataId + ' ' + (result.reason instanceof Error ? result.reason.message : 'Publish failed'));
    });
    const processed = Math.min(offset + batch.length, CELEBRITY_QUESTIONS.length);
    if (processed % 30 === 0 || processed === CELEBRITY_QUESTIONS.length) {
      console.log('Checked ' + processed + '/' + CELEBRITY_QUESTIONS.length + ' photos');
    }
  }
  if (failures.length) throw new Error(failures.join('\n'));

  const destination = process.env.CELEBRITY_PHOTO_MANIFEST ?? DEFAULT_CELEBRITY_PHOTO_MANIFEST;
  const temporary = destination + '.' + randomUUID() + '.tmp';
  await mkdir(dirname(destination), { recursive: true });
  try {
    await writeFile(temporary, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
  console.log('Published ' + Object.keys(manifest).length + ' anonymous photos');
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Photo publishing failed');
  process.exitCode = 1;
}
