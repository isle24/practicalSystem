import { createApp } from 'vue';
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElCheckboxGroup,
  ElCollapse,
  ElCollapseItem,
  ElConfigProvider,
  ElDatePicker,
  ElDescriptions,
  ElDescriptionsItem,
  ElDialog,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElLoading,
  ElOption,
  ElPagination,
  ElProgress,
  ElRadioButton,
  ElRadioGroup,
  ElSegmented,
  ElSelect,
  ElSelectV2,
  ElSlider,
  ElSwitch,
  ElTabPane,
  ElTableColumn,
  ElTabs,
  ElTag,
  ElTimeline,
  ElTimelineItem,
  ElTree,
  ElTreeSelect,
} from 'element-plus';
import 'element-plus/dist/index.css';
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

[
  ElAlert,
  ElButton,
  ElCheckbox,
  ElCheckboxGroup,
  ElCollapse,
  ElCollapseItem,
  ElConfigProvider,
  ElDatePicker,
  ElDescriptions,
  ElDescriptionsItem,
  ElDialog,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElOption,
  ElPagination,
  ElProgress,
  ElRadioButton,
  ElRadioGroup,
  ElSegmented,
  ElSelect,
  ElSelectV2,
  ElSlider,
  ElSwitch,
  ElTabPane,
  ElTableColumn,
  ElTabs,
  ElTag,
  ElTimeline,
  ElTimelineItem,
  ElTree,
  ElTreeSelect,
].forEach(component => app.component(component.name, component));

app.use(ElLoading);

app.mount('#app');
