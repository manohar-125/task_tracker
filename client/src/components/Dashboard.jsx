import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteTaskPhoto,
  fetchTasks,
  updateTaskStatus,
  uploadTaskPhoto,
} from '../api.js';
import { formatTimestamp } from '../utils/format.js';
import {
  CameraIcon,
  CloseIcon,
  EyeIcon,
  FilterIcon,
  LogOutIcon,
  MapPinIcon,
  SearchIcon,
  UserIcon,
} from './Icons.jsx';
import PhotoModal from './PhotoModal.jsx';
import ServerWakeBanner from './ServerWakeBanner.jsx';
import TaskActionModal from './TaskActionModal.jsx';

const STATUS_OPTIONS = ['Pending', 'In Progress', 'Completed'];

const STATUS_BORDER_CLASS = {
  Pending: 'mobile-card-pending',
  'In Progress': 'mobile-card-in-progress',
  Completed: 'mobile-card-completed',
};

export default function Dashboard({ session, onLogout }) {
  const [tasks, setTasks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDiscipline, setSelectedDiscipline] = useState('ALL');
  const [activePhotoTaskId, setActivePhotoTaskId] = useState(null);

  const [pendingStatusChange, setPendingStatusChange] = useState(null);
  const [statusComment, setStatusComment] = useState('');
  const [isSavingStatus, setIsSavingStatus] = useState(false);
  const [statusModalError, setStatusModalError] = useState('');

  const [pendingPhotoUpload, setPendingPhotoUpload] = useState(null);
  const [uploadComment, setUploadComment] = useState('');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [uploadModalError, setUploadModalError] = useState('');

  const sharedFileInputRef = useRef(null);
  const uploadTargetTaskRef = useRef(null);

  const loadTasks = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const data = await fetchTasks(session.token);
      setTasks(Array.isArray(data.tasks) ? data.tasks : []);
    } catch (err) {
      if (err.status === 401) {
        onLogout();
        return;
      }
      setError(err.message || 'Failed to load tasks.');
    } finally {
      setIsLoading(false);
    }
  }, [session.token, onLogout]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const disciplines = useMemo(() => {
    const unique = [];
    const seen = new Set();
    for (const task of tasks) {
      if (!seen.has(task.discipline)) {
        seen.add(task.discipline);
        unique.push(task.discipline);
      }
    }
    return unique;
  }, [tasks]);

  const kpis = useMemo(() => {
    let completed = 0;
    let pending = 0;
    let inProgress = 0;
    for (const task of tasks) {
      if (task.status === 'Completed') {
        completed += 1;
      } else if (task.status === 'In Progress') {
        inProgress += 1;
      } else {
        pending += 1;
      }
    }
    return { completed, pending, inProgress };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (selectedDiscipline !== 'ALL' && task.discipline !== selectedDiscipline) {
        return false;
      }
      if (normalizedSearch && !task.description.toLowerCase().includes(normalizedSearch)) {
        return false;
      }
      return true;
    });
  }, [tasks, selectedDiscipline, searchQuery]);

  const activePhotoTask = useMemo(
    () => tasks.find((t) => t.id === activePhotoTaskId) || null,
    [tasks, activePhotoTaskId]
  );

  function mergeTaskUpdate(taskId, updatedTask, updatePhotos) {
    setTasks((prev) =>
      prev.map((task) => {
        if (task.id !== taskId) {
          return task;
        }
        return {
          ...task,
          status: updatedTask?.status ?? task.status,
          last_updated_by: updatedTask?.last_updated_by ?? task.last_updated_by,
          last_action: updatedTask?.last_action ?? task.last_action,
          last_comment:
            updatedTask && 'last_comment' in updatedTask
              ? updatedTask.last_comment
              : task.last_comment,
          updated_at: updatedTask?.updated_at ?? task.updated_at,
          photos: updatePhotos ? updatePhotos(task.photos || []) : task.photos,
        };
      })
    );
  }

  function handleStatusSelect(task, nextStatus) {
    if (!task || task.status === nextStatus) {
      return;
    }
    setStatusModalError('');
    setStatusComment('');
    setPendingStatusChange({ task, nextStatus });
  }

  async function handleConfirmStatusChange() {
    if (!pendingStatusChange) {
      return;
    }
    const { task, nextStatus } = pendingStatusChange;

    setStatusModalError('');
    setIsSavingStatus(true);
    try {
      const data = await updateTaskStatus(session.token, task.id, nextStatus, statusComment);
      mergeTaskUpdate(task.id, data.task);
      setPendingStatusChange(null);
      setStatusComment('');
    } catch (err) {
      if (err.status === 401) {
        onLogout();
        return;
      }
      setStatusModalError(err.message || 'Failed to update task status.');
    } finally {
      setIsSavingStatus(false);
    }
  }

  function triggerFilePicker(task) {
    uploadTargetTaskRef.current = task;
    if (sharedFileInputRef.current) {
      sharedFileInputRef.current.click();
    }
  }

  function handleSharedFileSelected(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    const task = uploadTargetTaskRef.current;
    uploadTargetTaskRef.current = null;
    if (!file || !task) {
      return;
    }

    setUploadModalError('');
    setUploadComment('');
    setPendingPhotoUpload({ task, file });
  }

  async function handleConfirmPhotoUpload() {
    if (!pendingPhotoUpload) {
      return;
    }
    const { task, file } = pendingPhotoUpload;

    setUploadModalError('');
    setIsUploadingPhoto(true);
    try {
      const data = await uploadTaskPhoto(session.token, task.id, file, uploadComment);
      mergeTaskUpdate(
        task.id,
        data.task,
        (photos) => (data.photo ? [data.photo, ...photos] : photos)
      );
      setPendingPhotoUpload(null);
      setUploadComment('');
    } catch (err) {
      if (err.status === 401) {
        onLogout();
        return;
      }
      setUploadModalError(err.message || 'Failed to upload photo.');
    } finally {
      setIsUploadingPhoto(false);
    }
  }

  async function handleDeletePhoto(taskId, photoId) {
    try {
      const data = await deleteTaskPhoto(session.token, taskId, photoId);
      mergeTaskUpdate(taskId, data.task, (photos) =>
        photos.filter((photo) => photo.id !== photoId)
      );
    } catch (err) {
      if (err.status === 401) {
        onLogout();
        return;
      }
      throw err;
    }
  }

  function renderStatusSelect(task) {
    return (
      <select
        className="select-input status-select"
        aria-label={`Status for ${task.description}`}
        value={task.status}
        onChange={(e) => handleStatusSelect(task, e.target.value)}
      >
        {STATUS_OPTIONS.map((statusOption) => (
          <option key={statusOption} value={statusOption}>
            {statusOption}
          </option>
        ))}
      </select>
    );
  }

  function renderPhotoButtons(task) {
    const photoCount = task.photos?.length || 0;
    const isUploadingThisTask =
      isUploadingPhoto && pendingPhotoUpload?.task.id === task.id;

    return (
      <>
        <button
          type="button"
          className={`btn btn-primary action-btn ${isUploadingThisTask ? '' : 'btn-icon'}`}
          disabled={isUploadingThisTask}
          onClick={() => triggerFilePicker(task)}
          title="Upload photo"
          aria-label={`Upload photo for ${task.description}`}
        >
          {isUploadingThisTask ? 'Uploading...' : <CameraIcon size={16} />}
        </button>
        <button
          type="button"
          className={`btn action-btn btn-icon-count tabular-nums ${photoCount === 0 ? 'btn-muted-count' : ''}`}
          disabled={photoCount === 0}
          onClick={() => setActivePhotoTaskId(task.id)}
          title={photoCount === 0 ? 'No photos uploaded' : `View photos (${photoCount})`}
          aria-label={
            photoCount === 0
              ? `No photos uploaded for ${task.description}`
              : `View ${photoCount} ${photoCount === 1 ? 'photo' : 'photos'} for ${task.description}`
          }
        >
          <EyeIcon size={16} />
          <span>{photoCount}</span>
        </button>
      </>
    );
  }

  function renderLastActivity(task) {
    if (!task.last_updated_by) {
      return <span className="task-audit-empty">—</span>;
    }

    return (
      <div className="task-activity-cell">
        <div className="task-audit-line">
          <span className="task-audit-user">{task.last_updated_by}</span>
          {task.last_action && (
            <span className="task-audit-action"> • {task.last_action}</span>
          )}
        </div>
        {task.updated_at && (
          <div className="task-audit-time tabular-nums">
            {formatTimestamp(task.updated_at)}
          </div>
        )}
        {task.last_comment && (
          <div className="task-comment-line">Note: {task.last_comment}</div>
        )}
      </div>
    );
  }

  return (
    <div className="app-container">
      <input
        ref={sharedFileInputRef}
        type="file"
        accept="image/*"
        className="hidden-file-input"
        onChange={handleSharedFileSelected}
      />

      <header className="top-header">
        <h1 className="app-title">Site Pending Works</h1>
        <div className="header-user">
          <span className="user-label" title={session.user?.name}>
            <UserIcon size={15} className="inline-meta-icon" />
            <span className="user-name">{session.user?.name}</span>
          </span>
          <button
            type="button"
            className="btn btn-icon header-logout-btn"
            onClick={onLogout}
            title="Logout"
            aria-label="Logout"
          >
            <LogOutIcon size={16} />
          </button>
        </div>
      </header>

      <section className="kpi-strip" aria-label="Progress Summary">
        <div className="kpi-pill kpi-completed">
          <span className="kpi-value tabular-nums">{kpis.completed}</span>
          <span className="kpi-label">Completed</span>
        </div>
        <div className="kpi-pill kpi-pending">
          <span className="kpi-value tabular-nums">{kpis.pending}</span>
          <span className="kpi-label">Pending</span>
        </div>
        <div className="kpi-pill kpi-in-progress">
          <span className="kpi-value tabular-nums">{kpis.inProgress}</span>
          <span className="kpi-label">In Progress</span>
        </div>
      </section>

      <section className="filter-row" aria-label="Filter Tasks">
        <div className="filter-search">
          <SearchIcon size={16} className="input-icon-left" />
          <input
            type="text"
            className={`text-input input-with-left-icon ${searchQuery ? 'input-with-right-icon' : ''}`}
            placeholder="Search task name..."
            aria-label="Search task name"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="input-clear-btn"
              onClick={() => setSearchQuery('')}
              title="Clear search"
              aria-label="Clear search"
            >
              <CloseIcon size={15} />
            </button>
          )}
        </div>
        <div className="filter-discipline">
          <FilterIcon size={15} className="input-icon-left" />
          <select
            className="select-input input-with-left-icon"
            aria-label="Filter by discipline"
            value={selectedDiscipline}
            onChange={(e) => setSelectedDiscipline(e.target.value)}
          >
            <option value="ALL">All Disciplines</option>
            {disciplines.map((discipline) => (
              <option key={discipline} value={discipline}>
                {discipline}
              </option>
            ))}
          </select>
        </div>
      </section>

      <ServerWakeBanner onRecovered={tasks.length === 0 ? loadTasks : undefined} />

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      {/* Desktop Table (> 768px) */}
      <div className="table-wrap desktop-task-view">
        <table className="task-table">
          <thead>
            <tr>
              <th className="col-discipline">Discipline &amp; Location</th>
              <th className="col-task">Task Name</th>
              <th className="col-status">Status</th>
              <th className="col-photos">Photos</th>
              <th className="col-activity">Last Activity</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={5} className="empty-cell">
                  Loading tasks...
                </td>
              </tr>
            ) : filteredTasks.length === 0 ? (
              <tr>
                <td colSpan={5} className="empty-cell">
                  No tasks match the current filter.
                </td>
              </tr>
            ) : (
              filteredTasks.map((task) => (
                <tr key={task.id}>
                  <td>
                    <div className="discipline-name">{task.discipline}</div>
                    <div className="location-name">
                      <MapPinIcon size={13} className="inline-meta-icon" />
                      <span>{task.location}</span>
                    </div>
                  </td>
                  <td>{task.description}</td>
                  <td>{renderStatusSelect(task)}</td>
                  <td>
                    <div className="photo-actions">{renderPhotoButtons(task)}</div>
                  </td>
                  <td>{renderLastActivity(task)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Task Blocks (<= 768px) */}
      <div className="mobile-task-list">
        {isLoading ? (
          <div className="mobile-empty-box">Loading tasks...</div>
        ) : filteredTasks.length === 0 ? (
          <div className="mobile-empty-box">No tasks match the current filter.</div>
        ) : (
          filteredTasks.map((task) => (
            <article
              key={task.id}
              className={`mobile-task-card ${STATUS_BORDER_CLASS[task.status] || 'mobile-card-pending'}`}
            >
              <div className="mobile-task-header">
                <span className="mobile-task-discipline">{task.discipline}</span>
                <span className="mobile-task-location">
                  <MapPinIcon size={12} className="inline-meta-icon" />
                  <span>{task.location}</span>
                </span>
              </div>

              <div className="mobile-task-desc">{task.description}</div>

              {task.last_updated_by && (
                <div className="mobile-task-audit">{renderLastActivity(task)}</div>
              )}

              <div className="mobile-task-actions">
                <div className="mobile-status-wrap">{renderStatusSelect(task)}</div>
                {renderPhotoButtons(task)}
              </div>
            </article>
          ))
        )}
      </div>

      {activePhotoTask && (
        <PhotoModal
          task={activePhotoTask}
          onDeletePhoto={handleDeletePhoto}
          onClose={() => setActivePhotoTaskId(null)}
        />
      )}

      {pendingStatusChange && (
        <TaskActionModal
          title="Update Task Status"
          subtitle={`${pendingStatusChange.task.description} (${pendingStatusChange.task.status} → ${pendingStatusChange.nextStatus})`}
          comment={statusComment}
          onCommentChange={setStatusComment}
          submitLabel="Save Status"
          submittingLabel="Saving..."
          isSubmitting={isSavingStatus}
          error={statusModalError}
          onConfirm={handleConfirmStatusChange}
          onCancel={() => {
            setPendingStatusChange(null);
            setStatusComment('');
            setStatusModalError('');
          }}
        />
      )}

      {pendingPhotoUpload && (
        <TaskActionModal
          title="Upload Task Photo"
          subtitle={pendingPhotoUpload.task.description}
          previewFile={pendingPhotoUpload.file}
          comment={uploadComment}
          onCommentChange={setUploadComment}
          submitLabel="Upload Photo"
          submittingLabel="Uploading..."
          isSubmitting={isUploadingPhoto}
          error={uploadModalError}
          onConfirm={handleConfirmPhotoUpload}
          onCancel={() => {
            setPendingPhotoUpload(null);
            setUploadComment('');
            setUploadModalError('');
          }}
        />
      )}
    </div>
  );
}
