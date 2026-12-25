import { XMLParser, XMLBuilder, XMLValidator } from "fast-xml-parser";
import * as yaml from "js-yaml";
import {
  xmlToXsd,
  validateXmlWithXsd,
  xsdToSampleXml,
  formatXml,
} from "../manual-parser/index.js";

function createParserError(name, message, line, col) {
  const err = new Error(message);
  err.name = name;
  if (line !== undefined) err.line = line;
  if (col !== undefined) err.col = col;
  return err;
}

function parseXmlStrict(
  xmlString,
  { includeComments = false, keepWhitespace = false } = {}
) {
  const check = XMLValidator.validate(xmlString, {
    allowBooleanAttributes: false,
  });

  if (check !== true) {
    const info = check.err || {};
    throw createParserError(
      "XmlSyntaxError",
      info.msg || "Invalid XML syntax",
      info.line,
      info.col
    );
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@",
    textNodeName: "#text",
    ignoreDeclaration: true,
    trimValues: !keepWhitespace,
    parseTagValue: false,
    parseAttributeValue: false,
    ...(includeComments ? { commentPropName: "#comment" } : {}),
  });

  return parser.parse(xmlString);
}

function wrapRootIfNeeded(data, rootName = "root") {
  const safeRoot = rootName.trim() || "root";

  if (
    data === null ||
    data === undefined ||
    typeof data !== "object" ||
    Array.isArray(data)
  ) {
    return { [safeRoot]: data ?? "" };
  }

  const keys = Object.keys(data);
  if (keys.length !== 1) {
    return { [safeRoot]: data };
  }

  const onlyKey = keys[0];
  const onlyVal = data[onlyKey];
  if (
    onlyKey.startsWith("@") ||
    onlyKey.startsWith("#") ||
    Array.isArray(onlyVal)
  ) {
    return { [safeRoot]: data };
  }

  return data;
}

function buildXml(
  obj,
  { pretty = true, indent = 2, includeDeclaration = true, includeComments = true } = {}
) {
  const builder = new XMLBuilder({
    ignoreAttributes: false,
    attributeNamePrefix: "@",
    textNodeName: "#text",
    format: pretty,
    indentBy: pretty ? " ".repeat(indent) : "",
    suppressEmptyNode: true,
    processEntities: true,
    ...(includeComments ? { commentPropName: "#comment" } : {}),
  });

  let xml = builder.build(obj).trim();

  if (includeDeclaration) {
    const decl = '<?xml version="1.0" encoding="UTF-8"?>';
    xml = pretty ? `${decl}\n${xml}` : `${decl}${xml}`;
  }

  return xml;
}

export function convertAuto(modeId, input, options = {}, xsdInput = "") {
  const {
    pretty = true,
    indent = 2,
    includeDeclaration = true,
    includeComments = true,
    keepWhitespace = false,
    includeOptional = true,
    rootName = "root",
  } = options;

  const start = performance.now();

  if (modeId === "xml-to-json") {
    const parsed = parseXmlStrict(input, { keepWhitespace });
    const output = pretty
      ? JSON.stringify(parsed, null, indent)
      : JSON.stringify(parsed);
    return {
      output,
      durationMs: Number((performance.now() - start).toFixed(3)),
      engine: "fast-xml-parser",
      statusText: "OK — parsed with fast-xml-parser",
    };
  }

  if (modeId === "json-to-xml") {
    let parsed;
    try {
      parsed = JSON.parse(input);
    } catch (err) {
      throw createParserError("JsonSyntaxError", err.message);
    }
    const wrapped = wrapRootIfNeeded(parsed, rootName);
    const output = buildXml(wrapped, {
      pretty,
      indent,
      includeDeclaration,
      includeComments: false,
    });
    return {
      output,
      durationMs: Number((performance.now() - start).toFixed(3)),
      engine: "fast-xml-parser",
      statusText: "OK — built with XMLBuilder",
    };
  }

  if (modeId === "xml-to-yaml") {
    const parsed = parseXmlStrict(input, { includeComments, keepWhitespace });
    const output = yaml
      .dump(parsed, { indent, lineWidth: -1, noRefs: true })
      .trimEnd();
    return {
      output,
      durationMs: Number((performance.now() - start).toFixed(3)),
      engine: "fast-xml-parser + js-yaml",
      statusText: "OK — converted with fast-xml-parser + js-yaml",
    };
  }

  if (modeId === "yaml-to-xml") {
    let parsed;
    try {
      parsed = yaml.load(input);
    } catch (err) {
      const line = err.mark?.line !== undefined ? err.mark.line + 1 : undefined;
      const col = err.mark?.column !== undefined ? err.mark.column + 1 : undefined;
      throw createParserError(
        "YamlSyntaxError",
        err.reason || err.message,
        line,
        col
      );
    }
    const wrapped = wrapRootIfNeeded(parsed, rootName);
    const output = buildXml(wrapped, {
      pretty,
      indent,
      includeDeclaration,
      includeComments: false,
    });
    return {
      output,
      durationMs: Number((performance.now() - start).toFixed(3)),
      engine: "js-yaml + fast-xml-parser",
      statusText: "OK — converted with js-yaml + XMLBuilder",
    };
  }

  if (modeId === "format-xml") {
    const parsed = parseXmlStrict(input, { includeComments });
    const output = buildXml(parsed, {
      pretty,
      indent,
      includeDeclaration,
      includeComments,
    });
    return {
      output,
      durationMs: Number((performance.now() - start).toFixed(3)),
      engine: "fast-xml-parser",
      statusText: pretty
        ? "OK — formatted with fast-xml-parser"
        : "OK — minified with fast-xml-parser",
    };
  }

  if (modeId === "xml-to-xsd") {
    const prefix = options.xsdPrefix || "xs";
    const res = xmlToXsd(input, { prefix, pretty, indent });
    return {
      output: res.xsd,
      tokens: res.tokens,
      ast: res.ast,
      astLabel: "Source XML AST",
      errors: [],
      isError: false,
      durationMs: Number((performance.now() - start).toFixed(3)),
      engine: "shared (manual-parser via Node)",
      statusText: `OK — XSD inferred via shared engine (${prefix}:)`,
    };
  }

  if (modeId === "validate") {
    const res = validateXmlWithXsd(input, xsdInput);
    const formattedErrors = res.errors.map((e) => ({
      source: "XsdValidationError",
      target: "xml",
      message: e.message,
      path: e.path,
      line: e.line,
      col: e.col,
    }));
    return {
      output: JSON.stringify(
        { valid: res.valid, errorCount: res.errors.length, errors: res.errors },
        null,
        2
      ),
      tokens: res.xmlTokens,
      ast: res.xmlAst,
      astLabel: "Validated XML AST",
      errors: formattedErrors,
      isError: !res.valid,
      durationMs: Number((performance.now() - start).toFixed(3)),
      engine: "shared (manual-parser via Node)",
      statusText: res.valid
        ? "VALID — XML matches XSD (shared engine)"
        : `INVALID — ${res.errors.length} schema error(s) (shared engine)`,
    };
  }

  if (modeId === "xsd-to-xml") {
    const res = xsdToSampleXml(input, { includeOptional, pretty, indent });
    let sampleTokens = [];
    try {
      sampleTokens = formatXml(res.xml, { pretty, indent }).tokens || [];
    } catch {
      sampleTokens = [];
    }
    return {
      output: res.xml,
      tokens: sampleTokens,
      ast: res.sampleAst,
      astLabel: "Generated Sample XML AST",
      errors: [],
      isError: false,
      durationMs: Number((performance.now() - start).toFixed(3)),
      engine: "shared (manual-parser via Node)",
      statusText: "OK — sample XML generated via shared engine",
    };
  }

  throw createParserError(
    "UnsupportedModeError",
    `Mode "${modeId}" is only available in Manual JS.`
  );
}