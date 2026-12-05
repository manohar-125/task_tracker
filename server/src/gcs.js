import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Storage } from '@google-cloud/storage';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SIGNED_URL_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
let storageClient = null;

/**
 * Lazily initialize the Google Cloud Storage client from environment configuration.
 * Supports inline JSON credentials (GCS_CREDENTIALS_JSON) or ADC/GOOGLE_APPLICATION_CREDENTIALS.
 */
function getStorageClient() {
  if (storageClient) {
    return storageClient;
  }

  const options = {};
  if (process.env.GCP_PROJECT_ID) {
    options.projectId = process.env.GCP_PROJECT_ID;
  }

  if (process.env.GCS_CREDENTIALS_JSON) {
    try {
      options.credentials = JSON.parse(process.env.GCS_CREDENTIALS_JSON);
    } catch {
      throw new Error('GCS_CREDENTIALS_JSON is not valid JSON.');
    }
  } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    const rawPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    options.keyFilename = path.isAbsolute(rawPath)
      ? rawPath
      : path.resolve(__dirname, '..', rawPath);
  }

  storageClient = new Storage(options);
  return storageClient;
}

function extractGcsObjectLocation(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') {
    return null;
  }
  try {
    const parsed = new URL(imageUrl);
    if (parsed.hostname !== 'storage.googleapis.com') {
      return null;
    }
    const trimmedPath = parsed.pathname.replace(/^\/+/, '');
    const slashIndex = trimmedPath.indexOf('/');
    if (slashIndex <= 0) {
      return null;
    }
    const bucketName = trimmedPath.slice(0, slashIndex);
    const objectName = decodeURIComponent(trimmedPath.slice(slashIndex + 1));
    if (!bucketName || !objectName) {
      return null;
    }
    return { bucketName, objectName };
  } catch {
    return null;
  }
}

/**
 * Generate a temporary V4 signed read URL for a GCS object URL so private buckets
 * can render images directly in the browser. Falls back to the raw URL if signing
 * is unavailable (or if GCS_MAKE_PUBLIC === 'true').
 * @param {string} imageUrl
 * @returns {Promise<string>}
 */
export async function getReadablePhotoUrl(imageUrl) {
  if (process.env.GCS_MAKE_PUBLIC === 'true') {
    return imageUrl;
  }

  const location = extractGcsObjectLocation(imageUrl);
  if (!location) {
    return imageUrl;
  }

  try {
    const storage = getStorageClient();
    const [signedUrl] = await storage
      .bucket(location.bucketName)
      .file(location.objectName)
      .getSignedUrl({
        version: 'v4',
        action: 'read',
        expires: Date.now() + SIGNED_URL_TTL_MS,
      });
    return signedUrl;
  } catch (err) {
    console.warn(`Could not sign GCS URL for ${location.objectName}:`, err.message);
    return imageUrl;
  }
}

/**
 * Upload an image buffer to Google Cloud Storage and return its canonical GCS URL.
 * @param {object} params
 * @param {number} params.taskId
 * @param {{ originalname: string, mimetype: string, buffer: Buffer }} params.file
 * @returns {Promise<string>}
 */
export async function uploadTaskPhoto({ taskId, file }) {
  const bucketName = process.env.GCS_BUCKET_NAME;
  if (!bucketName) {
    throw new Error('GCS_BUCKET_NAME environment variable is not configured.');
  }

  const storage = getStorageClient();
  const bucket = storage.bucket(bucketName);

  const rawExt = path.extname(file.originalname || '').toLowerCase();
  const safeExt = /^\.[a-z0-9]{1,10}$/.test(rawExt) ? rawExt : '.jpg';
  const objectName = `tasks/${taskId}/${Date.now()}-${randomUUID()}${safeExt}`;
  const gcsFile = bucket.file(objectName);

  await gcsFile.save(file.buffer, {
    resumable: false,
    contentType: file.mimetype,
    metadata: {
      cacheControl: 'public, max-age=31536000',
    },
  });

  if (process.env.GCS_MAKE_PUBLIC === 'true') {
    await gcsFile.makePublic();
  }

  return `https://storage.googleapis.com/${bucketName}/${objectName}`;
}
