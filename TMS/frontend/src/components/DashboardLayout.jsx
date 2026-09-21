import { useEffect, useRef, useState } from "react";
import { matchPath, NavLink, useLocation, useNavigate } from "react-router";
import applicationBlackUrl from "../assets/ApplicationBlack.svg";
import applicationBlueUrl from "../assets/ApplicationBlue.svg";
import brandLogoUrl from "../assets/BrandLogo.svg";
import plansBlackUrl from "../assets/PlansBlack.svg";
import plansBlueUrl from "../assets/PlansBlue.svg";
import taskBlackUrl from "../assets/TaskBlack.svg";
import taskBlueUrl from "../assets/TaskBlue.svg";
import userManagementBlackUrl from "../assets/UserManagementBlack.svg";
import userManagementBlueUrl from "../assets/UserManagementBlue.svg";
import { getRoleColourClasses, hasApplicationAccess, hasRole, sortRoles } from "../utils/roles.js";
import ChangePasswordModal from "./ChangePasswordModal.jsx";

//consistent headers and siderbars. Param user contains user object, children contains jsx placed
function DashboardLayout({ user, children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const userMenuRef = useRef(null);
  const username = user?.username || "User"; //store username
  const initials = username.slice(0, 2).toUpperCase();
  //Cosmetic
  const roleNames = sortRoles(user?.roles).join(", ") || "User";
  const profileColours = getRoleColourClasses(user?.roles);
  const applicationPage = matchPath("/applications/:acronym/:tab", location.pathname);
  const selectedAcronym = applicationPage?.params.acronym;
  const applicationTabs = selectedAcronym ? [
    { label: "Plans and Tasks", path: `/applications/${encodeURIComponent(selectedAcronym)}/plans-tasks`, defaultIcon: plansBlackUrl, activeIcon: plansBlueUrl },
    { label: "Task Board", path: `/applications/${encodeURIComponent(selectedAcronym)}/task-board`, defaultIcon: taskBlackUrl, activeIcon: taskBlueUrl },
  ] : [];

  //sidebar display status
  const navigation = [
    hasApplicationAccess(user) && {
      label: "Applications",
      path: "/applications",
      defaultIcon: applicationBlackUrl,
      activeIcon: applicationBlueUrl,
    },
    hasRole(user, "Admin") && {
      label: "User Management",
      path: "/user-management",
      defaultIcon: userManagementBlackUrl,
      activeIcon: userManagementBlueUrl,
    },
  ].filter(Boolean); //remove false

  //close profile popup when click outside
  useEffect(() => {
    if (!isUserMenuOpen) return undefined;

    function handleOutsideClick(event) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setIsUserMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isUserMenuOpen]);

  //logout
  async function handleLogout() {
    await fetch("/api/logout", { method: "POST", credentials: "include" });
    navigate("/login", { replace: true });
  }

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <header className="fixed inset-x-0 top-0 z-20 flex h-18 items-center justify-between border-b border-slate-200 bg-white px-5 md:pl-6 md:pr-8">
        <div className="flex items-center gap-3">
          <img src={brandLogoUrl} alt="" className="size-10" aria-hidden="true" />
          <span className="hidden text-sm font-bold uppercase tracking-wide text-slate-800 sm:inline">Task Management System</span>
        </div>

        <div ref={userMenuRef} className="relative">
          <button type="button" onClick={() => setIsUserMenuOpen((open) => !open)} className="flex items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-slate-200 focus:outline-none focus:ring-4 focus:ring-brand/15" aria-expanded={isUserMenuOpen}>
            <span className={`grid size-9 place-items-center rounded-full text-xs font-bold text-white ${profileColours.avatar}`}>{initials}</span>
            <span className="text-left">
              <span className="block font-semibold leading-tight text-slate-800">{username}</span>
              <span className="mt-0.5 block whitespace-nowrap text-xs leading-tight text-slate-500">{roleNames}</span>
            </span>
            <svg viewBox="0 0 24 24" className="size-4 text-slate-500" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          {isUserMenuOpen && (
            <div className="absolute right-0 mt-2 w-max min-w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
              <div className="flex items-center gap-3 px-2 py-2">
                <span className={`grid size-11 shrink-0 place-items-center rounded-full text-sm font-bold text-white ${profileColours.avatar}`}>{initials}</span>
                <div className="min-w-0">
                  <p className="font-bold text-slate-900">{username}</p>
                  <p className="mt-0.5 whitespace-nowrap text-sm text-slate-500">{roleNames}</p>
                </div>
              </div>
              <div className="my-2 border-t border-slate-200" />
              <button
                type="button"
                onClick={() => {
                  setIsUserMenuOpen(false);
                  setIsPasswordModalOpen(true);
                }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-200 hover:text-slate-900 focus:outline-none focus:ring-4 focus:ring-brand/15"
              >
                <svg viewBox="0 0 24 24" className="size-5 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <rect x="5" y="10" width="14" height="10" rx="2" />
                  <path d="M8.5 10V7.5a3.5 3.5 0 0 1 7 0V10" />
                </svg>
                Change Password
              </button>
              <div className="my-2 border-t border-slate-200" />
              <button type="button" onClick={handleLogout} className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-200 hover:text-slate-900 focus:outline-none focus:ring-4 focus:ring-brand/15">
                <svg viewBox="0 0 24 24" className="size-5 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <path d="M14 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-3M10 12h11m-3-3 3 3-3 3" />
                </svg>
                Log Out
              </button>
            </div>
          )}
        </div>
      </header>

      <aside className="fixed bottom-0 left-0 top-18 hidden w-60 border-r border-slate-200 bg-white px-4 py-7 md:block">
        <nav className="space-y-2" aria-label="Main navigation">
          {navigation.map((item) => (
            <div key={item.path}>
              <NavLink to={item.path} end className={({ isActive }) => `flex items-center gap-3 whitespace-nowrap rounded-xl px-4 py-3 text-sm font-bold transition ${isActive ? "bg-brand-soft text-brand" : "text-slate-700 hover:bg-slate-50"}`}>
                {({ isActive }) => (
                  <>
                    <img src={isActive || (item.path === "/applications" && selectedAcronym) ? item.activeIcon : item.defaultIcon} alt="" className="size-5 object-contain" aria-hidden="true" />
                    {item.label}
                  </>
                )}
              </NavLink>
              {item.path === "/applications" && applicationTabs.length > 0 && (
                <div className="ml-6 border-l-2 border-blue-200 pl-3">
                  {applicationTabs.map((tab) => (
                    <NavLink key={tab.path} to={tab.path} className={({ isActive }) => `relative flex items-center gap-3 whitespace-nowrap rounded-xl px-3 py-3 text-sm font-bold transition ${isActive ? "bg-brand-soft text-brand before:absolute before:-left-[14px] before:inset-y-1 before:w-1 before:rounded-full before:bg-brand" : "text-slate-700 hover:bg-slate-50"}`}>
                      {({ isActive }) => (
                        <>
                          <img src={isActive ? tab.activeIcon : tab.defaultIcon} alt="" className="size-5 object-contain" aria-hidden="true" />
                          {tab.label}
                        </>
                      )}
                    </NavLink>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>
      </aside>

      <main className="pt-18 md:pl-60">{children}</main>
      {isPasswordModalOpen && <ChangePasswordModal onClose={() => setIsPasswordModalOpen(false)} />}
    </div>
  );
}

export default DashboardLayout;
