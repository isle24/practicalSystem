<script setup>
import { computed, ref, onMounted, onBeforeUnmount } from 'vue';
import FormFieldLabel from './FormFieldLabel.vue';
import EducationCoursePicker from './EducationCoursePicker.vue';

const props = defineProps({request:{type:Function,required:true}});
const data=ref(null),year=ref(''),dep=ref(0),mode=ref('per_student'),rate=ref('130.00'),overrides=ref({});
const filterDep=ref(0);
const editSettings=ref(false),row=ref(null),confirmRemove=ref(0),selectedCourse=ref(null),message=ref(''),loading=ref(false),saving=ref(false);
let revision=0;
const selectedCollege=computed(()=>data.value?.colleges.find(c=>Number(c.dep_id)===Number(dep.value)));
const fmt=n=>(Number(n||0)/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const value=n=>(Number(n||0)/100).toFixed(2);
const cents=v=>/^\d{1,10}(?:\.\d{1,2})?$/.test(String(v).trim()) ? Math.round(Number(v)*100) : null;
const visibleColleges=computed(()=>filterDep.value ? data.value.colleges.filter(c=>Number(c.dep_id)===filterDep.value) : data.value?.colleges || []);
function predicted(c) {
  if (!editSettings.value) return c.limit_cents;
  const unit=cents(rate.value);
  if (mode.value==='per_student') return unit==null ? null : Math.max(unit*c.student_count,c.manual_cents??0);
  if (Object.hasOwn(overrides.value,c.dep_id)) return cents(overrides.value[c.dep_id]);
  return data.value.configured ? c.limit_cents : unit==null ? null : unit*c.student_count;
}
const totalAfter=computed(()=>{
  const values=(data.value?.colleges || []).map(predicted);
  return values.some(v=>v==null) ? null : values.reduce((sum,v)=>sum+v,0);
});
const changedBy=c=>data.value.configured && predicted(c)!=null ? predicted(c)-c.limit_cents : null;
function selectCollege(id){
  filterDep.value=Number(id);
  if (!editSettings.value && filterDep.value && filterDep.value!==Number(dep.value)) load(year.value,filterDep.value);
}
function cancelSettings(){
  mode.value=data.value.mode;rate.value=value(data.value.per_student_cents);overrides.value={};editSettings.value=false;
  selectCollege(filterDep.value);
}
function apply(d) {
  data.value=d;year.value=d.academic_year;dep.value=d.dep_id;mode.value=d.mode;rate.value=value(d.per_student_cents);overrides.value={};
  if(d.colleges.length===1) filterDep.value=Number(d.colleges[0].dep_id);
  else if(!d.colleges.some(c=>Number(c.dep_id)===filterDep.value)) filterDep.value=0;
  row.value=null;editSettings.value=false;confirmRemove.value=0;selectedCourse.value=null;
}
async function load(y='',d=0){
  const ticket=++revision;row.value=null;editSettings.value=false;confirmRemove.value=0;message.value='';loading.value=true;
  const q=new URLSearchParams();if(y)q.set('academic_year',y);if(d)q.set('dep_id',d);
  try{const result=await props.request('/practice-budget/overview?'+q);if(ticket===revision)apply(result);}
  catch(e){if(ticket===revision){data.value=null;message.value=e.message;}}
  finally{if(ticket===revision)loading.value=false;}
}
function settings(){editSettings.value=true;confirmRemove.value=0;message.value='';}
function edit(item=null){
  selectedCourse.value=item ? {key:item.course_key,code:item.course_code,title:item.course_name}:null;
  row.value=item?{...item,amount:value(item.amount_cents)}:{id:0,course_key:'',practice_type:'',organization_mode:'',student_count:'',term:year.value+'-'+(data.value.current_semester||'1'),expense_item:'',amount:'',remark:''};
  editSettings.value=false;confirmRemove.value=0;message.value='';
}
async function post(action,params){
  if(saving.value)return;
  saving.value=true;message.value='';
  try{const d=await props.request('/practice-budget/'+action,{method:'POST',body:JSON.stringify({academic_year:year.value,dep_id:dep.value,...params})});apply(d);message.value=action==='remove-line'?'已移除该行':'预算已保存';}
  catch(e){message.value=e.message;}finally{saving.value=false;}
}
const courses=filters=>props.request('/social-practice/plan-courses?'+new URLSearchParams({...filters,dep_id:dep.value}));
const modes=['集中实习','分散实习','集中项目','分散项目'];
const types=['认识实习','专业实习','生产实习','毕业实习','课内实践','毕业论文（设计）','实验实训','社会实践'];
const terms=computed(()=>[...new Set([row.value?.term,...(data.value?.years||[]).flatMap(y=>[y+'-1',y+'-2'])].filter(Boolean))]);
const canRefresh=computed(()=>!loading.value && !saving.value && !editSettings.value && !row.value);
defineExpose({canRefresh,refresh:()=>{if(canRefresh.value)load(year.value,filterDep.value);}});
onMounted(()=>load());onBeforeUnmount(()=>revision++);
</script>
<template>
  <section class="practice-budget" aria-label="实践经费预算" :aria-busy="loading || saving">
    <p v-if="message" class="budget-notice" role="status">{{ message }}</p>
    <p v-if="!data && loading" class="budget-notice" role="status">正在读取学年预算…</p>
    <template v-if="data">
      <form class="budget-allocation" @submit.prevent="editSettings && post('settings',{mode,per_student:rate,college_amounts:mode==='college'?overrides:{},dep_id:filterDep || dep})">
        <div class="budget-toolbar">
          <div class="budget-parameters">
            <label>预算学年<select :value="year" :disabled="saving || loading || editSettings || !!row" @change="load($event.target.value,filterDep)"><option v-for="y in data.years" :key="y">{{ y }}</option></select></label>
            <label><span>分配方式 <i v-if="data.can_set_school" aria-hidden="true">*</i></span><select v-model="mode" required :disabled="!data.can_set_school || saving || loading || !!row" @change="settings(); if(mode==='college' && cents(rate)==null) rate=value(data.per_student_cents)"><option value="per_student">按学生人数</option><option value="college">按学院定额</option></select></label>
            <label><span>每人预算（元）<i v-if="data.can_set_school && mode==='per_student'" aria-hidden="true">*</i></span><input v-model="rate" :disabled="!data.can_set_school || mode==='college' || saving || loading || !!row" type="number" inputmode="decimal" min="0" step="0.01" max="9999999999.99" required @input="settings"></label>
            <label>筛选学院<select :value="filterDep" :disabled="saving || loading || !!row" @change="selectCollege($event.target.value)">
              <option v-if="data.colleges.length!==1" :value="0">全部可见学院</option><option v-for="c in data.colleges" :key="c.dep_id" :value="c.dep_id">{{ c.dep_name }}</option>
            </select></label>
          </div>
          <div class="budget-allocation-note">
            <div><span>{{ data.can_set_school ? '全校' : '可见学院' }}调整后合计</span><strong>{{ totalAfter==null ? '—' : fmt(totalAfter) }} <small>元</small></strong></div>
            <p :title="data.counted_at || undefined">{{ data.counted_at ? '本学年人数已按学籍核定。' : '首次保存按学籍去重核定，在此之前为试算。' }}切回按人数时保留较高的学院核定额。</p>
          </div>
        </div>
        <div class="budget-ledger">
          <div class="budget-section-head">
            <div><h3>学院预算分配</h3><span>{{ visibleColleges.length }} 个学院</span></div>
            <div v-if="editSettings" class="budget-edit-actions"><span class="budget-edit-state">尚未保存</span>
              <button type="button" :disabled="saving" @click="cancelSettings">取消调整</button><button class="primary" :disabled="saving || totalAfter==null" type="submit">保存学校预算</button>
            </div>
            <button v-else-if="data.can_set_school" type="button" :disabled="saving || loading || !!row" @click="settings">调整学校预算</button>
          </div>
          <div v-if="data.colleges.length" class="budget-scroll budget-colleges" tabindex="0" aria-label="学院预算分配明细">
            <table><thead><tr><th scope="col">学院</th><th scope="col" class="num">在读人数</th><th scope="col" class="num">原额度（元）</th><th scope="col" class="num">调整后（元）</th><th scope="col" class="num">差额（元）</th></tr></thead>
              <tbody><tr v-for="c in visibleColleges" :key="c.dep_id">
                <th scope="row"><button v-if="!editSettings && !row" type="button" class="budget-college-link" :disabled="loading || saving" :aria-label="'查看'+c.dep_name+'课程经费'" @click="selectCollege(c.dep_id)">{{ c.dep_name }}</button><span v-else>{{ c.dep_name }}</span></th>
                <td class="num budget-students">{{ c.student_count.toLocaleString('zh-CN') }}<span class="budget-mobile-label" aria-hidden="true"> 人</span></td>
                <td class="num"><span class="budget-mobile-label" aria-hidden="true">原额度（元）</span>{{ data.configured ? fmt(c.limit_cents) : '—' }}</td>
                <td class="num"><span class="budget-mobile-label" aria-hidden="true">调整后（元）</span><input v-if="editSettings && mode==='college'" type="number" inputmode="decimal" min="0" step="0.01" required max="9999999999.99" :disabled="saving"
                  :aria-label="c.dep_name+'预算总金额'" :value="Object.hasOwn(overrides,c.dep_id)?overrides[c.dep_id]:value(predicted(c))" @input="overrides[c.dep_id]=$event.target.value"><b v-else>{{ predicted(c)==null ? '—' : fmt(predicted(c)) }}</b></td>
                <td class="num" :class="{'budget-plus':changedBy(c)>0,'budget-minus':changedBy(c)<0,'budget-unchanged':!changedBy(c)}"><span class="budget-mobile-label" aria-hidden="true">差额（元）</span>{{ changedBy(c)==null ? '—' : (changedBy(c)>0 ? '+' : '')+fmt(changedBy(c)) }}</td>
              </tr></tbody>
            </table>
          </div>
          <p v-else class="budget-empty">当前账号没有可维护的学院。</p>
        </div>
      </form>
      <section v-if="filterDep && selectedCollege && Number(dep)===filterDep && !editSettings" class="budget-ledger budget-courses">
        <header class="budget-section-head"><div><h3>课程经费使用计划</h3><span>{{ selectedCollege.dep_name }}</span></div><button v-if="data.can_manage && data.configured" type="button" class="primary" :disabled="!!row || saving || loading" @click="edit()">添加费用行</button></header>
        <dl class="budget-summary"><div v-for="[name,n] in [['学院总预算',selectedCollege.limit_cents],['已分配到课程',selectedCollege.allocated_cents],['待审批预扣',selectedCollege.held_cents],['已批准占用',selectedCollege.approved_cents]]" :key="name"><dt>{{ name }}</dt><dd>{{ fmt(n) }} <small>元</small></dd></div></dl>
        <p v-if="!data.configured" class="budget-notice">本学年尚未核定。当前按每人 {{ value(data.per_student_cents) }} 元试算，学校保存预算后即可填写费用。</p>
        <form v-if="row" class="budget-editor" @submit.prevent="post('line',row)">
          <h4>{{row.id?'调整费用行':'添加费用行'}}</h4>
          <div class="budget-fields">
            <EducationCoursePicker class="budget-course-choice" purpose="budget" v-model="row.course_key" :selected="selectedCourse" :dep-id="dep" :fetch-courses="courses" label="教务课程" required @select="selectedCourse=$event"/>
            <label><FormFieldLabel required>实习类型</FormFieldLabel><input v-model="row.practice_type" list="practice-budget-types" required maxlength="80"><datalist id="practice-budget-types"><option v-for="t in types" :key="t" :value="t"/></datalist></label>
            <label><FormFieldLabel required>组织形式</FormFieldLabel><input v-model="row.organization_mode" list="practice-budget-modes" required maxlength="80"><datalist id="practice-budget-modes"><option v-for="m in modes" :key="m" :value="m"/></datalist></label>
            <label><FormFieldLabel :required="false">学生人数</FormFieldLabel><input v-model="row.student_count" type="number" min="0" max="10000000" step="1"></label>
            <label><FormFieldLabel required>执行学期</FormFieldLabel><select v-model="row.term" required><option v-for="t in terms" :key="t" :value="t">{{t}}</option></select></label>
            <label><FormFieldLabel required>预计金额（元）</FormFieldLabel><input v-model="row.amount" type="number" min="0" step="0.01" max="9999999999.99" required></label>
            <label><FormFieldLabel required>经费使用事项</FormFieldLabel><input v-model="row.expense_item" required maxlength="500" placeholder="例如学生实习交通费"></label>
            <label class="budget-wide"><FormFieldLabel :required="false">备注</FormFieldLabel><input v-model="row.remark" maxlength="500"></label>
          </div>
          <footer><button type="button" :disabled="saving" @click="row=null">取消</button><button class="primary" :disabled="saving||!row.course_key" type="submit">保存费用行</button></footer>
        </form>
        <div v-if="data.lines.length" class="budget-scroll budget-lines" tabindex="0" aria-label="学院课程费用明细"><table><thead><tr><th scope="col">课程（环节）</th><th scope="col">类型 / 组织形式</th><th scope="col" class="num">人数</th><th scope="col">执行学期</th><th scope="col">经费使用事项</th><th scope="col" class="num">预计金额（元）</th><th scope="col">备注</th><th v-if="data.can_manage" scope="col">操作</th></tr></thead>
          <tbody><tr v-for="(l,i) in data.lines" :key="l.id">
            <th scope="row" class="budget-course-name"><span class="budget-line-number">{{ i+1 }}</span> {{ l.course_name }}<small>{{l.course_code}} · {{l.course_key.startsWith('execution:')?'教务同步':'教务教学计划'}}</small></th>
            <td data-caption="类型 / 组织形式">{{l.practice_type}}<small>{{l.organization_mode}}</small></td><td class="num" data-caption="人数">{{l.student_count??'—'}}</td><td data-caption="执行学期">{{l.term}}</td><td data-caption="经费使用事项">{{l.expense_item}}</td><td class="num" data-caption="预计金额（元）"><b>{{fmt(l.amount_cents)}}</b></td><td data-caption="备注">{{l.remark || '—'}}</td>
            <td v-if="data.can_manage" class="budget-line-actions"><template v-if="confirmRemove===l.id"><button type="button" :disabled="saving" @click="post('remove-line',{id:l.id})">确认移除</button><button type="button" :disabled="saving" @click="confirmRemove=0">取消</button></template><template v-else><button type="button" :disabled="saving || !!row" @click="edit(l)">调整</button><button type="button" :disabled="saving || !!row" @click="confirmRemove=l.id">移除</button></template></td>
          </tr></tbody></table>
        </div><p v-else class="budget-empty">本学院本学年尚未填写课程费用行。</p>
      </section>
      <p v-else-if="data.colleges.length && !filterDep && !editSettings" class="budget-college-help">选择学院名称，可查看该学院的课程经费使用计划。</p>
    </template>
  </section>
</template>

<style scoped>
.practice-budget,.budget-allocation { display: grid; align-content: start; gap: 12px; min-width: 0; font-size: 13px; line-height: 1.45; }
.practice-budget :is(h3,h4,dl,dd,p) { margin: 0; }
.practice-budget :is(h3,h4) { line-height: 1.4; font-family: inherit; font-size: 14px; font-weight: 600; }
.practice-budget :is(input,select,button) { max-width: 100%; box-sizing: border-box; margin: 0; min-width: 0; min-height: 36px; padding: 5px 10px; border: 1px solid var(--expense-line); border-radius: 7px; background: var(--expense-surface); color: var(--expense-text); font-family: inherit; font-size: 13px; line-height: 1.35; }
.practice-budget :is(select,input) { width: 100%; }
.practice-budget button { cursor: pointer; }
.practice-budget button.primary { color: white; border-color: #165dff; background: #165dff; }
.practice-budget button:disabled { cursor: default; opacity: .55; }
.practice-budget :is(select,input):disabled { background: var(--expense-subtle); color: var(--expense-muted); -webkit-text-fill-color: var(--expense-muted); opacity: 1; }
.practice-budget :focus-visible { outline: 2px solid var(--expense-blue); outline-offset: 1px; }
.practice-budget label { display: grid; align-content: start; gap: 4px; min-width: 0; color: var(--expense-muted); font-size: 12px; font-weight: 500; }
.budget-toolbar { display: flex; flex-wrap: wrap; align-items: end; gap: 8px 16px; padding: 10px 12px; border: 1px solid var(--expense-line); border-radius: 8px; background: var(--expense-subtle); }
.budget-parameters { flex: 1 1 472px; max-width: 650px; min-width: 0; display: grid; grid-template-columns: 1fr 1.05fr 1.05fr 1.35fr; gap: 10px; }
.budget-parameters i { font-style: normal; color: var(--app-danger,var(--danger,#b6424f)); }
.budget-allocation-note { display: flex; align-items: center; gap: 12px; flex: 1 1 280px; min-width: 0; padding: 6px 10px; border: 1px solid var(--expense-line); border-radius: 7px; background: var(--expense-surface); }
.budget-allocation-note > div { flex: 0 0 auto; display: grid; gap: 1px; }
.budget-allocation-note span,.budget-allocation-note p { font-size: 11px; line-height: 1.4; color: var(--expense-muted); }
.budget-allocation-note p { border-inline-start: 1px solid var(--expense-line); padding-inline-start: 12px; }
.budget-allocation-note strong { color: var(--expense-blue); font-size: 16px; line-height: 1.25; }
.budget-allocation-note small,.budget-summary small { color: var(--expense-muted); font-size: 11px; font-weight: 400; }
.budget-allocation-note strong,.num,.budget-summary dd,.budget-line-number { font-variant-numeric: tabular-nums; }
.budget-ledger { min-width: 0; border: 1px solid var(--expense-line); border-radius: 8px; overflow: clip; background: var(--expense-surface); }
.budget-section-head,.budget-section-head > div,.budget-editor footer { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 10px; }
.budget-section-head { justify-content: space-between; min-height: 36px; padding: 4px 12px; border-block-end: 1px solid var(--expense-line); }
.budget-section-head span,.budget-college-help,.budget-empty,.budget-notice { font-size: 12px; color: var(--expense-muted); }
.budget-section-head .budget-edit-state { color: var(--expense-blue); }
.budget-section-head button,.budget-line-actions button { min-height: 28px; padding: 3px 9px; font-size: 12px; }
.budget-scroll { max-width: 100%; min-width: 0; overflow: auto; }
.budget-scroll:focus-visible { outline-offset: -2px; }
.budget-colleges { max-height: 308px; scrollbar-width: thin; }
.practice-budget table { width: 100%; border-spacing: 0; text-align: start; font-size: 13px; }
.practice-budget :is(td,th) { padding: 5px 12px; text-align: start; border-bottom: 1px solid var(--expense-line); }
.practice-budget thead th { background: var(--expense-subtle); color: var(--expense-muted); font-size: 12px; font-weight: 600; white-space: nowrap; }
.practice-budget tbody th { font-weight: 500; }
.practice-budget tbody tr:last-child > * { border-bottom: 0; }
.budget-colleges :is(th,td) { height: 34px; box-sizing: border-box; padding-block: 2px; }
.budget-colleges thead th { position: sticky; top: 0; z-index: 1; }
.budget-colleges .budget-college-link { display: block; min-height: 28px; border: 0; border-radius: 3px; padding: 2px 0; color: var(--expense-text); font-size: inherit; font-weight: 500; background: transparent; text-align: start; }
.budget-colleges tr:hover,.budget-colleges tr:focus-within { background: var(--expense-subtle); }
.budget-colleges .budget-college-link:is(:hover,:focus-visible) { color: var(--expense-blue); text-decoration: underline; }
.practice-budget .num { text-align: end; white-space: nowrap; }
.num input { max-width: 142px; min-height: 28px; padding-block: 2px; text-align: end; font-variant-numeric: tabular-nums; }
.budget-plus { color: var(--success-ink, var(--app-success, #147050)); } .budget-minus { color: var(--danger,var(--app-danger,#b93548)); }
.budget-unchanged { color: var(--expense-muted); }
.budget-mobile-label { display: none; }
.budget-empty,.budget-notice { padding: 12px; }
.budget-notice { border-inline-start: 3px solid var(--expense-blue); background: var(--expense-subtle); }
.budget-summary { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); padding: 12px 0; background: var(--expense-subtle); border-bottom: 1px solid var(--expense-line); }
.budget-summary > div { min-width: 0; padding: 0 12px; }
.budget-summary > div + div { border-inline-start: 1px solid var(--expense-line); }
.budget-summary dt { font-size: 12px; color: var(--expense-muted); }
.budget-summary dd { margin-top: 4px; font-size: 16px; font-weight: 600; overflow-wrap: anywhere; }
.budget-summary > div:first-child dd { color: var(--expense-blue); }
.budget-editor { display: grid; gap: 12px; padding: 12px; border-bottom: 1px solid var(--expense-line); }
.budget-fields { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 12px; }
.budget-fields .budget-course-choice { grid-column: span 2; }
.budget-fields .budget-wide { grid-column: 1/-1; }
.budget-editor footer { justify-content: end; }
.budget-lines :is(td,th) { vertical-align: top; padding: 8px 10px; }
.budget-lines td small,.budget-course-name small { display: block; color: var(--expense-muted); font-weight: 400; font-size: 11px; }
.budget-line-number { color: var(--expense-muted); font-size: 11px; }
.budget-line-actions { white-space: nowrap; }
.budget-line-actions button { margin: 0 2px; }
@container expense (max-width: 790px) {
  .budget-parameters { max-width: none; }
  .budget-allocation-note { flex: 1 1 100%; }
  .budget-allocation-note > div { display: flex; align-items: baseline; gap: 8px; }
}
@container expense (max-width: 620px) {
  .budget-course-choice { --social-project-control-height: 44px; }
  .budget-parameters,.budget-summary,.budget-fields { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .budget-toolbar { gap: 8px; padding: 10px; }
  .budget-parameters { column-gap: 8px; }
  .budget-allocation-note { align-items: stretch; flex-direction: column; gap: 4px; }
  .budget-allocation-note > div { justify-content: space-between; }
  .budget-allocation-note p { border: 0; padding: 0; }
  .practice-budget :is(input,select) { min-height: 44px; font-size: 16px; }
  .practice-budget button,.budget-section-head button,.budget-line-actions button,.budget-colleges .budget-college-link { min-height: 44px; }
  .budget-section-head { padding: 4px 8px; }
  .budget-colleges { max-height: none; }
  .practice-budget :is(table,tbody) { display: block; }
  .practice-budget thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .practice-budget tbody tr { display: grid; align-items: start; border-block-end: 1px solid var(--expense-line); }
  .practice-budget tbody tr:last-child { border: 0; }
  .practice-budget tbody :is(th,td) { min-width: 0; height: auto; padding: 0; border: 0; white-space: normal; overflow-wrap: anywhere; }
  .budget-colleges tbody tr { grid-template-columns: repeat(3,minmax(0,1fr)); padding: 4px 8px 10px; gap: 2px 6px; }
  .budget-colleges th[scope="row"] { grid-column: span 2; align-self: center; }
  .budget-colleges .budget-students { align-self: center; color: var(--expense-muted); font-size: 12px; }
  .budget-colleges .num:nth-child(3) { text-align: start; }
  .budget-mobile-label,.budget-lines td[data-caption]::before { display: block; color: var(--expense-muted); font-size: 11px; line-height: 1.55; }
  .budget-students .budget-mobile-label { display: inline; }
  .budget-colleges .num input { max-width: 100%; padding-inline: 4px; }
  .budget-summary { gap: 12px 0; }
  .budget-summary > div:nth-child(odd) { border-inline-start: 0; }
  .budget-fields .budget-wide,.budget-fields .budget-course-choice { grid-column: 1/-1; }
  .budget-lines tbody tr { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; padding: 12px; }
  .budget-lines td[data-caption]::before { content: attr(data-caption); }
  .budget-lines .num { text-align: start; }
  .budget-lines .budget-course-name,.budget-lines .budget-line-actions { grid-column: 1/-1; }
  .budget-line-actions { text-align: end; }
}
@container expense (max-width: 370px) {
  .budget-fields { grid-template-columns:minmax(0,1fr); }
  .budget-parameters { grid-template-columns: minmax(0,1fr) minmax(0,1.1fr); }
  .budget-parameters :is(input,select) { padding-inline: 4px; }
}
</style>
