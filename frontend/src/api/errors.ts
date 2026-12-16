/* frontend/src/api/errors.ts */
import { ErrorCode } from './types';

/** 后端返回 code ≠ 0 时抛出的业务错误。 */
export class ApiError extends Error {
  readonly code: number;

  constructor(code: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

const FRIENDLY_MESSAGES: Record<number, string> = {
  [ErrorCode.INVALID]: '参数不合法：请检查名称和吞吐量',
  [ErrorCode.DUPLICATE]: '该年份已存在同名码头',
  [ErrorCode.FULL]: '该年度的顺序表已满（每年 2000 条）',
  [ErrorCode.BENCH]: '实验参数超出范围',
  [ErrorCode.YEAR_INVALID]: '年份需为 1900–2100 的整数',
  [ErrorCode.NOT_FOUND]: '码头不存在，可能已被删除',
  [ErrorCode.YEAR_NOT_FOUND]: '该年份暂无数据',
  4040: '接口不存在',
  4050: '请求方法不允许',
  4130: '请求内容过大',
  5000: '服务器内部错误',
};

/** 把任意错误翻译成可以直接展示给用户的中文提示。 */
export function describeApiError(error: unknown): string {
  if (error instanceof ApiError) {
    return FRIENDLY_MESSAGES[error.code] ?? error.message ?? '请求失败';
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    return '请求已取消';
  }
  if (error instanceof Error) {
    return error.message || '网络异常';
  }
  return '未知错误';
}

export function isApiError(error: unknown, code?: number): error is ApiError {
  return error instanceof ApiError && (code === undefined || error.code === code);
}
