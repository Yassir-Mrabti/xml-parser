import { parseXml } from "../parsers/xmlParser.js";
import { XmlSyntaxError } from "../core/errors.js";

const validXml = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Master WISD sample -->
<users>
  <user id="1" role="admin">Yassir</user>
  <user id="2" rule="a > b">Sara &amp; Ali</user>
  <empty id="3" />
</users>`;

console.log("=== VALID AST ===");
const { ast } = parseXml(validXml);
console.log(JSON.stringify(ast, null, 2));

const errorCases = [
  { name: "Mismatched tags", xml: `<a>\n  <b>Hi</a>\n</b>` },
  { name: "Unclosed tag", xml: `<users>\n  <user>Ali</user>` },
  { name: "Multiple roots", xml: `<a/>\n<b/>` },
  { name: "Unexpected close tag", xml: `<a></a>\n</b>` },
  { name: "Text outside root", xml: `hello <a/>` },
  { name: "Declaration after comment", xml: `<!-- note -->\n<?xml version="1.0"?>\n<a/>` },
];

console.log("\n=== ERROR TESTS ===");
for (const test of errorCases) {
  try {
    parseXml(test.xml);
    console.log(`[FAIL] ${test.name}: expected an error`);
  } catch (err) {
    if (err instanceof XmlSyntaxError) {
      console.log(`[PASS] ${test.name} -> ${err.message}`);
    } else {
      throw err;
    }
  }
}