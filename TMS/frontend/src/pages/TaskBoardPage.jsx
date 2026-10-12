import { useEffect, useMemo, useState } from "react";
import { Navigate, useOutletContext, useParams } from "react-router";
import alertUrl from "../assets/Alert.svg";
import calendarUrl from "../assets/Calendar.svg";
import filterUrl from "../assets/Filter.svg";
import taskBlueUrl from "../assets/TaskBlue.svg";
import TaskFormModal from "../components/TaskFormModal.jsx";
import TaskHistoryModal from "../components/TaskHistoryModal.jsx";
import TransitionNoteModal from "../components/TransitionNoteModal.jsx";
import { getLandingPath, hasApplicationAccess, hasRole } from "../utils/roles.js";

const BOARD_COLUMNS = [
  { state: "open", label: "Open", colour: "text-slate-700", dot: "border-slate-500", count: "bg-slate-100 text-slate-700" },
  { state: "todo", label: "To-Do", colour: "text-amber-700", dot: "border-amber-500", count: "bg-amber-100 text-amber-700" },
  { state: "doing", label: "Doing", colour: "text-blue-700", dot: "border-blue-500", count: "bg-blue-100 text-blue-700" },
  { state: "done", label: "Done", colour: "text-emerald-700", dot: "border-emerald-500", count: "bg-emerald-100 text-emerald-700" },
  { state: "closed", label: "Closed", colour: "text-rose-700", dot: "border-rose-500", count: "bg-rose-100 text-rose-700" },
];

function formatDate(value) {
  if (!value) return "—";
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function TaskBoardCard({ task, canEdit, canRelease, canStart, canManageDoing, canManageDone, isTransitioning, onOpen, onHistory, onRelease, onWorkflow }) {
  const initials = task.ownerName?.slice(0, 2).toUpperCase();

  return (
    <article role="button" tabIndex="0" onClick={() => onHistory(task)} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onHistory(task); } }} className="cursor-pointer rounded-xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-900/[0.03] transition hover:border-slate-300 hover:shadow-md focus:outline-none focus:ring-4 focus:ring-brand/15">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-bold leading-5 text-slate-900">{task.name}</h3>
        <button type="button" onClick={(event) => { event.stopPropagation(); onOpen(task); }} aria-label={`${canEdit ? "Edit" : "View details for"} ${task.name}`} title={canEdit ? "Edit task" : "View task details"} className="shrink-0 rounded-md px-1 text-xl leading-5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-4 focus:ring-brand/15">
          ⋮
        </button>
      </div>

      <div className="mt-3 flex min-h-6 flex-wrap items-center justify-end gap-2">
        {task.ownerName && (
          <span className="mr-auto inline-flex items-center gap-2 text-xs font-semibold text-slate-600">
            <span className="grid size-6 place-items-center rounded-full bg-brand-soft text-[10px] font-bold text-brand">{initials}</span>
            {task.ownerName}
          </span>
        )}
        <span className="max-w-full truncate rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-bold text-brand">{task.planName || "-"}</span>
      </div>

      <p className="mt-4 line-clamp-3 text-sm leading-6 text-slate-500">{task.description || "No description provided."}</p>
      <p className="mt-4 flex items-center gap-2 text-xs font-medium text-slate-400">
        <img src={calendarUrl} alt="" className="size-4 shrink-0" aria-hidden="true" />
        {formatDate(task.createDate)}
      </p>
      {canRelease && (
        <button type="button" onClick={(event) => { event.stopPropagation(); onRelease(task); }} disabled={isTransitioning} className="mt-4 inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-emerald-500 bg-emerald-50 px-2 py-1.5 text-[10px] font-extrabold text-emerald-700 transition hover:bg-emerald-100 focus:outline-none focus:ring-4 focus:ring-emerald-100 disabled:cursor-wait disabled:opacity-60">
          <span aria-hidden="true">✓</span>
          {isTransitioning ? "Releasing..." : "Release Task"}
        </button>
      )}
      {canStart && (
        <button type="button" onClick={(event) => { event.stopPropagation(); onWorkflow(task, "start"); }} disabled={isTransitioning} className="mt-4 inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-emerald-500 bg-emerald-50 px-2 py-1.5 text-[10px] font-extrabold text-emerald-700 transition hover:bg-emerald-100 focus:outline-none focus:ring-4 focus:ring-emerald-100 disabled:cursor-wait disabled:opacity-60">
          <span aria-hidden="true">▷</span>
          {isTransitioning ? "Starting..." : "Start Task"}
        </button>
      )}
      {canManageDoing && (
        <div className="mt-4 flex flex-nowrap gap-1.5">
          <button type="button" onClick={(event) => { event.stopPropagation(); onWorkflow(task, "request-review"); }} disabled={isTransitioning} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-amber-400 bg-amber-50 px-2 py-1.5 text-[10px] font-extrabold text-amber-700 transition hover:bg-amber-100 focus:outline-none focus:ring-4 focus:ring-amber-100 disabled:cursor-wait disabled:opacity-60">
            <img src={alertUrl} alt="" className="size-3 shrink-0" aria-hidden="true" /> Request Review
          </button>
          <button type="button" onClick={(event) => { event.stopPropagation(); onWorkflow(task, "drop"); }} disabled={isTransitioning} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-red-400 bg-red-50 px-2 py-1.5 text-[10px] font-extrabold text-red-600 transition hover:bg-red-100 focus:outline-none focus:ring-4 focus:ring-red-100 disabled:cursor-wait disabled:opacity-60">
            <span aria-hidden="true">×</span> Drop Task
          </button>
        </div>
      )}
      {canManageDone && (
        <div className="mt-4 flex flex-nowrap gap-1.5">
          <button type="button" onClick={(event) => { event.stopPropagation(); onWorkflow(task, "approve"); }} disabled={isTransitioning} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-emerald-500 bg-emerald-50 px-2 py-1.5 text-[10px] font-extrabold text-emerald-700 transition hover:bg-emerald-100 focus:outline-none focus:ring-4 focus:ring-emerald-100 disabled:cursor-wait disabled:opacity-60">
            <span aria-hidden="true">✓</span> Approve
          </button>
          <button type="button" onClick={(event) => { event.stopPropagation(); onWorkflow(task, "reject"); }} disabled={isTransitioning} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-red-400 bg-red-50 px-2 py-1.5 text-[10px] font-extrabold text-red-600 transition hover:bg-red-100 focus:outline-none focus:ring-4 focus:ring-red-100 disabled:cursor-wait disabled:opacity-60">
            <span aria-hidden="true">×</span> Reject
          </button>
        </div>
      )}
    </article>
  );
}

function TaskBoardPage() {
  const { acronym } = useParams();
  const { user } = useOutletContext();
  const [application, setApplication] = useState(null);
  const [plans, setPlans] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [selectedPlan, setSelectedPlan] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [transitionError, setTransitionError] = useState("");
  const [releasingTaskId, setReleasingTaskId] = useState(null);
  const [selectedTask, setSelectedTask] = useState(null);
  const [historyTask, setHistoryTask] = useState(null);
  const [pendingTransition, setPendingTransition] = useState(null);

  function handleTaskUpdated(task) {
    setTasks((current) => current.map((item) => (item.id === task.id ? task : item)));
    setSelectedTask(null);
  }

  async function releaseTask(task, note) {
    setTransitionError("");
    setReleasingTaskId(task.id);
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/release`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ note }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to release the task");
      setTasks((current) => current.map((item) => (item.id === task.id ? { ...item, state: data.task.state } : item)));
      return true;
    } catch (requestError) {
      setTransitionError(requestError.message || "Unable to release the task");
      return false;
    } finally {
      setReleasingTaskId(null);
    }
  }

  async function updateTaskWorkflow(task, action, note) {
    setTransitionError("");
    setReleasingTaskId(task.id);
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/workflow`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action, note }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to update the task");
      setTasks((current) => current.map((item) => (item.id === task.id ? { ...item, state: data.task.state, ownerName: data.task.ownerName } : item)));
      return true;
    } catch (requestError) {
      setTransitionError(requestError.message || "Unable to update the task");
      return false;
    } finally {
      setReleasingTaskId(null);
    }
  }

  async function confirmTransition(note) {
    const pending = pendingTransition;
    if (!pending) return;
    const succeeded = pending.action === "release"
      ? await releaseTask(pending.task, note)
      : await updateTaskWorkflow(pending.task, pending.action, note);
    if (succeeded) setPendingTransition(null);
  }

  useEffect(() => {
    if (!hasApplicationAccess(user)) {
      setIsLoading(false);
      return;
    }

    async function loadBoard() {
      try {
        const response = await fetch(`/api/applications/${encodeURIComponent(acronym)}/plans-tasks`, { credentials: "include" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Unable to load the task board");
        setApplication(data.application);
        setPlans(data.plans);
        setTasks(data.tasks);
      } catch (requestError) {
        setError(requestError.message || "Unable to load the task board");
      } finally {
        setIsLoading(false);
      }
    }

    loadBoard();
  }, [acronym, user]);

  useEffect(() => {
    if (!hasApplicationAccess(user)) return undefined;

    const events = new EventSource(`/api/applications/${encodeURIComponent(acronym)}/task-events`);
    function handleTaskChanged(event) {
      try {
        const { task } = JSON.parse(event.data);
        if (!task?.id) return;
        setTasks((current) => {
          const exists = current.some((item) => item.id === task.id);
          if (!exists) return [task, ...current];
          return current.map((item) => (item.id === task.id ? { ...item, ...task } : item));
        });
      } catch {
        // Ignore malformed events; EventSource will continue receiving updates.
      }
    }

    events.addEventListener("task-changed", handleTaskChanged);
    return () => {
      events.removeEventListener("task-changed", handleTaskChanged);
      events.close();
    };
  }, [acronym, user]);

  const visibleTasks = useMemo(() => {
    if (!selectedPlan) return tasks;
    if (selectedPlan === "__without_plan__") return tasks.filter((task) => !task.planName);
    return tasks.filter((task) => task.planName === selectedPlan);
  }, [selectedPlan, tasks]);

  if (!hasApplicationAccess(user)) return <Navigate to={getLandingPath(user)} replace />;

  if (isLoading) {
    return (
      <div className="grid min-h-[calc(100dvh-4.5rem)] place-items-center">
        <div className="size-9 animate-spin rounded-full border-4 border-brand/25 border-t-brand" aria-label="Loading task board" />
      </div>
    );
  }

  if (error)
    return (
      <p role="alert" className="m-8 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {error}
      </p>
    );

  return (
    <div className="mx-auto max-w-[1900px] px-5 py-7 sm:px-8">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-brand">
            {application?.acronym} · {application?.name}
          </p>
          <div className="mt-1 flex items-center gap-3">
            <img src={taskBlueUrl} alt="" className="size-8" aria-hidden="true" />
            <h1 className="text-3xl font-bold tracking-tight">Task Board</h1>
          </div>
        </div>

        <label className="relative w-full sm:w-52">
          <span className="sr-only">Filter by plan</span>
          <img src={filterUrl} alt="" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2" aria-hidden="true" />
          <select value={selectedPlan} onChange={(event) => setSelectedPlan(event.target.value)} className="h-11 w-full appearance-none rounded-lg border border-slate-300 bg-white pl-10 pr-10 text-sm font-semibold text-slate-700 outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15">
            <option value="">All Plans</option>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.name}>
                {plan.name}
              </option>
            ))}
            <option value="__without_plan__">Tasks Without a Plan</option>
          </select>
          <svg viewBox="0 0 24 24" className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </label>
      </div>

      {transitionError && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {transitionError}
        </p>
      )}

      <div className="grid min-h-[620px] grid-cols-5 gap-3 overflow-x-auto pb-3">
        {BOARD_COLUMNS.map((column) => {
          const columnTasks = visibleTasks.filter((task) => task.state === column.state);
          return (
            <section key={column.state} className="min-w-[240px] rounded-2xl border border-slate-200 bg-slate-100/70">
              <header className="flex h-14 items-center gap-2 border-b border-slate-200 px-4">
                <span className={`size-5 rounded-full border-2 bg-white ${column.dot}`} aria-hidden="true" />
                <h2 className={`text-sm font-bold uppercase tracking-wide ${column.colour}`}>{column.label}</h2>
                <span className={`grid size-6 place-items-center rounded-full text-xs font-bold ${column.count}`}>{columnTasks.length}</span>
              </header>
              <div className="space-y-3 p-3">
                {columnTasks.map((task) => (
                  <TaskBoardCard key={task.id} task={task} canEdit={hasRole(user, "Project Lead")} canRelease={task.state === "open" && Boolean(task.planName) && hasRole(user, application?.permitOpen)} canStart={task.state === "todo" && hasRole(user, application?.permitToDo)} canManageDoing={task.state === "doing" && hasRole(user, application?.permitDoing)} canManageDone={task.state === "done" && hasRole(user, application?.permitDone)} isTransitioning={releasingTaskId === task.id} onOpen={setSelectedTask} onHistory={setHistoryTask} onRelease={(selected) => setPendingTransition({ task: selected, action: "release" })} onWorkflow={(selected, action) => setPendingTransition({ task: selected, action })} />
                ))}
                {columnTasks.length === 0 && <p className="px-3 py-8 text-center text-xs text-slate-400">No tasks</p>}
              </div>
            </section>
          );
        })}
      </div>
      {selectedTask && (
        <TaskFormModal
          applicationAcronym={application.acronym}
          plans={plans}
          task={selectedTask}
          readOnly={!hasRole(user, "Project Lead")}
          onClose={() => setSelectedTask(null)}
          onSaved={handleTaskUpdated}
        />
      )}
      {historyTask && <TaskHistoryModal task={historyTask} onClose={() => setHistoryTask(null)} />}
      {pendingTransition && <TransitionNoteModal task={pendingTransition.task} action={pendingTransition.action} isSubmitting={releasingTaskId === pendingTransition.task.id} onClose={() => setPendingTransition(null)} onConfirm={confirmTransition} />}
    </div>
  );
}

export default TaskBoardPage;
