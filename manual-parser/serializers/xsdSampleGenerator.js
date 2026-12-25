import { astToXml } from "./xmlSerializer.js";
import { generateSampleValue } from "../core/xsdTypes.js";

function resolveSimpleSample(typeRef, inlineSimple, schema, opts, visited = new Set()) {
  let current = inlineSimple
    ? { inline: inlineSimple }
    : { ref: typeRef || { kind: "builtin", name: "string" } };
  let facets = {};

  while (true) {
    if (current.inline) {
      facets = { ...current.inline.facets, ...facets };
      current = { ref: current.inline.baseType };
      continue;
    }
    const ref = current.ref;
    if (ref.kind === "builtin") {
      return generateSampleValue(ref.name, facets, opts);
    }
    if (visited.has(ref.name)) return "string";
    visited.add(ref.name);
    const named = schema.namedSimpleTypes.get(ref.name);
    if (!named) return "string";
    facets = { ...named.facets, ...facets };
    current = { ref: named.baseType };
  }
}

function buildAttributes(attrDefs, schema, includeOptional) {
  const attrs = {};
  for (const rawDef of attrDefs) {
    const def = rawDef.ref ? schema.globalAttributes.get(rawDef.ref) : rawDef;
    if (!def || def.use === "prohibited") continue;
    if (def.use !== "required" && !includeOptional) continue;
    attrs[def.name] = resolveSimpleSample(def.typeRef, def.inlineSimpleType, schema, {
      fixed: def.fixed,
      defaultValue: def.defaultValue,
    });
  }
  return attrs;
}

function buildCompositorChildren(particle, schema, opts, stack) {
  const children = [];
  if (!particle || particle.maxOccurs === 0) return children;

  const itemsToEmit =
    particle.kind === "choice" && particle.items.length > 0
      ? [particle.items[0]]
      : particle.items;

  for (const item of itemsToEmit) {
    if (item.kind === "element") {
      if (item.maxOccurs === 0) continue;
      if (item.minOccurs === 0 && !opts.includeOptional) continue;
      const count = Math.min(Math.max(1, item.minOccurs), 2);
      const def = item.ref ? schema.globalElements.get(item.ref) : item;
      if (!def) continue;
      for (let i = 0; i < count; i++) {
        children.push(buildElementNode(def, schema, opts, stack));
      }
    } else {
      children.push(...buildCompositorChildren(item, schema, opts, stack));
    }
  }
  return children;
}

function buildElementNode(def, schema, opts, stack) {
  const node = {
    type: "Element",
    tag: def.name,
    attributes: {},
    children: [],
  };

  if (stack.length >= opts.maxDepth) return node;

  let complexType = null;
  let simpleType = null;
  let builtinTypeRef = null;

  if (def.inlineType) {
    if (def.inlineType.kind === "complexType") complexType = def.inlineType;
    else simpleType = def.inlineType;
  } else if (def.typeRef) {
    if (def.typeRef.kind === "builtin") {
      builtinTypeRef = def.typeRef;
    } else if (schema.namedComplexTypes.has(def.typeRef.name)) {
      complexType = schema.namedComplexTypes.get(def.typeRef.name);
    } else if (schema.namedSimpleTypes.has(def.typeRef.name)) {
      simpleType = schema.namedSimpleTypes.get(def.typeRef.name);
    }
  }

  if (builtinTypeRef || simpleType) {
    const sample = resolveSimpleSample(builtinTypeRef, simpleType, schema, {
      fixed: def.fixed,
      defaultValue: def.defaultValue,
    });
    node.children.push({ type: "Text", value: sample });
    return node;
  }

  if (!complexType) return node;

  node.attributes = buildAttributes(complexType.attributes, schema, opts.includeOptional);
  const cm = complexType.contentModel;

  if (cm.kind === "simpleContent") {
    const sample = resolveSimpleSample(cm.baseType, undefined, schema, {
      fixed: def.fixed,
      defaultValue: def.defaultValue,
    });
    node.children.push({ type: "Text", value: sample });
    return node;
  }

  if (cm.kind !== "empty") {
    stack.push(def.name);
    node.children = buildCompositorChildren(cm, schema, opts, stack);
    stack.pop();
  }

  return node;
}

/**
 * Generates a sample XML Document AST from a parsed Schema model.
 */
export function schemaToSampleXml(
  schema,
  { rootName, includeOptional = true, maxDepth = 8, pretty = true, indent = 2 } = {}
) {
  const rootDef = rootName
    ? schema.globalElements.get(rootName)
    : schema.globalElements.values().next().value;

  if (!rootDef) {
    throw new Error("XSD schema does not declare a global root element");
  }

  const ast = {
    type: "Document",
    children: [
      {
        type: "Declaration",
        target: "xml",
        attributes: { version: "1.0", encoding: "UTF-8" },
      },
      buildElementNode(rootDef, schema, { includeOptional, maxDepth }, []),
    ],
  };

  const xml = astToXml(ast, { pretty, indent, includeDeclaration: true });
  return { ast, xml };
}