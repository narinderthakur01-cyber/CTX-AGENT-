import type {
  AskResponse,
  AuthTokensResponse,
  ConversationDetail,
  ConversationSummary,
  DocumentItem,
  DocumentPreview,
  GuestSessionResponse,
  User,
  Workspace,
} from "../types/api";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "") + "/api/v1";

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code = "error") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const tokenStore = {
  getAccess: () => localStorage.getItem("ctx_access_token"),
  getRefresh: () => localStorage.getItem("ctx_refresh_token"),
  getGuest: () => localStorage.getItem("ctx_guest_token"),
  setAuth: (access: string, refresh: string) => {
    localStorage.setItem("ctx_access_token", access);
    localStorage.setItem("ctx_refresh_token", refresh);
    localStorage.removeItem("ctx_guest_token");
  },
  setGuest: (guestToken: string) => {
    localStorage.setItem("ctx_guest_token", guestToken);
    localStorage.removeItem("ctx_access_token");
    localStorage.removeItem("ctx_refresh_token");
  },
  clearAll: () => {
    localStorage.removeItem("ctx_access_token");
    localStorage.removeItem("ctx_refresh_token");
    localStorage.removeItem("ctx_guest_token");
  },
};

let refreshPromise: Promise<boolean> | null = null;

async function tryRefreshToken(): Promise<boolean> {
  const refresh = tokenStore.getRefresh();
  if (!refresh) return false;
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: refresh }),
        });
        if (!res.ok) {
          tokenStore.clearAll();
          return false;
        }
        const data: AuthTokensResponse = await res.json();
        tokenStore.setAuth(data.access_token, data.refresh_token);
        return true;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true
): Promise<T> {
  const headers = new Headers(options.headers || {});
  const access = tokenStore.getAccess();
  const guest = tokenStore.getGuest();

  if (access) {
    headers.set("Authorization", `Bearer ${access}`);
  } else if (guest) {
    headers.set("X-Guest-Token", guest);
  }

  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (res.status === 401 && retryOn401 && tokenStore.getRefresh()) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      return request<T>(path, options, false);
    }
  }

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    let code = "error";
    try {
      const err = await res.json();
      if (err?.error?.message) {
        msg = err.error.message;
        code = err.error.code || code;
      } else if (err?.detail) {
        msg = typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail);
      }
    } catch {
      // ignore JSON parse error
    }
    throw new ApiError(msg, res.status, code);
  }

  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}

export const api = {
  // Auth
  register: (body: { email: string; full_name: string; password: string }) =>
    request<AuthTokensResponse>("/auth/register", { method: "POST", body: JSON.stringify(body) }, false),
  login: (body: { email: string; password: string }) =>
    request<AuthTokensResponse>("/auth/login", { method: "POST", body: JSON.stringify(body) }, false),
  logout: (refresh_token: string) =>
    request<{ status: string }>("/auth/logout", { method: "POST", body: JSON.stringify({ refresh_token }) }, false),
  me: () => request<User>("/auth/me"),
  updateMe: (body: { full_name?: string; preferred_theme?: "light" | "dark" }) =>
    request<User>("/auth/me", { method: "PATCH", body: JSON.stringify(body) }),
  forgotPassword: (email: string) =>
    request<{ status: string; message: string; email_delivery_configured: boolean; dev_reset_token?: string }>(
      "/auth/forgot-password",
      { method: "POST", body: JSON.stringify({ email }) },
      false
    ),
  resetPassword: (token: string, new_password: string) =>
    request<{ status: string }>(
      "/auth/reset-password",
      { method: "POST", body: JSON.stringify({ token, new_password }) },
      false
    ),

  // Guest
  createGuestSession: () => request<GuestSessionResponse>("/guest/sessions", { method: "POST" }, false),
  currentGuestSession: () => request<GuestSessionResponse>("/guest/sessions/current"),
  endGuestSession: () => request<{ status: string }>("/guest/sessions/current", { method: "DELETE" }),

  // Workspaces
  listWorkspaces: () => request<Workspace[]>("/workspaces"),
  createWorkspace: (body: { name: string; description?: string }) =>
    request<Workspace>("/workspaces", { method: "POST", body: JSON.stringify(body) }),
  deleteWorkspace: (id: string) => request<{ status: string }>(`/workspaces/${id}`, { method: "DELETE" }),

  // Documents
  listDocuments: (workspaceId?: string) =>
    request<DocumentItem[]>(workspaceId ? `/documents?workspace_id=${workspaceId}` : "/documents"),
  pasteText: (body: { workspace_id: string; title: string; content: string }) =>
    request<DocumentItem>("/documents/text", { method: "POST", body: JSON.stringify(body) }),
  addUrl: (body: { workspace_id: string; url: string; title?: string }) =>
    request<DocumentItem>("/documents/url", { method: "POST", body: JSON.stringify(body) }),
  uploadFiles: (workspaceId: string, files: File[]) => {
    const fd = new FormData();
    fd.append("workspace_id", workspaceId);
    files.forEach((f) => fd.append("files", f));
    return request<DocumentItem[]>("/documents/upload", { method: "POST", body: fd });
  },
  previewDocument: (id: string) => request<DocumentPreview>(`/documents/${id}/preview`),
  updateDocument: (id: string, body: { title?: string; content?: string; append_content?: string }) =>
    request<DocumentItem>(`/documents/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  reprocessDocument: (id: string) => request<DocumentItem>(`/documents/${id}/reprocess`, { method: "POST" }),
  deleteDocument: (id: string) => request<{ status: string }>(`/documents/${id}`, { method: "DELETE" }),

  // Conversations & AI
  listConversations: (workspaceId?: string) =>
    request<ConversationSummary[]>(
      workspaceId ? `/conversations?workspace_id=${workspaceId}` : "/conversations"
    ),
  getConversation: (id: string) => request<ConversationDetail>(`/conversations/${id}`),
  renameConversation: (id: string, title: string) =>
    request<ConversationSummary>(`/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }),
  updateSources: (id: string, scope_mode: "single" | "selected" | "workspace", document_ids: string[]) =>
    request<ConversationSummary>(`/conversations/${id}/sources`, {
      method: "PUT",
      body: JSON.stringify({ scope_mode, document_ids }),
    }),
  deleteConversation: (id: string) =>
    request<{ status: string }>(`/conversations/${id}`, { method: "DELETE" }),
  exportConversation: (id: string, format: "markdown" | "json" = "markdown") =>
    request<string | ConversationDetail>(`/conversations/${id}/export?format=${format}`),

  ask: (body: {
    conversation_id?: string;
    workspace_id?: string;
    question: string;
    document_ids?: string[];
    scope_mode?: "single" | "selected" | "workspace";
  }) => request<AskResponse>("/ai/ask", { method: "POST", body: JSON.stringify(body) }),

  smartAction: (body: {
    conversation_id: string;
    action: "summarize" | "insights" | "compare" | "questions" | "extract";
    prompt?: string;
  }) => request<AskResponse>("/ai/smart-action", { method: "POST", body: JSON.stringify(body) }),

  regenerate: (messageId: string) =>
    request<AskResponse>(`/ai/messages/${messageId}/regenerate`, { method: "POST" }),

  submitFeedback: (message_id: string, rating: "positive" | "negative", comment?: string) =>
    request("/feedback", { method: "POST", body: JSON.stringify({ message_id, rating, comment }) }),
};
