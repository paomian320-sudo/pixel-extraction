/**
 * 开发调试工具开关（地图编辑器、配置设置面板等）：
 * - 本地开发 (`npm run dev`)：默认开启
 * - 生产打包 (`vite build` / Cloudflare Pages)：默认关闭
 * - 如需在特定打包中临时开启，可设置环境变量 `VITE_ENABLE_DEV_TOOLS=true`
 */
export const SHOW_DEV_TOOLS: boolean =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEV_TOOLS === 'true';
