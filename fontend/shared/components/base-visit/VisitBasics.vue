<script setup>
import { computed, inject } from 'vue';
import { X } from '@lucide/vue';
import FormFieldLabel from '../FormFieldLabel.vue';
import VisitChoice from './VisitChoice.vue';
import { visitContext } from '../../baseVisitRecords';

const { form, editable } = inject(visitContext);
const emit = defineEmits(['select']);
const period = computed(() => form.value.actual_at ? Number(form.value.actual_at.slice(11, 13)) < 12 ? '上午' : '下午' : '');
const plan = computed(() => form.value.visit_id ? '#' + form.value.visit_id + ' · ' + (form.value.visit_date || '未安排日期') : '');
function useNow() {
  const now = new Date();
  form.value.actual_at = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0,19);
}
</script>

<template>
  <section class="visit-block">
    <h3>走访信息</h3>
    <div class="visit-grid">
      <div v-if="editable && !form.id && !form.fromPlan" class="visit-field">
        <FormFieldLabel required :help="form.visit_id ? '已按关联安排确定基地。如需更换，请先清除安排。' : '选择后可保存草稿。'">实习基地</FormFieldLabel>
        <VisitChoice kind="base" label="实习基地" :value="form.base_id" :selected="form.base_name" :disabled="Boolean(form.visit_id)" @select="emit('select', 'base', $event)" />
      </div>
      <div v-else class="visit-field"><small>基地名称</small><strong>{{ form.base_name }}</strong></div>
      <div v-if="editable && !form.id && !form.fromPlan" class="visit-field">
        <FormFieldLabel :required="false" help="仅可选择可填写且尚无记录的安排。">关联走访安排</FormFieldLabel>
        <VisitChoice kind="plan" label="关联走访安排" :value="form.visit_id" :selected="plan" @select="emit('select', 'plan', $event)" />
      </div>
      <div v-else class="visit-field"><small>关联走访安排</small><span>{{ plan || '独立记录' }}</span></div>
      <template v-if="form.base_id">
        <div class="visit-field"><small>所属学院</small><span>{{ form.base_department || '缺少所属学院，请先维护基地资料' }}</span></div>
        <div class="visit-field"><small>基地地址</small><span>{{ form.base_address || '—' }}</span></div>
        <div class="visit-field">
          <template v-if="editable">
            <FormFieldLabel submit-required help="按实际时间确定年度与上午、下午时段，2000 年起，不可晚于当前时间。">实际走访时间</FormFieldLabel>
            <input v-model="form.actual_at" class="visit-input" type="datetime-local" step="1" min="2000-01-01T00:00" aria-label="实际走访时间">
            <span class="visit-options"><button type="button" class="visit-link" @click="useNow">使用当前时间</button>{{ period }}</span>
          </template>
          <template v-else><small>实际走访时间</small><span>{{ form.actual_at.replace('T',' ') || '—' }} {{ period }}</span></template>
        </div>
        <label class="visit-field">
          <template v-if="editable">
            <FormFieldLabel submit-required help="填写合作单位现场接待人员姓名。">合作单位对接人</FormFieldLabel>
            <input v-model="form.contact_person" class="visit-input" maxlength="180" aria-label="合作单位对接人">
          </template>
          <template v-else><small>合作单位对接人</small><span>{{ form.contact_person || '—' }}</span></template>
        </label>
        <div class="visit-field">
          <template v-if="editable">
            <FormFieldLabel submit-required>参加人员（走访人）</FormFieldLabel>
            <VisitChoice kind="participant" label="参加人员" :people="form.people" @select="form.people.push($event)" />
            <div v-if="form.people.length" class="visit-options">
              <button v-for="(person, i) in form.people" :key="person.account_id" type="button" class="visit-btn" :aria-label="'移除' + person.name" @click="form.people.splice(i, 1)">
                {{ person.name }}<X :size="14" />
              </button>
            </div>
          </template>
          <template v-else><small>参加人员（走访人）</small><span>{{ form.people.map(p => p.name).join('、') || form.participants || '—' }}</span></template>
        </div>
        <label v-if="editable" class="visit-field">
          <FormFieldLabel :required="false" help="留空时自动使用所选人员姓名，填写时请输入完整名单。">参加人员补充</FormFieldLabel>
          <input v-model="form.participants" class="visit-input" maxlength="500">
        </label>
        <div v-else-if="form.participants && !form.participants_auto_generated" class="visit-field"><small>参加人员补充</small><span>{{ form.participants }}</span></div>
      </template>
    </div>
  </section>
</template>
