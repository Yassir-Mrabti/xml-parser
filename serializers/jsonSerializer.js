/**
 * Converts a single AST Element node into its JSON representation
 * using @attr, #text, and #content (for mixed content).
 */
function elementToJsonValue(el) {
  const attrEntries = Object.entries(el.attributes || {});
  const hasAttrs = attrEntries.length > 0;

  // JSON has no comments or XML declarations, so filter them out
  const contentNodes = el.children.filter(
    (c) => c.type === "Element" || c.type === "Text"
  );
  const elementChildren = contentNodes.filter((c) => c.type === "Element");
  const textChildren = contentNodes.filter((c) => c.type === "Text");

  const hasElements = elementChildren.length > 0;
  const hasSignificantText = textChildren.some((t) => t.value.trim() !== "");

  const obj = {};
  for (const [key, val] of attrEntries) {
    obj[`@${key}`] = val;
  }

  // Case 1: Mixed content (child elements + non-whitespace text)
  if (hasElements && hasSignificantText) {
    obj["#content"] = contentNodes.map((child) => {
      if (child.type === "Text") {
        return { "#text": child.value };
      }
      return { [child.tag]: elementToJsonValue(child) };
    });
    return obj;
  }

  // Case 2: Text-only element
  if (!hasElements && textChildren.length > 0) {
    const combinedText = textChildren.map((t) => t.value).join("");
    if (!hasAttrs) return combinedText;
    obj["#text"] = combinedText;
    return obj;
  }

  // Case 3: Empty element
  if (!hasElements && textChildren.length === 0) {
    return hasAttrs ? obj : null;
  }

  // Case 4: Container element (child elements only)
  for (const child of elementChildren) {
    const childValue = elementToJsonValue(child);
    if (Object.prototype.hasOwnProperty.call(obj, child.tag)) {
      if (Array.isArray(obj[child.tag])) {
        obj[child.tag].push(childValue);
      } else {
        obj[child.tag] = [obj[child.tag], childValue];
      }
    } else {
      obj[child.tag] = childValue;
    }
  }

  return obj;
}

/**
 * Converts a Document AST into a plain JS object.
 */
export function astToJson(ast) {
  const root = ast.children.find((c) => c.type === "Element");
  if (!root) {
    throw new Error("AST does not contain a root Element node");
  }
  return { [root.tag]: elementToJsonValue(root) };
}