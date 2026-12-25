import { xmlToJson, jsonToXml, formatXml } from "../index.js";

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

console.log("=== XML -> JSON ===");
const { json } = xmlToJson(sampleXml);
console.log(json);

console.log("\n=== JSON -> XML (Round-Trip) ===");
console.log(jsonToXml(json).xml);

console.log("\n=== Multi-key JSON -> XML (Wrapped in <root>) ===");
const rawJson = JSON.stringify({
  course: "Interoperability",
  credits: 3,
  topics: ["REST", "XML", "XSD"],
});
console.log(jsonToXml(rawJson).xml);

console.log("\n=== Minified XML ===");
console.log(formatXml(sampleXml, { pretty: false, includeComments: false }).xml);