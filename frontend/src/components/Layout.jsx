import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { BookOpen, KeyRound, LogOut, Menu, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useAction } from "../hooks/useAction";
import { Alert, Brand, Button, CopyButton, Modal } from "./ui";
import { cn } from "../utils/format";

export function Layout({ children }) {
  const { user, roleLabel, redirectTo, logout } = useAuth();
  const { run, busy, error } = useAction();
  const [menuOpen, setMenuOpen] = useState(false);
  const [showIdModal, setShowIdModal] = useState(false);

  const isProfessor = user.role === "ADMIN";
  const homePath = redirectTo || (isProfessor ? "/admin" : "/student");

  function handleLogout() {
    run(async () => {
      await logout();
    });
  }

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <Link to={homePath} className="shrink-0">
              <Brand />
            </Link>

            <span className="hidden rounded-full border border-line bg-canvas px-2.5 py-0.5 text-xs font-medium text-muted sm:inline-flex">
              {roleLabel}
            </span>

            <nav
              aria-label="Main navigation"
              className="hidden md:flex md:items-center md:gap-1"
            >
              <NavLink
                to={homePath}
                end={false}
                className={({ isActive }) =>
                  cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-brand-soft text-brand"
                      : "text-muted hover:bg-slate-100 hover:text-ink",
                  )
                }
              >
                <BookOpen size={15} aria-hidden="true" />
                Courses
              </NavLink>
            </nav>
          </div>

          <div className="hidden items-center gap-2 md:flex">
            {!isProfessor && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowIdModal(true)}
              >
                <KeyRound size={14} aria-hidden="true" />
                My Student ID
              </Button>
            )}

            <span className="max-w-[10rem] truncate px-2 text-sm font-medium text-ink">
              {user.name}
            </span>

            <Button
              variant="ghost"
              size="sm"
              loading={busy}
              onClick={handleLogout}
              aria-label="Sign out"
            >
              <LogOut size={15} aria-hidden="true" />
              <span>Sign out</span>
            </Button>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-line text-ink md:hidden"
          >
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        {menuOpen && (
          <div className="animate-fade-in border-t border-line bg-surface px-4 py-3 md:hidden">
            <div className="space-y-2">
              <div className="flex items-center justify-between border-b border-line pb-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">
                    {user.name}
                  </p>
                  <p className="truncate text-xs text-muted">{user.email}</p>
                </div>
                <span className="shrink-0 rounded-full border border-line bg-canvas px-2.5 py-0.5 text-xs font-medium text-muted">
                  {roleLabel}
                </span>
              </div>

              <NavLink
                to={homePath}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-brand-soft text-brand"
                      : "text-muted hover:bg-slate-100 hover:text-ink",
                  )
                }
              >
                <BookOpen size={15} aria-hidden="true" />
                Courses
              </NavLink>

              {!isProfessor && (
                <Button
                  variant="secondary"
                  className="w-full justify-start"
                  onClick={() => {
                    setMenuOpen(false);
                    setShowIdModal(true);
                  }}
                >
                  <KeyRound size={15} aria-hidden="true" />
                  My Student ID
                </Button>
              )}

              <Button
                variant="ghost"
                className="w-full justify-start text-danger-ink hover:bg-danger-soft"
                loading={busy}
                onClick={handleLogout}
              >
                <LogOut size={15} aria-hidden="true" />
                Sign out
              </Button>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {error && (
          <Alert variant="error" className="mb-5">
            {error}
          </Alert>
        )}
        {children}
      </main>

      {showIdModal && (
        <Modal
          title="Your Student ID"
          description="Share this ID or your email address with a group leader to receive a group invitation."
          close={() => setShowIdModal(false)}
        >
          <div className="space-y-4">
            <div className="flex flex-col gap-3 rounded-lg border border-line bg-canvas p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <code className="break-all text-xs font-semibold text-ink sm:text-sm">
                {user.id}
              </code>
              <CopyButton
                value={user.id}
                label="Copy ID"
                toastMessage="Student ID copied"
              />
            </div>
            <p className="text-xs text-muted">
              Email: <span className="font-medium text-ink">{user.email}</span>
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}
