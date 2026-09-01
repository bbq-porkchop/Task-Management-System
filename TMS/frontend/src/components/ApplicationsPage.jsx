import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import applicationBlueUrl from "../assets/ApplicationBlue.svg";
import brandLogoUrl from "../assets/BrandLogo.svg";
import editBlackUrl from "../assets/EditBlack.svg";
import plansBlueUrl from "../assets/PlansBlue.svg";
import taskBlueUrl from "../assets/TaskBlue.svg";

const sampleApplications = [
  {
    acronym: "APP 1",
    description: "Customer onboarding platform",
    startDate: "Jan 15, 2025",
    endDate: "Jun 30, 2025",
  },
  {
    acronym: "APP 2",
    description: "Internal operations portal",
    startDate: "Mar 01, 2025",
    endDate: "Sep 15, 2025",
  },
  {
    acronym: "APP 3",
    description: "Reporting and analytics suite",
    startDate: "May 10, 2025",
    endDate: "Dec 01, 2025",
  },
  {
    acronym: "APP 4",
    description: "Mobile service application",
    startDate: "Jul 20, 2025",
    endDate: "Feb 28, 2026",
  },
];

function ApplicationCard({ application }) {
  return (
    <article className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.03] lg:grid-cols-[minmax(190px,1.4fr)_110px_110px_auto] lg:items-center lg:px-6">
      <div className="flex min-w-0 items-center gap-4">
        <div className="grid size-14 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
          <img src={applicationBlueUrl} alt="" className="size-8 object-contain" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">{application.acronym}</h2>
          <p className="mt-1 truncate text-sm text-slate-500">{application.description}</p>
        </div>
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Start date</p>
        <p className="mt-1 text-sm font-medium text-slate-700">{application.startDate}</p>
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">End date</p>
        <p className="mt-1 text-sm font-medium text-slate-700">{application.endDate}</p>
      </div>

      <div className="flex flex-wrap gap-2 lg:justify-end">
        <button type="button" className="inline-flex items-center gap-2 rounded-lg border border-brand px-3 py-2 text-sm font-semibold text-brand transition hover:bg-brand-soft focus:outline-none focus:ring-4 focus:ring-brand/15">
          <img src={plansBlueUrl} alt="" className="size-5" aria-hidden="true" />
          Plans and Tasks
        </button>
        <button type="button" className="inline-flex items-center gap-2 rounded-lg border border-brand px-3 py-2 text-sm font-semibold text-brand transition hover:bg-brand-soft focus:outline-none focus:ring-4 focus:ring-brand/15">
          <img src={taskBlueUrl} alt="" className="size-5" aria-hidden="true" />
          Task Board
        </button>
        <button type="button" className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-brand/15">
          <img src={editBlackUrl} alt="" className="size-4" aria-hidden="true" />
          Edit
        </button>
      </div>
    </article>
  );
}

function ApplicationsPage() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const username = user?.username || "User";
  const initials = username.slice(0, 2).toUpperCase();

  useEffect(() => {
    async function loadSession() {
      try {
        const response = await fetch("/api/session", {
          credentials: "include",
        });

        if (!response.ok) {
          navigate("/login", { replace: true });
          return;
        }

        const data = await response.json();
        setUser(data.user);
      } catch {
        navigate("/login", { replace: true });
      } finally {
        setIsCheckingSession(false);
      }
    }

    loadSession();
  }, [navigate]);

  async function handleLogout() {
    await fetch("/api/logout", {
      method: "POST",
      credentials: "include",
    });
    navigate("/login", { replace: true });
  }

  if (isCheckingSession) {
    return (
      <main className="grid min-h-dvh place-items-center bg-slate-50">
        <div className="size-9 animate-spin rounded-full border-4 border-brand/25 border-t-brand" aria-label="Loading" />
      </main>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <header className="fixed inset-x-0 top-0 z-20 flex h-18 items-center justify-between border-b border-slate-200 bg-white px-5 md:pl-6 md:pr-8">
        <div className="flex items-center gap-3">
          <img src={brandLogoUrl} alt="" className="size-10" aria-hidden="true" />
          <span className="hidden text-sm font-bold uppercase tracking-wide text-slate-800 sm:inline">Task Management System</span>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setIsUserMenuOpen((open) => !open)}
            className="flex items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-brand/15"
            aria-expanded={isUserMenuOpen}
          >
            <span className="grid size-9 place-items-center rounded-full bg-brand text-xs font-bold text-white">{initials}</span>
            <span className="font-semibold text-slate-800">{username}</span>
            <svg viewBox="0 0 24 24" className="size-4 text-slate-500" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          {isUserMenuOpen && (
            <div className="absolute right-0 mt-2 w-40 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
              <button type="button" onClick={handleLogout} className="w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50">
                Log out
              </button>
            </div>
          )}
        </div>
      </header>

      <aside className="fixed bottom-0 left-0 top-18 hidden w-52 border-r border-slate-200 bg-white px-4 py-7 md:block">
        <div className="flex items-center gap-3 rounded-xl bg-brand-soft px-4 py-3 text-sm font-bold text-brand">
          <img src={applicationBlueUrl} alt="" className="size-5 object-contain" aria-hidden="true" />
          App List
        </div>
      </aside>

      <main className="pt-18 md:pl-52">
        <div className="mx-auto max-w-[1500px] px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <svg viewBox="0 0 24 24" className="size-8 text-brand" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M6 3h10l3 3v15H6Z" />
                <path d="M16 3v4h4M9 12h6M9 16h6" />
              </svg>
              <h1 className="text-3xl font-bold tracking-tight">Applications</h1>
            </div>

            <button type="button" className="inline-flex w-fit items-center gap-2 rounded-lg bg-brand px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-brand-dark focus:outline-none focus:ring-4 focus:ring-brand/20">
              <span className="text-xl font-light leading-none">+</span>
              Add Application
            </button>
          </div>

          <div className="mt-8 space-y-4">
            {sampleApplications.map((application) => (
              <ApplicationCard key={application.acronym} application={application} />
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}

export default ApplicationsPage;
