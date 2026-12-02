import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ArrowRight,
  Calculator,
  FileText,
  Languages,
  Lock,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import { AnimatedTabs } from "../components/AnimatedTabs";
import { LivingOrb } from "../components/LivingOrb";
import { ThermalBackground } from "../components/ThermalBackground";
import { useApp } from "../context/AppContext";

gsap.registerPlugin(ScrollTrigger);

const LivingScene3D = lazy(() => import("../components/LivingScene3D"));

const PREVIEW_TABS = [
  { id: "supply", label: "1. Supply Knowledge" },
  { id: "ask", label: "2. Ask Naturally" },
  { id: "cite", label: "3. Grounded Evidence" },
];

const PREVIEW_DETAILS: Record<string, { title: string; sample: string; note: string }> = {
  supply: {
    title: "From a single sentence to entire workspaces",
    sample:
      "ABC Pharmacy was established in 2015 in Mohali and employs 25 people. Monthly operating payroll is ₹7,50,000.",
    note: "Illustrative example — paste text, upload TXT / PDF / DOCX files, or import public article URLs.",
  },
  ask: {
    title: "Understand intent, follow-ups, and calculations",
    sample: 'Question: "ABC Pharmacy me kitne employees hai aur per-person average salary kya hai?"',
    note: "Illustrative example — supports English, Hindi, Hinglish, Punjabi, follow-ups, and deterministic math.",
  },
  cite: {
    title: "Every claim linked to verifiable sources",
    sample:
      "Answer: ABC Pharmacy employs 25 people [S1], with an average monthly salary of ₹30,000 (derived: 750,000 ÷ 25).",
    note: "Illustrative example — Status: Grounded Answer · Source [S1] · Derived calculation clearly labeled.",
  },
};

export const LandingPage: React.FC = () => {
  const { user, guest, theme, toggleTheme, startGuest, reduceMotion, setReduceMotion } = useApp();
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState("supply");
  const [guestLoading, setGuestLoading] = useState(false);
  const [guestError, setGuestError] = useState<string | null>(null);

  useEffect(() => {
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || prefersReduced || !rootRef.current) return;

    const ctx = gsap.context(() => {
      gsap.from(".hero-reveal", {
        y: 18,
        opacity: 0,
        duration: 0.7,
        stagger: 0.09,
        ease: "power2.out",
        clearProps: "transform,opacity",
      });

      gsap.utils.toArray<HTMLElement>(".scroll-reveal").forEach((el) => {
        gsap.from(el, {
          y: 22,
          opacity: 0,
          duration: 0.6,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: el,
            start: "top 86%",
            once: true,
          },
        });
      });
    }, rootRef);

    return () => ctx.revert();
  }, [reduceMotion]);

  const handleTryGuest = async () => {
    if (user || guest) {
      navigate("/app");
      return;
    }
    setGuestLoading(true);
    setGuestError(null);
    try {
      await startGuest();
      navigate("/app");
    } catch (err) {
      setGuestError(
        err instanceof Error
          ? `${err.message}. Please ensure the backend and database are reachable.`
          : "Unable to start guest session. Please try again."
      );
    } finally {
      setGuestLoading(false);
    }
  };

  const hasSession = Boolean(user || guest);
  const preview = PREVIEW_DETAILS[activeTab] || PREVIEW_DETAILS.supply;

  return (
    <div ref={rootRef} className="relative min-h-screen flex flex-col">
      <ThermalBackground intensity="rich" />

      {/* Minimal Navigation */}
      <header className="sticky top-0 z-30 border-b border-line/60 bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Link
            to="/"
            className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember rounded-lg"
          >
            <LivingOrb size="sm" state="idle" />
            <div className="flex items-baseline gap-2">
              <span className="text-base font-semibold tracking-tight text-ink">ContextAI</span>
              <span className="hidden md:inline text-xs text-muted">
                Your knowledge. Connected.
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-lg border border-line bg-elevated p-2 text-muted hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {hasSession ? (
              <Link
                to="/app"
                className="inline-flex items-center gap-1.5 rounded-lg bg-ember px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:opacity-90 transition-opacity"
              >
                {user ? "Open Workspace" : "Continue Guest Session"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-lg px-3 py-2 text-xs sm:text-sm font-medium text-muted hover:text-ink transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="hidden sm:inline-flex rounded-lg border border-line bg-elevated px-3.5 py-2 text-xs sm:text-sm font-medium text-ink hover:border-ember/60 transition-colors"
                >
                  Create Account
                </Link>
                <button
                  type="button"
                  onClick={handleTryGuest}
                  disabled={guestLoading}
                  className="rounded-lg bg-ember px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity"
                >
                  {guestLoading ? "Starting..." : "Try as Guest"}
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Asymmetric Editorial Hero */}
        <section className="mx-auto max-w-6xl px-4 pt-12 pb-14 sm:px-6 sm:pt-20 sm:pb-20">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-6">
              <p className="hero-reveal text-xs font-semibold uppercase tracking-[0.22em] text-ember">
                Living Intelligence
              </p>
              <h1 className="hero-reveal text-3xl font-semibold tracking-tight text-ink sm:text-5xl lg:text-[3.25rem] leading-[1.12]">
                Your knowledge.
                <span className="block text-muted font-normal mt-1">
                  Connected and verifiable.
                </span>
              </h1>
              <p className="hero-reveal max-w-xl text-sm sm:text-base text-muted leading-relaxed">
                Supply a single sentence, uploaded documents, or public articles. ContextAI
                interprets natural questions, performs deterministic calculations, and returns
                grounded answers linked directly to your sources.
              </p>

              <div className="hero-reveal flex flex-wrap items-center gap-3 pt-1">
                {hasSession ? (
                  <Link
                    to="/app"
                    className="inline-flex items-center gap-2 rounded-lg bg-ember px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 transition-opacity"
                  >
                    {user ? "Continue to Workspace" : "Continue Guest Session"}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleTryGuest}
                      disabled={guestLoading}
                      className="inline-flex items-center gap-2 rounded-lg bg-ember px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity"
                    >
                      {guestLoading ? "Preparing Workspace..." : "Try as Guest"}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <Link
                      to="/register"
                      className="inline-flex items-center gap-2 rounded-lg border border-line bg-elevated px-5 py-2.5 text-sm font-semibold text-ink hover:border-ember/60 transition-colors"
                    >
                      Create Account
                    </Link>
                    <Link
                      to="/login"
                      className="px-3 py-2.5 text-sm font-medium text-muted hover:text-ink transition-colors"
                    >
                      Sign In
                    </Link>
                  </>
                )}
              </div>
              {guestError && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400 flex items-center justify-between gap-3 max-w-xl">
                  <span>{guestError}</span>
                  <button
                    type="button"
                    onClick={handleTryGuest}
                    className="shrink-0 rounded border border-red-400/50 px-2.5 py-1 font-semibold hover:bg-red-500/20"
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 flex flex-col items-center justify-center">
              <Suspense fallback={<LivingOrb size="lg" state="idle" />}>
                <LivingScene3D state="idle" className="h-56 w-56 sm:h-72 sm:w-72" />
              </Suspense>
              <button
                type="button"
                onClick={() => setReduceMotion(!reduceMotion)}
                className="mt-2 text-[11px] text-muted hover:text-ink underline-offset-4 hover:underline"
              >
                {reduceMotion ? "Enable animations" : "Reduce decorative motion"}
              </button>
            </div>
          </div>
        </section>

        {/* Interactive Product Demonstration */}
        <section className="scroll-reveal mx-auto max-w-5xl px-4 pb-16 sm:px-6">
          <div className="rounded-xl border border-line bg-elevated p-5 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-line pb-4">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-ember">
                  Interactive Walkthrough
                </span>
                <h2 className="text-lg font-semibold text-ink mt-0.5">{preview.title}</h2>
              </div>
              <AnimatedTabs
                tabs={PREVIEW_TABS}
                activeId={activeTab}
                onChange={setActiveTab}
                layoutGroup="landing-preview"
                compact
              />
            </div>
            <div className="pt-5 space-y-3">
              <div className="rounded-lg border border-line bg-surface p-4 font-mono text-xs sm:text-sm text-ink leading-relaxed">
                {preview.sample}
              </div>
              <p className="text-xs text-muted">{preview.note}</p>
            </div>
          </div>
        </section>

        {/* Capabilities — Editorial Two-Column Feature List */}
        <section className="scroll-reveal mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <div className="mb-8 max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight text-ink">
              Built for precision, not guesswork
            </h2>
            <p className="mt-1.5 text-sm text-muted">
              Every answer distinguishes what is directly supported, what is derived, and what is
              missing from your selected knowledge.
            </p>
          </div>

          <div className="grid gap-x-10 gap-y-8 md:grid-cols-2 lg:grid-cols-3 border-t border-line pt-8">
            <div className="space-y-2">
              <FileText className="h-5 w-5 text-ember" />
              <h3 className="text-sm font-semibold text-ink">Dynamic Knowledge Sources</h3>
              <p className="text-xs sm:text-sm text-muted leading-relaxed">
                Paste short notes, upload TXT, PDF, or DOCX documents, or import public web
                articles—and edit or remove sources mid-conversation.
              </p>
            </div>
            <div className="space-y-2">
              <ShieldCheck className="h-5 w-5 text-ember" />
              <h3 className="text-sm font-semibold text-ink">Verifiable Citations</h3>
              <p className="text-xs sm:text-sm text-muted leading-relaxed">
                Inspect exact supporting passages, page or section references, and clear indicators
                when a source is partial, conflicting, or deleted.
              </p>
            </div>
            <div className="space-y-2">
              <Calculator className="h-5 w-5 text-ember" />
              <h3 className="text-sm font-semibold text-ink">Deterministic Calculations</h3>
              <p className="text-xs sm:text-sm text-muted leading-relaxed">
                Derives totals, percentages, date durations, and unit conversions from your source
                numbers with transparent calculation steps.
              </p>
            </div>
            <div className="space-y-2">
              <Sparkles className="h-5 w-5 text-ember" />
              <h3 className="text-sm font-semibold text-ink">Smart Actions</h3>
              <p className="text-xs sm:text-sm text-muted leading-relaxed">
                Summarize long files, extract structured facts, compare multiple sources, or
                generate study questions in one click.
              </p>
            </div>
            <div className="space-y-2">
              <Languages className="h-5 w-5 text-ember" />
              <h3 className="text-sm font-semibold text-ink">Multilingual Queries</h3>
              <p className="text-xs sm:text-sm text-muted leading-relaxed">
                Ask naturally in English, Hindi, Hinglish, or Punjabi—including informal phrasing
                and conversational follow-ups.
              </p>
            </div>
            <div className="space-y-2">
              <Lock className="h-5 w-5 text-ember" />
              <h3 className="text-sm font-semibold text-ink">Strict Workspace Isolation</h3>
              <p className="text-xs sm:text-sm text-muted leading-relaxed">
                Your documents, workspaces, and conversations remain isolated to your account or
                temporary guest session.
              </p>
            </div>
          </div>

          <div className="scroll-reveal mt-14 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-xl border border-line bg-surface p-6 sm:p-8">
            <div>
              <h2 className="text-lg font-semibold text-ink">Ready to connect your knowledge?</h2>
              <p className="text-xs sm:text-sm text-muted mt-1">
                Start a temporary guest session immediately or sign in to save your workspaces.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleTryGuest}
                className="rounded-lg bg-ember px-5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:opacity-90"
              >
                {hasSession ? "Open Workspace" : "Try as Guest"}
              </button>
              {!hasSession && (
                <Link
                  to="/register"
                  className="rounded-lg border border-line bg-elevated px-5 py-2.5 text-xs sm:text-sm font-semibold text-ink hover:border-ember/60"
                >
                  Create Account
                </Link>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line/60 py-6 px-4 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted">
          <span>ContextAI — Your knowledge. Connected.</span>
          <div className="flex items-center gap-4">
            <Link to="/login" className="hover:text-ink">
              Sign In
            </Link>
            <Link to="/register" className="hover:text-ink">
              Create Account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
