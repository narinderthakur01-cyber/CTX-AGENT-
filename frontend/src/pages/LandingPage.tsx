import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Calculator,
  FileText,
  Globe,
  Languages,
  Lock,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import { LivingOrb } from "../components/LivingOrb";
import { ThermalBackground } from "../components/ThermalBackground";
import { useApp } from "../context/AppContext";

const PREVIEW_TABS = [
  {
    id: "supply",
    label: "1. Supply Knowledge",
    title: "From a single sentence to entire workspaces",
    sampleSource:
      "ABC Pharmacy was established in 2015 in Mohali and employs 25 people. Monthly operating payroll is ₹7,50,000.",
    sampleNote: "Paste text, upload PDF / DOCX / TXT files, or import public article URLs.",
  },
  {
    id: "ask",
    label: "2. Ask Naturally",
    title: "Understand intent, follow-ups, and calculations",
    sampleSource: "Question: \"ABC Pharmacy me kitne employees hai aur per-person average salary kya hai?\"",
    sampleNote: "Supports English, Hindi, Hinglish, Punjabi, follow-up references, and deterministic math.",
  },
  {
    id: "cite",
    label: "3. Grounded Evidence",
    title: "Every claim linked to verifiable sources",
    sampleSource:
      "Answer: ABC Pharmacy employs 25 people [S1], with an average monthly salary of ₹30,000 (derived: 750,000 ÷ 25).",
    sampleNote: "Status: ANSWERED · Direct Source [S1] · Derived calculation clearly labeled.",
  },
];

export const LandingPage: React.FC = () => {
  const { user, guest, theme, toggleTheme, startGuest } = useApp();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState(PREVIEW_TABS[0].id);
  const [guestLoading, setGuestLoading] = useState(false);

  const handleTryGuest = async () => {
    if (user || guest) {
      navigate("/app");
      return;
    }
    setGuestLoading(true);
    try {
      await startGuest();
      navigate("/app");
    } finally {
      setGuestLoading(false);
    }
  };

  const currentPreview = PREVIEW_TABS.find((t) => t.id === activeTab) || PREVIEW_TABS[0];

  return (
    <div className="relative min-h-screen flex flex-col">
      <ThermalBackground intensity="rich" />

      {/* Minimal Navigation */}
      <header className="sticky top-0 z-20 border-b border-line/60 bg-canvas/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <LivingOrb size="sm" state="idle" />
            <div>
              <span className="text-base font-semibold tracking-tight text-ink">ContextAI</span>
              <span className="hidden sm:inline-block ml-2 text-xs text-muted">
                Your knowledge. Connected.
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-lg border border-line bg-elevated p-2 text-muted hover:text-ink transition-colors"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {user ? (
              <Link
                to="/app"
                className="rounded-lg bg-ember px-4 py-2 text-sm font-medium text-white hover:opacity-90 transition-opacity"
              >
                Open Workspace
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-lg px-3 py-2 text-sm font-medium text-muted hover:text-ink transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="hidden sm:inline-flex rounded-lg border border-line bg-elevated px-3.5 py-2 text-sm font-medium text-ink hover:border-ember/60 transition-colors"
                >
                  Create Account
                </Link>
                <button
                  onClick={handleTryGuest}
                  disabled={guestLoading}
                  className="rounded-lg bg-ember px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60 transition-opacity"
                >
                  {guestLoading ? "Starting..." : "Try as Guest"}
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="mx-auto max-w-5xl px-4 pt-14 pb-16 sm:px-6 sm:pt-20 text-center">
          <div className="mb-6 flex justify-center">
            <LivingOrb size="lg" state="idle" />
          </div>
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-ember">
            Living Intelligence for Your Knowledge
          </p>
          <h1 className="mx-auto max-w-3xl text-3xl font-semibold tracking-tight text-ink sm:text-5xl leading-tight">
            Your knowledge. Connected.
            <span className="block text-muted font-normal mt-2 text-xl sm:text-2xl">
              Ask natural questions across notes, documents, and articles — with verifiable evidence.
            </span>
          </h1>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={handleTryGuest}
              disabled={guestLoading}
              className="inline-flex items-center gap-2 rounded-xl bg-ember px-6 py-3 text-sm font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-60 transition-all"
            >
              {guestLoading ? "Preparing Guest Workspace..." : "Try as Guest"}
              <ArrowRight className="h-4 w-4" />
            </button>
            <Link
              to="/register"
              className="inline-flex items-center gap-2 rounded-xl border border-line bg-elevated px-6 py-3 text-sm font-semibold text-ink hover:border-ember/60 transition-colors"
            >
              Create Account
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-medium text-muted hover:text-ink transition-colors"
            >
              Sign In
            </Link>
          </div>
        </section>

        {/* Interactive Product Preview */}
        <section className="mx-auto max-w-4xl px-4 pb-16 sm:px-6">
          <div className="rounded-2xl border border-line bg-elevated/90 p-5 sm:p-7 shadow-sm">
            <div className="flex flex-wrap gap-2 border-b border-line pb-4">
              {PREVIEW_TABS.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    activeTab === tab.id
                      ? "bg-ember text-white"
                      : "bg-surface text-muted hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="pt-5 space-y-3">
              <h2 className="text-lg font-semibold text-ink">{currentPreview.title}</h2>
              <div className="rounded-xl border border-line bg-surface p-4 font-mono text-xs sm:text-sm text-ink leading-relaxed">
                {currentPreview.sampleSource}
              </div>
              <p className="text-xs text-muted">{currentPreview.sampleNote}</p>
            </div>
          </div>
        </section>

        {/* Core Capabilities Grid */}
        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-line bg-elevated p-5">
              <FileText className="h-5 w-5 text-ember mb-3" />
              <h3 className="font-semibold text-ink">Any Knowledge Format</h3>
              <p className="mt-1.5 text-sm text-muted">
                Paste a single sentence or paragraph, upload TXT, PDF, or DOCX files, or import public web articles.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-elevated p-5">
              <ShieldCheck className="h-5 w-5 text-ember mb-3" />
              <h3 className="font-semibold text-ink">Strict Grounding & Citations</h3>
              <p className="mt-1.5 text-sm text-muted">
                Distinguishes answered, partial, conflicting, and out-of-context queries without inventing facts.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-elevated p-5">
              <Sparkles className="h-5 w-5 text-ember mb-3" />
              <h3 className="font-semibold text-ink">Smart Actions</h3>
              <p className="mt-1.5 text-sm text-muted">
                Generate summaries, extract structured facts, compare multiple sources, and create study questions.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-elevated p-5">
              <Calculator className="h-5 w-5 text-ember mb-3" />
              <h3 className="font-semibold text-ink">Deterministic Reasoning</h3>
              <p className="mt-1.5 text-sm text-muted">
                Derives totals, percentages, date durations, and unit conversions from your source values.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-elevated p-5">
              <Languages className="h-5 w-5 text-ember mb-3" />
              <h3 className="font-semibold text-ink">Multilingual Understanding</h3>
              <p className="mt-1.5 text-sm text-muted">
                Ask naturally in English, Hindi, Hinglish, or Punjabi, including follow-up questions.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-elevated p-5">
              <Lock className="h-5 w-5 text-ember mb-3" />
              <h3 className="font-semibold text-ink">Private & Isolated</h3>
              <p className="mt-1.5 text-sm text-muted">
                Your workspaces, documents, and conversations are strictly isolated to your account or guest session.
              </p>
            </div>
          </div>

          {/* Final CTA */}
          <div className="mt-14 rounded-2xl border border-line bg-surface p-8 text-center">
            <Globe className="mx-auto h-6 w-6 text-ember mb-3" />
            <h2 className="text-xl font-semibold text-ink">Start exploring your knowledge now</h2>
            <p className="mt-1.5 text-sm text-muted">
              Try immediately as a guest or create a free account to save workspaces and history.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <button
                onClick={handleTryGuest}
                className="rounded-xl bg-ember px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90"
              >
                Try as Guest
              </button>
              <Link
                to="/register"
                className="rounded-xl border border-line bg-elevated px-5 py-2.5 text-sm font-semibold text-ink hover:border-ember/60"
              >
                Create Account
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line/60 py-6 text-center text-xs text-muted">
        ContextAI — Grounded Knowledge Workspace
      </footer>
    </div>
  );
};
