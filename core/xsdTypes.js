// Built-in W3C XML Schema primitive/derived types supported by the engine
export const BUILTIN_XSD_TYPES = new Set([
  "string",
  "normalizedString",
  "token",
  "anySimpleType",
  "anyType",
  "boolean",
  "integer",
  "int",
  "long",
  "short",
  "byte",
  "nonNegativeInteger",
  "positiveInteger",
  "nonPositiveInteger",
  "negativeInteger",
  "decimal",
  "float",
  "double",
  "date",
  "time",
  "dateTime",
  "anyURI",
  "Name",
  "NCName",
  "ID",
]);

const INT_TYPES = new Set([
  "integer",
  "int",
  "long",
  "short",
  "byte",
  "nonNegativeInteger",
  "positiveInteger",
  "nonPositiveInteger",
  "negativeInteger",
]);

const NUMERIC_TYPES = new Set([...INT_TYPES, "decimal", "float", "double"]);

const INT_LIMITS = {
  int: [-2147483648n, 2147483647n],
  long: [-9223372036854775808n, 9223372036854775807n],
  short: [-32768n, 32767n],
  byte: [-128n, 127n],
};

function isValidCalendarDate(year, month, day) {
  if (year === 0 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  // setUTCFullYear avoids JavaScript mapping years 0-99 to 1900-1999
  const d = new Date(Date.UTC(0, 0, 1));
  d.setUTCFullYear(year, month - 1, day);
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function isValidTimeParts(hour, minute, second) {
  if (hour === 24 && minute === 0 && second === 0) return true;
  return (
    hour >= 0 &&
    hour <= 23 &&
    minute >= 0 &&
    minute <= 59 &&
    second >= 0 &&
    second <= 59
  );
}

export function isValidXsdDate(str) {
  const m = str.match(
    /^(-?\d{4,})-(\d{2})-(\d{2})(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)?$/
  );
  if (!m) return false;
  return isValidCalendarDate(Number(m[1]), Number(m[2]), Number(m[3]));
}

export function isValidXsdTime(str) {
  const m = str.match(
    /^(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)?$/
  );
  if (!m) return false;
  return isValidTimeParts(Number(m[1]), Number(m[2]), Number(m[3]));
}

export function isValidXsdDateTime(str) {
  const m = str.match(
    /^(-?\d{4,})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)?$/
  );
  if (!m) return false;
  return (
    isValidCalendarDate(Number(m[1]), Number(m[2]), Number(m[3])) &&
    isValidTimeParts(Number(m[4]), Number(m[5]), Number(m[6]))
  );
}

/**
 * Infers the narrowest XSD built-in type name (without prefix) for a string value.
 * Values with leading zeros (e.g. "00123") stay "string" to protect codes/IDs.
 */
export function inferXsdType(rawValue) {
  const s = String(rawValue).trim();
  if (s === "") return "string";
  if (s === "true" || s === "false") return "boolean";
  if (/^-?(?:0|[1-9]\d*)$/.test(s)) return "integer";
  if (/^-?(?:0|[1-9]\d*)\.\d+$/.test(s)) return "decimal";
  if (isValidXsdDate(s)) return "date";
  if (isValidXsdDateTime(s)) return "dateTime";
  return "string";
}

/**
 * Merges multiple inferred XSD type names into the narrowest common type.
 */
export function widenXsdType(typeList) {
  const unique = new Set(typeList);
  if (unique.size === 0) return "string";
  if (unique.size === 1) return [...unique][0];
  if (unique.size === 2 && unique.has("integer") && unique.has("decimal")) {
    return "decimal";
  }
  return "string";
}

/**
 * Validates a string value against a built-in XSD type.
 */
export function validateBuiltinType(typeName, rawValue) {
  const trimmed = String(rawValue).trim();

  switch (typeName) {
    case "string":
    case "normalizedString":
    case "token":
    case "anySimpleType":
    case "anyType":
      return { ok: true };

    case "boolean":
      return trimmed === "true" ||
        trimmed === "false" ||
        trimmed === "1" ||
        trimmed === "0"
        ? { ok: true }
        : { ok: false, message: `Expected xs:boolean, got "${rawValue}"` };

    case "integer":
    case "int":
    case "long":
    case "short":
    case "byte":
    case "nonNegativeInteger":
    case "positiveInteger":
    case "nonPositiveInteger":
    case "negativeInteger": {
      if (!/^[+-]?\d+$/.test(trimmed)) {
        return { ok: false, message: `Expected xs:${typeName}, got "${rawValue}"` };
      }
      const n = BigInt(trimmed);
      if (INT_LIMITS[typeName]) {
        const [min, max] = INT_LIMITS[typeName];
        if (n < min || n > max) {
          return {
            ok: false,
            message: `Value "${rawValue}" is out of range for xs:${typeName}`,
          };
        }
      } else if (typeName === "nonNegativeInteger" && n < 0n) {
        return { ok: false, message: `Expected xs:nonNegativeInteger (>= 0), got "${rawValue}"` };
      } else if (typeName === "positiveInteger" && n <= 0n) {
        return { ok: false, message: `Expected xs:positiveInteger (> 0), got "${rawValue}"` };
      } else if (typeName === "nonPositiveInteger" && n > 0n) {
        return { ok: false, message: `Expected xs:nonPositiveInteger (<= 0), got "${rawValue}"` };
      } else if (typeName === "negativeInteger" && n >= 0n) {
        return { ok: false, message: `Expected xs:negativeInteger (< 0), got "${rawValue}"` };
      }
      return { ok: true };
    }

    case "decimal":
      return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)
        ? { ok: true }
        : { ok: false, message: `Expected xs:decimal, got "${rawValue}"` };

    case "float":
    case "double":
      return /^(?:INF|-INF|NaN|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)$/.test(
        trimmed
      )
        ? { ok: true }
        : { ok: false, message: `Expected xs:${typeName}, got "${rawValue}"` };

    case "date":
      return isValidXsdDate(trimmed)
        ? { ok: true }
        : { ok: false, message: `Expected xs:date (YYYY-MM-DD), got "${rawValue}"` };

    case "time":
      return isValidXsdTime(trimmed)
        ? { ok: true }
        : { ok: false, message: `Expected xs:time (HH:MM:SS), got "${rawValue}"` };

    case "dateTime":
      return isValidXsdDateTime(trimmed)
        ? { ok: true }
        : {
            ok: false,
            message: `Expected xs:dateTime (YYYY-MM-DDTHH:MM:SS), got "${rawValue}"`,
          };

    case "anyURI":
      return /[\s<>"{}|\\^`]/.test(trimmed)
        ? { ok: false, message: `Invalid xs:anyURI: "${rawValue}"` }
        : { ok: true };

    case "Name":
      return /^[A-Za-z_:][A-Za-z0-9_.:-]*$/.test(trimmed)
        ? { ok: true }
        : { ok: false, message: `Invalid xs:Name: "${rawValue}"` };

    case "NCName":
    case "ID":
      return /^[A-Za-z_][A-Za-z0-9_.-]*$/.test(trimmed)
        ? { ok: true }
        : { ok: false, message: `Invalid xs:${typeName}: "${rawValue}"` };

    default:
      return { ok: false, message: `Unsupported built-in XSD type: xs:${typeName}` };
  }
}

function compareValues(a, b, baseType) {
  if (INT_TYPES.has(baseType) && /^[+-]?\d+$/.test(a) && /^[+-]?\d+$/.test(b)) {
    const ba = BigInt(a);
    const bb = BigInt(b);
    return ba < bb ? -1 : ba > bb ? 1 : 0;
  }
  if (NUMERIC_TYPES.has(baseType)) {
    const na = Number(a);
    const nb = Number(b);
    if (Number.isNaN(na) || Number.isNaN(nb)) return null;
    return na < nb ? -1 : na > nb ? 1 : 0;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Validates collected xs:restriction facets against a value already verified for baseType.
 * Returns an array of error message strings.
 */
export function validateFacets(facets, baseType, rawValue) {
  const errors = [];
  const val = String(rawValue);
  const trimmed = val.trim();
  const isNumeric = NUMERIC_TYPES.has(baseType);
  const cmpVal = isNumeric ? trimmed : val;

  if (facets.enumeration && facets.enumeration.length > 0) {
    const matched = facets.enumeration.some((allowed) =>
      isNumeric ? compareValues(trimmed, allowed.trim(), baseType) === 0 : val === allowed
    );
    if (!matched) {
      errors.push(
        `Value "${rawValue}" is not in allowed enumeration [${facets.enumeration.join(", ")}]`
      );
    }
  }

  // Multiple <xs:pattern> elements inside one restriction are combined with logical OR
  if (facets.pattern && facets.pattern.length > 0) {
    let anyMatch = false;
    for (const pat of facets.pattern) {
      try {
        const regex = new RegExp(`^(?:${pat})$`);
        if (regex.test(val)) {
          anyMatch = true;
          break;
        }
      } catch {
        errors.push(`Invalid xs:pattern regex in schema: "${pat}"`);
        anyMatch = true;
      }
    }
    if (!anyMatch) {
      errors.push(
        `Value "${rawValue}" does not match required pattern (${facets.pattern.join(" | ")})`
      );
    }
  }

  if (facets.length !== undefined && val.length !== facets.length) {
    errors.push(`Value "${rawValue}" must have length ${facets.length}, got ${val.length}`);
  }
  if (facets.minLength !== undefined && val.length < facets.minLength) {
    errors.push(
      `Value "${rawValue}" length (${val.length}) is less than minLength (${facets.minLength})`
    );
  }
  if (facets.maxLength !== undefined && val.length > facets.maxLength) {
    errors.push(
      `Value "${rawValue}" length (${val.length}) exceeds maxLength (${facets.maxLength})`
    );
  }

  if (facets.minInclusive !== undefined) {
    const c = compareValues(cmpVal, facets.minInclusive.trim(), baseType);
    if (c !== null && c < 0) {
      errors.push(`Value "${rawValue}" must be >= ${facets.minInclusive}`);
    }
  }
  if (facets.maxInclusive !== undefined) {
    const c = compareValues(cmpVal, facets.maxInclusive.trim(), baseType);
    if (c !== null && c > 0) {
      errors.push(`Value "${rawValue}" must be <= ${facets.maxInclusive}`);
    }
  }
  if (facets.minExclusive !== undefined) {
    const c = compareValues(cmpVal, facets.minExclusive.trim(), baseType);
    if (c !== null && c <= 0) {
      errors.push(`Value "${rawValue}" must be > ${facets.minExclusive}`);
    }
  }
  if (facets.maxExclusive !== undefined) {
    const c = compareValues(cmpVal, facets.maxExclusive.trim(), baseType);
    if (c !== null && c >= 0) {
      errors.push(`Value "${rawValue}" must be < ${facets.maxExclusive}`);
    }
  }

  return errors;
}

/**
 * Generates a simple sample string for an XSD built-in type and optional facets.
 */
export function generateSampleValue(
  typeName,
  facets = {},
  { fixed, defaultValue } = {}
) {
  if (fixed !== undefined) return fixed;
  if (defaultValue !== undefined) return defaultValue;
  if (facets.enumeration && facets.enumeration.length > 0) {
    return facets.enumeration[0];
  }
  if (facets.minInclusive !== undefined) return String(facets.minInclusive);
  if (facets.minExclusive !== undefined && INT_TYPES.has(typeName)) {
    return String(BigInt(facets.minExclusive.trim()) + 1n);
  }
  if (facets.maxInclusive !== undefined && typeName === "negativeInteger") {
    return String(facets.maxInclusive);
  }

  switch (typeName) {
    case "boolean": return "true";
    case "positiveInteger": return "1";
    case "negativeInteger": return "-1";
    case "integer":
    case "int":
    case "long":
    case "short":
    case "byte":
    case "nonNegativeInteger":
    case "nonPositiveInteger":
      return "0";
    case "decimal":
    case "float":
    case "double":
      return "0.0";
    case "date": return "2026-01-01";
    case "time": return "12:00:00";
    case "dateTime": return "2026-01-01T12:00:00Z";
    case "anyURI": return "https://example.com";
    case "Name":
    case "NCName":
    case "ID":
      return "id_1";
    default: {
      let base = "string";
      if (facets.length !== undefined) {
        base = "a".repeat(facets.length);
      } else {
        if (facets.minLength !== undefined && base.length < facets.minLength) {
          base = base.padEnd(facets.minLength, "x");
        }
        if (facets.maxLength !== undefined && base.length > facets.maxLength) {
          base = base.slice(0, facets.maxLength);
        }
      }
      return base;
    }
  }
}