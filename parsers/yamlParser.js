import { YamlSyntaxError } from "../core/errors.js";
import { jsonToAst } from "./jsonParser.js";

// --- String & scalar helpers ---

function stripInlineComment(raw) {
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inDouble) {
      if (ch === "\\") {
        i++; // skip escaped character
      } else if (ch === '"') {
        inDouble = false;
      }
    } else if (inSingle) {
      if (ch === "'") {
        if (raw[i + 1] === "'") {
          i++; // escaped single quote ''
        } else {
          inSingle = false;
        }
      }
    } else {
      if (ch === '"') {
        inDouble = true;
      } else if (ch === "'") {
        inSingle = true;
      } else if (ch === "#" && (i === 0 || /\s/.test(raw[i - 1]))) {
        return raw.slice(0, i).trimEnd();
      }
    }
  }

  return raw.trimEnd();
}

function parseDoubleQuoted(str, startPos, lineNum) {
  let pos = startPos + 1; // skip opening '"'
  let value = "";

  while (pos < str.length) {
    const ch = str[pos++];
    if (ch === '"') {
      return { value, nextPos: pos };
    }
    if (ch === "\\") {
      if (pos >= str.length) {
        throw new YamlSyntaxError("Unterminated escape sequence in string", lineNum);
      }
      const esc = str[pos++];
      switch (esc) {
        case '"': value += '"'; break;
        case "\\": value += "\\"; break;
        case "/": value += "/"; break;
        case "n": value += "\n"; break;
        case "r": value += "\r"; break;
        case "t": value += "\t"; break;
        case "0": value += "\0"; break;
        case "'": value += "'"; break;
        case "x": {
          const hex = str.slice(pos, pos + 2);
          if (!/^[0-9a-fA-F]{2}$/.test(hex)) {
            throw new YamlSyntaxError(`Invalid \\x escape: "\\x${hex}"`, lineNum);
          }
          value += String.fromCharCode(parseInt(hex, 16));
          pos += 2;
          break;
        }
        case "u": {
          const hex = str.slice(pos, pos + 4);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
            throw new YamlSyntaxError(`Invalid \\u escape: "\\u${hex}"`, lineNum);
          }
          value += String.fromCharCode(parseInt(hex, 16));
          pos += 4;
          break;
        }
        default:
          throw new YamlSyntaxError(`Unknown escape sequence: "\\${esc}"`, lineNum);
      }
    } else {
      value += ch;
    }
  }

  throw new YamlSyntaxError('Unterminated double-quoted string', lineNum);
}

function parseSingleQuoted(str, startPos, lineNum) {
  let pos = startPos + 1; // skip opening "'"
  let value = "";

  while (pos < str.length) {
    const ch = str[pos++];
    if (ch === "'") {
      if (str[pos] === "'") {
        // YAML encodes a literal single quote as ''
        value += "'";
        pos++;
      } else {
        return { value, nextPos: pos };
      }
    } else {
      value += ch;
    }
  }

  throw new YamlSyntaxError("Unterminated single-quoted string", lineNum);
}

function parsePlainScalar(raw) {
  const s = raw.trim();
  if (s === "" || s === "~" || /^null$/i.test(s)) return null;
  if (/^true$/i.test(s)) return true;
  if (/^false$/i.test(s)) return false;
  if (/^\.nan$/i.test(s)) return NaN;
  if (/^[+]?\.inf$/i.test(s)) return Infinity;
  if (/^-\.inf$/i.test(s)) return -Infinity;
  if (/^0[xX][0-9a-fA-F]+$/.test(s)) return parseInt(s, 16);
  if (/^0[oO][0-7]+$/.test(s)) return parseInt(s.slice(2), 8);
  if (/^[+-]?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(s)) {
    return Number(s);
  }
  return s;
}

// --- Flow collection helpers ([...] and {...}) ---

function skipFlowWs(str, state) {
  while (state.pos < str.length && /\s/.test(str[state.pos])) {
    state.pos++;
  }
}

function parseFlowArray(str, state, lineNum) {
  state.pos++; // consume '['
  const arr = [];
  skipFlowWs(str, state);
  if (str[state.pos] === "]") {
    state.pos++;
    return arr;
  }

  while (state.pos < str.length) {
    skipFlowWs(str, state);
    arr.push(parseFlowValue(str, state, lineNum));
    skipFlowWs(str, state);
    if (str[state.pos] === "]") {
      state.pos++;
      return arr;
    }
    if (str[state.pos] === ",") {
      state.pos++;
      skipFlowWs(str, state);
      if (str[state.pos] === "]") {
        state.pos++;
        return arr;
      }
      continue;
    }
    throw new YamlSyntaxError("Expected ',' or ']' in flow sequence", lineNum);
  }

  throw new YamlSyntaxError("Unterminated flow sequence '['", lineNum);
}

function parseFlowObject(str, state, lineNum) {
  state.pos++; // consume '{'
  const obj = {};
  skipFlowWs(str, state);
  if (str[state.pos] === "}") {
    state.pos++;
    return obj;
  }

  while (state.pos < str.length) {
    skipFlowWs(str, state);
    let key;
    if (str[state.pos] === '"') {
      const parsed = parseDoubleQuoted(str, state.pos, lineNum);
      key = parsed.value;
      state.pos = parsed.nextPos;
    } else if (str[state.pos] === "'") {
      const parsed = parseSingleQuoted(str, state.pos, lineNum);
      key = parsed.value;
      state.pos = parsed.nextPos;
    } else {
      const start = state.pos;
      while (
        state.pos < str.length &&
        str[state.pos] !== ":" &&
        str[state.pos] !== "}" &&
        str[state.pos] !== ","
      ) {
        state.pos++;
      }
      key = str.slice(start, state.pos).trim();
    }

    if (!key) {
      throw new YamlSyntaxError("Empty or invalid key in flow mapping", lineNum);
    }

    skipFlowWs(str, state);
    if (str[state.pos] !== ":") {
      throw new YamlSyntaxError(`Expected ':' after key "${key}" in flow mapping`, lineNum);
    }
    state.pos++; // consume ':'
    skipFlowWs(str, state);

    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      throw new YamlSyntaxError(`Duplicate key "${key}" in flow mapping`, lineNum);
    }
    obj[key] = parseFlowValue(str, state, lineNum);

    skipFlowWs(str, state);
    if (str[state.pos] === "}") {
      state.pos++;
      return obj;
    }
    if (str[state.pos] === ",") {
      state.pos++;
      skipFlowWs(str, state);
      if (str[state.pos] === "}") {
        state.pos++;
        return obj;
      }
      continue;
    }
    throw new YamlSyntaxError("Expected ',' or '}' in flow mapping", lineNum);
  }

  throw new YamlSyntaxError("Unterminated flow mapping '{'", lineNum);
}

function parseFlowValue(str, state, lineNum) {
  skipFlowWs(str, state);
  const ch = str[state.pos];
  if (ch === undefined) {
    throw new YamlSyntaxError("Unexpected end of flow collection", lineNum);
  }
  if (ch === "[") return parseFlowArray(str, state, lineNum);
  if (ch === "{") return parseFlowObject(str, state, lineNum);
  if (ch === '"') {
    const parsed = parseDoubleQuoted(str, state.pos, lineNum);
    state.pos = parsed.nextPos;
    return parsed.value;
  }
  if (ch === "'") {
    const parsed = parseSingleQuoted(str, state.pos, lineNum);
    state.pos = parsed.nextPos;
    return parsed.value;
  }

  const start = state.pos;
  while (
    state.pos < str.length &&
    str[state.pos] !== "," &&
    str[state.pos] !== "]" &&
    str[state.pos] !== "}"
  ) {
    state.pos++;
  }
  const raw = str.slice(start, state.pos).trim();
  if (raw === "") {
    throw new YamlSyntaxError("Empty entry in flow collection", lineNum);
  }
  return parsePlainScalar(raw);
}

function parseInlineValue(raw, lineNum) {
  const s = raw.trim();
  if (s === "") return null;

  if (s[0] === "[" || s[0] === "{") {
    const state = { pos: 0 };
    const value = parseFlowValue(s, state, lineNum);
    if (s.slice(state.pos).trim() !== "") {
      throw new YamlSyntaxError(`Unexpected trailing text: "${s.slice(state.pos).trim()}"`, lineNum);
    }
    return value;
  }

  if (s[0] === '"') {
    const parsed = parseDoubleQuoted(s, 0, lineNum);
    if (s.slice(parsed.nextPos).trim() !== "") {
      throw new YamlSyntaxError(
        `Unexpected trailing text after string: "${s.slice(parsed.nextPos).trim()}"`,
        lineNum
      );
    }
    return parsed.value;
  }

  if (s[0] === "'") {
    const parsed = parseSingleQuoted(s, 0, lineNum);
    if (s.slice(parsed.nextPos).trim() !== "") {
      throw new YamlSyntaxError(
        `Unexpected trailing text after string: "${s.slice(parsed.nextPos).trim()}"`,
        lineNum
      );
    }
    return parsed.value;
  }

  return parsePlainScalar(s);
}

function parseKey(rawKey, lineNum) {
  const s = rawKey.trim();
  if (s === "") {
    throw new YamlSyntaxError("Empty mapping key", lineNum);
  }
  if (s[0] === '"') {
    const parsed = parseDoubleQuoted(s, 0, lineNum);
    if (s.slice(parsed.nextPos).trim() !== "") {
      throw new YamlSyntaxError(`Unexpected text after quoted key "${s}"`, lineNum);
    }
    return parsed.value;
  }
  if (s[0] === "'") {
    const parsed = parseSingleQuoted(s, 0, lineNum);
    if (s.slice(parsed.nextPos).trim() !== "") {
      throw new YamlSyntaxError(`Unexpected text after quoted key "${s}"`, lineNum);
    }
    return parsed.value;
  }
  return s;
}

/**
 * Splits "key: value" only when ':' is outside quotes and followed by space or EOL.
 */
function findKeyValueSplit(text, lineNum) {
  if (text[0] === "{" || text[0] === "[") return null;

  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inDouble) {
      if (ch === "\\") i++;
      else if (ch === '"') inDouble = false;
    } else if (inSingle) {
      if (ch === "'") {
        if (text[i + 1] === "'") i++;
        else inSingle = false;
      }
    } else {
      if (ch === '"') inDouble = true;
      else if (ch === "'") inSingle = true;
      else if (ch === ":" && (i === text.length - 1 || /\s/.test(text[i + 1]))) {
        const keyRaw = text.slice(0, i).trim();
        if (keyRaw === "") return null;
        return {
          key: parseKey(keyRaw, lineNum),
          valRaw: text.slice(i + 1).trimStart(),
        };
      }
    }
  }

  return null;
}

function isSequenceLine(text) {
  return text === "-" || text.startsWith("- ");
}

function preprocessLines(rawInput) {
  const normalized = rawInput.replace(/\r\n?/g, "\n");
  const rawLines = normalized.split("\n");
  const lines = [];
  let started = false;

  for (let i = 0; i < rawLines.length; i++) {
    const lineNum = i + 1;
    const rawLine = rawLines[i];

    // Check leading whitespace for forbidden tab indentation
    const leadingMatch = rawLine.match(/^[ \t]*/);
    const leading = leadingMatch ? leadingMatch[0] : "";
    if (leading.includes("\t")) {
      throw new YamlSyntaxError("Tab characters are not allowed for YAML indentation", lineNum);
    }

    const stripped = stripInlineComment(rawLine.slice(leading.length));
    if (stripped === "") continue;

    if (leading.length === 0 && stripped === "---") {
      if (started) {
        throw new YamlSyntaxError("Multi-document YAML ('---') is not supported", lineNum);
      }
      continue;
    }
    if (leading.length === 0 && stripped === "...") {
      break;
    }

    started = true;
    lines.push({
      indent: leading.length,
      text: stripped,
      lineNum,
    });
  }

  return lines;
}

/**
 * Parses a YAML string into a plain JS value (object, array, or scalar).
 * Returns null if the YAML document is empty or contains only comments.
 */
export function parseYaml(rawInput) {
  if (typeof rawInput !== "string") {
    throw new YamlSyntaxError("YAML input must be a string", 1);
  }

  const lines = preprocessLines(rawInput);
  if (lines.length === 0) return null;

  let index = 0;

  function parseSequence(seqIndent) {
    const items = [];

    while (index < lines.length) {
      const line = lines[index];
      if (line.indent < seqIndent) break;
      if (line.indent > seqIndent) {
        throw new YamlSyntaxError("Unexpected indentation in sequence", line.lineNum);
      }
      if (!isSequenceLine(line.text)) break;

      index++;
      const afterDash = line.text.slice(1);
      const leadingSpaces = afterDash.length - afterDash.trimStart().length;
      const rest = afterDash.trimStart();

      if (rest === "") {
        if (index < lines.length && lines[index].indent > seqIndent) {
          items.push(parseNode(lines[index].indent));
        } else {
          items.push(null);
        }
      } else {
        // Place the inline content back at its exact column so nested mappings/sequences align
        const contentIndent = line.indent + 1 + leadingSpaces;
        lines.splice(index, 0, {
          indent: contentIndent,
          text: rest,
          lineNum: line.lineNum,
        });
        items.push(parseNode(contentIndent));
      }
    }

    return items;
  }

  function parseMapping(mapIndent) {
    const obj = {};

    while (index < lines.length) {
      const line = lines[index];
      if (line.indent < mapIndent) break;
      if (line.indent > mapIndent) {
        throw new YamlSyntaxError("Unexpected indentation in mapping", line.lineNum);
      }
      if (isSequenceLine(line.text)) break;

      const pair = findKeyValueSplit(line.text, line.lineNum);
      if (!pair) {
        throw new YamlSyntaxError(`Expected "key: value" mapping entry near "${line.text}"`, line.lineNum);
      }

      if (Object.prototype.hasOwnProperty.call(obj, pair.key)) {
        throw new YamlSyntaxError(`Duplicate mapping key: "${pair.key}"`, line.lineNum);
      }

      index++;

      if (pair.valRaw !== "") {
        obj[pair.key] = parseInlineValue(pair.valRaw, line.lineNum);
      } else if (index < lines.length) {
        const next = lines[index];
        // Allow both indented children and zero-indented sequences directly under a key
        if (
          next.indent > mapIndent ||
          (next.indent === mapIndent && isSequenceLine(next.text))
        ) {
          obj[pair.key] = parseNode(next.indent);
        } else {
          obj[pair.key] = null;
        }
      } else {
        obj[pair.key] = null;
      }
    }

    return obj;
  }

  function parseNode(expectedIndent) {
    const line = lines[index];
    if (isSequenceLine(line.text)) {
      return parseSequence(expectedIndent);
    }
    if (findKeyValueSplit(line.text, line.lineNum)) {
      return parseMapping(expectedIndent);
    }
    index++;
    return parseInlineValue(line.text, line.lineNum);
  }

  const result = parseNode(lines[0].indent);

  if (index < lines.length) {
    throw new YamlSyntaxError(
      `Unexpected content or indentation near "${lines[index].text}"`,
      lines[index].lineNum
    );
  }

  return result;
}

/**
 * Parses a YAML string directly into a Document AST by reusing jsonToAst.
 */
export function yamlToAst(rawInput, options) {
  const data = parseYaml(rawInput);
  if (data === null) {
    throw new YamlSyntaxError("YAML document is empty: missing root content", 1);
  }
  return jsonToAst(data, options);
}