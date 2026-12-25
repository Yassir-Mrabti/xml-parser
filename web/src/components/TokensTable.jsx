import { useState, useMemo, useRef } from "react";

const BADGE_COLORS = {
  DECLARATION: "bg-[#8E2D8B]/30 text-[#F4A9EF] border-[#B859B5]/60",
  COMMENT: "bg-white/10 text-slate-300 border-white/20",
  OPEN_TAG: "bg-[#1A73FF]/25 text-[#8AB8FF] border-[#1A73FF]/60",
  SELF_CLOSING_TAG: "bg-[#62E0C6]/20 text-[#7EF0D8] border-[#62E0C6]/50",
  CLOSE_TAG: "bg-[#C6FF00]/20 text-[#D8FF52] border-[#C6FF00]/50",
  TEXT: "bg-[#FF5400]/20 text-[#FFA070] border-[#FF5400]/50",
};

const PER_PAGE = 100;

function matchesToken(tok, q) {
  if (tok.type && String(tok.type).toLowerCase().includes(q)) return true;
  if (tok.name && String(tok.name).toLowerCase().includes(q)) return true;
  if (tok.target && String(tok.target).toLowerCase().includes(q)) return true;
  if (tok.value !== undefined && String(tok.value).toLowerCase().includes(q)) return true;
  if (tok.line !== undefined && `${tok.line}:${tok.col}`.includes(q)) return true;
  if (tok.attrs) {
    for (const [k, v] of Object.entries(tok.attrs)) {
      if (k.toLowerCase().includes(q) || String(v).toLowerCase().includes(q)) {
        return true;
      }
    }
  }
  return false;
}

export default function TokensTable({ tokens }) {
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState("");
  const scrollRef = useRef(null);

  const filtered = useMemo(() => {
    if (!tokens || tokens.length === 0) return [];
    const q = query.trim().toLowerCase();
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (!q || matchesToken(tok, q)) {
        out.push({ tok, num: i + 1 });
      }
    }
    return out;
  }, [tokens, query]);

  if (!tokens || tokens.length === 0) {
    return (
      <div className="p-6 text-sm text-slate-400">
        No XML tokens for this run (tokens are produced when parsing XML input).
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const currentPage = Math.min(page, totalPages - 1);
  const start = currentPage * PER_PAGE;
  const shown = filtered.slice(start, start + PER_PAGE);
  const trimmedQuery = query.trim();

  const goToPage = (nextPage) => {
    setPage(nextPage);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  const handleSearch = (value) => {
    setQuery(value);
    setPage(0);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Search bar */}
      <div className="shrink-0 flex items-center gap-2 px-3.5 py-2 border-b border-white/10 bg-[#14141C]">
        <div className="relative flex-1 min-w-0">
          <input
            type="text"
            value={query}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="Filter by type, tag, attr, value, or line:col..."
            className="w-full px-2.5 py-1 pr-7 rounded border border-white/10 bg-white/5 text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:border-[#1A73FF]/60 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => handleSearch("")}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 px-1 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              ×
            </button>
          )}
        </div>
        <span className="shrink-0 text-[11px] font-mono text-slate-400">
          {trimmedQuery ? `${filtered.length} / ${tokens.length}` : `${tokens.length} tokens`}
        </span>
      </div>

      {/* Scrollable table */}
      <div ref={scrollRef} className="dark-scroll overflow-auto flex-1 min-h-0">
        <table className="w-full text-left text-xs font-mono border-collapse">
          <thead className="sticky top-0 z-10 bg-[#14141C] text-slate-300 uppercase tracking-wider text-[10px]">
            <tr>
              <th className="px-3.5 py-2.5 border-b border-white/10">#</th>
              <th className="px-3.5 py-2.5 border-b border-white/10">Type</th>
              <th className="px-3.5 py-2.5 border-b border-white/10">Name / Target</th>
              <th className="px-3.5 py-2.5 border-b border-white/10">Attributes / Value</th>
              <th className="px-3.5 py-2.5 border-b border-white/10 text-right">Ln:Col</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3.5 py-6 text-center text-slate-400">
                  No tokens matching &quot;{trimmedQuery}&quot;.
                </td>
              </tr>
            ) : (
              shown.map(({ tok, num }) => {
                const badge =
                  BADGE_COLORS[tok.type] || "bg-white/10 text-slate-200 border-white/20";
                const attrs = tok.attrs ? Object.entries(tok.attrs) : [];

                return (
                  <tr
                    key={`${tok.type}-${tok.line}-${tok.col}-${num}`}
                    className="border-b border-white/5 hover:bg-white/5 transition-colors"
                  >
                    <td className="px-3.5 py-2 text-slate-500">{num}</td>
                    <td className="px-3.5 py-2 whitespace-nowrap">
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[10px] font-semibold tracking-wide ${badge}`}
                      >
                        {tok.type}
                      </span>
                    </td>
                    <td className="px-3.5 py-2 text-[#8AB8FF] font-medium">
                      {tok.name || tok.target || "-"}
                    </td>
                    <td className="px-3.5 py-2 text-slate-200 break-all">
                      {tok.value !== undefined && (
                        <span className="text-[#62E0C6]">{JSON.stringify(tok.value)}</span>
                      )}
                      {attrs.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {attrs.map(([k, v]) => (
                            <span
                              key={k}
                              className="px-2 py-0.5 rounded-full bg-white/5 border border-white/15 text-[#FFB085]"
                            >
                              @{k}={JSON.stringify(v)}
                            </span>
                          ))}
                        </div>
                      )}
                      {tok.value === undefined && attrs.length === 0 && (
                        <span className="text-slate-600">-</span>
                      )}
                    </td>
                    <td className="px-3.5 py-2 text-slate-400 whitespace-nowrap text-right">
                      {tok.line}:{tok.col}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination footer */}
      {totalPages > 1 && (
        <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2 border-t border-white/10 bg-[#14141C] text-xs font-mono text-slate-300">
          <span className="text-slate-400">
            {start + 1}–{start + shown.length} / {filtered.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage === 0}
              onClick={() => goToPage(currentPage - 1)}
              className="px-2.5 py-1 rounded border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Prev
            </button>
            <span>
              {currentPage + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages - 1}
              onClick={() => goToPage(currentPage + 1)}
              className="px-2.5 py-1 rounded border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}