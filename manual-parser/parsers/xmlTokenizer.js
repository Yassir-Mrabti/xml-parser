// Custom error with line/column info for the React Errors tab
import { XmlSyntaxError } from "../core/errors.js";

const NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

export function tokenize(rawInput, { keepWhitespace = false } = {}) {
  // Normalize CRLF/CR to LF so column tracking stays accurate on Windows
  const input = rawInput.replace(/\r\n?/g, "\n");
  const len = input.length;

  let pos = 0;
  let line = 1;
  let col = 1;

  const tokens = [];

  // --- Cursor helpers ---
  function peek(offset = 0) {
    return input[pos + offset];
  }

  function startsWith(str) {
    return input.startsWith(str, pos);
  }

  function advance() {
    const ch = input[pos++];
    if (ch === "\n") {
      line++;
      col = 1;
    } else {
      col++;
    }
    return ch;
  }

  function skipWhitespace() {
    while (pos < len && /\s/.test(peek())) {
      advance();
    }
  }

  function readName() {
    const ch = peek();
    if (!ch || !/^[A-Za-z_:]/.test(ch)) {
      throw new XmlSyntaxError(
        `Invalid tag or attribute name near "${ch ?? "EOF"}"`,
        line,
        col
      );
    }
    let name = advance();
    while (pos < len && /^[A-Za-z0-9_.:-]/.test(peek())) {
      name += advance();
    }
    return name;
  }

  function readEntity() {
    const startLine = line;
    const startCol = col;
    advance(); // consume '&'

    let entity = "";
    while (pos < len && peek() !== ";") {
      const ch = peek();
      if (/\s/.test(ch) || ch === "<") {
        throw new XmlSyntaxError("Entity is not terminated with ';'", startLine, startCol);
      }
      entity += advance();
    }

    if (pos >= len || entity === "") {
      throw new XmlSyntaxError("Invalid or unterminated entity", startLine, startCol);
    }

    advance(); // consume ';'

    if (Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, entity)) {
      return NAMED_ENTITIES[entity];
    }

    // Hex numeric character reference (e.g. &#x20;)
    if (/^#[xX][0-9a-fA-F]+$/.test(entity)) {
      const cp = parseInt(entity.slice(2), 16);
      if (cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)) {
        return String.fromCodePoint(cp);
      }
    } else if (/^#[0-9]+$/.test(entity)) {
      // Decimal numeric character reference (e.g. &#32;)
      const cp = parseInt(entity.slice(1), 10);
      if (cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)) {
        return String.fromCodePoint(cp);
      }
    }

    throw new XmlSyntaxError(`Unknown entity: "&${entity};"`, startLine, startCol);
  }

  function readAttributeValue() {
    const quote = peek();
    if (quote !== '"' && quote !== "'") {
      throw new XmlSyntaxError(
        `Attribute value must start with '"' or "'"`,
        line,
        col
      );
    }
    const qLine = line;
    const qCol = col;
    advance(); // consume opening quote

    let value = "";
    while (pos < len && peek() !== quote) {
      if (peek() === "<") {
        throw new XmlSyntaxError(
          "'<' is not allowed inside an attribute value; use &lt; instead",
          line,
          col
        );
      }
      value += peek() === "&" ? readEntity() : advance();
    }

    if (pos >= len) {
      throw new XmlSyntaxError("Unterminated attribute quote", qLine, qCol);
    }

    advance(); // consume closing quote
    return value;
  }

  function readAttributes(isEnd) {
    const attrs = {};
    while (pos < len) {
      const beforeSpace = pos;
      skipWhitespace();
      if (pos >= len || isEnd()) break;

      // XML requires whitespace before each attribute (e.g. <a id="1"name="x"> is invalid)
      if (pos === beforeSpace) {
        throw new XmlSyntaxError("Expected whitespace before attribute", line, col);
      }

      const attrLine = line;
      const attrCol = col;
      const attrName = readName();

      if (Object.prototype.hasOwnProperty.call(attrs, attrName)) {
        throw new XmlSyntaxError(`Duplicate attribute: "${attrName}"`, attrLine, attrCol);
      }

      skipWhitespace();
      if (peek() !== "=") {
        throw new XmlSyntaxError(
          `Expected '=' after attribute "${attrName}"`,
          line,
          col
        );
      }
      advance(); // consume '='
      skipWhitespace();
      attrs[attrName] = readAttributeValue();
    }
    return attrs;
  }

  // --- Token readers ---
  function readComment() {
    const startLine = line;
    const startCol = col;
    for (let i = 0; i < 4; i++) advance(); // consume '<!--'

    let value = "";
    while (pos < len && !startsWith("-->")) {
      // XML forbids '--' inside comment text
      if (startsWith("--")) {
        throw new XmlSyntaxError(
          "XML comments cannot contain '--' inside their content",
          line,
          col
        );
      }
      value += advance();
    }

    if (pos >= len) {
      throw new XmlSyntaxError("Comment is not closed with '-->'", startLine, startCol);
    }

    for (let i = 0; i < 3; i++) advance(); // consume '-->'
    return { type: "COMMENT", value, line: startLine, col: startCol };
  }

  function readDeclaration() {
    const startLine = line;
    const startCol = col;
    advance(); // consume '<'
    advance(); // consume '?'

    const target = readName();
    const attrs = readAttributes(() => startsWith("?>"));

    if (!startsWith("?>")) {
      throw new XmlSyntaxError("Declaration is not closed with '?>'", startLine, startCol);
    }

    advance(); // consume '?'
    advance(); // consume '>'
    return { type: "DECLARATION", target, attrs, line: startLine, col: startCol };
  }

  function readCloseTag() {
    const startLine = line;
    const startCol = col;
    advance(); // consume '<'
    advance(); // consume '/'

    const name = readName();
    skipWhitespace();

    if (peek() !== ">") {
      throw new XmlSyntaxError(
        `Closing tag </${name}> is not closed with '>'`,
        startLine,
        startCol
      );
    }
    advance(); // consume '>'
    return { type: "CLOSE_TAG", name, line: startLine, col: startCol };
  }

  function readOpenOrSelfClosingTag() {
    const startLine = line;
    const startCol = col;
    advance(); // consume '<'

    const name = readName();
    const attrs = readAttributes(() => peek() === ">" || startsWith("/>"));

    if (startsWith("/>")) {
      advance(); // consume '/'
      advance(); // consume '>'
      return { type: "SELF_CLOSING_TAG", name, attrs, line: startLine, col: startCol };
    }

    if (peek() === ">") {
      advance(); // consume '>'
      return { type: "OPEN_TAG", name, attrs, line: startLine, col: startCol };
    }

    throw new XmlSyntaxError(`Tag <${name}> is not closed`, startLine, startCol);
  }

  function readText() {
    const startLine = line;
    const startCol = col;
    let value = "";
    let hasEntity = false;

    while (pos < len && peek() !== "<") {
      if (peek() === "&") {
        hasEntity = true;
        value += readEntity();
      } else {
        value += advance();
      }
    }

    // Drop pure indentation/newlines between tags unless whitespace preservation is requested
    if (!keepWhitespace && !hasEntity && /^\s+$/.test(value)) {
      return null;
    }

    return { type: "TEXT", value, line: startLine, col: startCol };
  }

  // --- Main loop ---
  while (pos < len) {
    if (peek() === "<") {
      if (startsWith("<!--")) {
        tokens.push(readComment());
      } else if (startsWith("<?")) {
        tokens.push(readDeclaration());
      } else if (startsWith("</")) {
        tokens.push(readCloseTag());
      } else if (startsWith("<!")) {
        throw new XmlSyntaxError(
          "Constructs starting with '<!' (e.g. CDATA or DOCTYPE) are not supported yet",
          line,
          col
        );
      } else {
        tokens.push(readOpenOrSelfClosingTag());
      }
    } else {
      const token = readText();
      if (token) tokens.push(token);
    }
  }

  return tokens;
}