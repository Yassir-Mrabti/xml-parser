import { astToJson } from "./jsonSerializer.js";

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isInlineValue(value) {
  if (value === null || value === undefined || typeof value !== "object") {
    return true;
  }
  if (Array.isArray(value) && value.length === 0) return true;
  if (isPlainObject(value) && Object.keys(value).length === 0) return true;
  return false;
}

function needsQuotes(str, { isKey = false } = {}) {
  if (str === "") return true;
  // Preserve leading/trailing spaces (critical for mixed content like "Salam ")
  if (str.trim() !== str) return true;
  // Newlines, tabs, and control characters
  if (/[\x00-\x1F\x7F]/.test(str)) return true;
  // Reserved YAML scalars and document markers
  if (/^(true|false|null|yes|no|on|off|y|n|~|\.inf|[+-]\.inf|\.nan|---|\.\.\.)$/i.test(str)) {
    return true;
  }
  // Numeric patterns (int, float, scientific, hex, octal, binary)
  if (/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(str)) return true;
  if (/^0[xXoObB][0-9a-fA-F_]+$/.test(str)) return true;
  // ISO date/timestamp strings
  if (/^\d{4}-\d{2}-\d{2}([Tt ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?([Zz]|[+-]\d{2}:\d{2})?)?$/.test(str)) {
    return true;
  }
  // Leading YAML syntax indicators (@attr, #text, #content, lists, anchors, etc.)
  if (/^[-?:,[\]{}#&*!|>'"%@`]/.test(str)) return true;
  // Colon-space, trailing colon, or whitespace-hash (inline comment start)
  if (/:(\s|$)/.test(str) || /\s#/.test(str)) return true;
  if (isKey && /[[\]{},:]/.test(str)) return true;
  if (/["'\\]/.test(str)) return true;
  return false;
}

function formatString(str, options) {
  if (!needsQuotes(str, options)) return str;
  const escaped = str
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, (ch) => {
      const hex = ch.charCodeAt(0).toString(16).padStart(2, "0");
      return `\\x${hex}`;
    });
  return `"${escaped}"`;
}

function formatScalar(value) {
  if (value === null || value === undefined) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (Number.isNaN(value)) return ".nan";
    if (!Number.isFinite(value)) return value > 0 ? ".inf" : "-.inf";
    return String(value);
  }
  return formatString(String(value));
}

function formatInline(value) {
  if (Array.isArray(value) && value.length === 0) return "[]";
  if (isPlainObject(value) && Object.keys(value).length === 0) return "{}";
  return formatScalar(value);
}

function formatCommentLines(commentText) {
  return commentText
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => `#${line.startsWith(" ") || line === "" ? line : " " + line}`);
}

/**
 * Serializes any plain JS value into a YAML string.
 * Uses explicit column counts (spaces) so "- " aligns properly for any indent size.
 */
export function dataToYaml(data, { indent = 2 } = {}) {
  function serialize(value, spaces) {
    const pad = " ".repeat(spaces);

    if (isInlineValue(value)) {
      return `${pad}${formatInline(value)}`;
    }

    if (Array.isArray(value)) {
      const lines = [];
      for (const item of value) {
        if (isInlineValue(item)) {
          lines.push(`${pad}- ${formatInline(item)}`);
        } else if (Array.isArray(item)) {
          lines.push(`${pad}-`);
          lines.push(serialize(item, spaces + indent));
        } else {
          // Object item: place the first key on the same line as "- "
          const entries = Object.entries(item);
          const keyIndent = spaces + 2; // "- " is always 2 characters wide
          const keyPad = " ".repeat(keyIndent);

          entries.forEach(([key, val], idx) => {
            const k = formatString(key, { isKey: true });
            const prefix = idx === 0 ? `${pad}- ` : keyPad;
            if (isInlineValue(val)) {
              lines.push(`${prefix}${k}: ${formatInline(val)}`);
            } else {
              lines.push(`${prefix}${k}:`);
              lines.push(serialize(val, keyIndent + indent));
            }
          });
        }
      }
      return lines.join("\n");
    }

    const lines = [];
    for (const [key, val] of Object.entries(value)) {
      const k = formatString(key, { isKey: true });
      if (isInlineValue(val)) {
        lines.push(`${pad}${k}: ${formatInline(val)}`);
      } else {
        lines.push(`${pad}${k}:`);
        lines.push(serialize(val, spaces + indent));
      }
    }
    return lines.join("\n");
  }

  return serialize(data, 0);
}

/**
 * Converts a Document AST into a YAML string, preserving top-level XML comments.
 */
export function astToYaml(ast, { indent = 2, includeComments = true } = {}) {
  const data = astToJson(ast);
  const parts = [];

  if (includeComments) {
    let seenRoot = false;
    const beforeRoot = [];
    const afterRoot = [];

    for (const child of ast.children) {
      if (child.type === "Element") {
        seenRoot = true;
      } else if (child.type === "Comment") {
        const target = seenRoot ? afterRoot : beforeRoot;
        target.push(...formatCommentLines(child.value));
      }
    }

    parts.push(...beforeRoot);
    parts.push(dataToYaml(data, { indent }));
    parts.push(...afterRoot);
  } else {
    parts.push(dataToYaml(data, { indent }));
  }

  return parts.join("\n");
}