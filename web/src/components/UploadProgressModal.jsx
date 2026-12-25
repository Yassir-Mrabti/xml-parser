import { useState, useEffect, useRef } from "react";

export default function UploadProgressModal({
  open,
  fileName = "",
  progress = 0,
  status = "uploading", // "uploading" | "parsing" | "done" | "error"
  onClose,
}) {
  const [displayPct, setDisplayPct] = useState(0);
  const currentRef = useRef(0);

  useEffect(() => {
    if (!open) {
      currentRef.current = 0;
      setDisplayPct(0);
      return;
    }

    const target = Math.min(100, Math.max(0, progress));
    const startVal = currentRef.current;

    if (target <= startVal) {
      currentRef.current = target;
      setDisplayPct(target);
      return;
    }

    const duration = 220;
    const startTime = performance.now();
    let rafId;

    const tick = (now) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - (1 - t) * (1 - t);
      const next = t === 1 ? target : startVal + (target - startVal) * eased;
      currentRef.current = next;
      setDisplayPct(next);

      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [open, progress]);

  if (!open) return null;

  const rounded = Math.round(displayPct);
  const isDone = status === "done" && rounded >= 100;

  const statusLabel =
    status === "error"
      ? "Upload failed"
      : isDone
        ? "Done!"
        : status === "uploading"
          ? "Reading file..."
          : "Parsing content...";

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-sm rounded-xl border border-white/10 bg-[#14141C] p-5 shadow-2xl font-mono">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            {status === "error" ? (
              <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-[#FF5400]" />
            ) : isDone ? (
              <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-[#62E0C6]" />
            ) : (
              <span className="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-white/15 border-t-[#62E0C6] animate-spin" />
            )}
            <span className="text-xs font-semibold text-slate-100">
              {statusLabel}
            </span>
          </div>
          {status !== "error" && (
            <span className="text-xs font-semibold text-[#62E0C6] tabular-nums">
              {rounded}%
            </span>
          )}
        </div>

        {fileName && (
          <p className="text-[11px] text-slate-400 truncate mb-3" title={fileName}>
            {fileName}
          </p>
        )}

        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            style={{ width: `${displayPct}%` }}
            className={`h-full rounded-full ${
              status === "error"
                ? "bg-[#FF5400]"
                : "bg-gradient-to-r from-[#1A73FF] to-[#62E0C6]"
            }`}
          />
        </div>

        {status === "error" && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="mt-4 w-full px-3 py-1.5 rounded border border-white/15 bg-white/5 hover:bg-white/10 text-xs text-slate-200 cursor-pointer"
          >
            Close
          </button>
        )}
      </div>
    </div>
  );
}