// Shared syntax error with line/column info for all engine layers
export class XmlSyntaxError extends Error {
  constructor(message, line, col) {
    super(`${message} (Ln ${line}, Col ${col})`);
    this.name = "XmlSyntaxError";
    this.line = line;
    this.col = col;
  }
}

export class YamlSyntaxError extends Error {
  constructor(message, line) {
    super(`${message} (Ln ${line})`);
    this.name = "YamlSyntaxError";
    this.line = line;
  }
}

export class SchemaError extends Error {
  constructor(message, line, col) {
    const loc =
      line !== undefined && col !== undefined ? ` (Ln ${line}, Col${col})` : "";
    super(`${message}${loc}`);
    this.name = "SchemaError";
    this.line = line;
    this.col = col;
  }
}