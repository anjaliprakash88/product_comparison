"use client";

import { FormEvent, useState } from "react";
import { AlertCircle, ArrowRight } from "lucide-react";
import { ApiError, login } from "@/lib/api";

interface LoginViewProps {
  onSuccess: (username: string) => void;
}

export function LoginView({ onSuccess }: LoginViewProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const session = await login(username, password);
      if (session.authenticated && session.username) {
        onSuccess(session.username);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Something went wrong while signing in."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      {/* Left: Brand Panel (Desktop) */}
      <div className="hidden lg:flex flex-col justify-between bg-navy p-14 text-ivory">
        <div className="flex items-center gap-3">
          <span className="font-serif text-2xl tracking-tight">ComparePro</span>
          <span className="h-px w-8 bg-gold" />
        </div>

        <div className="max-w-md space-y-6">
          <p className="eyebrow !text-gold">Product Comparison</p>
          <h1 className="font-serif text-5xl leading-[1.1] font-normal">
            Compare products with clarity and confidence.
          </h1>
          <p className="text-sm leading-relaxed text-ivory/70">
            Organise categories, specifications, certificates, brands and
            suppliers in one place — then compare them side by side.
          </p>
        </div>

        <p className="text-[11px] uppercase tracking-[0.2em] text-ivory/40">
          Category · Specification · Certificate · Comparison
        </p>
      </div>

      {/* Right: Sign-in Form */}
      <div className="flex flex-col justify-center bg-ivory px-5 py-10 sm:p-8">
        <div className="mx-auto w-full max-w-sm">
          <div className="lg:hidden mb-8 flex items-center gap-3">
            <span className="font-serif text-2xl text-ink">ComparePro</span>
            <span className="gold-rule" />
          </div>

          <div className="card p-6 sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none">
            <p className="eyebrow">Welcome back</p>
            <h2 className="page-title mt-2">Sign in</h2>
            <p className="mt-2 text-sm text-ink-soft">
              Use your Django account credentials to continue.
            </p>

            {error && (
              <div className="mt-6 flex items-start gap-2.5 rounded-sm border border-burgundy/30 bg-burgundy-soft p-3 text-sm text-burgundy">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
              <div>
                <label htmlFor="username" className="field-label">
                  Username
                </label>
                <input
                  id="username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="input"
                />
              </div>

              <div>
                <label htmlFor="password" className="field-label">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="btn-primary w-full !py-3"
              >
                {submitting ? "Signing in..." : "Sign in"}
                {!submitting && <ArrowRight className="h-3.5 w-3.5" />}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
