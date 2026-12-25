import { validateBuiltinType, validateFacets } from "../core/xsdTypes.js";

function getLocalTag(tag) {
  const idx = tag.indexOf(":");
  return idx !== -1 ? tag.slice(idx + 1) : tag;
}

function getElementText(el) {
  return el.children
    .filter((c) => c.type === "Text")
    .map((c) => c.value)
    .join("");
}

function mergeFacets(outer, inner) {
  const merged = {
    enumeration: inner.enumeration.length > 0 ? inner.enumeration : outer.enumeration,
    pattern: [...inner.pattern, ...outer.pattern],
  };
  for (const key of [
    "minLength",
    "maxLength",
    "length",
    "minInclusive",
    "maxInclusive",
    "minExclusive",
    "maxExclusive",
  ]) {
    if (inner[key] !== undefined) merged[key] = inner[key];
    else if (outer[key] !== undefined) merged[key] = outer[key];
  }
  return merged;
}

function resolveSimpleChain(typeRef, inlineSimple, schema, visited = new Set()) {
  let facets = { enumeration: [], pattern: [] };
  let current = inlineSimple
    ? { inline: inlineSimple }
    : { ref: typeRef || { kind: "builtin", name: "anyType" } };

  while (true) {
    if (current.inline) {
      facets = mergeFacets(facets, current.inline.facets);
      current = { ref: current.inline.baseType };
      continue;
    }

    const ref = current.ref;
    if (ref.kind === "builtin") {
      return { baseType: ref.name, facets };
    }

    if (visited.has(ref.name)) {
      return { error: `Circular simpleType definition: "${ref.name}"` };
    }
    visited.add(ref.name);

    const named = schema.namedSimpleTypes.get(ref.name);
    if (!named) {
      return { error: `Unknown XSD type: "${ref.name}"` };
    }
    facets = mergeFacets(facets, named.facets);
    current = { ref: named.baseType };
  }
}

function validateSimpleValue(rawValue, typeRef, inlineSimple, schema, path, line, col, errors) {
  const resolved = resolveSimpleChain(typeRef, inlineSimple, schema);
  if (resolved.error) {
    errors.push({ message: resolved.error, path, line, col });
    return;
  }

  const typeCheck = validateBuiltinType(resolved.baseType, rawValue);
  if (!typeCheck.ok) {
    errors.push({ message: typeCheck.message, path, line, col });
    return;
  }

  const facetErrors = validateFacets(resolved.facets, resolved.baseType, rawValue);
  for (const msg of facetErrors) {
    errors.push({ message: msg, path, line, col });
  }
}

function resolveElementDef(def, schema) {
  if (!def.ref) return def;
  return schema.globalElements.get(def.ref) || null;
}

function resolveAttributeDef(attrDef, schema) {
  if (!attrDef.ref) return attrDef;
  return schema.globalAttributes.get(attrDef.ref) || null;
}

function validateAttributes(el, attrDefs, schema, path, errors) {
  const declared = new Map();
  for (const rawDef of attrDefs) {
    const def = resolveAttributeDef(rawDef, schema);
    if (!def) {
      errors.push({
        message: `Unresolved attribute reference "${rawDef.ref}"`,
        path,
        line: el.line,
        col: el.col,
      });
      continue;
    }
    declared.set(def.name, def);
  }

  const xmlAttrs = el.attributes || {};

  // Check present XML attributes
  for (const [attrName, attrVal] of Object.entries(xmlAttrs)) {
    if (
      attrName === "xmlns" ||
      attrName.startsWith("xmlns:") ||
      attrName.startsWith("xsi:")
    ) {
      continue;
    }
    const def = declared.get(attrName);
    if (!def) {
      errors.push({
        message: `Unexpected attribute "@${attrName}" on <${el.tag}>`,
        path: `${path}/@${attrName}`,
        line: el.line,
        col: el.col,
      });
      continue;
    }
    if (def.use === "prohibited") {
      errors.push({
        message: `Attribute "@${attrName}" is prohibited on <${el.tag}>`,
        path: `${path}/@${attrName}`,
        line: el.line,
        col: el.col,
      });
      continue;
    }
    if (def.fixed !== undefined && attrVal !== def.fixed) {
      errors.push({
        message: `Attribute "@${attrName}" must equal fixed value "${def.fixed}", got "${attrVal}"`,
        path: `${path}/@${attrName}`,
        line: el.line,
        col: el.col,
      });
    }
    validateSimpleValue(
      attrVal,
      def.typeRef,
      def.inlineSimpleType,
      schema,
      `${path}/@${attrName}`,
      el.line,
      el.col,
      errors
    );
  }

  // Check missing required attributes
  for (const [attrName, def] of declared.entries()) {
    if (def.use === "required" && !Object.prototype.hasOwnProperty.call(xmlAttrs, attrName)) {
      errors.push({
        message: `Missing required attribute "@${attrName}" on <${el.tag}>`,
        path: `${path}/@${attrName}`,
        line: el.line,
        col: el.col,
      });
    }
  }
}

function matchSequenceOnce(particle, children, startIdx, path, schema, errors) {
  let idx = startIdx;

  for (const item of particle.items) {
    if (item.kind === "element") {
      const targetDef = resolveElementDef(item, schema);
      if (!targetDef) {
        errors.push({
          message: `Unresolved element reference "${item.ref}"`,
          path,
          line: item.line,
          col: item.col,
        });
        continue;
      }

      let count = 0;
      while (
        idx < children.length &&
        count < item.maxOccurs &&
        getLocalTag(children[idx].tag) === targetDef.name
      ) {
        validateElementNode(
          children[idx],
          targetDef,
          `${path}/${children[idx].tag}`,
          schema,
          errors
        );
        idx++;
        count++;
      }

      if (count < item.minOccurs) {
        const refNode = children[idx];
        errors.push({
          message: `Element <${targetDef.name}> appeared ${count} time(s), expected at least ${item.minOccurs}`,
          path: `${path}/${targetDef.name}`,
          line: refNode ? refNode.line : undefined,
          col: refNode ? refNode.col : undefined,
        });
      }
    } else {
      idx = matchCompositor(item, children, idx, path, schema, errors);
    }
  }

  return idx;
}

function matchChoice(particle, children, startIdx, path, schema, errors) {
  let idx = startIdx;
  let reps = 0;

  while (idx < children.length && reps < particle.maxOccurs) {
    let matched = false;

    for (const option of particle.items) {
      if (option.kind === "element") {
        const targetDef = resolveElementDef(option, schema);
        if (targetDef && getLocalTag(children[idx].tag) === targetDef.name) {
          let count = 0;
          while (
            idx < children.length &&
            count < option.maxOccurs &&
            getLocalTag(children[idx].tag) === targetDef.name
          ) {
            validateElementNode(
              children[idx],
              targetDef,
              `${path}/${children[idx].tag}`,
              schema,
              errors
            );
            idx++;
            count++;
          }
          reps++;
          matched = true;
          break;
        }
      } else {
        const probeErrors = [];
        const nextIdx = matchCompositor(option, children, idx, path, schema, probeErrors);
        if (nextIdx > idx) {
          errors.push(...probeErrors);
          idx = nextIdx;
          reps++;
          matched = true;
          break;
        }
      }
    }

    if (!matched) break;
  }

  if (reps < particle.minOccurs) {
    const names = particle.items
      .filter((i) => i.kind === "element")
      .map((i) => `<${i.name || i.ref}>`)
      .join(", ");
    errors.push({
      message: `xs:choice matched ${reps} time(s), expected at least ${particle.minOccurs}${names ? ` (options: ${names})` : ""}`,
      path,
      line: children[idx]?.line,
      col: children[idx]?.col,
    });
  }

  return idx;
}

function matchAll(particle, children, startIdx, path, schema, errors) {
  const counts = new Map();
  const allowed = new Map();

  for (const item of particle.items) {
    if (item.kind !== "element") continue;
    const def = resolveElementDef(item, schema);
    if (def) {
      allowed.set(def.name, { item, def });
      counts.set(def.name, 0);
    }
  }

  let idx = startIdx;
  while (idx < children.length) {
    const child = children[idx];
    const entry = allowed.get(getLocalTag(child.tag));
    if (!entry) break;

    const current = counts.get(entry.def.name) + 1;
    counts.set(entry.def.name, current);

    if (current > entry.item.maxOccurs) {
      errors.push({
        message: `Element <${child.tag}> exceeds maxOccurs="${entry.item.maxOccurs}" inside xs:all`,
        path: `${path}/${child.tag}`,
        line: child.line,
        col: child.col,
      });
    } else {
      validateElementNode(child, entry.def, `${path}/${child.tag}`, schema, errors);
    }
    idx++;
  }

  for (const [name, { item }] of allowed.entries()) {
    const c = counts.get(name);
    if (c < item.minOccurs) {
      errors.push({
        message: `Missing required element <${name}> inside xs:all`,
        path: `${path}/${name}`,
      });
    }
  }

  return idx;
}

function matchCompositor(particle, children, startIdx, path, schema, errors) {
  if (particle.kind === "choice") {
    return matchChoice(particle, children, startIdx, path, schema, errors);
  }
  if (particle.kind === "all") {
    return matchAll(particle, children, startIdx, path, schema, errors);
  }

  // xs:sequence (handle minOccurs / maxOccurs on the sequence itself)
  let idx = startIdx;
  let reps = 0;

  while (reps < particle.maxOccurs) {
    const probeErrors = [];
    const nextIdx = matchSequenceOnce(particle, children, idx, path, schema, probeErrors);
    if (reps === 0 && particle.minOccurs >= 1) {
      errors.push(...probeErrors);
      idx = nextIdx;
      reps++;
      if (nextIdx === startIdx) break;
    } else if (nextIdx > idx && probeErrors.length === 0) {
      idx = nextIdx;
      reps++;
    } else {
      break;
    }
  }

  return idx;
}

function validateElementNode(el, def, path, schema, errors) {
  const childElements = el.children.filter((c) => c.type === "Element");
  const hasNonWsText = el.children.some(
    (c) => c.type === "Text" && c.value.trim() !== ""
  );

  // Determine the type definition (inline or named)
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
    } else {
      errors.push({
        message: `Unknown XSD type "${def.typeRef.name}" for element <${el.tag}>`,
        path,
        line: el.line,
        col: el.col,
      });
      return;
    }
  }

  // xs:anyType permits arbitrary children, text, and attributes
  if (builtinTypeRef && builtinTypeRef.name === "anyType") {
    return;
  }

  // Simple type element (built-in or xs:simpleType)
  if (builtinTypeRef || simpleType) {
    if (childElements.length > 0) {
      errors.push({
        message: `Element <${el.tag}> has a simple type and cannot contain child elements`,
        path,
        line: childElements[0].line,
        col: childElements[0].col,
      });
    }
    const text = getElementText(el);
    if (def.fixed !== undefined && text !== def.fixed) {
      errors.push({
        message: `Element <${el.tag}> must equal fixed value "${def.fixed}", got "${text}"`,
        path,
        line: el.line,
        col: el.col,
      });
    }
    validateAttributes(el, [], schema, path, errors);
    validateSimpleValue(text, builtinTypeRef, simpleType, schema, path, el.line, el.col, errors);
    return;
  }

  // Complex type element
  validateAttributes(el, complexType.attributes, schema, path, errors);

  const cm = complexType.contentModel;
  if (cm.kind === "simpleContent") {
    if (childElements.length > 0) {
      errors.push({
        message: `Element <${el.tag}> uses xs:simpleContent and cannot contain child elements`,
        path,
        line: childElements[0].line,
        col: childElements[0].col,
      });
    }
    const text = getElementText(el);
    if (def.fixed !== undefined && text !== def.fixed) {
      errors.push({
        message: `Element <${el.tag}> must equal fixed value "${def.fixed}", got "${text}"`,
        path,
        line: el.line,
        col: el.col,
      });
    }
    validateSimpleValue(
      text,
      cm.baseType,
      cm.facets && (cm.facets.enumeration.length > 0 || cm.facets.pattern.length > 0)
        ? { baseType: cm.baseType, facets: cm.facets }
        : undefined,
      schema,
      path,
      el.line,
      el.col,
      errors
    );
    return;
  }

  if (!complexType.mixed && hasNonWsText) {
    const textNode = el.children.find((c) => c.type === "Text" && c.value.trim() !== "");
    errors.push({
      message: `Unexpected text content inside non-mixed element <${el.tag}>`,
      path,
      line: textNode?.line,
      col: textNode?.col,
    });
  }

  if (cm.kind === "empty") {
    if (childElements.length > 0) {
      errors.push({
        message: `Element <${el.tag}> must be empty (unexpected <${childElements[0].tag}>)`,
        path,
        line: childElements[0].line,
        col: childElements[0].col,
      });
    }
    return;
  }

  const endIdx = matchCompositor(cm, childElements, 0, path, schema, errors);
  if (endIdx < childElements.length) {
    for (let i = endIdx; i < childElements.length; i++) {
      const extra = childElements[i];
      errors.push({
        message: `Unexpected child element <${extra.tag}> inside <${el.tag}>`,
        path: `${path}/${extra.tag}`,
        line: extra.line,
        col: extra.col,
      });
    }
  }
}

/**
 * Validates an XML Document AST against a parsed Schema model.
 * Returns { valid, errors }.
 */
export function validateAstAgainstSchema(ast, schema) {
  const errors = [];
  const root = ast.children.find((c) => c.type === "Element");

  if (!root) {
    return {
      valid: false,
      errors: [{ message: "XML document has no root element", path: "/", line: 1, col: 1 }],
    };
  }

  const rootLocal = getLocalTag(root.tag);
  const rootDef = schema.globalElements.get(rootLocal);

  if (!rootDef) {
    const declared = [...schema.globalElements.keys()].map((n) => `<${n}>`).join(", ");
    return {
      valid: false,
      errors: [
        {
          message: `Root element <${root.tag}> is not declared in XSD (declared: ${declared || "none"})`,
          path: `/${root.tag}`,
          line: root.line,
          col: root.col,
        },
      ],
    };
  }

  validateElementNode(root, rootDef, `/${root.tag}`, schema, errors);

  return {
    valid: errors.length === 0,
    errors,
  };
}