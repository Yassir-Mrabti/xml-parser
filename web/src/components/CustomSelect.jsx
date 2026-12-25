import { useState, useRef, useEffect } from "react";

export default function CustomSelect({ value, options, onChange, ariaLabel }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const current = options.find((opt) => opt.value === value) || options[0];

  useEffect(() => {
    if (!open) return;

    function handleOutside(e) {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    }

    function handleKey(e) {
      if (e.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex items-center gap-2 pl-3 pr-2.5 py-1 rounded-full border-2 font-mono text-xs font-bold transition ${
          open
            ? "bg-white border-[#0B0B0F] text-[#0B0B0F] shadow-[2px_2px_0_#1A73FF]"
            : "bg-[#F5F6FA] border-[#0B0B0F]/25 text-[#0B0B0F] hover:bg-white hover:border-[#0B0B0F]"
        }`}
      >
        <span>{current?.label}</span>
        <svg
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden="true"
          className={`w-3.5 h-3.5 transition-transform duration-150 ${
            open ? "rotate-180 text-[#1A73FF]" : "text-[#0B0B0F]/70"
          }`}
        >
          <path
            d="M5 7.5L10 12.5L15 7.5"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && (
        <ul
          role="listbox"
          className="absolute left-0 sm:left-auto sm:right-0 top-full mt-2 z-30 min-w-[140px] bg-white border-2 border-[#0B0B0F] rounded-2xl p-1.5 shadow-[4px_4px_0_#1A73FF] space-y-1"
        >
          {options.map((opt) => {
            const selected = opt.value === value;
            return (
              <li key={opt.value} role="option" aria-selected={selected}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition ${
                    selected
                      ? "bg-[#0B0B0F] text-[#C6FF00]"
                      : "text-[#0B0B0F] hover:bg-[#ECEEF4]"
                  }`}
                >
                  <span>{opt.label}</span>
                  {opt.hint ? (
                    <span
                      className={`text-[10px] font-sans font-bold ${
                        selected ? "text-white/75" : "text-[#666C7E]"
                      }`}
                    >
                      {opt.hint}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}