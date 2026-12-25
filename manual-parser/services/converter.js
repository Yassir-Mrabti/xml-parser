import { parseXml } from "../parsers/xmlParser.js";
import { jsonToAst } from "../parsers/jsonParser.js";
import { parseYaml, yamlToAst } from "../parsers/yamlParser.js";
import { parseXsd } from "../parsers/xsdParser.js";
import { astToXml } from "../serializers/xmlSerializer.js";
import { astToJson } from "../serializers/jsonSerializer.js";
import { astToYaml } from "../serializers/yamlSerializer.js";
import { astToXsd } from "../serializers/xsdGenerator.js";
import { schemaToSampleXml } from "../serializers/xsdSampleGenerator.js";
import { validateAstAgainstSchema } from "../validators/xsdValidator.js";

/**
 * XML string -> { tokens, ast, data, json }
 */
export function xmlToJson(
  xmlString,
  { pretty = true, indent = 2, keepWhitespace = false } = {}
) {
  const { tokens, ast } = parseXml(xmlString, { keepWhitespace });
  const data = astToJson(ast);
  const json = JSON.stringify(data, null, pretty ? indent : 0);
  return { tokens, ast, data, json };
}

/**
 * JSON string/object -> { ast, xml }
 */
export function jsonToXml(
  jsonInput,
  {
    pretty = true,
    indent = 2,
    includeDeclaration = true,
    rootName = "root",
    itemName = "item",
  } = {}
) {
  const ast = jsonToAst(jsonInput, { includeDeclaration, rootName, itemName });
  const xml = astToXml(ast, { pretty, indent, includeDeclaration });
  return { ast, xml };
}

/**
 * Validates and pretty-prints (or minifies) an XML string.
 */
export function formatXml(
  xmlString,
  {
    pretty = true,
    indent = 2,
    includeDeclaration = true,
    includeComments = true,
  } = {}
) {
  const { tokens, ast } = parseXml(xmlString);

  let targetAst = ast;

  // Inject default XML declaration when requested and missing from input
  if (includeDeclaration) {
    const hasXmlDecl = ast.children.some(
      (c) => c.type === "Declaration" && c.target === "xml"
    );
    if (!hasXmlDecl) {
      targetAst = {
        ...ast,
        children: [
          {
            type: "Declaration",
            target: "xml",
            attributes: { version: "1.0", encoding: "UTF-8" },
          },
          ...ast.children,
        ],
      };
    }
  }

  const xml = astToXml(targetAst, {
    pretty,
    indent,
    includeDeclaration,
    includeComments,
  });
  return { tokens, ast, xml };
}

/**
 * XML string -> { tokens, ast, yaml }
 */

export function xmlToYaml(
  xmlString,
  { indent = 2, includeComments = true, keepWhitespace = false } = {}
) {
  const { tokens, ast } = parseXml(xmlString, { keepWhitespace });
  const yaml = astToYaml(ast, { indent, includeComments });
  return { tokens, ast, yaml };
}

/**
 * YAML string -> { data, ast, xml }
 */
export function yamlToXml(
  yamlString,
  {
    pretty = true,
    indent = 2,
    includeDeclaration = true,
    rootName = "root",
    itemName = "item",
  } = {}
) {
  const data = parseYaml(yamlString);
  if (data === null) {
    throw new Error("YAML document is empty: missing root content");
  }
  const ast = yamlToAst(yamlString, { includeDeclaration, rootName, itemName });
  const xml = astToXml(ast, { pretty, indent, includeDeclaration });
  return { data, ast, xml };
}

export function xmlToXsd(
  xmlString,
  { prefix = "xs", pretty = true, indent = 2 } = {}
) {
  const { tokens, ast } = parseXml(xmlString);
  const xsd = astToXsd(ast, { prefix, pretty, indent });
  return { tokens, ast, xsd };
}

/**
 * Validates an XML string against an XSD string.
 * Returns { valid, errors, xmlTokens, xmlAst, xsdAst, schema }.
 */
export function validateXmlWithXsd(xmlString, xsdString) {
  const { tokens: xmlTokens, ast: xmlAst } = parseXml(xmlString);
  const { ast: xsdAst, schema } = parseXsd(xsdString);
  const { valid, errors } = validateAstAgainstSchema(xmlAst, schema);
  return { valid, errors, xmlTokens, xmlAst, xsdAst, schema };
}

/**
 * XSD string -> { xsdAst, schema, sampleAst, xml }
 */
export function xsdToSampleXml(
  xsdString,
  { rootName, includeOptional = true, maxDepth = 8, pretty = true, indent = 2 } = {}
) {
  const { ast: xsdAst, schema } = parseXsd(xsdString);
  const { ast: sampleAst, xml } = schemaToSampleXml(schema, {
    rootName,
    includeOptional,
    maxDepth,
    pretty,
    indent,
  });
  return { xsdAst, schema, sampleAst, xml };
}