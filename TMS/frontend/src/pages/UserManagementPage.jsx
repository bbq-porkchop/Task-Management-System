import { useEffect, useState } from "react";
import { Navigate, useNavigate, useOutletContext } from "react-router";
import editBlackUrl from "../assets/EditBlack.svg";
import InlineUserFormRow from "../components/InlineUserFormRow.jsx";
import { getLandingPath, getRoleColourClasses, hasRole, sortRoles } from "../utils/roles.js";

//date formatting (dd/mm/yyyy)
function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(value));
}

function UserManagementPage() {
  const navigate = useNavigate();
  const { user: currentUser, setUser: setAuthenticatedUser } = useOutletContext(); //stores current logged in user
  const [users, setUsers] = useState([]); //stores all backend users
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [isCreating, setIsCreating] = useState(false); //display creation form
  const [editingUserId, setEditingUserId] = useState(null); //store editing uuid
  const [updatingStatusId, setUpdatingStatusId] = useState(null);
  const [actionError, setActionError] = useState("");

  //close editing forms, open create form
  function openCreateRow() {
    setEditingUserId(null);
    setIsCreating(true);
  }

  //close create form, open editing form
  function openEditRow(user) {
    setIsCreating(false);
    setEditingUserId(user.id);
  }

  //save handling
  async function handleUserSaved(savedUser, wasLoggedOut) {
    const disabledOwnAccount = savedUser.id === currentUser.id && !savedUser.isActive;

    //self decativate, redirect to log out
    if (wasLoggedOut || disabledOwnAccount) {
      try {
        await fetch("/api/logout", {
          method: "POST",
          credentials: "include",
        });
      } finally {
        navigate("/login", { replace: true });
      }
      return;
    }

    //update user list after saving
    setUsers((current) => {
      const exists = current.some((user) => user.id === savedUser.id); //check if user exist
      const nextUsers = exists ? current.map((user) => (user.id === savedUser.id ? savedUser : user)) : [...current, savedUser]; //replace matching account
      return nextUsers.sort((a, b) => a.username.localeCompare(b.username)); //sort list of displayed users
    });
    if (savedUser.id === currentUser.id) {
      //update current user authorizations
      setAuthenticatedUser((current) => ({ ...current, username: savedUser.username, email: savedUser.email, roles: savedUser.roles }));
    }

    //close form
    setIsCreating(false);
    setEditingUserId(null);
  }

  //toggle active onclick
  async function toggleUserStatus(user) {
    setUpdatingStatusId(user.id);
    setActionError("");

    try {
      const response = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          username: user.username,
          email: user.email,
          password: "",
          roles: user.roles,
          isActive: !user.isActive,
          originalUser: user,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to update the user status");
      await handleUserSaved(data.user, Boolean(data.loggedOut));
    } catch (requestError) {
      setActionError(requestError.message || "Unable to update the user status");
    } finally {
      setUpdatingStatusId(null);
    }
  }

  //recheck if current user still have admin permission
  useEffect(() => {
    async function loadPage() {
      if (!hasRole(currentUser, "Admin")) {
        setIsLoading(false);
        return;
      }

      try {
        const usersResponse = await fetch("/api/users", { credentials: "include" });
        const usersData = await usersResponse.json();
        if (!usersResponse.ok) throw new Error(usersData.message || "Unable to load users");
        setUsers(usersData.users);
      } catch (requestError) {
        setError(requestError.message || "Unable to load users");
      } finally {
        setIsLoading(false);
      }
    }

    loadPage();
  }, [currentUser]);

  //Keep the table synchronized when another administrator changes a user.
  useEffect(() => {
    function handleUserUpdated(event) {
      const { user: updatedUser, updatedByUserId } = event.detail || {};
      if (!updatedUser || updatedByUserId === currentUser.id) return;

      setUsers((current) => {
        const exists = current.some((user) => user.id === updatedUser.id);
        const nextUsers = exists ? current.map((user) => (user.id === updatedUser.id ? updatedUser : user)) : [...current, updatedUser];
        return nextUsers.sort((a, b) => a.username.localeCompare(b.username));
      });

      setEditingUserId((current) => {
        if (current !== updatedUser.id) return current;
        setActionError("This user was updated by another admin. The latest information is now displayed.");
        return null;
      });
    }

    window.addEventListener("tms:user-updated", handleUserUpdated);
    return () => window.removeEventListener("tms:user-updated", handleUserUpdated);
  }, [currentUser.id]);

  //prevent non admin from seeing page
  if (!hasRole(currentUser, "Admin")) {
    return <Navigate to={getLandingPath(currentUser)} replace />;
  }

  return (
    <div className="mx-auto max-w-[1500px] px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">User Management</h1>
          <p className="mt-2 text-sm text-slate-500">Manage users and their roles. Users can have multiple roles and active or inactive accounts.</p>
        </div>
        <button type="button" onClick={openCreateRow} disabled={isCreating} className="inline-flex w-fit items-center gap-2 rounded-lg bg-brand px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-brand-dark focus:outline-none focus:ring-4 focus:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-60">
          <span className="text-xl font-light leading-none">+</span> Create User
        </button>
      </div>

      {actionError && (
        <p role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError}
        </p>
      )}

      <section className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03]">
        {isLoading ? (
          <div className="grid min-h-64 place-items-center">
            <div className="size-8 animate-spin rounded-full border-4 border-brand/25 border-t-brand" aria-label="Loading users" />
          </div>
        ) : error ? (
          <p role="alert" className="m-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1220px] text-left">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-4 font-bold">User name</th>
                  <th className="px-5 py-4 font-bold">Roles</th>
                  <th className="px-5 py-4 font-bold">Updated On</th>
                  <th className="px-5 py-4 font-bold">Created On</th>
                  <th className="px-5 py-4 font-bold">Email</th>
                  <th className="px-5 py-4 font-bold">Password</th>
                  <th className="px-5 py-4 font-bold">Status</th>
                  <th className="px-6 py-4 text-center font-bold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {isCreating && <InlineUserFormRow onCancel={() => setIsCreating(false)} onSaved={handleUserSaved} />}
                {users.map((user) => {
                  if (editingUserId === user.id) {
                    return <InlineUserFormRow key={user.id} user={user} onCancel={() => setEditingUserId(null)} onSaved={handleUserSaved} />;
                  }
                  const initials = user.username.slice(0, 2).toUpperCase();
                  const colours = getRoleColourClasses(user.roles);
                  return (
                    <tr key={user.id} className="transition hover:bg-slate-50/70">
                      <td className="px-6 py-5">
                        <div className="flex items-center gap-3">
                          <span className={`grid size-10 shrink-0 place-items-center rounded-full text-xs font-bold text-white ${colours.avatar}`}>{initials}</span>
                          <p className={`font-bold ${colours.username}`}>{user.username}</p>
                        </div>
                      </td>
                      <td className="px-5 py-5">
                        <div className="flex max-w-sm flex-wrap gap-2">
                          {sortRoles(user.roles).map((role) => (
                            <span key={role} className="rounded-md bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand">
                              {role}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-5 text-sm text-slate-600">{formatDate(user.updatedAt)}</td>
                      <td className="whitespace-nowrap px-5 py-5 text-sm text-slate-600">{formatDate(user.createdAt)}</td>
                      <td className="px-5 py-5 text-sm text-slate-600">{user.email}</td>
                      <td className="px-5 py-5 text-sm tracking-widest text-slate-500" aria-label="Password hidden">
                        ••••••••
                      </td>
                      <td className="px-5 py-5">
                        <button type="button" onClick={() => toggleUserStatus(user)} disabled={updatingStatusId === user.id} aria-label={`${user.isActive ? "Disable" : "Activate"} ${user.username}`} className={`inline-flex items-center gap-2 rounded-md px-2.5 py-1 text-xs font-bold transition hover:ring-2 hover:ring-current/20 focus:outline-none focus:ring-4 focus:ring-brand/15 disabled:cursor-wait disabled:opacity-50 ${user.isActive ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                          <span className={`size-2 rounded-full ${user.isActive ? "bg-emerald-500" : "bg-red-500"}`} />
                          {updatingStatusId === user.id ? "Updating..." : user.isActive ? "Active" : "Disabled"}
                        </button>
                      </td>
                      <td className="px-6 py-5 text-center">
                        <button type="button" onClick={() => openEditRow(user)} aria-label={`Edit ${user.username}`} className="inline-grid size-10 place-items-center rounded-lg border border-slate-300 transition hover:bg-slate-200 focus:outline-none focus:ring-4 focus:ring-brand/15">
                          <img src={editBlackUrl} alt="" className="size-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {users.length === 0 && !isCreating && (
                  <tr>
                    <td colSpan="8" className="px-6 py-12 text-center text-sm text-slate-500">
                      No users found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default UserManagementPage;
