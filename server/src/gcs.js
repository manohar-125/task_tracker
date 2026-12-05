import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Storage } from '@google-cloud/storage';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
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

/**
 * Upload an image buffer to Google Cloud Storage and return its public URL.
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
