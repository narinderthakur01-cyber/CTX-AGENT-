import React, { useEffect, useRef, useState } from "react";
import { useApp } from "../context/AppContext";

interface ThermalBackgroundProps {
  intensity?: "rich" | "subtle";
}

export const ThermalBackground: React.FC<ThermalBackgroundProps> = ({ intensity = "rich" }) => {
  const { reduceMotion } = useApp();
  const [hidden, setHidden] = useState(false);
  const pointerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    if (reduceMotion || intensity === "subtle") return;
    const handleMove = (e: MouseEvent) => {
      if (!pointerRef.current) return;
      const x = (e.clientX / window.innerWidth) * 100;
      const y = (e.clientY / window.innerHeight) * 100;
      pointerRef.current.style.background = `radial-gradient(600px circle at ${x}% ${y}%, rgba(232,106,51,0.12), transparent 65%)`;
    };
    window.addEventListener("mousemove", handleMove, { passive: true });
    return () => window.removeEventListener("mousemove", handleMove);
  }, [reduceMotion, intensity]);

  const opacityClass = intensity === "rich" ? "opacity-100" : "opacity-35";

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 -z-10 overflow-hidden transition-opacity duration-700 ${opacityClass} ${
        hidden ? "paused-animations" : ""
      }`}
    >
      {/* Primary Ember Thermal Field */}
      <div
        className="thermal-blob-a absolute -top-1/4 -left-1/4 h-[75vw] w-[75vw] rounded-full blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(232,106,51,0.18) 0%, rgba(200,90,40,0.06) 45%, transparent 72%)",
        }}
      />
      {/* Secondary Plum / Warm Amber Field */}
      <div
        className="thermal-blob-b absolute -bottom-1/4 -right-1/4 h-[70vw] w-[70vw] rounded-full blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(132,108,150,0.16) 0%, rgba(217,119,36,0.07) 45%, transparent 72%)",
        }}
      />
      {/* Gentle desktop pointer glow */}
      {intensity === "rich" && !reduceMotion && (
        <div ref={pointerRef} className="absolute inset-0 transition-opacity duration-300" />
      )}
      {/* Subtle organic grain overlay */}
      <svg className="absolute inset-0 h-full w-full opacity-[0.035] dark:opacity-[0.05]">
        <filter id="ctx-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#ctx-grain)" />
      </svg>
    </div>
  );
};
