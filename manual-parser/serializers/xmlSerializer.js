import { escapeXmlAttr, escapeXmlText } from "../core/xmlRules.js";

function formatAttributes(attributes = {}) {
  const entries = Object.entries(attributes);
  if (entries.length === 0) return "";
  return entries
    .map(([key, val]) => ` ${key}="${escapeXmlAttr(val)}"`)
    .join("");
}

/**
 * Serializes an AST (Document, Element, Text, Comment, Declaration) back to XML.
 */
export function astToXml(
  ast,
  {
    pretty = true,
    indent = 2,
    includeDeclaration = true,
    includeComments = true,
  } = {}
) {
  const indentUnit = " ".repeat(indent);

  function serializeNode(node, level, inline) {
    const pad = pretty && !inline ? indentUnit.repeat(level) : "";

    switch (node.type) {
      case "Document": {
        const parts = [];
        for (const child of node.children) {
          const rendered = serializeNode(child, 0, false);
          if (rendered !== null) parts.push(rendered);
        }
        return parts.join(pretty ? "\n" : "");
      }

      case "Declaration": {
        if (!includeDeclaration) return null;
        return `${pad}<?${node.target}${formatAttributes(node.attributes)}?>`;
      }

      case "Comment": {
        if (!includeComments) return null;
        return `${pad}<!--${node.value}-->`;
      }

      case "Text": {
        return escapeXmlText(node.value);
      }

      case "Element": {
        const attrs = formatAttributes(node.attributes);
        const visibleChildren = node.children.filter(
          (c) => includeComments || c.type !== "Comment"
        );

        // Empty element -> self-closing tag
        if (visibleChildren.length === 0) {
          return `${pad}<${node.tag}${attrs} />`;
        }

        const hasElementOrComment = visibleChildren.some(
          (c) => c.type === "Element" || c.type === "Comment"
        );

        // Text-only or mixed content -> serialize inline so no extra newlines corrupt text
        if (inline || !pretty || !hasElementOrComment || visibleChildren.some((c) => c.type === "Text")) {
          const inner = visibleChildren
            .map((c) => serializeNode(c, 0, true))
            .filter((s) => s !== null)
            .join("");
          return `${pad}<${node.tag}${attrs}>${inner}</${node.tag}>`;
        }

        // Block element (child elements and/or comments only)
        const innerLines = visibleChildren
          .map((c) => serializeNode(c, level + 1, false))
          .filter((s) => s !== null)
          .join("\n");

        return `${pad}<${node.tag}${attrs}>\n${innerLines}\n${pad}</${node.tag}>`;
      }

      default:
        throw new Error(`Unknown AST node type: "${node.type}"`);
    }
  }

  return serializeNode(ast, 0, false);
}