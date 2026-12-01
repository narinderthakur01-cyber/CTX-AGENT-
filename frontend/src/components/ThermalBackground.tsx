import React, { useEffect, useRef, useState } from "react";
import { useApp } from "../context/AppContext";

interface ThermalBackgroundProps {
  intensity?: "rich" | "subtle";
}

export const ThermalBackground: React.FC<ThermalBackgroundProps> = ({ intensity = "rich" }) => {
  const { theme, reduceMotion } = useApp();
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
      const glow =
        theme === "dark"
          ? "rgba(232,106,51,0.14)"
          : "rgba(200,83,40,0.10)";
      pointerRef.current.style.background = `radial-gradient(640px circle at ${x}% ${y}%, ${glow}, transparent 68%)`;
    };
    window.addEventListener("mousemove", handleMove, { passive: true });
    return () => window.removeEventListener("mousemove", handleMove);
  }, [reduceMotion, intensity, theme]);

  const isDark = theme === "dark";
  const opacityClass = intensity === "rich" ? "opacity-100" : "opacity-30";

  const primaryGradient = isDark
    ? "radial-gradient(circle, rgba(232,106,51,0.20) 0%, rgba(200,90,40,0.07) 45%, transparent 72%)"
    : "radial-gradient(circle, rgba(200,83,40,0.15) 0%, rgba(217,119,36,0.06) 45%, transparent 72%)";

  const secondaryGradient = isDark
    ? "radial-gradient(circle, rgba(132,108,150,0.16) 0%, rgba(217,119,36,0.06) 48%, transparent 72%)"
    : "radial-gradient(circle, rgba(244,180,130,0.22) 0%, rgba(217,119,36,0.08) 48%, transparent 72%)";

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 -z-10 overflow-hidden transition-opacity duration-700 ${opacityClass} ${
        hidden ? "paused-animations" : ""
      }`}
    >
      <div
        className="thermal-blob-a absolute -top-1/4 -left-1/4 h-[75vw] w-[75vw] rounded-full blur-3xl transition-all duration-700"
        style={{ background: primaryGradient }}
      />
      <div
        className="thermal-blob-b absolute -bottom-1/4 -right-1/4 h-[70vw] w-[70vw] rounded-full blur-3xl transition-all duration-700"
        style={{ background: secondaryGradient }}
      />
      {intensity === "rich" && !reduceMotion && (
        <div ref={pointerRef} className="absolute inset-0 transition-opacity duration-300" />
      )}
      <svg className="absolute inset-0 h-full w-full opacity-[0.03] dark:opacity-[0.045]">
        <filter id="ctx-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.78" numOctaves="2" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#ctx-grain)" />
      </svg>
    </div>
  );
};
