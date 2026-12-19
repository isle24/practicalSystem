import { createApp, defineAsyncComponent } from 'vue';
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElCheckboxGroup,
  ElConfigProvider,
  ElEmpty,
  ElInput,
  ElLoading,
  ElMessage,
  ElOption,
  ElPagination,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElSwitch,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import 'element-plus/es/components/alert/style/css.mjs';
import 'element-plus/es/components/button/style/css.mjs';
import 'element-plus/es/components/cascader/style/css.mjs';
import 'element-plus/es/components/checkbox/style/css.mjs';
import 'element-plus/es/components/checkbox-group/style/css.mjs';
import 'element-plus/es/components/collapse/style/css.mjs';
import 'element-plus/es/components/collapse-item/style/css.mjs';
import 'element-plus/es/components/date-picker/style/css.mjs';
import 'element-plus/es/components/descriptions/style/css.mjs';
import 'element-plus/es/components/descriptions-item/style/css.mjs';
import 'element-plus/es/components/dialog/style/css.mjs';
import 'element-plus/es/components/dropdown/style/css.mjs';
import 'element-plus/es/components/dropdown-item/style/css.mjs';
import 'element-plus/es/components/dropdown-menu/style/css.mjs';
import 'element-plus/es/components/empty/style/css.mjs';
import 'element-plus/es/components/form/style/css.mjs';
import 'element-plus/es/components/form-item/style/css.mjs';
import 'element-plus/es/components/input/style/css.mjs';
import 'element-plus/es/components/input-number/style/css.mjs';
import 'element-plus/es/components/link/style/css.mjs';
import 'element-plus/es/components/loading/style/css.mjs';
import 'element-plus/es/components/message/style/css.mjs';
import 'element-plus/es/components/message-box/style/css.mjs';
import 'element-plus/es/components/option/style/css.mjs';
import 'element-plus/es/components/pagination/style/css.mjs';
import 'element-plus/es/components/progress/style/css.mjs';
import 'element-plus/es/components/radio-button/style/css.mjs';
import 'element-plus/es/components/radio-group/style/css.mjs';
import 'element-plus/es/components/segmented/style/css.mjs';
import 'element-plus/es/components/select/style/css.mjs';
import 'element-plus/es/components/select-v2/style/css.mjs';
import 'element-plus/es/components/skeleton/style/css.mjs';
import 'element-plus/es/components/slider/style/css.mjs';
import 'element-plus/es/components/switch/style/css.mjs';
import 'element-plus/es/components/tab-pane/style/css.mjs';
import 'element-plus/es/components/table/style/css.mjs';
import 'element-plus/es/components/table-column/style/css.mjs';
import 'element-plus/es/components/tabs/style/css.mjs';
import 'element-plus/es/components/tag/style/css.mjs';
import 'element-plus/es/components/timeline/style/css.mjs';
import 'element-plus/es/components/timeline-item/style/css.mjs';
import 'element-plus/es/components/tooltip/style/css.mjs';
import 'element-plus/es/components/tree/style/css.mjs';
import 'element-plus/es/components/tree-select/style/css.mjs';
import 'element-plus/theme-chalk/dark/css-vars.css';
import App from './App.vue';
import PageHeading from './components/PageHeading.vue';
import ListPagination from './components/ListPagination.vue';
import LocalWidthTable from './components/LocalWidthTable';
import '../../shared/tokens.css';
import './styles.css';
import './desktop-appearance.css';
import './theme.css';
import '../../shared/interface.css';
import './interface.css';
import './campus-os.css';
import './business-page.css';
import { configureFilePreview } from '../../shared/filePreview';
import { request, backendUrl } from './api/client';
configureFilePreview({ request, backendUrl });

window.addEventListener('practical-list-timeout', ({ detail }) => {
  if (detail.path !== '/admin/accounts') ElMessage.warning({ message: detail.message, grouping: true, duration: 6000 });
});

const app = createApp(App);
if (import.meta.env.MODE === 'desktop' && window.__PRACTICAL_DESKTOP__?.platform === 'windows' && window.__PRACTICAL_DESKTOP__.windowLabel === 'school') {
  app.provide('listenWindowsWechatReturn', async handler => {
    const { listen } = await import('@tauri-apps/api/event');
    return listen('wxwork-auth-callback', event => handler(event.payload), { target: { kind: 'WebviewWindow', label: 'school' } });
  });
}
app.component('PageHeading', PageHeading);
app.component('ListPagination', ListPagination);
app.component('ElTable', LocalWidthTable);
app.component('ElTree', defineAsyncComponent(() => import('element-plus/es/components/tree/index.mjs')));
app.component('ElSelectV2', defineAsyncComponent(() => import('element-plus/es/components/select-v2/index.mjs')));
app.component('ElInputNumber', defineAsyncComponent(() => import('element-plus/es/components/input-number/index.mjs')));
app.component('ElSegmented', defineAsyncComponent(() => import('element-plus/es/components/segmented/index.mjs')));
app.component('ElProgress', defineAsyncComponent(() => import('element-plus/es/components/progress/index.mjs')));
app.component('ElDatePicker', defineAsyncComponent(() => import('element-plus/es/components/date-picker/index.mjs')));

[
  ElAlert,
  ElButton,
  ElCheckbox,
  ElCheckboxGroup,
  ElConfigProvider,
  ElEmpty,
  ElInput,
  ElOption,
  ElPagination,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElSwitch,
  ElTableColumn,
  ElTag,
].forEach(component => app.component(component.name, component));

app.use(ElLoading);

if (window.__PRACTICAL_DESKTOP__) {
  import('./desktopControls').then(controls => {
    app.provide('desktopControls', controls);
    app.mount('#app');
  }, () => {
    document.getElementById('app').textContent = '客户端组件加载失败，请重新打开学校窗口。';
  });
} else {
  app.mount('#app');
}
