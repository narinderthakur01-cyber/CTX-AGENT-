import React, { useEffect, useRef, useState } from "react";
import { Paperclip, Send, Sparkles, X } from "lucide-react";
import type { DocumentItem } from "../types/api";

interface MessageComposerProps {
  value: string;
  onChange: (val: string) => void;
  onSubmit: () => void;
  onFilesDropped: (files: File[]) => void;
  onSmartAction: (action: "summarize" | "insights" | "compare" | "questions" | "extract") => void;
  onOpenKnowledge: () => void;
  scopeMode: "workspace" | "selected" | "single";
  selectedDocs: DocumentItem[];
  hasDocs: boolean;
  isProcessing: boolean;
  onClearDocChip?: (docId: string) => void;
}

export const MessageComposer: React.FC<MessageComposerProps> = ({
  value,
  onChange,
  onSubmit,
  onFilesDropped,
  onSmartAction,
  onOpenKnowledge,
  scopeMode,
  selectedDocs,
  hasDocs,
  isProcessing,
  onClearDocChip,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [dragOver, setDragOver] = useState(false);

  // Auto-expand multiline input up to 160px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) onFilesDropped(files);
  };

  return (
    <div
      className="border-t border-line bg-canvas/85 backdrop-blur-md px-3 py-3 sm:px-4"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      <div className="mx-auto max-w-3xl space-y-2">
        {/* Smart Quick Actions */}
        <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted mr-1">
            <Sparkles className="h-3 w-3 text-ember" /> Actions:
          </span>
          {(["summarize", "insights", "compare", "questions", "extract"] as const).map((act) => (
            <button
              key={act}
              type="button"
              onClick={() => onSmartAction(act)}
              disabled={!hasDocs || isProcessing}
              className="shrink-0 rounded-md border border-line bg-elevated px-2.5 py-1 text-[11px] font-medium capitalize text-muted hover:text-ink hover:border-ember/60 disabled:opacity-40 transition-colors"
            >
              {act}
            </button>
          ))}
        </div>

        {/* Selected Knowledge Chips */}
        {scopeMode !== "workspace" && selectedDocs.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedDocs.slice(0, 4).map((d) => (
              <span
                key={d.id}
                className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] text-ink"
              >
                <span className="truncate max-w-[140px]">{d.title}</span>
                {onClearDocChip && (
                  <button
                    type="button"
                    onClick={() => onClearDocChip(d.id)}
                    aria-label={`Remove ${d.title}`}
                    className="text-muted hover:text-ink"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </span>
            ))}
            {selectedDocs.length > 4 && (
              <span className="text-[11px] text-muted">+{selectedDocs.length - 4} more</span>
            )}
          </div>
        )}

        {/* Composer Box */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
          className={`flex items-end gap-2 rounded-xl border p-2 transition-colors ${
            dragOver
              ? "border-ember bg-ember/5"
              : "border-line bg-elevated focus-within:border-ember"
          }`}
        >
          <button
            type="button"
            onClick={onOpenKnowledge}
            title="Add knowledge source"
            aria-label="Add knowledge source"
            className="rounded-lg p-2 text-muted hover:bg-surface hover:text-ink transition-colors"
          >
            <Paperclip className="h-4 w-4" />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSubmit();
              }
            }}
            placeholder={
              dragOver
                ? "Drop TXT, PDF, or DOCX files to ingest..."
                : "Ask a question about your knowledge... (Ctrl+K for commands)"
            }
            className="flex-1 resize-none bg-transparent px-1 py-1.5 text-sm text-ink placeholder:text-muted focus:outline-none"
          />

          <button
            type="submit"
            disabled={!value.trim() || isProcessing}
            aria-label="Send question"
            className="rounded-lg bg-ember p-2.5 text-white hover:opacity-90 disabled:opacity-40 transition-opacity"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
