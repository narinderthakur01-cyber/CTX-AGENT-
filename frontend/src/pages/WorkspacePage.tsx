import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FilePlus2,
  FolderPlus,
  Globe,
  Link2,
  LogOut,
  Menu,
  MessageSquarePlus,
  Moon,
  PanelRight,
  RefreshCw,
  Send,
  Sparkles,
  Sun,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { LivingOrb } from "../components/LivingOrb";
import { MarkdownView } from "../components/MarkdownView";
import { ThermalBackground } from "../components/ThermalBackground";
import { useApp } from "../context/AppContext";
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
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [scopeMode, setScopeMode] = useState<"workspace" | "selected" | "single">("workspace");
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);

  const [question, setQuestion] = useState("");
  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Right panel add-source tabs
  const [addTab, setAddTab] = useState<"paste" | "upload" | "url">("paste");
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteContent, setPasteContent] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [ingesting, setIngesting] = useState(false);

  // Modals / inspectors
  const [newWsName, setNewWsName] = useState("");
  const [showNewWs, setShowNewWs] = useState(false);
  const [inspectedCitation, setInspectedCitation] = useState<Citation | null>(null);
  const [previewDoc, setPreviewDoc] = useState<DocumentPreview | null>(null);
  const [editDocText, setEditDocText] = useState("");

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
    if (workspacesQuery.data?.length && !activeWorkspaceId) {
      setActiveWorkspaceId(workspacesQuery.data[0].id);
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
    if (activeConvQuery.data) {
      setScopeMode(activeConvQuery.data.scope_mode);
      setSelectedDocIds(activeConvQuery.data.selected_document_ids);
    }
  }, [activeConvQuery.data]);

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
    } catch (err) {
      setErrorBanner(err instanceof ApiError ? err.message : "Failed to add text.");
    } finally {
      setIngesting(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!activeWorkspaceId || files.length === 0) return;
    setIngesting(true);
    setErrorBanner(null);
    try {
      await api.uploadFiles(activeWorkspaceId, files);
      await qc.invalidateQueries({ queryKey: ["documents", activeWorkspaceId] });
    } catch (err) {
      setErrorBanner(err instanceof ApiError ? err.message : "File upload failed.");
    } finally {
      setIngesting(false);
      e.target.value = "";
    }
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspaceId || !urlInput.trim()) return;
    setIngesting(true);
    setErrorBanner(null);
    try {
      await api.addUrl({ workspace_id: activeWorkspaceId, url: urlInput.trim() });
      setUrlInput("");
      await qc.invalidateQueries({ queryKey: ["documents", activeWorkspaceId] });
    } catch (err) {
      setErrorBanner(err instanceof ApiError ? err.message : "URL import failed.");
    } finally {
      setIngesting(false);
    }
  };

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
    } catch (err) {
      setOrbState("error");
      setErrorBanner(err instanceof ApiError ? err.message : "Unable to process request.");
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
  };

  const openPreview = async (doc: DocumentItem) => {
    const prev = await api.previewDocument(doc.id);
    setPreviewDoc(prev);
    setEditDocText(prev.extracted_text);
  };

  const handleSaveDocEdit = async () => {
    if (!previewDoc) return;
    await api.updateDocument(previewDoc.id, { content: editDocText });
    setPreviewDoc(null);
    await qc.invalidateQueries({ queryKey: ["documents", activeWorkspaceId] });
  };

  const messages: Message[] = activeConvQuery.data?.messages || [];
  const docs: DocumentItem[] = docsQuery.data || [];

  return (
    <div className="relative flex h-screen w-full overflow-hidden bg-canvas text-ink">
      <ThermalBackground intensity={messages.length > 0 ? "subtle" : "rich"} />

      {/* Left Sidebar */}
      <aside
        className={`${
          leftOpen ? "w-64" : "w-0 overflow-hidden border-r-0"
        } flex-shrink-0 border-r border-line bg-surface/90 backdrop-blur-md transition-all duration-200 flex flex-col`}
      >
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-line">
          <div className="flex items-center gap-2">
            <LivingOrb size="sm" state="idle" />
            <span className="font-semibold text-sm tracking-tight">ContextAI</span>
          </div>
          <button
            onClick={() => setLeftOpen(false)}
            aria-label="Collapse sidebar"
            className="rounded p-1 text-muted hover:text-ink"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>

        <div className="p-3 space-y-2">
          <button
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
        </div>

        {/* Conversation History */}
        <div className="flex-1 overflow-y-auto px-3 py-1 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-1">
            History
          </div>
          {(convsQuery.data || []).map((c) => (
            <div
              key={c.id}
              className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs cursor-pointer ${
                activeConversationId === c.id
                  ? "bg-elevated border border-line text-ink font-medium"
                  : "text-muted hover:bg-elevated/60 hover:text-ink"
              }`}
              onClick={() => setActiveConversationId(c.id)}
            >
              <span className="truncate pr-2">{c.title}</span>
              <button
                onClick={async (e) => {
                  e.stopPropagation();
                  await api.deleteConversation(c.id);
                  if (activeConversationId === c.id) setActiveConversationId(null);
                  qc.invalidateQueries({ queryKey: ["conversations", activeWorkspaceId] });
                }}
                aria-label="Delete conversation"
                className="opacity-0 group-hover:opacity-100 text-muted hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        {/* Bottom Controls */}
        <div className="border-t border-line p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-muted truncate">
              {user ? user.full_name : "Guest Session"}
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className="rounded p-1.5 text-muted hover:text-ink hover:bg-elevated"
              >
                {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              </button>
              <button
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
      <main className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="flex items-center justify-between border-b border-line px-4 py-2.5 bg-canvas/70 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            {!leftOpen && (
              <button
                onClick={() => setLeftOpen(true)}
                aria-label="Open sidebar"
                className="rounded-lg border border-line p-1.5 text-muted hover:text-ink"
              >
                <Menu className="h-4 w-4" />
              </button>
            )}
            <LivingOrb size="sm" state={orbState} showLabel />
          </div>

          <div className="flex items-center gap-2">
            {activeConversationId && (
              <button
                onClick={() => handleExport("markdown")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-elevated px-2.5 py-1.5 text-xs text-muted hover:text-ink"
              >
                <Download className="h-3.5 w-3.5" /> Export
              </button>
            )}
            <button
              onClick={() => setRightOpen(!rightOpen)}
              aria-label="Toggle knowledge panel"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-elevated px-2.5 py-1.5 text-xs text-muted hover:text-ink"
            >
              <PanelRight className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Knowledge ({docs.length})</span>
            </button>
          </div>
        </header>

        {errorBanner && (
          <div className="mx-4 mt-3 flex items-center justify-between rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            <span>{errorBanner}</span>
            <button onClick={() => setErrorBanner(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Messages or Welcome State */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          {messages.length === 0 ? (
            <div className="mx-auto max-w-xl pt-12 text-center space-y-5">
              <div className="flex justify-center">
                <LivingOrb size="lg" state={orbState} />
              </div>
              <div>
                <h2 className="text-2xl font-semibold text-ink">What would you like to explore?</h2>
                <p className="mt-1.5 text-sm text-muted">
                  Add text, documents, or URLs in the Knowledge panel, then ask questions naturally in English, Hindi, Hinglish, or Punjabi.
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
                    onClick={() => handleAsk(sample)}
                    disabled={docs.length === 0}
                    className="rounded-xl border border-line bg-elevated px-3.5 py-2 text-xs text-ink hover:border-ember/60 disabled:opacity-40"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-5">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm ${
                      m.role === "user"
                        ? "bg-ember text-white"
                        : "border border-line bg-elevated text-ink w-full"
                    }`}
                  >
                    {m.role === "assistant" && m.status && STATUS_BADGE[m.status] && (
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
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

                    {m.role === "user" ? (
                      <p className="whitespace-pre-wrap">{m.content}</p>
                    ) : (
                      <MarkdownView content={m.content} />
                    )}

                    {/* Derived Calculations */}
                    {m.role === "assistant" && m.calculations_json?.length > 0 && (
                      <div className="mt-3 rounded-lg border border-line bg-surface p-2.5 text-xs font-mono">
                        <div className="text-[11px] font-sans font-semibold text-muted mb-1">
                          Derived Calculation
                        </div>
                        {m.calculations_json.map((calc, i) => (
                          <div key={i}>{JSON.stringify(calc)}</div>
                        ))}
                      </div>
                    )}

                    {/* Citations */}
                    {m.role === "assistant" && m.citations?.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line/60 pt-2.5">
                        {m.citations.map((c) => (
                          <button
                            key={c.id}
                            onClick={() => {
                              setInspectedCitation(c);
                              setRightOpen(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-1 text-[11px] text-ink hover:border-ember"
                          >
                            <span className="font-semibold text-ember">[{c.citation_label}]</span>
                            <span className="truncate max-w-[140px]">{c.document_title}</span>
                            {c.source_deleted && <span className="text-red-400">(deleted)</span>}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Assistant Actions */}
                    {m.role === "assistant" && (
                      <div className="mt-2.5 flex items-center gap-2 text-xs text-muted">
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(m.content);
                            setCopiedId(m.id);
                            setTimeout(() => setCopiedId(null), 1500);
                          }}
                          className="inline-flex items-center gap-1 hover:text-ink"
                        >
                          {copiedId === m.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          Copy
                        </button>
                        <button
                          onClick={() => handleRegenerate(m.id)}
                          className="inline-flex items-center gap-1 hover:text-ink"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Regenerate
                        </button>
                        <button
                          onClick={() => api.submitFeedback(m.id, "positive")}
                          aria-label="Helpful"
                          className="hover:text-emerald-400"
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => api.submitFeedback(m.id, "negative")}
                          aria-label="Not helpful"
                          className="hover:text-red-400"
                        >
                          <ThumbsDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Suggested Follow-ups */}
                    {m.role === "assistant" && m.suggested_followups_json?.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {m.suggested_followups_json.map((f, idx) => (
                          <button
                            key={idx}
                            onClick={() => handleAsk(f)}
                            className="rounded-lg border border-line bg-canvas px-2.5 py-1 text-[11px] text-muted hover:text-ink hover:border-ember/60"
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Smart Quick Actions & Composer */}
        <div className="border-t border-line bg-canvas/80 backdrop-blur-md px-4 py-3">
          <div className="mx-auto max-w-3xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted mr-1">
                <Sparkles className="h-3 w-3 text-ember" /> Quick Actions:
              </span>
              {(["summarize", "insights", "compare", "questions", "extract"] as const).map((act) => (
                <button
                  key={act}
                  onClick={() => handleSmartAction(act)}
                  disabled={docs.length === 0 || orbState === "processing"}
                  className="rounded-md border border-line bg-elevated px-2.5 py-1 text-[11px] font-medium capitalize text-muted hover:text-ink hover:border-ember/60 disabled:opacity-40"
                >
                  {act}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAsk();
              }}
              className="flex items-end gap-2 rounded-xl border border-line bg-elevated p-2 focus-within:border-ember"
            >
              <textarea
                rows={1}
                value={question}
                onChange={(e) => {
                  setQuestion(e.target.value);
                  if (orbState !== "processing") {
                    setOrbState(e.target.value.trim() ? "typing" : "idle");
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleAsk();
                  }
                }}
                placeholder="Ask a question about your knowledge..."
                className="flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-ink placeholder:text-muted focus:outline-none"
              />
              <button
                type="submit"
                disabled={!question.trim() || orbState === "processing"}
                aria-label="Send question"
                className="rounded-lg bg-ember p-2.5 text-white hover:opacity-90 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </main>

      {/* Right Knowledge Panel */}
      <aside
        className={`${
          rightOpen ? "w-80" : "w-0 overflow-hidden border-l-0"
        } flex-shrink-0 border-l border-line bg-surface/90 backdrop-blur-md transition-all duration-200 flex flex-col`}
      >
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-line">
          <span className="font-semibold text-sm">Knowledge Sources</span>
          <button
            onClick={() => setRightOpen(false)}
            aria-label="Close knowledge panel"
            className="rounded p-1 text-muted hover:text-ink"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Scope Selector */}
        <div className="px-3 py-2.5 border-b border-line space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Retrieval Scope
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(["workspace", "selected", "single"] as const).map((m) => (
              <button
                key={m}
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
              onClick={() => setAddTab("paste")}
              className={`flex-1 inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-xs font-medium ${
                addTab === "paste" ? "bg-elevated text-ink border border-line" : "text-muted"
              }`}
            >
              <FilePlus2 className="h-3.5 w-3.5" /> Paste
            </button>
            <button
              onClick={() => setAddTab("upload")}
              className={`flex-1 inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-xs font-medium ${
                addTab === "upload" ? "bg-elevated text-ink border border-line" : "text-muted"
              }`}
            >
              <Upload className="h-3.5 w-3.5" /> Upload
            </button>
            <button
              onClick={() => setAddTab("url")}
              className={`flex-1 inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-xs font-medium ${
                addTab === "url" ? "bg-elevated text-ink border border-line" : "text-muted"
              }`}
            >
              <Link2 className="h-3.5 w-3.5" /> URL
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
                onChange={handleFileUpload}
                disabled={ingesting}
                className="hidden"
              />
            </label>
          )}

          {addTab === "url" && (
            <form onSubmit={handleUrlSubmit} className="space-y-2">
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://en.wikipedia.org/wiki/..."
                required
                className="w-full rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink"
              />
              <button
                type="submit"
                disabled={ingesting}
                className="w-full rounded-lg bg-ember py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {ingesting ? "Fetching & indexing..." : "Import URL"}
              </button>
            </form>
          )}
        </div>

        {/* Supporting Evidence Inspector */}
        {inspectedCitation && (
          <div className="m-3 rounded-xl border border-ember/50 bg-elevated p-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ember">
                [{inspectedCitation.citation_label}] {inspectedCitation.document_title}
              </span>
              <button onClick={() => setInspectedCitation(null)}>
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

        {/* Documents List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {docs.length === 0 ? (
            <p className="text-center text-xs text-muted py-6">
              No sources in this workspace yet.
            </p>
          ) : (
            docs.map((d) => (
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
                  <span className="uppercase text-[10px] text-muted">{d.source_type}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-muted">
                  <span>
                    {d.status} · {d.chunk_count} chunks
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => openPreview(d)}
                      aria-label="Preview document"
                      className="hover:text-ink"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={async () => {
                        await api.deleteDocument(d.id);
                        qc.invalidateQueries({ queryKey: ["documents", activeWorkspaceId] });
                      }}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-line bg-elevated p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-ink">{previewDoc.title}</h3>
              <button onClick={() => setPreviewDoc(null)}>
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
                onClick={() => setPreviewDoc(null)}
                className="rounded-lg border border-line px-3 py-1.5 text-xs text-muted hover:text-ink"
              >
                Close
              </button>
              <button
                onClick={handleSaveDocEdit}
                className="rounded-lg bg-ember px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90"
              >
                Save & Reindex
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
