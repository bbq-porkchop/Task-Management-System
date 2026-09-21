import { useEffect, useState } from "react";
import { Link, Navigate, useOutletContext } from "react-router";
import applicationBlueUrl from "../assets/ApplicationBlue.svg";
import editBlackUrl from "../assets/EditBlack.svg";
import plansBlueUrl from "../assets/PlansBlue.svg";
import taskBlueUrl from "../assets/TaskBlue.svg";
import ApplicationFormModal from "../components/ApplicationFormModal.jsx";
import { getLandingPath, hasApplicationAccess, hasRole } from "../utils/roles.js";

function formatDate(value) {
  if (!value) return "—";

  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function ApplicationCard({ application, canEdit, onEdit }) {
  return (
    <article className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.03] lg:grid-cols-[minmax(190px,1.4fr)_100px_80px_110px_110px_auto] lg:items-center lg:px-6">
      <div className="flex min-w-0 items-center gap-4">
        <div className="grid size-14 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
          <img src={applicationBlueUrl} alt="" className="size-8 object-contain" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold text-slate-900">{application.name}</h2>
          <p className="mt-1 truncate text-sm text-slate-500">{application.description}</p>
        </div>
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Acronym</p>
        <p className="mt-1 text-sm font-medium text-slate-700">{application.acronym}</p>
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Tasks</p>
        <p className="mt-1 text-sm font-medium text-slate-700">{application.taskCount}</p>
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Start date</p>
        <p className="mt-1 text-sm font-medium text-slate-700">{formatDate(application.startDate)}</p>
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">End date</p>
        <p className="mt-1 text-sm font-medium text-slate-700">{formatDate(application.endDate)}</p>
      </div>

      <div className="flex flex-wrap gap-2 lg:justify-end">
        <Link to={`/applications/${encodeURIComponent(application.acronym)}/plans-tasks`} className="inline-flex items-center gap-2 rounded-lg border border-brand px-3 py-2 text-sm font-semibold text-brand transition hover:bg-brand-soft focus:outline-none focus:ring-4 focus:ring-brand/15">
          <img src={plansBlueUrl} alt="" className="size-5" aria-hidden="true" />
          Plans and Tasks
        </Link>
        <Link to={`/applications/${encodeURIComponent(application.acronym)}/task-board`} className="inline-flex items-center gap-2 rounded-lg border border-brand px-3 py-2 text-sm font-semibold text-brand transition hover:bg-brand-soft focus:outline-none focus:ring-4 focus:ring-brand/15">
          <img src={taskBlueUrl} alt="" className="size-5" aria-hidden="true" />
          Task Board
        </Link>
        {canEdit && (
          <button type="button" onClick={() => onEdit(application)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-200 focus:outline-none focus:ring-4 focus:ring-brand/15">
            <img src={editBlackUrl} alt="" className="size-4" aria-hidden="true" />
            Edit
          </button>
        )}
      </div>
    </article>
  );
}

function ApplicationsPage() {
  const { user } = useOutletContext();
  const [applications, setApplications] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingApplication, setEditingApplication] = useState(null);

  function handleApplicationCreated(application) {
    setApplications((current) => [...current, application].sort((a, b) => a.acronym.localeCompare(b.acronym)));
    setIsCreateModalOpen(false);
  }

  function handleApplicationUpdated(application) {
    setApplications((current) => current.map((item) => (item.id === application.id ? application : item)).sort((a, b) => a.acronym.localeCompare(b.acronym)));
    setEditingApplication(null);
  }

  useEffect(() => {
    if (!hasApplicationAccess(user)) {
      setIsLoading(false);
      return;
    }

    async function loadApplications() {
      try {
        const response = await fetch("/api/applications", { credentials: "include" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Unable to load applications");
        setApplications(data.applications);
      } catch (requestError) {
        setError(requestError.message || "Unable to load applications");
      } finally {
        setIsLoading(false);
      }
    }

    loadApplications();
  }, [user]);

  if (!hasApplicationAccess(user)) {
    return <Navigate to={getLandingPath(user)} replace />;
  }

  return (
    <div className="mx-auto max-w-[1500px] px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 24 24" className="size-8 text-brand" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M6 3h10l3 3v15H6Z" />
            <path d="M16 3v4h4M9 12h6M9 16h6" />
          </svg>
          <h1 className="text-3xl font-bold tracking-tight">Applications</h1>
        </div>

        {hasRole(user, "Project Lead") && (
          <button type="button" onClick={() => setIsCreateModalOpen(true)} className="inline-flex w-fit items-center gap-2 rounded-lg bg-brand px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-brand-dark focus:outline-none focus:ring-4 focus:ring-brand/20">
            <span className="text-xl font-light leading-none">+</span>
            Add Application
          </button>
        )}
      </div>

      <div className="mt-8 space-y-4">
        {isLoading ? (
          <div className="grid min-h-64 place-items-center">
            <div className="size-8 animate-spin rounded-full border-4 border-brand/25 border-t-brand" aria-label="Loading applications" />
          </div>
        ) : error ? (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        ) : applications.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center text-sm text-slate-500 shadow-sm shadow-slate-900/[0.03]">
            No applications found.
          </div>
        ) : (
          applications.map((application) => <ApplicationCard key={application.id} application={application} canEdit={hasRole(user, "Project Lead")} onEdit={setEditingApplication} />)
        )}
      </div>
      {isCreateModalOpen && <ApplicationFormModal onClose={() => setIsCreateModalOpen(false)} onSaved={handleApplicationCreated} />}
      {editingApplication && <ApplicationFormModal application={editingApplication} onClose={() => setEditingApplication(null)} onSaved={handleApplicationUpdated} />}
    </div>
  );
}

export default ApplicationsPage;
