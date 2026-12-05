import { Router } from 'express';
import multer from 'multer';
import { query } from '../db.js';
import { getReadablePhotoUrl, uploadTaskPhoto } from '../gcs.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const ALLOWED_STATUSES = new Set(['Pending', 'In Progress', 'Completed']);
const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES },
  fileFilter(_req, file, cb) {
    if (!file.mimetype || !file.mimetype.startsWith('image/')) {
      return cb(new Error('Only image files are allowed.'));
    }
    return cb(null, true);
  },
});

function parseTaskId(rawId) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }
  return id;
}

function handleSinglePhotoUpload(req, res, next) {
  upload.single('photo')(req, res, (err) => {
    if (!err) {
      return next();
    }
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'Image must be 10 MB or smaller.' });
    }
    return res.status(400).json({ error: err.message || 'Invalid file upload.' });
  });
}

router.use(requireAuth);

/**
 * GET /api/tasks
 * Returns all 57 tasks along with shared photos uploaded by any team member.
 */
router.get('/', async (_req, res, next) => {
  try {
    const [tasksResult, photosResult] = await Promise.all([
      query(
        'SELECT id, discipline, location, description, status, updated_at FROM tasks ORDER BY id ASC'
      ),
      query(
        `SELECT tp.id, tp.task_id, tp.image_url, tp.uploaded_at, u.name AS uploaded_by
         FROM task_photos tp
         INNER JOIN users u ON u.id = tp.uploaded_by
         ORDER BY tp.uploaded_at DESC, tp.id DESC`
      ),
    ]);

    const signedPhotos = await Promise.all(
      photosResult.rows.map(async (photo) => ({
        id: photo.id,
        task_id: photo.task_id,
        image_url: await getReadablePhotoUrl(photo.image_url),
        uploaded_by: photo.uploaded_by,
        uploaded_at: photo.uploaded_at,
      }))
    );

    const photosByTask = new Map();
    for (const photo of signedPhotos) {
      const list = photosByTask.get(photo.task_id) || [];
      list.push(photo);
      photosByTask.set(photo.task_id, list);
    }

    const tasks = tasksResult.rows.map((task) => ({
      ...task,
      photos: photosByTask.get(task.id) || [],
    }));

    return res.json({ tasks });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/tasks/:id/status
 * Updates a task's status ('Pending' | 'In Progress' | 'Completed').
 */
router.patch('/:id/status', async (req, res, next) => {
  try {
    const taskId = parseTaskId(req.params.id);
    if (!taskId) {
      return res.status(400).json({ error: 'Invalid task ID.' });
    }

    const status = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
    if (!ALLOWED_STATUSES.has(status)) {
      return res.status(400).json({
        error: "Status must be 'Pending', 'In Progress', or 'Completed'.",
      });
    }

    const { rows } = await query(
      `UPDATE tasks
       SET status = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING id, discipline, location, description, status, updated_at`,
      [status, taskId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    return res.json({ task: rows[0] });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/tasks/:id/photos
 * Uploads a photo to Google Cloud Storage and records attribution in task_photos.
 */
router.post('/:id/photos', handleSinglePhotoUpload, async (req, res, next) => {
  try {
    const taskId = parseTaskId(req.params.id);
    if (!taskId) {
      return res.status(400).json({ error: 'Invalid task ID.' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided under field "photo".' });
    }

    const taskCheck = await query('SELECT id FROM tasks WHERE id = $1 LIMIT 1', [taskId]);
    if (taskCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    const imageUrl = await uploadTaskPhoto({ taskId, file: req.file });

    const { rows } = await query(
      `INSERT INTO task_photos (task_id, uploaded_by, image_url)
       VALUES ($1, $2, $3)
       RETURNING id, task_id, image_url, uploaded_at`,
      [taskId, req.user.id, imageUrl]
    );

    const readableUrl = await getReadablePhotoUrl(rows[0].image_url);

    return res.status(201).json({
      photo: {
        ...rows[0],
        image_url: readableUrl,
        uploaded_by: req.user.name,
      },
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
