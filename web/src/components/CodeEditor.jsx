import { useRef } from "react";

export default function CodeEditor({
  value,
  onChange,
  placeholder,
  errorLines = [],
  heightClass = "h-[500px]",
}) {
  const gutterRef = useRef(null);
  const errorSet = new Set(errorLines);
  const lineCount = Math.max(1, value.split("\n").length);

  function handleScroll(e) {
    if (gutterRef.current) {
      gutterRef.current.scrollTop = e.target.scrollTop;
    }
  }

  return (
    <div className={`relative flex bg-white overflow-hidden ${heightClass}`}>
      {/* Synced line-number gutter */}
      <div
        ref={gutterRef}
        aria-hidden="true"
        className="w-12 shrink-0 select-none overflow-hidden bg-[#F5F6FA] border-r-2 border-[#0B0B0F]/10 py-4 px-1.5 text-right text-[12px] leading-6 font-mono text-[#7C8294]"
      >
        {Array.from({ length: lineCount }, (_, idx) => {
          const lineNum = idx + 1;
          const isErr = errorSet.has(lineNum);
          return (
            <div
              key={lineNum}
              className={`pr-1 rounded-md transition-colors ${
                isErr ? "bg-[#FF5400] text-white font-bold" : ""
              }`}
            >
              {lineNum}
            </div>
          );
        })}
      </div>

      {/* Main editor */}
      <textarea
        value={value}
        onChange={onChange}
        onScroll={handleScroll}
        spellCheck={false}
        wrap="off"
        placeholder={placeholder}
        className="light-scroll flex-1 min-w-0 p-4 text-[12.5px] leading-6 font-mono bg-white text-[#0B0B0F] placeholder:text-[#9AA1B2] focus:outline-none resize-none whitespace-pre overflow-auto"
      />
    </div>
  );
}