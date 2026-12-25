import * as Dialog from "@radix-ui/react-dialog";
import * as Switch from "@radix-ui/react-switch";
import * as Tooltip from "@radix-ui/react-tooltip";
import { Loader2, X } from "lucide-react";
import type { ReactNode } from "react";

export function Tip({
  label,
  children,
  side = "top",
}: {
  label: ReactNode;
  children: ReactNode;
  side?: "top" | "right" | "bottom" | "left";
}) {
  return (
    <Tooltip.Provider delayDuration={260}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content className="tooltip-content" side={side} sideOffset={7}>
            {label}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}

export function Badge({
  tone = "muted",
  children,
  className = "",
}: {
  tone?: "muted" | "good" | "warn" | "bad" | "accent" | "teal";
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`badge ${className}`} data-tone={tone}>
      {children}
    </span>
  );
}

export function Toggle({
  checked,
  onCheckedChange,
  disabled = false,
  id,
  label,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  label: string;
}) {
  return (
    <Switch.Root
      id={id}
      className="switch"
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={label}
    >
      <Switch.Thumb className="switch-thumb" />
    </Switch.Root>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="seg" role="group" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="seg-btn press"
          data-active={option.value === value}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Skeleton({ className = "", width }: { className?: string; width?: number | string }) {
  return <span aria-hidden="true" className={`skeleton inline-block ${className}`} style={{ width }} />;
}

export function Spinner({ size = 15, className = "" }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={`animate-spin ${className}`} aria-hidden="true" />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="mono inline-flex h-5 items-center rounded-md border border-line bg-panel2 px-1.5 text-[10px] font-medium text-muted">
      {children}
    </kbd>
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  eyebrow,
  description,
  children,
  footer,
  width,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  eyebrow?: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  width?: number | string;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-content"
          style={width ? { width } : undefined}
          tabIndex={-1}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus({ preventScroll: true });
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              {eyebrow ? <div className="eyebrow mb-1.5">{eyebrow}</div> : null}
              <Dialog.Title className="card-title !text-[19px]">{title}</Dialog.Title>
              {description ? (
                <Dialog.Description className="mt-1 text-[13px] leading-relaxed text-muted">
                  {description}
                </Dialog.Description>
              ) : null}
            </div>
            <Dialog.Close asChild>
              <button type="button" className="btn btn-ghost btn-icon" aria-label="Close dialog">
                <X size={17} />
              </button>
            </Dialog.Close>
          </div>
          <div className="mt-4">{children}</div>
          {footer ? (
            <div className="sticky bottom-0 z-10 -mx-6 -mb-6 mt-5 flex items-center justify-end gap-2 border-t border-line bg-panel px-6 py-4">
              {footer}
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  busy = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      eyebrow="Confirm"
      width={480}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-danger-solid" onClick={onConfirm} disabled={busy}>
            {busy ? <Spinner /> : null}
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="text-[13px] leading-relaxed text-muted">{body}</div>
    </Modal>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line px-6 py-10 text-center">
      <div className="mb-1 grid h-11 w-11 place-items-center rounded-xl bg-panel2 text-muted">{icon}</div>
      <div className="font-display text-[15px] font-semibold text-ink">{title}</div>
      <div className="max-w-[420px] text-[12.5px] leading-relaxed text-muted">{description}</div>
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

export function ProgressBar({ value, indeterminate = false }: { value: number | null; indeterminate?: boolean }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-panel2">
      <div
        className={`h-full rounded-full bg-accent transition-[width] duration-300 ${indeterminate ? "w-1/3 animate-pulse" : ""}`}
        style={indeterminate || value === null ? undefined : { width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}
