<script setup>
import { computed, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { Settings2 } from '@lucide/vue';
import { request } from '../api/client';
import OperationDialog from './OperationDialog.vue';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';

const emit = defineEmits(['saved']);
const visible = ref(false), busy = ref(false), error = ref('');
const modules = ref({}), departments = ref([]), overrides = ref({});
const available = computed(() => Object.keys(modules.value).filter(key => !overrides.value[key]));
const teachingCount = computed(() => departments.value.filter(d => !d.disabled && d.teaching).length);
const missing = computed(() => Object.keys(overrides.value).find(key => {
  const rule = overrides.value[key];
  return rule.mode === 'selected' && !rule.dep_ids.length;
}));

async function open() {
  busy.value = true;
  error.value = '';
  try {
    const data = await request('/archive/department-filters');
    modules.value = data.modules;
    departments.value = data.departments.map(d => ({
      value: Number(d.dep_id), teaching: d.is_teaching_unit === 'true', disabled: d.flag !== 'on',
      label: d.dep_name + (d.dep_code ? '（' + d.dep_code + '）' : '') + (d.flag === 'on' ? '' : ' · 已停用'),
    }));
    const enabled = new Set(departments.value.filter(d => !d.disabled).map(d => d.value));
    overrides.value = Object.fromEntries(Object.entries(data.overrides).map(([key, rule]) => {
      const selected = rule.dep_ids || [];
      const ids = selected.filter(id => enabled.has(id));
      if (ids.length < selected.length) error.value = '已移除停用或已删除的学院，请核对后保存。';
      return [key, { mode: rule.mode, dep_ids: ids }];
    }));
    visible.value = true;
  } catch (reason) {
    ElMessage.error(reason.message);
  } finally {
    busy.value = false;
  }
}

async function save() {
  busy.value = true;
  error.value = '';
  try {
    await request('/config/save', { method: 'POST', body: JSON.stringify({
      group: 'system', key: 'department_filters', description: '列表学院显示例外', value: overrides.value,
    }) });
    visible.value = false;
    emit('saved');
    ElMessage.success('学院显示配置已保存。请刷新已打开的业务页面。');
  } catch (reason) {
    error.value = reason.message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <el-button :icon="Settings2" :loading="busy" @click="open">学院显示配置</el-button>
  <OperationDialog :visible="visible" title="学院显示配置" dialog-class="menu-dialog" :busy="busy" @close="visible = false">
    <div class="department-settings">
      <strong>默认显示已启用的教学单位（{{ teachingCount }} 个）</strong>
      <p>特殊配置会替换该模块的默认学院选项。账号权限、业务记录、统计和导出范围保持不变。</p>
      <div class="exception-heading">
        <strong>特殊配置</strong>
        <el-select :model-value="''" filterable placeholder="选择要配置的模块" aria-label="选择要配置的模块"
          :disabled="!available.length || busy" @change="key => overrides[key] = { mode: 'selected', dep_ids: [] }">
          <el-option v-for="key in available" :key="key" :value="key" :label="modules[key]" />
        </el-select>
      </div>
      <p v-if="!Object.keys(overrides).length">所有模块均使用默认范围。</p>
      <div v-for="(rule, key) in overrides" :key="key" class="exception-row">
        <div class="exception-heading">
          <strong>{{ modules[key] }}</strong>
          <el-button link type="primary" :disabled="busy" @click="delete overrides[key]">恢复默认</el-button>
        </div>
        <label>
          <FormFieldLabel required>显示范围</FormFieldLabel>
          <el-select v-model="rule.mode" :disabled="busy" :aria-label="modules[key] + '显示范围'" @change="rule.dep_ids = []">
            <el-option value="all" label="全部启用学院" />
            <el-option value="selected" label="仅指定学院" />
            <el-option v-if="key === 'expense'" value="funded" label="仅有经费的学院" />
          </el-select>
        </label>
        <label v-if="rule.mode === 'selected'">
          <FormFieldLabel required :error="!rule.dep_ids.length ? '请至少选择一个学院' : ''">指定学院</FormFieldLabel>
          <el-select-v2 v-model="rule.dep_ids" multiple filterable clearable :options="departments" :disabled="busy"
            :aria-label="modules[key] + '指定学院'" placeholder="按学院名称或代码查找" />
        </label>
        <p v-else-if="rule.mode === 'funded'">按所选预算年度已核定的学院预算额度筛选，额度须大于 0 元。</p>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
    </div>
    <template #footer>
      <el-button :disabled="busy" @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="busy" :disabled="!!missing" @click="save">保存配置</el-button>
    </template>
  </OperationDialog>
</template>

<style scoped>
.department-settings { overflow: auto; min-height: 0; padding: 18px 20px; font-size: 14px; }
.department-settings p { color: var(--muted); font-size: 13px; line-height: 1.6; margin: 6px 0 0; }
.department-settings [role="alert"] { color: var(--danger); }
.exception-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.department-settings > .exception-heading { margin: 20px 0 12px; }
.exception-heading .el-select { width: 200px; }
.exception-row { border-top: 1px solid var(--line); padding: 12px 0; }
.exception-row label { display: grid; grid-template-columns: 116px minmax(0, 1fr); align-items: center; gap: 8px; margin-top: 10px; }
@media (max-width: 560px) { .exception-row label { grid-template-columns: minmax(0, 1fr); } }
</style>
