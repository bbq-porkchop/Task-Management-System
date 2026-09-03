import { useEffect, useState } from "react";

function ChangePasswordModal({ onClose }) {
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape" && !isSubmitting) onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isSubmitting, onClose]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    if (form.newPassword !== form.confirmPassword) {
      setError("New passwords do not match");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/change-password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to change the password");
      setForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setSuccess(true);
    } catch (requestError) {
      setError(requestError.message || "Unable to change the password");
    } finally {
      setIsSubmitting(false);
    }
  }

  const passwordInputClasses = "mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15";
  const passwordPattern = "(?=.*[A-Za-z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{8,10}";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !isSubmitting && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="change-password-title" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="flex items-center justify-between">
          <h2 id="change-password-title" className="text-2xl font-bold text-slate-900">Change Password</h2>
          <button type="button" onClick={onClose} disabled={isSubmitting} aria-label="Close" className="grid size-9 place-items-center rounded-lg text-2xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900">×</button>
        </div>

        {success ? (
          <div className="mt-7">
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4 text-sm font-medium text-emerald-700">Password changed successfully.</p>
            <div className="mt-6 flex justify-end"><button type="button" onClick={onClose} className="rounded-xl bg-brand px-5 py-3 text-sm font-bold text-white hover:bg-brand-dark">Done</button></div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-7 space-y-5">
            <label className="block text-sm font-bold text-slate-700">Current Password<input autoFocus name="currentPassword" type="password" value={form.currentPassword} onChange={updateField} required autoComplete="current-password" placeholder="Enter current password" className={passwordInputClasses} /></label>
            <label className="block text-sm font-bold text-slate-700">New Password<input name="newPassword" type="password" value={form.newPassword} onChange={updateField} required minLength="8" maxLength="10" pattern={passwordPattern} autoComplete="new-password" placeholder="Enter new password" title="Use 8–10 characters with at least one letter, number, and special character" className={passwordInputClasses} /></label>
            <label className="block text-sm font-bold text-slate-700">Retype New Password<input name="confirmPassword" type="password" value={form.confirmPassword} onChange={updateField} required minLength="8" maxLength="10" pattern={passwordPattern} autoComplete="new-password" placeholder="Retype new password" className={passwordInputClasses} /></label>
            <p className="text-xs text-slate-500">Use 8–10 characters with at least one letter, number, and special character.</p>
            {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-3 pt-2"><button type="button" onClick={onClose} disabled={isSubmitting} className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button><button type="submit" disabled={isSubmitting} className="rounded-xl bg-brand px-5 py-3 text-sm font-bold text-white hover:bg-brand-dark disabled:opacity-60">{isSubmitting ? "Changing..." : "Change Password"}</button></div>
          </form>
        )}
      </section>
    </div>
  );
}

export default ChangePasswordModal;
