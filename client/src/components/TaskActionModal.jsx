import { useEffect, useState } from 'react';
import { CloseIcon } from './Icons.jsx';

export default function TaskActionModal({
  title,
  subtitle,
  previewFile,
  comment,
  onCommentChange,
  submitLabel,
  submittingLabel,
  isSubmitting,
  error,
  onConfirm,
  onCancel,
}) {
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewFailed, setPreviewFailed] = useState(false);

  useEffect(() => {
    if (!previewFile) {
      setPreviewUrl('');
      setPreviewFailed(false);
      return undefined;
    }
    const objectUrl = URL.createObjectURL(previewFile);
    setPreviewUrl(objectUrl);
    setPreviewFailed(false);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [previewFile]);

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !isSubmitting) {
        onCancel();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSubmitting, onCancel]);

  function handleSubmit(event) {
    event.preventDefault();
    if (!isSubmitting) {
      onConfirm();
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="action-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
          onCancel();
        }
      }}
    >
      <div className="modal-box modal-box-sm">
        <div className="modal-header">
          <h2 id="action-modal-title" className="modal-title">
            {title}
          </h2>
          <button
            type="button"
            className="btn btn-icon"
            disabled={isSubmitting}
            onClick={onCancel}
            title="Close"
            aria-label="Close"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          {subtitle && <p className="action-modal-subtitle">{subtitle}</p>}

          {previewFile && (
            <div className="upload-preview-wrap">
              {previewUrl && !previewFailed ? (
                <img
                  src={previewUrl}
                  alt={previewFile.name || 'Selected preview'}
                  className="upload-preview-img"
                  onError={() => setPreviewFailed(true)}
                />
              ) : (
                <div className="photo-fallback">Preview unavailable in this browser</div>
              )}
              <p className="photo-meta-line">{previewFile.name}</p>
            </div>
          )}

          {error && (
            <div className="error-banner" role="alert">
              {error}
            </div>
          )}

          <div className="form-field">
            <label className="form-label" htmlFor="task-action-comment">
              Comment <span className="optional-label">(optional)</span>
            </label>
            <textarea
              id="task-action-comment"
              className="textarea-input"
              rows={3}
              maxLength={1000}
              placeholder="Add any site note or remark..."
              value={comment}
              onChange={(e) => onCommentChange(e.target.value)}
              disabled={isSubmitting}
              autoFocus
            />
          </div>

          <div className="action-modal-footer">
            <button
              type="button"
              className="btn"
              disabled={isSubmitting}
              onClick={onCancel}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? submittingLabel : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
