import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  api,
  ApiError,
  connectStream,
  getStoredBaseUrl,
  getStoredToken,
  persistConnection,
  type LiveMode,
} from "./api";
import {
  cloneConfig,
  DEFAULT_CONFIG,
  DEFAULT_STATS,
  parseAppConfig,
  type AppConfig,
  type Healthz,
  type HubState,
  type Rule,
} from "./types";

export type PageId = "monitor" | "cards" | "rules" | "agents" | "channels" | "secrets";

export interface ToastItem {
  id: string;
  kind: "ok" | "error" | "info";
  title: string;
  detail?: string;
  action?: { label: string; onClick: () => void };
}

const PAGES: PageId[] = ["monitor", "cards", "rules", "agents", "channels", "secrets"];

function routeFromHash(): { page: PageId; focusCardId?: string } {
  const [page, cardId, ...rest] = window.location.hash.replace(/^#\/?/, "").split("/");
  if (page === "cards" && cardId && rest.length === 0) {
    try {
      return { page, focusCardId: decodeURIComponent(cardId) };
    } catch {
      return { page };
    }
  }
  return { page: !cardId && PAGES.includes(page as PageId) ? (page as PageId) : "monitor" };
}

interface HubContextValue {
  page: PageId;
  setPage: (page: PageId) => void;
  focusCardId?: string;
  openCard: (id: string) => void;
  focusRunId: string | null;
  openRun: (id: string) => void;
  clearFocusRun: () => void;
  baseUrl: string;
  token: string;
  connectionRevision: number;
  setConnection: (baseUrl: string, token: string) => void;
  health: Healthz | null;
  /** Wall time when `health.uptimeMs` was sampled, so the console can tick uptime locally. */
  healthSampledAt: number | null;
  state: HubState | null;
  config: AppConfig;
  rules: Rule[];
  online: boolean;
  live: LiveMode;
  lastError: string | null;
  lastUpdatedAt: number | null;
  refreshing: boolean;
  refresh: () => Promise<void>;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  toasts: ToastItem[];
  toast: (toast: Omit<ToastItem, "id">) => void;
  dismissToast: (id: string) => void;
  applyStateRules: (rules: Rule[]) => void;
  applyStateConfig: (config: AppConfig) => void;
}

const HubContext = createContext<HubContextValue | null>(null);

let toastSeq = 0;

export function HubProvider({ children }: { children: ReactNode }) {
  const [{ page, focusCardId }, setRoute] = useState(routeFromHash);
  const [focusRunId, setFocusRunId] = useState<string | null>(null);
  const [connection, setConnectionState] = useState(() => ({
    baseUrl: getStoredBaseUrl(), token: getStoredToken(), revision: 0,
  }));
  const { baseUrl, token, revision: connectionRevision } = connection;
  const connRef = useRef(connection);
  const isCurrentConnection = useCallback(() => connRef.current === connection, [connection]);

  const setPage = useCallback((next: PageId) => {
    setRoute({ page: next });
    const hash = `#/${next}`;
    if (window.location.hash !== hash) window.location.hash = hash;
  }, []);
  const openCard = useCallback((id: string) => {
    if (!isCurrentConnection()) return;
    setRoute({ page: "cards", focusCardId: id });
    const hash = `#/cards/${encodeURIComponent(id)}`;
    if (window.location.hash !== hash) window.location.hash = hash;
  }, [isCurrentConnection]);
  const openRun = useCallback((id: string) => {
    if (!isCurrentConnection()) return;
    setFocusRunId(id);
    setPage("monitor");
  }, [isCurrentConnection, setPage]);
  const clearFocusRun = useCallback(() => setFocusRunId(null), []);
  const [health, setHealth] = useState<Healthz | null>(null);
  const [healthSampledAt, setHealthSampledAt] = useState<number | null>(null);
  const [state, setState] = useState<HubState | null>(null);
  const [online, setOnline] = useState(true);
  const [live, setLive] = useState<LiveMode>("connecting");
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toast = useCallback((item: Omit<ToastItem, "id">) => {
    if (!isCurrentConnection()) return;
    const id = `t-${Date.now()}-${toastSeq++}`;
    const action = item.action
      ? {
          label: item.action.label,
          onClick: () => {
            item.action?.onClick();
            setToasts((prev) => prev.filter((entry) => entry.id !== id));
          },
        }
      : undefined;
    setToasts((prev) => [...prev.slice(-4), { ...item, id, action }]);
    if (item.kind === "error" || action) return;
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((entry) => entry.id !== id));
    }, 5200);
  }, [isCurrentConnection]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refresh = useCallback(async () => {
    if (!isCurrentConnection()) return;
    setRefreshing(true);
    try {
      const options = { baseUrl, token };
      const [nextHealth, nextState] = await Promise.all([
        api.healthz(options),
        api.getState(options),
      ]);
      if (!isCurrentConnection()) return;
      setHealth(nextHealth);
      setHealthSampledAt(Date.now());
      setState(nextState);
      setOnline(true);
      setLastError(null);
      setLastUpdatedAt(Date.now());
    } catch (error) {
      if (!isCurrentConnection()) return;
      const message = error instanceof ApiError ? error.message : "无法连接 Hub";
      setOnline(false);
      setLive("offline");
      setLastError(message);
    } finally {
      if (isCurrentConnection()) setRefreshing(false);
    }
  }, [baseUrl, token, isCurrentConnection]);

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    let pollTimer: ReturnType<typeof setInterval> | undefined;
    const ensurePoll = (enabled: boolean) => {
      if (enabled && !pollTimer) {
        pollTimer = setInterval(() => {
          void refresh();
        }, 5000);
      }
      if (!enabled && pollTimer) {
        clearInterval(pollTimer);
        pollTimer = undefined;
      }
    };

    const stop = connectStream({
      baseUrl,
      token,
      onEvent: () => {
        void refresh();
      },
      onStatus: (mode) => {
        if (!isCurrentConnection()) return;
        setLive(mode);
        ensurePoll(mode === "polling" || mode === "connecting");
      },
      onError: (message) => {
        if (isCurrentConnection()) setLastError(message);
      },
    });

    return () => {
      stop();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [baseUrl, token, refresh, isCurrentConnection]);

  const setConnection = useCallback((nextBase: string, nextToken: string) => {
    const baseUrl = nextBase.trim();
    const token = nextToken.trim();
    const previous = connRef.current;
    if (baseUrl === previous.baseUrl && token === previous.token) return;
    const next = { baseUrl, token, revision: previous.revision + 1 };
    persistConnection(baseUrl, token);
    connRef.current = next;
    setConnectionState(next);
    setState(null);
    setHealth(null);
    setHealthSampledAt(null);
    setLastUpdatedAt(null);
    setLastError(null);
    setLive("connecting");
    setOnline(true);
    setFocusRunId(null);
    setToasts([]);
    if (routeFromHash().focusCardId) {
      window.history.replaceState(window.history.state, "", "#/cards");
      setRoute({ page: "cards" });
    }
  }, []);

  const applyStateRules = useCallback((rules: Rule[]) => {
    if (!isCurrentConnection()) return;
    setState((prev) =>
      prev
        ? { ...prev, rules }
        : {
            config: DEFAULT_CONFIG,
            rules,
            runs: [],
            cards: [],
            workers: [],
            stats: DEFAULT_STATS,
          },
    );
  }, [isCurrentConnection]);

  const applyStateConfig = useCallback((config: AppConfig) => {
    if (!isCurrentConnection()) return;
    setState((prev) =>
      prev
        ? { ...prev, config }
        : {
            config,
            rules: [],
            runs: [],
            cards: [],
            workers: [],
            stats: DEFAULT_STATS,
          },
    );
  }, [isCurrentConnection]);

  const value = useMemo<HubContextValue>(
    () => ({
      page,
      setPage,
      focusCardId,
      openCard,
      focusRunId,
      openRun,
      clearFocusRun,
      baseUrl,
      token,
      connectionRevision,
      setConnection,
      health,
      healthSampledAt,
      state,
      config: state ? parseAppConfig(state.config) : cloneConfig(DEFAULT_CONFIG),
      rules: state?.rules ?? [],
      online,
      live,
      lastError,
      lastUpdatedAt,
      refreshing,
      refresh,
      settingsOpen,
      setSettingsOpen,
      toasts,
      toast,
      dismissToast,
      applyStateRules,
      applyStateConfig,
    }),
    [
      page,
      setPage,
      focusCardId,
      openCard,
      focusRunId,
      openRun,
      clearFocusRun,
      baseUrl,
      token,
      connectionRevision,
      setConnection,
      health,
      healthSampledAt,
      state,
      online,
      live,
      lastError,
      lastUpdatedAt,
      refreshing,
      refresh,
      settingsOpen,
      toasts,
      toast,
      dismissToast,
      applyStateRules,
      applyStateConfig,
    ],
  );

  return <HubContext.Provider value={value}>{children}</HubContext.Provider>;
}

export function useHub(): HubContextValue {
  const ctx = useContext(HubContext);
  if (!ctx) throw new Error("useHub must be used within HubProvider");
  return ctx;
}
