import { assertValidXmlName } from "../core/xmlRules.js";

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function buildElementNode(tag, value, itemName) {
  assertValidXmlName(tag, "tag");

  const node = {
    type: "Element",
    tag,
    attributes: {},
    children: [],
  };

  if (value === null || value === undefined) {
    return node;
  }

  if (Array.isArray(value)) {
    // Wrap nested arrays (e.g. [[1, 2], [3, 4]]) in <item> tags
    for (const entry of value) {
      node.children.push(buildElementNode(itemName, entry, itemName));
    }
    return node;
  }

  if (typeof value !== "object") {
    node.children.push({ type: "Text", value: String(value) });
    return node;
  }

  for (const [key, val] of Object.entries(value)) {
    if (key.startsWith("@")) {
      const attrName = key.slice(1);
      assertValidXmlName(attrName, "attribute");
      node.attributes[attrName] =
        val === null || val === undefined ? "" : String(val);
    } else if (key === "#text") {
      if (val !== null && val !== undefined) {
        node.children.push({ type: "Text", value: String(val) });
      }
    } else if (key === "#content") {
      if (!Array.isArray(val)) {
        throw new Error(`"#content" inside <${tag}> must be an array`);
      }
      for (const part of val) {
        if (part === null || part === undefined) continue;
        if (typeof part !== "object") {
          node.children.push({ type: "Text", value: String(part) });
          continue;
        }
        if (Array.isArray(part)) {
          node.children.push(buildElementNode(itemName, part, itemName));
          continue;
        }
        for (const [partKey, partVal] of Object.entries(part)) {
          if (partKey === "#text") {
            if (partVal !== null && partVal !== undefined) {
              node.children.push({ type: "Text", value: String(partVal) });
            }
          } else if (Array.isArray(partVal)) {
            for (const sub of partVal) {
              node.children.push(buildElementNode(partKey, sub, itemName));
            }
          } else {
            node.children.push(buildElementNode(partKey, partVal, itemName));
          }
        }
      }
    } else if (Array.isArray(val)) {
      for (const item of val) {
        node.children.push(buildElementNode(key, item, itemName));
      }
    } else {
      node.children.push(buildElementNode(key, val, itemName));
    }
  }

  return node;
}

/**
 * Converts a JSON string or JS value into a Document AST.
 */
export function jsonToAst(
  jsonInput,
  {
    includeDeclaration = true,
    rootName = "root",
    itemName = "item",
  } = {}
) {
  let data = jsonInput;

  if (typeof jsonInput === "string") {
    try {
      data = JSON.parse(jsonInput);
    } catch (err) {
      throw new Error(`Invalid JSON input: ${err.message}`);
    }
  }

  if (data === undefined) {
    throw new Error("Cannot convert undefined to XML");
  }

  const ast = {
    type: "Document",
    children: [],
  };

  if (includeDeclaration) {
    ast.children.push({
      type: "Declaration",
      target: "xml",
      attributes: { version: "1.0", encoding: "UTF-8" },
    });
  }

  const keys = isPlainObject(data) ? Object.keys(data) : [];
  const canUseSingleRoot =
    isPlainObject(data) &&
    keys.length === 1 &&
    !Array.isArray(data[keys[0]]) &&
    !keys[0].startsWith("@") &&
    !keys[0].startsWith("#");

  if (canUseSingleRoot) {
    const rootTag = keys[0];
    ast.children.push(buildElementNode(rootTag, data[rootTag], itemName));
  } else {
    ast.children.push(buildElementNode(rootName, data, itemName));
  }

  return ast;
}