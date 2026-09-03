import { useEffect, useRef, useState } from "react";
import { normalizeRoles, sortRoles, USER_ROLES } from "../utils/roles.js";

function UserFormModal({ user, onClose, onSaved }) {
  const isEditing = Boolean(user);
  const [form, setForm] = useState({
    username: user?.username || "",
    email: user?.email || "",
    password: "",
    roles: normalizeRoles(user?.roles),
    isActive: user?.isActive ?? true,
  });
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRolesOpen, setIsRolesOpen] = useState(false);
  const rolesDropdownRef = useRef(null);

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

  useEffect(() => {
    function handleOutsideClick(event) {
      if (rolesDropdownRef.current && !rolesDropdownRef.current.contains(event.target)) {
        setIsRolesOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setError("");
  }

  function toggleRole(role) {
    setForm((current) => ({
      ...current,
      roles: current.roles.includes(role)
        ? current.roles.filter((item) => item !== role)
        : [...current.roles, role],
    }));
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const response = await fetch(isEditing ? `/api/users/${user.id}` : "/api/users", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to save the user");
      onSaved(data.user, Boolean(data.loggedOut));
    } catch (requestError) {
      setError(requestError.message || "Unable to save the user");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="user-form-title" className="max-h-[calc(100dvh-2rem)] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="flex items-center justify-between">
          <h2 id="user-form-title" className="text-2xl font-bold text-slate-900">{isEditing ? "Edit User" : "Create User"}</h2>
          <button type="button" onClick={onClose} disabled={isSubmitting} aria-label="Close" className="grid size-9 place-items-center rounded-lg text-2xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50">×</button>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-5">
          <label className="block text-sm font-bold text-slate-700">Username
            <input autoFocus={!isEditing} name="username" value={form.username} onChange={updateField} readOnly={isEditing} required maxLength="50" placeholder="Enter username" className={`mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition placeholder:text-slate-400 ${isEditing ? "cursor-not-allowed bg-slate-100 text-slate-500" : "focus:border-brand focus:ring-4 focus:ring-brand/15"}`} />
            {isEditing && <span className="mt-2 block text-xs font-normal text-slate-500">Username cannot be changed.</span>}
          </label>
          <label className="block text-sm font-bold text-slate-700">Email
            <input name="email" type="email" value={form.email} onChange={updateField} required maxLength="100" pattern="[^\s@]+@[^\s@]+\.[A-Za-z]{2,}" title="Enter a valid email address, such as user@example.com" placeholder="Enter email" className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15" />
          </label>
          <label className="block text-sm font-bold text-slate-700">Password
            <input name="password" type="password" value={form.password} onChange={updateField} required={!isEditing} minLength="8" maxLength="10" pattern="(?=.*[A-Za-z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{8,10}" title="Use 8–10 characters with at least one letter, number, and special character" autoComplete="new-password" placeholder={isEditing ? "Leave blank to keep current password" : "Enter password"} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15" />
            {isEditing && <span className="mt-2 block text-xs font-normal text-slate-500">Leave blank to keep the current password.</span>}
            <span className="mt-2 block text-xs font-normal text-slate-500">Use 8–10 characters with at least one letter, number, and special character.</span>
          </label>

          <fieldset ref={rolesDropdownRef} className="relative">
            <legend className="text-sm font-bold text-slate-700">Roles</legend>
            <button type="button" onClick={() => setIsRolesOpen((open) => !open)} aria-expanded={isRolesOpen} className={`mt-2 flex min-h-13 w-full items-center gap-2 rounded-xl border bg-white px-3 py-2 text-left outline-none transition ${isRolesOpen ? "border-brand ring-4 ring-brand/15" : "border-slate-300"}`}>
              <span className="flex flex-1 flex-wrap gap-2">
                {form.roles.length === 0
                  ? <span className="px-1 text-slate-400">Select roles</span>
                  : sortRoles(form.roles).map((role) => <span key={role} className="rounded-md bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand">{role} <span role="button" tabIndex="0" aria-label={`Remove ${role}`} onClick={(event) => { event.stopPropagation(); toggleRole(role); }} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); toggleRole(role); } }} className="ml-1">×</span></span>)}
              </span>
              <svg viewBox="0 0 24 24" className={`size-5 shrink-0 text-slate-500 transition ${isRolesOpen ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
            </button>
            {isRolesOpen && (
              <div className="absolute inset-x-0 top-full z-20 mt-1 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                {USER_ROLES.map((role) => <label key={role} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"><input type="checkbox" checked={form.roles.includes(role)} onChange={() => toggleRole(role)} className="size-4 accent-[#0C66E4]" />{role}</label>)}
              </div>
            )}
          </fieldset>

          <fieldset>
            <legend className="text-sm font-bold text-slate-700">Status</legend>
            <div className="mt-2 grid max-w-sm grid-cols-2">
              {[true, false].map((isActive) => <button key={String(isActive)} type="button" onClick={() => setForm((current) => ({ ...current, isActive }))} className={`flex items-center justify-center gap-2 border px-4 py-3 text-sm font-bold first:rounded-l-xl last:rounded-r-xl ${form.isActive === isActive ? "z-10 border-brand bg-brand-soft text-brand" : "border-slate-300 text-slate-700"}`}><span className={`size-2.5 rounded-full ${isActive ? "bg-emerald-500" : "bg-red-500"}`} />{isActive ? "Active" : "Disabled"}</button>)}
            </div>
          </fieldset>

          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} disabled={isSubmitting} className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50">Cancel</button>
            <button type="submit" disabled={isSubmitting} className="rounded-xl bg-brand px-5 py-3 text-sm font-bold text-white transition hover:bg-brand-dark focus:outline-none focus:ring-4 focus:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-60">{isSubmitting ? "Saving..." : isEditing ? "Save Changes" : "Create User"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default UserFormModal;
