import { useEffect, useState } from "react";
import { Navigate, Outlet } from "react-router";
import DashboardLayout from "./DashboardLayout.jsx";

function AuthenticatedLayout() {
  const [user, setUser] = useState(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  useEffect(() => {
    async function loadSession() {
      try {
        const response = await fetch("/api/session", { credentials: "include" });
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

  if (isCheckingSession) {
    return <main className="grid min-h-dvh place-items-center bg-slate-50"><div className="size-9 animate-spin rounded-full border-4 border-brand/25 border-t-brand" aria-label="Loading" /></main>;
  }

  if (!user) return <Navigate to="/login" replace />;

  return (
    <DashboardLayout user={user}>
      <Outlet context={{ user, setUser }} />
    </DashboardLayout>
  );
}

export default AuthenticatedLayout;
