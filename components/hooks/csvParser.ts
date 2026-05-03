// CSV parsing helpers shared between import flows.
// Handles preamble skipping, quoted fields, delimiter detection,
// pt-BR date/number formats and column auto-mapping.

const HEADER_KEYWORDS = [
  "data", "date", "dia",
  "metrica", "métrica", "metric", "categoria", "tipo",
  "contagem", "count", "volume", "quantidade", "qtd", "mensagens",
  "cobranç", "custo", "valor",
];

const PT_MONTHS: Record<string, string> = {
  jan: "01", fev: "02", mar: "03", abr: "04", mai: "05", jun: "06",
  jul: "07", ago: "08", set: "09", out: "10", nov: "11", dez: "12",
  janeiro: "01", fevereiro: "02", março: "03", marco: "03", abril: "04",
  maio: "05", junho: "06", julho: "07", agosto: "08", setembro: "09",
  outubro: "10", novembro: "11", dezembro: "12",
};

export interface ParsedCSV {
  headers: string[];
  rows: string[][];
  delimiter: string;
}

export interface ColumnMapping {
  dateIndex: number;
  countIndex: number;
  metricIndex: number | null;
  fixedMetricLabel?: string;
}

function detectDelimiter(sampleLine: string): string {
  const candidates = [",", ";", "\t", "|"];
  let best = ",";
  let bestCount = -1;
  for (const c of candidates) {
    const count = sampleLine.split(c).length;
    if (count > bestCount) {
      bestCount = count;
      best = c;
    }
  }
  return best;
}

function splitCSVLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = false;
      } else cur += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === delimiter) { out.push(cur); cur = ""; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out.map(v => v.trim());
}

function looksLikeHeader(cells: string[]): boolean {
  if (cells.length < 2) return false;
  const lowered = cells.map(c => c.toLowerCase());
  const hits = lowered.filter(c => HEADER_KEYWORDS.some(k => c.includes(k))).length;
  return hits >= 2;
}

export function parseCSV(text: string): ParsedCSV {
  const rawLines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (rawLines.length === 0) throw new Error("Arquivo vazio");

  // Find header row by scanning the first 30 lines for one that
  // looks like real column headers (skipping any preamble text).
  let headerLineIdx = 0;
  let delimiter = detectDelimiter(rawLines[0]);
  let found = false;
  const scanLimit = Math.min(rawLines.length, 30);
  for (let i = 0; i < scanLimit; i++) {
    const lineDelim = detectDelimiter(rawLines[i]);
    const cells = splitCSVLine(rawLines[i], lineDelim);
    if (looksLikeHeader(cells)) {
      headerLineIdx = i;
      delimiter = lineDelim;
      found = true;
      break;
    }
  }
  if (!found) {
    // Fallback: use first non-empty line as header.
    headerLineIdx = 0;
    delimiter = detectDelimiter(rawLines[0]);
  }

  const headers = splitCSVLine(rawLines[headerLineIdx], delimiter);
  const rows: string[][] = [];
  for (let i = headerLineIdx + 1; i < rawLines.length; i++) {
    const cells = splitCSVLine(rawLines[i], delimiter);
    if (cells.some(c => c.length > 0)) rows.push(cells);
  }

  return { headers, rows, delimiter };
}

export function autoMap(headers: string[]): Partial<ColumnMapping> {
  const lowered = headers.map(h => h.toLowerCase());
  const find = (keywords: string[]) =>
    lowered.findIndex(h => keywords.some(k => h.includes(k)));

  const dateIndex = find(["data", "date", "dia"]);
  const metricIndex = find(["metrica", "métrica", "metric", "categoria", "tipo"]);
  // Prefer specific count names; "volume", "quantidade", "contagem", "count"
  const countIndex = find(["contagem", "volume", "quantidade", "qtd", "count", "mensagens"]);

  const mapping: Partial<ColumnMapping> = {};
  if (dateIndex >= 0) mapping.dateIndex = dateIndex;
  if (countIndex >= 0) mapping.countIndex = countIndex;
  if (metricIndex >= 0) mapping.metricIndex = metricIndex;
  return mapping;
}

export function normalizeDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  // ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);

  // DD/MM/YYYY or DD-MM-YYYY
  const slash = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (slash) {
    const [, d, m, y] = slash;
    const year = y.length === 2 ? `20${y}` : y;
    return `${year}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }

  // "27 de abr de 2026" / "27 de abril de 2026"
  const ptLong = s.toLowerCase().match(/^(\d{1,2})\s+de\s+([a-zç]+)\.?\s+de\s+(\d{4})/);
  if (ptLong) {
    const [, d, monRaw, y] = ptLong;
    const mon = PT_MONTHS[monRaw];
    if (mon) return `${y}-${mon}-${d.padStart(2, "0")}`;
  }

  // Fallback: let Date try
  const t = Date.parse(s);
  if (!isNaN(t)) {
    const dt = new Date(t);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const d = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return null;
}

export function parseCount(raw: string): number | null {
  if (!raw) return null;
  // Strip currency symbols / spaces / non-breaking spaces.
  let s = raw.replace(/[R$\s ]|US\$|\$/g, "").trim();
  if (!s) return null;
  // pt-BR: "1.234,56" → "1234.56"; also handle "1,234.56" (en-US)
  if (s.includes(",") && s.includes(".")) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (s.includes(",")) {
    s = s.replace(/\./g, "").replace(",", ".");
  }
  const n = Number(s);
  return isNaN(n) ? null : n;
}
