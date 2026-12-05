import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteTaskPhoto,
  fetchTasks,
  updateTaskStatus,
  uploadTaskPhoto,
} from '../api.js';
import { formatTimestamp } from '../utils/format.js';
import PhotoModal from './PhotoModal.jsx';
import ServerWakeBanner from './ServerWakeBanner.jsx';
import TaskActionModal from './TaskActionModal.jsx';

const STATUS_OPTIONS = ['Pending', 'In Progress', 'Completed'];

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

  const fileInputRefs = useRef({});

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
    return {
      all: tasks.length,
      completed,
      pending,
      inProgress,
    };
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

  function mergeTaskMetadata(taskId, updatedTask) {
    if (!updatedTask) {
      return;
    }
    setTasks((prev) =>
      prev.map((task) =>
        task.id === taskId
          ? {
              ...task,
              status: updatedTask.status ?? task.status,
              last_updated_by: updatedTask.last_updated_by,
              last_action: updatedTask.last_action,
              last_comment: updatedTask.last_comment,
              updated_at: updatedTask.updated_at,
            }
          : task
      )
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
      mergeTaskMetadata(task.id, data.task);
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

  function triggerFilePicker(taskId) {
    const input = fileInputRefs.current[taskId];
    if (input) {
      input.click();
    }
  }

  function handleFileSelected(task, event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setUploadModalError('');
    setUploadComment('');
    setPendingPhotoUpload({
      task,
      file,
    });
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
      setTasks((prev) =>
        prev.map((item) =>
          item.id === task.id
            ? {
                ...item,
                status: data.task?.status ?? item.status,
                last_updated_by: data.task?.last_updated_by ?? item.last_updated_by,
                last_action: data.task?.last_action ?? item.last_action,
                last_comment: data.task?.last_comment ?? item.last_comment,
                updated_at: data.task?.updated_at ?? item.updated_at,
                photos: data.photo ? [data.photo, ...(item.photos || [])] : item.photos,
              }
            : item
        )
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
      setTasks((prev) =>
        prev.map((item) =>
          item.id === taskId
            ? {
                ...item,
                status: data.task?.status ?? item.status,
                last_updated_by: data.task?.last_updated_by ?? item.last_updated_by,
                last_action: data.task?.last_action ?? item.last_action,
                last_comment: data.task?.last_comment ?? null,
                updated_at: data.task?.updated_at ?? item.updated_at,
                photos: (item.photos || []).filter((photo) => photo.id !== photoId),
              }
            : item
        )
      );
    } catch (err) {
      if (err.status === 401) {
        onLogout();
        return;
      }
      throw err;
    }
  }

  return (
    <div className="app-container">
      <header className="top-header">
        <h1 className="app-title">Site Pending Works</h1>
        <div className="header-user">
          <span className="user-label">
            Logged in as: <span className="user-name">{session.user?.name}</span>
          </span>
          <button type="button" className="btn" onClick={onLogout}>
            Logout
          </button>
        </div>
      </header>

      <section className="kpi-strip" aria-label="Progress Summary">
        <div className="kpi-pill kpi-all">
          <span className="kpi-label">All</span>
          <span className="kpi-value tabular-nums">{kpis.all}</span>
        </div>
        <div className="kpi-pill kpi-completed">
          <span className="kpi-label">Completed</span>
          <span className="kpi-value tabular-nums">{kpis.completed}</span>
        </div>
        <div className="kpi-pill kpi-pending">
          <span className="kpi-label">Pending</span>
          <span className="kpi-value tabular-nums">{kpis.pending}</span>
        </div>
        <div className="kpi-pill kpi-in-progress">
          <span className="kpi-label">In Progress</span>
          <span className="kpi-value tabular-nums">{kpis.inProgress}</span>
        </div>
      </section>

      <section className="filter-row" aria-label="Filter Tasks">
        <div className="filter-search">
          <input
            type="text"
            className="text-input"
            placeholder="Search task name..."
            aria-label="Search task name"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <div className="filter-discipline">
          <select
            className="select-input"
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

      <div className="table-wrap">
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
              filteredTasks.map((task) => {
                const photoCount = task.photos?.length || 0;
                const isUploadingThisTask =
                  isUploadingPhoto && pendingPhotoUpload?.task.id === task.id;

                return (
                  <tr key={task.id}>
                    <td>
                      <div className="discipline-name">{task.discipline}</div>
                      <div className="location-name">{task.location}</div>
                    </td>
                    <td>{task.description}</td>
                    <td>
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
                    </td>
                    <td>
                      <div className="photo-actions">
                        <input
                          ref={(el) => {
                            fileInputRefs.current[task.id] = el;
                          }}
                          type="file"
                          accept="image/*"
                          className="hidden-file-input"
                          onChange={(e) => handleFileSelected(task, e)}
                        />
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={isUploadingThisTask}
                          onClick={() => triggerFilePicker(task.id)}
                        >
                          {isUploadingThisTask ? 'Uploading...' : '+ Upload'}
                        </button>
                        {photoCount > 0 && (
                          <button
                            type="button"
                            className="btn tabular-nums"
                            onClick={() => setActivePhotoTaskId(task.id)}
                          >
                            View ({photoCount})
                          </button>
                        )}
                      </div>
                    </td>
                    <td>
                      {task.last_updated_by ? (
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
                      ) : (
                        <span className="task-audit-empty">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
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
