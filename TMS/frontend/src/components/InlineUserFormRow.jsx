import { useId, useState } from "react";
import saveBlackUrl from "../assets/SaveBlack.svg";
import { normalizeRoles, sortRoles, USER_ROLES } from "../utils/roles.js";

function InlineUserFormRow({ user = null, onCancel, onSaved }) {
  const isEditing = Boolean(user); //if creating, user is null
  const formId = `user-row-${useId().replaceAll(":", "")}`;
  const [form, setForm] = useState({
    username: user?.username || "",
    email: user?.email || "",
    password: "",
    roles: normalizeRoles(user?.roles),
    isActive: user?.isActive ?? true,
  });
  const [isRolesOpen, setIsRolesOpen] = useState(false); //display drop down role
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setError("");
  }

  function toggleRole(role) {
    setForm((current) => ({
      ...current,
      roles: current.roles.includes(role) ? current.roles.filter((item) => item !== role) : [...current.roles, role],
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
      await onSaved(data.user, Boolean(data.loggedOut));
    } catch (requestError) {
      setError(requestError.message || "Unable to save the user");
    } finally {
      setIsSubmitting(false);
    }
  }

  const inputClasses = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15";

  return (
    <tr className="bg-brand-soft/30 align-top">
      <td className="px-4 py-4">{isEditing ? <span className="block px-1 py-2 text-sm font-semibold text-slate-700">{form.username}</span> : <input form={formId} autoFocus name="username" value={form.username} onChange={updateField} required maxLength="50" placeholder="Username" aria-label="Username" className={inputClasses} />}</td>
      <td className="px-4 py-4">
        <button type="button" onClick={() => setIsRolesOpen((open) => !open)} aria-expanded={isRolesOpen} className={`flex min-h-10 w-full min-w-48 items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-left text-sm outline-none transition ${isRolesOpen ? "border-brand ring-4 ring-brand/15" : "border-slate-300"}`}>
          <span className="flex flex-wrap gap-1">
            {form.roles.length ? (
              sortRoles(form.roles).map((role) => (
                <span key={role} className="rounded bg-brand-soft px-1.5 py-0.5 text-[11px] font-semibold text-brand">
                  {role}
                </span>
              ))
            ) : (
              <span className="text-slate-400">Select roles</span>
            )}
          </span>
          <svg viewBox="0 0 24 24" aria-hidden="true" className={`size-5 shrink-0 self-center text-slate-500 transition-transform ${isRolesOpen ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {isRolesOpen && (
          <div className="mt-2 rounded-lg border border-slate-200 bg-white p-1.5 shadow-md">
            {USER_ROLES.map((role) => (
              <label key={role} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
                <input type="checkbox" checked={form.roles.includes(role)} onChange={() => toggleRole(role)} className="size-4 accent-[#0C66E4]" />
                {role}
              </label>
            ))}
          </div>
        )}
      </td>
      <td className="whitespace-nowrap px-4 py-5 text-sm text-slate-400">{isEditing ? "Saved on update" : "—"}</td>
      <td className="whitespace-nowrap px-4 py-5 text-sm text-slate-400">{isEditing ? "Unchanged" : "On creation"}</td>
      <td className="px-4 py-4">{isEditing ? <span className="block px-1 py-2 text-sm text-slate-600">{form.email}</span> : <input form={formId} name="email" type="email" value={form.email} onChange={updateField} required maxLength="100" pattern="[^\s@]+@[^\s@]+\.[A-Za-z]{2,}" title="Enter a valid email address, such as user@example.com" placeholder="Email" aria-label="Email" className={inputClasses} />}</td>
      <td className="px-4 py-4">
        <input form={formId} name="password" type="password" value={form.password} onChange={updateField} required={!isEditing} minLength="8" maxLength="10" pattern="(?=.*[A-Za-z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{8,10}" title="Use 8–10 characters with at least one letter, number, and special character" autoComplete="new-password" placeholder={isEditing ? "Optional new password" : "Password"} aria-label={isEditing ? "New password (optional)" : "Password"} className={inputClasses} />
        <p className="mt-1 text-[11px] leading-4 text-slate-500">8–10 characters: letter, number and special character.</p>
      </td>
      <td className="px-4 py-4">
        <button type="button" onClick={() => setForm((current) => ({ ...current, isActive: !current.isActive }))} className={`inline-flex items-center gap-2 rounded-md px-2.5 py-2 text-xs font-bold ${form.isActive ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
          <span className={`size-2 rounded-full ${form.isActive ? "bg-emerald-500" : "bg-red-500"}`} />
          {form.isActive ? "Active" : "Disabled"}
        </button>
      </td>
      <td className="px-4 py-4 text-center">
        <form id={formId} onSubmit={handleSubmit} />
        <div className="flex justify-center gap-2">
          <button form={formId} type="submit" disabled={isSubmitting} aria-label={isSubmitting ? "Saving user" : "Save user"} title="Save" className="inline-grid size-10 place-items-center rounded-lg border border-slate-300 bg-white transition hover:bg-slate-200 focus:outline-none focus:ring-4 focus:ring-brand/15 disabled:cursor-wait disabled:opacity-50">
            <img src={saveBlackUrl} alt="" className="size-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={onCancel} disabled={isSubmitting} aria-label="Cancel" title="Cancel" className="inline-grid size-10 place-items-center rounded-lg border border-slate-300 bg-white text-xl text-slate-600 transition hover:bg-slate-200 focus:outline-none focus:ring-4 focus:ring-brand/15 disabled:opacity-50">
            ×
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-2 min-w-36 text-left text-xs leading-4 text-red-700">
            {error}
          </p>
        )}
      </td>
    </tr>
  );
}

export default InlineUserFormRow;
