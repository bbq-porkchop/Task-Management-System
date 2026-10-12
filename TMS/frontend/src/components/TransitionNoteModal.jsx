import { useEffect, useState } from "react";

function TransitionNoteModal({ task, isSubmitting, onClose, onConfirm }) {
  const [note, setNote] = useState("");

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape" && !isSubmitting) onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isSubmitting, onClose]);

  function handleSubmit(event) {
    event.preventDefault();
    onConfirm(note.trim());
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/40 px-4 py-8" onMouseDown={(event) => event.target === event.currentTarget && !isSubmitting && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="transition-note-title" className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h2 id="transition-note-title" className="pt-1 text-xl font-bold text-slate-800">{task.name}</h2>
          <button type="button" onClick={onClose} disabled={isSubmitting} aria-label="Close" className="grid size-10 place-items-center rounded-lg text-3xl font-light text-slate-400 transition hover:bg-slate-200 hover:text-slate-700 disabled:opacity-50">×</button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5">
          <label className="block text-sm font-semibold text-slate-600">
            <span>Leave a note</span>
            <textarea autoFocus value={note} onChange={(event) => setNote(event.target.value)} maxLength="2000" rows="5" placeholder="Description" className="mt-2 w-full resize-y rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15" />
          </label>

          <div className="mt-6 flex justify-end">
            <button type="submit" disabled={isSubmitting} className="rounded-xl bg-brand px-5 py-3 text-sm font-bold text-white transition hover:bg-brand-dark focus:outline-none focus:ring-4 focus:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-50">
              {isSubmitting ? "Saving..." : "Confirm"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default TransitionNoteModal;
