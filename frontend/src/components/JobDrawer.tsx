import { CheckCircle2, CircleAlert, DownloadCloud, X } from "lucide-react";
import type { JobSnapshot } from "../api";
import { ProgressBar, Spinner } from "./ui";

export function JobDrawer({
  job,
  onClose,
  onClear,
  onViewLibrary,
}: {
  job: JobSnapshot | null;
  onClose: () => void;
  onClear: () => void;
  onViewLibrary: () => void;
}) {
  if (!job) return null;
  const running = job.state === "running" || job.state === "queued";
  const done = job.state === "done";
  const failed = job.state === "error";
  const isLibraryJob = ["workshop_download", "workshop_import", "update_items"].includes(job.kind);
  const label =
    job.kind === "t7patch_install"
      ? "T7Patch"
      : job.kind === "t7x_install"
        ? "T7X client"
        : job.kind === "update_items"
          ? "Update"
          : "Workshop";

  return (
    <>
      <div className="fixed inset-0 z-[65]" onMouseDown={onClose} aria-hidden="true" />
      <aside className="job-drawer" role="dialog" aria-label={`${label} job`} onMouseDown={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 pb-4 pt-5">
          <div className="min-w-0">
            <div className="eyebrow mb-1 flex items-center gap-2">
              <DownloadCloud size={12} className="text-accent" />
              {label} job
            </div>
            <div className="card-title truncate !text-[17px]">{job.title}</div>
            <div className="mt-1 flex items-center gap-1.5 text-[12px] text-muted">
              {running ? (
                <>
                  <Spinner size={13} /> {job.message || "Working"}
                </>
              ) : done ? (
                <>
                  <CheckCircle2 size={14} className="text-good" /> Finished
                </>
              ) : (
                <>
                  <CircleAlert size={14} className="text-bad" /> {job.error || "Failed"}
                </>
              )}
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close job panel">
            <X size={17} />
          </button>
        </div>

        <div className="px-5 pt-4">
          <ProgressBar value={job.progress} indeterminate={running && job.progress === null} />
        </div>

        <div className="min-h-0 flex-1 px-5 py-4">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="eyebrow">Log</span>
            <span className="font-mono text-[10px] text-dim">{job.logs.length} lines</span>
          </div>
          <pre className="log-view">
            {job.logs.length ? job.logs.join("\n") : running ? "Waiting for output..." : "No output was recorded."}
          </pre>
        </div>

        {!running ? (
          <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-4">
            {isLibraryJob && done ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  onViewLibrary();
                  onClose();
                }}
              >
                View in Library
              </button>
            ) : null}
            <button type="button" className="btn btn-primary btn-sm" onClick={onClear}>
              Dismiss
            </button>
          </div>
        ) : (
          <div className="border-t border-line px-5 py-3 text-[11px] text-dim">
            You can close this panel; the job keeps running in the background.
          </div>
        )}
      </aside>
    </>
  );
}
