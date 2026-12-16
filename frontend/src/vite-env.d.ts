/* frontend/src/vite-env.d.ts */
/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 接口基地址，默认 /api */
  readonly VITE_API_BASE?: string;
  /** 开发服务器把 /api 代理到的后端地址 */
  readonly VITE_BACKEND_ORIGIN?: string;
  /** true 时强制进入 Mock 模式 */
  readonly VITE_FORCE_MOCK?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
