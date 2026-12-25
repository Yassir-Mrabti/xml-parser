import { parseXml } from "./xmlParser.js";
import { SchemaError } from "../core/errors.js";
import { BUILTIN_XSD_TYPES } from "../core/xsdTypes.js";

const XSD_NAMESPACE = "http://www.w3.org/2001/XMLSchema";

function findSchemaPrefix(rootEl) {
  for (const [key, val] of Object.entries(rootEl.attributes || {})) {
    if (val === XSD_NAMESPACE) {
      if (key === "xmlns") return "";
      if (key.startsWith("xmlns:")) return key.slice(6);
    }
  }
  return null;
}

function getXsdLocalName(tag, prefix) {
  if (prefix === "") {
    return tag.includes(":") ? null : tag;
  }
  const fullPrefix = `${prefix}:`;
  return tag.startsWith(fullPrefix) ? tag.slice(fullPrefix.length) : null;
}

function parseTypeRef(rawType, prefix) {
  if (!rawType) return { kind: "builtin", name: "anyType" };
  let local = null;
  if (prefix === "") {
    if (!rawType.includes(":")) local = rawType;
  } else if (rawType.startsWith(`${prefix}:`)) {
    local = rawType.slice(prefix.length + 1);
  }
  if (local !== null && BUILTIN_XSD_TYPES.has(local)) {
    return { kind: "builtin", name: local };
  }
  const colonIdx = rawType.indexOf(":");
  return { kind: "named", name: colonIdx !== -1 ? rawType.slice(colonIdx + 1) : rawType };
}

function parseOccurs(value, defaultValue, attrName, line, col) {
  if (value === undefined) return defaultValue;
  if (value === "unbounded") return Infinity;
  if (!/^\d+$/.test(value)) {
    throw new SchemaError(
      `Invalid ${attrName} value "${value}" (expected non-negative integer or "unbounded")`,
      line,
      col
    );
  }
  return Number(value);
}

function parseSimpleType(el, prefix) {
  const name = el.attributes.name || undefined;
  let baseType = { kind: "builtin", name: "string" };
  const facets = { enumeration: [], pattern: [] };

  for (const child of el.children) {
    if (child.type !== "Element") continue;
    const local = getXsdLocalName(child.tag, prefix);
    if (local !== "restriction") continue;

    if (child.attributes.base) {
      baseType = parseTypeRef(child.attributes.base, prefix);
    }

    for (const f of child.children) {
      if (f.type !== "Element") continue;
      const fl = getXsdLocalName(f.tag, prefix);
      const val = f.attributes.value;
      if (val === undefined) continue;

      if (fl === "enumeration") {
        facets.enumeration.push(val);
      } else if (fl === "pattern") {
        facets.pattern.push(val);
      } else if (fl === "minLength" || fl === "maxLength" || fl === "length") {
        const n = Number(val);
        if (!Number.isInteger(n) || n < 0) {
          throw new SchemaError(`Invalid ${fl} facet value: "${val}"`, f.line, f.col);
        }
        facets[fl] = n;
      } else if (
        fl === "minInclusive" ||
        fl === "maxInclusive" ||
        fl === "minExclusive" ||
        fl === "maxExclusive"
      ) {
        facets[fl] = val;
      }
    }
  }

  return { kind: "simpleType", name, baseType, facets, line: el.line, col: el.col };
}

function parseAttribute(el, prefix) {
  const attr = {
    name: el.attributes.name || undefined,
    ref: el.attributes.ref
      ? el.attributes.ref.includes(":")
        ? el.attributes.ref.split(":")[1]
        : el.attributes.ref
      : undefined,
    use: el.attributes.use || "optional",
    fixed: el.attributes.fixed,
    defaultValue: el.attributes.default,
    typeRef: el.attributes.type ? parseTypeRef(el.attributes.type, prefix) : undefined,
    inlineSimpleType: undefined,
    line: el.line,
    col: el.col,
  };

  if (!attr.name && !attr.ref) {
    throw new SchemaError("xs:attribute must have a 'name' or 'ref' attribute", el.line, el.col);
  }

  for (const child of el.children) {
    if (child.type !== "Element") continue;
    if (getXsdLocalName(child.tag, prefix) === "simpleType") {
      attr.inlineSimpleType = parseSimpleType(child, prefix);
    }
  }

  if (!attr.typeRef && !attr.inlineSimpleType && !attr.ref) {
    attr.typeRef = { kind: "builtin", name: "string" };
  }

  return attr;
}

function parseCompositor(el, kind, prefix) {
  const minOccurs = parseOccurs(el.attributes.minOccurs, 1, "minOccurs", el.line, el.col);
  const maxOccurs = parseOccurs(el.attributes.maxOccurs, 1, "maxOccurs", el.line, el.col);
  const items = [];

  for (const child of el.children) {
    if (child.type !== "Element") continue;
    const local = getXsdLocalName(child.tag, prefix);
    if (local === "element") {
      items.push(parseElementDef(child, prefix));
    } else if (local === "sequence" || local === "choice" || local === "all") {
      items.push(parseCompositor(child, local, prefix));
    }
  }

  return { kind, minOccurs, maxOccurs, items, line: el.line, col: el.col };
}

function parseComplexType(el, prefix) {
  const ct = {
    kind: "complexType",
    name: el.attributes.name || undefined,
    mixed: el.attributes.mixed === "true",
    contentModel: { kind: "empty" },
    attributes: [],
    line: el.line,
    col: el.col,
  };

  for (const child of el.children) {
    if (child.type !== "Element") continue;
    const local = getXsdLocalName(child.tag, prefix);

    if (local === "sequence" || local === "choice" || local === "all") {
      ct.contentModel = parseCompositor(child, local, prefix);
    } else if (local === "attribute") {
      ct.attributes.push(parseAttribute(child, prefix));
    } else if (local === "simpleContent") {
      for (const scChild of child.children) {
        if (scChild.type !== "Element") continue;
        const scl = getXsdLocalName(scChild.tag, prefix);
        if (scl === "extension" || scl === "restriction") {
          const baseType = parseTypeRef(scChild.attributes.base, prefix);
          const scAttrs = [];
          const facets = { enumeration: [], pattern: [] };

          for (const item of scChild.children) {
            if (item.type !== "Element") continue;
            const il = getXsdLocalName(item.tag, prefix);
            if (il === "attribute") {
              scAttrs.push(parseAttribute(item, prefix));
            } else if (il === "enumeration" && item.attributes.value !== undefined) {
              facets.enumeration.push(item.attributes.value);
            } else if (il === "pattern" && item.attributes.value !== undefined) {
              facets.pattern.push(item.attributes.value);
            }
          }

          ct.contentModel = { kind: "simpleContent", baseType, facets };
          ct.attributes.push(...scAttrs);
        }
      }
    }
  }

  return ct;
}

function parseElementDef(el, prefix) {
  const refRaw = el.attributes.ref;
  const def = {
    kind: "element",
    name: el.attributes.name || undefined,
    ref: refRaw
      ? refRaw.includes(":")
        ? refRaw.split(":")[1]
        : refRaw
      : undefined,
    minOccurs: parseOccurs(el.attributes.minOccurs, 1, "minOccurs", el.line, el.col),
    maxOccurs: parseOccurs(el.attributes.maxOccurs, 1, "maxOccurs", el.line, el.col),
    fixed: el.attributes.fixed,
    defaultValue: el.attributes.default,
    typeRef: el.attributes.type ? parseTypeRef(el.attributes.type, prefix) : undefined,
    inlineType: undefined,
    line: el.line,
    col: el.col,
  };

  if (!def.name && !def.ref) {
    throw new SchemaError("xs:element must have a 'name' or 'ref' attribute", el.line, el.col);
  }

  if (def.minOccurs > def.maxOccurs) {
    throw new SchemaError(
      `minOccurs (${def.minOccurs}) cannot be greater than maxOccurs (${def.maxOccurs})`,
      el.line,
      el.col
    );
  }

  for (const child of el.children) {
    if (child.type !== "Element") continue;
    const local = getXsdLocalName(child.tag, prefix);
    if (local === "complexType") {
      def.inlineType = parseComplexType(child, prefix);
    } else if (local === "simpleType") {
      def.inlineType = parseSimpleType(child, prefix);
    }
  }

  if (!def.typeRef && !def.inlineType && !def.ref) {
    def.typeRef = { kind: "builtin", name: "anyType" };
  }

  return def;
}

/**
 * Parses an XSD string into a Schema model object.
 * Returns { tokens, ast, schema }.
 */
export function parseXsd(xsdString) {
  const { tokens, ast } = parseXml(xsdString);
  const root = ast.children.find((c) => c.type === "Element");
  if (!root) {
    throw new SchemaError("XSD document is empty", 1, 1);
  }

  const prefix = findSchemaPrefix(root);
  if (prefix === null) {
    throw new SchemaError(
      `Root element must declare the XML Schema namespace "${XSD_NAMESPACE}"`,
      root.line,
      root.col
    );
  }

  if (getXsdLocalName(root.tag, prefix) !== "schema") {
    throw new SchemaError(`Expected root element <${prefix ? prefix + ":" : ""}schema>`, root.line, root.col);
  }

  const schema = {
    prefix,
    targetNamespace: root.attributes.targetNamespace || undefined,
    elementFormDefault: root.attributes.elementFormDefault || "unqualified",
    globalElements: new Map(),
    globalAttributes: new Map(),
    namedComplexTypes: new Map(),
    namedSimpleTypes: new Map(),
  };

  for (const child of root.children) {
    if (child.type !== "Element") continue;
    const local = getXsdLocalName(child.tag, prefix);
    if (local === "element") {
      const def = parseElementDef(child, prefix);
      if (def.name) schema.globalElements.set(def.name, def);
    } else if (local === "attribute") {
      const attr = parseAttribute(child, prefix);
      if (attr.name) schema.globalAttributes.set(attr.name, attr);
    } else if (local === "complexType") {
      const ct = parseComplexType(child, prefix);
      if (ct.name) schema.namedComplexTypes.set(ct.name, ct);
    } else if (local === "simpleType") {
      const st = parseSimpleType(child, prefix);
      if (st.name) schema.namedSimpleTypes.set(st.name, st);
    }
  }

  return { tokens, ast, schema };
}