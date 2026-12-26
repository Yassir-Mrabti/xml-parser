import { useState, useEffect, useRef, useMemo } from "react";
import {
  xmlToJson,
  jsonToXml,
  formatXml,
  xmlToYaml,
  yamlToXml,
  xmlToXsd,
  validateXmlWithXsd,
  xsdToSampleXml,
  XmlSyntaxError,
  YamlSyntaxError,
  SchemaError,
} from "@engine/index.js";
import TokensTable from "./components/TokensTable.jsx";
import AstNode from "./components/AstNode.jsx";
import CodeEditor from "./components/CodeEditor.jsx";
import CustomSelect from "./components/CustomSelect.jsx";
import UploadProgressModal from "./components/UploadProgressModal.jsx";

const SAMPLE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Sample document -->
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

const SAMPLE_FORMAT_XML = `<users><user id="1" role="admin">Yassir</user><empty></empty><bio><name>Sara</name><age>22</age></bio></users>`;

const SAMPLE_JSON = `{
  "course": "Interoperability",
  "credits": 3,
  "topics": ["REST", "XML", "XSD"],
  "note": {
    "#content": [
      { "#text": "Salam " },
      { "b": "Yassir" },
      { "#text": " labas" }
    ]
  }
}`;

const SAMPLE_YAML = `# Course metadata
course:
  name: "Interoperability: XML & YAML"
  credits: 3
  active: true
  tags: [REST, XML, XSD]
  modules:
    - code: M1
      title: REST
    - code: M2
      title: XSD`;

const SAMPLE_XSD = `<?xml version="1.0" encoding="UTF-8"?>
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

const SAMPLE_VALIDATE_XML = `<students>
  <student id="1" role="student">
    <name>Yassir</name>
    <age>23</age>
    <code>WI101</code>
  </student>
</students>`;

const MODES = [
  { id: "xml-to-json", label: "XML → JSON", group: "convert", inputLabel: "XML Input", sample: SAMPLE_XML, accept: ".xml" },
  { id: "json-to-xml", label: "JSON → XML", group: "convert", inputLabel: "JSON Input", sample: SAMPLE_JSON, accept: ".json" },
  { id: "xml-to-yaml", label: "XML → YAML", group: "convert", inputLabel: "XML Input", sample: SAMPLE_XML, accept: ".xml" },
  { id: "yaml-to-xml", label: "YAML → XML", group: "convert", inputLabel: "YAML Input", sample: SAMPLE_YAML, accept: ".yaml,.yml" },
  { id: "xml-to-xsd", label: "XML → XSD", group: "schema", inputLabel: "XML Input", sample: SAMPLE_XML, accept: ".xml" },
  { id: "validate", label: "Validate XSD", group: "schema", inputLabel: "XML Document", sample: SAMPLE_VALIDATE_XML, accept: ".xml" },
  { id: "xsd-to-xml", label: "XSD → XML", group: "schema", inputLabel: "XSD Schema", sample: SAMPLE_XSD, accept: ".xsd,.xml" },
  { id: "format-xml", label: "Format XML", group: "tools", inputLabel: "XML Input", sample: SAMPLE_FORMAT_XML, accept: ".xml" },
];

const SWAP_MAP = {
  "xml-to-json": "json-to-xml",
  "json-to-xml": "xml-to-json",
  "xml-to-yaml": "yaml-to-xml",
  "yaml-to-xml": "xml-to-yaml",
  "xml-to-xsd": "xsd-to-xml",
  "xsd-to-xml": "xml-to-xsd",
};

const AUTO_API_URL = "http://localhost:3001";
const AUTO_MODES = new Set([
  "xml-to-json",
  "json-to-xml",
  "xml-to-yaml",
  "yaml-to-xml",
  "xml-to-xsd",
  "xsd-to-xml",
  "validate",
  "format-xml",
]);

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 5 MB

function getFileExtension(filename) {
  const idx = filename.lastIndexOf(".");
  return idx === -1 ? "" : filename.slice(idx).toLowerCase();
}

function hasBinaryChars(text) {
  // Flags null bytes and binary control chars while allowing \t, \n, \r
  return /[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(text);
}

function getOutputMeta(modeId) {
  switch (modeId) {
    case "xml-to-json":
      return { filename: "converted.json", mime: "application/json" };
    case "xml-to-yaml":
      return { filename: "converted.yaml", mime: "application/x-yaml" };
    case "xml-to-xsd":
      return { filename: "schema.xsd", mime: "application/xml" };
    case "validate":
      return { filename: "validation-report.json", mime: "application/json" };
    default:
      return { filename: "output.xml", mime: "application/xml" };
  }
}

function getAstStats(node) {
  if (!node) return { nodes: 0, depth: 0 };
  if (!Array.isArray(node.children) || node.children.length === 0) {
    return { nodes: 1, depth: 1 };
  }
  let nodes = 1;
  let maxChildDepth = 0;
  for (const child of node.children) {
    const childStats = getAstStats(child);
    nodes += childStats.nodes;
    if (childStats.depth > maxChildDepth) maxChildDepth = childStats.depth;
  }
  return { nodes, depth: 1 + maxChildDepth };
}

function getXmlTokensSafe(xmlText, pretty = true) {
  try {
    return formatXml(xmlText, { pretty, indent: 2 }).tokens || [];
  } catch {
    return [];
  }
}

function computeConversion(modeId, input, xsdInput, options) {
  if (input.trim() === "" || (modeId === "validate" && xsdInput.trim() === "")) {
    return { empty: true };
  }

  try {
    if (modeId === "xml-to-json") {
      const res = xmlToJson(input, {
        pretty: options.pretty,
        indent: 2,
        keepWhitespace: options.keepWhitespace,
      });
      return {
        output: res.json,
        tokens: res.tokens,
        ast: res.ast,
        astLabel: "Parsed XML AST",
        errors: [],
        status: { tone: "ok", text: `OK — ${res.tokens.length} tokens parsed` },
        isError: false,
      };
    }

    if (modeId === "json-to-xml") {
      const res = jsonToXml(input, {
        pretty: options.pretty,
        indent: 2,
        includeDeclaration: options.includeDeclaration,
        rootName: options.rootName.trim() || "root",
      });
      return {
        output: res.xml,
        tokens: getXmlTokensSafe(res.xml, options.pretty),
        ast: res.ast,
        astLabel: "Generated XML AST",
        errors: [],
        status: { tone: "ok", text: "OK — JSON serialized to XML" },
        isError: false,
      };
    }

    if (modeId === "xml-to-yaml") {
      const res = xmlToYaml(input, {
        indent: 2,
        includeComments: options.includeComments,
        keepWhitespace: options.keepWhitespace,
      });
      return {
        output: res.yaml,
        tokens: res.tokens,
        ast: res.ast,
        astLabel: "Parsed XML AST",
        errors: [],
        status: { tone: "ok", text: `OK — ${res.tokens.length} tokens parsed` },
        isError: false,
      };
    }

    if (modeId === "yaml-to-xml") {
      const res = yamlToXml(input, {
        pretty: options.pretty,
        indent: 2,
        includeDeclaration: options.includeDeclaration,
        rootName: options.rootName.trim() || "root",
      });
      return {
        output: res.xml,
        tokens: getXmlTokensSafe(res.xml, options.pretty),
        ast: res.ast,
        astLabel: "Generated XML AST",
        errors: [],
        status: { tone: "ok", text: "OK — YAML serialized to XML" },
        isError: false,
      };
    }

    if (modeId === "xml-to-xsd") {
      const res = xmlToXsd(input, {
        prefix: options.xsdPrefix,
        pretty: options.pretty,
        indent: 2,
      });
      return {
        output: res.xsd,
        tokens: res.tokens,
        ast: res.ast,
        astLabel: "Source XML AST",
        errors: [],
        status: { tone: "ok", text: `OK — XSD inferred (${options.xsdPrefix}:)` },
        isError: false,
      };
    }

    if (modeId === "format-xml") {
      const res = formatXml(input, {
        pretty: options.pretty,
        indent: 2,
        includeDeclaration: options.includeDeclaration,
        includeComments: options.includeComments,
      });
      return {
        output: res.xml,
        tokens: res.tokens,
        ast: res.ast,
        astLabel: "Parsed XML AST",
        errors: [],
        status: {
          tone: "ok",
          text: options.pretty ? "OK — well-formed XML formatted" : "OK — XML minified",
        },
        isError: false,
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
        status: res.valid
          ? { tone: "ok", text: "VALID — XML matches XSD contract" }
          : { tone: "error", text: `INVALID — ${res.errors.length} schema error(s)` },
        isError: !res.valid,
      };
    }

   if (modeId === "xsd-to-xml") {
      const res = xsdToSampleXml(input, {
        includeOptional: options.includeOptional,
        pretty: options.pretty,
        indent: 2,
      });
      const sampleTokens = res.tokens?.length
        ? res.tokens
        : res.xsdTokens?.length
          ? res.xsdTokens
          : getXmlTokensSafe(res.xml, options.pretty);
      return {
        output: res.xml,
        tokens: sampleTokens,
        ast: res.sampleAst,
        astLabel: "Generated Sample XML AST",
        errors: [],
        status: {
          tone: "ok",
          text: `OK — sample XML generated (${sampleTokens.length} tokens)`,
        },
        isError: false,
      };
    }

    return { empty: true };
  } catch (err) {
    const isKnown =
      err instanceof XmlSyntaxError ||
      err instanceof YamlSyntaxError ||
      err instanceof SchemaError;

    return {
      output: "",
      tokens: [],
      ast: null,
      astLabel: "Parsed AST",
      errors: [
        {
          source: isKnown ? err.name : "Error",
          target: err instanceof SchemaError ? "xsd" : "xml",
          message: err.message,
          line: err.line,
          col: err.col,
        },
      ],
      status: { tone: "error", text: err.name || "Conversion error" },
      isError: true,
    };
  }
}

function PixelDots({ className = "" }) {
  const pattern = [
    1, 0, 1, 1, 0, 1,
    0, 1, 1, 0, 1, 0,
    1, 1, 0, 1, 1, 1,
    0, 1, 0, 1, 0, 0,
  ];
  return (
    <div
      aria-hidden="true"
      className={`grid grid-cols-6 gap-1 w-fit ${className}`}
    >
      {pattern.map((on, i) => (
        <span
          key={i}
          className={`w-1.5 h-1.5 rounded-[2px] ${on ? "bg-white/85" : "bg-white/15"}`}
        />
      ))}
    </div>
  );
}

export default function App() {
  const [modeId, setModeId] = useState("xml-to-json");
  const [input, setInput] = useState(SAMPLE_XML);
  const [xsdInput, setXsdInput] = useState(SAMPLE_XSD);
  const [activeTab, setActiveTab] = useState("result");
  const [showSpecs, setShowSpecs] = useState(false);

  const [output, setOutput] = useState("");
  const [tokens, setTokens] = useState([]);
  const [ast, setAst] = useState(null);
  const [astLabel, setAstLabel] = useState("Parsed AST");
  const [errors, setErrors] = useState([]);
  const [status, setStatus] = useState(null);
  const [copied, setCopied] = useState(false);

  const [autoConvert, setAutoConvert] = useState(true);
  const [engine, setEngine] = useState("manual"); // "manual" | "auto"
  const [autoServerOnline, setAutoServerOnline] = useState(null);
  const [shortcutPulse, setShortcutPulse] = useState(false);

  const isTypingRef = useRef(false);
  const fileInputRef = useRef(null);
  const xsdFileInputRef = useRef(null);
  const pulseTimerRef = useRef(null);
  const handleRunRef = useRef(null);
  const runAbortRef = useRef(null);

  const pendingUploadFinishRef = useRef(false);
  const uploadCloseTimerRef = useRef(null);

  const [upload, setUpload] = useState({
    open: false,
    fileName: "",
    progress: 0,
    status: "uploading",
  });
  const [options, setOptions] = useState({
    pretty: true,
    includeDeclaration: true,
    includeComments: true,
    keepWhitespace: false,
    includeOptional: true,
    rootName: "root",
    xsdPrefix: "xs",
  });

  const currentMode = MODES.find((m) => m.id === modeId) || MODES[0];
  const canSwap = Boolean(SWAP_MAP[modeId]);
  const astStats = getAstStats(ast);

  const xmlErrorLines = errors
    .filter((e) => e.target !== "xsd" && e.line !== undefined)
    .map((e) => e.line);
  const xsdErrorLines = errors
    .filter((e) => e.target === "xsd" && e.line !== undefined)
    .map((e) => e.line);

  function clearOutput() {
    setCopied(false);
    setOutput("");
    setTokens([]);
    setAst(null);
    setErrors([]);
    setStatus(null);
  }

  function applyResult(res, { switchTab = false } = {}) {
    setCopied(false);

    if (res.empty) {
      setOutput("");
      setTokens([]);
      setAst(null);
      setErrors([]);
      setStatus(null);
      return;
    }

    setOutput(res.output);
    setTokens(res.tokens);
    setAst(res.ast);
    setAstLabel(res.astLabel);
    setErrors(res.errors);
    setStatus(res.status);

    if (switchTab) {
      setActiveTab(res.isError ? "errors" : "result");
    }
  }

  function runManualTimed(mode, text, xsd, opts) {
    const start = performance.now();
    const res = computeConversion(mode, text, xsd, opts);
    const ms = Number((performance.now() - start).toFixed(3));
    if (!res.empty && res.status) {
      res.status = { ...res.status, text: `${res.status.text} · ${ms} ms` };
    }
    return res;
  }

  async function runAutoEngine(
    mode,
    text,
    opts,
    { switchTab = false, signal, xsdText = xsdInput } = {}
  ) {
    if (text.trim() === "" || (mode === "validate" && xsdText.trim() === "")) {
      applyResult({ empty: true });
      return;
    }

    if (!AUTO_MODES.has(mode)) {
      applyResult(
        {
          output: "",
          tokens: [],
          ast: null,
          astLabel: "AST unavailable in Auto mode",
          errors: [
            {
              source: "UnsupportedModeError",
              target: "xml",
              message: `Mode "${mode}" is only available in Manual JS.`,
            },
          ],
          status: { tone: "error", text: "Mode requires Manual JS engine" },
          isError: true,
        },
        { switchTab }
      );
      return;
    }

    try {
      const response = await fetch(`${AUTO_API_URL}/api/convert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          modeId: mode,
          input: text,
          xsdInput: xsdText,
          options: opts,
        }),
        signal,
      });

      const data = await response.json();
      setAutoServerOnline(true);

      if (data.empty) {
        applyResult({ empty: true });
        return;
      }

      if (!response.ok || !data.ok) {
        const err = data.error || {};
        applyResult(
          {
            output: "",
            tokens: [],
            ast: null,
            astLabel: "AST unavailable in Auto mode",
            errors: [
              {
                source: err.source || "Error",
                target: err.target || "xml",
                message: err.message || "Auto-parser request failed.",
                line: err.line,
                col: err.col,
              },
            ],
            status: { tone: "error", text: err.source || "Auto-parser error" },
            isError: true,
          },
          { switchTab }
        );
        return;
      }

      applyResult(
        {
          output: data.output,
          tokens: [],
          ast: null,
          astLabel: data.astLabel || "AST unavailable in Auto mode",
          errors: data.errors || [],
          status: {
            tone: data.isError ? "error" : "ok",
            text: `${data.statusText} · ${data.durationMs} ms`,
          },
          isError: Boolean(data.isError),
        },
        { switchTab }
      );
    } catch (err) {
      if (err.name === "AbortError") return;
      setAutoServerOnline(false);
      applyResult(
        {
          output: "",
          tokens: [],
          ast: null,
          astLabel: "Parsed AST",
          errors: [
            {
              source: "ServerOfflineError",
              target: "xml",
              message:
                "Could not reach auto-parser at http://localhost:3001. Run: cd auto-parser && npm start",
            },
          ],
          status: { tone: "error", text: "auto-parser server offline" },
          isError: true,
        },
        { switchTab }
      );
    }
  }

  //
  function finishUploadModal() {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setUpload((prev) =>
          prev.open ? { ...prev, progress: 100, status: "done" } : prev
        );
        clearTimeout(uploadCloseTimerRef.current);
        uploadCloseTimerRef.current = setTimeout(() => {
          setUpload((prev) => ({ ...prev, open: false }));
        }, 600);
      });
    });
  }
  //
  function handleRun() {
    isTypingRef.current = false;
    runAbortRef.current?.abort();
    if (engine === "auto") {
      const controller = new AbortController();
      runAbortRef.current = controller;
      runAutoEngine(modeId, input, options, {
        switchTab: true,
        signal: controller.signal,
        xsdText: xsdInput,
      });
    } else {
      const res = runManualTimed(modeId, input, xsdInput, options);
      applyResult(res, { switchTab: true });
    }
    setShortcutPulse(true);
    clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = setTimeout(() => setShortcutPulse(false), 600);
  }
  // Health check for auto-parser backend
  useEffect(() => {
    let cancelled = false;
    async function checkHealth() {
      try {
        const res = await fetch(`${AUTO_API_URL}/api/health`);
        if (!cancelled) setAutoServerOnline(res.ok);
      } catch {
        if (!cancelled) setAutoServerOnline(false);
      }
    }
    checkHealth();
    return () => {
      cancelled = true;
    };
  }, [engine]);

  // Global Ctrl+Enter / Cmd+Enter shortcut
  useEffect(() => {
    handleRunRef.current = handleRun;
  });

  useEffect(() => {
    function onGlobalKeyDown(e) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key === "Enter" &&
        !e.shiftKey &&
        !e.altKey &&
        !e.repeat
      ) {
        e.preventDefault();
        handleRunRef.current?.();
      }
    }
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => {
      window.removeEventListener("keydown", onGlobalKeyDown);
      clearTimeout(pulseTimerRef.current);
    };
  }, []);

  // Live auto-conversion (switches between Manual JS and Auto Node backend)
  useEffect(() => {
    if (!autoConvert) return;

    const controller = new AbortController();
    const delay = isTypingRef.current ? 200 : 0;

    const timer = setTimeout(async () => {
      isTypingRef.current = false;
      if (engine === "auto") {
        await runAutoEngine(modeId, input, options, {
          switchTab: false,
          signal: controller.signal,
          xsdText: xsdInput,
        });
      } else {
        const res = runManualTimed(modeId, input, xsdInput, options);
        applyResult(res, { switchTab: false });
      }

      if (!controller.signal.aborted && pendingUploadFinishRef.current) {
        pendingUploadFinishRef.current = false;
        finishUploadModal();
      }
    }, delay);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [autoConvert, engine, modeId, input, xsdInput, options]);

  function handleSelectEngine(nextEngine) {
    if (nextEngine === engine) return;
    runAbortRef.current?.abort();
    isTypingRef.current = false;
    setEngine(nextEngine);
    setActiveTab("result");
    clearOutput();
  }

  function handleSelectMode(nextId) {
    const next = MODES.find((m) => m.id === nextId);
    if (!next) return;
    isTypingRef.current = false;
    if (engine === "auto" && !AUTO_MODES.has(nextId)) {
      setEngine("manual");
    }
    setModeId(nextId);
    setInput(next.sample);
    if (nextId === "validate") setXsdInput(SAMPLE_XSD);
    setActiveTab("result");
    if (!autoConvert) clearOutput();
  }

  function handleSwap() {
    const nextId = SWAP_MAP[modeId];
    if (!nextId || !output) return;
    isTypingRef.current = false;
    if (engine === "auto" && !AUTO_MODES.has(nextId)) {
      setEngine("manual");
    }
    setModeId(nextId);
    setInput(output);
    setActiveTab("result");
    if (!autoConvert) clearOutput();
  }

  function showFileError(message, target = "main") {
    setCopied(false);
    setOutput("");
    setTokens([]);
    setAst(null);
    setErrors([
      {
        source: "FileFormatError",
        target: target === "xsd" ? "xsd" : "xml",
        message,
      },
    ]);
    setStatus({ tone: "error", text: "Invalid file format" });
    setActiveTab("errors");
  }

  function handleFileUpload(e, target = "main") {
      const file = e.target.files?.[0];
      if (!file) return;

      const accepted = (target === "xsd" ? ".xsd,.xml" : currentMode.accept)
        .split(",")
        .map((s) => s.trim().toLowerCase());
      const ext = getFileExtension(file.name);

      if (!accepted.includes(ext)) {
        showFileError(
          `Unsupported file extension "${ext || "none"}". Expected: ${accepted.join(", ")}.`,
          target
        );
        e.target.value = "";
        return;
      }

      if (file.size > MAX_UPLOAD_BYTES) {
        showFileError(
          `File is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Max allowed: ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`,
          target
        );
        e.target.value = "";
        return;
      }

      clearTimeout(uploadCloseTimerRef.current);
      pendingUploadFinishRef.current = false;
      setUpload({ open: true, fileName: file.name, progress: 0, status: "uploading" });

      const reader = new FileReader();

      reader.onprogress = (ev) => {
        if (ev.lengthComputable) {
          setUpload((prev) => ({
            ...prev,
            progress: Math.round((ev.loaded / ev.total) * 60),
          }));
        }
      };

      reader.onload = () => {
        setUpload((prev) => ({ ...prev, progress: 80, status: "parsing" }));
        setTimeout(() => {
          try {
            const text = String(reader.result ?? "");

            if (hasBinaryChars(text)) {
              setUpload((prev) => ({ ...prev, open: false }));
              showFileError(
                "Binary or invalid control characters detected. Please upload a plain text file.",
                target
              );
              return;
            }

            const prevText = target === "xsd" ? xsdInput : input;
            const isSameContent = prevText === text;

            isTypingRef.current = false;
            if (target === "xsd") {
              setXsdInput(text);
            } else {
              setInput(text);
            }

            if (autoConvert && !isSameContent) {
              pendingUploadFinishRef.current = true;
            } else {
              finishUploadModal();
            }
          } catch {
            pendingUploadFinishRef.current = false;
            setUpload((prev) => ({ ...prev, status: "error" }));
          }
        }, 260);
      };

      reader.onerror = () => {
        pendingUploadFinishRef.current = false;
        setUpload((prev) => ({ ...prev, status: "error" }));
      };

      reader.readAsText(file);
      e.target.value = "";
    }

  function handleDownload() {
    if (!output) return;
    const { filename, mime } = getOutputMeta(modeId);
    const blob = new Blob([output], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCopy() {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  function handleLoadSample() {
    isTypingRef.current = false;
    setInput(currentMode.sample);
    if (modeId === "validate") setXsdInput(SAMPLE_XSD);
  }

  function handleClear() {
    isTypingRef.current = false;
    setInput("");
    if (modeId === "validate") setXsdInput("");
    clearOutput();
  }

  function updateOption(key, value) {
    isTypingRef.current = false;
    setOptions((prev) => ({ ...prev, [key]: value }));
  }

  const tabs = [
    { id: "result", label: "Result" },
    { id: "tokens", label: `Tokens (${tokens.length})` },
    { id: "ast", label: "AST Tree" },
    { id: "errors", label: `Errors (${errors.length})` },
  ];

  const isXmlSource = [
    "xml-to-json",
    "xml-to-yaml",
    "xml-to-xsd",
    "format-xml",
  ].includes(modeId);
  const isXmlTarget = ["json-to-xml", "yaml-to-xml", "format-xml"].includes(modeId);

  const badgeStatusText = !status ? "READY" : status.tone === "ok" ? "VALID" : "ERR";

  return (
    <div className="min-h-screen bg-[#ECEEF4] canvas-dots text-[#0B0B0F] pb-10">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 pt-4 space-y-4">
        {/* TOP NAV: Brand + Black Pill Navbar + Engine Status Badge */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          {/* Playful orange brand mark */}
          <div className="flex items-center gap-2.5 bg-white border-2 border-[#0B0B0F] rounded-full pl-2 pr-4 py-1.5 shadow-[4px_4px_0_#0B0B0F]">
            <div className="w-8 h-8 rounded-full bg-[#FF5400] flex items-center justify-center text-white font-extrabold text-xs tracking-tighter">
              &lt;/&gt;
            </div>
            <div className="leading-tight">
              <span className="font-extrabold text-sm tracking-tight block">
                parse<span className="text-[#FF5400]">.lab</span>
              </span>
              <span className="text-[10px] font-semibold text-[#666C7E] uppercase tracking-wider block">
                XML Engine
              </span>
            </div>
          </div>

          {/* Iconic Black Pill Navbar */}
          <nav className="flex flex-wrap items-center gap-1 bg-[#0B0B0F] text-white rounded-full px-2 py-1.5 shadow-[4px_4px_0_#1A73FF]">
            {[
              { id: "convert", label: "Convert", target: "xml-to-json" },
              { id: "schema", label: "XSD Suite", target: "validate" },
              { id: "tools", label: "Formatter", target: "format-xml" },
            ].map((item) => {
              const active = currentMode.group === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectMode(item.target)}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold transition ${
                    active
                      ? "bg-[#C6FF00] text-[#0B0B0F]"
                      : "text-slate-300 hover:text-white hover:bg-white/10"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setShowSpecs(true)}
              className="px-4 py-1.5 rounded-full text-xs font-bold text-slate-300 hover:text-white hover:bg-white/10 transition"
            >
              Specs
            </button>
          </nav>

          {/* Right Black Pill Status */}
          <div className="hidden sm:flex items-center gap-2 bg-[#0B0B0F] text-white rounded-full px-4 py-2 text-xs font-bold shadow-[4px_4px_0_#62E0C6]">
            <span
              className={`w-2 h-2 rounded-full ${
                engine === "auto" ? "bg-[#1A73FF]" : "bg-[#C6FF00]"
              } animate-pulse`}
            />
            <span>
              {engine === "manual" ? "Pure JS · 0 Parsers" : "Node.js · Libraries"}
            </span>
          </div>
        </header>

        {/* COMPACT BENTO STRIP */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Electric Blue Bento Block */}
          <div className="lg:col-span-5 relative overflow-hidden bg-[#1A73FF] text-white border-2 border-[#0B0B0F] rounded-[28px] px-6 py-4 shadow-[5px_5px_0_#0B0B0F] flex flex-col justify-between gap-3">
            <PixelDots className="absolute top-3 right-4 opacity-90" />
            <div>
              <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight uppercase leading-none">
                XML Parser Lab
              </h1>
              <p className="text-xs text-blue-100 mt-1.5 font-medium max-w-md">
                Input → Tokenizer → Stack AST → JSON, YAML &amp; XSD with exact line/column diagnostics.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
              <span className="px-2.5 py-0.5 rounded-full bg-white text-[#0B0B0F]">@attr</span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/40">#text</span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/40">#content</span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#0B0B0F] text-[#C6FF00]">
                {engine === "manual" ? "Manual Engine" : "Node API"}
              </span>
            </div>
          </div>

          {/* Playful Tilted Metric Stickers */}
          <div className="lg:col-span-3 grid grid-cols-3 gap-2.5 items-center py-1">
            <div className="bg-[#C6FF00] border-2 border-[#0B0B0F] rounded-[22px] p-3 text-center shadow-[4px_4px_0_#0B0B0F] -rotate-2 hover:rotate-0 transition-transform">
              <div className="text-xl font-extrabold leading-none">
                {tokens.length || astStats.nodes}
              </div>
              <div className="text-[10px] font-bold uppercase tracking-wider mt-1">
                {tokens.length ? "Tokens" : "Nodes"}
              </div>
            </div>

            <div className="bg-[#8E2D8B] text-white border-2 border-[#0B0B0F] rounded-[22px] p-3 text-center shadow-[4px_4px_0_#0B0B0F] rotate-2 hover:rotate-0 transition-transform">
              <div className="text-xl font-extrabold leading-none">{astStats.depth}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider mt-1">
                Depth
              </div>
            </div>

            <div
              className={`border-2 border-[#0B0B0F] rounded-[22px] p-3 text-center shadow-[4px_4px_0_#0B0B0F] -rotate-1 hover:rotate-0 transition-transform ${
                !status
                  ? "bg-white text-[#0B0B0F]"
                  : status.tone === "ok"
                    ? "bg-[#62E0C6] text-[#0B0B0F]"
                    : "bg-[#FF5400] text-white"
              }`}
            >
              <div className="text-lg font-extrabold leading-none">{badgeStatusText}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider mt-1">
                Status
              </div>
            </div>
          </div>

          {/* Solid Black Action Card */}
          <div className="lg:col-span-4 bg-[#0B0B0F] text-white border-2 border-[#0B0B0F] rounded-[28px] px-5 py-4 shadow-[5px_5px_0_#1A73FF] flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoConvert}
                  onChange={(e) => {
                    isTypingRef.current = false;
                    setAutoConvert(e.target.checked);
                  }}
                  className="sr-only"
                />
                <span
                  className={`w-9 h-5 rounded-full p-0.5 flex items-center transition ${
                    autoConvert ? "bg-[#C6FF00] justify-end" : "bg-white/20 justify-start"
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-[#0B0B0F] block" />
                </span>
                <span className="text-xs font-bold tracking-wide">
                  Live auto-convert
                </span>
              </label>

              <button
                type="button"
                onClick={handleRun}
                title="Run conversion / validation (Ctrl+Enter)"
                className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-md font-mono text-[10px] border transition ${
                  shortcutPulse
                    ? "bg-[#C6FF00] text-[#0B0B0F] border-[#C6FF00] font-bold"
                    : "bg-white/5 text-slate-300 border-white/20 hover:bg-white/15"
                }`}
              >
                {shortcutPulse ? "Ran ✓" : "Ctrl+Enter"}
              </button>
            </div>

            <div className="inline-flex items-center p-1 rounded-full bg-white/10 border border-white/15 w-fit">
              <button
                type="button"
                onClick={() => handleSelectEngine("manual")}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition ${
                  engine === "manual"
                    ? "bg-[#C6FF00] text-[#0B0B0F]"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                Manual JS
              </button>
              <button
                type="button"
                onClick={() => handleSelectEngine("auto")}
                className={`px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 transition ${
                  engine === "auto"
                    ? "bg-[#1A73FF] text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    autoServerOnline ? "bg-[#C6FF00]" : "bg-[#FF5400]"
                  }`}
                />
                Auto (Node)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleLoadSample}
                className="px-3.5 py-2 rounded-full text-xs font-bold bg-white/10 text-white border border-white/20 hover:bg-white/20 transition"
              >
                Sample
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="px-3.5 py-2 rounded-full text-xs font-bold bg-white/5 text-slate-300 border border-white/15 hover:bg-white/15 transition"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={handleRun}
                className="ml-auto px-5 py-2 rounded-full text-xs font-extrabold uppercase tracking-wider bg-[#C6FF00] text-[#0B0B0F] hover:bg-[#d6ff4d] active:translate-y-px transition shadow-[3px_3px_0_#FF5400]"
              >
                {modeId === "validate" ? "Validate →" : "Convert →"}
              </button>
            </div>
          </div>
        </section>

        {/* MODE SELECTOR + OPTIONS BAR */}
        <section className="bg-white border-2 border-[#0B0B0F] rounded-[24px] px-4 py-3 shadow-[4px_4px_0_#0B0B0F] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {MODES.map((m) => {
              const isActive = modeId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectMode(m.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold border-2 transition ${
                    isActive
                      ? "bg-[#0B0B0F] text-[#C6FF00] border-[#0B0B0F] -translate-y-px shadow-[2px_2px_0_#1A73FF]"
                      : "bg-[#F5F6FA] text-[#0B0B0F] border-transparent hover:border-[#0B0B0F]/30 hover:bg-white"
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#2E323D] pl-1">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={options.pretty}
                onChange={(e) => updateOption("pretty", e.target.checked)}
                className="accent-[#1A73FF] w-3.5 h-3.5"
              />
              Pretty
            </label>

            {isXmlTarget && (
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.includeDeclaration}
                  onChange={(e) => updateOption("includeDeclaration", e.target.checked)}
                  className="accent-[#1A73FF] w-3.5 h-3.5"
                />
                &lt;?xml?&gt;
              </label>
            )}

            {(modeId === "xml-to-yaml" || modeId === "format-xml") && (
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.includeComments}
                  onChange={(e) => updateOption("includeComments", e.target.checked)}
                  className="accent-[#1A73FF] w-3.5 h-3.5"
                />
                Comments
              </label>
            )}

            {isXmlSource && modeId !== "xml-to-xsd" && modeId !== "format-xml" && (
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.keepWhitespace}
                  onChange={(e) => updateOption("keepWhitespace", e.target.checked)}
                  className="accent-[#1A73FF] w-3.5 h-3.5"
                />
                Whitespace
              </label>
            )}

            {modeId === "xsd-to-xml" && (
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.includeOptional}
                  onChange={(e) => updateOption("includeOptional", e.target.checked)}
                  className="accent-[#1A73FF] w-3.5 h-3.5"
                />
                Optional fields
              </label>
            )}

            {(modeId === "json-to-xml" || modeId === "yaml-to-xml") && (
              <label
                className="flex items-center gap-1.5"
                title="Only used when input has multiple top-level keys, an array, or a single scalar value"
              >
                Root:
                <input
                  type="text"
                  placeholder="root"
                  value={options.rootName}
                  onChange={(e) => updateOption("rootName", e.target.value)}
                  className="w-20 px-2.5 py-1 rounded-full border-2 border-[#0B0B0F]/20 focus:border-[#1A73FF] focus:outline-none font-mono text-xs bg-[#F5F6FA]"
                />
              </label>
            )}

            {modeId === "xml-to-xsd" && (
              <div className="flex items-center gap-1.5">
                <span>Prefix:</span>
                <CustomSelect
                  ariaLabel="XSD namespace prefix"
                  value={options.xsdPrefix}
                  onChange={(val) => updateOption("xsdPrefix", val)}
                  options={[
                    { value: "xs", label: "xs", hint: "W3C" },
                    { value: "xsd", label: "xsd", hint: "SOAP" },
                  ]}
                />
              </div>
            )}
          </div>
        </section>

        {/* WORKSPACE: White Editor Card (Left) + Obsidian Output Card (Right) */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {/* Input Column */}
          <div className="flex flex-col gap-4">
            <div className="bg-white border-2 border-[#0B0B0F] rounded-[28px] overflow-hidden shadow-[6px_6px_0_#0B0B0F] flex flex-col">
              <div className="px-4 py-2.5 bg-[#F5F6FA] border-b-2 border-[#0B0B0F] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#1A73FF] text-white text-[11px] font-bold uppercase tracking-wide">
                    {currentMode.inputLabel}
                  </span>
                  <span className="text-[11px] font-mono text-[#666C7E]">
                    {input.length} chars
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={currentMode.accept}
                    onChange={(e) => handleFileUpload(e, "main")}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1 rounded-full text-[11px] font-bold bg-white border-2 border-[#0B0B0F] hover:bg-[#C6FF00] transition"
                  >
                    Upload
                  </button>
                  {canSwap && (
                    <button
                      type="button"
                      disabled={!output}
                      onClick={handleSwap}
                      title="Swap output back into input"
                      className="px-3 py-1 rounded-full text-[11px] font-bold bg-[#0B0B0F] text-[#C6FF00] hover:bg-[#1A73FF] hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition"
                    >
                      ⇄ Swap
                    </button>
                  )}
                </div>
              </div>

              <CodeEditor
                value={input}
                onChange={(e) => {
                  isTypingRef.current = true;
                  setInput(e.target.value);
                }}
                placeholder={`Paste your ${currentMode.inputLabel} here...`}
                errorLines={xmlErrorLines}
                heightClass={modeId === "validate" ? "h-[245px]" : "h-[520px]"}
              />
            </div>

            {modeId === "validate" && (
              <div className="bg-white border-2 border-[#0B0B0F] rounded-[28px] overflow-hidden shadow-[6px_6px_0_#0B0B0F] flex flex-col">
                <div className="px-4 py-2.5 bg-[#F5F6FA] border-b-2 border-[#0B0B0F] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#8E2D8B] text-white text-[11px] font-bold uppercase tracking-wide">
                      XSD Schema Contract
                    </span>
                    <span className="text-[11px] font-mono text-[#666C7E]">
                      {xsdInput.length} chars
                    </span>
                  </div>
                  <input
                    ref={xsdFileInputRef}
                    type="file"
                    accept=".xsd,.xml"
                    onChange={(e) => handleFileUpload(e, "xsd")}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => xsdFileInputRef.current?.click()}
                    className="px-3 py-1 rounded-full text-[11px] font-bold bg-white border-2 border-[#0B0B0F] hover:bg-[#C6FF00] transition"
                  >
                    Upload XSD
                  </button>
                </div>

                <CodeEditor
                  value={xsdInput}
                  onChange={(e) => {
                    isTypingRef.current = true;
                    setXsdInput(e.target.value);
                  }}
                  placeholder="Paste your XSD schema here..."
                  errorLines={xsdErrorLines}
                  heightClass="h-[218px]"
                />
              </div>
            )}
          </div>

          {/* Obsidian Output Column */}
          <div className="bg-[#0D0D12] border-2 border-[#0B0B0F] rounded-[28px] overflow-hidden shadow-[6px_6px_0_#1A73FF] flex flex-col h-[576px]">
            <div className="shrink-0 px-4 py-2.5 bg-[#14141C] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {tabs.map((tab) => {
                  const hasErr = tab.id === "errors" && errors.length > 0;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${
                        isActive
                          ? hasErr
                            ? "bg-[#FF5400] text-white"
                            : "bg-[#C6FF00] text-[#0B0B0F]"
                          : hasErr
                            ? "bg-[#FF5400]/20 text-[#FF8B57] border border-[#FF5400]/60 hover:bg-[#FF5400]/30"
                            : "bg-white/5 text-slate-300 hover:bg-white/15"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {output && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold transition ${
                      copied
                        ? "bg-[#62E0C6] text-[#0B0B0F]"
                        : "bg-white/10 text-white hover:bg-white/20"
                    }`}
                  >
                    {copied ? "Copied!" : "Copy"}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="px-3 py-1.5 rounded-full text-xs font-bold bg-[#1A73FF] text-white hover:bg-[#3b88ff] transition"
                  >
                    Download
                  </button>
                </div>
              )}
            </div>

            {status && (
              <div
                className={`shrink-0 px-4 py-2 text-xs font-bold flex items-center gap-2 border-b ${
                  status.tone === "ok"
                    ? "bg-[#62E0C6]/15 text-[#7EF0D8] border-[#62E0C6]/25"
                    : "bg-[#FF5400]/20 text-[#FFA070] border-[#FF5400]/40"
                }`}
              >
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                    engine === "auto"
                      ? "bg-[#1A73FF] text-white"
                      : "bg-[#C6FF00] text-[#0B0B0F]"
                  }`}
                >
                  {engine === "auto" ? "AUTO" : "MANUAL"}
                </span>
                <span
                  className={`w-2 h-2 rounded-full ${
                    status.tone === "ok" ? "bg-[#62E0C6]" : "bg-[#FF5400]"
                  }`}
                />
                {status.text}
              </div>
            )}

            <div className="dark-scroll flex-1 min-h-0 overflow-auto">
              {activeTab === "result" &&
                (output ? (
                  <pre className="p-5 text-[12.5px] font-mono leading-6 text-[#F2F4F8] whitespace-pre min-w-full w-fit">
                    {output}
                  </pre>
                ) : (
                  <div className="p-8 text-sm text-slate-400">
                    {errors.length > 0
                      ? "Check the Errors tab to locate the exact line and column."
                      : autoConvert
                        ? "Start typing, upload a file, or click Sample to convert live."
                        : `Click ${modeId === "validate" ? "Validate" : "Convert"} to inspect output, tokens, AST tree, and errors.`}
                  </div>
                ))}

              {activeTab === "tokens" && <TokensTable tokens={tokens} />}

              {activeTab === "ast" &&
                (ast ? (
                  <div className="p-4 space-y-2">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[10px] uppercase tracking-wider text-slate-300 font-bold">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#C6FF00]" />
                      {astLabel} · {astStats.nodes} nodes · depth {astStats.depth}
                    </div>
                    <div className="pt-1">
                      <AstNode node={ast} />
                    </div>
                  </div>
                ) : (
                  <div className="p-8 text-sm text-slate-400">
                    {engine === "auto"
                      ? "Tokens & AST Tree are only available in Manual JS mode."
                      : "No AST generated yet. Run a conversion or validation first."}
                  </div>
                ))}

              {activeTab === "errors" &&
                (errors.length > 0 ? (
                  <ul className="p-4 space-y-3">
                    {errors.map((err, idx) => (
                      <li
                        key={idx}
                        className="p-4 rounded-2xl bg-[#FF5400]/15 border-2 border-[#FF5400]/60 text-xs font-mono space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-[#FF5400] text-white text-[10px] font-bold uppercase tracking-wide">
                            {err.source}
                          </span>
                          {err.path && (
                            <span className="text-[#C6FF00] font-semibold">
                              {err.path}
                            </span>
                          )}
                          {(err.line !== undefined || err.col !== undefined) && (
                            <span className="text-slate-300 ml-auto bg-black/40 px-2 py-0.5 rounded-full text-[10px]">
                              Ln {err.line ?? "?"}, Col {err.col ?? "?"}
                            </span>
                          )}
                        </div>
                        <p className="text-[#FFD9C7] leading-relaxed">{err.message}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="p-8 text-sm font-bold text-[#62E0C6]">
                    Clean run — zero errors detected.
                  </div>
                ))}
            </div>
          </div>
        </section>
      </div>

      {/* ENGINE SPECS MODAL */}
      {showSpecs && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowSpecs(false)}
        >
          <div
            className="max-w-xl w-full bg-white border-2 border-[#0B0B0F] rounded-[28px] p-6 shadow-[8px_8px_0_#1A73FF] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-extrabold tracking-tight">
                Engine Architecture &amp; Rules
              </h2>
              <button
                type="button"
                onClick={() => setShowSpecs(false)}
                className="px-3 py-1 rounded-full bg-[#0B0B0F] text-[#C6FF00] text-xs font-bold"
              >
                Close
              </button>
            </div>

            <div className="bg-[#0B0B0F] text-white rounded-2xl p-4 font-mono text-xs space-y-1.5">
              <div className="text-[#C6FF00] font-bold">Pipeline Flow</div>
              <div>Input → Tokenizer → Stack Parser (AST) → Serializer / Validator</div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="bg-[#F5F6FA] border-2 border-[#0B0B0F]/15 rounded-2xl p-3.5 space-y-1">
                <div className="font-extrabold uppercase text-[11px] text-[#1A73FF]">
                  Mapping Conventions
                </div>
                <div><code>@attr</code> — XML attributes</div>
                <div><code>#text</code> — text with attributes</div>
                <div><code>#content</code> — ordered mixed content</div>
              </div>
              <div className="bg-[#F5F6FA] border-2 border-[#0B0B0F]/15 rounded-2xl p-3.5 space-y-1">
                <div className="font-extrabold uppercase text-[11px] text-[#8E2D8B]">
                  Core Capabilities
                </div>
                <div>XML ↔ JSON / YAML conversion</div>
                <div>XSD inference, sample gen &amp; validation</div>
                <div>Manual JS vs Node.js library engines</div>
              </div>
            </div>

            <p className="text-xs text-[#555B6E]">
              Pure JavaScript engine runs 100% client-side with zero external parser libraries, paired with an optional Node.js service (<code>fast-xml-parser</code> + <code>js-yaml</code>, plus shared XSD inference &amp; validation).
              Press <code>Ctrl + Enter</code> anywhere to run manually and jump to diagnostics.
            </p>
          </div>
        </div>
      )}
      <UploadProgressModal
        {...upload}
        onClose={() => setUpload((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}