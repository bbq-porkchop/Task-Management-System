import { useEffect, useState } from "react";

function TaskFormModal({ applicationAcronym, plans, task = null, readOnly = false, onClose, onSaved }) {
  const isEditing = Boolean(task);
  const [form, setForm] = useState({
    name: task?.name || "",
    description: task?.description || "",
    planName: task?.planName || "",
  });
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape" && !isSubmitting) onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isSubmitting, onClose]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (readOnly) return;
    setError("");
    setIsSubmitting(true);

    try {
      const url = isEditing ? `/api/tasks/${encodeURIComponent(task.id)}` : `/api/applications/${encodeURIComponent(applicationAcronym)}/tasks`;
      const response = await fetch(url, {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ...form, planName: form.planName || null }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || `Unable to ${isEditing ? "update" : "create"} the task`);
      onSaved(data.task);
    } catch (requestError) {
      setError(requestError.message || `Unable to ${isEditing ? "update" : "create"} the task`);
    } finally {
      setIsSubmitting(false);
    }
  }

  const inputClasses = "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15";

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/40 px-4 py-8" onMouseDown={(event) => event.target === event.currentTarget && !isSubmitting && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="task-form-title" className="w-full max-w-xl rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="flex items-center justify-between gap-4">
          <h2 id="task-form-title" className="text-2xl font-bold text-slate-800">{readOnly ? "Task Details" : isEditing ? "Edit Task" : "Add Task"}</h2>
          <button type="button" onClick={onClose} disabled={isSubmitting} aria-label="Close" className="grid size-10 place-items-center rounded-lg text-3xl font-light text-slate-400 transition hover:bg-slate-200 hover:text-slate-700 disabled:opacity-50">×</button>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-5">
          <label className="block text-sm font-semibold text-slate-600">
            Task Name
            <input autoFocus name="name" value={form.name} onChange={updateField} readOnly={readOnly} required maxLength="100" className={`mt-2 ${inputClasses} ${readOnly ? "cursor-default bg-slate-50 focus:border-slate-300 focus:ring-0" : ""}`} />
          </label>

          <label className="block text-sm font-semibold text-slate-600">
            Description
            <textarea name="description" value={form.description} onChange={updateField} readOnly={readOnly} rows="5" className={`mt-2 ${inputClasses} ${readOnly ? "cursor-default resize-none bg-slate-50 focus:border-slate-300 focus:ring-0" : "resize-y"}`} />
          </label>

          <label className="block text-sm font-semibold text-slate-600">
            Plan
            <span className="relative mt-2 block">
              <select name="planName" value={form.planName} onChange={updateField} disabled={readOnly} className={`${inputClasses} appearance-none pr-11 ${readOnly ? "cursor-default bg-slate-50 text-slate-700 opacity-100" : ""}`}>
                <option value="">No Plan</option>
                {plans.map((plan) => <option key={plan.id} value={plan.name}>{plan.name}</option>)}
              </select>
              {!readOnly && <svg viewBox="0 0 24 24" className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-slate-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>}
            </span>
          </label>

          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} disabled={isSubmitting} className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50">{readOnly ? "Close" : "Cancel"}</button>
            {!readOnly && <button type="submit" disabled={isSubmitting} className="rounded-xl bg-brand px-5 py-3 text-sm font-bold text-white transition hover:bg-brand-dark focus:outline-none focus:ring-4 focus:ring-brand/20 disabled:cursor-wait disabled:opacity-60">
              {isSubmitting ? (isEditing ? "Saving..." : "Creating...") : (isEditing ? "Save Changes" : "Create Task")}
            </button>}
          </div>
        </form>
      </section>
    </div>
  );
}

export default TaskFormModal;
