// Shared XML naming rules and escaping helpers used by parsers and serializers
export const XML_NAME_REGEX = /^[A-Za-z_:][A-Za-z0-9_.:-]*$/;

export function assertValidXmlName(name, kind) {
  if (!XML_NAME_REGEX.test(name)) {
    throw new Error(`Invalid XML ${kind} name generated from input key: "${name}"`);
  }
}

export function escapeXmlText(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function escapeXmlAttr(value) {
  return escapeXmlText(value)
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}