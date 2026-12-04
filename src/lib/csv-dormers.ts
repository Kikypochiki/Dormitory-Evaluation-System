export interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

export type NameColumnMode = "separate" | "full";

export interface DormerColumnMapping {
  nameMode: NameColumnMode;
  firstNameCol: string;
  lastNameCol: string;
  fullNameCol: string;
  emailCol: string;
  roomCol: string;
  courseYearCol: string;
}

const NAME_SUFFIXES = new Set(["jr", "jr.", "sr", "sr.", "ii", "iii", "iv", "v"]);

const COMPOUND_SURNAME_PREFIXES = new Set([
  "de",
  "del",
  "dela",
  "delos",
  "san",
  "santa",
  "santo",
  "sto",
  "sto.",
  "sta",
  "sta.",
  "van",
  "von",
  "la",
  "las",
  "los",
  "mc",
  "mac",
]);

/**
 * Parses an RFC-4180 CSV string (handles quoted fields, escaped quotes,
 * embedded commas/newlines, and UTF-8 BOM). Extra trailing values beyond
 * the header count are safely ignored during row mapping.
 */
export function parseCsvText(rawText: string): ParsedCsv {
  const text = rawText.replace(/^\uFEFF/, "");
  const allRows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        currentRow.push(currentField.trim());
        currentField = "";
      } else if (ch === "\r" && next === "\n") {
        currentRow.push(currentField.trim());
        allRows.push(currentRow);
        currentRow = [];
        currentField = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        currentRow.push(currentField.trim());
        allRows.push(currentRow);
        currentRow = [];
        currentField = "";
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    allRows.push(currentRow);
  }

  // Filter out completely empty rows
  const nonEmptyRows = allRows.filter((row) => row.some((cell) => cell !== ""));
  if (nonEmptyRows.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = nonEmptyRows[0].map((h, idx) => h || `Column ${idx + 1}`);
  const rows = nonEmptyRows.slice(1);

  return { headers, rows };
}

/**
 * Splits a single full-name string into `{ first_name, last_name }`.
 * Supports both:
 *  - Comma format: "Varquez, Dohn Michael" -> first_name: "Dohn Michael", last_name: "Varquez"
 *  - Space format: "Dohn Michael Varquez" -> first_name: "Dohn Michael", last_name: "Varquez"
 *    with smart handling for suffixes (Jr., III) and compound surnames (Dela Cruz, De La Cruz).
 */
export function splitFullName(rawName: string): {
  first_name: string;
  last_name: string;
} {
  const cleaned = rawName.trim().replace(/\s+/g, " ");
  if (!cleaned) {
    return { first_name: "", last_name: "" };
  }

  // 1. Comma format: "Last, First Middle"
  if (cleaned.includes(",")) {
    const [lastPart, ...rest] = cleaned.split(",");
    const firstPart = rest.join(",").trim();
    return {
      first_name: firstPart,
      last_name: lastPart.trim(),
    };
  }

  // 2. Space format: "First Middle Last"
  const parts = cleaned.split(" ");
  if (parts.length === 1) {
    return { first_name: parts[0], last_name: "" };
  }

  // Check if the last token is a suffix (e.g., Jr., III)
  let suffix = "";
  const working = [...parts];
  if (
    working.length >= 3 &&
    NAME_SUFFIXES.has(working[working.length - 1].toLowerCase())
  ) {
    suffix = working.pop()!;
  }

  // Pull the last word as the base surname, and include preceding compound prefixes (e.g., "De La Cruz")
  const surnameParts: string[] = [working.pop()!];
  while (
    working.length > 1 &&
    COMPOUND_SURNAME_PREFIXES.has(working[working.length - 1].toLowerCase())
  ) {
    surnameParts.unshift(working.pop()!);
  }

  const lastName = suffix
    ? `${surnameParts.join(" ")} ${suffix}`
    : surnameParts.join(" ");

  return {
    first_name: working.join(" "),
    last_name: lastName,
  };
}

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findHeader(headers: string[], aliases: string[]): string {
  for (const alias of aliases) {
    const exact = headers.find((h) => normalizeHeader(h) === alias);
    if (exact) return exact;
  }
  for (const alias of aliases) {
    const partial = headers.find((h) => normalizeHeader(h).includes(alias));
    if (partial) return partial;
  }
  return "";
}

export function autoDetectMapping(headers: string[]): DormerColumnMapping {
  const firstNameCol = findHeader(headers, [
    "firstname",
    "fname",
    "givenname",
    "first",
  ]);
  const lastNameCol = findHeader(headers, [
    "lastname",
    "lname",
    "surname",
    "familyname",
    "last",
  ]);
  const fullNameCol = findHeader(headers, [
    "fullname",
    "name",
    "dormername",
    "studentname",
    "residentname",
    "dormer",
  ]);
  const emailCol = findHeader(headers, [
    "email",
    "emailaddress",
    "mail",
  ]);
  const roomCol = findHeader(headers, [
    "room",
    "roomnumber",
    "roomno",
    "roomnum",
  ]);
  const courseYearCol = findHeader(headers, [
    "courseyear",
    "courseandyear",
    "programyear",
    "course",
    "program",
    "yearlevel",
  ]);

  const nameMode: NameColumnMode =
    firstNameCol && lastNameCol ? "separate" : fullNameCol ? "full" : "separate";

  return {
    nameMode,
    firstNameCol,
    lastNameCol,
    fullNameCol,
    emailCol,
    roomCol,
    courseYearCol,
  };
}

export function getSampleDormersCsv(): string {
  return [
    "First Name,Last Name,Email,Room,Course & Year",
    "Juan,Dela Cruz,juan.delacruz@example.com,101,BSCS 3",
    "Maria,Santos,maria.santos@example.com,102,BSIT 2",
  ].join("\n");
}
