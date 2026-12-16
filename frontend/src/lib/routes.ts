/* frontend/src/lib/routes.ts */
/* 页面元信息：顶栏标题、面包屑和 document.title 都从这里取。 */

export interface PageMeta {
  title: string;
  breadcrumb: string[];
  description: string;
  /** 页面内容跟随全局年份（标题旁边会显示年度徽章） */
  yearScoped?: boolean;
}

export const PAGE_META: Record<string, PageMeta> = {
  '/': {
    title: '总览',
    breadcrumb: ['PortRank', '总览'],
    description: '年度 KPI、历年总吞吐量、排名走势',
    yearScoped: true,
  },
  '/entry': {
    title: '数据录入',
    breadcrumb: ['PortRank', '数据录入'],
    description: '按年份录入、有序直接插入过程演示、批量导入',
    yearScoped: true,
  },
  '/ranking': {
    title: '排名榜单',
    breadcrumb: ['PortRank', '排名榜单'],
    description: '按吞吐量降序的年度榜单，含名次变化和同比',
    yearScoped: true,
  },
  '/query': {
    title: '码头查询',
    breadcrumb: ['PortRank', '码头查询'],
    description: '按名称顺序查找码头并查看历年记录',
  },
  '/lab': {
    title: '算法实验室',
    breadcrumb: ['PortRank', '算法实验室'],
    description: '快速排序与直接插入排序的对比实验和规模曲线',
    yearScoped: true,
  },
  '/growth': {
    title: '增长榜',
    breadcrumb: ['PortRank', '增长榜'],
    description: '任意两个年份之间的增长对比',
  },
};

const NOT_FOUND: PageMeta = {
  title: '页面不存在',
  breadcrumb: ['PortRank', '404'],
  description: '没有这个页面',
};

export function pageMetaFor(pathname: string): PageMeta {
  return PAGE_META[pathname] ?? NOT_FOUND;
}

/** 顶栏和 document.title 用的标题：榜单页写成年份 + "年度排名"。 */
export function pageTitleFor(pathname: string, year: number | null): string {
  if (pathname === '/ranking' && year !== null) return `${year} 年度排名`;
  return pageMetaFor(pathname).title;
}
