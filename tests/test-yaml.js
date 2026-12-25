import { xmlToYaml, yamlToXml, parseYaml, YamlSyntaxError } from "../index.js";

const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Master WISD test -->
<users>
  <user id="1" role="admin">Yassir</user>
  <user id="2" rule="a > b">Sara &amp; Ali</user>
  <empty id="3" />
  <blank />
  <bio>
    <name>Yassir</name>
    <note>Salam <b>Yassir</b> labas</note>
  </bio>
</users>`;

console.log("=== XML -> YAML ===");
const { yaml } = xmlToYaml(sampleXml);
console.log(yaml);

console.log("\n=== YAML -> XML (Round-Trip) ===");
console.log(yamlToXml(yaml).xml);

console.log("\n=== Handwritten YAML -> Data & XML ===");
const customYaml = `---
# Course metadata
course:
  name: "Interoperability: XML & YAML"
  credits: 3
  active: true
  instructor: null
  publisher: 'O''Reilly'
  url: https://example.com#section # inline comment
  tags: [REST, XML, XSD]
  notes: "Line 1\\nLine 2"
  modules:
  - code: M1
    title: REST
  - code: M2
    title: "XSD"
...`;
console.log(JSON.stringify(parseYaml(customYaml), null, 2));
console.log(yamlToXml(customYaml).xml);

const errorCases = [
  { name: "Tab indentation", yaml: "a:\n\tb: 1" },
  { name: "Duplicate key", yaml: "a: 1\na: 2" },
  { name: "Bad indentation", yaml: "a: 1\n  b: 2" },
  { name: "Unterminated quote", yaml: 'a: "hello' },
  { name: "Multi-document", yaml: "a: 1\n---\nb: 2" },
];

console.log("\n=== YAML ERROR TESTS ===");
for (const test of errorCases) {
  try {
    parseYaml(test.yaml);
    console.log(`[FAIL] ${test.name}: expected an error`);
  } catch (err) {
    if (err instanceof YamlSyntaxError) {
      console.log(`[PASS] ${test.name} -> ${err.message}`);
    } else {
      throw err;
    }
  }
}