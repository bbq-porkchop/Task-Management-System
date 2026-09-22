import { useEffect, useState } from "react";

const STATE_STYLES = {
  open: { dot: "bg-slate-500", text: "text-slate-700" },
  todo: { dot: "bg-amber-500", text: "text-amber-700" },
  doing: { dot: "bg-blue-500", text: "text-blue-700" },
  done: { dot: "bg-emerald-500", text: "text-emerald-700" },
  closed: { dot: "bg-rose-500", text: "text-rose-700" },
};

const STATE_LABELS = { open: "Open", todo: "To Do", doing: "Doing", done: "Done", closed: "Closed" };

function formatHistoryDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { date: "—", time: "—" };
  return {
    date: new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(date),
    time: new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }).format(date),
  };
}

function TaskHistoryModal({ task, onClose }) {
  const [history, setHistory] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    async function loadHistory() {
      try {
        const response = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/history`, { credentials: "include" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Unable to load task history");
        if (!cancelled) setHistory(data.history);
      } catch (requestError) {
        if (!cancelled) setError(requestError.message || "Unable to load task history");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    loadHistory();
    return () => { cancelled = true; };
  }, [task.id]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/40 px-4 py-8" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="task-history-title" className="flex aspect-square w-full max-w-[600px] flex-col rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-5">
          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-slate-400">Task History</p>
            <h2 id="task-history-title" className="mt-2 text-2xl font-bold text-slate-900">{task.name}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close task history" className="grid size-10 place-items-center rounded-lg text-3xl font-light text-slate-400 transition hover:bg-slate-200 hover:text-slate-700 focus:outline-none focus:ring-4 focus:ring-brand/15">×</button>
        </div>

        <div className="mt-5 min-h-0 flex-1 overflow-y-auto pr-2">
          {isLoading && <div className="grid min-h-48 place-items-center"><div className="size-8 animate-spin rounded-full border-4 border-brand/25 border-t-brand" aria-label="Loading task history" /></div>}
          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
          {!isLoading && !error && history.length === 0 && <p className="py-14 text-center text-sm text-slate-500">No state transitions have been recorded yet.</p>}
          {!isLoading && !error && history.length > 0 && (
            <ol className="relative ml-3 border-l border-slate-200">
              {history.map((entry, index) => {
                const formatted = formatHistoryDate(entry.transitionedAt);
                const style = STATE_STYLES[entry.state] || STATE_STYLES.open;
                return (
                  <li key={`${entry.transitionedAt}-${index}`} className="relative grid w-full grid-cols-3 items-start gap-3 px-[5%] pb-6">
                    <span className={`absolute -left-2 top-1 size-4 rounded-full border-4 border-white ${style.dot}`} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className={`text-base font-bold ${style.text}`}>{STATE_LABELS[entry.state] || entry.state}</p>
                      <p className="mt-1 truncate text-sm font-semibold text-slate-500" title={entry.transitionedBy}>{entry.transitionedBy}</p>
                    </div>
                    <p className="whitespace-nowrap text-sm font-medium text-slate-500">{formatted.date}</p>
                    <p className="whitespace-nowrap text-sm font-medium text-slate-500">{formatted.time}</p>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </section>
    </div>
  );
}

export default TaskHistoryModal;
