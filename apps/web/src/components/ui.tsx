import { Children, cloneElement, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useHub, type ToastItem } from "../context";

export function StatusChip({ status }: { status: string }) {
  return (
    <span className={`status-chip ${status.toLowerCase()}`}>
      <span className="chip-dot" />
      {statusLabelSafe(status)}
    </span>
  );
}

function statusLabelSafe(status: string): string {
  const map: Record<string, string> = {
    open: "待处理",
    awaiting_answer: "等待你答复",
    decided: "已决策",
    done: "已完成",
    closed: "已关闭",
    queued: "排队中",
    claimed: "已领取",
    pending: "待执行",
    running: "运行中",
    started: "已启动",
    active: "进行中",
    in_progress: "进行中",
    nothing: "无操作",
    failed: "失败",
    cancelled: "已取消",
    canceled: "已取消",
    unknown: "未知",
    ask: "征求决策",
    notice: "通知",
    ok: "正常",
    enabled: "启用",
    paused: "已暂停",
    disabled: "停用",
  };
  return map[status] ?? status;
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
  ariaLabel,
  help,
  helpLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
  ariaLabel?: string;
  help?: ReactNode;
  helpLabel?: string;
}) {
  const control = (
    <label className={`toggle${checked ? " on" : ""}${disabled ? " disabled" : ""}`}>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        aria-checked={checked}
        aria-label={ariaLabel ?? label}
      />
      <span className="toggle-track" aria-hidden="true">
        <span className="toggle-thumb" />
      </span>
      {label ? <span className="toggle-label">{label}</span> : null}
    </label>
  );
  if (!help) return control;
  return (
    <span className="toggle-with-help">
      {control}
      <HelpTip label={helpLabel ?? ariaLabel ?? label ?? "这项设置"}>{help}</HelpTip>
    </span>
  );
}

export function SaveBar({
  dirty,
  onReset,
  onSave,
  saving,
  saveLabel = "保存",
}: {
  dirty: boolean;
  onReset: () => void;
  onSave: () => void;
  saving?: boolean;
  saveLabel?: string;
}) {
  if (!dirty) return null;
  return (
    <div className="save-bar" role="status">
      <div className="save-bar-msg">
        <span className="dirty-dot" />
        有未保存的更改
      </div>
      <div className="save-bar-actions">
        <button className="btn" type="button" onClick={onReset} disabled={saving}>
          重置
        </button>
        <button className="btn primary" type="button" disabled={saving} onClick={onSave}>
          {saving ? "保存中…" : saveLabel}
        </button>
      </div>
    </div>
  );
}

const activeModals: HTMLDivElement[] = [];

function topVisibleModal(): HTMLDivElement | undefined {
  for (let index = activeModals.length - 1; index >= 0; index--) {
    const dialog = activeModals[index];
    if (!dialog.closest("[hidden], [inert]") && dialog.getClientRects().length > 0) return dialog;
  }
}

export function Modal({
  title,
  children,
  onClose,
  wide,
  drawer,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  drawer?: boolean;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusable = () => [...dialog.querySelectorAll<HTMLElement>(
      "button, a[href], input, select, textarea, details > summary:first-of-type, [tabindex]",
    )].filter((node) =>
      !node.matches(":disabled") &&
      !node.closest("[inert]") &&
      (!node.hasAttribute("tabindex") || node.tabIndex >= 0) &&
      node.getClientRects().length > 0 &&
      getComputedStyle(node).visibility === "visible",
    );
    activeModals.push(dialog);
    (focusable()[0] ?? dialog).focus();
    const onKey = (event: KeyboardEvent) => {
      if (topVisibleModal() !== dialog || event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const nodes = focusable();
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (!nodes.some((node) => node === document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const index = activeModals.indexOf(dialog);
      const visible = topVisibleModal();
      const hasNewerModal = visible && activeModals.indexOf(visible) > index;
      activeModals.splice(index, 1);
      const top = topVisibleModal();
      if (!hasNewerModal && previous?.isConnected && (!top || top.contains(previous))) previous.focus();
    };
  }, []);

  return (
    <div className={`overlay${drawer ? " right" : ""}`} onClick={onClose} role="presentation">
      <div
        ref={dialogRef}
        className={drawer ? "drawer" : "modal"}
        style={wide && !drawer ? { width: "min(720px, 100%)" } : undefined}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <header>
          <h3>{title}</h3>
          <button className="btn icon sm ghost" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onConfirm,
  onClose,
  danger = true,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  danger?: boolean;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p style={{ marginTop: 0 }}>{body}</p>
      <div className="toolbar" style={{ justifyContent: "flex-end", marginBottom: 0 }}>
        <button className="btn" type="button" onClick={onClose}>
          返回
        </button>
        <button className={`btn ${danger ? "danger" : "primary"}`} type="button" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useHub();
  if (toasts.length === 0) return null;
  return (
    <div className="toasts">
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} onClose={() => dismissToast(toast.id)} />
      ))}
    </div>
  );
}

function ToastCard({ toast, onClose }: { toast: ToastItem; onClose: () => void }) {
  return (
    <div className={`toast ${toast.kind}`} role={toast.kind === "error" ? "alert" : "status"}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <div>
          <div className="title">{toast.title}</div>
          {toast.detail ? <div className="detail">{toast.detail}</div> : null}
          {toast.action ? (
            <button className="btn sm" type="button" style={{ marginTop: 8 }} onClick={toast.action.onClick}>
              {toast.action.label}
            </button>
          ) : null}
        </div>
        <button className="btn icon sm ghost" onClick={onClose} aria-label="关闭通知">
          <X size={14} />
        </button>
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Field({
  label,
  hint,
  error,
  help,
  helpWide,
  children,
  className,
}: {
  label: string;
  hint?: string;
  error?: string;
  help?: ReactNode;
  helpWide?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const generatedId = useId();
  const errorId = error ? `${generatedId}-error` : undefined;
  const bound = bindFieldControl(children, generatedId, errorId);
  return (
    <div className={`field ${className ?? ""}`.trim()}>
      <div className="field-label">
        <label htmlFor={generatedId}>{label}</label>
        {help ? (
          <HelpTip label={label} wide={helpWide}>
            {help}
          </HelpTip>
        ) : null}
      </div>
      {bound}
      {error ? <div id={errorId} className="hint field-error">{error}</div> : null}
      {hint ? <div className="hint">{hint}</div> : null}
    </div>
  );
}

function bindFieldControl(children: ReactNode, id: string, errorId?: string): ReactNode {
  let bound = false;
  return Children.map(children, (child) => {
    if (bound || !isValidElement(child)) return child;
    const type = child.type;
    if (type !== "input" && type !== "select" && type !== "textarea") return child;
    bound = true;
    type ControlProps = { id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string };
    const control = child as ReactElement<ControlProps>;
    const props: ControlProps = { id: control.props.id ?? id };
    if (errorId) {
      props["aria-invalid"] = true;
      props["aria-describedby"] = [control.props["aria-describedby"], errorId].filter(Boolean).join(" ");
    }
    return cloneElement(control, props);
  });
}

export function HelpTip({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const title = `${label}的说明`;

  useLayoutEffect(() => {
    if (!open) return;
    const pop = popRef.current;
    const button = buttonRef.current;
    if (!pop || !button) return;
    const place = () => {
      const rect = button.getBoundingClientRect();
      const margin = 8;
      const width = pop.offsetWidth;
      const height = pop.offsetHeight;
      let top = rect.bottom + 8;
      let left = rect.left;
      if (left + width > window.innerWidth - margin) {
        left = Math.max(margin, window.innerWidth - margin - width);
      }
      if (top + height > window.innerHeight - margin) {
        const above = rect.top - height - 8;
        top = above >= margin ? above : Math.max(margin, window.innerHeight - margin - height);
      }
      pop.style.top = `${top}px`;
      pop.style.left = `${left}px`;
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, wide]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        buttonRef.current?.focus();
        return;
      }
      if (event.key === "Tab") setOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (buttonRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="help-btn"
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="dialog"
        aria-label={title}
        onClick={() => setOpen((value) => !value)}
      >
        ?
      </button>
      {open
        ? createPortal(
            <div
              ref={popRef}
              id={panelId}
              className={`help-popover${wide ? " wide" : ""}`}
              role="dialog"
              aria-modal="false"
              aria-label={title}
            >
              {children}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
