import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import brandLogoUrl from "../assets/BrandLogo.svg";
import { getLandingPath } from "../utils/roles.js";

function LoginPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    async function restoreSession() {
      try {
        const response = await fetch("/api/session", {
          credentials: "include",
        });

        if (response.ok) {
          const data = await response.json();
          navigate(getLandingPath(data.user), { replace: true });
          return;
        }
      } catch {
        // The login form will display a connection error if the user submits it.
      } finally {
        setIsCheckingSession(false);
      }
    }

    restoreSession();
  }, [navigate]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(form),
      });

      const contentType = response.headers.get("content-type") || "";
      const data = contentType.includes("application/json")
        ? await response.json()
        : {};

      if (!response.ok) {
        throw new Error(
          data.message ||
            (response.status >= 500
              ? "Cannot reach the authentication server. Check that the Node.js API is running."
              : "Login failed"),
        );
      }

      setForm({ email: "", password: "" });
      navigate(getLandingPath(data.user), { replace: true });
    } catch (requestError) {
      setError(
        requestError instanceof TypeError
          ? "Cannot reach the server. Check that the Node.js API is running."
          : requestError.message,
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isCheckingSession) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-950">
        <div className="size-9 animate-spin rounded-full border-4 border-brand/25 border-t-brand" aria-label="Loading" />
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-slate-50 px-5 pb-10 pt-[clamp(3.5rem,10vh,7rem)] text-slate-900">
      <div className="mx-auto flex w-full max-w-lg flex-col items-center">
        <img src={brandLogoUrl} alt="" className="size-16" aria-hidden="true" />
        <h1 className="mt-6 text-center text-xl font-bold uppercase tracking-wide sm:text-2xl">
          Task Management System
        </h1>

        <section className="mt-10 w-full rounded-2xl border border-slate-200 bg-white px-6 py-8 shadow-lg shadow-slate-900/5 sm:px-10 sm:py-10">
          <h2 className="text-center text-2xl font-bold uppercase tracking-wide">
            Log in
          </h2>

          <form className="mt-9 space-y-6" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-bold uppercase text-slate-700">
                Email
              </label>
              <div className="relative">
                <svg viewBox="0 0 24 24" aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
                  <path d="m5 7 7 5 7-5" />
                </svg>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  pattern="[^\s@]+@[^\s@]+\.[A-Za-z]{2,}"
                  title="Enter a valid email address, such as user@example.com"
                  value={form.email}
                  onChange={updateField}
                  placeholder="Email"
                  className="w-full rounded-xl border border-slate-300 bg-white py-3.5 pl-12 pr-4 text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="mb-2 block text-sm font-bold uppercase text-slate-700">
                Password
              </label>
              <div className="relative">
                <svg viewBox="0 0 24 24" aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <rect x="5" y="10" width="14" height="10" rx="2" />
                  <path d="M8.5 10V7.5a3.5 3.5 0 0 1 7 0V10" />
                </svg>
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={form.password}
                  onChange={updateField}
                  placeholder="Password"
                  className="w-full rounded-xl border border-slate-300 bg-white py-3.5 pl-12 pr-12 text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 rounded text-slate-400 transition hover:text-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8">
                    {showPassword ? (
                      <>
                        <path d="M3 3l18 18" />
                        <path d="M10.6 10.7a2 2 0 0 0 2.7 2.7M9.9 4.2A10.7 10.7 0 0 1 12 4c5.5 0 9 5 9 5a15.7 15.7 0 0 1-2.1 2.6M6.6 6.6C4.3 8.1 3 10 3 10s3.5 5 9 5c1.2 0 2.3-.2 3.3-.6" />
                      </>
                    ) : (
                      <>
                        <path d="M3 12s3.5-5 9-5 9 5 9 5-3.5 5-9 5-9-5-9-5Z" />
                        <circle cx="12" cy="12" r="2.5" />
                      </>
                    )}
                  </svg>
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center rounded-xl bg-brand px-4 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-brand-dark focus:outline-none focus:ring-4 focus:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-65"
            >
              {isSubmitting ? "Logging in..." : "Log in"}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}

export default LoginPage;
