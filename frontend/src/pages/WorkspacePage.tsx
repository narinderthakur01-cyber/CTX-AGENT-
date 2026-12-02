import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import {
  ArrowDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Command,
  Copy,
  Download,
  Eye,
  FilePlus2,
  FolderPlus,
  Globe,
  Home,
  LogOut,
  Maximize2,
  Menu,
  Minimize2,
  MessageSquarePlus,
  Moon,
  PanelRight,
  Pencil,
  RefreshCw,
  Search,
  Sun,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { CommandPalette } from "../components/CommandPalette";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { LivingOrb } from "../components/LivingOrb";
import { MarkdownView } from "../components/MarkdownView";
import { MessageComposer } from "../components/MessageComposer";
import { ThermalBackground } from "../components/ThermalBackground";
import { useApp } from "../context/AppContext";
import { useToast } from "../context/ToastContext";
import { api, ApiError } from "../lib/api";
import type { Citation, DocumentItem, DocumentPreview, Message, OrbState } from "../types/api";

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  ANSWERED: { label: "Grounded Answer", cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" },
  PARTIALLY_ANSWERED: { label: "Partial Evidence", cls: "border-amber-500/30 bg-amber-500/10 text-amber-400" },
  INSUFFICIENT_EVIDENCE: { label: "Insufficient Evidence", cls: "border-zinc-500/30 bg-zinc-500/10 text-muted" },
  OUT_OF_CONTEXT: { label: "Out of Context", cls: "border-zinc-500/30 bg-zinc-500/10 text-muted" },
  CONFLICTING_EVIDENCE: { label: "Conflicting Sources", cls: "border-orange-500/30 bg-orange-500/10 text-orange-400" },
  NEEDS_CLARIFICATION: { label: "Needs Clarification", cls: "border-amber-500/30 bg-amber-500/10 text-amber-400" },
};

export const WorkspacePage: React.FC = () => {
  const { user, guest, loadingAuth, theme, toggleTheme, reduceMotion, setReduceMotion, signOut } = useApp();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [leftOpen, setLeftOpen] = useState(() => {
    const saved = localStorage.getItem("ctx_left_open");
    return saved !== null ? saved === "true" : window.innerWidth >= 1024;
  });
  const [rightOpen, setRightOpen] = useState(() => {
    const saved = localStorage.getItem("ctx_right_open");
    return saved !== null ? saved === "true" : window.innerWidth >= 1024;
  });
  const [focusMode, setFocusMode] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);

  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(
    () => sessionStorage.getItem("ctx_active_ws") || null
  );
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    () => sessionStorage.getItem("ctx_active_conv") || null
  );
  const [scopeMode, setScopeMode] = useState<"workspace" | "selected" | "single">("workspace");
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);

  const [question, setQuestion] = useState(() => sessionStorage.getItem("ctx_draft_q") || "");
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [convSearch, setConvSearch] = useState("");
  const [docSearch, setDocSearch] = useState("");
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState("");

  // Right panel add-source tabs (Paste & Upload only)
  const [addTab, setAddTab] = useState<"paste" | "upload">("paste");
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteContent, setPasteContent] = useState("");
  const [ingesting, setIngesting] = useState(false);

  // Modals / inspectors
  const [newWsName, setNewWsName] = useState("");
  const [showNewWs, setShowNewWs] = useState(false);
  const [inspectedCitation, setInspectedCitation] = useState<Citation | null>(null);
  const [previewDoc, setPreviewDoc] = useState<DocumentPreview | null>(null);
  const [editDocText, setEditDocText] = useState("");
  const [confirmDiscardEdit, setConfirmDiscardEdit] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: "doc" | "conv";
    id: string;
    title: string;
  } | null>(null);

  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  useEffect(() => {
    localStorage.setItem("ctx_left_open", String(leftOpen));
  }, [leftOpen]);

  useEffect(() => {
    localStorage.setItem("ctx_right_open", String(rightOpen));
  }, [rightOpen]);

  // Auto-collapse side drawers when transitioning to mobile viewport
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 1024) {
        setLeftOpen(false);
        setRightOpen(false);
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (activeWorkspaceId) sessionStorage.setItem("ctx_active_ws", activeWorkspaceId);
  }, [activeWorkspaceId]);

  useEffect(() => {
    if (activeConversationId) sessionStorage.setItem("ctx_active_conv", activeConversationId);
    else sessionStorage.removeItem("ctx_active_conv");
  }, [activeConversationId]);

  useEffect(() => {
    sessionStorage.setItem("ctx_draft_q", question);
  }, [question]);

  // Global keyboard shortcuts (Ctrl+K / Cmd+K)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!loadingAuth && !user && !guest) {
      navigate("/login");
    }
  }, [loadingAuth, user, guest, navigate]);

  const workspacesQuery = useQuery({
    queryKey: ["workspaces"],
    queryFn: api.listWorkspaces,
    enabled: !!(user || guest),
  });

  useEffect(() => {
    if (workspacesQuery.data?.length) {
      const exists = workspacesQuery.data.some((w) => w.id === activeWorkspaceId);
      if (!activeWorkspaceId || !exists) {
        setActiveWorkspaceId(workspacesQuery.data[0].id);
        setActiveConversationId(null);
      }
    }
  }, [workspacesQuery.data, activeWorkspaceId]);

  const docsQuery = useQuery({
    queryKey: ["documents", activeWorkspaceId],
    queryFn: () => api.listDocuments(activeWorkspaceId || undefined),
    enabled: !!activeWorkspaceId,
  });

  const convsQuery = useQuery({
    queryKey: ["conversations", activeWorkspaceId],
    queryFn: () => api.listConversations(activeWorkspaceId || undefined),
    enabled: !!activeWorkspaceId,
  });

  const activeConvQuery = useQuery({
    queryKey: ["conversation", activeConversationId],
    queryFn: () => api.getConversation(activeConversationId!),
    enabled: !!activeConversationId,
  });

  useEffect(() => {
    if (activeConvQuery.error instanceof ApiError && (activeConvQuery.error.status === 403 || activeConvQuery.error.status === 404)) {
      setActiveConversationId(null);
    }
  }, [activeConvQuery.error]);

  useEffect(() => {
    if (activeConvQuery.data) {
      setScopeMode(activeConvQuery.data.scope_mode);
      setSelectedDocIds(activeConvQuery.data.selected_document_ids);
    }
  }, [activeConvQuery.data]);

  const docs: DocumentItem[] = docsQuery.data || [];
  const messages: Message[] = activeConvQuery.data?.messages || [];

  const filteredConvs = useMemo(() => {
    const q = convSearch.trim().toLowerCase();
    const list = convsQuery.data || [];
    return q ? list.filter((c) => c.title.toLowerCase().includes(q)) : list;
  }, [convsQuery.data, convSearch]);

  const filteredDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return q ? docs.filter((d) => d.title.toLowerCase().includes(q)) : docs;
  }, [docs, docSearch]);

  const selectedDocs = useMemo(
    () => docs.filter((d) => selectedDocIds.includes(d.id)),
    [docs, selectedDocIds]
  );

  const handleNewConversation = () => {
    setActiveConversationId(null);
    setErrorBanner(null);
    setInspectedCitation(null);
    setOrbState("idle");
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    try {
      const ws = await api.createWorkspace({ name: newWsName.trim() });
      setNewWsName("");
      setShowNewWs(false);
      await qc.invalidateQueries({ queryKey: ["workspaces"] });
      setActiveWorkspaceId(ws.id);
      setActiveConversationId(null);
      pushToast(`Workspace "${ws.name}" created`, "success");
    } catch (err) {
      setErrorBanner(err instanceof ApiError ? err.message : "Failed to create workspace.");
    }
  };

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspaceId || !pasteTitle.trim() || !pasteContent.trim()) return;
    setIngesting(true);
    setErrorBanner(null);
    try {
      await api.pasteText({
        workspace_id: activeWorkspaceId,
        title: pasteTitle.trim(),
        content: pasteContent.trim(),
      });
      setPasteTitle("");
      setPasteContent("");
      await qc.invalidateQueries({ queryKey: ["documents", activeWorkspaceId] });
      pushToast("Knowledge source indexed", "success");
    } catch (err) {
      setErrorBanner(err instanceof ApiError ? err.message : "Failed to add text.");
    } finally {
      setIngesting(false);
    }
  };

  const ingestFiles = async (files: File[]) => {
    if (!activeWorkspaceId || files.length === 0) return;
    setIngesting(true);
    setErrorBanner(null);
    try {
      await api.uploadFiles(activeWorkspaceId, files);
      await qc.invalidateQueries({ queryKey: ["documents", activeWorkspaceId] });
      pushToast(`Indexed ${files.length} file(s)`, "success");
    } catch (err) {
      setErrorBanner(err instanceof ApiError ? err.message : "File upload failed.");
    } finally {
      setIngesting(false);
    }
  };

  useEffect(() => {
    if (orbState !== "processing") return;
    setElapsedSec(0);
    const t0 = performance.now();
    const id = window.setInterval(() => {
      setElapsedSec((performance.now() - t0) / 1000);
    }, 100);
    return () => window.clearInterval(id);
  }, [orbState]);

  const handleScopeChange = async (nextMode: "workspace" | "selected" | "single", nextIds = selectedDocIds) => {
    setScopeMode(nextMode);
    setSelectedDocIds(nextIds);
    if (activeConversationId) {
      await api.updateSources(activeConversationId, nextMode, nextIds).catch(() => {});
    }
  };

  const toggleDocSelection = (docId: string) => {
    const next =
      scopeMode === "single"
        ? [docId]
        : selectedDocIds.includes(docId)
          ? selectedDocIds.filter((id) => id !== docId)
          : [...selectedDocIds, docId];
    const targetMode = scopeMode === "workspace" ? "selected" : scopeMode;
    handleScopeChange(targetMode, next);
  };

  const handleAsk = async (promptText?: string) => {
    const q = (promptText ?? question).trim();
    if (!q || !activeWorkspaceId || orbState === "processing") return;
    setErrorBanner(null);
    if (!promptText) setQuestion("");
    setPendingQuestion(q);
    setOrbState("processing");
    try {
      const res = await api.ask({
        conversation_id: activeConversationId || undefined,
        workspace_id: activeConversationId ? undefined : activeWorkspaceId,
        question: q,
        document_ids: scopeMode === "workspace" ? undefined : selectedDocIds,
        scope_mode: scopeMode,
      });
      setActiveConversationId(res.conversation_id);
      await qc.invalidateQueries({ queryKey: ["conversations", activeWorkspaceId] });
      await qc.invalidateQueries({ queryKey: ["conversation", res.conversation_id] });
      const st = res.assistant_message.status;
      setOrbState(st === "INSUFFICIENT_EVIDENCE" || st === "OUT_OF_CONTEXT" ? "insufficient" : "answered");
      setTimeout(() => {
        scrollAreaRef.current?.scrollTo({ top: scrollAreaRef.current.scrollHeight, behavior: "smooth" });
      }, 80);
    } catch (err) {
      setOrbState("error");
      if (!promptText) setQuestion(q);
      setErrorBanner(err instanceof ApiError ? err.message : "Unable to process request.");
    } finally {
      setPendingQuestion(null);
    }
  };

  const handleSmartAction = async (action: "summarize" | "insights" | "compare" | "questions" | "extract") => {
    if (!activeWorkspaceId || orbState === "processing") return;
    setErrorBanner(null);
    setOrbState("processing");
    try {
      let convId = activeConversationId;
      if (!convId) {
        const res = await api.ask({
          workspace_id: activeWorkspaceId,
          question: `Perform ${action} on the selected knowledge.`,
          document_ids: scopeMode === "workspace" ? undefined : selectedDocIds,
          scope_mode: scopeMode,
        });
        convId = res.conversation_id;
        setActiveConversationId(convId);
      } else {
        await api.smartAction({ conversation_id: convId, action });
      }
      await qc.invalidateQueries({ queryKey: ["conversations", activeWorkspaceId] });
      await qc.invalidateQueries({ queryKey: ["conversation", convId] });
      setOrbState("answered");
    } catch (err) {
      setOrbState("error");
      setErrorBanner(err instanceof ApiError ? err.message : "Smart action failed.");
    }
  };

  const handleRegenerate = async (msgId: string) => {
    if (orbState === "processing") return;
    setOrbState("processing");
    setErrorBanner(null);
    try {
      await api.regenerate(msgId);
      if (activeConversationId) {
        await qc.invalidateQueries({ queryKey: ["conversation", activeConversationId] });
      }
      setOrbState("answered");
    } catch (err) {
      setOrbState("error");
      setErrorBanner(err instanceof ApiError ? err.message : "Regeneration failed.");
    }
  };

  const handleExport = async (format: "markdown" | "json") => {
    if (!activeConversationId) return;
    const data = await api.exportConversation(activeConversationId, format);
    const content = typeof data === "string" ? data : JSON.stringify(data, null, 2);
    const blob = new Blob([content], { type: format === "markdown" ? "text/markdown" : "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `contextai-conversation.${format === "markdown" ? "md" : "json"}`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast(`Exported as ${format.toUpperCase()}`, "success");
  };

  const openPreview = async (doc: DocumentItem) => {
    const prev = await api.previewDocument(doc.id);
    setPreviewDoc(prev);
    setEditDocText(prev.extracted_text);
  };

  const closePreview = () => {
    if (previewDoc && editDocText !== previewDoc.extracted_text) {
      setConfirmDiscardEdit(true);
      return;
    }
    setPreviewDoc(null);
  };

  const handleSaveDocEdit = async () => {
    if (!previewDoc) return;
    await api.updateDocument(previewDoc.id, { content: editDocText });
    setPreviewDoc(null);
    await qc.invalidateQueries({ queryKey: ["documents", activeWorkspaceId] });
    pushToast("Document updated and reindexed", "success");
  };

  const executeConfirmedDelete = async () => {
    if (!confirmDelete) return;
    if (confirmDelete.kind === "doc") {
      await api.deleteDocument(confirmDelete.id);
      await qc.invalidateQueries({ queryKey: ["documents", activeWorkspaceId] });
      pushToast("Document deleted", "info");
    } else {
      await api.deleteConversation(confirmDelete.id);
      if (activeConversationId === confirmDelete.id) setActiveConversationId(null);
      await qc.invalidateQueries({ queryKey: ["conversations", activeWorkspaceId] });
      pushToast("Conversation deleted", "info");
    }
    setConfirmDelete(null);
  };

  const showLeft = !focusMode && leftOpen;
  const showRight = !focusMode && rightOpen;

  return (
    <div className="relative flex h-screen w-full overflow-hidden bg-canvas text-ink">
      <ThermalBackground intensity={messages.length > 0 ? "subtle" : "rich"} />

      {/* Mobile backdrop for drawers */}
      {(showLeft || showRight) && (
        <div
          className="fixed inset-0 z-30 bg-black/45 lg:hidden"
          onClick={() => {
            setLeftOpen(false);
            setRightOpen(false);
          }}
        />
      )}

      {/* Left Sidebar (Drawer on mobile, collapsible panel on desktop) */}
      <aside
        aria-label="Workspace navigation"
        className={`${
          showLeft ? "translate-x-0 w-64" : "-translate-x-full lg:translate-x-0 lg:w-0 lg:overflow-hidden lg:border-r-0"
        } fixed inset-y-0 left-0 z-40 lg:static flex-shrink-0 border-r border-line bg-surface/95 backdrop-blur-md transition-all duration-200 flex flex-col`}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-line">
          <Link to="/" className="flex items-center gap-2 hover:opacity-85">
            <LivingOrb size="sm" state="idle" />
            <span className="font-semibold text-sm tracking-tight">ContextAI</span>
          </Link>
          <button
            type="button"
            onClick={() => setLeftOpen(false)}
            aria-label="Collapse sidebar"
            className="rounded p-1 text-muted hover:text-ink"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>

        <div className="p-3 space-y-2">
          <Link
            to="/"
            className="flex w-full items-center gap-2 rounded-lg border border-line bg-elevated px-3 py-1.5 text-xs font-medium text-ink hover:border-ember/60"
          >
            <Home className="h-3.5 w-3.5 text-ember" /> Home
          </Link>

          <button
            type="button"
            onClick={handleNewConversation}
            className="flex w-full items-center gap-2 rounded-lg bg-ember px-3 py-2 text-xs font-semibold text-white hover:opacity-90"
          >
            <MessageSquarePlus className="h-4 w-4" /> New Conversation
          </button>

          {/* Workspace switcher */}
          <div className="pt-1">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted mb-1">
              <span>Workspace</span>
              <button
                type="button"
                onClick={() => setShowNewWs(!showNewWs)}
                title="New Workspace"
                className="hover:text-ink"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
            </div>
            {showNewWs && (
              <form onSubmit={handleCreateWorkspace} className="mb-2 flex gap-1">
                <input
                  value={newWsName}
                  onChange={(e) => setNewWsName(e.target.value)}
                  placeholder="Workspace name"
                  className="w-full rounded border border-line bg-canvas px-2 py-1 text-xs"
                />
                <button type="submit" className="rounded bg-ember px-2 text-xs text-white">
                  Add
                </button>
              </form>
            )}
            <select
              value={activeWorkspaceId || ""}
              onChange={(e) => {
                setActiveWorkspaceId(e.target.value);
                setActiveConversationId(null);
              }}
              className="w-full rounded-lg border border-line bg-elevated px-2.5 py-1.5 text-xs text-ink"
            >
              {(workspacesQuery.data || []).map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ws.document_count})
                </option>
              ))}
            </select>
          </div>

          {/* Search Conversations */}
          <div className="relative pt-1">
            <Search className="absolute left-2.5 top-3 h-3.5 w-3.5 text-muted" />
            <input
              value={convSearch}
              onChange={(e) => setConvSearch(e.target.value)}
              placeholder="Search history..."
              className="w-full rounded-lg border border-line bg-canvas pl-8 pr-2.5 py-1.5 text-xs text-ink placeholder:text-muted focus:border-ember focus:outline-none"
            />
          </div>
        </div>

        {/* Conversation History */}
        <div className="flex-1 overflow-y-auto px-3 py-1 space-y-1">
          {convsQuery.isLoading ? (
            <div className="space-y-2 py-2">
              <div className="h-7 rounded bg-elevated animate-pulse" />
              <div className="h-7 rounded bg-elevated animate-pulse" />
            </div>
          ) : (
            filteredConvs.map((c) => (
              <div
                key={c.id}
                className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs cursor-pointer ${
                  activeConversationId === c.id
                    ? "bg-elevated border border-line text-ink font-medium"
                    : "text-muted hover:bg-elevated/60 hover:text-ink"
                }`}
                onClick={() => {
                  setActiveConversationId(c.id);
                  if (window.innerWidth < 1024) setLeftOpen(false);
                }}
              >
                {renamingConvId === c.id ? (
                  <input
                    autoFocus
                    value={renameTitle}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setRenameTitle(e.target.value)}
                    onBlur={async () => {
                      if (renameTitle.trim()) {
                        await api.renameConversation(c.id, renameTitle.trim());
                        qc.invalidateQueries({ queryKey: ["conversations", activeWorkspaceId] });
                      }
                      setRenamingConvId(null);
                    }}
                    onKeyDown={async (e) => {
                      if (e.key === "Enter" && renameTitle.trim()) {
                        await api.renameConversation(c.id, renameTitle.trim());
                        qc.invalidateQueries({ queryKey: ["conversations", activeWorkspaceId] });
                        setRenamingConvId(null);
                      } else if (e.key === "Escape") {
                        setRenamingConvId(null);
                      }
                    }}
                    className="w-full rounded border border-ember bg-canvas px-1.5 py-0.5 text-xs text-ink"
                  />
                ) : (
                  <>
                    <span className="truncate pr-1">{c.title}</span>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenamingConvId(c.id);
                          setRenameTitle(c.title);
                        }}
                        aria-label="Rename conversation"
                        className="text-muted hover:text-ink"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDelete({ kind: "conv", id: c.id, title: c.title });
                        }}
                        aria-label="Delete conversation"
                        className="text-muted hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>

        {/* Bottom Controls */}
        <div className="border-t border-line p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-muted truncate font-medium">
              {user ? user.full_name : "Guest Session"}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className="rounded p-1.5 text-muted hover:text-ink hover:bg-elevated"
              >
                {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  navigate("/");
                }}
                aria-label="Sign out"
                className="rounded p-1.5 text-muted hover:text-red-400 hover:bg-elevated"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <label className="flex items-center justify-between text-[11px] text-muted cursor-pointer">
            <span>Reduce animations</span>
            <input
              type="checkbox"
              checked={reduceMotion}
              onChange={(e) => setReduceMotion(e.target.checked)}
              className="accent-ember"
            />
          </label>
        </div>
      </aside>

      {/* Central Conversation Area */}
      <main className="flex-1 flex flex-col min-w-0 relative">
        <header className="flex items-center justify-between border-b border-line px-3 py-2.5 sm:px-4 bg-canvas/75 backdrop-blur-md">
          <div className="flex items-center gap-2">
            {!showLeft && (
              <button
                type="button"
                onClick={() => {
                  setFocusMode(false);
                  if (window.innerWidth < 1024) setRightOpen(false);
                  setLeftOpen(true);
                }}
                aria-label="Open sidebar"
                className="rounded-lg border border-line p-1.5 text-muted hover:text-ink"
              >
                <Menu className="h-4 w-4" />
              </button>
            )}
            <LivingOrb size="sm" state={orbState} showLabel />
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="Command palette"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-line bg-elevated px-2.5 py-1.5 text-xs text-muted hover:text-ink"
            >
              <Command className="h-3 w-3" /> K
            </button>
            <button
              type="button"
              onClick={() => setFocusMode(!focusMode)}
              aria-label="Toggle focus mode"
              title={focusMode ? "Exit Focus Mode" : "Focus Mode"}
              className="rounded-lg border border-line bg-elevated p-1.5 text-muted hover:text-ink"
            >
              {focusMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
            {activeConversationId && (
              <button
                type="button"
                onClick={() => handleExport("markdown")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-elevated px-2.5 py-1.5 text-xs text-muted hover:text-ink"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Export</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setFocusMode(false);
                if (window.innerWidth < 1024 && !rightOpen) setLeftOpen(false);
                setRightOpen(!rightOpen);
              }}
              aria-label="Toggle knowledge panel"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-elevated px-2.5 py-1.5 text-xs text-muted hover:text-ink"
            >
              <PanelRight className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sources ({docs.length})</span>
            </button>
          </div>
        </header>

        {errorBanner && (
          <div className="mx-4 mt-3 flex items-center justify-between rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            <span>{errorBanner}</span>
            <button type="button" onClick={() => setErrorBanner(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Messages or Welcome State */}
        <div
          ref={scrollAreaRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            setShowScrollBottom(el.scrollHeight - el.scrollTop - el.clientHeight > 180);
          }}
          className="flex-1 overflow-y-auto px-3 py-6 sm:px-6"
        >
          {messages.length === 0 && !pendingQuestion && orbState !== "processing" ? (
            <div className="mx-auto max-w-xl pt-10 text-center space-y-5">
              <div className="flex justify-center">
                <LivingOrb size="lg" state={orbState} />
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-semibold text-ink">
                  What would you like to explore?
                </h2>
                <p className="mt-1.5 text-xs sm:text-sm text-muted">
                  Paste text or upload TXT/PDF/DOCX files in Sources—then ask naturally in English,
                  Hindi, Hinglish, or Punjabi.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                {[
                  "Summarize the selected sources",
                  "Extract key facts and dates",
                  "Compare the selected documents",
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => handleAsk(sample)}
                    disabled={docs.length === 0}
                    className="rounded-lg border border-line bg-elevated px-3.5 py-2 text-xs text-ink hover:border-ember/60 disabled:opacity-40"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-6">
              {messages.map((m) => (
                <motion.div
                  key={m.id}
                  initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18 }}
                  className={m.role === "user" ? "flex justify-end" : "w-full"}
                >
                  {m.role === "user" ? (
                    <div className="max-w-[85%] rounded-2xl bg-ember px-4 py-2.5 text-sm text-white">
                      <p className="whitespace-pre-wrap">{m.content}</p>
                    </div>
                  ) : (
                    <article className="border-l-2 border-ember/50 pl-4 py-1 text-sm text-ink space-y-2.5">
                      {m.status && STATUS_BADGE[m.status] && (
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium ${
                              STATUS_BADGE[m.status].cls
                            }`}
                          >
                            {STATUS_BADGE[m.status].label}
                          </span>
                          {m.latency_ms != null && (
                            <span className="text-[11px] text-muted">
                              {(m.latency_ms / 1000).toFixed(1)}s
                            </span>
                          )}
                        </div>
                      )}

                      <MarkdownView content={m.content} />

                      {m.calculations_json?.length > 0 && (
                        <div className="rounded-lg border border-line bg-surface p-2.5 text-xs font-mono">
                          <div className="text-[11px] font-sans font-semibold text-muted mb-1">
                            Derived Calculation
                          </div>
                          {m.calculations_json.map((calc, i) => (
                            <div key={i}>{JSON.stringify(calc)}</div>
                          ))}
                        </div>
                      )}

                      {m.citations?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {m.citations.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setInspectedCitation(c);
                                setFocusMode(false);
                                setRightOpen(true);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-line bg-elevated px-2 py-1 text-[11px] text-ink hover:border-ember"
                            >
                              <span className="font-semibold text-ember">[{c.citation_label}]</span>
                              <span className="truncate max-w-[140px]">{c.document_title}</span>
                              {c.source_deleted && <span className="text-red-400">(deleted)</span>}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center gap-3 text-xs text-muted pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(m.content);
                            setCopiedId(m.id);
                            pushToast("Copied response", "success");
                            setTimeout(() => setCopiedId(null), 1500);
                          }}
                          className="inline-flex items-center gap-1 hover:text-ink"
                        >
                          {copiedId === m.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          Copy
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRegenerate(m.id)}
                          className="inline-flex items-center gap-1 hover:text-ink"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Regenerate
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.submitFeedback(m.id, "positive");
                            pushToast("Feedback saved", "success");
                          }}
                          aria-label="Helpful"
                          className="hover:text-emerald-400"
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.submitFeedback(m.id, "negative");
                            pushToast("Feedback saved", "info");
                          }}
                          aria-label="Not helpful"
                          className="hover:text-red-400"
                        >
                          <ThumbsDown className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {m.suggested_followups_json?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {m.suggested_followups_json.map((f, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => handleAsk(f)}
                              className="rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] text-muted hover:text-ink hover:border-ember/60"
                            >
                              {f}
                            </button>
                          ))}
                        </div>
                      )}
                    </article>
                  )}
                </motion.div>
              ))}

              {orbState === "processing" && (
                <div className="space-y-4">
                  {pendingQuestion && (
                    <div className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl bg-ember px-4 py-2.5 text-sm text-white">
                        <p className="whitespace-pre-wrap">{pendingQuestion}</p>
                      </div>
                    </div>
                  )}
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-center gap-3 border-l-2 border-ember/50 pl-4 py-2 text-xs text-muted"
                  >
                    <LivingOrb size="sm" state="processing" />
                    <span className="font-medium text-ink">Preparing your answer...</span>
                    <span className="font-mono text-[11px] text-muted">
                      {elapsedSec.toFixed(1)}s
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {showScrollBottom && (
          <button
            type="button"
            onClick={() =>
              scrollAreaRef.current?.scrollTo({
                top: scrollAreaRef.current.scrollHeight,
                behavior: "smooth",
              })
            }
            aria-label="Scroll to latest message"
            className="absolute bottom-28 right-6 z-20 rounded-full border border-line bg-elevated p-2 text-muted shadow-md hover:text-ink"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        )}

        <MessageComposer
          value={question}
          onChange={(val) => {
            setQuestion(val);
            if (orbState !== "processing") setOrbState(val.trim() ? "typing" : "idle");
          }}
          onSubmit={() => handleAsk()}
          onFilesDropped={ingestFiles}
          onSmartAction={handleSmartAction}
          onOpenKnowledge={() => {
            setFocusMode(false);
            setRightOpen(true);
          }}
          scopeMode={scopeMode}
          selectedDocs={selectedDocs}
          hasDocs={docs.length > 0}
          isProcessing={orbState === "processing"}
          onClearDocChip={(docId) => toggleDocSelection(docId)}
        />
      </main>

      {/* Right Knowledge Panel (Drawer on mobile, collapsible panel on desktop) */}
      <aside
        aria-label="Knowledge sources"
        className={`${
          showRight ? "translate-x-0 w-80" : "translate-x-full lg:translate-x-0 lg:w-0 lg:overflow-hidden lg:border-l-0"
        } fixed inset-y-0 right-0 z-40 lg:static flex-shrink-0 border-l border-line bg-surface/95 backdrop-blur-md transition-all duration-200 flex flex-col`}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-line">
          <span className="font-semibold text-sm">Knowledge Sources</span>
          <button
            type="button"
            onClick={() => setRightOpen(false)}
            aria-label="Close knowledge panel"
            className="rounded p-1 text-muted hover:text-ink"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="px-3 py-2.5 border-b border-line space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Retrieval Scope
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(["workspace", "selected", "single"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => handleScopeChange(m)}
                className={`rounded-md py-1 text-[11px] font-medium capitalize ${
                  scopeMode === m ? "bg-ember text-white" : "bg-elevated text-muted hover:text-ink"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {/* Add Source Tabs */}
        <div className="p-3 border-b border-line space-y-2.5">
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setAddTab("paste")}
              className={`flex-1 inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-xs font-medium ${
                addTab === "paste" ? "bg-elevated text-ink border border-line" : "text-muted"
              }`}
            >
              <FilePlus2 className="h-3.5 w-3.5" /> Paste
            </button>
            <button
              type="button"
              onClick={() => setAddTab("upload")}
              className={`flex-1 inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-xs font-medium ${
                addTab === "upload" ? "bg-elevated text-ink border border-line" : "text-muted"
              }`}
            >
              <Upload className="h-3.5 w-3.5" /> Upload
            </button>
          </div>

          {addTab === "paste" && (
            <form onSubmit={handlePasteSubmit} className="space-y-2">
              <input
                value={pasteTitle}
                onChange={(e) => setPasteTitle(e.target.value)}
                placeholder="Source title"
                required
                className="w-full rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink"
              />
              <textarea
                rows={3}
                value={pasteContent}
                onChange={(e) => setPasteContent(e.target.value)}
                placeholder="Paste a sentence, paragraph, or notes..."
                required
                className="w-full rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink"
              />
              <button
                type="submit"
                disabled={ingesting}
                className="w-full rounded-lg bg-ember py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {ingesting ? "Indexing..." : "Add Knowledge"}
              </button>
            </form>
          )}

          {addTab === "upload" && (
            <label className="flex flex-col items-center justify-center rounded-lg border border-dashed border-line bg-canvas p-4 text-center cursor-pointer hover:border-ember">
              <Upload className="h-5 w-5 text-ember mb-1.5" />
              <span className="text-xs font-medium text-ink">
                {ingesting ? "Uploading & indexing..." : "Choose TXT, PDF, or DOCX"}
              </span>
              <input
                type="file"
                multiple
                accept=".txt,.pdf,.docx"
                onChange={(e) => {
                  ingestFiles(Array.from(e.target.files || []));
                  e.target.value = "";
                }}
                disabled={ingesting}
                className="hidden"
              />
            </label>
          )}
        </div>

        {/* Supporting Evidence Inspector */}
        {inspectedCitation && (
          <div className="m-3 rounded-xl border border-ember/50 bg-elevated p-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ember truncate">
                [{inspectedCitation.citation_label}] {inspectedCitation.document_title}
              </span>
              <button type="button" onClick={() => setInspectedCitation(null)}>
                <X className="h-3.5 w-3.5 text-muted" />
              </button>
            </div>
            {inspectedCitation.source_url && (
              <a
                href={inspectedCitation.source_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-ember hover:underline"
              >
                <Globe className="h-3 w-3" /> Open source URL
              </a>
            )}
            <p className="text-muted leading-relaxed max-h-36 overflow-y-auto">
              {inspectedCitation.excerpt}
            </p>
          </div>
        )}

        {/* Document Search */}
        <div className="px-3 pt-2.5">
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted" />
            <input
              value={docSearch}
              onChange={(e) => setDocSearch(e.target.value)}
              placeholder="Filter sources..."
              className="w-full rounded-lg border border-line bg-canvas pl-8 pr-2.5 py-1.5 text-xs text-ink placeholder:text-muted focus:border-ember focus:outline-none"
            />
          </div>
        </div>

        {/* Documents List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {docsQuery.isLoading ? (
            <div className="space-y-2">
              <div className="h-14 rounded-lg bg-elevated animate-pulse" />
              <div className="h-14 rounded-lg bg-elevated animate-pulse" />
            </div>
          ) : filteredDocs.length === 0 ? (
            <p className="text-center text-xs text-muted py-6">
              {docs.length === 0 ? "No sources in this workspace yet." : "No matching sources."}
            </p>
          ) : (
            filteredDocs.map((d) => (
              <div
                key={d.id}
                className="rounded-lg border border-line bg-elevated p-2.5 text-xs space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <label className="flex items-start gap-2 cursor-pointer min-w-0">
                    <input
                      type="checkbox"
                      checked={scopeMode === "workspace" || selectedDocIds.includes(d.id)}
                      onChange={() => toggleDocSelection(d.id)}
                      className="mt-0.5 accent-ember"
                    />
                    <span className="font-medium text-ink truncate">{d.title}</span>
                  </label>
                  <span className="uppercase text-[10px] text-muted shrink-0">{d.source_type}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-muted">
                  <span>
                    {d.status} · {d.chunk_count} chunks
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openPreview(d)}
                      aria-label="Preview document"
                      className="hover:text-ink"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete({ kind: "doc", id: d.id, title: d.title })}
                      aria-label="Delete document"
                      className="hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Preview / Edit Document Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={closePreview}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-line bg-elevated p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-ink">{previewDoc.title}</h3>
              <button type="button" onClick={closePreview}>
                <X className="h-4 w-4 text-muted" />
              </button>
            </div>
            <p className="text-[11px] text-muted">{previewDoc.preview_note}</p>
            <textarea
              rows={10}
              value={editDocText}
              onChange={(e) => setEditDocText(e.target.value)}
              className="w-full rounded-lg border border-line bg-canvas p-3 text-xs font-mono text-ink"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={closePreview}
                className="rounded-lg border border-line px-3 py-1.5 text-xs text-muted hover:text-ink"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleSaveDocEdit}
                className="rounded-lg bg-ember px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90"
              >
                Save & Reindex
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!confirmDelete}
        title={confirmDelete?.kind === "doc" ? "Delete Knowledge Source?" : "Delete Conversation?"}
        message={`Are you sure you want to delete "${confirmDelete?.title}"? This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        onConfirm={executeConfirmedDelete}
        onCancel={() => setConfirmDelete(null)}
      />

      <ConfirmDialog
        open={confirmDiscardEdit}
        title="Discard Unsaved Edits?"
        message="You have unsaved changes to this document. Discard them and close?"
        confirmLabel="Discard"
        destructive
        onConfirm={() => {
          setConfirmDiscardEdit(false);
          setPreviewDoc(null);
        }}
        onCancel={() => setConfirmDiscardEdit(false)}
      />

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        conversations={convsQuery.data || []}
        documents={docs}
        theme={theme}
        focusMode={focusMode}
        onNavigateHome={() => navigate("/")}
        onNewConversation={handleNewConversation}
        onSelectConversation={(id) => setActiveConversationId(id)}
        onPreviewDocument={openPreview}
        onToggleTheme={toggleTheme}
        onToggleFocus={() => setFocusMode((v) => !v)}
        onSmartAction={handleSmartAction}
      />
    </div>
  );
};
export default WorkspacePage;
