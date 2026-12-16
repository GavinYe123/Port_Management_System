/* frontend/src/lib/csv.ts */
/* CSV 解析（粘贴导入）与导出（下载），以及长表 / 宽表的识别和转换。 */

export type CsvRow = string[];

/** 解析 CSV 文本，支持引号字段、CRLF 换行和 UTF-8 BOM。空行会被丢弃。 */
export function parseCsv(text: string): CsvRow[] {
  const source = text.replace(/^\uFEFF/, '');
  const rows: CsvRow[] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let touched = false;

  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    if (touched || row.some((cell) => cell.trim() !== '')) rows.push(row);
    row = [];
    touched = false;
  };

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      touched = true;
    } else if (char === ',') {
      touched = true;
      endField();
    } else if (char === '\n') {
      endRow();
    } else if (char === '\r') {
      // CRLF：\r\n 里的 \r 直接忽略
    } else {
      touched = true;
      field += char;
    }
  }
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

/** 生成 CSV 文本；字符串里的引号和逗号会被转义。 */
export function toCsv(header: string[], rows: (string | number | null)[][]): string {
  const escape = (value: string | number | null): string => {
    if (value === null || value === undefined) return '';
    const text = String(value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [header, ...rows].map((row) => row.map(escape).join(',')).join('\n');
}

/** 触发浏览器下载。带 BOM，Excel 打开中文不乱码。 */
export function downloadCsv(filename: string, content: string): void {
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/* ---------- 长表 / 宽表 ---------- */

export type CsvFormat = 'long' | 'wide' | 'unknown';

export interface LongRow {
  /** 原始年份文本（可能不合法，交给上层校验） */
  year: string;
  name: string;
  throughput: string;
  /** 原始行号（1 起），宽表展开后同一个源行会出现多次 */
  line: number;
}

const isYearCell = (value: string) => /^\d{4}$/.test(value.trim());
const isHeaderLabel = (value: string) => {
  const text = value.trim().toLowerCase();
  return text === '年份' || text === 'year' || text === '年度';
};

/**
 * 识别粘贴内容的格式：
 *  - 宽表：表头第一列是名称，其余列都是四位年份；
 *  - 长表：带表头（第一列写"年份"）或第一行就是 `年份,名称,数字`。
 */
export function detectCsvFormat(rows: CsvRow[]): CsvFormat {
  if (rows.length === 0) return 'unknown';
  const head = rows[0].map((cell) => cell.trim());
  if (head.length >= 2 && !isYearCell(head[0]) && head.slice(1).every(isYearCell)) {
    return 'wide';
  }
  if (head.length >= 3) {
    if (isHeaderLabel(head[0])) return 'long';
    if (isYearCell(head[0]) && /^\d+$/.test(head[2] ?? '')) return 'long';
  }
  return 'unknown';
}

/** 把解析出来的行统一展开成长表（年份, 名称, 吞吐量）。 */
export function toLongRows(rows: CsvRow[], format: CsvFormat): LongRow[] {
  if (format === 'wide') {
    if (rows.length < 2) return [];
    const years = rows[0].slice(1).map((cell) => cell.trim());
    const out: LongRow[] = [];
    for (let i = 1; i < rows.length; i += 1) {
      const cells = rows[i];
      const name = (cells[0] ?? '').trim();
      if (!name) continue;
      years.forEach((year, column) => {
        const throughput = (cells[column + 1] ?? '').trim();
        if (!throughput) return; // 空单元格表示该年没有数据
        out.push({ year, name, throughput, line: i + 1 });
      });
    }
    return out;
  }

  const out: LongRow[] = [];
  rows.forEach((cells, index) => {
    if (index === 0 && isHeaderLabel(cells[0] ?? '')) return; // 跳过表头
    const name = (cells[1] ?? '').trim();
    if (!cells[0] && !name && !cells[2]) return;
    out.push({
      year: (cells[0] ?? '').trim(),
      name,
      throughput: (cells[2] ?? '').trim(),
      line: index + 1,
    });
  });
  return out;
}

/* ---------- 模板 ---------- */

export const LONG_TEMPLATE = `年份,码头名称,吞吐量
2025,示例码头,30500000
2024,示例码头,27100000
2023,示例码头,25000000`;

export const WIDE_TEMPLATE = `码头名称,2023,2024,2025
示例码头,25000000,27100000,30500000
另一码头,,18000000,21500000`;

/** 下载导入模板。 */
export function downloadTemplate(kind: 'long' | 'wide'): void {
  downloadCsv(
    kind === 'long' ? 'portrank-template-long.csv' : 'portrank-template-wide.csv',
    kind === 'long' ? LONG_TEMPLATE : WIDE_TEMPLATE,
  );
}
