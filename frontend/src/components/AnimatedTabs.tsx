import React from "react";
import { motion } from "motion/react";

export interface TabOption {
  id: string;
  label: string;
  icon?: React.ReactNode;
}

interface AnimatedTabsProps {
  tabs: TabOption[];
  activeId: string;
  onChange: (id: string) => void;
  layoutGroup: string;
  compact?: boolean;
}

export const AnimatedTabs: React.FC<AnimatedTabsProps> = ({
  tabs,
  activeId,
  onChange,
  layoutGroup,
  compact = false,
}) => {
  return (
    <div
      role="tablist"
      className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-line bg-surface p-1"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeId;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`relative inline-flex items-center gap-1.5 rounded-md ${
              compact ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-xs sm:text-sm"
            } font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember ${
              isActive ? "text-white" : "text-muted hover:text-ink"
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={layoutGroup}
                transition={{ type: "spring", stiffness: 380, damping: 30 }}
                className="absolute inset-0 rounded-md bg-ember"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {tab.icon}
              {tab.label}
            </span>
          </button>
        );
      })}
    </div>
  );
};
