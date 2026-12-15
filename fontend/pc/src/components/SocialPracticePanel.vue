<template>
  <section class="social-practice-panel">
    <el-alert
      v-if="state.message"
      :title="state.message"
      :type="state.error ? 'error' : 'success'"
      :closable="false"
      show-icon
    />

    <template v-if="panel === 'overview'">
      <PageHeading title="社会实践总览" description="按当前账号的数据范围查看计划、参与、材料、成绩和归档进度。"
        hint="管理员进入计划或项目管理，学生可报名集中项目或填报个人分散项目。" view-key="overview">
        <el-button :icon="RefreshCw" :loading="state.loading" @click="loadOverview">刷新</el-button>
      </PageHeading>
      <section class="social-overview-body" aria-label="社会实践指标及业务主线">
        <div class="social-overview-grid">
          <article v-for="item in overviewCards" :key="item.key">
            <span class="social-overview-icon" :class="item.tone"><component :is="item.icon" :size="17" /></span>
            <div><small>{{ item.label }}</small><strong>{{ state.overview[item.key] || 0 }}</strong></div>
          </article>
        </div>
        <section class="social-flow-band">
          <header><Workflow :size="18" /><strong>业务主线</strong></header>
          <div>
            <span>计划发布</span><ChevronRight :size="15" />
            <span>项目填报与实施审批</span><ChevronRight :size="15" />
            <span>安全确认与实施</span><ChevronRight :size="15" />
            <span>成果提交与评分</span><ChevronRight :size="15" />
            <span>归档</span>
          </div>
        </section>
      </section>
    </template>

    <template v-else-if="panel === 'statistics'">
      <PageHeading title="社会实践统计" description="按年级、实践模式和学院查看计划、项目及学生参与情况。" view-key="statistics">
        <el-button v-if="can('social_practice:export')" :icon="Download" @click="openCourseExport">导出课程资料</el-button>
        <el-button v-if="can('social_practice:export')" :loading="state.saving" @click="queueExport({ kind: 'overview', grade_id: state.filters.grade_id, dep_id: state.filters.dep_id })">导出统计汇总</el-button>
        <el-button :icon="RefreshCw" :loading="state.loading" @click="loadStatistics">刷新</el-button>
      </PageHeading>
      <div class="social-stat-filters">
        <el-select v-model="state.filters.grade_id" clearable filterable placeholder="请选择年级"><el-option v-for="item in state.options.grades" :key="item.grade_id" :label="item.grade_name" :value="item.grade_id" /></el-select>
        <el-select v-model="state.filters.dep_id" clearable filterable placeholder="请选择学院"><el-option v-for="item in listDepartments(state.options, 'social_practice')" :key="item.dep_id" :label="item.dep_name" :value="item.dep_id" /></el-select>
        <el-button type="primary" @click="loadStatistics">查询</el-button>
      </div>
      <div class="social-overview-grid social-stat-summary"><article v-for="item in statisticCards" :key="item.key"><span class="social-overview-icon" :class="item.tone"><component :is="item.icon" :size="17" /></span><div><small>{{ item.label }}</small><strong>{{ state.statistics.summary?.[item.key] || 0 }}</strong></div></article></div>
      <div class="social-stat-grid">
        <section class="social-stat-card"><header><strong>按年级</strong><small>计划数量</small></header><el-table width-storage-key="social-practice-panel:state-statistics-by-grade" :data="state.statistics.by_grade || []" size="small" max-height="250"><el-table-column type="index" label="序号" width="66" /><el-table-column prop="grade_name" label="年级" /><el-table-column prop="plan_count" label="计划数" width="100" /></el-table></section>
        <section class="social-stat-card"><header><strong>实践模式</strong><small>项目数量</small></header><el-table width-storage-key="social-practice-panel:state-statistics-by-mode" :data="state.statistics.by_mode || []" size="small" max-height="250"><el-table-column type="index" label="序号" width="66" /><el-table-column prop="practice_mode" label="模式"><template #default="{ row }">{{ modeText(row.practice_mode) }}</template></el-table-column><el-table-column prop="project_count" label="项目数" width="100" /><el-table-column prop="plan_count" label="计划数" width="100" /></el-table></section>
        <section class="social-stat-card social-stat-card-wide"><header><strong>学院参与情况</strong><small>学生参与与项目分配</small></header><el-table width-storage-key="social-practice-panel:state-statistics-by-college" :data="state.statistics.by_college || []" size="small" max-height="max(238px, 55vh)"><el-table-column type="index" label="序号" width="66" /><el-table-column prop="dep_name" label="学院" min-width="180" /><el-table-column prop="student_count" label="学生数" width="100" /><el-table-column prop="assigned_count" label="已分配/已参与" width="130" /></el-table></section>
      </div>
    </template>

    <template v-else>
      <el-alert v-if="panelResource === 'plan' && state.options.filtersLoaded && !planApprovalReady" :title="planApprovalUpgradeMessage" type="warning" :closable="false" show-icon />
      <SocialPracticeNavigation v-if="projectPanel || panel === 'implementations'" :area="projectPanel ? 'projects' : 'implementations'"
        :mode="projectMode" :section="projectPanel ? projectSection : implementationSection" :student="isStudent" :can-declare="can('social_practice:declare')" :can-view-archive="can('social_practice:view')" @archives="emit('open-archives')"
        @mode="selectMode" @section="selectSection" @records="openEnrollmentRecords()">
        <template #choice-heading>
          <PageHeading title="选择社会实践方式" description="选择学校或学院发布的集中项目，或填报自己的分散项目。" :guide="projectGuide" view-key="choose-mode" />
        </template>
      </SocialPracticeNavigation>

      <SocialProjectEnrollment v-if="enrollmentView" :key="enrollmentView + ':' + sessionKey + ':' + accountId" :view="enrollmentView"
        :project="enrollmentView === 'history' ? enrollmentProject : null" :role="roleType" :request="request" :can-enroll="enrollmentView === 'available' && can('social_practice:declare')"
        @records="openEnrollmentRecords()" @clear-project="showEnrollments()">
        <template #heading="{ title, busy, refresh, clearProject }">
          <PageHeading :title="title" :description="enrollmentView === 'available' ? '查看符合报名条件的集中项目、剩余名额和指导教师。' : '查看集中项目的报名状态、指导教师和审核意见。'"
            :guide="projectGuide" :view-key="enrollmentView + ':' + (enrollmentProject?.id || '')">
            <el-button v-if="enrollmentView === 'history' && enrollmentProject" @click="clearProject">查看全部记录</el-button>
            <el-button :icon="RefreshCw" :disabled="busy" @click="refresh">刷新</el-button>
          </PageHeading>
        </template>
      </SocialProjectEnrollment>

      <template v-else-if="!projectPanel || projectMode">
        <PageHeading :title="panelConfig.heading || panelConfig.title" :description="panelConfig.description" :hint="panelConfig.hint" :guide="projectGuide" :view-key="projectPanel ? projectMode + '-projects' : panel">
          <el-button v-if="['participant', 'archive'].includes(panelResource) && can('social_practice:export')" :icon="Download" @click="openCourseExport">导出课程资料</el-button>
          <el-button v-if="panelResource === 'safety' && can('social_practice:view') && ((isTeacher && can('social_practice:material:manage')) || (isAdmin && can('social_practice:export')))" @click="openInsuranceRoster()">统一购险名单</el-button>
          <el-button v-if="panelResource === 'attendance' && isStudent && can('social_practice:attendance:manage')" type="primary" @click="openGpsSignIn()">GPS 签到</el-button>
          <el-button v-if="panelResource === 'plan' && canCreate" :icon="Download" @click="downloadPlanImportTemplate">下载模板</el-button>
          <el-button v-if="panelResource === 'plan' && canCreate" :icon="Upload" @click="openPlanImport">Excel 导入</el-button>
          <el-button v-if="canCreate && isStudent && panelResource === 'material' && panel !== 'safety'" @click="openCreate(null, 'other')">其他材料</el-button>
          <el-button v-if="canCreate" type="primary" :icon="Plus" @click="openCreate()">{{ createLabel }}</el-button>
          <el-button :icon="RefreshCw" :loading="state.loading" @click="loadList(state.pagination.page)">刷新</el-button>
        </PageHeading>

        <template v-if="isStudent">
          <div v-if="panelResource === 'participant'" class="social-stat-filters">
            <template v-for="field in participantCourseFilters" :key="field.key">
              <el-select v-if="field.options" v-model="state.filters[field.key]" clearable :aria-label="field.label" :placeholder="field.placeholder"><el-option v-for="item in field.options" :key="item.value" :value="item.value" :label="item.label" /></el-select>
              <el-input v-else v-model="state.filters[field.key]" clearable :aria-label="field.label" :placeholder="field.placeholder" @keyup.enter="loadList(1)" />
            </template>
            <el-button type="primary" @click="loadList(1)">查询</el-button><el-button @click="resetFilters">重置</el-button>
          </div>
          <div class="social-student-list" v-loading="state.loading">
            <article v-for="row in state.rows" :key="row.row_key || row.id" class="social-student-card">
              <header>
                <div class="social-student-title"><small>{{ practiceGradeName(row) || row.plan_title || panelConfig.title }}</small><strong>{{ rowTitle(row) }}</strong></div>
                <el-tag :type="statusTagType(row.status)">{{ recordStatusText(row) }}</el-tag>
                <RowActionMenu :items="rowActions(row)" :aria-label="rowTitle(row) + '的操作'" @select="action => handleRowAction({ action: action.key, row })" />
              </header>
              <dl>
                <div v-for="fact in rowFacts(row)" :key="fact.label"><dt>{{ fact.label }}</dt><dd>{{ fact.value ?? '-' }}</dd></div>
              </dl>
            </article>
            <el-empty v-if="!state.rows.length && !state.loading" description="暂无相关记录" />
          </div>
          <div class="social-student-pagination">
            <span>共 {{ state.pagination.total }} 条</span>
            <ListPagination
              size="small"
              layout="prev, pager, next"
              :current-page="state.pagination.page"
              :page-size="state.pagination.page_size"
              :total="state.pagination.total"
              @current-change="loadList"
            />
          </div>
        </template>

        <DataListPanel
          v-else
          :actions="rowActions"
          :delete-resource="panelResource === 'archive' ? '' : 'socialPractice.' + panelResource"
          :action-handler="handleRowAction"
          :columns="panelConfig.columns"
          :filters="listFilters"
          :filter-values="state.filters"
          :loading="state.loading"
          :pagination="state.pagination"
          :rows="state.rows"
          :storage-key="`practical:pc:columns:${accountId}:socialPractice:${panelResource === 'declaration' ? 'distributed' : panel}${panelResource === 'participant' ? '-guides' : ''}`"
          @filter-change="setFilter"
          @page-change="loadList"
          @reset="resetFilters"
          @search="loadList(1)"
        />
      </template>
    </template>

    <OperationDialog :visible="Boolean(courseEditor)" :title="courseEditor?.kind === 'choose' ? '提交成果材料' : courseTitles[courseEditor?.kind] || ''" :busy="courseEditorBusy" @close="!courseEditorBusy && (courseEditor = null)">
      <SocialReportProjectPicker v-if="courseEditor?.kind === 'choose'" :projects="state.options.projects" @open="courseEditor = $event" />
      <SocialCourseDocumentForm v-else-if="courseEditor" @close="courseEditor = null" :target="courseEditor" :request="request" :upload="uploadFile" :exporting="state.saving" @export="queueExport" @busy="courseEditorBusy = $event" @saved="loadList(state.pagination.page)" />
    </OperationDialog>

    <OperationDialog :visible="state.dialog.type === 'archiveCheck'" title="学生归档材料核对" @close="closeDialog">
      <SocialPracticeArchiveCheck v-if="state.dialog.type === 'archiveCheck'" :row="state.dialog.row" :request="request" @open="openArchiveEntry" @export="queueExport" @version="id => openDetail({ id, resource: 'archive' })" />
    </OperationDialog>
    <OperationDialog :visible="state.dialog.type === 'insuranceRoster'" title="统一购险名单" @close="closeDialog">
      <SocialPracticeInsuranceRoster v-if="state.dialog.type === 'insuranceRoster'" :project="state.dialog.project" :projects="state.options.projects" :request="request"
        @queued="task => ElMessage.success('打印名单任务 #' + task.id + ' 已创建，完成后可在下载中心领取')" />
    </OperationDialog>

    <OperationDialog :visible="state.dialog.type === 'courseExport'" title="导出社会实践课程资料" :busy="state.saving" @close="closeDialog">
      <div class="social-practice-form">
        <label v-for="field in courseFilterFields" :key="field.key">
          <FormFieldLabel :required="false">{{ field.label }}</FormFieldLabel>
          <el-select-v2 v-model="courseFilters[field.key]" clearable filterable :options="field.options" placeholder="全部可见范围" @change="normalizeCourseFilters" />
        </label>
        <p class="span-2 social-project-note">按学生所属组织筛选。资料包包含统计表、各计划教学大纲、指导教师总结，以及已分配项目学生的报告和已审核成果附件。</p>
      </div>
      <template #footer>
        <el-button :loading="state.saving" @click="queueExport({ kind: 'statistics', ...courseFilters })">导出课程统计表</el-button>
        <el-button type="primary" :loading="state.saving" @click="queueExport({ kind: 'package', ...courseFilters })">打包下载</el-button>
      </template>
    </OperationDialog>

    <OperationDialog
      :visible="state.dialog.type === 'form'"
      :title="state.dialog.title"
      :busy="state.saving"
      :dialog-class="['social-practice-operation-dialog', { 'social-editor-dialog': structuredForm, 'social-project-dialog': state.form.resource === 'project', 'social-plan-dialog': structuredForm && state.form.resource === 'plan' }]"
      @close="closeDialog"
    >
      <form ref="formElement" class="social-practice-form" :class="{ 'social-editor-form': structuredForm, 'social-project-form': state.form.resource === 'project' }" @submit.prevent>
        <SocialLegacyCourseBinding v-if="state.form.resource === 'plan' && state.form.id && !(state.form.course_fields && 'education_source' in state.form.course_fields)" :key="state.form.id" :form="state.form" :fetch-courses="fetchSocialPracticePlanCourses" :save-plan="saveSocialPractice" @busy="state.saving = $event" />
        <SocialReportRequirements v-if="state.form.resource === 'plan'" :requirements="state.form.requirements" :readonly="state.saving" />
        <SocialCoursePlanFields v-if="state.form.resource === 'plan' && state.form.course_fields" ref="coursePlanFields"
          :form="state.form" :options="state.options" :busy="state.saving" :fetch-courses="fetchSocialPracticePlanCourses" />
        <template v-else-if="state.form.resource === 'plan'">
          <label class="span-2"><FormFieldLabel required help="保存草稿时也须填写，最多 180 字">计划名称</FormFieldLabel><input :disabled="!!state.form.education_course_key || state.form.education_course_locked" v-model="state.form.title" maxlength="180" placeholder="请输入社会实践计划名称"></label>
          <label><FormFieldLabel required help="保存时必填；须选择已启用年级">年级</FormFieldLabel><el-select v-model="state.form.grade_id" filterable placeholder="请选择年级" @change="normalizePlanScopes"><el-option v-for="item in state.options.grades" :key="item.grade_id" :label="item.grade_name" :value="item.grade_id" /></el-select></label>
          <label><FormFieldLabel :required="['college_admin', 'profession_admin'].includes(roleType)" help="学院、专业管理员保存时必选授权学院；校级计划可不选">组织学院</FormFieldLabel><el-select :disabled="!!state.form.education_course_key || state.form.education_course_locked" v-model="state.form.organizer_dep_id" clearable filterable placeholder="请选择学院"><el-option v-for="item in state.options.departments" :key="item.dep_id" :label="item.dep_name" :value="item.dep_id" /></el-select></label>
          <p class="span-2">审批流程由系统配置决定；未配置时进行一次人工审核，退回后可修改并重新提交。</p>
          <label><FormFieldLabel :required="false" help="可留空，默认 0 学分">学分</FormFieldLabel><el-input-number v-model="state.form.credit" :min="0" :max="99" :precision="1" /></label>
          <label><FormFieldLabel required help="请选择必修或自愿参与；默认必修">参与方式</FormFieldLabel><el-select v-model="state.form.participation_mode" placeholder="请选择参与方式"><el-option label="必修" value="mandatory" /><el-option label="自愿" value="voluntary" /></el-select></label>
          <label><FormFieldLabel required help="请选择学生选择、管理员分配或混合匹配；默认混合">教师匹配</FormFieldLabel><el-select v-model="state.form.teacher_match_mode" placeholder="请选择教师匹配方式"><el-option label="学生选择" value="student_choose" /><el-option label="管理员分配" value="admin_assign" /><el-option label="混合匹配" value="mixed" /></el-select></label>
          <label><FormFieldLabel required help="请选择分别提交或共同提交">团队提交</FormFieldLabel><el-select v-model="state.form.default_team_submit_mode" placeholder="请选择团队提交方式"><el-option label="分别提交" value="individual" /><el-option label="共同提交" value="shared" /></el-select></label>
          <label><FormFieldLabel :required="false" help="1–720 小时；留空默认 48 小时">教师确认时限（小时）</FormFieldLabel><el-input-number v-model="state.form.teacher_confirm_hours" :min="1" :max="720" /></label>
          <label><FormFieldLabel :required="false" help="0–20 次；留空默认 2 次">可重选教师次数</FormFieldLabel><el-input-number v-model="state.form.max_reselect_count" :min="0" :max="20" /></label>
          <PracticeDateTimeField v-for="field in planDateFields" :key="field.key" v-model="state.form[field.key]" :field="field" chinese-date />
          <label class="span-2"><FormFieldLabel :required="false" help="最多 100000 字">计划说明</FormFieldLabel><textarea v-model="state.form.description" rows="4" maxlength="100000" placeholder="请输入目标、范围和执行要求" /></label>
          <section class="span-2 social-inline-editor">
            <header><FormFieldLabel required help="至少保留一项；学院、专业、班级须与年级和管理范围一致">适用范围</FormFieldLabel><el-button link type="primary" :icon="Plus" @click="addScope">添加范围</el-button></header>
            <div v-for="(scope, index) in state.form.scopes" :key="index" class="social-inline-row scope-row">
              <label><FormFieldLabel required help="请选择全校、学院、专业或班级">范围类型</FormFieldLabel><el-select v-model="scope.scope_type" placeholder="请选择范围类型"><el-option label="全校" value="school" /><el-option label="学院" value="college" /><el-option label="专业" value="profession" /><el-option label="班级" value="class" /></el-select></label>
              <label v-if="scope.scope_type !== 'school'"><FormFieldLabel required help="非全校范围必选">学院</FormFieldLabel><el-select v-model="scope.dep_id" clearable filterable placeholder="请选择学院" @change="changeScopeDepartment(scope)"><el-option v-for="item in state.options.departments" :key="item.dep_id" :label="item.dep_name" :value="item.dep_id" /></el-select></label>
              <label v-if="['profession', 'class'].includes(scope.scope_type)"><FormFieldLabel required help="专业或班级范围必选">专业</FormFieldLabel><el-select-v2 v-model="scope.profession_id" clearable filterable placeholder="请选择专业" :options="professionsFor(scope.dep_id)" :props="{ label: 'profession_name', value: 'profession_id' }" @change="scope.class_id = null" /></label>
              <label v-if="scope.scope_type === 'class'"><FormFieldLabel required help="班级范围必选">班级</FormFieldLabel><el-select-v2 v-model="scope.class_id" clearable filterable placeholder="请选择班级" :options="classesFor(scope)" :props="{ label: 'class_name', value: 'class_id' }" /></label>
              <el-button link type="danger" :disabled="state.form.scopes.length === 1" @click="removeArrayItem('scopes', index)">移除</el-button>
            </div>
          </section>
          <details class="span-2 social-inline-editor" :open="Boolean(state.dialog.row?.id)">
            <summary><FormFieldLabel submit-required>材料类型与提交范围（{{ state.form.requirements.length }} 项）</FormFieldLabel></summary>
            <header><small>提交前至少配置一项。个人照片、证明在报告中验收</small><el-button link type="primary" :icon="Plus" @click="addRequirement">添加材料</el-button></header>
            <div v-for="(item, index) in state.form.requirements" :key="index" class="social-inline-row material-row">
              <label><FormFieldLabel required>实践模式</FormFieldLabel><el-select v-model="item.practice_mode" placeholder="请选择实践模式"><el-option label="全部模式" value="all" /><el-option label="集中项目" value="centralized" /><el-option label="分散项目" value="distributed" /></el-select></label>
              <label><FormFieldLabel required help="保留本项时必填，空类型行不保存">材料类型</FormFieldLabel><el-select v-model="item.requirement_type" filterable allow-create default-first-option placeholder="请选择材料类型"><el-option v-for="option in materialTypeOptions" :key="option.value" :label="option.label" :value="option.value" /></el-select></label>
              <label><FormFieldLabel required help="请选择学生、团队或项目">提交范围</FormFieldLabel><el-select v-model="item.submit_scope" placeholder="请选择提交范围"><el-option label="学生" value="student" /><el-option label="团队" value="team" /><el-option label="项目" value="project" /></el-select></label>
              <label><FormFieldLabel :required="false" help="默认必交；家长告知书固定选交">是否必交</FormFieldLabel><el-switch v-model="item.required_flag" :disabled="item.requirement_type === 'parent_notice'" inline-prompt active-text="必交" inactive-text="选交" /></label>
              <el-button link type="danger" @click="removeArrayItem('requirements', index)">移除</el-button>
            </div>
          </details>
          <details class="span-2 social-inline-editor" :open="Boolean(state.dialog.row?.id)">
            <summary><FormFieldLabel submit-required>成绩规则（{{ state.form.score_rules.length }} 项）</FormFieldLabel></summary>
            <header><small>提交前两种实践模式均须配置；每种模式权重合计 100%，保存时已填写的正权重也须合计 100%</small><el-button link type="primary" :icon="Plus" @click="addScoreRule">添加评分项</el-button></header>
            <div v-for="(item, index) in state.form.score_rules" :key="index" class="social-inline-row score-row">
              <label><FormFieldLabel required>实践模式</FormFieldLabel><el-select v-model="item.practice_mode" placeholder="请选择实践模式"><el-option label="集中项目" value="centralized" /><el-option label="分散项目" value="distributed" /></el-select></label>
              <label><FormFieldLabel required help="保留本项时必填，空编码行不保存">评分项编码</FormFieldLabel><input v-model="item.item_code" placeholder="评分项编码"></label>
              <label><FormFieldLabel :required="false">评分项名称</FormFieldLabel><input v-model="item.item_name" placeholder="评分项名称"></label>
              <label><FormFieldLabel :required="false" help="0–100；同模式合计 100%">权重（%）</FormFieldLabel><el-input-number v-model="item.weight" :min="0" :max="100" :precision="1" /></label>
              <el-button link type="danger" @click="removeArrayItem('score_rules', index)">移除</el-button>
            </div>
          </details>
        </template>

        <SocialProjectFields v-else-if="state.form.resource === 'project'" :form="state.form" :options="state.options" :is-student="isStudent"
          :plan="selectedProjectPlan" :plan-name="state.form.plan_id ? linkedProjectPlanName : ''" :fetch-options="fetchSocialPracticeOptions" :fetch-students="fetchSocialPracticeEligibleStudents" :original-lead="projectPlan.original?.lead"
          :plan-ready="projectPlanReady" :plan-message="projectPlanMessage" :plan-issue="Boolean(projectPlan.error || (state.form.plan_id && !selectedProjectPlanEligibility.canCreate))"
          :checking="state.saving || projectPlan.checking" @recheck="validateProjectPlan">
          <template #plan-select>
            <el-select-v2 v-model="projectPlanSelection" filterable clearable aria-label="所属计划" placeholder="请选择已审核通过并发布的计划"
              :disabled="state.saving || !projectPlanOptions.length" :options="projectPlanOptions" @change="validateProjectPlan" />
          </template>
        </SocialProjectFields>

        <SocialImplementationFields v-else-if="state.form.resource === 'implementation'" :form="state.form" :project="implementationProject" :plan="implementationPlan" :options="state.options" :upload-file="uploadFile" :request="request" :backend-url="backendUrl" @budget-blocked="implementationBudgetBlock = $event" @uploading="state.uploading = $event">
          <template #project="{ inputId, helpId }">
            <el-select-v2 v-model="state.form.project_id" :id="inputId" :aria-describedby="helpId" filterable aria-label="所属项目" placeholder="请选择实践项目" :disabled="Boolean(state.form.id)" :options="implementationProjects" @change="changeImplementationProject" />
          </template>
        </SocialImplementationFields>

        <template v-else-if="state.form.resource === 'declaration'">
          <label><FormFieldLabel required help="保存时必填；须选择当前账号可访问的计划">所属计划</FormFieldLabel><el-select-v2 v-model="state.form.plan_id" filterable placeholder="请选择计划" :disabled="Boolean(state.form.id)" @change="changeDeclarationPlan" :options="editablePlans" :props="{ label: 'display_name', value: 'id' }" /></label>
          <label><FormFieldLabel required >原申报类型</FormFieldLabel><output>{{ state.form.declaration_type === 'team' ? '团队申报' : '个人申报' }}</output></label>
          <label v-if="state.form.declaration_type === 'team'"><FormFieldLabel required help="请选择分别提交或共同提交">团队提交</FormFieldLabel><el-select v-model="state.form.team_submit_mode" placeholder="请选择团队提交方式"><el-option label="分别提交" value="individual" /><el-option label="共同提交" value="shared" /></el-select></label>
          <label v-if="!state.form.assigned_teacher_id"><FormFieldLabel :required="false" help="保存草稿可不选；提交前须已选择或由管理员分配教师。管理员分配模式下请勿自行选择">指导教师</FormFieldLabel><SocialTeacherChoice v-model="state.form.selected_teacher_id" :fetch-options="fetchSocialPracticeOptions" /></label>
          <p v-else class="social-project-note">指导教师已分配为 {{ state.form.assigned_teacher_name }}。</p>
          <label v-if="state.form.declaration_type === 'team'" class="span-2">
            <FormFieldLabel submit-required help="至少选择一名其他成员，提交前须确认加入">团队成员</FormFieldLabel>
            <el-select-v2 v-model="state.form.member_student_ids" multiple filterable remote collapse-tags placeholder="搜索姓名或学号" :disabled="!state.form.plan_id" :remote-method="students.search" :loading="studentOptions.loading" :options="studentSelectOptions">
              <template #footer><el-button v-if="studentOptions.hasMore" link type="primary" :loading="studentOptions.loading" @click="students.more">加载更多</el-button></template>
            </el-select-v2>
          </label>
          <label class="span-2"><FormFieldLabel required help="保存时必填，最多 180 字">申报名称</FormFieldLabel><input v-model="state.form.title" maxlength="180"></label>
          <label><FormFieldLabel :required="false" help="最多 120 字，例如：5 天">预计时长</FormFieldLabel><input v-model="state.form.expected_duration" maxlength="120" placeholder="例如：5天"></label>
          <label><FormFieldLabel :required="false" help="最多 255 字">实践地点</FormFieldLabel><input v-model="state.form.location" maxlength="255"></label>
          <label class="span-2"><FormFieldLabel :required="false" help="最多 10000 字">实践目标</FormFieldLabel><textarea v-model="state.form.objective" rows="3" maxlength="10000" /></label>
          <label class="span-2"><FormFieldLabel :required="false" help="最多 10000 字">预期成果</FormFieldLabel><textarea v-model="state.form.expected_result" rows="3" maxlength="10000" /></label>
          <label class="span-2"><FormFieldLabel :required="false" help="最多 100000 字">申报内容</FormFieldLabel><textarea v-model="state.form.content" rows="5" maxlength="100000" /></label>
        </template>

        <template v-else-if="state.form.resource === 'material'">
          <label v-if="!state.form.declaration_id" class="span-2">
            <FormFieldLabel required help="选择可提交材料的项目，材料要求由该项目计划决定">实践项目</FormFieldLabel>
            <el-select-v2 v-model="state.form.project_id" filterable placeholder="请选择实践项目" :disabled="Boolean(state.form.id)" :options="state.options.projects" :props="{ label: 'title', value: 'id' }" @change="changeFormProject" />
          </label>
          <p v-else class="span-2 social-project-note">本材料关联原分散申报。</p>
          <p v-if="Object.keys(legacyReportParts).length" class="span-2 social-project-note">
            旧版报告的照片和证明仍按原计划分项提交。
            <template v-for="(part, type) in legacyReportParts" :key="type">
              <el-button v-if="['draft', 'modify'].includes(part.status)" link type="primary" @click="openEdit({ resource: 'material', id: part.id })">继续编辑{{ materialTypeText(type) }}</el-button>
            </template>
          </p>
          <label>
            <FormFieldLabel required help="系统按计划核对材料的提交主体">材料类型</FormFieldLabel>
            <el-select v-model="state.form.material_type" filterable allow-create placeholder="请选择材料类型" :disabled="Boolean(state.form.id) || materialConfig.loading" @change="applyMaterialScope">
              <el-option v-for="option in formMaterialTypes" :key="option.value" :label="option.label" :value="option.value" :disabled="option.disabled" />
            </el-select>
          </label>
          <p class="social-project-note" role="status">提交范围 {{ materialScopeText }}</p>
          <SocialPracticeInsuranceChoice v-if="isStudent" ref="insuranceChoice" class="span-2" :form="state.form" :request="request" />
          <p v-if="state.form.id && state.form.submit_scope !== materialScope" class="span-2 social-project-note is-error">原记录的提交范围与现行要求不符，请按现行范围新建材料。</p>
          <label v-if="!isStudent && materialScope === 'student'" class="span-2">
            <FormFieldLabel required help="只显示当前项目的授权参与学生">学生</FormFieldLabel>
            <el-select-v2 v-model="state.form.student_id" filterable remote placeholder="搜索姓名或学号" :disabled="!state.form.project_id || Boolean(state.form.id)" :remote-method="students.search" :loading="studentOptions.loading" :options="studentSelectOptions">
              <template #footer><el-button v-if="studentOptions.hasMore" link type="primary" :loading="studentOptions.loading" @click="students.more">加载更多</el-button></template>
            </el-select-v2>
          </label>
          <label class="span-2"><FormFieldLabel :required="false" help="最多 180 字">材料标题</FormFieldLabel><input v-model="state.form.title" maxlength="180"></label>
          <div class="span-2"><FormFieldLabel :required="false" help="最多 500000 字；提交须在对应材料截止时间内">材料内容</FormFieldLabel><textarea v-if="panel === 'safety'" v-model="state.form.content" maxlength="500000" rows="8"></textarea><SocialMaterialEditor v-else v-model:html="state.form.content_html" :text="state.form.content" :attachments="state.form.attachments" /></div>
          <section class="span-2 social-material-files">
            <header><FormFieldLabel :required="false" help="可添加材料附件；保存时保留当前附件列表">附件</FormFieldLabel><el-button :icon="Upload" :loading="state.uploading" @click="materialFileInput?.click()">上传附件</el-button></header>
            <input ref="materialFileInput" type="file" multiple accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.txt" @change="uploadMaterialFiles">
            <div v-if="state.form.attachments.length" class="social-material-file-list">
              <article v-for="file in state.form.attachments" :key="file.id || file.file_id">
                <a :href="backendUrl(file.url)" target="_blank" rel="noopener noreferrer">{{ file.download_name || file.name || `附件 #${file.id || file.file_id}` }}</a>
                <FilePreviewButton :file="file" />
                <el-button link type="danger" @click="removeMaterialFile(file)">移除</el-button>
              </article>
            </div>
            <small v-else>暂无附件</small>
          </section>
        </template>

        <template v-else-if="state.form.resource === 'patch_sign'">
          <label class="span-2">
            <FormFieldLabel required help="请选择本人已参与且仍可补签的集中或分散项目">实践项目</FormFieldLabel>
            <el-select-v2 v-model="state.form.project_id" filterable placeholder="请选择实践项目" :options="patchProjects" />
            <small v-if="!patchProjects.length">暂无开放补签的本人项目。</small>
          </label>
          <label><FormFieldLabel required help="须在项目实践日期内，且不能晚于系统当天">补签日期</FormFieldLabel><input v-model="state.form.sign_date" type="date" :max="state.options.current_date"></label>
          <label class="span-2"><FormFieldLabel required help="保存时必填，最多 10000 字">补签原因</FormFieldLabel><textarea v-model="state.form.reason" rows="4" maxlength="10000" /></label>
          <label class="span-2"><FormFieldLabel submit-required help="填写可供导师核对的证明，最多 100000 字">证明说明</FormFieldLabel><textarea v-model="state.form.proof" rows="4" maxlength="100000" /></label>
        </template>

        <template v-else-if="state.form.resource === 'score'">
          <label>
            <FormFieldLabel required help="选择项目后加载评分项和项目学生">实践项目</FormFieldLabel>
            <el-select-v2 v-model="state.form.project_id" filterable placeholder="请选择实践项目" :disabled="Boolean(state.form.id)" @change="changeFormProject" :options="state.options.projects" :props="{ label: 'title', value: 'id' }" />
          </label>
          <label>
            <FormFieldLabel required help="只显示当前项目的授权参与学生">学生</FormFieldLabel>
            <el-select-v2 v-model="state.form.student_id" filterable remote placeholder="搜索姓名或学号" :disabled="!state.form.project_id || Boolean(state.form.id)" :remote-method="students.search" :loading="studentOptions.loading" :options="studentSelectOptions">
              <template #footer><el-button v-if="studentOptions.hasMore" link type="primary" :loading="studentOptions.loading" @click="students.more">加载更多</el-button></template>
            </el-select-v2>
          </label>
          <section class="span-2 social-inline-editor">
            <header><FormFieldLabel required help="保存时须包含当前计划的全部评分项">评分项</FormFieldLabel><small>按计划规则自动计算总评</small></header>
            <div v-for="item in state.form.items" :key="item.item_code" class="social-score-input">
              <FormFieldLabel :required="false" :help="`0–${item.max_score || 100} 分，留空按 0 分；须保留全部评分项`">{{ item.item_name }}（{{ item.weight }}%）</FormFieldLabel>
              <el-input-number v-model="item.score_value" :min="0" :max="item.max_score || 100" :precision="2" />
            </div>
          </section>
          <label class="span-2"><FormFieldLabel :required="false" help="最多 10000 字">评语</FormFieldLabel><textarea v-model="state.form.comment" rows="4" maxlength="10000" /></label>
        </template>
      </form>
      <template #footer>
        <small v-if="state.form.resource === 'project'" class="project-footer-note">{{ state.form.practice_mode === 'distributed' ? '实施审核通过后，本人可开始实践。' : '实施审核通过后开放报名，由指导教师审核。' }}</small>
        <el-button :disabled="state.saving" @click="closeDialog">取消</el-button>
        <el-button :type="state.form.resource === 'project' ? 'primary' : undefined" :plain="state.form.resource === 'project' && !state.form.id" :loading="state.saving" :disabled="!formTargetReady || state.uploading" @click="saveForm(false)">{{ state.form.resource === 'project' ? '保存' : '保存草稿' }}</el-button>
        <el-button v-if="state.form.resource === 'project' && !state.dialog.row?.id" type="primary" :loading="state.saving" :disabled="!formTargetReady || state.uploading" @click="saveForm(false, true)">保存并填写实施申请</el-button>
        <el-button v-if="state.form.resource !== 'project' && canSubmitForm" type="primary" :loading="state.saving" :disabled="!formTargetReady || state.uploading || (state.form.resource === 'implementation' && Boolean(implementationBudgetBlock))" @click="saveForm(true)">提交审核</el-button>
      </template>
    </OperationDialog>

    <OperationDialog
      :visible="state.dialog.type === 'detail'"
      :title="state.dialog.title"
      dialog-class="social-practice-detail-dialog"
      @close="closeDialog"
    >
      <div class="social-detail-content">
        <section class="social-detail-grid">
          <article v-for="item in detailFacts" :key="item.label"><span>{{ item.label }}</span><strong>{{ item.value ?? '-' }}</strong></article>
        </section>
        <SocialPracticeInsuranceChoice v-if="isStudent && can('social_practice:material:manage') && state.dialog.row?.resource === 'material'  && ['wait', 'accept'].includes(state.detail.status)" standalone :form="state.detail" :request="request" />
        <div v-if="state.dialog.row?.resource === 'project'">
          <span>统一购买保险：{{ Number(state.detail.insurance_enabled) ? '是' : '否' }}</span>
          <el-button v-if="state.detail.can_view_insurance_roster" link @click="openInsuranceRoster(state.detail)">查看统一购险名单</el-button>
        </div>
        <SocialCoursePlanFields v-if="state.dialog.row?.resource === 'plan' && state.detail.course_fields" :form="state.detail" :options="state.options" readonly />
        <SocialReportRequirements v-if="state.detail.requirements && state.dialog.row?.resource === 'plan'" :requirements="state.detail.requirements" readonly />
        <SocialStudentReportDetail v-if="state.dialog.row?.resource === 'material' && state.detail.report_form" :material="state.detail" />
        <template v-if="state.dialog.row?.resource === 'implementation'">
          <SocialImplementationFields :form="state.detail" :options="state.options" :backend-url="backendUrl" :request="request" readonly />
          <WorkflowHistory v-if="state.detail.workflow?.instance_id" collapse-snapshots entity-type="social_practice_implementation" :review-allowed="Boolean(state.detail.workflow.can_review)" :entity-id="state.detail.id" :account-id="accountId" :request="request" :backend-url="backendUrl" @updated="workflowUpdated" />
          <el-button v-else @click="openTimeline({ ...state.detail, resource: 'implementation' })">查看办理记录和审核意见</el-button>
        </template>
        <SocialPracticeArchiveEvidence :archive="state.detail" :request="request" @refresh="openDetail({ id: state.detail.id, resource: 'archive' })" :snapshot="state.detail.snapshot_json" :record-id="state.detail.id" :version="state.detail.version" :busy="state.saving" @export="queueExport" />
        <section v-if="state.dialog.row?.resource === 'project' && state.detail.content" class="social-detail-block">
          <strong>实践内容</strong><SocialProjectContent :text="state.detail.content" :html="state.detail.content_html" />
        </section>
        <section v-else-if="!['implementation', 'project'].includes(state.dialog.row?.resource) && (state.detail.description || state.detail.content)" class="social-detail-block">
          <strong>内容</strong><SocialProjectContent :text="state.detail.description || state.detail.content" :html="state.detail.content_html" />
        </section>
        <section v-if="state.dialog.row?.resource !== 'implementation' && state.detail.attachments?.length" class="social-detail-block">
          <strong>{{ state.detail.report_form ? '本材料全部附件' : '附件' }}</strong>
          <div class="social-material-file-list"><article v-for="file in state.detail.attachments" :key="file.id"><a :href="backendUrl(file.url)" target="_blank" rel="noopener noreferrer">{{ file.download_name || file.name || `附件 #${file.id}` }}</a><FilePreviewButton :file="file" /></article></div>
        </section>
        <section v-if="state.detail.teachers?.length" class="social-detail-block">
          <strong>指导教师</strong>
          <el-table width-storage-key="social-practice-panel:state-detail-teachers" :data="state.detail.teachers" size="small"><el-table-column type="index" label="序号" width="66" /><el-table-column prop="teacher_name" label="教师" /><el-table-column prop="teacher_role" label="角色"><template #default="{ row }">{{ row.teacher_role === 'leader' ? '负责人' : '指导教师' }}</template></el-table-column><el-table-column prop="capacity" label="容量" /></el-table>
        </section>
        <section v-if="state.detail.participants?.length" class="social-detail-block">
          <strong>参与学生</strong>
          <el-table width-storage-key="social-practice-panel:visibleDetailParticipants" :data="visibleDetailParticipants" size="small"><el-table-column type="index" label="序号" width="66" :index="index => (detailParticipantPage - 1) * detailPageSize + index + 1" /><el-table-column prop="student_name" label="学生" /><el-table-column prop="student_num" label="学号" /><el-table-column prop="teacher_name" label="指导教师" /></el-table>
          <ListPagination v-model:current-page="detailParticipantPage" layout="total, prev, pager, next" :page-size="detailPageSize" :total="state.detail.participants.length" />
        </section>
        <section v-if="state.detail.members?.length" class="social-detail-block">
          <strong>团队成员</strong>
          <el-table width-storage-key="social-practice-panel:visibleDetailMembers" :data="visibleDetailMembers" size="small"><el-table-column type="index" label="序号" width="66" :index="index => (detailMemberPage - 1) * detailPageSize + index + 1" /><el-table-column prop="student_name" label="学生" /><el-table-column prop="student_num" label="学号" /><el-table-column prop="confirm_status" label="确认状态"><template #default="{ row }">{{ confirmStatusText(row.confirm_status) }}</template></el-table-column></el-table>
          <ListPagination v-model:current-page="detailMemberPage" layout="total, prev, pager, next" :page-size="detailPageSize" :total="state.detail.members.length" />
          <div v-if="pendingMembership" class="social-panel-actions">
            <span>{{ pendingMembership.student_name }} 待确认</span>
            <el-button type="primary" :disabled="state.saving" @click="confirmMember('accepted')">确认加入团队</el-button>
            <el-button :disabled="state.saving" @click="confirmMember('refused')">拒绝加入</el-button>
          </div>
        </section>
      </div>
    </OperationDialog>

    <OperationDialog :visible="state.dialog.type === 'gpsSign'" title="当天 GPS 签到" :busy="state.saving" @close="closeDialog">
      <div class="social-review-form">
        <label><FormFieldLabel required help="选择当前办理学生已参与的实践项目">实践项目</FormFieldLabel>
          <el-select v-model="gps.project" filterable @change="locateForSignIn">
            <el-option v-for="project in state.options.projects" :key="project.id" :value="project.id" :label="project.title" />
          </el-select>
        </label>
        <p aria-live="polite">{{ gps.notice }}</p>
        <el-button v-if="gps.retry" @click="locateForSignIn(gps.project)">重新获取定位</el-button>
      </div>
      <template #footer>
        <el-button :disabled="state.saving" @click="closeDialog">取消</el-button>
        <el-button type="primary" :disabled="!gps.position || state.saving" @click="submitGpsSignIn">确认签到</el-button>
      </template>
    </OperationDialog>

    <OperationDialog
      :visible="state.dialog.type === 'review' || state.dialog.type === 'modify'"
      :title="state.dialog.title"
      :busy="state.saving"
      @close="closeDialog"
    >
      <div class="social-review-form">
        <SocialMaterialEditor v-if="state.dialog.row?.resource === 'material' && !state.detail.report_form" readonly :text="state.detail.content" :html="state.detail.content_html" :attachments="state.detail.attachments" />
        <SocialStudentReportDetail v-if="state.dialog.row?.resource === 'material' && state.detail.report_form" :material="state.detail" :review="state.dialog.type==='review'?state.review:null" :min="reviewLimit.min" :max="reviewLimit.max" />
        <FormFieldLabel v-if="state.dialog.type === 'review'" required>审核结果</FormFieldLabel>
        <el-radio-group v-if="state.dialog.type === 'review'" v-model="state.review.status" :disabled="state.saving">
          <el-radio-button value="accept">通过</el-radio-button>
          <el-radio-button value="modify">退回修改</el-radio-button>
        </el-radio-group>
        <SocialImplementationFields v-if="state.dialog.row?.resource === 'implementation'" :form="state.detail" :options="state.options" :backend-url="backendUrl" :request="request" readonly />
        <label>
          <FormFieldLabel :required="state.dialog.type === 'modify' || state.review.status === 'modify' ? true : state.review.status === 'accept' ? false : undefined" :help="!state.review.status && state.dialog.type !== 'modify' ? '请先选择审核结果；退回时须填写原因' : reviewLimit.min ? `保存或提交时填写 ${reviewLimit.min}–${reviewLimit.max} 字` : `可留空，最多 ${reviewLimit.max} 字`">{{ state.dialog.type === 'modify' ? '修改理由' : '审核意见' }}</FormFieldLabel>
          <textarea :disabled="state.saving" v-model="state.review.opinion" :maxlength="reviewLimit.max" rows="7" :placeholder="reviewPlaceholder" />
          <small>{{ state.review.opinion.length }} / {{ reviewLimit.max }} 字<span v-if="reviewLimit.min">，至少 {{ reviewLimit.min }} 字</span></small>
        </label>
      </div>
      <template #footer>
        <el-button :disabled="state.saving" @click="closeDialog">取消</el-button>
        <el-button v-if="state.dialog.type === 'review'" :loading="state.saving" :disabled="!state.review.status" @click="saveReviewDraftOnly">保存草稿</el-button>
        <el-button type="primary" :loading="state.saving" :disabled="!state.review.status" @click="submitReview">{{ reviewSubmitLabel }}</el-button>
      </template>
    </OperationDialog>

    <OperationDialog :visible="state.dialog.type === 'workflow'" :title="state.dialog.title" @close="closeDialog">
      <WorkflowHistory v-if="state.dialog.type === 'workflow'" :entity-type="'social_practice_' + state.dialog.row.resource" :review-allowed="Boolean(state.dialog.row?.workflow?.can_review)" :entity-id="state.dialog.row.id" :account-id="accountId" :request="request" :backend-url="backendUrl" @updated="workflowUpdated" />
    </OperationDialog>

    <OperationDialog :visible="state.dialog.type === 'timeline'" title="流程记录" dialog-class="social-practice-timeline-dialog" @close="closeDialog">
      <WorkflowHistory v-if="state.dialog.type === 'timeline' && ['plan', 'implementation'].includes(state.dialog.row?.resource) && state.dialog.row?.workflow?.instance_id" :entity-type="'social_practice_' + state.dialog.row.resource" :review-allowed="Boolean(state.dialog.row?.workflow?.can_review)" :entity-id="state.dialog.row.id" :account-id="accountId" :request="request" :backend-url="backendUrl" @updated="workflowUpdated" />
      <div class="social-timeline">
        <article v-for="record in state.timeline.records" :key="record.id">
          <span class="social-timeline-dot" />
          <div class="social-timeline-main">
            <header><strong>{{ actionText(record.action) }}</strong><time>{{ record.created_at }}</time></header>
            <p>{{ socialPracticeRecordOutcome(record, reviewsFor(record.id), statusText) }}</p>
            <blockquote v-if="record.content">{{ workflowRecordContent(record) }}</blockquote>
            <section v-for="review in reviewsFor(record.id)" :key="review.id" class="social-review-branch">
              <span /><div><strong>{{ review.reviewer_name || review.reviewer_login || '审核人' }} · {{ statusText(review.status) }}</strong><p>{{ review.opinion || '无审核意见' }}</p></div>
            </section>
          </div>
        </article>
        <el-empty v-if="!state.timeline.records.length" description="暂无流程记录" />
      </div>
    </OperationDialog>

    <OperationDialog :visible="state.dialog.type === 'assignTeachers'" title="分配指导教师" :busy="state.saving" @close="closeDialog">
      <div class="social-assignment-form">
        <div v-for="(item, index) in state.assignment.teachers" :key="index" class="social-inline-row teacher-row">
          <label><FormFieldLabel required help="保留本行时必选，教师不能重复">教师</FormFieldLabel><SocialTeacherChoice v-model="item.teacher_id" :fetch-options="fetchSocialPracticeOptions" required project :selected="item.original" :excluded="state.assignment.teachers.map(row => row.teacher_id)" /></label>
          <label><FormFieldLabel required help="配置中须恰有一名负责人">教师角色</FormFieldLabel><el-select v-model="item.teacher_role" placeholder="请选择教师角色"><el-option label="负责人" value="leader" /><el-option label="指导教师" value="guide" /></el-select></label>
          <label><FormFieldLabel :required="false" help="0 表示不限制分配人数">指导容量</FormFieldLabel><el-input-number v-model="item.capacity" :min="0" :max="10000" /></label>
          <el-button link type="danger" @click="state.assignment.teachers.splice(index, 1)">移除</el-button>
        </div>
        <el-button :icon="Plus" @click="state.assignment.teachers.push({ teacher_id: null, teacher_role: 'guide', capacity: 0 })">添加教师</el-button>
      </div>
      <template #footer><el-button @click="closeDialog">取消</el-button><el-button type="primary" :loading="state.saving" @click="submitTeacherAssignment">保存分配</el-button></template>
    </OperationDialog>

    <OperationDialog :visible="state.dialog.type === 'assignStudents'" title="分配学生与指导教师" :busy="state.saving" dialog-class="social-practice-assignment-dialog" @close="closeDialog">
      <div class="social-student-assignment">
        <header><el-button :icon="Plus" @click="addParticipant">添加学生</el-button><small>每名学生必须绑定当前项目中的一名指导教师。</small></header>
        <el-table width-storage-key="social-practice-panel:visibleAssignmentParticipants" :data="visibleAssignmentParticipants" size="small" height="420">
          <el-table-column type="index" label="序号" width="66" :index="index => (assignmentPage - 1) * detailPageSize + index + 1" />
          <el-table-column label="学生" min-width="220"><template #header><FormFieldLabel required help="须属于当前计划范围，不能重复">学生</FormFieldLabel></template><template #default="{ row }"><el-select-v2 v-model="row.student_id" filterable remote placeholder="搜索姓名或学号" :remote-method="students.search" :loading="studentOptions.loading" :options="studentSelectOptions"><template #footer><el-button v-if="studentOptions.hasMore" link type="primary" :loading="studentOptions.loading" @click="students.more">加载更多</el-button></template></el-select-v2></template></el-table-column>
          <el-table-column label="指导教师" min-width="200"><template #header><FormFieldLabel required help="每名学生须绑定一名项目教师">指导教师</FormFieldLabel></template><template #default="{ row }"><el-select-v2 v-model="row.teacher_id" filterable placeholder="请选择指导教师" :options="assignmentTeacherOptions(row)" /></template></el-table-column>
          <el-table-column label="操作" width="80"><template #default="{ $index }"><el-button link type="danger" @click="removeParticipant($index)">移除</el-button></template></el-table-column>
        </el-table>
        <ListPagination v-model:current-page="assignmentPage" layout="total, prev, pager, next" :page-size="detailPageSize" :total="state.assignment.participants.length" />
      </div>
      <template #footer><el-button @click="closeDialog">取消</el-button><el-button type="primary" :loading="state.saving" @click="submitStudentAssignment">保存分配</el-button></template>
    </OperationDialog>

    <OperationDialog :visible="state.dialog.type === 'assignDeclarationTeacher'" title="分配分散项目指导教师" :busy="state.saving" @close="closeDialog">
      <div class="social-assignment-form">
        <label class="social-assignment-field"><FormFieldLabel required help="须选择已启用且有权限访问的教师">指导教师</FormFieldLabel><SocialTeacherChoice v-model="state.assignment.declarationTeacherId" :fetch-options="fetchSocialPracticeOptions" required /></label>
        <small class="social-assignment-hint">分配后教师需要在确认期限内确认，申报审核会使用最新的确认结果。</small>
      </div>
      <template #footer><el-button @click="closeDialog">取消</el-button><el-button type="primary" :loading="state.saving" @click="submitDeclarationTeacherAssignment">保存分配</el-button></template>
    </OperationDialog>

    <OperationDialog :visible="state.dialog.type === 'teacherConfirm'" title="确认分散项目指导" :busy="state.saving" @close="closeDialog">
      <el-alert title="确认接受后，申报才会进入项目可行性审核；拒绝后由学生重新选择或管理员重新分配。" type="info" :closable="false" show-icon />
      <template #footer>
        <el-button :disabled="state.saving" @click="closeDialog">取消</el-button>
        <el-button type="danger" plain :loading="state.saving" @click="submitTeacherConfirmation('refused')">拒绝指导</el-button>
        <el-button type="primary" :loading="state.saving" @click="submitTeacherConfirmation('accepted')">接受指导</el-button>
      </template>
    </OperationDialog>

    <OperationDialog :visible="state.dialog.type === 'teacherReselect'" title="重新选择指导教师" :busy="state.saving" @close="closeDialog">
      <div class="social-assignment-form">
        <label class="social-assignment-field"><FormFieldLabel required help="须选择已启用且有权限访问的教师">指导教师</FormFieldLabel><SocialTeacherChoice v-model="state.assignment.declarationTeacherId" :fetch-options="fetchSocialPracticeOptions" required /></label>
        <small class="social-assignment-hint">仅在教师拒绝后可重新选择，确认超时由管理员分配，次数受计划配置限制。</small>
      </div>
      <template #footer><el-button @click="closeDialog">取消</el-button><el-button type="primary" :loading="state.saving" @click="submitTeacherReselect">提交选择</el-button></template>
    </OperationDialog>

    <OperationDialog :visible="state.dialog.type === 'planImport'" title="导入社会实践计划" :busy="state.saving || state.uploading" dialog-class="social-practice-import-dialog" @close="closeDialog">
      <div class="social-plan-import">
        <el-alert title="Excel 中的年级、学院、专业和班级必须已在基础档案中启用；导入只生成或更新草稿。" type="info" :closable="false" show-icon />
        <label class="social-import-upload">
          <FormFieldLabel required help="xls 或 xlsx，先预览校验后确认导入">计划文件</FormFieldLabel>
          <input type="file" accept=".xls,.xlsx" :disabled="state.uploading" @change="previewPlanImport">
          <span><Upload :size="18" />{{ state.uploading ? '正在解析...' : '选择 Excel 文件' }}</span>
        </label>
        <div v-if="state.planImport.summary" class="social-import-summary">
          <span>共 {{ state.planImport.summary.source_rows || 0 }} 条</span>
          <span>错误 {{ state.planImport.summary.error_rows || 0 }} 条</span>
          <span>重复 {{ state.planImport.summary.duplicate_rows || 0 }} 条</span>
        </div>
        <el-table width-storage-key="social-practice-panel:visiblePlanImportItems" v-if="state.planImport.items.length" :data="visiblePlanImportItems" size="small" height="390">
          <el-table-column type="index" label="序号" width="66" :index="index => (planImportPage - 1) * detailPageSize + index + 1" />
          <el-table-column prop="title" label="计划名称" min-width="180" />
          <el-table-column prop="grade_name" label="年级" width="110" />
          <el-table-column prop="department_name" label="学院" min-width="150" />
          <el-table-column prop="profession_name" label="专业" min-width="150" />
          <el-table-column label="校验结果" min-width="220"><template #default="{ row }"><el-tag :type="row.errors?.length ? 'danger' : (row.duplicate ? 'warning' : 'success')">{{ row.errors?.join('；') || (row.duplicate ? '将更新可编辑草稿' : '可导入') }}</el-tag></template></el-table-column>
        </el-table>
        <ListPagination v-model:current-page="planImportPage" layout="total, prev, pager, next" :page-size="detailPageSize" :total="state.planImport.items.length" />
      </div>
      <template #footer>
        <el-button :disabled="state.saving" @click="closeDialog">取消</el-button>
        <el-button type="warning" :loading="state.saving" :disabled="!state.planImport.fileId || !state.planImport.items.some(item => !item.errors?.length)" @click="confirmPlanImport">{{ state.planImport.items.some(item => item.errors?.length) ? '跳过错误行并导入' : '确认导入' }}</el-button>
      </template>
    </OperationDialog>
  </section>
</template>

<script setup>
import { findOperationGuide } from '../utils/operationGuides';
import SocialPracticeNavigation from '../../../shared/components/SocialPracticeNavigation.vue';
import SocialCoursePlanFields from '../../../shared/components/SocialCoursePlanFields.vue';
import SocialLegacyCourseBinding from '../../../shared/components/SocialLegacyCourseBinding.vue';
import SocialImplementationFields from '../../../shared/components/SocialImplementationFields.vue';
import { newSocialCoursePlan } from '../../../shared/socialCoursePlan';
import { implementationProjectOptions, pairedTeacherSummary, projectImplementationProgress, useSocialPracticeNavigation } from '../../../shared/socialPracticeProjects';
import SocialTeacherChoice from '../../../shared/components/SocialTeacherChoice.vue';
import SocialProjectFields from '../../../shared/components/SocialProjectFields.vue';
import SocialProjectContent from '../../../shared/components/SocialProjectContent.vue';
import SocialPracticeInsuranceChoice from '../../../shared/components/SocialPracticeInsuranceChoice.vue';
import SocialPracticeInsuranceRoster from '../../../shared/components/SocialPracticeInsuranceRoster.vue';
import SocialProjectEnrollment from '../../../shared/components/SocialProjectEnrollment.vue';
import RowActionMenu from '../../../shared/components/RowActionMenu.vue';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import SocialReportRequirements from '../../../shared/components/SocialReportRequirements.vue';
import SocialReportProjectPicker from '../../../shared/components/SocialReportProjectPicker.vue';
import SocialMaterialEditor from '../../../shared/components/SocialMaterialEditor.vue';
import SocialCourseDocumentForm from '../../../shared/components/SocialCourseDocumentForm.vue';
import SocialStudentReportDetail from '../../../shared/components/SocialStudentReportDetail.vue';
import SocialPracticeArchiveEvidence from '../../../shared/components/SocialPracticeArchiveEvidence.vue';
import SocialPracticeArchiveCheck from '../../../shared/components/SocialPracticeArchiveCheck.vue';
import { creditRecognized, historicalCompletion, isHistoricalPractice, practiceGradeName, practiceTerm, secondPracticeTeacher, courseDocumentAction, projectDocumentActions, courseTitles, courseExportFields, normalizeCourseExportFilters, readPracticeReviewDetail, isStudentReportMaterial } from '../../../shared/socialPracticeDocuments';
import { useSocialPracticeStudentOptions } from '../../../shared/useSocialPracticeStudentOptions';
import FilePreviewButton from '../../../shared/components/FilePreviewButton.vue';
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { filterAcademicClasses, filterAcademicProfessions, listDepartments } from '../../../shared/academicCascade';
import { loadSocialPracticeListData, participantCourseFilters } from '../../../shared/socialPracticeList';
import { ElMessage, ElMessageBox, ElSelectV2 } from 'element-plus';
import {
  Archive,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Download,
  FileCheck2,
  FolderArchive,
  Plus,
  RefreshCw,
  Route,
  Upload,
  UsersRound,
  Workflow,
} from '@lucide/vue';
import DataListPanel from './DataListPanel.vue';
import OperationDialog from './OperationDialog.vue';
import PracticeDateTimeField from '../../../shared/components/PracticeDateTimeField.vue';
import { normalizeSocialPracticeFormDates, socialPracticeDateKeys, socialPracticePlanDateFields } from '../../../shared/socialPracticePlanDates';
import {
  assignSocialPracticeDeclarationTeacher,
  assignSocialPracticeStudents,
  assignSocialPracticeTeachers,
  confirmSocialPracticeMember,
  confirmSocialPracticePlanImport,
  confirmSocialPracticeTeacher,
  fetchSocialPracticeDetail,
  fetchSocialPracticeEligibleStudents,
  fetchSocialPracticeList,
  fetchSocialPracticeOptions,
  fetchSocialPracticeOverview,
  fetchSocialPracticePlanImportTemplate, fetchSocialPracticePlanCourses,
  fetchSocialPracticeReviewDraft,
  fetchSocialPracticeStatistics,
  fetchSocialPracticeTimeline,
  exportSocialPracticeStatistics,
  exportSocialPracticeDocuments,
  publishSocialPractice,
  previewSocialPracticePlanImport,
  reselectSocialPracticeTeacher,
  requestSocialPracticeModification,
  reviewSocialPractice,
  saveSocialPractice,
  saveSocialPracticeMaterial,
  saveSocialPracticePatchSign,
  saveSocialPracticeReviewDraft,
  saveSocialPracticeScore,
  saveSocialPracticeSignIn,
  submitSocialPractice,
  uploadFile,
} from '../api/system';
import WorkflowHistory from '../../../shared/components/WorkflowHistory.vue';
import { socialPracticeRecordOutcome, trustedImportHistory } from '../../../shared/workflowPresentation';
import { socialPracticeProjectPlanEligibility, socialPracticeProjectPlanOptions } from '../../../shared/socialPracticePlanEligibility';
import { backendUrl, request } from '../api/client';

const emit = defineEmits(['target-opened', 'open-enrollments', 'enrollments-opened', 'open-archives', 'archive-panel']);
const props = defineProps({
  enrollmentTarget: { type: Object, default: null },
  targetPlan: { type: Object, default: null },
  panel: { type: String, default: 'overview' },
  roleType: { type: String, default: '' },
  accountId: { type: [Number, String], default: 0 },
  hasPermission: { type: Function, default: () => false },
  sessionKey: { type: [String, Number], default: '' },
});

const panelDefinitions = {
  plans: { resource: 'plan', title: '计划管理', description: '选择教务课程或手工填写计划，核对课程信息和审批状态。', hint: '核对课程信息后提交审核，审核通过后发布。已发布的计划可创建多个项目。', columns: planColumns() },
  centralized: { resource: 'project', title: '集中项目', description: '填写项目资料，查看实施审批进度。', columns: projectColumns() },
  implementations: { resource: 'implementation', title: '实施申请', description: '填写实施与经费资料，查看审批进度和集中项目报名记录。', columns: implementationColumns() },
  participants: { resource: 'participant', title: '报名情况', description: '按所属计划、项目、学生和指导教师查看实际配对。', columns: participantColumns() },
  safety: { resource: 'safety', title: '安全材料', description: '统一管理安全承诺、保险、应急预案和可选家长知情书。', columns: materialColumns() },
  materials: { resource: 'material', title: '成果材料', description: '按计划要求提交、评阅和归集社会实践成果材料。', columns: materialColumns() },
  attendance: { resource: 'attendance', title: '签到记录', description: '查看学生 GPS 签到结果和实际指导教师。', columns: attendanceColumns() },
  patchSigns: { resource: 'patch_sign', title: '补签申请', description: '处理学生缺勤后的补签申请及证明说明。', columns: patchSignColumns() },
  scores: { resource: 'score', title: '成绩管理', description: '指导教师按计划评分规则录入成绩并提交审核。', columns: scoreColumns() },
  archives: { resource: 'archive', title: '归档管理', description: '按学生生成包含材料、成绩和流程记录的版本化档案。', columns: archiveColumns() },
};

const materialTypeOptions = [
  { label: '安全承诺书', value: 'safety_agreement' }, { label: '保险材料', value: 'insurance' }, { label: '应急预案', value: 'emergency_plan' }, { label: '家长知情书', value: 'parent_notice' },
  { label: '实践报告', value: 'practice_report' }, { label: '实践照片', value: 'practice_photo' }, { label: '实践证明', value: 'practice_proof' }, { label: '社会实践报告', value: 'social_practice_report' },
];

const state = reactive({
  loading: false,
  saving: false,
  uploading: false,
  error: false,
  message: '',
  overview: {},
  statistics: { summary: {}, by_grade: [], by_mode: [], by_college: [] },
  options: emptyOptions(),
  rows: [],
  pagination: { page: 1, page_size: 20, total: 0 },
  filters: emptyFilters(),
  dialog: { type: '', title: '', row: null },
  detail: {},
  timeline: { records: [], reviews: [] },
  review: { status: '', opinion: '' },
  form: emptyForm('plan'),
  assignment: { projectId: null, declarationId: null, declarationTeacherId: null, teachers: [], participants: [] },
  planImport: { fileId: null, items: [], summary: null },
});
const materialFileInput = ref(null);
const structuredForm = computed(() => ['project', 'implementation'].includes(state.form.resource) || (state.form.resource === 'plan' && Boolean(state.form.course_fields)));
const implementationBudgetBlock = ref('');
const formElement = ref(null);
const coursePlanFields = ref(null);
const courseEditor = ref(null);
const courseEditorBusy = ref(false);
const materialConfig = reactive({ project: null, loading: false });
let materialRequest = 0;
const students = useSocialPracticeStudentOptions(fetchSocialPracticeEligibleStudents, () => {
  if (state.dialog.type === 'assignStudents') return state.assignment.participants.map(item => item.student_id);
  return state.form.resource === 'declaration' ? state.form.member_student_ids : [state.form.student_id];
}, message => ElMessage.error(message));
const studentOptions = students.state;
const projectPlan = reactive({ checking: false, checkedId: null, error: '', original: null });
let projectPlanRequest = 0;
let disposed = false;
let generation = 0;
let readRequest = 0;
let targetOpenRequest = 0;
let optionsRequest = 0;
let optionsPromise = null;
const submitRequests = new Map();
let reviewEditVersion = 0;
const detailPageSize = 20;
const assignmentPage = ref(1);
const detailParticipantPage = ref(1);
const detailMemberPage = ref(1);
const planImportPage = ref(1);
const visibleAssignmentParticipants = computed(() => state.assignment.participants.slice((assignmentPage.value - 1) * detailPageSize, assignmentPage.value * detailPageSize));
const visibleDetailParticipants = computed(() => (state.detail.participants || []).slice((detailParticipantPage.value - 1) * detailPageSize, detailParticipantPage.value * detailPageSize));
const visibleDetailMembers = computed(() => (state.detail.members || []).slice((detailMemberPage.value - 1) * detailPageSize, detailMemberPage.value * detailPageSize));
const visiblePlanImportItems = computed(() => state.planImport.items.slice((planImportPage.value - 1) * detailPageSize, planImportPage.value * detailPageSize));
const studentSelectOptions = computed(() => studentOptions.items.map(item => ({ label: `${item.name} / ${item.student_num}`, value: Number(item.student_id) })));
const assignmentTeacherSelectOptions = computed(() => state.assignment.teachers.map(item => ({ label: item.teacher_name || teacherName(item.teacher_id), value: item.teacher_id })));

const insuranceChoice = ref(null);
const isStudent = computed(() => props.roleType === 'student');
const { projectMode, projectSection, implementationSection, enrollmentProject, chooseMode, resetNavigation, showEnrollments } = useSocialPracticeNavigation(isStudent);
const projectPanel = computed(() => ['centralized', 'distributed', 'projects', 'declarations'].includes(props.panel));
const projectGuide = computed(() => projectPanel.value ? findOperationGuide('socialPractice', projectMode.value || 'centralized') : undefined);
const enrollmentView = computed(() => {
  if (projectPanel.value && projectMode.value && projectSection.value === 'available') return 'available';
  if (props.panel === 'implementations' && implementationSection.value === 'history') return 'history';
  return '';
});
const panelConfig = computed(() => {
  if (!projectPanel.value) return panelDefinitions[props.panel] || panelDefinitions.plans;
  if (projectMode.value === 'distributed') return { ...panelDefinitions.centralized, title: '分散项目', description: '查看学生填报的个人分散项目及实施审批进度。' };
  if (isStudent.value && projectSection.value === 'projects') return { ...panelDefinitions.centralized, heading: '已参加的集中项目', description: '查看已参加的集中项目及其实施进度。' };
  return panelDefinitions.centralized;
});
const isTeacher = computed(() => props.roleType === 'teacher');
const isAdmin = computed(() => ['super_admin', 'school_admin', 'college_admin', 'profession_admin'].includes(props.roleType));
const implementationProjects = computed(() => implementationProjectOptions(state.options, state.form, isStudent.value));
const implementationProject = computed(() => implementationProjects.value.find(item => Number(item.id) === Number(state.form.project_id)));
const implementationPlan = computed(() => state.options.project_plans.find(item => Number(item.id) === Number(implementationProject.value?.plan_id)));
const canSubmitForm = computed(() => state.form.resource !== 'implementation' || (state.form.id ? state.form.can_submit_implementation : !implementationProject.value?.disabled));
function changeImplementationProject() {
  const project = implementationProject.value;
  Object.assign(state.form, { title: project ? project.title + '实施申请' : '', application_form: {}, content: '', budget_amount: 0, attachments: [] });
}
const editablePlans = computed(() => state.options.plans.filter(plan => !isHistoricalPractice(plan)));
const projectPlans = computed(() => state.options.project_plans || []);
const selectedProjectPlan = computed(() => projectPlans.value.find(item => Number(item.id) === Number(state.form.plan_id)));
const projectPlanOptions = computed(() => socialPracticeProjectPlanOptions(projectPlans.value));
const planDateFields = computed(() => socialPracticePlanDateFields(state.form));
const selectedProjectPlanEligibility = computed(() => socialPracticeProjectPlanEligibility(selectedProjectPlan.value));
const projectPlanSelection = computed({
  get: () => selectedProjectPlanEligibility.value.canCreate ? state.form.plan_id : null,
  set: id => { state.form.plan_id = id; },
});
const linkedProjectPlanName = computed(() => selectedProjectPlan.value?.display_name || selectedProjectPlan.value?.title
  || (Number(projectPlan.original?.id) === Number(state.form.plan_id) && projectPlan.original?.title) || `计划 #${state.form.plan_id}`);
const projectPlanReady = computed(() => Boolean(state.form.plan_id) && !projectPlan.checking && !projectPlan.error && Number(projectPlan.checkedId) === Number(state.form.plan_id) && selectedProjectPlanEligibility.value.canCreate);
const projectPlanMessage = computed(() => {
  if (!state.form.plan_id) return projectPlanOptions.value.length ? '仅显示已审核通过并发布的可用计划。' : '当前没有可用于立项的计划，请核对计划范围和发布状态。';
  if (projectPlan.checking) return '正在核对计划最新状态，请稍候。';
  if (projectPlan.error) return projectPlan.error;
  if (!selectedProjectPlanEligibility.value.canCreate) return selectedProjectPlanEligibility.value.reason;
  return projectPlanReady.value ? '计划已审核通过并发布，可以填写项目资料。' : '请核对计划最新状态后继续。';
});
const patchProjects = computed(() => state.options.projects.filter(item => item.can_patch_sign || Number(item.id) === Number(state.form.project_id))
  .map(item => ({ label: item.title + (item.patch_sign_unavailable_reason ? `（${item.patch_sign_unavailable_reason}）` : ''), value: item.id, disabled: !item.can_patch_sign })));
const materialScope = computed(() => materialConfig.project?.requirements?.find(row => row.requirement_type === state.form.material_type)?.submit_scope || 'student');
const materialScopeText = computed(() => ({ student: '个人分别提交', team: '团队共同提交', project: '项目共同提交' }[materialScope.value]));
const legacyReportParts = computed(() => !state.form.id && props.panel !== 'safety' && materialConfig.project?.legacy_report_parts || {});
const formMaterialTypes = computed(() => {
  const safety = ['safety_agreement', 'insurance', 'emergency_plan', 'parent_notice'];
  const configured = materialConfig.project?.requirements || [];
  const values = new Set([...materialTypeOptions.map(item => item.value), ...configured.map(item => item.requirement_type), state.form.material_type]);
  return [...values].filter(value => {
    if (!value) return false;
    if (state.form.id && value === state.form.material_type) return true;
    if (['practice_report', 'social_practice_report', 'practice_photo', 'practice_proof'].includes(value)
      && !legacyReportParts.value[value] && !configured.some(row => row.requirement_type === value && row.submit_scope !== 'student')) return false;
    return (props.panel === 'safety') === safety.includes(value);
  }).map(value => {
    const teamOnly = configured.some(row => row.requirement_type === value && row.submit_scope === 'team') && !materialConfig.project?.has_team;
    const part = legacyReportParts.value[value];
    const reason = teamOnly ? '仅多人团队' : part?.id ? statusText(part.status) : '';
    return { value, disabled: Boolean(reason), label: materialTypeText(value) + (reason ? `（${reason}）` : '') };
  });
});
const formTargetReady = computed(() => {
  if (state.form.resource === 'project') return projectPlanReady.value;
  if (state.form.resource === 'implementation') return Boolean(state.form.project_id && (state.form.id || (implementationProject.value && !implementationProject.value.disabled)));
  if (state.form.resource === 'material') {
    return formMaterialTypes.value.some(item => item.value === state.form.material_type && !item.disabled)
      && !materialConfig.loading && Boolean(materialConfig.project) && state.form.submit_scope === materialScope.value
      && (materialScope.value !== 'student' || Boolean(state.form.student_id))
      && (materialScope.value !== 'team' || materialConfig.project.has_team);
  }
  if (state.form.resource === 'score') return !materialConfig.loading && state.form.items.length > 0 && Boolean(state.form.student_id);
  if (state.form.resource === 'patch_sign') return patchProjects.value.some(item => Number(item.value) === Number(state.form.project_id) && !item.disabled);
  return true;
});
const planApprovalUpgradeMessage = '当前服务端尚不支持新的社会实践计划审批。请先升级并重启服务端，再刷新页面；当前仅可查看计划和流程记录。';
const planApprovalReady = computed(() => state.options.plan_approval_engine === 'configured_or_manual_v1');
const panelResource = computed(() => panelConfig.value.resource);
const createLabel = computed(() => ({
  plan: '新增计划', project: projectMode.value === 'distributed' ? '填报个人分散项目' : '新增集中项目', implementation: '新增实施申请',
  safety: '提交安全材料', material: '提交成果材料', patch_sign: '申请补签', score: '录入成绩',
}[panelResource.value] || '新增'));
const canCreate = computed(() => {
  const resource = panelResource.value;
  if (resource === 'plan') return isAdmin.value && can('social_practice:plan:manage');
  if (resource === 'project') return projectMode.value === 'distributed'
    ? isStudent.value && can('social_practice:declare') : (isAdmin.value || isTeacher.value) && can('social_practice:project:manage');
  if (resource === 'implementation') return isStudent.value ? can('social_practice:declare') : (isAdmin.value || isTeacher.value) && can('social_practice:project:manage');
  if (['safety', 'material'].includes(resource)) return can('social_practice:material:manage');
  if (resource === 'patch_sign') return isStudent.value && can('social_practice:attendance:manage');
  if (resource === 'score') return (isTeacher.value || isAdmin.value) && can('social_practice:score:manage');
  return false;
});
const overviewCards = computed(() => [
  { key: 'active_plans', label: '进行中计划', icon: Route, tone: 'blue' },
  { key: 'centralized_projects', label: '集中项目', icon: UsersRound, tone: 'green' },
  { key: 'distributed_projects', label: '分散项目', icon: Workflow, tone: 'teal' },
  { key: 'active_participants', label: '参与学生', icon: ClipboardCheck, tone: 'amber' },
  { key: 'pending_materials', label: '待审材料', icon: FileCheck2, tone: 'red' },
  { key: 'pending_scores', label: '待审成绩', icon: CheckCircle2, tone: 'purple' },
  { key: 'archived_records', label: '已归档', icon: FolderArchive, tone: 'gray' },
]);
const statisticCards = [{ key: 'plan_count', label: '计划总数', icon: Route, tone: 'blue' }, { key: 'published_plan_count', label: '已发布计划', icon: ClipboardCheck, tone: 'green' }, { key: 'project_count', label: '项目总数', icon: UsersRound, tone: 'teal' }, { key: 'participant_count', label: '参与记录', icon: UsersRound, tone: 'amber' }, { key: 'material_accept_count', label: '已通过材料', icon: FileCheck2, tone: 'red' }, { key: 'score_accept_count', label: '已通过成绩', icon: CheckCircle2, tone: 'purple' }, { key: 'archive_count', label: '归档记录', icon: FolderArchive, tone: 'gray' }];
const listFilters = computed(() => [
  ...(panelResource.value === 'participant' ? participantCourseFilters : []),
  { key: 'grade_id', label: '年级', type: 'select', options: state.options.grades.map(item => ({ label: item.grade_name, value: item.grade_id })) },
  { key: 'dep_id', label: '学院', type: 'select', options: listDepartments(state.options, 'social_practice').map(item => ({ label: item.dep_name, value: item.dep_id })) },
  { key: 'profession_id', label: '专业', type: 'select', options: filterAcademicProfessions(state.options, state.filters).map(item => ({ label: item.profession_name, value: item.profession_id })) },
  { key: 'status', label: '状态', type: 'select', options: statusOptions },
  { key: 'keyword', label: '关键词', type: 'input', placeholder: '名称、学生、教师或内容' },
]);
const courseFilters = reactive({ grade_id: '', dep_id: '', profession_id: '', class_id: '', plan_id: '' });
const courseFilterFields = computed(() => courseExportFields(state.options, courseFilters));
const gps = reactive({ project: null, position: null, notice: '', retry: false });
const pendingMembership = computed(() => isStudent.value && can('social_practice:declare') &&
  state.detail.members?.find(row => row.confirm_status === 'pending' && Number(row.student_id) === Number(state.options.current_student_id)));
const detailFacts = computed(() => detailFields(state.dialog.row?.resource || panelResource.value).map(item => ({ label: item.label, value: item.format ? item.format(state.detail) : state.detail[item.key] })));
const reviewSubmitLabel = computed(() => state.dialog.type === 'modify' ? '发起修改' : state.review.status === 'accept' ? '确认通过' : state.review.status === 'modify' ? '退回修改' : '请选择审核结果');
const reviewLimit = computed(() => {
  if (state.review.status !== 'modify' && state.dialog.type !== 'modify') return { min: 0, max: 300 };
  return ['material', 'patch_sign', 'score'].includes(state.dialog.row?.resource) ? { min: 5, max: 500 } : { min: 8, max: 800 };
});
const reviewPlaceholder = computed(() => reviewLimit.value.min ? `请填写不少于 ${reviewLimit.value.min} 字的具体原因` : '可填写审核意见');

watch(() => [state.review.status, state.review.opinion], () => { reviewEditVersion++; }, { flush: 'sync' });

watch(() => state.detail, () => { detailParticipantPage.value = 1; detailMemberPage.value = 1; });

watch(() => [props.panel, props.sessionKey, props.accountId, props.roleType], async (next, previous) => {
  generation++;
  courseEditor.value = null; courseEditorBusy.value = false;
  readRequest++;
  optionsRequest++;
  materialRequest++;
  Object.assign(materialConfig, { project: null, loading: false });
  students.reset();
  optionsPromise = null;
  resetProjectPlan();
  if (previous && next.slice(1).some((value, index) => value !== previous[index + 1])) state.options = emptyOptions();
  state.loading = false;
  state.saving = false;
  submitRequests.clear();
  state.message = '';
  state.error = false;
  state.rows = [];
  state.overview = {};
  state.statistics = { summary: {}, by_grade: [], by_mode: [], by_college: [] };
  state.pagination = { page: 1, page_size: 20, total: 0 };
  state.dialog = { type: '', title: '', row: null };
  state.detail = {};
  state.timeline = { records: [], reviews: [] };
  state.filters = defaultFilters();
  resetNavigation(props.panel);
  if (props.panel === 'overview'.value) await loadOverview();
  else if (props.panel === 'statistics') await loadStatistics();
  else await loadList(1);
}, { immediate: true, flush: 'sync' });

onBeforeUnmount(() => { disposed = true; generation++; readRequest++; optionsRequest++; materialRequest++; students.reset(); projectPlanRequest++; });

watch(() => [props.targetPlan, props.panel], async (next, previous) => {
  const target = props.targetPlan;
  const targetRequest = ++targetOpenRequest;
  if (props.panel === 'plans' && (target?.id || previous?.[0]?.id)) { readRequest++; resetProjectPlan(); state.loading = false; }
  if (!target?.id || props.panel !== 'plans') return;
  const context = generation;
  const current = () => !disposed && generation === context && targetRequest === targetOpenRequest
    && props.targetPlan === target && props.panel === 'plans';
  await nextTick();
  if (!current()) return;
  try {
    const row = await fetchSocialPracticeDetail('plan', target.id);
    if (!current()) return;
    if (Number(row.id) !== Number(target.id)) throw new Error('目标计划不匹配，请刷新后重试');
    state.filters.keyword = row.code || row.title || '';
    if (['draft', 'modify'].includes(row.status) && canEditResource('plan', row)) await openEdit({ ...row, resource: 'plan' });
    else await openDetail({ ...row, resource: 'plan' });
    if (!current()) return;
    emit('target-opened', target.token);
  } catch (error) { if (current()) ElMessage.error(error.message); }
}, { immediate: true, flush: 'sync' });

async function selectMode(mode, destination) {
  chooseMode(mode);
  if (destination === 'projects') projectSection.value = 'projects';
  const pending = loadList(1);
  if (destination !== 'create') return;
  const request = readRequest;
  await pending;
  if (request === readRequest && canCreate.value) openCreate();
}

function selectSection(section) {
  if (projectPanel.value) projectSection.value = section;
  else {
    implementationSection.value = section;
    enrollmentProject.value = null;
  }
  loadList(1);
}

function openEnrollmentRecords(project = null) {
  if (props.panel === 'implementations') {
    showEnrollments(project);
    loadList(1);
    return;
  }
  emit('open-enrollments', project);
}

watch(() => [props.panel, props.enrollmentTarget], () => {
  if (props.panel !== 'implementations' || !props.enrollmentTarget) return;
  showEnrollments(props.enrollmentTarget.project);
  loadList(1);
  emit('enrollments-opened', props.enrollmentTarget);
}, { immediate: true });

function invalidateOptions() {
  optionsRequest++;
  optionsPromise = null;
  state.options.loaded = false;
}

function resetProjectPlan() {
  projectPlanRequest++;
  Object.assign(projectPlan, { checking: false, checkedId: null, error: '', original: null });
}

async function validateProjectPlan() {
  const requestId = ++projectPlanRequest;
  const context = generation;
  const operation = readRequest;
  const form = state.form;
  const dialog = state.dialog;
  const planId = form.plan_id;
  const current = () => !disposed && context === generation && operation === readRequest && requestId === projectPlanRequest && form === state.form && dialog === state.dialog && dialog.type === 'form' && Number(planId) === Number(form.plan_id);
  Object.assign(projectPlan, { checking: false, checkedId: null, error: '' });
  if (form.resource !== 'project' || !planId) return false;
  projectPlan.checking = true;
  try {
    const latest = await fetchSocialPracticeOptions({ purpose: 'project_plans', plan_id: planId });
    if (!current()) return false;
    const match = (latest.project_plans || []).filter(item => Number(item.id) === Number(planId));
    state.options.project_plans = projectPlans.value.flatMap(item => Number(item.id) === Number(planId) ? match : [item]);
    const eligibility = socialPracticeProjectPlanEligibility(selectedProjectPlan.value);
    projectPlan.checkedId = planId;
    if (!eligibility.canCreate) ElMessage.warning(eligibility.reason);
    return eligibility.canCreate;
  } catch (error) {
    if (current()) projectPlan.error = `无法核对计划状态：${error.message || '请求失败'}。请重新核对后继续。`;
    return false;
  } finally {
    if (current()) projectPlan.checking = false;
  }
}

/** 读取社会实践基础选项。 */
async function ensureOptions(force = false, projectForm = false) {
  if (!force && state.options.loaded) return true;
  if (!force && optionsPromise) return optionsPromise;
  const request = ++optionsRequest;
  const context = generation;
  const promise = (async () => {
    const data = await fetchSocialPracticeOptions({
      remote_teachers: 1, include_filters: state.options.filtersLoaded ? 0 : 1, purpose: projectForm ? 'project_form' : undefined,
    });
    if (disposed || context !== generation || request !== optionsRequest) return false;
    state.options = { ...state.options, ...data, projects: (data.projects || []).filter(project => !isHistoricalPractice(project)), loaded: !projectForm, filtersLoaded: true };
    if (!state.filters.grade_id) state.filters.grade_id = state.options.current_grade_id || null;
    return true;
  })();
  optionsPromise = promise;
  try { return await promise; }
  finally { if (optionsPromise === promise) optionsPromise = null; }
}

/** 读取所选计划范围内的团队成员。 */
function loadPlanStudents(members = []) {
  const selected = members.filter(member => member.member_role !== 'leader')
    .map(member => ({ ...member, name: member.student_name }));
  return students.reset(state.form.plan_id ? { purpose: 'team', plan_id: state.form.plan_id } : null, selected);
}

function changeDeclarationPlan() {
  state.form.member_student_ids = [];
  state.form.selected_teacher_id = null;
  loadPlanStudents();
}

/** 应用管理员默认组织范围。 */
function applyPlanScopeDefaults(form) {
  if (form.resource !== 'plan' || form.course_fields) return;
  const professionId = Number(state.options.default_profession_id || 0);
  const profession = state.options.professions.find(item => Number(item.profession_id) === professionId);
  const depId = Number(state.options.default_dep_id || profession?.dep_id || 0);
  if (professionId) {
    form.organizer_dep_id = depId || '';
    form.scopes = [{ scope_type: 'profession', dep_id: depId || '', profession_id: professionId, class_id: '' }];
  } else if (depId) {
    form.organizer_dep_id = depId;
    form.scopes = [{ scope_type: 'college', dep_id: depId, profession_id: '', class_id: '' }];
  }
}

/** 读取社会实践总览数据。 */
async function loadOverview() {
  await runLoading(async current => {
    const data = await fetchSocialPracticeOverview();
    if (!current()) return;
    state.overview = data.statistics || {};
  });
}

/** 读取社会实践统计报表。 */
async function loadStatistics() {
  let signature = null;
  const filterKey = () => JSON.stringify([state.filters.grade_id, state.filters.dep_id]);
  await runLoading(async current => {
    const params = { grade_id: state.filters.grade_id, dep_id: state.filters.dep_id };
    signature = filterKey();
    const data = await loadSocialPracticeListData(fetchSocialPracticeStatistics, params, state, current, fetchSocialPracticeOptions);
    if (data) state.statistics = data;
  }, () => signature === null || signature === filterKey());
}

async function openCourseExport() {
  try {
    if (!await ensureOptions()) return;
    for (const key of Object.keys(courseFilters)) courseFilters[key] = state.filters[key] || '';
    normalizeCourseFilters();
    state.dialog = { type: 'courseExport', title: '导出社会实践课程资料', row: null };
  } catch (error) { ElMessage.error(error.message); }
}

function normalizeCourseFilters() {
  normalizeCourseExportFilters(state.options, courseFilters);
}

async function queueExport(payload, feedback) {
  if (state.saving) return;
  const context = generation;
  const current = () => !disposed && context === generation;
  state.saving = true;
  try {
    const { task } = await (payload.kind === 'overview' ? exportSocialPracticeStatistics(payload) : exportSocialPracticeDocuments(payload));
    if (!current()) return;
    if (state.dialog.type === 'courseExport') state.dialog = { type: '', title: '', row: null };
    if (feedback) feedback(task);
    else ElMessage.success(`导出任务 #${task.id} 已创建`);
  } catch (error) {
    if (current()) feedback ? feedback(null,error.message) : ElMessage.error(error.message);
  } finally {
    if (current()) state.saving = false;
  }
}

/** 下载社会实践计划导入模板。 */
async function downloadPlanImportTemplate() {
  try {
    const data = await fetchSocialPracticePlanImportTemplate();
    window.open(backendUrl(data.url), '_blank', 'noopener,noreferrer');
  } catch (error) {
    ElMessage.error(error.message);
  }
}

/** 打开社会实践计划导入窗口。 */
function openPlanImport() {
  if (!requirePlanApprovalEngine('plan')) return;
  planImportPage.value = 1;
  state.planImport = { fileId: null, items: [], summary: null };
  state.dialog = { type: 'planImport', title: '导入社会实践计划', row: null };
}

/** 上传并预览社会实践计划 Excel。 */
async function previewPlanImport(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || state.uploading) return;
  state.uploading = true;
  planImportPage.value = 1;
  try {
    const data = await previewSocialPracticePlanImport(file);
    state.planImport = {
      fileId: Number(data.file?.id || data.file?.file_id || 0),
      items: data.items || [],
      summary: data.summary || null,
    };
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    state.uploading = false;
  }
}

/** 确认写入社会实践计划草稿。 */
async function confirmPlanImport() {
  if (!requirePlanApprovalEngine('plan')) return;
  if (state.saving || !state.planImport.fileId) return;
  state.saving = true;
  try {
    const rows = state.planImport.items.filter(item => !item.errors?.length);
    const data = await confirmSocialPracticePlanImport({ import_file_id: state.planImport.fileId, rows });
    ElMessage.success(`导入完成：新增 ${data.created || 0} 条，更新 ${data.updated || 0} 条`);
    closeDialog(true);
    await loadList(1);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    state.saving = false;
  }
}

/** 读取当前业务列表。 */
async function loadList(page = 1) {
  if ((projectPanel.value && (!projectMode.value || projectSection.value === 'available')) || (props.panel === 'implementations' && implementationSection.value === 'history')) {
    readRequest++; state.rows = []; state.message = ''; state.loading = false; return;
  }
  let signature = null;
  await runLoading(async current => {
    const resource = panelResource.value;
    const params = { ...state.filters, page, page_size: state.pagination.page_size };
    if (resource === 'project') params.practice_mode = projectMode.value;
    signature = JSON.stringify(state.filters);
    const data = await loadSocialPracticeListData(query => fetchSocialPracticeList(resource, query), params, state, current, fetchSocialPracticeOptions);
    if (!data) return;
    state.rows = data.items || [];
    const pagination = data.pagination || data;
    state.pagination = { page: Number(pagination.page || page), page_size: Number(pagination.page_size || 20), total: Number(pagination.total || 0) };
  }, () => signature === null || signature === JSON.stringify(state.filters));
}

/** 更新列表筛选值。 */
function setFilter({ key, value }) {
  state.filters[key] = value ?? '';
  if (state.filters.profession_id && !filterAcademicProfessions(state.options, state.filters).some(item => Number(item.profession_id) === Number(state.filters.profession_id))) state.filters.profession_id = '';
}

/** 恢复角色默认筛选值。 */
async function resetFilters() {
  state.filters = defaultFilters();
  await loadList(1);
}

/** 打开当前面板的新建表单。 */
async function openCreate(targetProject = null, targetResource = 'implementation') {
  if (state.saving) return;
  const operation = ++readRequest;
  const context = generation;
  const resource = targetProject?.id ? targetResource : ['safety', 'material'].includes(panelResource.value) ? 'material' : panelResource.value;
  const current = () => !disposed && context === generation && operation === readRequest;
  resetProjectPlan();
  try {
    const hasPlanOptions = resource === 'plan' && state.options.filtersLoaded && planApprovalReady.value;
    if (!hasPlanOptions && !await ensureOptions(['project', 'implementation'].includes(resource), resource === 'project')) return;
    if (!current()) return;
    if (resource === 'material' && isStudent.value && targetResource !== 'other' && props.panel !== 'safety') {
      courseEditor.value = { kind: 'choose' };
      return;
    }
    if (!requirePlanApprovalEngine(resource)) return;
    state.form = resource === 'plan' ? { resource, id: null, ...newSocialCoursePlan(), requirements: defaultRequirements() } : emptyForm(resource);
    if (resource === 'project') Object.assign(state.form, { practice_mode: projectMode.value, capacity: projectMode.value === 'distributed' ? 1 : null });
    if (targetProject?.id) {
      state.form.project_id = targetProject.id;
      if (resource === 'implementation') state.form.title = targetProject.title + '实施申请';
      if (resource === 'material') {
        state.form.material_type = targetProject.practice_mode === 'distributed' ? 'social_practice_report' : 'practice_report';
        await loadFormProject();
        if (!current()) return;
      }
    }
    applyPlanScopeDefaults(state.form);
    if (resource === 'material' && props.panel === 'safety') state.form.material_type = 'safety_agreement';
    state.dialog = { type: 'form', title: targetResource === 'other' ? '其他材料（旧报告补交、团队、项目或自定义）' : targetProject?.id ? (resource === 'material' ? '提交成果材料' : '发起实施申请') : createLabel.value, row: { resource } };
  } catch (error) {
    if (current()) ElMessage.error(error.message);
  }
}

/** 打开业务记录编辑表单。 */
async function openEdit(row) {
  if (state.saving) return;
  const operation = ++readRequest;
  const context = generation;
  const resource = actionResource(row);
  const current = () => !disposed && context === generation && operation === readRequest;
  resetProjectPlan();
  try {
    if (!await ensureOptions(['project', 'implementation'].includes(resource), resource === 'project') || !current()) return;
    if (!requirePlanApprovalEngine(resource)) return;
    let detail = row;
    if (workflowResources.includes(resource)) detail = await fetchSocialPracticeDetail(resource, row.id);
    if (!current()) return;
    state.form = formFromRow(resource, detail);
    if (resource === 'project') projectPlan.original = { id: detail.plan_id, title: detail.plan_title, lead: { id: detail.organizer_dep_id, name: detail.organizer_dep_name } };
    if (['score', 'material'].includes(resource)) await loadFormProject(detail);
    if (resource === 'declaration' && state.form.plan_id) await loadPlanStudents(detail.members);
    if (!current()) return;
    state.dialog = { type: 'form', title: `编辑${resource === 'implementation' ? '实施申请' : panelConfig.value.title}`, row: { ...row, resource } };
    if (resource === 'project') await validateProjectPlan();
  } catch (error) {
    if (current()) ElMessage.error(error.message);
  }
}

/** 上传社会实践材料附件。 */
async function uploadMaterialFiles(event) {
  const files = Array.from(event.target.files || []);
  if (!files.length || state.uploading) return;
  state.uploading = true;
  try {
    for (const file of files) {
      const uploaded = await uploadFile(file, { category: 'social_practice_material', is_temporary: 'false' });
      if (!state.form.attachments.some(item => Number(item.id || item.file_id) === Number(uploaded.file_id))) {
        state.form.attachments.push({ id: uploaded.file_id, file_id: uploaded.file_id, name: uploaded.name || file.name, mime_type: uploaded.mime_type || file.type, url: uploaded.url || '' });
      }
    }
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    state.uploading = false;
    event.target.value = '';
  }
}

/** 移除社会实践材料附件。 */
function removeMaterialFile(file) {
  const fileId = Number(file.id || file.file_id);
  state.form.attachments = state.form.attachments.filter(item => Number(item.id || item.file_id) !== fileId);
}

/** 保存业务表单并按需提交审核。 */
async function saveForm(submit, startImplementation = false) {
  if (!requirePlanApprovalEngine(state.form.resource)) return;
  if (state.saving || state.uploading) return;
  const context = generation;
  const form = state.form;
  const dialog = state.dialog;
  const current = () => !disposed && context === generation && dialog === state.dialog && form === state.form;
  const resource = form.resource;
  if (submit && resource === 'implementation' && implementationBudgetBlock.value) { ElMessage.warning(implementationBudgetBlock.value); return; }
  if (resource === 'implementation' && Array.from(String(form.content || '').replace(/\s/gu, '')).length < 200) { ElMessage.warning('实施方案至少填写 200 个非空白字符'); return; }
  if (resource === 'plan' && form.course_fields) {
    if (!coursePlanFields.value.validate()) return;
  } else if (resource === 'plan') {
    const invalid = planDateFields.value.find(field => field.error || (submit && !form[field.key]));
    if (invalid) {
      ElMessage.warning(invalid.error || `提交审核前请填写${invalid.label}时间`);
      formElement.value.elements.namedItem(invalid.key).focus();
      return;
    }
  }
  state.saving = true;
  try {
    if (resource === 'project') {
      if (!form.plan_id) { ElMessage.warning('请选择已审核通过并发布的计划'); return; }
      if (!await validateProjectPlan() || !current() || !projectPlanReady.value) return;
      if (!formElement.value.reportValidity()) return;
      if (!form.title.trim()) { ElMessage.warning('请填写项目名称'); return; }
      if (!(form.content_html ?? form.content ?? '').trim()) { ElMessage.warning('请填写实践内容'); return; }
    }
    if (!formTargetReady.value || (submit && !canSubmitForm.value)) return;
    if (resource === 'implementation' && !formElement.value.reportValidity()) return;
    if (submit && resource === 'patch_sign' && !String(form.proof || '').trim()) { ElMessage.warning('请填写补签证明'); return; }
    const payload = normalizeFormPayload(form);
    if (submit && resource === 'material') Object.assign(payload, insuranceChoice.value?.submitFields());
    let result;
    if (resource === 'material') result = await saveSocialPracticeMaterial({ ...payload, submit });
    else if (resource === 'patch_sign') result = await saveSocialPracticePatchSign({ ...payload, submit });
    else if (resource === 'score') result = await saveSocialPracticeScore({ ...payload, submit });
    else {
      result = await saveSocialPractice(payload);
      if (!current()) return;
      if (resource === 'implementation') form.can_submit_implementation = canSubmitForm.value;
      form.id = result.id;
      if (submit && resource !== 'project') await submitEntity(resource, result.id);
    }
    if (!current()) return;
    if (['plan', 'project', 'implementation'].includes(resource)) invalidateOptions();
    ElMessage.success(resource === 'project' ? '项目已保存' : (submit ? '已提交审核' : '草稿已保存'));
    closeDialog(true);
    await loadList(1);
    if (startImplementation && context === generation) {
      state.saving = false;
      await openCreate({ id: result.id, title: form.title });
    }
  } catch (error) {
    if (current()) ElMessage.error(error.message);
  } finally {
    if (!disposed && context === generation) state.saving = false;
  }
}

/** 执行列表记录操作。 */
async function handleRowAction({ action, row }) {
  if (state.saving) return;
  if (action === 'insuranceRoster') return openInsuranceRoster(row);
  if (action.startsWith('form-') || action === 'teacher-statistics') {
    const item = formActions(row).find(option => option.key === action);
    if (item?.payload) return queueExport(item.payload);
    if (item?.target) courseEditor.value = item.target;
    return;
  }
  if (action === 'courseSummary') {
    const payload = pairedTeacherSummary(row, props.roleType, row.current_teacher_id || state.options.current_teacher_id, can('social_practice:export'));
    if (payload) return queueExport(payload);
    return;
  }
  if (action === 'enrollments') return openEnrollmentRecords({ id: row.project_id, title: row.project_title });
  if (action === 'implementationDetail') return openDetail({ resource: 'implementation', id: row.implementation_id });
  if (action === 'implementationEdit') return openEdit({ resource: 'implementation', id: row.implementation_id });
  if (action === 'courseDocument') {
    const document = courseDocumentAction(actionResource(row), row, props.roleType, can('social_practice:export'));
    if (document) return queueExport(document.payload);
    return;
  }
  readRequest++;
  if (action === 'view') return openDetail(row);
  if (action === 'timeline') return openTimeline(row);
  if (action === 'projectMaterial') {
    courseEditor.value = { kind: 'report', project_id: row.id, project_title: row.title };
    return;
  }
  if (action === 'startImplementation') return openCreate(row);
  if (action === 'edit') return openEdit(row);
  if (action === 'review') return openReview(row, 'review');
  if (action === 'modify') return openReview(row, 'modify');
  if (action === 'submit') return confirmSubmit(row);
  if (action === 'publish') return confirmPublish(row);
  if (action === 'assignTeachers') return openTeacherAssignment(row);
  if (action === 'assignStudents') return openStudentAssignment(row);
  if (action === 'assignDeclarationTeacher') return openDeclarationTeacherAssignment(row);
  if (action === 'teacherConfirm') return openTeacherConfirmation(row);
  if (action === 'teacherReselect') return openTeacherReselect(row);
  if (action === 'gpsSign') return openGpsSignIn(row.id);
  if (action === 'archive') return confirmArchive(row);
}

async function openInsuranceRoster(project = null) {
  await runLoading(async current => {
    if (!project && !await ensureOptions(true)) return;
    if (current()) state.dialog = { type: 'insuranceRoster', project };
  });
}

/** 打开业务详情。 */
async function openDetail(row) {
  if (state.dialog.type === 'detail' && (actionResource(row) !== state.dialog.row.resource || Number(row.id) !== Number(state.detail.id))) closeDialog();
  await runLoading(async current => {
    const resource = actionResource(row);
    if (((resource === 'declaration' && isStudent.value) || resource === 'plan') && !await ensureOptions()) return;
    const data = (workflowResources.includes(resource) || resource === 'archive') ? await fetchSocialPracticeDetail(resource, row.id) : { ...row };
    if (!current()) return;
    state.detail = data;
    state.dialog = { type: 'detail', title: `${resource === 'material' && data.report_form ? '学生课程报告' : resource === 'archive' ? '学生归档' : resource === 'implementation' ? '实施申请' : panelConfig.value.title}详情`, row: { ...row, resource } };
  });
}

async function confirmMember(status) {
  const declaration = state.detail.id;
  if (!pendingMembership.value) return;
  try {
    await ElMessageBox.confirm(status === 'accepted' ? '确认以当前办理学生加入这个团队？' : '确认以当前办理学生拒绝加入？', '团队成员确认');
    await runAssignment(() => confirmSocialPracticeMember({ declaration_id: declaration, status }), '成员确认已保存');
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(error.message);
  }
}

async function openGpsSignIn(projectId = null) {
  const context = generation;
  if (!await ensureOptions() || disposed || context !== generation) return;
  const projects = state.options.projects;
  Object.assign(gps, { project: projectId || (projects.length === 1 ? projects[0].id : null), position: null,
    notice: projects.length ? '请选择项目后获取本机定位。' : '当前学生尚无可签到项目。', retry: false });
  state.dialog = { type: 'gpsSign', title: 'GPS 签到' };
  if (gps.project) await locateForSignIn(gps.project);
}

async function locateForSignIn(id) {
  const version = ++readRequest;
  const current = () => !disposed && version === readRequest && state.dialog.type === 'gpsSign' && id === gps.project;
  Object.assign(gps, { position: null, notice: '正在核对签到条件…', retry: false });
  try {
    const project = await fetchSocialPracticeDetail('project', id);
    if (!current()) return;
    if (project.sign_in_blockers?.length) { gps.notice = project.sign_in_blockers.map(item => item.message).join('。'); return; }
    if (!navigator.geolocation) throw new Error('当前客户端未提供定位，请使用支持定位的浏览器或手机。');
    gps.notice = '正在获取本机位置，请允许定位。';
    const { coords } = await new Promise((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error('未取得本机位置，请检查系统和浏览器定位权限。')), { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }));
    if (!current()) return;
    gps.position = { longitude: coords.longitude, latitude: coords.latitude };
    gps.notice = `经度 ${coords.longitude.toFixed(7)}，纬度 ${coords.latitude.toFixed(7)}。确认后记录当前系统日期。`;
  } catch (error) {
    if (current()) Object.assign(gps, { notice: error.message, retry: true });
  }
}

function submitGpsSignIn() {
  if (gps.position) return runAssignment(() => saveSocialPracticeSignIn({ project_id: gps.project, ...gps.position }), '签到已保存');
}

/** 打开流程记录。 */
async function openTimeline(row) {
  await runLoading(async current => {
    const resource = actionResource(row);
    const data = await fetchSocialPracticeTimeline(resource, row.id);
    if (!current()) return;
    state.timeline = data;
    state.dialog = { type: 'timeline', title: '流程记录', row: { ...row, resource } };
  });
}

/** 打开审核或通过后修改表单。 */
async function openReview(row, type) {
  if (state.saving) return;
  closeDialog();
  const operation = readRequest;
  const context = generation;
  const resource = actionResource(row);
  if (['plan', 'implementation'].includes(resource) && row.workflow?.instance_id && type === 'review') {
    if (!row.workflow.can_review) return;
    state.dialog = { type: 'workflow', title: resource === 'plan' ? '计划审批' : '实施申请审批', row: { ...row, resource } };
    return;
  }
  if (!requirePlanApprovalEngine(resource)) return;
  try {
    const detail = await readPracticeReviewDetail(resource, row, fetchSocialPracticeDetail);
    if (disposed || operation !== readRequest || context !== generation) return;
    state.detail = detail;
  } catch (error) { if (operation === readRequest) ElMessage.error(error.message); return; }
  state.review = { status: type === 'modify' ? 'modify' : '', opinion: '' };
  state.dialog = { type, title: type === 'modify' ? '通过后修改' : `审核${panelConfig.value.title}`, row: { ...row, resource } };
  const dialog = state.dialog;
  const review = state.review;
  const editVersion = reviewEditVersion;
  if (type !== 'review') return;
  try {
    const data = await fetchSocialPracticeReviewDraft(resource, row.id);
    if (disposed || context !== generation || dialog !== state.dialog || review !== state.review || editVersion !== reviewEditVersion || state.saving) return;
    if (data.draft && !review.opinion && !review.status) review.opinion = data.draft.opinion || '';
  } catch (error) {
    if (!disposed && context === generation && dialog === state.dialog && error?.status !== 404) ElMessage.error(error.message);
  }
}

async function workflowUpdated() {
  const context = generation;
  const dialog = state.dialog;
  invalidateOptions();
  await loadList(state.pagination.page);
  if (disposed || context !== generation || dialog !== state.dialog) return;
  if (dialog.type === 'workflow') closeDialog(true);
  else if (dialog.type === 'timeline') await openTimeline(dialog.row);
  else if (dialog.type === 'detail') await openDetail(dialog.row);
}

/** 保存审核意见草稿。 */
async function saveReviewDraftOnly() {
  if (!requirePlanApprovalEngine(state.dialog.row?.resource)) return;
  if (state.saving || !['accept', 'modify'].includes(state.review.status)) return;
  const context = generation;
  const dialog = state.dialog;
  const current = () => !disposed && context === generation && dialog === state.dialog;
  const payload = { resource: dialog.row.resource, id: dialog.row.id, ...state.review };
  state.saving = true;
  try {
    await saveSocialPracticeReviewDraft(payload);
    if (current()) ElMessage.success('审核草稿已保存');
  } catch (error) {
    if (current()) ElMessage.error(error.message);
  } finally {
    if (!disposed && context === generation) state.saving = false;
  }
}

/** 提交审核结果或通过后修改请求。 */
async function submitReview() {
  if (!requirePlanApprovalEngine(state.dialog.row?.resource)) return;
  if (state.saving) return;
  if (!['accept', 'modify'].includes(state.review.status)) { ElMessage.warning('请选择审核结果'); return; }
  if (state.review.opinion.trim().length < reviewLimit.value.min) {
    ElMessage.warning(`意见至少填写 ${reviewLimit.value.min} 字`);
    return;
  }
  const context = generation;
  const dialog = state.dialog;
  const current = () => !disposed && context === generation && dialog === state.dialog;
  const payload = { resource: dialog.row.resource, id: dialog.row.id, ...state.review, opinion: state.review.opinion.trim() };
  if (dialog.row.resource === 'material' && state.detail.version && isStudentReportMaterial(state.detail)) payload.report_version = state.detail.version;
  state.saving = true;
  try {
    const result = dialog.type === 'modify' ? await requestSocialPracticeModification(payload) : await reviewSocialPractice(payload);
    if (!current()) return;
    if (payload.resource === 'plan') invalidateOptions();
    ElMessage.success(dialog.type === 'modify' ? '已发起修改' : payload.status === 'accept' ? (result.status === 'wait' ? '本次已通过，流程仍待后续审核' : '已确认通过') : '已退回修改');
    closeDialog(true);
    await loadList(state.pagination.page);
  } catch (error) {
    if (current()) ElMessage.error(error.message);
  } finally {
    if (!disposed && context === generation) state.saving = false;
  }
}

function requirePlanApprovalEngine(resource) {
  if (resource !== 'plan' || planApprovalReady.value) return true;
  ElMessage.warning(planApprovalUpgradeMessage);
  return false;
}

async function submitEntity(resource, id) {
  if (resource === 'plan' && !planApprovalReady.value) throw new Error(planApprovalUpgradeMessage);
  const key = `${resource}:${id}`;
  if (!submitRequests.has(key)) submitRequests.set(key, globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const result = await submitSocialPractice({ resource, id, request_id: submitRequests.get(key) });
  submitRequests.delete(key);
  return result;
}

/** 二次确认提交草稿。 */
async function confirmSubmit(row) {
  if (!requirePlanApprovalEngine(actionResource(row))) return;
  if (state.saving) return;
  const context = generation;
  const resource = actionResource(row);
  const current = () => !disposed && context === generation;
  try {
    await ElMessageBox.confirm('提交后将进入审核流程，并向审核人发送待办和消息。', '提交审核', { type: 'warning', confirmButtonText: '提交审核' });
    if (!current() || state.saving) return;
    state.saving = true;
    await submitEntity(resource, row.id);
    if (!current()) return;
    if (resource === 'plan') invalidateOptions();
    ElMessage.success('已提交审核');
    await loadList(state.pagination.page);
  } catch (error) {
    if (current() && error !== 'cancel' && error !== 'close') ElMessage.error(error.message || String(error));
  } finally {
    if (current()) state.saving = false;
  }
}

/** 二次确认发布计划。 */
async function confirmPublish(row) {
  if (!requirePlanApprovalEngine('plan')) return;
  const context = generation;
  try {
    if (!await ensureOptions(true) || disposed || context !== generation) return;
    if (state.options.plan_publish_notifies !== false) throw new Error('服务器尚未提供本步骤不发通知的发布规则，请更新服务端并重启后重新读取。');
    await ElMessageBox.confirm('发布后可继续添加实践项目，必修计划会同步参与名单；本步骤暂不发送通知。', '发布计划', { type: 'warning', confirmButtonText: '确认发布' });
    if (disposed || context !== generation) return;
    await runSaving(async () => publishSocialPractice({ id: row.id }), '计划已发布', true);
  } catch (error) {
    if (!disposed && context === generation && error !== 'cancel' && error !== 'close') ElMessage.error(error.message || String(error));
  }
}

/** 打开项目教师分配。 */
async function openTeacherAssignment(row) {
  if (state.saving) return;
  const operation = ++readRequest;
  const context = generation;
  const detail = await fetchSocialPracticeDetail('project', row.id);
  if (disposed || context !== generation || operation !== readRequest) return;
  state.assignment = { projectId: row.id, teachers: detail.teachers?.length ? detail.teachers.map(item => ({ original: item, teacher_id: item.teacher_id, teacher_role: item.teacher_role, capacity: Number(item.capacity || 0) })) : [{ teacher_id: null, teacher_role: 'leader', capacity: Number(row.capacity || 0) }], participants: detail.participants || [] };
  state.dialog = { type: 'assignTeachers', title: '分配指导教师', row: { ...row, resource: 'project' } };
}

/** 保存项目教师分配。 */
async function submitTeacherAssignment() {
  await runAssignment(async () => assignSocialPracticeTeachers({ project_id: state.assignment.projectId, teachers: state.assignment.teachers.map(({ teacher_id, teacher_role, capacity }) => ({ teacher_id, teacher_role, capacity })) }), '教师分配已保存');
}

/** 打开项目学生分配。 */
async function openStudentAssignment(row) {
  if (state.saving) return;
  const operation = ++readRequest;
  const context = generation;
  const detail = await fetchSocialPracticeDetail('project', row.id);
  if (disposed || context !== generation || operation !== readRequest) return;
  state.assignment = {
    projectId: row.id,
    teachers: detail.teachers || [],
    participants: (detail.participants || []).map(item => ({ ...item, student_id: Number(item.student_id), teacher_id: Number(item.teacher_id) })),
  };
  assignmentPage.value = 1;
  state.dialog = { type: 'assignStudents', title: '分配学生与指导教师', row: { ...row, resource: 'project' } };
  await students.reset({ purpose: 'assignment', project_id: row.id }, (detail.participants || []).map(item => ({ ...item, name: item.student_name })));
}

function assignmentTeacherOptions(row) {
  const options = assignmentTeacherSelectOptions.value;
  if (row.teacher_id && !options.some(item => Number(item.value) === Number(row.teacher_id))) {
    return [...options, { value: row.teacher_id, label: row.teacher_name || `教师 ${row.teacher_id}`, disabled: true }];
  }
  return options;
}

/** 添加学生分配行。 */
function addParticipant() {
  state.assignment.participants.push({ student_id: null, teacher_id: state.assignment.teachers[0]?.teacher_id || null });
  assignmentPage.value = Math.ceil(state.assignment.participants.length / detailPageSize);
}

function removeParticipant(index) {
  state.assignment.participants.splice((assignmentPage.value - 1) * detailPageSize + index, 1);
  assignmentPage.value = Math.min(assignmentPage.value, Math.max(1, Math.ceil(state.assignment.participants.length / detailPageSize)));
}

/** 保存项目学生分配。 */
async function submitStudentAssignment() {
  await runAssignment(async () => assignSocialPracticeStudents({ project_id: state.assignment.projectId, participants: state.assignment.participants }), '学生分配已保存');
}

/** 打开分散项目指导教师分配。 */
function openDeclarationTeacherAssignment(row) {
  state.assignment = { projectId: null, declarationId: row.id, declarationTeacherId: row.assigned_teacher_id || row.selected_teacher_id || null, teachers: [], participants: [] };
  state.dialog = { type: 'assignDeclarationTeacher', title: '分配分散项目指导教师', row: { ...row, resource: 'declaration' } };
}

/** 保存分散项目指导教师分配。 */
async function submitDeclarationTeacherAssignment() {
  if (!state.assignment.declarationTeacherId) {
    ElMessage.warning('请选择指导教师');
    return;
  }
  await runAssignment(async () => assignSocialPracticeDeclarationTeacher({ declaration_id: state.assignment.declarationId, teacher_id: state.assignment.declarationTeacherId }), '指导教师分配已保存');
}

/** 打开教师确认窗口。 */
function openTeacherConfirmation(row) {
  state.dialog = { type: 'teacherConfirm', title: '确认分散项目指导', row: { ...row, resource: 'declaration' } };
}

/** 打开学生重新选择指导教师窗口。 */
function openTeacherReselect(row) {
  state.assignment = { projectId: null, declarationId: row.id, declarationTeacherId: null, teachers: [], participants: [] };
  state.dialog = { type: 'teacherReselect', title: '重新选择指导教师', row: { ...row, resource: 'declaration' } };
}

/** 提交学生重新选择的指导教师。 */
async function submitTeacherReselect() {
  if (!state.assignment.declarationTeacherId) {
    ElMessage.warning('请选择指导教师');
    return;
  }
  await runAssignment(() => reselectSocialPracticeTeacher({ declaration_id: state.assignment.declarationId, teacher_id: state.assignment.declarationTeacherId }), '已重新选择指导教师');
}

/** 提交教师确认结果。 */
async function submitTeacherConfirmation(status) {
  await runAssignment(
    () => confirmSocialPracticeTeacher({ declaration_id: state.dialog.row.id, status }),
    status === 'accepted' ? '已接受指导' : '已拒绝指导'
  );
}

function openArchiveEntry(entry) {
  closeDialog(true);
  if (entry.form) courseEditor.value = { ...entry, kind: entry.form };
  else if (entry.panel) emit('archive-panel', entry.panel);
  else if (entry.resource) openDetail(entry);
}

function confirmArchive(row) {
  state.dialog = { type: 'archiveCheck', row };
}

/** 执行分配保存并刷新。 */
async function runAssignment(callback, message) {
  if (state.saving) return;
  state.saving = true;
  try {
    await callback();
    ElMessage.success(message);
    closeDialog(true);
    await loadList(state.pagination.page);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    state.saving = false;
  }
}

/** 执行普通写操作并刷新。 */
async function runSaving(callback, message, refreshOptions = false) {
  if (state.saving) return;
  const context = generation;
  const current = () => !disposed && context === generation;
  state.saving = true;
  try {
    await callback();
    if (!current()) return;
    if (refreshOptions) invalidateOptions();
    ElMessage.success(message);
    await loadList(state.pagination.page);
  } finally {
    if (current()) state.saving = false;
  }
}

/** 执行读取并统一显示错误。 */
async function runLoading(callback, matches = () => true) {
  const request = ++readRequest;
  const context = generation;
  const active = () => !disposed && context === generation && request === readRequest;
  const current = () => active() && matches();
  state.loading = true;
  state.error = false;
  state.message = '';
  try {
    await callback(current);
  } catch (error) {
    if (!current()) return;
    state.error = true;
    const detail = [
      error.message || '请求失败',
      error.code ? `业务码 ${error.code}` : '',
      error.apiPath ? `接口 ${error.apiPath}` : '',
    ].filter(Boolean);
    state.message = detail.join('，');
  } finally {
    if (active()) state.loading = false;
  }
}

/** 关闭当前弹窗。 */
function closeDialog(force = false) {
  if (state.saving && force !== true) return;
  readRequest++;
  materialRequest++;
  Object.assign(materialConfig, { project: null, loading: false });
  students.reset();
  resetProjectPlan();
  state.loading = false;
  state.dialog = { type: '', title: '', row: null };
  state.detail = {};
  state.timeline = { records: [], reviews: [] };
  state.planImport = { fileId: null, items: [], summary: null };
}

/** 返回当前记录允许执行的操作。 */
function formActions(row) {
  return projectDocumentActions(actionResource(row), row, props.roleType, row.current_teacher_id || state.options.current_teacher_id, can('social_practice:export'), can('social_practice:material:manage'));
}

function rowActions(row) {
  const resource = actionResource(row);
  const actions = [{ key: 'view', label: '查看', type: 'primary' }];
  actions.push(...formActions(row));
  const document = courseDocumentAction(resource, row, props.roleType, can('social_practice:export'));
  if (document) actions.push({ key: 'courseDocument', label: document.label, type: 'primary' });
  if (resource === 'participant' && pairedTeacherSummary(row, props.roleType, row.current_teacher_id || state.options.current_teacher_id, can('social_practice:export'))) actions.push({ key: 'courseSummary', label: '导出教师课程总结' });
  if (resource === 'project' && row.can_view_insurance_roster) actions.push({ key: 'insuranceRoster', label: '统一购险名单' });
  if (isHistoricalPractice(row)) return actions;
  if (resource === 'implementation' && row.practice_mode === 'centralized') actions.push({ key: 'enrollments', label: '报名记录' });
  if (resource === 'project' && row.implementation_id) {
    actions.push({ key: 'implementationDetail', label: '查看实施进度' });
    if (row.can_edit_project && ['draft', 'modify'].includes(row.implementation_status)) actions.push({ key: 'implementationEdit', label: '继续填写实施申请' });
  }
  if (resource === 'project' && row.can_edit_project && !row.implementation_id && !row.source_declaration_id && (row.practice_mode === 'centralized' || isStudent.value)) actions.push({ key: 'startImplementation', label: '发起实施申请' });
  if (resource === 'project' && isStudent.value && (row.practice_mode === 'centralized' || row.implementation_status === 'accept' || row.source_declaration_id)) {
    if (can('social_practice:material:manage')) actions.push({ key: 'projectMaterial', label: '提交成果材料' });
    if (can('social_practice:attendance:manage')) actions.push({ key: 'gpsSign', label: 'GPS 签到', type: 'primary' });
  }
  if (workflowResources.includes(resource) || resource === 'attendance' || resource === 'archive') actions.push({ key: 'timeline', label: '记录', type: 'primary' });
  if ((['draft', 'modify'].includes(row.status) || resource === 'project') && canEditResource(resource, row)) {
    actions.push({ key: 'edit', label: '编辑', type: 'primary' });
    if (resource !== 'project' && !['material', 'patch_sign', 'score'].includes(resource) && (resource !== 'implementation' || row.can_submit_implementation)) actions.push({ key: 'submit', label: '提交审核', type: 'success' });
  }
  if (row.status === 'wait' && (['plan', 'implementation'].includes(resource) && row.workflow?.instance_id ? row.workflow.can_review : canReviewResource(resource)) && (resource !== 'declaration' || row.teacher_confirm_status === 'accepted')) actions.push({ key: 'review', label: '审核', type: 'warning' });
  if (row.status === 'accept' && canReviewResource(resource)) actions.push({ key: 'modify', label: '通过后修改', type: 'warning' });
  if (resource === 'plan' && row.status === 'accept' && row.phase === 'ready' && can('social_practice:plan:manage')) actions.push({ key: 'publish', label: '发布', type: 'success' });
  if (resource === 'project' && isAdmin.value && can('social_practice:project:manage')) {
    if (row.can_assign_project_teachers) actions.push({ key: 'assignTeachers', label: '分配教师', type: 'primary' });
    if (row.can_assign_project_students) actions.push({ key: 'assignStudents', label: '分配学生', type: 'primary' });
  }
  if (resource === 'declaration' && isAdmin.value && can('social_practice:project:manage') && ['draft', 'wait', 'modify'].includes(row.status)) {
    actions.push({ key: 'assignDeclarationTeacher', label: '分配教师', type: 'primary' });
  }
  if (resource === 'declaration' && isTeacher.value && row.can_confirm_teacher) {
    actions.push({ key: 'teacherConfirm', label: '确认指导', type: 'success' });
  }
  if (resource === 'declaration' && isStudent.value && row.can_reselect_teacher) {
    actions.push({ key: 'teacherReselect', label: '重新选导师', type: 'warning' });
  }
  if (resource === 'participant' && row.project_id && can('social_practice:view') && (isStudent.value || isAdmin.value || (isTeacher.value && Number(row.primary_teacher_id) > 0 && Number(row.primary_teacher_id) === Number(row.teacher_id)))) {
    actions.push({ key: 'archive', label: isTeacher.value ? '核对归档' : '归档材料及版本', type: 'primary' });
  }
  return actions;
}

/** 判断资源是否允许当前账号编辑。 */
function canEditResource(resource, row) {
  if (resource === 'plan') return isAdmin.value && can('social_practice:plan:manage');
  if (resource === 'project') return row?.can_edit_project && can(isStudent.value ? 'social_practice:declare' : 'social_practice:project:manage');
  if (resource === 'implementation') return row?.can_edit_implementation && can(isStudent.value ? 'social_practice:declare' : 'social_practice:project:manage');
  if (resource === 'declaration') return isStudent.value && row?.is_applicant && can('social_practice:declare');
  if (resource === 'material') return !row?.report_form_json && !(row?.project_id && row.submit_scope === 'student' && row.status === 'draft'
    && ['practice_report', 'social_practice_report', 'practice_photo', 'practice_proof'].includes(row.material_type)) && can('social_practice:material:manage');
  if (resource === 'patch_sign') return isStudent.value && can('social_practice:attendance:manage');
  if (resource === 'score') return can('social_practice:score:manage');
  return false;
}

/** 判断资源是否允许当前账号审核。 */
function canReviewResource(resource) {
  return resource === 'score' ? can('social_practice:score:approve') : can('social_practice:approve');
}

/** 返回当前面板的实体资源。 */
function actionResource(row) {
  return row.resource || (['safety', 'material'].includes(panelResource.value) ? 'material' : panelResource.value);
}

/** 返回权限检查结果。 */
function can(code) {
  return props.hasPermission(code);
}

/** 返回记录主标题。 */
function rowTitle(row) {
  return row.title || row.project_title || row.plan_title || row.student_name || row.teacher_name || `记录 ${row.id}`;
}

/** 返回学生卡片摘要字段。 */
function rowFacts(row) {
  if (actionResource(row) === 'archive') return [
    { label: '归档版本', value: `第 ${row.version} 版` }, { label: '归档时间', value: row.archived_at },
    { label: '所属计划', value: row.plan_title }, { label: '学生', value: row.student_name }, { label: '指导教师', value: row.teacher_name },
  ];
  if (actionResource(row) === 'participant') return [
    { label: '课程代码', value: row.course_code }, { label: '课程名称', value: row.course_name }, { label: '实践模式', value: modeText(row.practice_mode) },
    { label: '所属计划', value: row.plan_title }, { label: '所属项目', value: row.project_title || '尚未分配' },
    { label: '学生', value: row.student_name }, { label: '指导教师', value: row.teacher_name || '尚未分配' },
  ];
  if (actionResource(row) === 'project') return [
    { label: '所属计划', value: row.plan_title }, { label: '办理进度', value: projectImplementationProgress(row, isStudent.value) },
    { label: '组织单位', value: row.organizer_dep_names || row.organizer_dep_name }, { label: '人数', value: row.capacity },
  ];
  if (row.historical_grade) return [
    { label: '总评', value: row.historical_grade }, { label: '修读学期', value: practiceTerm(row) },
    { label: '修读结果', value: historicalCompletion(row) }, { label: '指导教师', value: row.teacher_name },
    { label: '第二指导教师', value: secondPracticeTeacher(row) },
  ].filter(item => item.value);
  return panelConfig.value.columns.slice(0, 5).map(column => ({ label: column.label, value: column.formatter ? column.formatter(row) : row[column.prop] })).filter(item => item.value !== undefined);
}

/** 返回状态中文名。 */
function recordStatusText(row) {
  if (row.historical_grade) return '已审核';
  return isHistoricalPractice(row) ? '已归档' : statusText(row.status);
}

function statusText(status) {
  return statusMap[status] || status || '-';
}

/** 返回状态标签类型。 */
function statusTagType(status) {
  return { accept: 'success', wait: 'warning', modify: 'danger', draft: 'info', enabled: 'success', active: 'success', archived: 'success' }[status] || 'info';
}

/** 返回成员确认状态。 */
function confirmStatusText(status) {
  return { pending: '待确认', accepted: '已确认', refused: '已拒绝', rejected: '已拒绝' }[status] || status || '-';
}

/** 返回流程记录的展示内容。 */
function workflowRecordContent(record) {
  return record.action === 'trusted_initial_accept' ? trustedImportHistory(record) : record.content;
}

/** 返回流程动作中文名。 */
function actionText(action) {
  return { trusted_initial_accept: '首次导入免审确认', submit: '提交审核', review: '审核处理', modify_after_accept: '通过后修改', publish: '发布计划', auto_filing: '旧流程自动备案', archive: '完成归档', assign_teachers: '分配教师', assign_students: '分配学生', confirm_teacher: '教师确认', confirm_member: '成员确认' }[action] || action || '流程处理';
}

/** 返回流程记录对应的审核支线。 */
function reviewsFor(recordingId) {
  return state.timeline.reviews.filter(item => Number(item.recording_id) === Number(recordingId));
}

/** 返回指定项目教师名称。 */
function teacherName(id) {
  return state.options.teachers.find(item => Number(item.teacher_id) === Number(id))?.teacher_name || `教师 ${id}`;
}

/** 返回指定学院的专业。 */
function professionsFor(depId) {
  return filterAcademicProfessions(state.options, { dep_id: depId, grade_id: state.form.grade_id }, { allowLinkedGrades: false });
}

/** 返回指定专业的班级。 */
function classesFor(scope) {
  return filterAcademicClasses(state.options, { grade_id: state.form.grade_id, dep_id: scope.dep_id, profession_id: scope.profession_id });
}

function changeScopeDepartment(scope) {
  scope.profession_id = null;
  scope.class_id = null;
}

function normalizePlanScopes() {
  for (const scope of state.form.scopes) {
    if (['profession', 'class'].includes(scope.scope_type) && scope.profession_id && !professionsFor(scope.dep_id).some(item => Number(item.profession_id) === Number(scope.profession_id))) {
      scope.profession_id = null;
      scope.class_id = null;
    }
    if (scope.scope_type === 'class' && scope.class_id && !classesFor(scope).some(item => Number(item.class_id) === Number(scope.class_id))) scope.class_id = null;
  }
}

/** 返回指定计划的项目。 */
function projectsForPlan(planId) {
  return state.options.projects.filter(item => !planId || Number(item.plan_id) === Number(planId));
}

/** 添加计划适用范围。 */
function addScope() {
  state.form.scopes.push({ scope_type: 'college', dep_id: null, profession_id: null, class_id: null });
}

/** 添加计划材料要求。 */
function addRequirement() {
  state.form.requirements.push({ practice_mode: 'all', requirement_type: '', required_flag: true, submit_scope: 'student' });
}

/** 添加计划评分项。 */
function addScoreRule() {
  state.form.score_rules.push({ practice_mode: 'centralized', item_code: '', item_name: '', weight: 0, max_score: 100, sort: state.form.score_rules.length + 1 });
}

/** 移除动态表单项。 */
function removeArrayItem(key, index) {
  state.form[key].splice(index, 1);
}

/** 按项目读取评分规则。 */
function applyMaterialScope() {
  const form = state.form;
  form.submit_scope = materialScope.value;
  if (form.submit_scope !== 'student') form.student_id = null;
  else if (isStudent.value) form.student_id = state.options.current_student_id || null;
}

function changeFormProject() {
  state.form.student_id = null;
  state.form.items = [];
  if (state.form.resource === 'material') state.form.material_type = '';
  return loadFormProject();
}

async function loadFormProject(existing = {}) {
  const form = state.form;
  const current = ++materialRequest;
  materialConfig.project = null;
  if (!form.project_id && !form.declaration_id) { students.reset(); materialConfig.loading = false; return; }
  materialConfig.loading = true;
  const selected = existing.student_id ? [{ student_id: existing.student_id, name: existing.student_name, student_num: existing.student_num }] : [];
  if (form.project_id && !isStudent.value) students.reset({ purpose: form.resource === 'score' ? 'score' : 'participant', project_id: form.project_id }, selected);
  try {
    const project = form.project_id ? await fetchSocialPracticeDetail('project', form.project_id) : null;
    const plan = !project || form.resource === 'score' ? await fetchSocialPracticeDetail('plan', project?.plan_id || form.plan_id) : null;
    if (disposed || current !== materialRequest || state.form !== form) return;
    materialConfig.project = project || { requirements: (plan?.requirements || []).filter(item => item.practice_mode === 'all' || item.practice_mode === 'distributed'), has_team: form.submit_scope === 'team' };
    if (form.resource === 'material') {
      form.plan_id = project?.plan_id || form.plan_id;
      if (!form.id) {
        if (!formMaterialTypes.value.some(item => item.value === form.material_type && !item.disabled)) {
          form.material_type = formMaterialTypes.value.find(item => !item.disabled)?.value || '';
        }
        applyMaterialScope();
      }
    } else {
      const saved = new Map((existing.details || []).map(item => [String(item.item_code), item.score_value]));
      form.items = (plan.score_rules || []).filter(item => item.practice_mode === project.practice_mode)
        .map(item => ({ ...item, score_value: Number(saved.get(String(item.item_code)) ?? 0) }));
    }
  } catch (error) { if (!disposed && current === materialRequest) ElMessage.error(error.message); }
  finally { if (current === materialRequest) materialConfig.loading = false; }
}

/** 将详情数据转换为编辑表单。 */
function formFromRow(resource, row) {
  if (resource === 'plan' && row.course_fields) return { resource, id: row.id, ...newSocialCoursePlan(), requirements: row.requirements, title: row.title, code: row.code, education_course_key: row.education_course_key ?? null, education_course_locked: row.education_course_locked, organizer_dep_id: row.organizer_dep_id, course_fields: row.course_fields };
  const form = emptyForm(resource);
  if (resource === 'plan') Object.assign(form, { code: row.code || '', education_course_key: row.education_course_key ?? null, education_course_locked: row.education_course_locked });
  if (resource === 'implementation') form.show_legacy_requirements = Boolean(row.venue_requirement || row.material_requirement);
  Object.keys(form).forEach((key) => {
    if (row[key] !== undefined && row[key] !== null) form[key] = row[key];
  });
  if (resource === 'plan') {
    form.scopes = (row.scopes || []).map(item => ({ ...item }));
    form.requirements = (row.requirements || []).map(item => ({ ...item, required_flag: item.required_flag === 'true' }));
    form.score_rules = (row.score_rules || []).map(item => ({ ...item, weight: Number(item.weight), max_score: Number(item.max_score) }));
  }
  if (resource === 'project') {
    form.insurance_enabled = Number(row.insurance_enabled || 0);
    if (row.enrollment_student_count != null) {
      form.audience_mode = 'student';
      form.retained_students = Math.max(0, Number(row.enrollment_student_count) - form.enrollment_students.length);
      form.enrollment_profession_ids = [];
    }
  }
  if (resource === 'declaration') form.member_student_ids = (row.members || []).filter(item => item.member_role !== 'leader').map(item => Number(item.student_id));
  if (resource === 'score' || resource === 'material') form.student_id = Number(form.student_id) || null;
  if (resource === 'material') {
    form.attachments = (row.attachments || []).map(item => ({ ...item, file_id: item.file_id || item.id }));
    form.file_ids = form.attachments.map(item => item.file_id || item.id);
  }
  return normalizeSocialPracticeFormDates(form);
}

/** 规范化提交表单字段。 */
function normalizeFormPayload(form) {
  const payload = JSON.parse(JSON.stringify(form));
  socialPracticeDateKeys.forEach((field) => {
    if (payload[field]) payload[field] = payload[field].replace('T', ' ') + (payload[field].length === 16 ? ':00' : '');
  });
  if (payload.resource === 'plan') payload.plan_code = payload.code || payload.plan_code || '';
  if (['material', 'implementation'].includes(payload.resource)) payload.file_ids = (payload.attachments || []).map(item => item.file_id || item.id).filter(Boolean);
  delete payload.attachments;
  delete payload.can_submit_implementation;
  delete payload.project_title; delete payload.show_legacy_requirements;
  delete payload.plan_change_blockers;
  if (payload.resource === 'project') {
    if (payload.content_html != null) payload.content_format = 'html';
    delete payload.owner_student_id;
    delete payload.owner_student_name;
    delete payload.owner_student_num;
    delete payload.teachers;
    payload.enrollment_student_ids = payload.audience_mode === 'student' ? payload.enrollment_students.map(row => Number(row.student_id)) : null;
    delete payload.retained_students;
    delete payload.audience_mode;
    delete payload.enrollment_students;
    delete payload.implementation_id;
  }
  delete payload.assigned_teacher_id;
  delete payload.assigned_teacher_name;
  return payload;
}

/** 创建资源空表单。 */
function emptyForm(resource) {
  const common = { resource, id: null };
  if (resource === 'plan') return { ...common, title: '', code: '', grade_id: null, organizer_dep_id: null, credit: 0, source_type: 'manual', participation_mode: 'mandatory', teacher_match_mode: 'mixed', teacher_confirm_hours: 48, max_reselect_count: 2, default_team_submit_mode: 'individual', register_start_at: '', register_end_at: '', practice_start_at: '', practice_end_at: '', result_deadline_at: '', score_deadline_at: '', description: '', scopes: [{ scope_type: 'school', dep_id: null, profession_id: null, class_id: null }], requirements: defaultRequirements(), score_rules: defaultScoreRules() };
  if (resource === 'project') return { ...common, plan_id: null, plan_change_blockers: [], practice_mode: 'centralized', insurance_enabled: 0, owner_student_id: null, owner_student_name: '', owner_student_num: '', teachers: [], organizer_dep_ids: [], enrollment_grade_ids: [], enrollment_profession_ids: [], enrollment_students: [], audience_mode: 'profession', academic_year: '', implementation_id: null, teacher_ids: [], organizer_dep_id: null, activity_type: '', enrollment_profession_id: null, leader_teacher_id: null, leader_teacher_name: '', leader_teacher_num: '', project_code: '', title: '', content: '', content_html: null, objective: '', location: '', start_at: '', end_at: '', capacity: null };
  if (resource === 'implementation') return { ...common, project_id: null, title: '', content: '', budget_amount: 0, material_requirement: '', venue_requirement: '', application_form: {}, attachments: [], project_title: '', practice_mode: '', can_submit_implementation: false };
  if (resource === 'declaration') return { ...common, plan_id: null, declaration_type: 'individual', team_submit_mode: 'individual', title: '', content: '', objective: '', expected_duration: '', expected_result: '', location: '', selected_teacher_id: null, assigned_teacher_id: null, assigned_teacher_name: '', member_student_ids: [] };
  if (resource === 'material') return { ...common, plan_id: null, project_id: null, declaration_id: null, student_id: state.options.students[0]?.student_id || null, material_type: '', submit_scope: 'student', title: '', content: '', content_html: null, file_ids: [], attachments: [] };
  if (resource === 'patch_sign') return { ...common, project_id: null, sign_date: '', reason: '', proof: '' };
  if (resource === 'score') return { ...common, project_id: null, student_id: null, teacher_id: null, items: [], comment: '' };
  return common;
}

/** 返回默认筛选条件。 */
function defaultFilters() {
  return { ...emptyFilters(), grade_id: state.options.current_grade_id || null };
}

/** 返回空筛选条件。 */
function emptyFilters() {
  return { grade_id: '', dep_id: '', profession_id: '', status: '', keyword: '', practice_mode: '', course_code: '', course_name: '' };
}

/** 返回空选项集合。 */
function emptyOptions() {
  return { loaded: false, filtersLoaded: false, project_plans: [], project_departments: [], activity_types: [], current_teacher_id: null, grades: [], departments: [], professions: [], classes: [], teachers: [], students: [], plans: [], projects: [], approval_flows: [], plan_approval_engine: '', current_grade_id: null, current_student_id: null, default_dep_id: null, default_profession_id: null };
}

function planColumns() { return [{ prop: 'title', label: '计划名称', minWidth: 220, required: true }, { prop: 'grade_name', label: '年级', width: 110, formatter: practiceGradeName }, { prop: 'organizer_dep_name', label: '组织学院', minWidth: 150 }, { prop: 'credit', label: '学分', width: 80 }, { prop: 'participation_mode', label: '参与方式', width: 100, formatter: row => row.participation_mode === 'mandatory' ? '必修' : '自愿' }, { prop: 'phase', label: '阶段', width: 100, formatter: row => phaseText(row.phase) }, { prop: 'status', label: '状态', width: 100, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) }, { prop: 'practice_start_at', label: '实践开始', width: 160 }, { prop: 'practice_end_at', label: '实践结束', width: 160 }]; }
function projectColumns() { return [{ prop: 'title', label: '项目名称', minWidth: 220, required: true }, { prop: 'plan_title', label: '所属计划', minWidth: 180 }, { prop: 'academic_year', label: '学年', minWidth: 110 }, { prop: 'activity_type', label: '实践类型', minWidth: 110 }, { prop: 'guide_names', label: '指导教师', minWidth: 140, formatter: row => row.guide_names || row.leader_teacher_name || '待分配' }, { prop: 'grade_name', label: '年级', width: 110, formatter: row => row.enrollment_grade_names || practiceGradeName(row) }, { prop: 'organizer_dep_names', label: '组织单位', minWidth: 140, formatter: row => row.organizer_dep_names || row.organizer_dep_name }, { prop: 'location', label: '地点', minWidth: 160 }, { prop: 'teacher_count', label: '教师数', width: 90 }, { prop: 'participant_count', label: '学生数', width: 90 }, { prop: 'capacity', label: '所需人数', width: 80 }, { prop: 'implementation_status', label: '实施申请', minWidth: 125, formatter: projectImplementationProgress }, { prop: 'phase', label: '阶段', width: 100, formatter: row => phaseText(row.phase) }, { prop: 'status', label: '状态', width: 100, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) }]; }
function implementationColumns() { return [{ prop: 'title', label: '实施申请', minWidth: 220, required: true }, { prop: 'project_title', label: '所属项目', minWidth: 200 }, { prop: 'plan_title', label: '所属计划', minWidth: 180 }, { prop: 'grade_name', label: '年级', width: 110 }, { prop: 'budget_amount', label: '预算', width: 110 }, { prop: 'status', label: '状态', width: 100, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) }, { prop: 'submitted_at', label: '提交时间', width: 160 }]; }
function participantColumns() {
  return [
    { prop: 'course_code', label: '课程代码', minWidth: 125 }, { prop: 'course_name', label: '课程名称', minWidth: 160 },
    { prop: 'plan_title', label: '所属计划', minWidth: 180, required: true }, { prop: 'project_title', label: '所属项目', minWidth: 180, formatter: row => row.project_title || '尚未分配' },
    { prop: 'student_name', label: '学生', width: 110 }, { prop: 'teacher_name', label: '指导教师', width: 120, formatter: row => row.teacher_name || '尚未分配' },
    { prop: 'student_num', label: '学号', width: 130 }, { prop: 'grade_name', label: '年级', width: 110 }, { prop: 'dep_name', label: '学院', minWidth: 150 },
    { prop: 'profession_name', label: '专业', minWidth: 150 }, { prop: 'class_name', label: '班级', minWidth: 140 },
    { prop: 'practice_mode', label: '实践模式', width: 100, formatter: row => modeText(row.practice_mode) }, { prop: 'status', label: '状态', width: 90, formatter: recordStatusText },
  ];
}
function materialColumns() { return [{ prop: 'title', label: '材料标题', minWidth: 220, required: true }, { prop: 'material_type', label: '材料类型', width: 140, formatter: row => materialTypeText(row.material_type) }, { prop: 'student_name', label: '学生', width: 120 }, { prop: 'student_num', label: '学号', width: 130 }, { prop: 'project_title', label: '实践项目', minWidth: 190 }, { prop: 'plan_title', label: '所属计划', minWidth: 180 }, { prop: 'version', label: '版本', width: 80 }, { prop: 'status', label: '状态', width: 100, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) }, { prop: 'submitted_at', label: '提交时间', width: 160 }]; }
function attendanceColumns() { return [{ prop: 'student_name', label: '学生', width: 120, required: true }, { prop: 'student_num', label: '学号', width: 130 }, { prop: 'grade_name', label: '年级', width: 110 }, { prop: 'project_title', label: '实践项目', minWidth: 200 }, { prop: 'date', label: '签到日期', width: 120 }, { prop: 'sign_time', label: '签到时间', width: 160 }, { prop: 'location', label: 'GPS 位置', minWidth: 180 }, { prop: 'teacher_name', label: '指导教师', width: 120 }]; }
function patchSignColumns() { return [{ prop: 'student_name', label: '学生', width: 120, required: true }, { prop: 'student_num', label: '学号', width: 130 }, { prop: 'project_title', label: '实践项目', minWidth: 200 }, { prop: 'sign_date', label: '补签日期', width: 120 }, { prop: 'reason', label: '补签原因', minWidth: 220 }, { prop: 'status', label: '状态', width: 100, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) }, { prop: 'submitted_at', label: '提交时间', width: 160 }]; }
function scoreColumns() { return [{ prop: 'student_name', label: '学生', width: 120, required: true }, { prop: 'student_num', label: '学号', width: 130 }, { prop: 'project_title', label: '实践项目', minWidth: 200 }, { prop: 'teacher_name', label: '评分教师', width: 120 }, { prop: 'second_teacher_name', label: '第二指导教师', width: 120, formatter: secondPracticeTeacher }, { prop: 'final_score', label: '总评', width: 90, formatter: row => row.historical_grade ?? row.final_score }, { prop: 'semester', label: '修读学期', minWidth: 190, formatter: practiceTerm }, { prop: 'historical_completion', label: '历史修读结果', width: 120, formatter: historicalCompletion }, { prop: 'credit_recognized', label: '学分认定', width: 100, formatter: row => creditRecognized(row) ? '已认定' : '未认定' }, { prop: 'status', label: '状态', width: 100, tag: true, tagType: row => statusTagType(row.status), formatter: row => recordStatusText(row) }, { prop: 'reviewed_at', label: '审核时间', width: 160 }]; }
function archiveColumns() { return [{ prop: 'student_name', label: '学生', width: 120, required: true }, { prop: 'student_num', label: '学号', width: 130 }, { prop: 'plan_title', label: '所属计划', minWidth: 190 }, { prop: 'project_title', label: '实践项目', minWidth: 190 }, { prop: 'teacher_name', label: '指导教师', width: 120 }, { prop: 'version', label: '归档版本', width: 100 }, { prop: 'status', label: '状态', width: 100, formatter: row => statusText(row.status) }, { prop: 'archived_at', label: '归档时间', width: 160 }]; }

/** 返回详情字段。 */
function detailFields(resource) {
  const common = [{ key: 'title', label: '名称' }, { key: 'plan_title', label: '所属计划' }, { key: 'project_title', label: '实践项目' }, { key: 'grade_name', label: '年级', format: practiceGradeName }, { key: 'student_name', label: '学生' }, { key: 'teacher_name', label: '指导教师' }, { key: 'location', label: '地点' }, { key: 'status', label: '状态', format: recordStatusText }, { key: 'created_at', label: '创建时间' }, { key: 'updated_at', label: '更新时间' }];
  if (resource === 'implementation') return [{ key: 'title', label: '申请名称' }, { key: 'plan_title', label: '所属计划' }, { key: 'project_title', label: '所属项目' }, { key: 'applicant_name', label: '申请人' }, ...[['venue_requirement', '原场地要求'], ['material_requirement', '原材料要求']].filter(([key]) => state.detail[key]).map(([key, label]) => ({ key, label })), { key: 'status', label: '办理状态', format: recordStatusText }, { key: 'submitted_at', label: '提交时间' }];
  if (resource === 'project') return [...common, { key: 'implementation_status', label: '实施进度', format: projectImplementationProgress }, ...[['owner_student_name', '项目学生'], ['organizer_dep_names', '组织单位'], ['activity_type', '实践类型'], ['capacity', '学生人数'], ['guide_names', '指导教师'], ['guide_nums', '指导教师工号'], ['academic_year', '学年'], ['enrollment_grade_names', '面向年级'], state.detail.enrollment_student_count != null ? ['enrollment_student_count', '面向个人（人数）'] : ['enrollment_profession_names', '面向专业'], ['start_at', '实践开始时间'], ['end_at', '实践结束时间']].map(([key, label]) => ({ key, label }))];
  if (resource === 'score') return [
    { key: 'student_name', label: '学生' }, { key: 'project_title', label: '实践项目' },
    { key: 'final_score', label: '总评', format: row => row.historical_grade ?? row.final_score },
    ...(state.detail.historical_grade ? [{ key: 'semester', label: '修读学期', format: practiceTerm }, { key: 'completion', label: '修读结果', format: historicalCompletion }] : []),
    { key: 'credit_recognized', label: '学分认定', format: row => creditRecognized(row) ? '已认定' : '未认定' },
    { key: 'teacher_name', label: '指导教师' },
    ...(secondPracticeTeacher(state.detail) ? [{ key: 'second_teacher_name', label: '第二指导教师' }] : []),
    { key: 'status', label: '审核状态', format: recordStatusText },
  ];
  if (resource === 'plan' && state.detail.course_fields) return common.filter(item => ['status', 'created_at', 'updated_at'].includes(item.key));
  if (resource === 'plan') return [{ key: 'title', label: '计划名称' }, { key: 'grade_name', label: '年级', format: practiceGradeName }, { key: 'organizer_dep_name', label: '组织学院' }, { key: 'credit', label: '学分' }, { key: 'participation_mode', label: '参与方式', format: row => row.participation_mode === 'mandatory' ? '必修' : '自愿' }, { key: 'teacher_match_mode', label: '教师匹配', format: row => matchModeText(row.teacher_match_mode) }, { key: 'phase', label: '阶段', format: row => phaseText(row.phase) }, { key: 'status', label: '状态', format: row => statusText(row.status) }, { key: 'practice_start_at', label: '实践开始' }, { key: 'practice_end_at', label: '实践结束' }];
  return common;
}

function phaseText(value) { return { ready: '准备中', enrolling: '报名中', active: '实施中', scoring: '评分中', archived: '已归档' }[value] || value || '-'; }
function modeText(value) { return { distributed: '分散项目', historical_grade: '历史成绩' }[value] || '集中项目'; }
function matchModeText(value) { return { student_choose: '学生选择', admin_assign: '管理员分配', mixed: '混合匹配' }[value] || value || '-'; }
function materialTypeText(value) { return materialTypeOptions.find(item => item.value === value)?.label || value || '-'; }

const workflowResources = ['plan', 'project', 'implementation', 'declaration', 'material', 'patch_sign', 'score'];
const statusMap = { queued: '等待封存', generating: '正在封存', failed: '封存失败', draft: '草稿', wait: '待审核', accept: '已通过', modify: '退回修改', enabled: '正常', active: '进行中', archived: '已归档', pending: '待确认', accepted: '已确认', refused: '已拒绝', rejected: '已拒绝' };
const statusOptions = [{ label: '草稿', value: 'draft' }, { label: '待审核', value: 'wait' }, { label: '已通过', value: 'accept' }, { label: '需修改', value: 'modify' }, { label: '进行中', value: 'active' }, { label: '已归档', value: 'archived' }];
function defaultRequirements() { return materialTypeOptions.map(item => ({ practice_mode: ['practice_proof', 'social_practice_report'].includes(item.value) ? 'distributed' : ['practice_report', 'practice_photo'].includes(item.value) ? 'centralized' : 'all', requirement_type: item.value, required_flag: item.value !== 'parent_notice', submit_scope: item.value === 'emergency_plan' ? 'project' : 'student' })); }
function defaultScoreRules() { return [{ practice_mode: 'centralized', item_code: 'attendance', item_name: '签到', weight: 20, max_score: 100, sort: 10 }, { practice_mode: 'centralized', item_code: 'performance', item_name: '实践表现', weight: 30, max_score: 100, sort: 20 }, { practice_mode: 'centralized', item_code: 'report', item_name: '实践报告', weight: 50, max_score: 100, sort: 30 }, { practice_mode: 'distributed', item_code: 'attitude', item_name: '实践态度', weight: 20, max_score: 100, sort: 10 }, { practice_mode: 'distributed', item_code: 'result', item_name: '实践成果', weight: 30, max_score: 100, sort: 20 }, { practice_mode: 'distributed', item_code: 'report', item_name: '社会实践报告', weight: 50, max_score: 100, sort: 30 }]; }
</script>

<style scoped>
.social-practice-panel { height: 100%; min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 12px; overflow: auto; }
.desktop-window .module-content-panel > .social-practice-panel { padding: 0; }
.social-practice-panel > .el-alert { flex: none; }
.social-practice-panel :deep(.data-list-panel) { flex: 1; min-width: 0; min-height: 0; grid-template-rows: auto minmax(102px, 1fr) auto; padding: 0; overflow: visible; }
.social-practice-panel :deep(.practice-navigation) { flex: none; display: flex; flex-wrap: wrap; align-items: start; gap: 4px 12px; }
.social-practice-panel :deep(.practice-navigation nav) { max-width: 100%; margin: 0; overflow-x: auto; flex-wrap: nowrap; }
.social-practice-panel :deep(.practice-navigation nav button) { flex: none; min-height: 30px; padding: 3px 10px; font-size: 13px; }
.social-practice-panel :deep(.mode-choice) { grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); width: 100%; padding: 0; }
.social-practice-panel :deep(.choice-card) { padding: 12px; }
.social-practice-panel :deep(.choice-actions) { display: flex; flex-wrap: wrap; gap: 6px; }
.social-practice-panel :deep(.choice-actions button) { min-height: 32px; padding-inline: 10px; }

.social-overview-body { flex: 1; min-height: 0; display: grid; align-content: start; gap: 12px; overflow: auto; }
.social-overview-grid { flex: none; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 118px), 1fr)); gap: 6px; }
.social-overview-grid article { display: flex; align-items: center; gap: 8px; min-height: 52px; padding: 6px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); }
.social-overview-grid small { display: block; color: var(--muted); font-size: 12px; }
.social-overview-grid strong { display: block; font-size: 19px; font-variant-numeric: tabular-nums; }
.social-overview-icon { flex: none; display: flex; color: var(--primary-ink); }
.social-overview-icon.green { color: var(--green); }.social-overview-icon.teal { color: var(--teal); }.social-overview-icon.amber { color: var(--amber); }.social-overview-icon.red { color: var(--danger); }.social-overview-icon.purple { color: var(--purple); }.social-overview-icon.gray { color: var(--muted); }
.social-flow-band { padding: 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); }
.social-flow-band header { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.social-flow-band > div { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.social-flow-band > div span { flex: 1 1 120px; min-height: 30px; display: grid; place-items: center; border: 1px solid var(--primary-border); border-radius: 6px; color: var(--primary-ink); background: var(--primary-soft); font-size: 13px; }
.social-plan-import { display: grid; gap: 14px; padding: 18px 20px; }.social-import-upload { position: relative; min-height: 76px; display: grid; place-items: center; border: 1px dashed var(--primary); border-radius: 6px; color: var(--primary-ink, var(--primary)); background: color-mix(in srgb, var(--primary) 5%, var(--surface)); cursor: pointer; }.social-import-upload input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }.social-import-upload span { display: flex; align-items: center; gap: 8px; }.social-import-summary { display: flex; align-items: center; gap: 18px; color: var(--muted); font-size: 13px; }
.social-stat-filters { flex: none; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.social-stat-filters .el-select { width: min(190px, 100%); }
.social-stat-grid { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-content: start; align-items: start; gap: 12px; overflow: auto; }
.social-stat-card { min-width: 0; padding: 10px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); }
.social-stat-card-wide { grid-column: 1 / -1; }
@container (max-width: 660px) { .social-stat-grid { grid-template-columns: minmax(0, 1fr); } }
.social-stat-card header { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 6px; }
.social-stat-card header small { color: var(--muted); }
.social-practice-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; padding: 18px 20px; overflow: auto; }
.social-project-note { margin: 0; padding: 10px 12px; border: 1px solid var(--line); border-radius: 6px; color: var(--muted); line-height: 1.6; font-size: 13px; }.social-project-note.is-error { color: var(--el-color-danger); border-color: var(--el-color-danger-light-7); }
.social-practice-form > label { display: grid; gap: 6px; }.social-practice-form > label > span { color: var(--muted); font-size: 12px; }.social-practice-form input:not(.el-select__input):not(.el-input__inner):not([type="checkbox"]):not([type="radio"]):not([type="file"]),.social-practice-form textarea { width: 100%; box-sizing: border-box; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); font: inherit; }.social-practice-form input:not(.el-select__input):not(.el-input__inner):not([type="checkbox"]):not([type="radio"]):not([type="file"]) { height: var(--control-height); padding: 0 10px; }.social-practice-form textarea { padding: 9px 11px; resize: vertical; line-height: 1.6; }.social-practice-form :deep(.el-input__wrapper),.social-practice-form :deep(.el-select__wrapper),.social-practice-form :deep(.el-input-number) { width: 100%; min-height: var(--control-height); height: var(--control-height); border-radius: var(--control-radius); }.span-2 { grid-column: 1 / -1; }
.social-inline-editor { display: grid; gap: 8px; padding: 12px; border: 1px solid var(--line); border-radius: 7px; background: var(--surface-2); }.social-inline-editor > header { display: flex; align-items: center; justify-content: space-between; }.social-inline-editor > header small { color: var(--muted); }
details.social-inline-editor { display: block; }
details.social-inline-editor > :not(summary) { margin-top: 8px; }
.social-inline-editor > summary { cursor: pointer; }
.social-inline-editor > summary > .form-field-label { display: inline-grid; vertical-align: middle; }
.social-material-files { display: grid; gap: 10px; padding: 12px; border: 1px solid var(--line); border-radius: 7px; background: var(--surface-2); }.social-material-files > header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }.social-material-files > input { display: none; }.social-material-files > small { color: var(--muted); }.social-material-file-list { display: grid; gap: 7px; }.social-material-file-list article { min-height: 36px; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 7px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); }.social-material-file-list a { min-width: 0; color: var(--primary-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.social-inline-row > label { display: grid; gap: 6px; min-width: 0; align-self: start; }
.social-inline-row { display: grid; gap: 8px; align-items: center; }.scope-row { grid-template-columns: 120px repeat(3, minmax(130px, 1fr)) 54px; }.material-row { grid-template-columns: 120px minmax(170px, 1fr) 110px 80px 54px; }.score-row { grid-template-columns: 120px 1fr 1fr 130px 54px; }.teacher-row { grid-template-columns: minmax(220px, 1fr) 130px 130px 54px; }
.social-detail-content { display: grid; gap: 16px; padding: 18px 20px; overflow: auto; }.social-detail-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1px; background: var(--line); border: 1px solid var(--line); }.social-detail-grid article { min-height: 64px; display: grid; align-content: center; gap: 5px; padding: 10px 13px; background: var(--surface); }.social-detail-grid span { color: var(--muted); font-size: 12px; }.social-detail-grid strong { font-size: 14px; overflow-wrap: anywhere; }.social-detail-block { display: grid; gap: 10px; }.social-detail-block p { margin: 0; padding: 13px; border: 1px solid var(--line); border-radius: 6px; line-height: 1.7; white-space: pre-wrap; }
.social-review-form { display: grid; gap: 16px; padding: 20px; }.social-review-form label { display: grid; gap: 7px; }.social-review-form textarea { border: 1px solid var(--line); border-radius: 6px; padding: 11px; resize: vertical; font: inherit; line-height: 1.6; }.social-review-form small { justify-self: end; color: var(--muted); }
.social-timeline { padding: 20px 24px; overflow: auto; }.social-timeline > article { position: relative; display: grid; grid-template-columns: 18px 1fr; gap: 11px; padding-bottom: 18px; }.social-timeline > article::before { content: ''; position: absolute; left: 8px; top: 17px; bottom: -2px; width: 1px; background: var(--line); }.social-timeline > article:last-child::before { display: none; }.social-timeline-dot { z-index: 1; width: 17px; height: 17px; border: 4px solid var(--primary-border); border-radius: 50%; background: var(--primary); box-sizing: border-box; }.social-timeline-main { display: grid; gap: 6px; }.social-timeline-main > header { display: flex; justify-content: space-between; gap: 12px; }.social-timeline-main time,.social-timeline-main > p { color: var(--muted); font-size: 12px; }.social-timeline-main > p { margin: 0; }.social-timeline-main blockquote { margin: 2px 0 0; padding: 9px 11px; border-left: 3px solid var(--primary-border); background: var(--surface-2); line-height: 1.55; }.social-review-branch { display: grid; grid-template-columns: 18px 1fr; gap: 7px; margin: 8px 0 0 15px; padding: 10px 12px; border: 1px solid var(--amber-border); border-radius: 6px; background: var(--amber-soft); }.social-review-branch > span { width: 8px; height: 8px; margin-top: 5px; border-radius: 50%; background: var(--amber); }.social-review-branch p { margin: 4px 0 0; color: var(--amber); }
.social-assignment-form,.social-student-assignment { display: grid; gap: 12px; padding: 18px 20px; overflow: auto; }.social-student-assignment > header { display: flex; align-items: center; justify-content: space-between; }.social-student-assignment > header small { color: var(--muted); }.social-score-input { display: flex; align-items: center; justify-content: space-between; gap: 18px; min-height: 40px; padding: 4px 0; border-top: 1px solid var(--line); }
.social-student-list, .social-practice-panel :deep(.enrollment-records) {
  flex: 1; min-width: 0; min-height: 68px; overflow: auto;
  display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr)); align-content: start; gap: 8px;
}
.social-student-card, .social-practice-panel :deep(.enrollment-records > article) { min-width: 0; padding: 8px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); overflow-wrap: anywhere; }
.social-student-card > header { display: flex; align-items: start; gap: 8px; }
.social-student-title { flex: 1; min-width: 0; display: grid; }
.social-student-card > header :deep(.el-tag), .social-student-card > header :deep(.row-action-trigger) { flex: none; }
.social-student-card small, .social-student-card dt { color: var(--muted); font-size: 12px; }
.social-student-card strong { font-size: 15px; }
.social-student-card dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 140px), 1fr)); gap: 4px 10px; margin: 8px 0 0; }
.social-student-card dl > div { display: flex; align-items: baseline; flex-wrap: wrap; column-gap: 6px; }
.social-student-card dd { margin: 0; font-size: 13px; }
.social-student-list > .el-empty, .social-practice-panel :deep(.enrollment-records > p) { grid-column: 1 / -1; }
.social-student-pagination, .social-practice-panel :deep(.project-enrollment > footer) {
  flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px;
  min-height: 32px; margin: 0; border-top: 1px solid var(--line); padding-top: 4px; color: var(--muted); font-size: 12px;
}
.social-student-pagination { justify-content: space-between; }
.social-practice-panel :deep(.project-enrollment) { flex: 1; min-height: 110px; display: flex; flex-direction: column; gap: 8px; }
.social-practice-panel :deep(.project-enrollment > footer) { justify-content: flex-end; }
.social-practice-panel :deep(.enrollment-records article p) { margin: 3px 0; font-size: 13px; }
.social-practice-panel :deep(.enrollment-records details .content) { display: block; padding: 0; overflow: visible; }
@media (max-width: 1100px) { .social-detail-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }.scope-row,.material-row,.score-row,.teacher-row { grid-template-columns: 1fr 1fr; }.social-inline-row > .el-button { justify-self: end; } }
</style>

<style>
.operation-mask:has(> .social-editor-dialog) { background: rgba(24, 33, 43, .18); backdrop-filter: none; }
.operation-dialog.social-editor-dialog {
  --social-project-accent: #165dff;
  --primary: var(--social-project-accent);
  --primary-ink: var(--social-project-accent);
  --el-color-primary: var(--social-project-accent);
  --control-height: 36px; width: min(1040px, 100%); height: min(840px, 100%); max-height: 100%;
  grid-template-rows: auto minmax(0, 1fr) auto;
}
:root[data-theme="dark"] .operation-dialog.social-editor-dialog { --primary-ink: #91b8ff; }
.social-editor-dialog > .social-editor-form {
  --control-height: 36px; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 16px; container-type: inline-size;
  min-width: 0; min-height: 0; padding: 16px 24px; overflow: auto; overscroll-behavior: contain;
  background: var(--surface-2);
}
.operation-dialog.social-editor-dialog.social-plan-dialog { width: min(840px, 100%); height: auto; max-height: min(840px, 100%); }
.operation-dialog.social-editor-dialog > footer { min-height: 56px; padding: 8px 24px; }
.social-editor-dialog > footer .project-footer-note { margin-right: auto; color: var(--muted); font-size: 12px; }
.social-editor-dialog > footer .el-button { min-height: 36px; }
.social-editor-dialog > footer .el-button--primary:not(.is-disabled) {
  --el-button-bg-color: var(--social-project-accent);
  --el-button-border-color: var(--social-project-accent);
  --el-button-text-color: #fff;
  --el-button-hover-bg-color: #0e42d2;
  --el-button-hover-border-color: #0e42d2;
  --el-button-hover-text-color: #fff;
}
.social-editor-dialog > footer .el-button--primary.is-plain:not(.is-disabled) {
  --el-button-bg-color: var(--surface);
  --el-button-text-color: var(--primary-ink);
}
@media (max-width: 700px) {
  .social-editor-dialog > .social-editor-form { padding: 12px; }
  .social-editor-dialog > footer .project-footer-note { display: none; }
}
</style>
