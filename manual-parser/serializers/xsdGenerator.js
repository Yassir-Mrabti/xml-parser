import { astToXml } from "./xmlSerializer.js";
import { inferXsdType, widenXsdType } from "../core/xsdTypes.js";

function makeElementNode(tag, attributes = {}, children = []) {
  return { type: "Element", tag, attributes, children };
}

function createElementStats(tag) {
  return {
    tag,
    instanceCount: 0,
    hasElements: false,
    hasNonWhitespaceText: false,
    isMixed: false,
    textTypes: [],
    // attrName -> { count, types: [] }
    attributes: new Map(),
    // childTag -> { stats, presentInInstances, maxInSingleInstance }
    children: new Map(),
    childOrder: [],
    hasNonConsecutiveRepeats: false,
    hasOrderConflict: false,
  };
}

function recordElement(stats, el) {
  stats.instanceCount++;

  for (const [attrName, attrValue] of Object.entries(el.attributes || {})) {
    // Namespace declarations are metadata, not XSD <xs:attribute> entries
    if (attrName === "xmlns" || attrName.startsWith("xmlns:")) continue;
    let info = stats.attributes.get(attrName);
    if (!info) {
      info = { count: 0, types: [] };
      stats.attributes.set(attrName, info);
    }
    info.count++;
    info.types.push(inferXsdType(attrValue));
  }

  const elementChildren = el.children.filter((c) => c.type === "Element");
  const textChildren = el.children.filter((c) => c.type === "Text");
  const hasElements = elementChildren.length > 0;
  const hasNonWsText = textChildren.some((t) => t.value.trim() !== "");

  if (hasNonWsText) {
    stats.hasNonWhitespaceText = true;
    const combinedText = textChildren.map((t) => t.value).join("");
    stats.textTypes.push(inferXsdType(combinedText));
  }
  if (hasElements) {
    stats.hasElements = true;
  }
  if (hasElements && hasNonWsText) {
    stats.isMixed = true;
  }

  const countsInInstance = new Map();
  const seenRuns = [];
  const closedTags = new Set();
  let prevTag = null;

  for (const child of elementChildren) {
    if (child.tag !== prevTag) {
      if (prevTag !== null) closedTags.add(prevTag);
      if (closedTags.has(child.tag)) {
        stats.hasNonConsecutiveRepeats = true;
      }
      seenRuns.push(child.tag);
      prevTag = child.tag;
    }

    countsInInstance.set(child.tag, (countsInInstance.get(child.tag) || 0) + 1);

    let childEntry = stats.children.get(child.tag);
    if (!childEntry) {
      childEntry = {
        stats: createElementStats(child.tag),
        presentInInstances: 0,
        maxInSingleInstance: 0,
      };
      stats.children.set(child.tag, childEntry);
      stats.childOrder.push(child.tag);
    }
    recordElement(childEntry.stats, child);
  }

  // Detect conflicting element ordering across sibling instances
  let lastOrderIdx = -1;
  for (const runTag of seenRuns) {
    const idx = stats.childOrder.indexOf(runTag);
    if (idx < lastOrderIdx) {
      stats.hasOrderConflict = true;
    } else {
      lastOrderIdx = idx;
    }
  }

  for (const [childTag, count] of countsInInstance.entries()) {
    const childEntry = stats.children.get(childTag);
    childEntry.presentInInstances++;
    if (count > childEntry.maxInSingleInstance) {
      childEntry.maxInSingleInstance = count;
    }
  }
}

function buildAttributeNodes(stats, prefix) {
  const nodes = [];
  for (const [attrName, info] of stats.attributes.entries()) {
    const xsdType = `${prefix}:${widenXsdType(info.types)}`;
    const use = info.count === stats.instanceCount ? "required" : "optional";
    nodes.push(
      makeElementNode(`${prefix}:attribute`, {
        name: attrName,
        type: xsdType,
        use,
      })
    );
  }
  return nodes;
}

function buildElementDefNode(stats, prefix, occurrenceAttrs = {}) {
  const hasAttrs = stats.attributes.size > 0;
  const baseAttrs = { name: stats.tag, ...occurrenceAttrs };

  // Case 1: Container element (has child elements)
  if (stats.hasElements) {
    const useChoice = stats.hasNonConsecutiveRepeats || stats.hasOrderConflict;
    const childDefs = stats.childOrder.map((childTag) => {
      const entry = stats.children.get(childTag);
      const childOcc = {};
      if (!useChoice) {
        if (entry.presentInInstances < stats.instanceCount) {
          childOcc.minOccurs = "0";
        }
        if (entry.maxInSingleInstance > 1) {
          childOcc.maxOccurs = "unbounded";
        }
      }
      return buildElementDefNode(entry.stats, prefix, childOcc);
    });

    const compositor = useChoice
      ? makeElementNode(
          `${prefix}:choice`,
          { minOccurs: "0", maxOccurs: "unbounded" },
          childDefs
        )
      : makeElementNode(`${prefix}:sequence`, {}, childDefs);

    const complexAttrs = stats.isMixed ? { mixed: "true" } : {};
    const complexType = makeElementNode(`${prefix}:complexType`, complexAttrs, [
      compositor,
      ...buildAttributeNodes(stats, prefix),
    ]);

    return makeElementNode(`${prefix}:element`, baseAttrs, [complexType]);
  }

  // Case 2: Text + attributes (simpleContent extension)
  if (hasAttrs && stats.hasNonWhitespaceText) {
    const baseType = `${prefix}:${widenXsdType(stats.textTypes)}`;
    const ext = makeElementNode(
      `${prefix}:extension`,
      { base: baseType },
      buildAttributeNodes(stats, prefix)
    );
    const simpleContent = makeElementNode(`${prefix}:simpleContent`, {}, [ext]);
    const complexType = makeElementNode(`${prefix}:complexType`, {}, [simpleContent]);
    return makeElementNode(`${prefix}:element`, baseAttrs, [complexType]);
  }

  // Case 3: Empty element with attributes
  if (hasAttrs) {
    const complexType = makeElementNode(
      `${prefix}:complexType`,
      {},
      buildAttributeNodes(stats, prefix)
    );
    return makeElementNode(`${prefix}:element`, baseAttrs, [complexType]);
  }

  // Case 4: Text-only or completely empty element
  const xsdType = `${prefix}:${widenXsdType(stats.textTypes)}`;
  return makeElementNode(`${prefix}:element`, { ...baseAttrs, type: xsdType });
}

/**
 * Infers an XSD Schema AST from a Document AST (Russian Doll style).
 */
export function astToXsdAst(ast, { prefix = "xs" } = {}) {
  const root = ast.children.find((c) => c.type === "Element");
  if (!root) {
    throw new Error("AST does not contain a root Element node");
  }

  const rootStats = createElementStats(root.tag);
  recordElement(rootStats, root);

  const schemaEl = makeElementNode(
    `${prefix}:schema`,
    { [`xmlns:${prefix}`]: "http://www.w3.org/2001/XMLSchema" },
    [buildElementDefNode(rootStats, prefix)]
  );

  return {
    type: "Document",
    children: [
      {
        type: "Declaration",
        target: "xml",
        attributes: { version: "1.0", encoding: "UTF-8" },
      },
      schemaEl,
    ],
  };
}

/**
 * Infers and serializes an XSD Schema string from a Document AST.
 */
export function astToXsd(ast, { prefix = "xs", pretty = true, indent = 2 } = {}) {
  const xsdAst = astToXsdAst(ast, { prefix });
  return astToXml(xsdAst, { pretty, indent, includeDeclaration: true });
}