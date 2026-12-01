import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  FileText,
  Home,
  Maximize2,
  MessageSquare,
  MessageSquarePlus,
  Moon,
  Search,
  Sparkles,
  Sun,
} from "lucide-react";
import type { ConversationSummary, DocumentItem } from "../types/api";

export interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  conversations: ConversationSummary[];
  documents: DocumentItem[];
  theme: "light" | "dark";
  focusMode: boolean;
  onNavigateHome: () => void;
  onNewConversation: () => void;
  onSelectConversation: (id: string) => void;
  onPreviewDocument: (doc: DocumentItem) => void;
  onToggleTheme: () => void;
  onToggleFocus: () => void;
  onSmartAction: (action: "summarize" | "insights" | "compare" | "questions" | "extract") => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  conversations,
  documents,
  theme,
  focusMode,
  onNavigateHome,
  onNewConversation,
  onSelectConversation,
  onPreviewDocument,
  onToggleTheme,
  onToggleFocus,
  onSmartAction,
}) => {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {
        id: "nav-home",
        group: "Navigation",
        label: "Go to Home",
        hint: "Landing page",
        icon: <Home className="h-4 w-4 text-ember" />,
        onSelect: onNavigateHome,
      },
      {
        id: "new-conv",
        group: "Navigation",
        label: "New Conversation",
        hint: "Ctrl+Shift+N",
        icon: <MessageSquarePlus className="h-4 w-4 text-ember" />,
        onSelect: onNewConversation,
      },
      {
        id: "toggle-theme",
        group: "Appearance",
        label: `Switch to ${theme === "dark" ? "Light" : "Dark"} Theme`,
        icon: theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />,
        onSelect: onToggleTheme,
      },
      {
        id: "toggle-focus",
        group: "Appearance",
        label: focusMode ? "Exit Focus Mode" : "Enter Focus Mode",
        hint: "Hide side panels",
        icon: <Maximize2 className="h-4 w-4" />,
        onSelect: onToggleFocus,
      },
      ...(["summarize", "insights", "compare", "questions", "extract"] as const).map((act) => ({
        id: `smart-${act}`,
        group: "Smart Actions",
        label: `Smart Action: ${act.charAt(0).toUpperCase() + act.slice(1)}`,
        icon: <Sparkles className="h-4 w-4 text-ember" />,
        onSelect: () => onSmartAction(act),
      })),
      ...conversations.slice(0, 8).map((c) => ({
        id: `conv-${c.id}`,
        group: "Conversations",
        label: c.title,
        hint: c.scope_mode,
        icon: <MessageSquare className="h-4 w-4 text-muted" />,
        onSelect: () => onSelectConversation(c.id),
      })),
      ...documents.slice(0, 8).map((d) => ({
        id: `doc-${d.id}`,
        group: "Documents",
        label: d.title,
        hint: d.source_type.toUpperCase(),
        icon: <FileText className="h-4 w-4 text-muted" />,
        onSelect: () => onPreviewDocument(d),
      })),
    ];

    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.group.toLowerCase().includes(q) ||
        (i.hint && i.hint.toLowerCase().includes(q))
    );
  }, [
    query,
    theme,
    focusMode,
    conversations,
    documents,
    onNavigateHome,
    onNewConversation,
    onToggleTheme,
    onToggleFocus,
    onSmartAction,
    onSelectConversation,
    onPreviewDocument,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [items.length]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === "Enter" && items[activeIndex]) {
      e.preventDefault();
      items[activeIndex].onSelect();
      onClose();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 pt-[12vh] px-4"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Command Palette"
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -8 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
            className="w-full max-w-lg overflow-hidden rounded-xl border border-line bg-elevated shadow-2xl"
          >
            <div className="flex items-center gap-2.5 border-b border-line px-3.5 py-3">
              <Search className="h-4 w-4 text-muted" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search commands, conversations, or documents..."
                className="flex-1 bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
              />
              <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 text-[10px] font-mono text-muted">
                ESC
              </kbd>
            </div>
            <div className="max-h-80 overflow-y-auto p-1.5">
              {items.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted">No matching commands.</div>
              ) : (
                items.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      item.onSelect();
                      onClose();
                    }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                      idx === activeIndex
                        ? "bg-ember/15 text-ink"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.icon}
                      <span className="truncate font-medium">{item.label}</span>
                    </div>
                    <span className="ml-2 shrink-0 text-[10px] uppercase tracking-wider text-muted">
                      {item.hint || item.group}
                    </span>
                  </button>
                ))
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
