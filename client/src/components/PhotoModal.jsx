import { useState } from 'react';
import { formatTimestamp } from '../utils/format.js';

export default function PhotoModal({ task, onDeletePhoto, onClose }) {
  const [confirmingPhotoId, setConfirmingPhotoId] = useState(null);
  const [deletingPhotoId, setDeletingPhotoId] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [failedPhotoIds, setFailedPhotoIds] = useState({});

  const photos = task?.photos || [];

  async function handleConfirmDelete(photoId) {
    setDeleteError('');
    setDeletingPhotoId(photoId);
    try {
      await onDeletePhoto(task.id, photoId);
      setConfirmingPhotoId(null);
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete photo.');
    } finally {
      setDeletingPhotoId(null);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deletingPhotoId) {
          onClose();
        }
      }}
    >
      <div className="modal-box">
        <div className="modal-header">
          <h2 id="photo-modal-title" className="modal-title">
            {task.description}
          </h2>
          <button
            type="button"
            className="btn"
            disabled={Boolean(deletingPhotoId)}
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <div className="modal-body">
          {deleteError && (
            <div className="error-banner" role="alert">
              {deleteError}
            </div>
          )}

          {photos.length === 0 ? (
            <p className="empty-cell">No active photos for this task.</p>
          ) : (
            <div className="photo-grid">
              {photos.map((photo) => {
                const isConfirming = confirmingPhotoId === photo.id;
                const isDeleting = deletingPhotoId === photo.id;
                const hasImageError = Boolean(failedPhotoIds[photo.id]);

                return (
                  <div key={photo.id} className="photo-card">
                    {hasImageError ? (
                      <div className="photo-fallback">
                        Image could not be loaded.{' '}
                        <a href={photo.image_url} target="_blank" rel="noreferrer">
                          Open image
                        </a>
                      </div>
                    ) : (
                      <img
                        src={photo.image_url}
                        alt={photo.comment || task.description}
                        className="photo-img"
                        onError={() =>
                          setFailedPhotoIds((prev) => ({ ...prev, [photo.id]: true }))
                        }
                      />
                    )}

                    {photo.comment && (
                      <p className="photo-comment">Note: {photo.comment}</p>
                    )}

                    <p className="photo-meta-line">Uploaded by: {photo.uploaded_by}</p>
                    <p className="photo-meta-line tabular-nums">
                      Uploaded on: {formatTimestamp(photo.uploaded_at)}
                    </p>

                    <div className="photo-card-actions">
                      {isConfirming ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-danger btn-compact"
                            disabled={isDeleting}
                            onClick={() => handleConfirmDelete(photo.id)}
                          >
                            {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-compact"
                            disabled={isDeleting}
                            onClick={() => setConfirmingPhotoId(null)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-compact"
                          disabled={Boolean(deletingPhotoId)}
                          onClick={() => {
                            setDeleteError('');
                            setConfirmingPhotoId(photo.id);
                          }}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
