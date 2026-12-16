/* frontend/src/store/useAppStore.ts */
/* 全局状态：连接模式、全局年份、最近插入日志、动画速度、侧栏与表格密度、行闪烁标记。 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { InsertResult } from '@/api/types';

export type ConnectionMode = 'checking' | 'backend' | 'mock';
export type PlaybackSpeed = 0.5 | 1 | 2 | 4;
export type Density = 'comfortable' | 'compact';

/** 插入前的年度表快照（可视化只需要名称和吞吐量）。 */
export interface SnapshotItem {
  name: string;
  throughput: number;
}

export interface InsertLog {
  id: string;
  at: number;
  year: number;
  name: string;
  insertPosition: number;
  comparisons: number;
  moves: number;
  /** 后端返回的完整结果，回放动画时直接用 */
  result: InsertResult;
  before: SnapshotItem[];
  /** 这次录入的年份在年份索引中的位置（1 起） */
  yearIndexPosition?: number;
}

export interface ConnectionState {
  mode: ConnectionMode;
  version: string | null;
  /** 每个年度顺序表的容量 */
  capacity: number;
  years: number | null;
  records: number | null;
  checkedAt: number | null;
  /** VITE_FORCE_MOCK=true */
  forced: boolean;
  /** 手动重新检测中 */
  probing: boolean;
}

/** 榜单行闪烁的 key：年份 + 名称 */
export function flashKey(year: number, name: string): string {
  return `${year}:${name}`;
}

interface AppState {
  connection: ConnectionState;
  setConnection: (patch: Partial<ConnectionState>) => void;

  /** 全局年份；null 表示还没解析出来（首次加载会取 /years 的 latest） */
  selectedYear: number | null;
  setSelectedYear: (year: number | null) => void;

  insertLogs: InsertLog[];
  pushInsertLog: (log: InsertLog) => void;
  clearInsertLogs: () => void;

  playbackSpeed: PlaybackSpeed;
  setPlaybackSpeed: (speed: PlaybackSpeed) => void;

  /** null = 跟随断点自动决定（< 1280px 收起） */
  sidebarCollapsed: boolean | null;
  setSidebarCollapsed: (collapsed: boolean | null) => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;

  density: Density;
  setDensity: (density: Density) => void;

  /** flashKey → 时间戳：刚插入 / 刚修改的行在榜单里闪烁 */
  flash: Record<string, number>;
  markFlash: (key: string) => void;

  /** 总览页点日志 → 录入页回放这次插入 */
  replay: { logId: string; nonce: number } | null;
  requestReplay: (logId: string) => void;
  clearReplay: () => void;

  /** 全局搜索按钮 / "/" 键：让查询页的搜索框获得焦点 */
  searchFocusNonce: number;
  focusSearch: () => void;

  /** 录入页的年份输入框聚焦（顶栏"＋ 录入新年份数据"） */
  yearInputFocusNonce: number;
  focusYearInput: () => void;

  /** 入场动画：打开页面时播放一次，点侧栏 Logo 可以重播 */
  introOpen: boolean;
  closeIntro: () => void;
  replayIntro: () => void;
}

const initialConnection: ConnectionState = {
  mode: 'checking',
  version: null,
  capacity: 2000,
  years: null,
  records: null,
  checkedAt: null,
  forced: false,
  probing: false,
};

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      connection: initialConnection,
      setConnection: (patch) => set((state) => ({ connection: { ...state.connection, ...patch } })),

      selectedYear: null,
      setSelectedYear: (selectedYear) => set({ selectedYear }),

      insertLogs: [],
      pushInsertLog: (log) =>
        set((state) => ({ insertLogs: [log, ...state.insertLogs].slice(0, 8) })),
      clearInsertLogs: () => set({ insertLogs: [] }),

      playbackSpeed: 1,
      setPlaybackSpeed: (playbackSpeed) => set({ playbackSpeed }),

      sidebarCollapsed: null,
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      mobileNavOpen: false,
      setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),

      density: 'comfortable',
      setDensity: (density) => set({ density }),

      flash: {},
      markFlash: (key) => set((state) => ({ flash: { ...state.flash, [key]: Date.now() } })),

      replay: null,
      requestReplay: (logId) => set({ replay: { logId, nonce: Date.now() } }),
      clearReplay: () => set({ replay: null }),

      searchFocusNonce: 0,
      focusSearch: () => set((state) => ({ searchFocusNonce: state.searchFocusNonce + 1 })),

      yearInputFocusNonce: 0,
      focusYearInput: () =>
        set((state) => ({ yearInputFocusNonce: state.yearInputFocusNonce + 1 })),

      // 地址栏带 ?intro=0 时不播放入场动画（录屏、调试时用）
      introOpen:
        typeof window === 'undefined'
          ? false
          : new URLSearchParams(window.location.search).get('intro') !== '0',
      closeIntro: () => set({ introOpen: false }),
      replayIntro: () => set({ introOpen: true }),
    }),
    {
      name: 'portrank.ui.v1',
      // 插入日志自带轨迹和插入前快照，刷新页面后仍然可以回放
      partialize: (state) => ({
        playbackSpeed: state.playbackSpeed,
        sidebarCollapsed: state.sidebarCollapsed,
        density: state.density,
        insertLogs: state.insertLogs,
      }),
    },
  ),
);
