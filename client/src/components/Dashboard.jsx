import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchTasks, updateTaskStatus, uploadTaskPhoto } from '../api.js';
import PhotoModal from './PhotoModal.jsx';

const STATUS_OPTIONS = ['Pending', 'In Progress', 'Completed'];

export default function Dashboard({ session, onLogout }) {
  const [tasks, setTasks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDiscipline, setSelectedDiscipline] = useState('ALL');
  const [uploadingByTaskId, setUploadingByTaskId] = useState({});
  const [activePhotoTaskId, setActivePhotoTaskId] = useState(null);

  const fileInputRefs = useRef({});

  useEffect(() => {
    let ignore = false;

    async function loadTasks() {
      setIsLoading(true);
      setError('');
      try {
        const data = await fetchTasks(session.token);
        if (!ignore) {
          setTasks(Array.isArray(data.tasks) ? data.tasks : []);
        }
      } catch (err) {
        if (err.status === 401) {
          onLogout();
          return;
        }
        if (!ignore) {
          setError(err.message || 'Failed to load tasks.');
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    loadTasks();
    return () => {
      ignore = true;
    };
  }, [session.token, onLogout]);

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
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === 'Completed').length;
    const pendingOrInProgress = total - completed;
    const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, pendingOrInProgress, percentage };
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

  async function handleStatusChange(taskId, nextStatus) {
    setError('');
    const previousTask = tasks.find((t) => t.id === taskId);
    if (!previousTask || previousTask.status === nextStatus) {
      return;
    }

    const previousStatus = previousTask.status;

    setTasks((prev) =>
      prev.map((task) => (task.id === taskId ? { ...task, status: nextStatus } : task))
    );

    try {
      const data = await updateTaskStatus(session.token, taskId, nextStatus);
      if (data.task) {
        setTasks((prev) =>
          prev.map((task) =>
            task.id === taskId
              ? { ...task, status: data.task.status, updated_at: data.task.updated_at }
              : task
          )
        );
      }
    } catch (err) {
      if (err.status === 401) {
        onLogout();
        return;
      }
      setTasks((prev) =>
        prev.map((task) => (task.id === taskId ? { ...task, status: previousStatus } : task))
      );
      setError(err.message || 'Failed to update task status.');
    }
  }

  function triggerFilePicker(taskId) {
    const input = fileInputRefs.current[taskId];
    if (input) {
      input.click();
    }
  }

  async function handleFileSelected(taskId, event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setError('');
    setUploadingByTaskId((prev) => ({ ...prev, [taskId]: true }));

    try {
      const data = await uploadTaskPhoto(session.token, taskId, file);
      if (data.photo) {
        setTasks((prev) =>
          prev.map((task) =>
            task.id === taskId
              ? { ...task, photos: [data.photo, ...(task.photos || [])] }
              : task
          )
        );
      }
    } catch (err) {
      if (err.status === 401) {
        onLogout();
        return;
      }
      setError(err.message || 'Failed to upload photo.');
    } finally {
      setUploadingByTaskId((prev) => {
        const next = { ...prev };
        delete next[taskId];
        return next;
      });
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
        <div className="kpi-card">
          <div className="kpi-label">TOTAL TASKS</div>
          <div className="kpi-value tabular-nums">{kpis.total}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">COMPLETED</div>
          <div className="kpi-value tabular-nums">
            {kpis.completed} ({kpis.percentage}%)
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">PENDING / IN PROGRESS</div>
          <div className="kpi-value tabular-nums">{kpis.pendingOrInProgress}</div>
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
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={4} className="empty-cell">
                  Loading tasks...
                </td>
              </tr>
            ) : filteredTasks.length === 0 ? (
              <tr>
                <td colSpan={4} className="empty-cell">
                  No tasks match the current filter.
                </td>
              </tr>
            ) : (
              filteredTasks.map((task) => {
                const isUploading = Boolean(uploadingByTaskId[task.id]);
                const photoCount = task.photos?.length || 0;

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
                        onChange={(e) => handleStatusChange(task.id, e.target.value)}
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
                          onChange={(e) => handleFileSelected(task.id, e)}
                        />
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={isUploading}
                          onClick={() => triggerFilePicker(task.id)}
                        >
                          {isUploading ? 'Uploading...' : '+ Upload'}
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
          onClose={() => setActivePhotoTaskId(null)}
        />
      )}
    </div>
  );
}
