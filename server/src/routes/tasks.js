import { Router } from 'express';
import multer from 'multer';
import { ensureSchema, pool, query } from '../db.js';
import { getReadablePhotoUrl, uploadTaskPhoto } from '../gcs.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const ALLOWED_STATUSES = new Set(['Pending', 'In Progress', 'Completed']);
const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_COMMENT_LENGTH = 1000;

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

function parsePositiveInt(rawId) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }
  return id;
}

function parseOptionalComment(rawComment) {
  if (rawComment === undefined || rawComment === null) {
    return { value: null };
  }
  if (typeof rawComment !== 'string') {
    return { error: 'Comment must be text.' };
  }
  const trimmed = rawComment.trim();
  if (trimmed.length > MAX_COMMENT_LENGTH) {
    return { error: `Comment must be ${MAX_COMMENT_LENGTH} characters or fewer.` };
  }
  return { value: trimmed || null };
}

async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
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
router.use(async (_req, _res, next) => {
  try {
    await ensureSchema();
    next();
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/tasks
 * Returns all 57 tasks with last-updater metadata and active (non-deleted) photos.
 */
router.get('/', async (_req, res, next) => {
  try {
    const [tasksResult, photosResult] = await Promise.all([
      query(
        `SELECT t.id, t.discipline, t.location, t.description, t.status,
                t.last_action, t.last_comment, t.updated_at,
                u.name AS last_updated_by
         FROM tasks t
         LEFT JOIN users u ON u.id = t.last_updated_by
         ORDER BY t.id ASC`
      ),
      query(
        `SELECT tp.id, tp.task_id, tp.image_url, tp.comment, tp.uploaded_at,
                u.name AS uploaded_by
         FROM task_photos tp
         INNER JOIN users u ON u.id = tp.uploaded_by
         WHERE tp.deleted_at IS NULL
         ORDER BY tp.uploaded_at DESC, tp.id DESC`
      ),
    ]);

    const signedPhotos = await Promise.all(
      photosResult.rows.map(async (photo) => ({
        id: photo.id,
        task_id: photo.task_id,
        image_url: await getReadablePhotoUrl(photo.image_url),
        comment: photo.comment,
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
 * Updates a task's status with an optional comment and records last updater + audit log.
 */
router.patch('/:id/status', async (req, res, next) => {
  try {
    const taskId = parsePositiveInt(req.params.id);
    if (!taskId) {
      return res.status(400).json({ error: 'Invalid task ID.' });
    }

    const status = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
    if (!ALLOWED_STATUSES.has(status)) {
      return res.status(400).json({
        error: "Status must be 'Pending', 'In Progress', or 'Completed'.",
      });
    }

    const parsedComment = parseOptionalComment(req.body?.comment);
    if (parsedComment.error) {
      return res.status(400).json({ error: parsedComment.error });
    }

    const lastAction = `Status → ${status}`;
    const updatedTask = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `UPDATE tasks
         SET status = $1,
             last_updated_by = $2,
             last_action = $3,
             last_comment = $4,
             updated_at = NOW()
         WHERE id = $5
         RETURNING id, discipline, location, description, status, last_action, last_comment, updated_at`,
        [status, req.user.id, lastAction, parsedComment.value, taskId]
      );

      if (rows.length === 0) {
        return null;
      }

      await client.query(
        `INSERT INTO task_updates (task_id, user_id, action_type, status, comment)
         VALUES ($1, $2, 'status_change', $3, $4)`,
        [taskId, req.user.id, status, parsedComment.value]
      );

      return {
        ...rows[0],
        last_updated_by: req.user.name,
      };
    });

    if (!updatedTask) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    return res.json({ task: updatedTask });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/tasks/:id/photos
 * Uploads a photo to Google Cloud Storage with optional comment and updates task audit fields.
 */
router.post('/:id/photos', handleSinglePhotoUpload, async (req, res, next) => {
  try {
    const taskId = parsePositiveInt(req.params.id);
    if (!taskId) {
      return res.status(400).json({ error: 'Invalid task ID.' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided under field "photo".' });
    }

    const parsedComment = parseOptionalComment(req.body?.comment);
    if (parsedComment.error) {
      return res.status(400).json({ error: parsedComment.error });
    }

    const taskCheck = await query('SELECT id FROM tasks WHERE id = $1 LIMIT 1', [taskId]);
    if (taskCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    const imageUrl = await uploadTaskPhoto({ taskId, file: req.file });

    const result = await withTransaction(async (client) => {
      const photoRes = await client.query(
        `INSERT INTO task_photos (task_id, uploaded_by, image_url, comment)
         VALUES ($1, $2, $3, $4)
         RETURNING id, task_id, image_url, comment, uploaded_at`,
        [taskId, req.user.id, imageUrl, parsedComment.value]
      );
      const insertedPhoto = photoRes.rows[0];

      const taskRes = await client.query(
        `UPDATE tasks
         SET last_updated_by = $1,
             last_action = 'Photo uploaded',
             last_comment = $2,
             updated_at = NOW()
         WHERE id = $3
         RETURNING id, status, last_action, last_comment, updated_at`,
        [req.user.id, parsedComment.value, taskId]
      );

      await client.query(
        `INSERT INTO task_updates (task_id, user_id, action_type, comment, photo_id)
         VALUES ($1, $2, 'photo_upload', $3, $4)`,
        [taskId, req.user.id, parsedComment.value, insertedPhoto.id]
      );

      return {
        photo: {
          ...insertedPhoto,
          uploaded_by: req.user.name,
        },
        task: {
          ...taskRes.rows[0],
          last_updated_by: req.user.name,
        },
      };
    });

    const readableUrl = await getReadablePhotoUrl(imageUrl);

    return res.status(201).json({
      ...result,
      photo: {
        ...result.photo,
        image_url: readableUrl,
      },
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/tasks/:id/photos/:photoId
 * Soft-deletes a photo while preserving uploader and deleter audit trail in the database.
 */
router.delete('/:id/photos/:photoId', async (req, res, next) => {
  try {
    const taskId = parsePositiveInt(req.params.id);
    const photoId = parsePositiveInt(req.params.photoId);
    if (!taskId || !photoId) {
      return res.status(400).json({ error: 'Invalid task ID or photo ID.' });
    }

    const result = await withTransaction(async (client) => {
      const photoRes = await client.query(
        `UPDATE task_photos
         SET deleted_by = $1, deleted_at = NOW()
         WHERE id = $2 AND task_id = $3 AND deleted_at IS NULL
         RETURNING id`,
        [req.user.id, photoId, taskId]
      );

      if (photoRes.rows.length === 0) {
        return null;
      }

      const taskRes = await client.query(
        `UPDATE tasks
         SET last_updated_by = $1,
             last_action = 'Photo deleted',
             last_comment = NULL,
             updated_at = NOW()
         WHERE id = $2
         RETURNING id, status, last_action, last_comment, updated_at`,
        [req.user.id, taskId]
      );

      await client.query(
        `INSERT INTO task_updates (task_id, user_id, action_type, photo_id)
         VALUES ($1, $2, 'photo_delete', $3)`,
        [taskId, req.user.id, photoId]
      );

      return {
        deletedPhotoId: photoId,
        task: {
          ...taskRes.rows[0],
          last_updated_by: req.user.name,
        },
      };
    });

    if (!result) {
      return res.status(404).json({ error: 'Photo not found or already deleted.' });
    }

    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

export default router;
