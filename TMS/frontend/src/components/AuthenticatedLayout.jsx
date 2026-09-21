import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { getLandingPath, hasApplicationAccess, hasRole } from "../utils/roles.js";
import DashboardLayout from "./DashboardLayout.jsx";

function AuthenticatedLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  //store the user and set the state
  useEffect(() => {
    async function loadSession() {
      try {
        const response = await fetch("/api/auth", { credentials: "include" });
        if (response.ok) {
          const data = await response.json();
          setUser(data.user);
        }
      } finally {
        setIsCheckingSession(false);
      }
    }

    loadSession();
  }, []);

  //Handle authentication changes through events
  useEffect(() => {
    if (!user) return undefined;

    const events = new EventSource("/api/auth/events");

    async function handleAuthChanged(event) {
      const data = JSON.parse(event.data);

      if (data.loggedOut || !data.user) {
        events.close();
        setUser(null);
        await fetch("/api/logout", { method: "POST", credentials: "include" }).catch(() => {});
        navigate("/login", { replace: true });
        return;
      }

      setUser(data.user);
      const lostCurrentAccess = (location.pathname === "/user-management" && !hasRole(data.user, "Admin")) || (location.pathname === "/applications" && !hasApplicationAccess(data.user));

      if (lostCurrentAccess) {
        navigate(getLandingPath(data.user), { replace: true });
      }
    }

    function handleUserUpdated(event) {
      const data = JSON.parse(event.data);
      window.dispatchEvent(new CustomEvent("tms:user-updated", { detail: data }));
    }

    events.addEventListener("auth-changed", handleAuthChanged);
    events.addEventListener("user-updated", handleUserUpdated);
    return () => {
      events.removeEventListener("auth-changed", handleAuthChanged);
      events.removeEventListener("user-updated", handleUserUpdated);
      events.close();
    };
  }, [user?.id, location.pathname, navigate]);

  //loading
  if (isCheckingSession) {
    return (
      <main className="grid min-h-dvh place-items-center bg-slate-50">
        <div className="size-9 animate-spin rounded-full border-4 border-brand/25 border-t-brand" aria-label="Loading" />
      </main>
    );
  }

  //Fail authentication, redirect to login
  if (!user) return <Navigate to="/login" replace />;

  //Pass authentication, render authenticated page
  return (
    <DashboardLayout user={user}>
      <Outlet context={{ user, setUser }} />
    </DashboardLayout>
  );
}

export default AuthenticatedLayout;
