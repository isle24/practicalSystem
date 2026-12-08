import { computed, onBeforeUnmount, reactive, watch } from 'vue';
import { FOLLOW_SCHOOL, desktopUiKey, localThemeKey, uiStyles, useUiStyle } from '../../../shared/uiStyles';

export const themePresets = [
  { id: 'system', name: '跟随系统', mode: 'system', accent: '#2563eb', window: '', text: '#ffffff', opacity: 1, density: 'normal' },
  { id: 'light', name: '简洁亮色', mode: 'light', accent: '#2563eb', window: '#ffffff', text: '#ffffff', opacity: 1, density: 'normal' },
  { id: 'dark', name: '深色蓝调', mode: 'dark', accent: '#60a5fa', window: '#18212f', text: '#ffffff', opacity: 0.96, density: 'normal' },
  { id: 'forest', name: '森林绿', mode: 'dark', accent: '#34d399', window: '#14251f', text: '#ffffff', opacity: 0.95, density: 'normal' },
  { id: 'violet', name: '紫色微光', mode: 'light', accent: '#7c3aed', window: '#faf7ff', text: '#ffffff', opacity: 0.95, density: 'compact' },
];

const defaults = () => ({ ...themePresets[0], wallpaper_id: '', name: '' });
const color = value => /^#[0-9a-f]{6}$/i.test(value || '') ? value : '';
const rgb = value => [1, 3, 5].map(index => Number.parseInt(value.slice(index, index + 2), 16));
const mixColor = (source, target, ratio) => `#${rgb(source).map((channel, index) => Math.round(channel + (rgb(target)[index] - channel) * ratio).toString(16).padStart(2, '0')).join('')}`;

function luminance(value) {
  const channels = rgb(value).map(channel => channel / 255).map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function contrast(first, second) {
  const values = [luminance(first), luminance(second)];
  return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
}

function foreground(background) {
  return contrast(background, '#18212b') > contrast(background, '#ffffff') ? '#18212b' : '#ffffff';
}

function accentVariables(accent, surface) {
  const variants = Object.fromEntries([3, 5, 7, 8, 9].map(level => [`--el-color-primary-light-${level}`, mixColor(accent, surface, level / 10)]));
  const active = mixColor(accent, '#000000', 0.2);
  const target = foreground(surface);
  let ink = accent;
  for (let step = 1; contrast(ink, surface) < 4.5 && step <= 20; step++) {
    ink = mixColor(accent, target, step / 20);
  }
  return {
    ...variants,
    '--el-color-primary-dark-2': active,
    '--primary-ink': ink,
    '--primary-contrast': foreground(accent),
    '--primary-hover-contrast': foreground(variants['--el-color-primary-light-3']),
    '--primary-active-contrast': foreground(active),
    '--primary-disabled-contrast': foreground(variants['--el-color-primary-light-5']),
  };
}

function surfaceVariables(surface, defaultSurface) {
  const variables = { '--surface': surface };
  if (surface !== defaultSurface) {
    const target = foreground(surface) === '#ffffff' ? '#ffffff' : '#000000';
    variables['--surface-2'] = mixColor(surface, target, 0.06);
    variables['--line'] = mixColor(surface, target, 0.18);
    variables['--line-strong'] = mixColor(surface, target, 0.32);
    variables['--text'] = target === '#ffffff' ? '#e7edf5' : '#202b3a';
    variables['--muted'] = mixColor(surface, variables['--text'], 0.7);
  }
  return variables;
}

function wallpaperStore(action, id, blob) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('practical-local-themes', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('wallpapers');
    request.onerror = () => reject(new Error('本机壁纸存储不可用'));
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('wallpapers', action === 'get' ? 'readonly' : 'readwrite');
      const store = transaction.objectStore('wallpapers');
      const operation = action === 'put' ? store.put(blob, id) : action === 'delete' ? store.delete(id) : store.get(id);
      let result;
      operation.onsuccess = () => { result = operation.result; };
      transaction.oncomplete = () => { db.close(); resolve(result); };
      transaction.onerror = () => { db.close(); reject(new Error('本机壁纸保存失败，请检查设备空间')); };
      transaction.onabort = transaction.onerror;
    };
  });
}

export function useLocalTheme(scope, accountId, refreshSchool) {
  const look = useUiStyle(scope, refreshSchool);
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const state = reactive({ saved: defaults(), preview: null, custom: [], wallpaperUrl: '', systemDark: media.matches, error: '', scopeRevision: 0 });
  let generation = 0;
  let currentKey = '';
  let objectUrl = '';
  function normalize(value = {}) {
    return {
      id: String(value.id || 'system'), name: String(value.name || '').slice(0, 40),
      mode: ['light', 'dark', 'system'].includes(value.mode) ? value.mode : 'system',
      accent: color(value.accent) || '#2563eb', window: color(value.window), text: color(value.text) || '#ffffff',
      opacity: Math.max(0.65, Math.min(1, Number(value.opacity) || 1)),
      density: ['compact', 'normal', 'comfortable'].includes(value.density) ? value.density : 'normal',
      wallpaper_id: look.allowsSelection(value.wallpaper_revision) ? String(value.wallpaper_id || '') : '',
      wallpaper_revision: value.wallpaper_revision ?? 0,
    };
  }
  const current = computed(() => state.preview || state.saved);
  const dark = computed(() => current.value.mode === 'dark' || (current.value.mode === 'system' && state.systemDark));
  const skin = computed(() => uiStyles.find(item => item.key === look.effective.value));
  const campusOs = computed(() => look.effective.value === 'campus_os');
  const skinAccent = computed(() => skin.value[dark.value ? 'darkAccent' : 'accent']);
  const useSkinColors = computed(() => skin.value.key !== 'classic' && current.value.id === 'system');
  const accent = computed(() => useSkinColors.value && current.value.accent === themePresets[0].accent
    ? skinAccent.value : current.value.accent);
  const windowColor = computed(() => campusOs.value && current.value.window === themePresets.find(preset => preset.id === current.value.id)?.window
    ? '' : current.value.window);
  const labelColor = computed(() => useSkinColors.value && !dark.value && !current.value.wallpaper_id && current.value.text === '#ffffff'
    ? '#20354d' : current.value.text);
  const styles = computed(() => ({
    '--desktop-label-color': labelColor.value, '--primary': accent.value, '--el-color-primary': accent.value,
    '--theme-window-opacity': current.value.opacity,
    '--desktop-tile-padding-top': current.value.density === 'compact' ? '5px' : current.value.density === 'comfortable' ? '18px' : '10px',
    ...(state.wallpaperUrl ? { backgroundImage: `url("${state.wallpaperUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center' } : {}),
  }));
  const updateSystem = event => { state.systemDark = event.matches; };
  media.addEventListener('change', updateSystem);
  watch([dark, current, look.effective, scope, accountId], () => {
    const html = document.documentElement;
    html.dataset.theme = dark.value ? 'dark' : 'light';
    html.classList.toggle('dark', dark.value);
    html.style.setProperty('--primary', accent.value);
    html.style.setProperty('--el-color-primary', accent.value);
    html.style.setProperty('--desktop-label-color', labelColor.value);
    html.toggleAttribute('data-custom-window', Boolean(windowColor.value));
    for (const key of ['--surface', '--surface-2', '--line', '--line-strong', '--text', '--muted']) html.style.removeProperty(key);
    const baseSurface = dark.value ? '#18212f' : '#ffffff';
    const defaultSurface = campusOs.value
      ? getComputedStyle(html).getPropertyValue('--ui-surface').trim()
      : skin.value[dark.value ? 'darkWindow' : 'window'] || baseSurface;
    const surface = windowColor.value || defaultSurface;
    if (windowColor.value) {
      Object.entries(surfaceVariables(surface, campusOs.value ? defaultSurface : baseSurface))
        .forEach(([key, value]) => html.style.setProperty(key, value));
    }
    const colors = accentVariables(accent.value, surface);
    const customAccent = campusOs.value && accent.value !== skinAccent.value;
    if (campusOs.value && !customAccent) {
      colors['--primary-ink'] = 'var(--ui-primary-ink)';
      colors['--primary-contrast'] = 'var(--ui-primary-contrast)';
      colors['--primary-hover-contrast'] = 'var(--ui-primary-contrast)';
    }
    const campusColors = {
      '--ui-primary': accent.value,
      '--ui-primary-hover': colors['--el-color-primary-light-3'],
      '--ui-primary-soft': colors['--el-color-primary-light-9'],
      '--ui-primary-border': colors['--el-color-primary-light-7'],
      '--ui-primary-ink': colors['--primary-ink'],
      '--ui-primary-contrast': colors['--primary-contrast'],
    };
    for (const [key, value] of Object.entries(campusColors)) {
      if (customAccent) html.style.setProperty(key, value);
      else html.style.removeProperty(key);
    }
    Object.entries(colors).forEach(([key, value]) => html.style.setProperty(key, value));
    html.style.setProperty('--theme-window-background', `rgba(${rgb(surface).join(',')},${current.value.opacity})`);
    if (window.__PRACTICAL_DESKTOP__?.windowLabel === 'school') {
      try { localStorage.setItem(desktopUiKey, JSON.stringify({ account_id: accountId.value, style: look.effective.value, theme: html.dataset.theme })); } catch {}
    }
  }, { immediate: true, deep: true });

  function revokeWallpaper() {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = '';
    state.wallpaperUrl = '';
  }
  async function displayWallpaper(id) {
    const version = ++generation;
    revokeWallpaper();
    if (!id || !currentKey) return;
    try {
      const blob = await wallpaperStore('get', `${currentKey}:${id}`);
      if (version !== generation) return;
      if (blob instanceof Blob) { objectUrl = URL.createObjectURL(blob); state.wallpaperUrl = objectUrl; }
    } catch (error) { if (version === generation) state.error = error.message; }
  }
  function persist() {
    if (!currentKey) throw new Error('请登录后保存本机主题');
    const stored = JSON.parse(localStorage.getItem(currentKey) || '{}');
    localStorage.setItem(currentKey, JSON.stringify({
      ui_style: look.choice.value, ...stored, saved: state.saved, custom: state.custom,
    }));
  }
  watch(scope, value => {
    state.scopeRevision++;
    generation++;
    revokeWallpaper();
    state.saved = defaults(); state.preview = null; state.custom = []; state.error = '';
    currentKey = value ? localThemeKey(value) : '';
    if (!currentKey) return;
    try {
      const stored = JSON.parse(localStorage.getItem(currentKey) || 'null');
      if (stored) { state.saved = normalize(stored.saved); state.custom = Array.isArray(stored.custom) ? stored.custom.map(normalize).slice(0, 20) : []; }
    } catch { state.error = '本机主题配置无效，已使用默认主题'; }
    displayWallpaper(state.saved.wallpaper_id);
  }, { immediate: true, flush: 'sync' });
  watch([look.personalAllowed, look.personalRevision], () => {
    for (const theme of [state.saved, state.preview, ...state.custom]) {
      if (theme && !look.allowsSelection(theme.wallpaper_revision)) theme.wallpaper_id = '';
    }
    displayWallpaper(current.value.wallpaper_id);
  }, { flush: 'sync' });

  async function selectWallpaper(file) {
    if (!currentKey) throw new Error('请登录后选择本机壁纸');
    if (!look.personalAllowed.value) throw new Error('学校已统一管理壁纸和菜单图标');
    const key = currentKey;
    const revision = state.scopeRevision;
    const wallpaperRevision = look.personalRevision.value;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) throw new Error('请选择不超过 8 MB 的 JPG、PNG 或 WebP 图片');
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (!bitmap) throw new Error('图片内容无法读取');
    bitmap.close();
    if (key !== currentKey || revision !== state.scopeRevision || !look.allowsSelection(wallpaperRevision)) throw new Error('账号或学校设置已变化，请重新选择壁纸');
    const id = crypto.randomUUID();
    await wallpaperStore('put', `${key}:${id}`, file);
    if (key !== currentKey || revision !== state.scopeRevision || !look.allowsSelection(wallpaperRevision)) throw new Error('账号或学校设置已变化，请重新选择壁纸');
    return { wallpaper_id: id, wallpaper_revision: wallpaperRevision };
  }
  function preview(value) { state.preview = normalize(value); return displayWallpaper(state.preview.wallpaper_id); }
  function cancelPreview() { state.preview = null; return displayWallpaper(state.saved.wallpaper_id); }
  async function apply(value, name = '') {
    const next = normalize(value);
    const oldSaved = state.saved, oldCustom = [...state.custom];
    if (name.trim()) {
      if (state.custom.length >= 20) throw new Error('最多保存 20 个自定义主题');
      next.id = crypto.randomUUID(); next.name = name.trim().slice(0, 40);
      state.custom.push(next);
    }
    state.saved = next;
    try { persist(); } catch (error) { state.saved = oldSaved; state.custom = oldCustom; throw new Error('本机主题保存失败'); }
    state.preview = null;
    await displayWallpaper(next.wallpaper_id);
  }
  async function remove(id) {
    const item = state.custom.find(theme => theme.id === id);
    const oldSaved = state.saved, oldCustom = [...state.custom];
    state.custom = state.custom.filter(theme => theme.id !== id);
    if (state.saved.id === id) state.saved = defaults();
    try { persist(); } catch (error) { state.saved = oldSaved; state.custom = oldCustom; throw new Error('本机主题删除失败'); }
    state.preview = null;
    if (item?.wallpaper_id && state.saved.wallpaper_id !== item.wallpaper_id && !state.custom.some(theme => theme.wallpaper_id === item.wallpaper_id)) await wallpaperStore('delete', `${currentKey}:${item.wallpaper_id}`);
    await displayWallpaper(state.saved.wallpaper_id);
  }
  onBeforeUnmount(() => { generation++; revokeWallpaper(); media.removeEventListener('change', updateSystem); });
  async function reset() {
    await apply(defaults());
    look.chooseMenuIcons(FOLLOW_SCHOOL);
  }
  return { state, current, dark, look, styles, presets: themePresets, preview, cancelPreview, apply, remove, selectWallpaper, reset };
}
