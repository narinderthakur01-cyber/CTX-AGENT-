import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Eye, EyeOff, Moon, Sun } from "lucide-react";
import { motion } from "motion/react";
import { LivingOrb } from "../components/LivingOrb";
import { ThermalBackground } from "../components/ThermalBackground";
import { useApp } from "../context/AppContext";
import { api, ApiError, tokenStore } from "../lib/api";
import type { OrbState } from "../types/api";

const AuthShell: React.FC<{
  title: string;
  subtitle: string;
  orbState: OrbState;
  children: React.ReactNode;
}> = ({ title, subtitle, orbState, children }) => {
  const { theme, toggleTheme } = useApp();
  return (
    <div className="relative min-h-screen flex flex-col">
      <ThermalBackground intensity="rich" />
      <header className="flex items-center justify-between px-4 py-4 sm:px-8">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-semibold text-ink hover:opacity-85"
        >
          <LivingOrb size="sm" state="idle" />
          <span>ContextAI</span>
        </Link>
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Home
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="rounded-lg border border-line bg-elevated p-2 text-muted hover:text-ink"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-line bg-elevated shadow-sm md:grid-cols-12">
          {/* Editorial Left Column */}
          <div className="hidden md:flex md:col-span-5 flex-col justify-between border-r border-line bg-surface/70 p-8">
            <div className="space-y-3">
              <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-ember">
                Living Intelligence
              </span>
              <h2 className="text-xl font-semibold text-ink">Your knowledge. Connected.</h2>
              <p className="text-xs text-muted leading-relaxed">
                Organize workspaces, inspect verifiable citations, and preserve conversation
                history across sessions.
              </p>
            </div>
            <div className="flex flex-col items-center py-6">
              <LivingOrb size="lg" state={orbState} showLabel />
            </div>
            <p className="text-[11px] text-muted">
              Private, isolated knowledge workspaces.
            </p>
          </div>

          {/* Form Right Column */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="md:col-span-7 p-6 sm:p-9"
          >
            <div className="mb-6">
              <h1 className="text-xl font-semibold text-ink">{title}</h1>
              <p className="mt-1 text-xs text-muted">{subtitle}</p>
            </div>
            {children}
          </motion.div>
        </div>
      </div>
    </div>
  );
};

export const LoginPage: React.FC = () => {
  const { setAuthenticatedUser } = useApp();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const orbState: OrbState = error
    ? "error"
    : loading
      ? "processing"
      : email
        ? "typing"
        : "idle";

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await api.login({ email, password });
      tokenStore.setAuth(res.access_token, res.refresh_token);
      setAuthenticatedUser(res.user);
      navigate("/app");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to sign in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Sign In" subtitle="Access your saved workspaces and history" orbState={orbState}>
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {error}
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-muted mb-1">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-ember focus:outline-none focus:ring-1 focus:ring-ember"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-muted mb-1">Password</label>
          <div className="relative">
            <input
              type={showPw ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 pr-10 text-sm text-ink focus:border-ember focus:outline-none focus:ring-1 focus:ring-ember"
            />
            <button
              type="button"
              onClick={() => setShowPw(!showPw)}
              aria-label={showPw ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-2.5 text-muted hover:text-ink"
            >
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-ember py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
        >
          {loading ? "Signing in..." : "Sign In"}
        </button>
        <div className="flex items-center justify-between text-xs text-muted pt-1">
          <Link to="/forgot-password" className="hover:text-ink">
            Forgot password?
          </Link>
          <Link to="/register" className="text-ember hover:underline">
            Create account
          </Link>
        </div>
      </form>
    </AuthShell>
  );
};

export const RegisterPage: React.FC = () => {
  const { setAuthenticatedUser } = useApp();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const orbState: OrbState = error
    ? "error"
    : loading
      ? "processing"
      : fullName || email
        ? "typing"
        : "idle";

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await api.register({ full_name: fullName, email, password });
      tokenStore.setAuth(res.access_token, res.refresh_token);
      setAuthenticatedUser(res.user);
      navigate("/app");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Create Account"
      subtitle="Save workspaces, documents, and conversation history"
      orbState={orbState}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {error}
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-muted mb-1">Full Name</label>
          <input
            type="text"
            required
            minLength={2}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-ember focus:outline-none focus:ring-1 focus:ring-ember"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-muted mb-1">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-ember focus:outline-none focus:ring-1 focus:ring-ember"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-muted mb-1">Password (min 8 chars)</label>
          <div className="relative">
            <input
              type={showPw ? "text" : "password"}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 pr-10 text-sm text-ink focus:border-ember focus:outline-none focus:ring-1 focus:ring-ember"
            />
            <button
              type="button"
              onClick={() => setShowPw(!showPw)}
              aria-label={showPw ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-2.5 text-muted hover:text-ink"
            >
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-ember py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
        >
          {loading ? "Creating account..." : "Create Account"}
        </button>
        <p className="text-center text-xs text-muted">
          Already have an account?{" "}
          <Link to="/login" className="text-ember hover:underline">
            Sign In
          </Link>
        </p>
      </form>
    </AuthShell>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<{ message: string; dev_reset_token?: string } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await api.forgotPassword(email);
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Request failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Reset Password"
      subtitle="Request a single-use password reset token"
      orbState={error ? "error" : loading ? "processing" : "idle"}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {error}
          </div>
        )}
        {result && (
          <div className="rounded-lg border border-ember/40 bg-ember/10 p-3 text-xs text-ink space-y-2">
            <p>{result.message}</p>
            {result.dev_reset_token && (
              <div className="font-mono break-all bg-surface p-2 rounded border border-line">
                Dev Reset Token: {result.dev_reset_token}
              </div>
            )}
            <Link to="/reset-password" className="inline-block text-ember font-medium hover:underline">
              Proceed to enter reset token →
            </Link>
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-muted mb-1">Account Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-ember focus:outline-none focus:ring-1 focus:ring-ember"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-ember py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
        >
          {loading ? "Generating..." : "Generate Reset Token"}
        </button>
      </form>
    </AuthShell>
  );
};

export const ResetPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api.resetPassword(token, newPassword);
      setDone(true);
      setTimeout(() => navigate("/login"), 1200);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Reset failed.");
    }
  };

  return (
    <AuthShell
      title="Set New Password"
      subtitle="Enter your reset token and new password"
      orbState={error ? "error" : done ? "answered" : "idle"}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {error}
          </div>
        )}
        {done && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-400">
            Password updated! Redirecting to Sign In...
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-muted mb-1">Reset Token</label>
          <input
            type="text"
            required
            value={token}
            onChange={(e) => setToken(e.target.value)}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm font-mono text-ink focus:border-ember focus:outline-none focus:ring-1 focus:ring-ember"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-muted mb-1">New Password (min 8 chars)</label>
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-ember focus:outline-none focus:ring-1 focus:ring-ember"
          />
        </div>
        <button
          type="submit"
          className="w-full rounded-lg bg-ember py-2.5 text-sm font-semibold text-white hover:opacity-90"
        >
          Update Password
        </button>
      </form>
    </AuthShell>
  );
};
