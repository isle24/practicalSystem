import { defineAsyncComponent, h } from 'vue';

const loading = {
  inheritAttrs: false,
  render: () => h('div', { class: 'module-load-state', role: 'status' }, '正在加载页面…'),
};
const failed = {
  inheritAttrs: false,
  render: () => h('div', { class: 'module-load-state', role: 'alert' }, '页面资源加载失败，请检查网络后重新打开菜单。若系统已更新，请保存其他页面的内容后刷新。'),
};

export function asyncPanel(loader) {
  return defineAsyncComponent({ loader, loadingComponent: loading, errorComponent: failed });
}
