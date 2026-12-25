import express from "express";
import cors from "cors";
import { convertAuto } from "./converter.js";

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: "50mb" }));

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    engine: "auto-parser",
    libraries: ["fast-xml-parser", "js-yaml", "express"],
    supportedModes: [
      "xml-to-json",
      "json-to-xml",
      "xml-to-yaml",
      "yaml-to-xml",
      "xml-to-xsd",
      "xsd-to-xml",
      "validate",
      "format-xml",
    ],
  });
});

app.post("/api/convert", (req, res) => {
  const { modeId, input, xsdInput = "", options } = req.body || {};
  const safeXsd = typeof xsdInput === "string" ? xsdInput : "";

  if (!modeId || typeof input !== "string") {
    return res.status(400).json({
      ok: false,
      error: {
        source: "BadRequestError",
        message: "Request body must include modeId and string input.",
      },
    });
  }

  if (input.trim() === "" || (modeId === "validate" && safeXsd.trim() === "")) {
    return res.json({ ok: true, empty: true });
  }

  try {
    const result = convertAuto(modeId, input, options, safeXsd);
    console.log(`[AUTO] ${modeId} — ${result.durationMs} ms (${result.engine})`);
    return res.json({ ok: true, ...result });
  } catch (err) {
    console.log(`[AUTO ERR] ${modeId} — ${err.name}: ${err.message}`);
    const statusCode = err.name === "UnsupportedModeError" ? 422 : 400;
    return res.status(statusCode).json({
      ok: false,
      error: {
        source: err.name || "Error",
        target: err.name === "SchemaError" ? "xsd" : "xml",
        message: err.message,
        line: err.line,
        col: err.col,
      },
    });
  }
});

app.listen(PORT, () => {
  console.log(`auto-parser listening on http://localhost:${PORT}`);
});