<template>
  <WordPaper ref="paper" v-bind="$attrs" :layout="layout" :front="front" :editable="editable" :values="values" :numbered="kind!=='summary'" :heading="kind==='report'?{key:'title',label:'报告题目',max:180}:null" :omit-empty="['additional']">
    <template #actions><slot name="actions" /></template>
    <template #tools><slot name="tools" /></template>
    <template #front="{page,positions,jump}">
      <div v-if="page===0" class="social-cover" :class="kind">
        <template v-if="kind==='report'">
          <small v-if="record.status==='wait'">{{ record.version?'学生提交稿（待审核）':'本人提交稿（待审核）' }}</small>
          <h1>成都锦城学院<br>社会实践课程报告</h1>
          <div v-for="[key,label] in student" :key="key" class="cover-line">
            <b>{{ label.length===2 ? label.split('').join('　　') : label }}{{ label?'：':'' }}</b>
            <div>
              <template v-if="key==='dates'">
                <template v-for="(k,i) in ['start_date','end_date']" :key="k">
                  <span v-if="i">—</span>
                  <input v-if="editable && !cover[k]" :aria-label="i?'实践结束日期（选填）':'实践开始日期（选填）'" type="date" :value="values[k]" @input="set(k,$event)">
                  <span v-else>{{ date(cover[k]||values[k],i) }}</span>
                </template>
              </template>
              <template v-else-if="editable && open.includes(key) && !cover[key]">
                <select v-if="key==='practice_method' || key==='activity_type'" :aria-label="label+'（选填）'" :value="values[key] || ''" @change="set(key,$event)">
                  <option value="">请选择（选填）</option>
                  <option v-for="(text,value) in key==='practice_method'?reportPracticeMethods:activities" :key="value" :value="value">{{ text }}</option>
                </select>
                <input v-else :aria-label="label+'（选填）'" :value="values[key]" placeholder="点击填写（选填）" @input="set(key,$event)">
              </template>
              <span v-else-if="key==='practice_method'">{{ method==='team'?'☑︎':'□' }}团队实践　{{ method==='individual'?'☑︎':'□' }}个人实践</span>
              <span v-else>{{ cover[key] || values[key] }}</span>
            </div>
          </div>
          <div class="month">{{ month }}</div>
        </template>
        <template v-else>
          <img :src="logo" alt="成都锦城学院">
          <h1>{{ kind==='summary'?'《社会实践》课程总结':'《社会实践》\n课程教学大纲' }}</h1>
          <div v-for="[key,label] in teacher[kind]" :key="key" class="cover-line">
            <b>{{ label }}</b><div>{{ cover[key] || fixed[key] }}</div>
          </div>
          <div v-if="kind==='summary'" class="month">
            <input v-if="editable" aria-label="落款日期（选填）" type="date" :value="values.document_date" @input="set('document_date',$event)">
            <span v-else>{{ date(values.document_date) }}</span>
          </div>
        </template>
      </div>
      <div v-else-if="page===2" class="paper-contents">
        <h1>目　录</h1>
        <template v-for="(b,i) in layout.blocks" :key="i">
          <button v-if="b.level" :class="{indent:b.level===3}" @click="jump(i)">{{ b.key==='title'?values.title || '报告题目':b.title }}<i/>{{ (positions[i] || 0)+1 }}</button>
        </template>
        <div>I</div>
      </div>
    </template>
    <template #start><div v-if="kind==='summary'" style="height:118px" /></template>
    <template #extra="context"><slot name="extra" v-bind="context" /></template>
    <template #end>
      <table v-if="kind==='syllabus'" class="paper-signature">
        <tbody><tr><td>撰写人</td><td>{{ cover.teacher }}</td></tr>
        <tr><td>学院审定意见</td><td>负责人签字：　　　　　<br>年　　月　　日</td></tr></tbody>
      </table>
      <p v-else-if="kind==='summary'" class="summary-note">说明：1.字数不少于2000字；2.指导教师可根据专业及实习课程特点添加其他内容。</p>
    </template>
  </WordPaper>
</template>

<script setup>
import { computed, ref } from 'vue';
import logo from '../assets/social-school-logo.png';
import WordPaper from './word/WordPaper.vue';
import { reportPracticeMethods, practiceActivityTypes } from '../socialPracticeDocuments';
defineOptions({ inheritAttrs:false });
const props=defineProps({ record:Object, layout:Object, values:Object, editable:Boolean });
const emit=defineEmits(['cover']);
const paper=ref(null);
const kind=computed(()=>props.layout.kind);
const cover=computed(()=>props.record.cover || {});
const front=computed(()=>kind.value==='report'?['报告封面','封面背页','目录']:['封面']);
const method=computed(()=>cover.value.practice_method || props.values.practice_method);
const open=['team_name','location','practice_method','activity_type'];
const activities=Object.fromEntries(practiceActivityTypes.map(name=>[name,name]));
const student=[['department','学院'],['class_name','班级'],['student','姓名'],['number','学号'],['team_name','团队名称'],['',''],['activity_type','实践类型'],['location','实践地点'],['practice_method','实践方式'],['dates','实践时间'],['score','成绩']];
const teacher={
  syllabus:[['course_code','课程代码'],['category','课程类别'],['credit_hours','学分/学时'],['method','考核方式'],['term','开课学期'],['organizer','开课单位'],['grade','适用年级']],
  summary:[['department','学院名称'],['majors','专　　业'],['teacher','指导教师'],['count','指导人数'],['term','学年学期']],
};
const fixed={category:'社会实践',method:'考查'};
const month=computed(()=>{
  const [y,m]=(props.record.submitted_at || '').split('-');
  return m?y+'年'+Number(m)+'月':'年　月';
});
function date(value,short=false) {
  if(!value) return short?'　月　日':'　年　月　日';
  const [y,m,d]=value.split('-');
  return (short && (cover.value.start_date || props.values.start_date)?.startsWith(y)?'':y+'年')+Number(m)+'月'+Number(d)+'日';
}
function set(key,event){ emit('cover',key,event.target.value); }
defineExpose({ show:n=>paper.value.show(n), jump:i=>paper.value.jump(i) });
</script>

<style scoped>
:deep(.syllabus .wp-heading) { font-size:12pt; padding:9px 0 4px; }
:deep(.syllabus .depth-1) { font-size:22pt; padding:0 0 21px; }
:deep(.syllabus .wp-block) { --para-gap:4px; }
:deep(.summary .wp-heading) { font:inherit; font-weight:bold; padding:13px 0 0; }
:deep(.summary .wp-block) { --para-gap:0px; }
.social-cover { position:relative; padding:162px 120px 60px; text-align:center; }
.social-cover h1,.paper-contents h1 { font:700 26pt/1.6 "华文中宋","Songti SC",serif; white-space:pre-line; margin:0 0 36px; color:#101010; }
.social-cover small { position:absolute; top:54px; right:115px; }
.cover-line { display:flex; margin:auto; width:488px; align-items:end; min-height:45px; font:16pt/1.5 "楷体","Kaiti SC",serif; }
.cover-line b { width:124px; text-align:right; font:16pt/1.5 "黑体",sans-serif; }
.cover-line>div { flex:1; min-height:32px; min-width:0; border-bottom:1px solid #111; overflow-wrap:anywhere; }
.social-cover :is(input,select) { background:#f3f7ff; text-align:center; color:#162b4c; border:0; border-radius:4px; font:16px/31px system-ui; height:31px; padding:0; width:100%; }
.social-cover input[type=date] { width:160px; }
.month { margin-top:130px; font-size:18pt; }
.syllabus { padding:76px 96px; }
.syllabus img { display:block; width:100%; padding:0 330px 10px 20px; border-bottom:1px solid; }
.syllabus h1 { font-family:"微软雅黑",sans-serif; font-weight:400; margin:70px 0; line-height:2; }
.syllabus .cover-line b { width:160px; text-align:justify; text-align-last:justify; margin-right:18px; }
.syllabus .cover-line { font:14pt/1.5 "微软雅黑",sans-serif; }
.summary img { width:350px; }
.summary h1 { margin:42px 0; }
.summary .cover-line { width:342px; min-height:62px; font:14pt/1.25 "宋体",serif; }
.summary .cover-line b { font:inherit; text-align:left; width:90px; }
.summary .cover-line>div { text-align:left; min-height:24px; }
.paper-contents { padding:135px 120px 0; }
.paper-contents h1 { text-align:center; font-size:18pt; }
.paper-contents button { display:flex; width:100%; color:inherit; font:600 14pt/1.85 "宋体","Songti SC",serif; padding:0; align-items:baseline; white-space:normal; text-align:left; }
.paper-contents button.indent { padding-left:28px; font-weight:400; }
.paper-contents i { border-bottom:1px dotted; flex:1; }
.paper-contents>div { position:absolute; bottom:52px; left:50%; }
.paper-signature { width:100%; border-collapse:collapse; break-inside:avoid; }
.paper-signature td { border:1px solid; height:46px; padding:10px; }
.paper-signature td:first-child { width:78px; text-align:center; font-weight:bold; }
.paper-signature tr:last-child td:last-child { height:266px; text-align:right; vertical-align:bottom; }
.summary-note { color:#e00; text-indent:2em; font:700 16pt/1.95 "仿宋","Songti SC",serif; }
</style>
