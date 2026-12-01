import React from "react";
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
  const dims = size === "lg" ? "h-24 w-24" : size === "md" ? "h-12 w-12" : "h-7 w-7";
  const animClass =
    state === "processing"
      ? "orb-processing"
      : state === "typing"
        ? "scale-105 transition-transform duration-300"
        : "orb-idle";

  const coreColors =
    state === "error"
      ? ["#ef4444", "#b91c1c"]
      : state === "insufficient"
        ? ["#a39b93", "#6b645c"]
        : state === "processing"
          ? ["#f97316", "#846c96"]
          : ["#e86a33", "#c85a28"];

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className={`relative flex items-center justify-center ${dims}`}>
        {/* Outer soft thermal halo */}
        <div
          className={`absolute inset-0 rounded-full blur-md opacity-50 transition-colors duration-500 ${animClass}`}
          style={{
            background: `radial-gradient(circle, ${coreColors[0]} 0%, ${coreColors[1]} 60%, transparent 100%)`,
          }}
        />
        {/* Abstract intelligence orb */}
        <svg
          viewBox="0 0 100 100"
          className={`relative h-full w-full ${animClass}`}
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
        </svg>
      </div>
      {showLabel && (
        <span className="text-xs font-medium tracking-wide text-muted">
          {STATE_LABELS[state]}
        </span>
      )}
    </div>
  );
};
