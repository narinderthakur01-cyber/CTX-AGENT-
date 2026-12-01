import React from "react";
import { motion } from "motion/react";
import { useApp } from "../context/AppContext";
import type { OrbState } from "../types/api";

interface LivingOrbProps {
  state?: OrbState;
  size?: "sm" | "md" | "lg";
  showLabel?: boolean;
}

const STATE_LABELS: Record<OrbState, string> = {
  idle: "Ready",
  typing: "Listening",
  processing: "Analyzing your sources...",
  answered: "Grounded",
  insufficient: "Limited evidence",
  error: "Attention needed",
};

export const LivingOrb: React.FC<LivingOrbProps> = ({
  state = "idle",
  size = "md",
  showLabel = false,
}) => {
  const { reduceMotion } = useApp();
  const dims = size === "lg" ? "h-24 w-24" : size === "md" ? "h-12 w-12" : "h-7 w-7";

  const coreColors =
    state === "error"
      ? ["#ef4444", "#b91c1c"]
      : state === "insufficient"
        ? ["#a39b93", "#6b645c"]
        : state === "processing"
          ? ["#f97316", "#846c96"]
          : ["#e86a33", "#c85a28"];

  const animateProps = reduceMotion
    ? {}
    : state === "processing"
      ? { scale: [0.96, 1.09, 0.96], rotate: [0, 180, 360] }
      : state === "typing"
        ? { scale: 1.07 }
        : { scale: [1, 1.04, 1] };

  const transitionProps = reduceMotion
    ? { duration: 0 }
    : state === "processing"
      ? { duration: 2.2, repeat: Infinity, ease: "easeInOut" as const }
      : state === "typing"
        ? { duration: 0.25 }
        : { duration: 4.8, repeat: Infinity, ease: "easeInOut" as const };

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className={`relative flex items-center justify-center ${dims}`}>
        <div
          className="absolute inset-0 rounded-full blur-md opacity-45 transition-colors duration-500"
          style={{
            background: `radial-gradient(circle, ${coreColors[0]} 0%, ${coreColors[1]} 60%, transparent 100%)`,
          }}
        />
        <motion.svg
          viewBox="0 0 100 100"
          animate={animateProps}
          transition={transitionProps}
          className="relative h-full w-full"
          aria-label={`ContextAI status: ${STATE_LABELS[state]}`}
        >
          <defs>
            <radialGradient id={`orb-grad-${size}-${state}`} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#fff7ed" stopOpacity="0.95" />
              <stop offset="35%" stopColor={coreColors[0]} stopOpacity="0.92" />
              <stop offset="85%" stopColor={coreColors[1]} stopOpacity="0.9" />
              <stop offset="100%" stopColor="#141210" stopOpacity="0.85" />
            </radialGradient>
          </defs>
          <circle cx="50" cy="50" r="40" fill={`url(#orb-grad-${size}-${state})`} />
          <ellipse
            cx="50"
            cy="50"
            rx="44"
            ry="18"
            fill="none"
            stroke={coreColors[0]}
            strokeOpacity="0.45"
            strokeWidth="1.5"
            transform="rotate(-24 50 50)"
          />
          <ellipse
            cx="50"
            cy="50"
            rx="44"
            ry="18"
            fill="none"
            stroke="#846c96"
            strokeOpacity="0.35"
            strokeWidth="1.2"
            transform="rotate(32 50 50)"
          />
        </motion.svg>
      </div>
      {showLabel && (
        <span className="text-xs font-medium tracking-wide text-muted" role="status">
          {STATE_LABELS[state]}
        </span>
      )}
    </div>
  );
};
