import { useState } from "react";

const CHILD_BATCH = 50;

export default function AstNode({ node, depth = 0 }) {
  const [open, setOpen] = useState(depth < 1);
  const [limit, setLimit] = useState(CHILD_BATCH);

  if (!node) return null;

  const hasChildren = Array.isArray(node.children) && node.children.length > 0;
  const attrs = node.attributes ? Object.entries(node.attributes) : [];
  const loc =
    node.line !== undefined && node.col !== undefined
      ? `Ln ${node.line}, Col ${node.col}`
      : null;

  if (node.type === "Text") {
    return (
      <div className="pl-4 py-0.5 text-xs font-mono flex items-baseline gap-2">
        <span className="px-1.5 py-0.5 rounded bg-emerald-900/60 text-emerald-300 border border-emerald-700/60 text-[10px]">
          Text
        </span>
        <span className="text-emerald-200 break-all">{JSON.stringify(node.value)}</span>
        {loc && <span className="text-slate-500 text-[10px]">{loc}</span>}
      </div>
    );
  }

  if (node.type === "Comment") {
    return (
      <div className="pl-4 py-0.5 text-xs font-mono flex items-baseline gap-2">
        <span className="px-1.5 py-0.5 rounded bg-slate-700 text-slate-300 text-[10px]">
          Comment
        </span>
        <span className="text-slate-400 italic break-all">&lt;!--{node.value}--&gt;</span>
        {loc && <span className="text-slate-500 text-[10px]">{loc}</span>}
      </div>
    );
  }

  if (node.type === "Declaration") {
    return (
      <div className="pl-4 py-0.5 text-xs font-mono flex flex-wrap items-baseline gap-2">
        <span className="px-1.5 py-0.5 rounded bg-purple-900/70 text-purple-300 border border-purple-700/60 text-[10px]">
          Declaration
        </span>
        <span className="text-purple-200">?{node.target}</span>
        {attrs.map(([k, v]) => (
          <span key={k} className="text-amber-300">
            @{k}={JSON.stringify(v)}
          </span>
        ))}
        {loc && <span className="text-slate-500 text-[10px]">{loc}</span>}
      </div>
    );
  }

  // Document or Element node
  const isDoc = node.type === "Document";
  const label = isDoc ? "Document" : `<${node.tag}>`;
  const visibleChildren = hasChildren ? node.children.slice(0, limit) : [];
  const remaining = hasChildren ? node.children.length - visibleChildren.length : 0;

  return (
    <div className={depth === 0 ? "" : "pl-4 border-l border-slate-700/70 ml-2"}>
      <button
        type="button"
        onClick={() => hasChildren && setOpen((prev) => !prev)}
        className={`w-full text-left py-1 text-xs font-mono flex flex-wrap items-center gap-2 rounded px-1 ${
          hasChildren ? "hover:bg-slate-800/80 cursor-pointer" : "cursor-default"
        }`}
      >
        <span className="w-3 text-slate-400 select-none">
          {hasChildren ? (open ? "▾" : "▸") : "·"}
        </span>
        <span
          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
            isDoc
              ? "bg-indigo-900/80 text-indigo-200 border border-indigo-700"
              : "bg-sky-900/70 text-sky-300 border border-sky-700/60"
          }`}
        >
          {node.type}
        </span>
        <span className="text-slate-100 font-semibold">{label}</span>
        {attrs.map(([k, v]) => (
          <span key={k} className="text-amber-300">
            @{k}={JSON.stringify(v)}
          </span>
        ))}
        {hasChildren && (
          <span className="text-slate-500 text-[10px]">
            ({node.children.length} {node.children.length === 1 ? "child" : "children"})
          </span>
        )}
        {loc && <span className="text-slate-500 text-[10px] ml-auto">{loc}</span>}
      </button>

      {hasChildren && open && (
        <div className="mt-0.5">
          {visibleChildren.map((child, idx) => (
            <AstNode key={`${child.type}-${idx}`} node={child} depth={depth + 1} />
          ))}
          {remaining > 0 && (
            <button
              type="button"
              onClick={() => setLimit((prev) => prev + CHILD_BATCH)}
              className="ml-4 my-1 px-2 py-0.5 rounded border border-slate-700/70 bg-slate-800/80 hover:bg-slate-700/80 text-[11px] font-mono text-sky-300 cursor-pointer"
            >
              Show {Math.min(CHILD_BATCH, remaining)} more ({remaining} left)
            </button>
          )}
        </div>
      )}
    </div>
  );
}