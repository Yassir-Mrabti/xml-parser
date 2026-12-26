  # XML Parser Lab (`parse.lab`)

![JavaScript](https://img.shields.io/badge/Engine-Pure%20JavaScript-F7DF1E?logo=javascript&logoColor=0B0B0F)
![React](https://img.shields.io/badge/UI-React%20%2B%20Vite-1A73FF?logo=react&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Style-Tailwind%20CSS-06B6D4?logo=tailwindcss&logoColor=white)
![Node.js](https://img.shields.io/badge/Optional%20API-Node.js%20%28fast--xml--parser%20%2B%20js--yaml%29-339933?logo=node.js&logoColor=white)

Interactive web laboratory for **XML tokenization, AST parsing, format conversion (JSON / YAML), formatting, XSD schema inference, sample generation, and contract validation**, built with a dual-engine architecture comparing a zero-dependency pure JavaScript engine against an optional Node.js library backend.

---

## Academic Context

| Field | Details |
| :--- | :--- |
| **Program** | Master in Web Intelligence and Data Science (**WISD**) — Semester 1 (S1) |
| **Institution** | Faculté des Sciences Dhar El Mahraz (**FSDM**), Fès, Morocco |
| **Module** | Interoperability and Data Exchange |
| **Professor** | **Prof. El Habib Nfaoui** |
| **Author** | **Yassir Mrabti** |

---

## Objectives & Relation to Interoperability and Data Exchange

Modern distributed systems exchange structured data across heterogeneous platforms using XML, JSON, YAML, and formal schema contracts (XSD). **XML Parser Lab** turns the core theoretical concepts of the *Interoperability and Data Exchange* module into an inspectable, hands-on workbench:

- **Format interoperability:** Bidirectional conversion between XML, JSON, and YAML with deterministic, lossless conventions for attributes, text nodes, and ordered mixed content.
- **Contract-driven exchange:** Automatic XSD inference (`xs:` / `xsd:` for W3C and SOAP styles), contract validation against XSD rules (`simpleType`, `complexType`, restrictions, enumerations, patterns, ranges, required/optional attributes), and sample XML generation from schemas.
- **From-scratch parsing vs. library ecosystems:** Side-by-side comparison between a hand-written lexer/stack parser (zero external parser dependencies) and established Node.js libraries (`fast-xml-parser` and `js-yaml`).
- **Actionable diagnostics:** Exact line/column locations and XSD paths for syntax, schema, and validation errors.

---

## Architecture & Dual-Engine Design

### Processing Pipeline

```text
Input (XML / JSON / YAML / XSD)
        │
        ▼
  Tokenizer (Lexer)
        │
        ▼
  Stack Parser (AST)
        │
        ├──► Serializer (JSON / YAML / formatted or minified XML)
        ├──► Schema Engine (XSD inference / sample XML generation)
        └──► Validator (XML ↔ XSD contract checks + diagnostics)
```

### Engine Comparison

| Feature | Manual JS (`manual`) | Auto (`auto` — Node.js API) |
| :--- | :--- | :--- |
| **Execution** | 100% client-side in the browser | Local backend at `http://localhost:3001` |
| **Parser Stack** | Pure JS custom engine (0 parser libs via `@engine/index.js`) | `fast-xml-parser` & `js-yaml` + shared XSD engine |
| **Supported Modes** | All 8 modes | All 8 modes |
| **Tokens & AST Inspection** | Enabled (including generated XML tokens for `JSON → XML`, `YAML → XML`, and `XSD → XML`) | Disabled in UI (cleared to `0` / empty so inspection stays isolated to Manual JS) |
| **Timing & Health Check** | Client-side timing via `performance.now()` | Server `durationMs` + live `/api/health` indicator |
| **Concurrency Safety** | Synchronous execution | In-flight requests aborted via `AbortController` on engine switch or manual re-run |

---

## Supported Modes (8)

Grouped into three workspace categories (**Convert**, **XSD Suite**, **Formatter**):

| Category | Mode | Accepted Input | Output File | Bidirectional Swap |
| :--- | :--- | :--- | :--- | :---: |
| **Convert** | `XML → JSON` | `.xml` | `converted.json` | ⇄ `JSON → XML` |
| **Convert** | `JSON → XML` | `.json` | `output.xml` | ⇄ `XML → JSON` |
| **Convert** | `XML → YAML` | `.xml` | `converted.yaml` | ⇄ `YAML → XML` |
| **Convert** | `YAML → XML` | `.yaml`, `.yml` | `output.xml` | ⇄ `XML → YAML` |
| **XSD Suite** | `XML → XSD` | `.xml` | `schema.xsd` | ⇄ `XSD → XML` |
| **XSD Suite** | `Validate XSD` | `.xml` + `.xsd` / `.xml` | `validation-report.json` | — |
| **XSD Suite** | `XSD → XML` | `.xsd`, `.xml` | `output.xml` | ⇄ `XML → XSD` |
| **Formatter** | `Format XML` | `.xml` | `output.xml` | — |

### Data Mapping Conventions

To preserve XML semantics accurately during conversion:

| Convention | Purpose |
| :--- | :--- |
| `@attr` | Maps XML element attributes |
| `#text` | Represents text content when an element also carries attributes |
| `#content` | Preserves ordered **mixed content** (interleaved text and child elements) |

Example mixed content representation in JSON:

```json
{
  "note": {
    "#content": [
      { "#text": "Salam " },
      { "b": "Yassir" },
      { "#text": " labas" }
    ]
  }
}
```

---

## Inspection & Diagnostics

- **Result Tab:** Formatted output with **Copy** and **Download** actions (automatically using the appropriate filename and MIME type per mode).
- **Tokens Tab (`TokensTable.jsx`):** Color-coded token inspector with original index (`#`), Type badge, Name/Target, Attributes (`@k=v`) / Value, and `Ln:Col` coordinates. Supported token types:
  - `DECLARATION`, `COMMENT`, `OPEN_TAG`, `SELF_CLOSING_TAG`, `CLOSE_TAG`, `TEXT`
- **AST Tree Tab (`AstNode.jsx`):** Interactive, collapsible tree rendering `Document`, `Element`, `Text`, `Comment`, and `Declaration` nodes with attributes, child counts, and line/column metadata. Header badge reports total node count and tree depth.
- **Errors Tab:** Structured diagnostic cards highlighting exact source error types, XSD paths (for validation failures), messages, and `Ln:Col` coordinates, mirrored directly into error line highlights inside `CodeEditor`.
  - Handled error types: `XmlSyntaxError`, `YamlSyntaxError`, `SchemaError`, `XsdValidationError`, `FileFormatError`, `UnsupportedModeError`, and `ServerOfflineError`.

---

## Interactive Controls & Options

- **Live auto-convert:** Converts automatically as you type (200 ms debounce while typing; immediate on upload, option change, mode switch, or engine switch).
- **Manual run shortcut:** Press `Ctrl + Enter` (or `Cmd + Enter`) anywhere to execute immediately and jump to the `Result` or `Errors` tab.
- **Swap (`⇄`):** Feeds output directly back into the paired reverse conversion mode for quick round-trip verification.
- **Mode-aware options:**
  - `Pretty` — Toggle 2-space indentation vs. minified output
  - `<?xml?>` — Include/omit XML declaration (`JSON → XML`, `YAML → XML`, `Format XML`)
  - `Comments` — Preserve/strip XML comments (`XML → YAML`, `Format XML`)
  - `Whitespace` — Keep/trim insignificant whitespace (`XML → JSON`, `XML → YAML`)
  - `Optional fields` — Include optional elements/attributes in generated sample XML (`XSD → XML`)
  - `Root:` — Fallback wrapper element name (default `root`) when JSON/YAML input has multiple top-level keys, an array, or a scalar
  - `Prefix:` — Namespace prefix selector (`xs` for W3C, `xsd` for SOAP) in `XML → XSD`
- **Utilities:** Built-in `Sample` loader per mode, `Clear`, `Specs` modal (pipeline rules and conventions), and separate upload controls for main input and XSD schema contract.

---

## Performance Optimization & UX Engineering

The interface was stress-tested against large XML payloads (including a generated **2,000-order `orders-large.xml` file, ~1.3 MB, >9,000 tokens**) to eliminate browser freezes and state race conditions:

1. **Paginated & Searchable Tokens Table (`TokensTable.jsx`)**
   - Renders **100 rows per page** inside a fixed-height scrollable container with a sticky table header and pinned `Prev / Next` footer, keeping DOM size constant.
   - Resets scroll position to top when switching pages or searching and preserves each token's original global index (`#`).
   - Live filter searches across token `type`, `name`/`target`, `value`, attribute keys/values, and `line:col` **before** paginating (instant JS filtering without DOM lag).
2. **Lazy-Batched AST Tree (`AstNode.jsx`)**
   - Expands only the root level by default (`depth < 1`) so deeply nested or wide documents do not mount thousands of nodes at once.
   - Renders child nodes in **batches of 50** with an inline `Show N more (M left)` button per expanded node.
3. **Memoized Tree Statistics (`App.jsx`)**
   - Memoizes `getAstStats(ast)` via `useMemo` to prevent recursive AST traversals on every progress animation tick.
4. **Synchronized Upload Progress Modal (`UploadProgressModal.jsx`)**
   - Validates file extension against the active mode, enforces a **25 MB** upload limit (`MAX_UPLOAD_BYTES`), and rejects binary/control characters before ingestion.
   - Drives both the progress bar width and numeric percentage from the same `requestAnimationFrame` loop across explicit stages: **Reading file...** (0–60%), **Parsing content...** (80%), **Done!** (100%), or **Upload failed**.
   - Defers the `80% → 100%` transition and modal close (`pendingUploadFinishRef` + double `requestAnimationFrame`) until `autoConvert` finishes parsing and painting, preventing premature jumps on large files.
5. **Stale Request Cancellation (`App.jsx`)**
   - Cancels pending `fetch` calls via `AbortController` (`runAbortRef`) whenever switching between Manual JS and Auto (Node) or triggering a new run, and clears previous output immediately on engine change.

---

## Project Structure

```text
xml-parser-lab/
├── web/                                  # React + Vite + Tailwind CSS frontend
│   └── src/
│       ├── App.jsx                       # Workspace layout, dual-engine orchestration, upload sync
│       └── components/
│           ├── CodeEditor.jsx            # Input editor with line numbers & error line highlighting
│           ├── TokensTable.jsx           # Paginated (100/page) & searchable token inspector
│           ├── AstNode.jsx               # Collapsible, lazy-batched (50/batch) AST tree viewer
│           ├── CustomSelect.jsx          # Styled prefix selector (xs / xsd)
│           └── UploadProgressModal.jsx   # rAF-synced upload & parsing progress modal
├── auto-parser/                          # Optional Node.js API (fast-xml-parser + js-yaml)
└── @engine/index.js                      # Pure JS parser/serializer/validator module alias
```

---

## Optional Auto-Parser Backend API

When **Auto (Node)** mode is selected, the frontend communicates with `http://localhost:3001`:

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Health probe used to update the online/offline indicator in the engine switcher |
| `/api/convert` | `POST` | Accepts `{ modeId, input, xsdInput, options }` and returns `{ ok, output, errors, statusText, durationMs, isError }` (or `{ empty: true }` for blank input) |

---

## Getting Started

### Prerequisites

- **Node.js** and **npm** installed on your machine.

### 1. Start the Frontend (`web/`)

```bash
cd web
npm install
npm run dev
```

Open the local URL displayed by Vite in your browser. The **Manual JS** engine works immediately with no backend required.

### 2. Start the Optional Node.js Backend (`auto-parser/`)

To enable **Auto (Node)** mode for side-by-side library comparison:

```bash
cd auto-parser
npm install
npm start
```

The API server runs at `http://localhost:3001`.

### 3. Testing Large Payloads

Upload `orders.xml`, `orders.xsd`, or a large dataset such as `orders-large.xml` (~1.3 MB, >9,000 tokens) to observe:
- Smooth staged upload feedback (`Reading file...` → `Parsing content...` → `Done!`)
- Constant-time browsing and filtering inside the `Tokens` tab (100 rows/page)
- Responsive incremental expansion inside `AST Tree` (50 children/batch)
- Exact line/column and XSD path diagnostics under `Validate XSD`

---

## Suggested Final Workflow Check

- Use **Manual JS** when inspecting **Tokens**, **AST Tree**, or evaluating pure zero-dependency parsing logic.
- Switch to **Auto (Node)** to compare conversion output and execution timing against `fast-xml-parser` and `js-yaml`.
- Use **⇄ Swap** after converting XML → JSON / YAML / XSD to verify round-trip consistency.
