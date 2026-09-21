import { useEffect, useRef, useState } from "react";
import calendarUrl from "../assets/Calendar.svg";

function ApplicationFormModal({ application = null, onClose, onSaved }) {
  const isEditing = Boolean(application);
  const startDateRef = useRef(null);
  const endDateRef = useRef(null);
  const [form, setForm] = useState({
    name: application?.name || "",
    acronym: application?.acronym || "",
    description: application?.description || "",
    startDate: application?.startDate || "",
    endDate: application?.endDate || "",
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

  function updateDateField(event) {
    const { name } = event.currentTarget;
    let { value } = event.currentTarget;
    const dateParts = value.match(/^(\d{5,})(-\d{2}-\d{2})$/);

    if (dateParts) {
      value = `${dateParts[1].slice(0, 4)}${dateParts[2]}`;
      event.currentTarget.value = value;
    }

    setForm((current) => ({ ...current, [name]: value }));
    setError("");
  }

  function openDatePicker(inputRef) {
    const input = inputRef.current;
    if (!input) return;
    if (typeof input.showPicker === "function") input.showPicker();
    else input.focus();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const response = await fetch(isEditing ? `/api/applications/${application.id}` : "/api/applications", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || `Unable to ${isEditing ? "update" : "create"} the application`);
      onSaved(data.application);
    } catch (requestError) {
      setError(requestError.message || `Unable to ${isEditing ? "update" : "create"} the application`);
    } finally {
      setIsSubmitting(false);
    }
  }

  const inputClasses = "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15";

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/40 px-4 py-8" onMouseDown={(event) => event.target === event.currentTarget && !isSubmitting && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="application-form-title" className="w-full max-w-xl rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="flex items-center justify-between gap-4">
          <h2 id="application-form-title" className="text-2xl font-bold text-slate-800">{isEditing ? "Edit Application" : "Add Application"}</h2>
          <button type="button" onClick={onClose} disabled={isSubmitting} aria-label="Close" className="grid size-10 place-items-center rounded-lg text-3xl font-light text-slate-400 transition hover:bg-slate-200 hover:text-slate-700 disabled:opacity-50">×</button>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-5">
          <label className="block text-sm font-semibold text-slate-600">
            Application Name
            <input autoFocus name="name" value={form.name} onChange={updateField} required maxLength="100" className={`mt-2 ${inputClasses}`} />
          </label>

          <label className="block text-sm font-semibold text-slate-600">
            Acronym
            <input name="acronym" value={form.acronym} onChange={updateField} required maxLength="50" className={`mt-2 ${inputClasses} uppercase`} />
          </label>

          <label className="block text-sm font-semibold text-slate-600">
            Description
            <textarea name="description" value={form.description} onChange={updateField} required rows="4" className={`mt-2 ${inputClasses} resize-y`} />
          </label>

          <label className="block text-sm font-semibold text-slate-600">
            Start Date
            <span className="relative mt-2 block">
              <input ref={startDateRef} name="startDate" type="date" value={form.startDate} onInput={updateDateField} min="1000-01-01" max="9999-12-31" required className={`${inputClasses} pr-12 [&::-webkit-calendar-picker-indicator]:opacity-0`} />
              <button type="button" onClick={() => openDatePicker(startDateRef)} aria-label="Choose start date" className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg transition hover:bg-slate-100 focus:outline-none focus:ring-4 focus:ring-brand/15">
                <img src={calendarUrl} alt="" className="size-5" aria-hidden="true" />
              </button>
            </span>
          </label>

          <label className="block text-sm font-semibold text-slate-600">
            End Date
            <span className="relative mt-2 block">
              <input ref={endDateRef} name="endDate" type="date" value={form.endDate} onInput={updateDateField} min={form.startDate || "1000-01-01"} max="9999-12-31" required className={`${inputClasses} pr-12 [&::-webkit-calendar-picker-indicator]:opacity-0`} />
              <button type="button" onClick={() => openDatePicker(endDateRef)} aria-label="Choose end date" className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg transition hover:bg-slate-100 focus:outline-none focus:ring-4 focus:ring-brand/15">
                <img src={calendarUrl} alt="" className="size-5" aria-hidden="true" />
              </button>
            </span>
          </label>

          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} disabled={isSubmitting} className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50">Cancel</button>
            <button type="submit" disabled={isSubmitting} className="rounded-xl bg-brand px-5 py-3 text-sm font-bold text-white transition hover:bg-brand-dark focus:outline-none focus:ring-4 focus:ring-brand/20 disabled:cursor-wait disabled:opacity-60">
              {isSubmitting ? (isEditing ? "Saving..." : "Creating...") : (isEditing ? "Save Changes" : "Create Application")}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default ApplicationFormModal;
