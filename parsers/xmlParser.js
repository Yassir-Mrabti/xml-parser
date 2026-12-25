import { tokenize } from "./xmlTokenizer.js";
import { XmlSyntaxError } from "../core/errors.js";

/**
 * Builds an AST from XML tokens using a LIFO stack
 * and enforces XML well-formedness rules.
 */
export function parseTokens(tokens) {
  const ast = {
    type: "Document",
    children: [],
  };

  // Tracks currently open Element nodes (top of stack = current parent)
  const stack = [ast];

  let rootCount = 0;
  let hasXmlDeclaration = false;
  let hasContentBefore = false;

  for (const token of tokens) {
    const parent = stack[stack.length - 1];

    switch (token.type) {
      case "DECLARATION": {
        if (token.target.toLowerCase() === "xml") {
          if (token.target !== "xml") {
            throw new XmlSyntaxError(
              `XML declaration target must be lowercase "xml", found "${token.target}"`,
              token.line,
              token.col
            );
          }
          if (hasXmlDeclaration) {
            throw new XmlSyntaxError("Duplicate XML declaration", token.line, token.col);
          }
          if (hasContentBefore || rootCount > 0 || parent.type !== "Document") {
            throw new XmlSyntaxError(
              "XML declaration <?xml ...?> must appear at the start of the document",
              token.line,
              token.col
            );
          }
          hasXmlDeclaration = true;
        }

        parent.children.push({
          type: "Declaration",
          target: token.target,
          attributes: token.attrs,
          line: token.line,
          col: token.col,
        });
        hasContentBefore = true;
        break;
      }

      case "COMMENT": {
        parent.children.push({
          type: "Comment",
          value: token.value,
          line: token.line,
          col: token.col,
        });
        hasContentBefore = true;
        break;
      }

      case "OPEN_TAG":
      case "SELF_CLOSING_TAG": {
        if (parent.type === "Document") {
          if (rootCount >= 1) {
            throw new XmlSyntaxError(
              `Multiple root elements found: <${token.name}> is outside the root element`,
              token.line,
              token.col
            );
          }
          rootCount++;
        }

        const node = {
          type: "Element",
          tag: token.name,
          attributes: token.attrs,
          children: [],
          line: token.line,
          col: token.col,
        };

        // Attach to AST
        parent.children.push(node);
        hasContentBefore = true;

        // Only open tags go on the stack; self-closing tags are already closed
        if (token.type === "OPEN_TAG") {
          stack.push(node);
        }
        break;
      }

      case "CLOSE_TAG": {
        if (parent.type !== "Element") {
          throw new XmlSyntaxError(
            `Unexpected closing tag </${token.name}> with no matching opening tag`,
            token.line,
            token.col
          );
        }

        if (parent.tag !== token.name) {
          throw new XmlSyntaxError(
            `Mismatched closing tag: expected </${parent.tag}> (opened at Ln ${parent.line}, Col ${parent.col}), found </${token.name}>`,
            token.line,
            token.col
          );
        }

        // Remove from open-tag stack; the node remains attached inside the AST
        stack.pop();
        break;
      }

      case "TEXT": {
        if (parent.type === "Document") {
          // Ignore whitespace-only text in the document prolog/epilog
          if (token.value.trim() === "") {
            break;
          }
          throw new XmlSyntaxError(
            "Unexpected text outside the root element",
            token.line,
            token.col
          );
        }

        parent.children.push({
          type: "Text",
          value: token.value,
          line: token.line,
          col: token.col,
        });
        hasContentBefore = true;
        break;
      }

      default:
        throw new XmlSyntaxError(
          `Unknown token type: "${token.type}"`,
          token.line ?? 1,
          token.col ?? 1
        );
    }
  }

  // EOF check 1: every opened tag must be closed
  if (stack.length > 1) {
    const unclosed = stack[stack.length - 1];
    throw new XmlSyntaxError(
      `Unclosed tag <${unclosed.tag}>`,
      unclosed.line,
      unclosed.col
    );
  }

  // EOF check 2: document must contain exactly one root element
  if (rootCount === 0) {
    throw new XmlSyntaxError(
      "XML document is empty: missing a root element",
      1,
      1
    );
  }

  return ast;
}

/**
 * Convenience helper that runs both Stage 1 (tokenize) and Stage 2 (parse).
 */
export function parseXml(rawInput, options) {
  const tokens = tokenize(rawInput, options);
  const ast = parseTokens(tokens);
  return { tokens, ast };
}