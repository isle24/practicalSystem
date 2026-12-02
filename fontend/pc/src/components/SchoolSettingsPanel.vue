<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { Building2, ImagePlus, RefreshCw } from '@lucide/vue';
import { backendUrl, request } from '../api/client';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import UiStylePicker from '../../../shared/components/UiStylePicker.vue';
import MenuIconPicker from '../../../shared/components/MenuIconPicker.vue';
import { DEFAULT_MENU_ICON_STYLE, DEFAULT_UI_STYLE } from '../../../shared/uiStyles';
import SchoolDemoSettings from './SchoolDemoSettings.vue';
import IntegrationSettingsPanel from './IntegrationSettingsPanel.vue';

defineProps({ superAdmin: Boolean });
const emit = defineEmits(['updated']);
const draftStyle = ref(DEFAULT_UI_STYLE);
const draftMenuIcons = ref(DEFAULT_MENU_ICON_STYLE);
const draftAllowPersonal = ref(true);
const draftLoginMethod = ref('wechat');
const styleMessage = ref('');
const state = reactive({ loading: false, uploading: '', error: '', school_name: '', school_logo_url: '', login_background_url: '', default_wallpaper_url: '', default_ui_style: DEFAULT_UI_STYLE, default_menu_icon_style: null, allow_personal_appearance: null, sharedWallpapers: [], wallpaperPage: 1, wallpaperTotal: 0 });
const policyChanged = computed(() => state.allow_personal_appearance !== null && draftAllowPersonal.value !== state.allow_personal_appearance);
const styleChanged = computed(() => policyChanged.value || draftStyle.value !== state.default_ui_style || (state.default_menu_icon_style && draftMenuIcons.value !== state.default_menu_icon_style) || (state.default_login_method && draftLoginMethod.value !== state.default_login_method));
const assets = [
  { type: 'logo', label: '学校 Logo', field: 'school_logo_url', accept: 'image/png,image/jpeg,image/webp', limit: 2, hint: '推荐 256 × 256 px，透明 PNG / WebP，最大 2 MB。按原比例完整显示。' },
  { type: 'background', label: '登录页背景', field: 'login_background_url', accept: 'image/png,image/jpeg,image/webp,image/gif', limit: 8, hint: '推荐 1920 × 1080 px 或更大横图，最大 8 MB。按比例铺满登录页。' },
];

function applyStyleSettings(data) {
  Object.assign(state, data, { default_menu_icon_style: data.default_menu_icon_style ?? null, allow_personal_appearance: data.allow_personal_appearance ?? null });
  draftStyle.value = state.default_ui_style || DEFAULT_UI_STYLE;
  draftMenuIcons.value = state.default_menu_icon_style || DEFAULT_MENU_ICON_STYLE;
  draftAllowPersonal.value = state.allow_personal_appearance !== false;
  draftLoginMethod.value = data.default_login_method || 'wechat';
}

async function load() {
  state.loading = true;
  state.error = '';
  try {
    applyStyleSettings(await request('/school-appearance/settings'));
    await loadShared();
  }
  catch (error) { state.error = error.message; }
  finally { state.loading = false; }
}

async function saveStyle() {
  state.uploading = 'style';
  state.error = '';
  styleMessage.value = '';
  try {
    const settings = {};
    if (state.allow_personal_appearance === null || draftStyle.value !== state.default_ui_style) settings.default_ui_style = draftStyle.value;
    if (state.default_menu_icon_style && draftMenuIcons.value !== state.default_menu_icon_style) settings.default_menu_icon_style = draftMenuIcons.value;
    if (policyChanged.value) settings.allow_personal_appearance = draftAllowPersonal.value;
    if (state.default_login_method && draftLoginMethod.value !== state.default_login_method) settings.default_login_method = draftLoginMethod.value;
    const data = await request('/school-appearance/ui-style', { method: 'POST', body: JSON.stringify(settings) });
    applyStyleSettings(data);
    emit('updated', data);
    styleMessage.value = '学校设置已保存';
  } catch (error) { state.error = error.message; }
  finally { state.uploading = ''; }
}

async function loadShared() {
  const data = await request(`/wallpaper/list?scope=shared&page=${state.wallpaperPage}&page_size=8`);
  state.sharedWallpapers = data.items || [];
  state.wallpaperTotal = data.pagination?.total || 0;
}

async function setWallpaper(id) {
  state.uploading = 'wallpaper';
  state.error = '';
  try {
    const data = await request('/school-appearance/wallpaper', { method: 'POST', body: JSON.stringify({ id }) });
    Object.assign(state, data);
    emit('updated', data);
  } catch (error) { state.error = error.message; }
  finally { state.uploading = ''; }
}

async function uploadWallpaper(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || state.uploading) return;
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type) || file.size > 8 * 1024 * 1024) {
    state.error = '请选择不超过 8 MB 的 JPG、PNG、WebP 或 GIF 图片';
    return;
  }
  state.uploading = 'wallpaper';
  state.error = '';
  try {
    const body = new FormData();
    body.append('file', file);
    const data = await request('/school-appearance/upload-wallpaper', { method: 'POST', body });
    Object.assign(state, data);
    emit('updated', data);
  } catch (error) { state.error = error.message; }
  finally { state.uploading = ''; }
}

async function upload(asset, event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || state.uploading) return;
  if (!asset.accept.split(',').includes(file.type) || file.size > asset.limit * 1024 * 1024) {
    state.error = `请选择支持的图片格式，且不超过 ${asset.limit} MB`;
    return;
  }
  state.uploading = asset.type;
  state.error = '';
  try {
    const body = new FormData();
    body.append('file', file);
    const data = await request(`/school-appearance/upload-${asset.type}`, { method: 'POST', body });
    Object.assign(state, data);
    emit('updated', data);
  } catch (error) { state.error = error.message; }
  finally { state.uploading = ''; }
}

onMounted(load);
</script>

<template>
  <section class="school-settings" v-loading="state.loading">
    <header class="school-settings-heading">
      <div><h2>学校设置</h2><p>{{ state.school_name }}</p></div>
      <el-button :icon="RefreshCw" :disabled="Boolean(state.uploading)" @click="load">刷新</el-button>
    </header>
    <el-alert v-if="state.error" :title="state.error" type="error" :closable="false" />
    <section class="school-asset-card">
      <div class="school-login-setting">
        <FormFieldLabel id="school-login-method" :required="true">默认登录方式</FormFieldLabel>
        <el-radio-group v-model="draftLoginMethod" aria-labelledby="school-login-method" :disabled="state.loading || Boolean(state.uploading) || !state.default_login_method" @change="styleMessage = ''">
          <el-radio-button value="wechat">企业微信</el-radio-button>
          <el-radio-button value="password">账号密码</el-radio-button>
        </el-radio-group>
      </div>
      <UiStylePicker v-model="draftStyle" label="学校默认界面风格（必选）" :disabled="state.loading || Boolean(state.uploading)" @update:model-value="styleMessage = ''" />
      <p>登录页和选择「跟随学校」的用户使用此风格。</p>
      <MenuIconPicker v-model="draftMenuIcons" label="学校默认菜单图标（必选）"
        :hint="!state.loading && !state.default_menu_icon_style ? '更新学校服务端后可设置默认图标。' : '首次使用、跟随学校或由学校统一管理时使用此图标风格。'"
        :disabled="state.loading || Boolean(state.uploading) || !state.default_menu_icon_style" @update:model-value="styleMessage = ''" />
      <label class="school-policy-switch"><FormFieldLabel :required="false">允许个人壁纸和菜单图标</FormFieldLabel>
        <el-switch v-model="draftAllowPersonal" aria-label="允许个人壁纸和菜单图标" aria-describedby="school-personal-appearance-help"
          :disabled="state.loading || Boolean(state.uploading) || state.allow_personal_appearance === null" @change="styleMessage = ''" />
      </label>
      <p id="school-personal-appearance-help">{{ !state.loading && state.allow_personal_appearance === null ? '更新学校服务端后可设置此开关。' : '关闭并保存后，全校使用统一壁纸和菜单图标。再次开启后，用户需重新选择，原有壁纸素材仍可使用。' }}</p>
      <div class="school-asset-controls">
        <el-button type="primary" :loading="state.uploading === 'style'" :disabled="state.loading || Boolean(state.uploading) || !styleChanged" @click="saveStyle">保存学校设置</el-button>
        <span role="status">{{ styleMessage }}</span>
      </div>
    </section>
    <section v-for="asset in assets" :key="asset.type" class="school-asset-card">
      <div><h3>{{ asset.label }}</h3><p>{{ asset.hint }}</p></div>
      <div class="school-asset-controls">
        <div class="school-asset-preview" :class="asset.type">
          <img v-if="state[asset.field]" :src="backendUrl(state[asset.field])" :alt="asset.label">
          <Building2 v-else-if="asset.type === 'logo'" :size="40" />
          <ImagePlus v-else :size="40" />
        </div>
        <label class="school-asset-upload" :class="{ disabled: state.loading || state.uploading }">
          <ImagePlus :size="16" />
          {{ state.uploading === asset.type ? '正在上传' : state[asset.field] ? '更换图片' : '上传图片' }}
          <input type="file" :accept="asset.accept" :disabled="state.loading || Boolean(state.uploading)" @change="upload(asset, $event)">
        </label>
      </div>
    </section>
    <section class="school-asset-card">
      <div><h3>学校默认桌面壁纸</h3><p>推荐 1920 × 1080 px 或更大横图，最大 8 MB。</p></div>
      <div class="school-asset-controls">
        <div class="school-asset-preview background"><img v-if="state.default_wallpaper_url" :src="backendUrl(state.default_wallpaper_url)" alt="学校默认桌面壁纸"><ImagePlus v-else :size="40" /></div>
        <label class="school-asset-upload" :class="{ disabled: state.loading || state.uploading }"><ImagePlus :size="16" />{{ state.uploading === 'wallpaper' ? '正在上传' : '上传新壁纸' }}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" :disabled="state.loading || Boolean(state.uploading)" @change="uploadWallpaper"></label>
      </div>
      <h4>从壁纸库选择</h4>
      <div class="school-wallpaper-list">
        <button v-for="item in state.sharedWallpapers" :key="item.id" type="button" :disabled="Boolean(state.uploading)" @click="setWallpaper(item.id)"><img :src="backendUrl(item.url)" :alt="item.name"><span>{{ item.name }}</span></button>
      </div>
      <p v-if="!state.sharedWallpapers.length">暂无共享壁纸</p>
      <ListPagination v-model:current-page="state.wallpaperPage" :page-size="8" :total="state.wallpaperTotal" layout="prev, pager, next" background @current-change="loadShared" />
    </section>
    <SchoolDemoSettings v-if="superAdmin" />
    <IntegrationSettingsPanel v-if="superAdmin" />
    <slot />
  </section>
</template>

<style scoped>
.school-settings { height: 100%; overflow: auto; padding: 24px; display: flex; flex-direction: column; gap: 20px; }
.school-settings-heading { display: flex; justify-content: space-between; align-items: center; gap: 16px; }
.school-settings h2, .school-settings h3 { margin: 0; font-size: 18px; }
.school-settings h3 { font-size: 15px; }
.school-settings p { color: var(--muted); font-size: 13px; line-height: 1.6; margin: 8px 0 0; }
.school-asset-card { border: 1px solid var(--line); border-radius: 10px; padding: 20px; background: var(--surface); }
.school-asset-card .menu-icon-picker { margin: 18px 0; }
.school-login-setting { display: grid; justify-items: start; gap: 9px; margin-bottom: 20px; }
.school-policy-switch { display: flex; gap: 14px; align-items: center; font-size: 14px; }
.school-asset-controls { display: flex; align-items: center; gap: 20px; margin-top: 18px; flex-wrap: wrap; }
.school-asset-preview { background: var(--surface-2); color: var(--muted); display: grid; place-items: center; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
.school-asset-preview.logo { width: 96px; height: 96px; padding: 6px; }
.school-asset-preview.background { width: min(320px, 100%); aspect-ratio: 16/9; }
.school-asset-preview img { width: 100%; height: 100%; object-fit: cover; }
.school-asset-preview.logo img { object-fit: contain; }
.school-asset-upload { display: inline-flex; align-items: center; gap: 8px; padding: 10px 14px; border: 1px solid var(--line); border-radius: 6px; color: var(--primary-ink); cursor: pointer; position: relative; }
.school-asset-upload input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.school-asset-upload:focus-within { outline: 2px solid #2563eb; outline-offset: 2px; }
.school-asset-upload.disabled { opacity: .55; cursor: wait; }
.school-asset-card h4 { font-size: 13px; margin: 20px 0 10px; }
.school-wallpaper-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; }
.school-wallpaper-list button { min-width: 0; border: 1px solid var(--line); border-radius: 6px; overflow: hidden; background: var(--surface); padding: 0; text-align: left; cursor: pointer; }
.school-wallpaper-list img { display: block; width: 100%; aspect-ratio: 16/9; object-fit: cover; }
.school-wallpaper-list span { display: block; padding: 7px; font-size: 12px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
</style>
