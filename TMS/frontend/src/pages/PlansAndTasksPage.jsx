import { useEffect, useMemo, useState } from "react";
import { Navigate, useOutletContext, useParams } from "react-router";
import editBlueUrl from "../assets/EditBlue.svg";
import plansBlueUrl from "../assets/PlansBlue.svg";
import taskBlueUrl from "../assets/TaskBlue.svg";
import PlanFormModal from "../components/PlanFormModal.jsx";
import TaskFormModal from "../components/TaskFormModal.jsx";
import { getLandingPath, hasApplicationAccess, hasRole } from "../utils/roles.js";

const WITHOUT_PLAN = "__without_plan__";

const stateClasses = {
  open: "bg-slate-100 text-slate-700",
  todo: "bg-amber-100 text-amber-700",
  doing: "bg-blue-100 text-blue-700",
  done: "bg-emerald-100 text-emerald-700",
  closed: "bg-rose-100 text-rose-700",
};

const stateLabels = {
  open: "Open",
  todo: "To Do",
  doing: "Doing",
  done: "Done",
  closed: "Closed",
};

function formatDate(value) {
  if (!value) return "—";
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function PlanCard({ plan, isSelected, onSelect, canEdit, onEdit }) {
  function handleKeyDown(event) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect();
    }
  }

  return (
    <article role="button" tabIndex="0" aria-pressed={isSelected} onClick={onSelect} onKeyDown={handleKeyDown} className={`relative cursor-pointer overflow-hidden rounded-2xl border bg-white p-4 shadow-sm transition focus:outline-none ${isSelected ? "border-brand ring-2 ring-brand/15" : "border-slate-200 hover:border-slate-300"}`}>
      {isSelected && <span className="absolute inset-y-0 left-0 w-1.5 bg-brand" />}
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft">
            <img src={plansBlueUrl} alt="" className="size-6" aria-hidden="true" />
          </span>
          <span className="truncate text-base font-bold text-slate-900">{plan.name}</span>
        </div>
        {canEdit && (
          <button type="button" onClick={(event) => { event.stopPropagation(); onEdit(plan); }} className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-brand transition hover:bg-brand-soft focus:outline-none focus:ring-4 focus:ring-brand/15">
            <img src={editBlueUrl} alt="" className="size-4" aria-hidden="true" />
            Edit
          </button>
        )}
      </div>
      <div className="mt-4 grid w-full grid-cols-3 divide-x divide-slate-200 rounded-lg text-left">
        <span className="pr-3">
          <span className="block text-xs font-medium text-slate-400">Start Date</span>
          <span className="mt-1 block text-sm font-semibold text-slate-700">{formatDate(plan.startDate)}</span>
        </span>
        <span className="px-3">
          <span className="block text-xs font-medium text-slate-400">End Date</span>
          <span className="mt-1 block text-sm font-semibold text-slate-700">{formatDate(plan.endDate)}</span>
        </span>
        <span className="pl-3">
          <span className="block text-xs font-medium text-slate-400">Total Tasks</span>
          <span className="mt-1 block text-sm font-semibold text-slate-700">{plan.totalTasks}</span>
        </span>
      </div>
    </article>
  );
}

function TaskCard({ task, canEdit, onEdit }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-900/[0.03]">
      <div className="flex items-start gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft">
          <img src={taskBlueUrl} alt="" className="size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 className="truncate text-base font-bold text-slate-900">{task.name}</h2>
            {canEdit && (
              <button type="button" onClick={() => onEdit(task)} className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-brand transition hover:bg-brand-soft focus:outline-none focus:ring-4 focus:ring-brand/15">
                <img src={editBlueUrl} alt="" className="size-4" aria-hidden="true" />
                Edit
              </button>
            )}
          </div>
          <div className="mt-3 grid gap-3 text-sm sm:grid-cols-3 sm:divide-x sm:divide-slate-200">
            <div className="sm:pr-4">
              <p className="text-xs font-medium text-slate-400">Task Owner</p>
              <p className="mt-1 font-semibold text-slate-700">{task.ownerName || "Unassigned"}</p>
            </div>
            <div className="sm:px-4">
              <p className="text-xs font-medium text-slate-400">Task State</p>
              <span className={`mt-1 inline-flex rounded-md px-3 py-1 text-xs font-bold ${stateClasses[task.state] || stateClasses.open}`}>
                {stateLabels[task.state] || task.state}
              </span>
            </div>
            <div className="sm:pl-4">
              <p className="text-xs font-medium text-slate-400">Plan Name</p>
              <p className="mt-1 truncate font-semibold text-slate-700">{task.planName || "-"}</p>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

function PlansAndTasksPage() {
  const { acronym } = useParams();
  const { user } = useOutletContext();
  const [application, setApplication] = useState(null);
  const [plans, setPlans] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [selectedFilter, setSelectedFilter] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [isCreatePlanOpen, setIsCreatePlanOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [isCreateTaskOpen, setIsCreateTaskOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);

  function handlePlanCreated(plan) {
    setPlans((current) => [...current, plan].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name)));
    setIsCreatePlanOpen(false);
  }

  function handlePlanUpdated(plan) {
    const previousName = editingPlan?.name;
    setPlans((current) => current.map((item) => (item.id === plan.id ? plan : item)).sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name)));
    if (previousName && previousName !== plan.name) {
      setTasks((current) => current.map((task) => (task.planName === previousName ? { ...task, planName: plan.name } : task)));
    }
    setEditingPlan(null);
  }

  function handleTaskCreated(task) {
    setTasks((current) => [task, ...current]);
    if (task.planName) {
      setPlans((current) => current.map((plan) => (plan.name === task.planName ? { ...plan, totalTasks: plan.totalTasks + 1 } : plan)));
    }
    setIsCreateTaskOpen(false);
  }

  function handleTaskUpdated(task) {
    const previousPlanName = editingTask?.planName;
    setTasks((current) => current.map((item) => (item.id === task.id ? task : item)));
    if (previousPlanName !== task.planName) {
      setPlans((current) => current.map((plan) => {
        if (plan.name === previousPlanName) return { ...plan, totalTasks: Math.max(0, plan.totalTasks - 1) };
        if (plan.name === task.planName) return { ...plan, totalTasks: plan.totalTasks + 1 };
        return plan;
      }));
    }
    setEditingTask(null);
  }

  useEffect(() => {
    if (!hasApplicationAccess(user)) {
      setIsLoading(false);
      return;
    }

    async function loadPlansAndTasks() {
      try {
        const response = await fetch(`/api/applications/${encodeURIComponent(acronym)}/plans-tasks`, { credentials: "include" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Unable to load plans and tasks");
        setApplication(data.application);
        setPlans(data.plans);
        setTasks(data.tasks);
      } catch (requestError) {
        setError(requestError.message || "Unable to load plans and tasks");
      } finally {
        setIsLoading(false);
      }
    }

    loadPlansAndTasks();
  }, [acronym, user]);

  const selectedPlan = plans.find((plan) => plan.id === selectedFilter);
  const unplannedTaskCount = tasks.filter((task) => !task.planName).length;
  const filteredTasks = useMemo(() => {
    if (selectedFilter === WITHOUT_PLAN) return tasks.filter((task) => !task.planName);
    if (selectedPlan) return tasks.filter((task) => task.planName === selectedPlan.name);
    return tasks;
  }, [plans, selectedFilter, selectedPlan, tasks]);

  if (!hasApplicationAccess(user)) return <Navigate to={getLandingPath(user)} replace />;

  if (isLoading) {
    return (
      <div className="grid min-h-[calc(100dvh-4.5rem)] place-items-center">
        <div className="size-9 animate-spin rounded-full border-4 border-brand/25 border-t-brand" aria-label="Loading plans and tasks" />
      </div>
    );
  }

  if (error) {
    return <p role="alert" className="m-8 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>;
  }

  const filterName = selectedFilter === WITHOUT_PLAN ? "Tasks Without a Plan" : selectedPlan?.name;

  return (
    <div className="mx-auto max-w-[1700px] px-5 py-7 sm:px-8">
      <div className="mb-6">
        <p className="text-sm font-semibold text-brand">{application?.acronym}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{application?.name}</h1>
      </div>

      <div className="grid overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:grid-cols-[minmax(340px,0.9fr)_minmax(480px,1.4fr)]">
        <section className="border-b border-slate-200 p-5 lg:border-b-0 lg:border-r">
          <div className="mb-5 flex min-h-10 items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img src={plansBlueUrl} alt="" className="size-7" aria-hidden="true" />
              <h2 className="text-2xl font-bold">Plans</h2>
            </div>
            {hasRole(user, "Project Manager") && (
              <button type="button" onClick={() => setIsCreatePlanOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-bold text-white transition hover:bg-brand-dark focus:outline-none focus:ring-4 focus:ring-brand/20">
                <span className="text-xl font-light leading-none">+</span> Add Plan
              </button>
            )}
          </div>

          <div className="space-y-3">
            {plans.map((plan) => (
              <PlanCard key={plan.id} plan={plan} isSelected={selectedFilter === plan.id} onSelect={() => setSelectedFilter((current) => (current === plan.id ? null : plan.id))} canEdit={hasRole(user, "Project Manager")} onEdit={setEditingPlan} />
            ))}
            {plans.length === 0 && <p className="rounded-xl border border-slate-200 px-4 py-8 text-center text-sm text-slate-500">No plans found.</p>}

            <button type="button" onClick={() => setSelectedFilter((current) => (current === WITHOUT_PLAN ? null : WITHOUT_PLAN))} aria-pressed={selectedFilter === WITHOUT_PLAN} className={`relative grid w-full grid-cols-3 items-center rounded-2xl border border-dashed p-4 text-left transition focus:outline-none focus:ring-4 focus:ring-brand/15 ${selectedFilter === WITHOUT_PLAN ? "border-brand bg-brand-soft/50" : "border-slate-300 hover:border-brand hover:bg-brand-soft/30"}`}>
              <span className="col-span-2 flex min-w-0 items-center gap-3 pr-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full border border-dashed border-slate-300 bg-white">
                  <img src={plansBlueUrl} alt="" className="size-5 opacity-70" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-slate-900">Tasks Without a Plan</span>
                  <span className="mt-1 block text-xs text-slate-500">View tasks that are not assigned to any plan</span>
                </span>
              </span>
              <span className="pl-3 pr-7">
                <span className="block text-xs font-medium text-slate-400">Total Tasks</span>
                <span className="mt-1 block text-sm font-semibold text-slate-700">{unplannedTaskCount}</span>
              </span>
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-2xl text-slate-500" aria-hidden="true">›</span>
            </button>
          </div>
        </section>

        <section className="min-w-0 p-5">
          <div className="mb-5 flex min-h-10 items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img src={taskBlueUrl} alt="" className="size-7" aria-hidden="true" />
              <h2 className="text-2xl font-bold">Tasks</h2>
            </div>
            {hasRole(user, "Project Lead") && (
              <button type="button" onClick={() => setIsCreateTaskOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-bold text-white transition hover:bg-brand-dark focus:outline-none focus:ring-4 focus:ring-brand/20">
                <span className="text-xl font-light leading-none">+</span> Add Task
              </button>
            )}
          </div>

          {/*
          {filterName && (
            <div className="mb-4 flex items-center justify-between gap-4 rounded-xl border border-blue-200 bg-brand-soft px-4 py-3 text-sm text-slate-600">
              <p>Showing tasks for: <strong className="text-slate-900">{filterName}</strong></p>
              <button type="button" onClick={() => setSelectedFilter(null)} className="shrink-0 font-bold text-brand hover:underline">Clear filter</button>
            </div>
          )}
          */}

          <div className="space-y-3">
            {filteredTasks.map((task) => <TaskCard key={task.id} task={task} canEdit={hasRole(user, "Project Lead")} onEdit={setEditingTask} />)}
            {filteredTasks.length === 0 && (
              <div className="rounded-2xl border border-slate-200 px-6 py-14 text-center text-sm text-slate-500">
                {filterName ? "No tasks match this filter." : "No tasks found for this application."}
              </div>
            )}
          </div>

          <div className="mt-4 flex items-center justify-center gap-2 border-t border-slate-200 pt-4 text-sm font-semibold text-slate-600">
            <img src={taskBlueUrl} alt="" className="size-4" aria-hidden="true" />
            {filteredTasks.length} {filteredTasks.length === 1 ? "task" : "tasks"}
          </div>
        </section>
      </div>
      {isCreatePlanOpen && <PlanFormModal applicationAcronym={application.acronym} applicationStartDate={application.startDate} applicationEndDate={application.endDate} onClose={() => setIsCreatePlanOpen(false)} onSaved={handlePlanCreated} />}
      {editingPlan && <PlanFormModal applicationAcronym={application.acronym} applicationStartDate={application.startDate} applicationEndDate={application.endDate} plan={editingPlan} onClose={() => setEditingPlan(null)} onSaved={handlePlanUpdated} />}
      {isCreateTaskOpen && <TaskFormModal applicationAcronym={application.acronym} plans={plans} onClose={() => setIsCreateTaskOpen(false)} onSaved={handleTaskCreated} />}
      {editingTask && <TaskFormModal applicationAcronym={application.acronym} plans={plans} task={editingTask} onClose={() => setEditingTask(null)} onSaved={handleTaskUpdated} />}
    </div>
  );
}

export default PlansAndTasksPage;
