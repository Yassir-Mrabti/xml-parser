const BADGE_COLORS = {
  DECLARATION: "bg-[#8E2D8B]/30 text-[#F4A9EF] border-[#B859B5]/60",
  COMMENT: "bg-white/10 text-slate-300 border-white/20",
  OPEN_TAG: "bg-[#1A73FF]/25 text-[#8AB8FF] border-[#1A73FF]/60",
  SELF_CLOSING_TAG: "bg-[#62E0C6]/20 text-[#7EF0D8] border-[#62E0C6]/50",
  CLOSE_TAG: "bg-[#C6FF00]/20 text-[#D8FF52] border-[#C6FF00]/50",
  TEXT: "bg-[#FF5400]/20 text-[#FFA070] border-[#FF5400]/50",
};

export default function TokensTable({ tokens }) {
  if (!tokens || tokens.length === 0) {
    return (
      <div className="p-6 text-sm text-slate-400">
        No XML tokens for this run (tokens are produced when parsing XML input).
      </div>
    );
  }

  return (
    <div className="dark-scroll overflow-auto h-full">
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
          {tokens.map((tok, i) => {
            const badge =
              BADGE_COLORS[tok.type] || "bg-white/10 text-slate-200 border-white/20";
            const attrs = tok.attrs ? Object.entries(tok.attrs) : [];

            return (
              <tr
                key={`${tok.type}-${tok.line}-${tok.col}-${i}`}
                className="border-b border-white/5 hover:bg-white/5 transition-colors"
              >
                <td className="px-3.5 py-2 text-slate-500">{i + 1}</td>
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
          })}
        </tbody>
      </table>
    </div>
  );
}