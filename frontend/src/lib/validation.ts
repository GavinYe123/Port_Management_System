/* frontend/src/lib/validation.ts */
/* 表单校验：给出比后端 1001 / 1005 更具体的提示。规则本身复用 algorithms.ts 里的 normalizeName。 */
import {
  MAX_VOLUME,
  NAME_MAX_BYTES,
  YEAR_MAX,
  YEAR_MIN,
  byteLength,
  isValidVolume,
  normalizeName,
} from './algorithms';

export interface FieldCheck {
  ok: boolean;
  /** 规范化后的值（名称去首尾空白） */
  value: string;
  error?: string;
  /** 辅助信息，例如当前字节数 */
  note?: string;
}

const OK = (value: string, note?: string): FieldCheck => ({ ok: true, value, note });

export function checkName(raw: string): FieldCheck {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, value: '', error: '请输入码头名称' };
  if (/[,"]/.test(trimmed)) {
    return { ok: false, value: trimmed, error: '名称不能包含逗号或引号（CSV 分隔符）' };
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f-\u009f]/.test(trimmed)) {
    return { ok: false, value: trimmed, error: '名称不能包含控制字符' };
  }
  const bytes = byteLength(trimmed);
  if (bytes > NAME_MAX_BYTES) {
    return {
      ok: false,
      value: trimmed,
      error: `名称最长 ${NAME_MAX_BYTES} 字节（当前 ${bytes} 字节）`,
    };
  }
  const normalized = normalizeName(raw);
  if (!normalized) return { ok: false, value: trimmed, error: '名称不合法' };
  return OK(normalized, `${bytes} / ${NAME_MAX_BYTES} 字节`);
}

/** 非负整数，且不超过 10^13 吨。 */
export function checkVolume(raw: string, required: boolean): FieldCheck {
  const text = raw.trim();
  if (!text) {
    return required ? { ok: false, value: '', error: '请输入吞吐量' } : OK('');
  }
  if (!/^\d+$/.test(text)) {
    return { ok: false, value: text, error: '请输入非负整数（单位：吨）' };
  }
  const value = Number(text);
  if (!isValidVolume(value)) {
    return { ok: false, value: text, error: `不能超过 ${MAX_VOLUME.toLocaleString('en-US')} 吨` };
  }
  return OK(String(value));
}

/** 四位年份，1900–2100。 */
export function checkYear(raw: string): FieldCheck {
  const text = raw.trim();
  if (!text) return { ok: false, value: '', error: '请输入年份' };
  if (!/^\d{4}$/.test(text)) {
    return { ok: false, value: text, error: `年份需为 ${YEAR_MIN}–${YEAR_MAX} 的四位整数` };
  }
  const value = Number(text);
  if (value < YEAR_MIN || value > YEAR_MAX) {
    return { ok: false, value: text, error: `年份需为 ${YEAR_MIN}–${YEAR_MAX} 的整数` };
  }
  return OK(String(value));
}
