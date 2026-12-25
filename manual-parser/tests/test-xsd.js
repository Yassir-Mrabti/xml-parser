import { xmlToXsd, validateXmlWithXsd, xsdToSampleXml } from "../index.js";

const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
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

console.log("=== 1. XML -> INFERRED XSD ===");
const { xsd: generatedXsd } = xmlToXsd(sampleXml);
console.log(generatedXsd);

console.log("\n=== 2. SELF-VALIDATION (sampleXml vs generatedXsd) ===");
console.log(validateXmlWithXsd(sampleXml, generatedXsd).valid ? "[PASS] valid=true" : "[FAIL]");

const contractXsd = `<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:simpleType name="RoleType">
    <xs:restriction base="xs:string">
      <xs:enumeration value="admin" />
      <xs:enumeration value="student" />
    </xs:restriction>
  </xs:simpleType>

  <xs:simpleType name="AgeType">
    <xs:restriction base="xs:integer">
      <xs:minInclusive value="18" />
      <xs:maxInclusive value="120" />
    </xs:restriction>
  </xs:simpleType>

  <xs:complexType name="StudentType">
    <xs:sequence>
      <xs:element name="name" type="xs:string" />
      <xs:element name="age" type="AgeType" />
      <xs:element name="code">
        <xs:simpleType>
          <xs:restriction base="xs:string">
            <xs:pattern value="[A-Z]{2}[0-9]{3}" />
          </xs:restriction>
        </xs:simpleType>
      </xs:element>
    </xs:sequence>
    <xs:attribute name="id" type="xs:positiveInteger" use="required" />
    <xs:attribute name="role" type="RoleType" use="optional" />
  </xs:complexType>

  <xs:element name="students">
    <xs:complexType>
      <xs:sequence>
        <xs:element name="student" type="StudentType" maxOccurs="unbounded" />
      </xs:sequence>
    </xs:complexType>
  </xs:element>
</xs:schema>`;

const goodXml = `<students>
  <student id="1" role="student">
    <name>Yassir</name>
    <age>23</age>
    <code>WI101</code>
  </student>
</students>`;

const badXml = `<students>
  <student role="guest">
    <name>Ali</name>
    <age>12</age>
    <code>bad</code>
    <extra>oops</extra>
  </student>
</students>`;

console.log("\n=== 3. CONTRACT VALIDATION (VALID) ===");
const goodRes = validateXmlWithXsd(goodXml, contractXsd);
console.log(goodRes.valid ? "[PASS] valid=true" : `[FAIL] ${JSON.stringify(goodRes.errors)}`);

console.log("\n=== 4. CONTRACT VALIDATION (INVALID - SHOULD CATCH 5 ERRORS) ===");
const badRes = validateXmlWithXsd(badXml, contractXsd);
console.log(`valid=${badRes.valid}, errors=${badRes.errors.length}`);
for (const err of badRes.errors) {
  console.log(`- [${err.path}] ${err.message} (Ln ${err.line ?? "?"}, Col ${err.col ?? "?"})`);
}

console.log("\n=== 5. BONUS: XSD -> SAMPLE XML ===");
console.log(xsdToSampleXml(contractXsd).xml);