import { tokenize } from "../parsers/xmlTokenizer.js";
import { XmlSyntaxError } from "../core/errors.js";

const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Exemple dyal Master WISD -->
<users>
  <user id="1" role="admin">Yassir</user>
  <user id="2" rule="a > b">Sara &amp; Ali</user>
  <empty id="3" />
</users>`;

console.log("=== TOKENS (Valid XML) ===");
console.log(JSON.stringify(tokenize(sampleXml), null, 2));

const badXml = `<users>\n  <user>Ali & Sara</user>\n</users>`;

console.log("\n=== TEST ERROR (Unescaped &) ===");
try {
  tokenize(badXml);
} catch (err) {
  if (err instanceof XmlSyntaxError) {
    console.log(`Caught -> ${err.message} | line=${err.line}, col=${err.col}`);
  } else {
    throw err;
  }
}