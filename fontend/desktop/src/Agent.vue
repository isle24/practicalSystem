<template>
  <main class="agent-shell" :class="{ 'awaiting-command': commandApproval }" :aria-busy="loading" @keydown.esc="dismissMenuOnEscape">
    <button v-if="sidebarOpen" type="button" class="sidebar-backdrop" tabindex="-1" aria-label="关闭侧栏" @click="toggleSidebar"></button>
    <aside v-show="sidebarOpen" id="agent-sidebar" class="navigation" aria-label="Agent 导航">
      <div class="sidebar-brand">
        <button type="button" class="brand" title="返回当前会话" @click="openSection('chat')">
          <SquareTerminal :size="23" :stroke-width="1.7" aria-hidden="true" />
          <strong>Agent</strong>
        </button>
        <button type="button" class="icon-button" title="收起侧栏" aria-label="收起侧栏" aria-controls="agent-sidebar" :aria-expanded="sidebarOpen" @click="toggleSidebar">
          <PanelLeftClose :size="17" aria-hidden="true" />
        </button>
      </div>
      <nav aria-label="工作区">
        <button type="button" :disabled="blocked" @click="newConversation">
          <SquarePen :size="17" aria-hidden="true" />新建会话
        </button>
        <button v-for="entry in mainNavigation" :key="entry.id" type="button"
          :class="{ selected: section === entry.id }" :aria-current="section === entry.id ? 'page' : undefined"
          @click="openSection(entry.id)">
          <component :is="entry.icon" :size="17" aria-hidden="true" />{{ entry.label }}
          <span v-if="entry.id === 'tasks' && missedItems" class="count">{{ missedItems }}</span>
        </button>
      </nav>
      <section class="conversation-sidebar" aria-label="会话列表">
        <h2 class="sidebar-heading" title="会话加密保存在本机">最近会话</h2>
        <label class="conversation-search">
          <Search :size="14" aria-hidden="true" />
          <input v-model="search" type="search" aria-label="搜索会话" placeholder="搜索会话" />
        </label>
        <div class="conversation-items">
          <button v-for="item in filteredConversations" :key="item.id" type="button"
            class="conversation-item" :class="{ active: section === 'chat' && item.id === workspace.active_conversation_id }"
            :aria-current="section === 'chat' && item.id === workspace.active_conversation_id ? 'page' : undefined"
            :title="(item.title || '新会话') + ' · ' + lastMessage(item)"
            :disabled="blocked && item.id !== workspace.active_conversation_id" @click="selectConversation(item)">
            <span>{{ item.title || '新会话' }}</span>
            <small>{{ formatTime(item.updated_at || item.created_at) }}</small>
          </button>
          <p v-if="!filteredConversations.length" class="list-empty">{{ search ? '未找到会话' : '暂无会话' }}</p>
        </div>
      </section>
      <footer class="navigation-footer">
        <button v-if="legacyStoragePending" type="button" :disabled="loading || pending || busy" @click="bootstrap('migrate')">授权从钥匙串迁移旧资料</button>
        <button v-else-if="!scope || localRefreshBlocked" type="button" :disabled="loading || pending" @click="bootstrap('retry')">重新加载</button>
        <div class="sidebar-account" data-agent-menu="settings">
          <button id="agent-menu-settings" type="button" class="account-trigger" aria-label="设置" :title="'设置 · ' + statusText"
            aria-controls="agent-settings" :aria-expanded="openMenu === 'settings'" @click="toggleMenu('settings')">
            <CircleUserRound :size="24" :stroke-width="1.5" aria-hidden="true" />
            <span><strong>设置</strong><small>{{ scope ? '学校 ' + scope.school_id + ' · 账号 ' + scope.account_id : statusText }}</small></span>
            <Settings2 :size="16" aria-hidden="true" />
          </button>
          <div v-if="openMenu === 'settings'" id="agent-settings" class="agent-popover menu-actions" role="group" aria-label="设置">
            <button v-for="entry in settingsNavigation" :key="entry.id" type="button"
              :aria-current="section === entry.id ? 'page' : undefined" @click="openSection(entry.id)">
              <component :is="entry.icon" :size="16" aria-hidden="true" />{{ entry.label }}
            </button>
            <button v-if="scope" type="button" :disabled="blocked || editorDialog?.open" @click="closeMenu(true); syncProfiles()">
              <RefreshCw :size="16" aria-hidden="true" />{{ syncing ? '同步中' : '同步配置' }}
            </button>
          </div>
        </div>
      </footer>
    </aside>

    <section class="main-panel" :class="{ 'chat-panel': section === 'chat', 'new-chat': section === 'chat' && emptyChat }">
      <div class="agent-panel-content">
      <header class="panel-heading">
        <div class="heading-title">
          <button v-if="!sidebarOpen" id="agent-show-sidebar" type="button" class="icon-button" title="展开侧栏" aria-label="展开侧栏"
            aria-controls="agent-sidebar" :aria-expanded="sidebarOpen" @click="toggleSidebar">
            <PanelLeftOpen :size="17" aria-hidden="true" />
          </button>
          <h1>{{ section === 'chat' ? activeConversation?.title || '新会话' : sectionLabel }}</h1>
        </div>
        <div v-if="section === 'chat'" class="header-actions">
          <button v-if="workspace.plugins.some(item => item.id === 'builtin-practical-system' && item.enabled)" type="button" class="connection-shortcut" :class="toolConnectionTone" :title="toolConnectionMessage"
            :aria-label="toolConnectionTitle + '，查看插件连接详情'" @click="openSection('plugins')">
            <span class="business-connection-dot" aria-hidden="true"></span>{{ toolConnectionTitle }}
          </button>
          <button id="agent-preview-toggle" type="button" class="file-preview-toggle" :disabled="!activeConversation || !scope || (commandApproval && !previewDocked)"
            :aria-expanded="filePreviewOpen" aria-controls="agent-file-preview" :aria-label="'已编辑文件，' + editedFiles.length + ' 个'"
            title="已编辑文件" @click="toggleFilePreview(!filePreviewOpen)">
            <PanelRightOpen :size="16" aria-hidden="true" /><span>已编辑文件</span><small v-if="editedFiles.length">{{ editedFiles.length }}</small>
          </button>
          <div class="conversation-actions" data-agent-menu="conversation">
            <button id="agent-menu-conversation" type="button" class="icon-button" title="会话操作" aria-label="会话操作"
              :disabled="blocked || !activeConversation" aria-controls="agent-conversation-actions"
              :aria-expanded="openMenu === 'conversation'" @click="toggleMenu('conversation')">
              <Ellipsis :size="18" aria-hidden="true" />
            </button>
            <div v-if="openMenu === 'conversation'" id="agent-conversation-actions" class="agent-popover menu-actions" role="group" aria-label="会话操作">
              <button type="button" @click="openEditor('conversation', activeConversation)"><Pencil :size="15" aria-hidden="true" />重命名</button>
              <button type="button" @click="confirmDelete('conversations', activeConversation)"><Trash2 :size="15" aria-hidden="true" />删除会话</button>
            </div>
          </div>
        </div>
        <button
          v-else-if="section === 'models'"
          type="button"
          class="primary"
          :disabled="blocked"
          @click="openEditor('profile')"
        >
          添加提供方
        </button>
        <button
          v-else-if="['memories', 'tasks', 'reminders'].includes(section)"
          type="button"
          class="primary"
          :disabled="blocked"
          @click="openEditor(section)"
        >
          {{
            section === 'memories'
              ? '添加记忆'
              : section === 'tasks'
                ? '创建任务'
                : '添加提醒'
          }}
        </button>
        <button type="button" class="icon-button" title="操作说明" aria-label="操作说明" :disabled="!menuGuide || Boolean(commandApproval)" @click="menuGuideDialog?.showModal()">
          <CircleHelp :size="17" aria-hidden="true" />
        </button>
      </header>
      <div class="feedback" aria-live="polite">
        <p v-if="error" class="notice error" role="alert">{{ error }}</p>
        <p v-if="cloudError" class="notice" role="status">
          云端同步暂不可用：{{ cloudError }} 本机配置仍可保存和使用。
        </p>
        <p v-if="notice" class="notice" role="status">{{ notice }}</p>
        <p v-if="pollError" class="notice" role="status">暂时无法读取任务进度，正在重试。{{ pollError }}</p>
      </div>

      <template v-if="section === 'chat'">
        <div
          ref="messageList"
          class="message-list"
          tabindex="0"
          aria-label="会话消息"
          @scroll.passive="trackPosition"
          @wheel.passive="pauseOnScrollUp"
          @keydown.up="followLatest = false"
          @keydown.page-up="followLatest = false"
          @keydown.home="followLatest = false"
        >
          <div
            v-if="emptyChat"
            class="empty-state"
          >
            <h2>想处理什么任务？</h2>
          </div>
          <article
            v-for="(message, index) in renderedHistory"
            :key="message.activity_run_id && message.run_status !== 'steered' ? message.activity_run_id : workspace.active_conversation_id + '-' + index"
            class="message"
            :class="message.role === 'subtasks' ? 'assistant' : message.role"
          >
            <h3 :class="{ 'sr-only': message.role === 'user' }">{{ message.role === 'user' ? '你' : 'Agent' }}</h3>
            <AgentSubtasks :tasks="message.subtasks" />
            <AgentActivity v-model:expanded="expandedActivities[message.activity_run_id || index]" :entries="message.activity"
              :origin="scope?.origin" :confirmable="message.live && commandApproval?.run_id === runId"
              @open-link="openMarkdownLink" @receipt="openActivityReceipt" @confirm="focusApproval" />
            <template v-if="message.role === 'assistant'">
              <div v-if="message.text" class="agent-markdown" :class="{ 'live-reply': message.live }"
                v-html="heldReply && message.activity_run_id === heldReply.id && message.run_status !== 'steered' ? heldReply.html : message.html"
                @click="openMarkdownLink" @auxclick="openMarkdownLink"></div>
            </template>
            <template v-else>
              <p v-if="message.role !== 'subtasks' || message.text !== message.subtasks?.at(-1)?.result">{{ message.text }}</p>
              <small v-if="message.computer" class="muted">操作电脑 · 仅限本轮</small>
              <small v-if="message.run_status" class="muted">{{ message.run_status === 'cancelled' ? '本轮已停止' : '本轮未完成' }}</small>
              <ul v-if="message.attachments?.length" class="message-files" aria-label="消息附件"><li v-for="(file, i) in message.attachments" :key="i">{{ file }}</li></ul>
              <ul v-if="message.resources?.length" class="message-files message-resources" aria-label="消息指定的技能和插件">
                <li v-for="item in message.resources" :key="item.id">
                  <component :is="item.type === 'skill' ? BookOpen : Puzzle" :size="13" aria-hidden="true" />{{ item.name }}
                </li>
              </ul>
            </template>
            <small v-if="message.role === 'assistant' && message.run_status" class="muted">
              {{ message.run_status === 'steered' ? '已转向' : message.run_status === 'cancelled' ? '已停止' : '生成中断' }}
            </small>
            <button v-if="message.role === 'assistant' && message.text && !message.live" type="button" class="copy-reply"
              :aria-label="copiedIndex === index ? '已复制' : '复制回复'" :title="copiedIndex === index ? '已复制' : '复制回复'" @click="copyReply(message.text, index)">
              <component :is="copiedIndex === index ? Check : Copy" :size="14" aria-hidden="true" />
            </button>
            <small v-if="message.usage?.total?.reports" class="message-usage">
              <span v-if="message.usage.input?.reports">输入 {{ tokenNumber.format(message.usage.input.tokens) }}</span>
              <span v-if="message.usage.output?.reports">输出 {{ tokenNumber.format(message.usage.output.tokens) }}</span>
              <span>合计 {{ tokenNumber.format(message.usage.total.tokens) }} Token{{ message.usage.total.reports < message.usage.calls ? '（部分）' : '' }}</span>
            </small>
            <template v-if="index === renderedHistory.length - 1 && ['failed', 'cancelled'].includes(message.run_status) && !busy && !prompt && !attachments.length && !selectedResourceIds.length">
              <button type="button" :disabled="blocked" @click="resumeInterrupted">继续回复</button>
              <button v-if="failedDraft?.conversation === workspace.active_conversation_id" type="button" :disabled="blocked" @click="restoreInterrupted">重新编辑</button>
            </template>
            <button v-if="index === renderedHistory.length - 1 && message.role === 'assistant' && !message.live && !message.run_status && renderedHistory[index - 1]?.work_mode === 'plan'" type="button" :disabled="blocked" @click="executePlan">按此计划执行</button>
          </article>
          <details v-if="currentGoal" class="agent-goal" open>
            <summary>目标进度 · {{ goalStates[currentGoal.status] }}</summary>
            <strong>{{ currentGoal.objective }}</strong>
            <ol v-if="currentGoal.steps?.length"><li v-for="(step, i) in currentGoal.steps" :key="i"><span>{{ stepStates[step.status] }}</span>{{ step.title }}</li></ol>
            <p v-if="currentGoal.note">{{ currentGoal.note }}</p>
          </details>
          <details v-if="operations.length" class="operation-receipts" open>
            <summary>操作回执（{{ operations.length }}）</summary>
            <p>本机记录最后已知状态；请在学校页面核对最新结果。浏览器需登录对应账号。</p>
            <p v-if="operationStorageError" role="alert">{{ operationStorageError }}</p>
            <div class="operation-receipt-list">
              <article v-for="item in operations" :key="item.operation_id">
                <strong>{{ item.label || item.capability_id }}</strong>
                <span>{{ operationStatus(item.state) }} · {{ formatTime(item.updated_at) }}</span>
                <small>{{ item.origin }} · 账号 ID：{{ item.account_id }}</small>
                <code>{{ item.operation_id }}</code>
                <template v-if="receiptUrl(item)">
                  <input :value="receiptUrl(item)" readonly aria-label="完整回执地址" />
                  <div class="operation-receipt-actions">
                    <button type="button" @click="openOperation(item)">查看回执</button>
                    <button type="button" @click="copyOperation(item)">复制地址</button>
                  </div>
                </template>
                <small v-else>请切换到此操作所属的学校账号后查阅回执。</small>
              </article>
            </div>
          </details>
        </div>
        <div v-if="!commandApproval" class="chat-bottom">
          <button v-if="!followLatest && !emptyChat" type="button" class="jump-to-latest" title="回到底部" aria-label="回到底部" @click="jumpToLatest">
            <ArrowDown :size="16" aria-hidden="true" />
          </button>
          <AgentMessageQueue :items="conversationQueue" :plugins="workspace.plugins" :steering="steering" :busy="busy"
            :disabled="pending || loading" :can-steer="steerOpen" :has-draft="Boolean(prompt || attachments.length || selectedResourceIds.length)"
            @next="sendNextQueued" @steer="steerQueued" @remove="removeQueued" @restore="item => removeQueued(item, true)" />
          <p v-if="busy && computerActive" class="composer-hint" role="status">正在操作所选窗口。可随时停止，排队消息不会继续操作电脑。</p>
          <p v-else-if="providerChanged || (!computerWindow && (folderName || attachments.length))" class="composer-hint">
            {{ providerChanged ? '发送时会把可见会话带给所选提供方。' : '附件和读取的工作区内容会发送给所选模型。' }}
          </p>
          <p v-if="heldReply" class="composer-hint" role="status">已保留选区，取消选择后显示最新正文。</p>
          <AgentProgress v-if="busy" :key="runId" :status="stopping ? '正在停止' : toolStatus" :info="generationInfo"
            :tokens="streamUsage?.completion_tokens" :school="source === 'school'" />
          <form class="composer" @submit.prevent="send()">
            <AgentAttachments :key="workspace.active_conversation_id" ref="attachmentPicker"
              v-model="attachments" :disabled="!scope || loading || pending" :pick="pickAttachments" @error="message => error = message" />
            <ul v-if="computerWindow" class="composer-resources" aria-label="本轮操作窗口">
              <li>
                <Monitor :size="14" aria-hidden="true" />
                <span :title="computerWindow.title">仅本轮 · {{ computerWindow.app }} · {{ computerWindow.title }}</span>
                <button type="button" :disabled="pending" aria-label="移除操作窗口" @click="computerWindow = null"><X :size="13" aria-hidden="true" /></button>
              </li>
            </ul>
            <ul v-if="selectedResources.length" class="composer-resources" aria-label="本条消息指定的技能和插件">
              <li v-for="item in selectedResources" :key="item.id">
                <component :is="item.type === 'skill' ? BookOpen : Puzzle" :size="14" aria-hidden="true" />
                <span :title="item.name">{{ item.name }}</span>
                <button type="button" :aria-label="'移除' + item.name" :disabled="loading || pending"
                  @click="selectedResourceIds = selectedResourceIds.filter(id => id !== item.id)">
                  <X :size="13" aria-hidden="true" />
                </button>
              </li>
            </ul>
            <label class="sr-only" for="agent-prompt">任务内容</label>
            <textarea
              id="agent-prompt"
              ref="promptInput"
              v-model="prompt"
              rows="2"
              maxlength="12000"
              :placeholder="busy ? '补充要求，Enter 加入队列' : computerWindow ? '描述要在所选窗口中完成的操作' : workMode === 'plan' ? '描述要制定的计划' : workMode === 'goal' ? (resumeGoal ? '补充信息，或直接继续当前目标' : '输入目标和完成条件') : '描述你想处理的任务'"
              :disabled="!scope || loading || pending"
              @keydown="handlePromptKeydown"
            ></textarea>
            <div v-if="dictationState !== 'idle' || dictationError" class="agent-dictation-status">
              <span v-if="dictationError" role="alert">{{ dictationError }}</span>
              <template v-else>
                <span role="status">{{ dictationLabels[dictationState] }}</span>
                <button type="button" @click="cancelDictation">取消</button>
              </template>
            </div>
            <div class="composer-toolbar">
              <div class="composer-left">
                <AgentComposerAdd v-model="selectedResourceIds" :plugins="workspace.plugins" :open="openMenu === 'add'"
                  :disabled="!scope || loading || pending" :attachment-help="attachmentPicker?.help"
                  :attachment-reason="attachmentReason" :plugin-reason="pluginReason"
                  :computer-reason="computerReason" :computer-selected="Boolean(computerWindow)" @computer="openComputer"
                  @toggle="toggleMenu('add')" @attach="chooseAttachment" @manage="openSection('plugins')" @delegate="draftDelegation" />
                <label class="composer-mode">
                  <span class="sr-only">工作模式</span>
                  <select v-model="workMode" :disabled="blocked">
                    <option value="chat">对话</option>
                    <option value="plan">计划模式</option>
                    <option value="goal">目标模式</option>
                  </select>
                  <ChevronDown :size="13" aria-hidden="true" />
                </label>
              </div>
              <div class="composer-right">
                <div class="composer-menu composer-model" data-agent-menu="model">
                  <button id="agent-composer-model" type="button" class="composer-control composer-model-trigger"
                    :disabled="blocked" :title="model || '选择模型'" :aria-label="'选择模型，' + (model || '尚未选择')"
                    :aria-expanded="openMenu === 'model'" aria-controls="composer-model-options"
                    @click="toggleMenu('model')">
                    <span>{{ model || '选择模型' }}</span>
                    <ChevronDown :size="14" aria-hidden="true" />
                  </button>
                  <div v-show="openMenu === 'model'" id="composer-model-options"
                    class="composer-popover composer-model-picker" role="group" aria-label="模型选择">
                    <label for="chat-provider">模型来源</label>
                    <select id="chat-provider" v-model="source" :disabled="blocked" @change="sourceChanged">
                      <option value="school" :disabled="!school.enabled">学校统一模型{{ school.enabled ? '' : '（未启用）' }}</option>
                      <option v-if="source !== 'school' && !enabledProfiles.some(item => item.id === source)" :value="source" disabled>
                        当前提供方（已停用或移除）
                      </option>
                      <option v-for="item in enabledProfiles" :key="item.id" :value="item.id">{{ item.name || '个人提供方' }}</option>
                    </select>
                    <label for="chat-model">当前模型</label>
                    <input id="chat-model" v-model="model" :list="source === 'school' ? undefined : 'chat-model-options'"
                      :readonly="source === 'school'" :disabled="blocked" placeholder="选择或输入模型"
                      @keydown.enter.prevent="closeMenu(true)" />
                    <datalist id="chat-model-options">
                      <option v-for="item in chatModels" :key="item.id" :value="item.id" />
                    </datalist>
                    <div class="composer-model-actions">
                      <button type="button" @click="openSection('models')">模型设置</button>
                      <button v-if="source !== 'school'" type="button" :disabled="blocked || listingChatModels" @click="loadChatModels">
                        {{ listingChatModels ? '获取中' : '获取模型' }}
                      </button>
                    </div>
                  </div>
                </div>
                <label v-if="reasoningLevels.length" class="composer-mode composer-effort" title="思考等级">
                  <span class="sr-only">思考等级</span>
                  <select :value="effectiveEffort" :disabled="blocked" @change="reasoningEffort = $event.target.value">
                    <option value="">模型默认</option>
                    <option v-for="level in reasoningLevels" :key="level" :value="level">{{ effortLabels[level] }}</option>
                  </select>
                  <ChevronDown :size="13" aria-hidden="true" />
                </label>
                <template v-if="busy && prompt.trim()">
                  <button type="submit" class="composer-control queue-submit" :disabled="!canSend">加入队列</button>
                  <button type="button" class="composer-control queue-steer" :disabled="!canSend || !steerOpen || !!selectedResourceIds.length"
                    :title="selectedResourceIds.length ? '指定的技能或插件将在下一轮加载' : steerOpen ? '立即将补充要求发给当前智能体' : '当前任务无法接收转向，可以加入队列'"
                    @click="queueDraft(true)">立即转向</button>
                </template>
                <button v-if="dictationModel" type="button" class="composer-control composer-microphone"
                  :class="{ recording: dictationState === 'recording' }"
                  :aria-label="dictationState === 'recording' ? '停止录音并转写' : '语音输入'"
                  :title="dictationState === 'recording' ? '停止录音并转写' : '语音输入'"
                  :disabled="loading || pending || ['requesting', 'transcribing'].includes(dictationState)"
                  @click="dictationState === 'recording' ? stopDictation() : startDictation(dictationModel)">
                  <Square v-if="dictationState === 'recording'" :size="14" fill="currentColor" aria-hidden="true" />
                  <Mic v-else :size="17" aria-hidden="true" />
                </button>
                <button
                  v-if="busy"
                  type="button"
                  class="composer-send composer-stop"
                  :aria-label="stopping ? '正在停止' : '停止'"
                  :title="stopping ? '正在停止' : '停止'"
                  :disabled="pending || !runId"
                  @click="stop"
                >
                  <Square :size="14" fill="currentColor" aria-hidden="true" />
                </button>
                <button v-else type="submit" class="primary composer-send" :disabled="!canSend" :aria-label="sendLabel" :title="sendLabel">
                  <ArrowUp :size="20" aria-hidden="true" />
                </button>
              </div>
            </div>
          </form>
          <div class="chat-footnote">
            <div class="run-controls">
              <div class="composer-menu" data-agent-menu="workspace">
                <button id="agent-composer-workspace" type="button" class="composer-control composer-workspace"
                  :disabled="blocked" :title="activeConversation?.project_root || '选择本机工作区'"
                  :aria-expanded="folderName ? openMenu === 'workspace' : undefined"
                  :aria-controls="folderName ? 'composer-workspace-options' : undefined"
                  @click="folderName ? toggleMenu('workspace') : chooseFolder(false)">
                  <Folder :size="15" aria-hidden="true" />
                  <span>{{ folderName || '选择工作区' }}</span>
                  <ChevronDown :size="12" aria-hidden="true" />
                </button>
                <div v-show="openMenu === 'workspace'" id="composer-workspace-options"
                  class="composer-popover composer-choice-list" role="group" aria-label="工作区">
                  <p class="composer-path">{{ activeConversation?.project_root }}</p>
                  <button type="button" @click="chooseFolder(false)">更换工作区</button>
                  <button type="button" @click="chooseFolder(true)">解除绑定</button>
                </div>
              </div>
              <div class="composer-menu" data-agent-menu="access">
                <button id="agent-composer-access" type="button" class="composer-control composer-access"
                  :class="{ 'full-access': selectedAccess.id === 'full' }"
                  :disabled="blocked" :aria-label="'运行权限，' + selectedAccess.label"
                  :aria-expanded="openMenu === 'access'" aria-controls="composer-access-options" @click="toggleMenu('access')">
                  <component :is="selectedAccess.icon" :size="15" aria-hidden="true" />
                  <span>{{ selectedAccess.label }}</span><ChevronDown :size="12" aria-hidden="true" />
                </button>
                <div v-show="openMenu === 'access'" id="composer-access-options" class="composer-popover composer-choice-list" role="group" aria-label="运行权限">
                  <p class="menu-label">{{ workMode === 'plan' ? '运行权限 · 计划模式仅可查看' : '运行权限' }}</p>
                  <button v-for="option in accessOptions" :key="option.id" type="button" :aria-pressed="selectedAccess.id === option.id"
                    :disabled="workMode === 'plan' && option.id !== 'read'" @click="chooseAccess(option.id)">
                    <component :is="option.icon" :size="16" aria-hidden="true" />
                    <span>{{ option.label }}<small>{{ option.description }}</small></span>
                    <Check v-if="selectedAccess.id === option.id" :size="15" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
            <AgentUsage :key="workspace.active_conversation_id" :turn="busy ? currentUsage : activeConversation?.last_usage"
              :totals="activeConversation?.usage_total" :running="busy" />
            <span v-if="prompt.length >= 11000" class="composer-limit">{{ prompt.length }} / 12000</span>
          </div>
        </div>
      </template>

      <div v-else class="page-content">
        <template v-if="section === 'models'">
          <p class="section-description">
            学校模型由管理员配置。个人提供方配置先加密保存在本机，点击“同步配置”后双向同步云端；模型请求由本机直连。会话和记忆不参与配置同步。
          </p>
          <section
            v-if="conflicts.length"
            class="sync-conflicts"
            aria-label="配置同步冲突"
          >
            <div class="item-heading">
              <h2>选择需要保留的配置</h2>
              <span class="muted">{{ conflicts.length }} 项冲突</span>
            </div>
            <p class="muted">
              两端配置均有变更，尚未覆盖。选择保留的一侧后再提交；未选择的冲突继续保留。
            </p>
            <article
              v-for="conflict in conflicts"
              :key="conflict.id"
              class="item-card"
            >
              <h3>{{ conflict.local?.name || conflict.cloud?.name || '个人提供方' }}</h3>
              <div class="conflict-columns">
                <div
                  v-for="side in conflictSides"
                  :key="side.id"
                  class="conflict-side"
                >
                  <label class="check-label">
                    <input
                      v-model="conflictChoices[conflict.id]"
                      type="radio"
                      :name="`conflict-${conflict.id}`"
                      :value="side.id"
                      :disabled="blocked"
                    />
                    保留{{ side.label }}
                  </label>
                  <dl v-if="conflict[side.id]" class="conflict-details">
                    <dt>名称</dt>
                    <dd>{{ conflict[side.id].name || '未命名' }}</dd>
                    <dt>地址</dt>
                    <dd>{{ conflict[side.id].endpoint || '未配置' }}</dd>
                    <dt>模型</dt>
                    <dd>{{ conflict[side.id].model || '未选择' }}</dd>
                    <dt>状态</dt>
                    <dd>{{ conflict[side.id].enabled ? '已启用' : '已停用' }}</dd>
                    <dt>密钥</dt>
                    <dd>{{ conflict[side.id].has_key ? '已保存，不回显' : '未保存' }}</dd>
                  </dl>
                  <span v-else class="muted">
                    此侧已删除，保留此侧会同步删除另一侧配置。
                  </span>
                </div>
              </div>
            </article>
            <div class="item-actions">
              <button
                type="button"
                :disabled="blocked || !selectedConflictCount"
                @click="syncProfiles(true)"
              >
                {{ syncing ? '同步中' : `同步已选 ${selectedConflictCount} 项` }}
              </button>
            </div>
          </section>
          <article class="item-card">
            <div class="item-heading">
              <div>
                <h2>学校统一模型</h2>
                <p>{{ school.model || '尚未配置' }}</p>
              </div>
              <span class="badge">
                {{ school.enabled ? '已启用' : '未启用' }}
              </span>
            </div>
          </article>
          <article v-for="item in profiles" :key="item.id" class="item-card">
            <div class="item-heading">
              <div>
                <h2>
                  {{ item.name || '个人模型' }}
                  <span v-if="item.id === 'legacy'" class="badge">
                    旧版兼容
                  </span>
                  <span v-if="item.pending_sync" class="badge">待同步</span>
                </h2>
                <p>{{ item.model || '未选择模型' }}</p>
              </div>
              <span class="badge">
                {{ item.enabled ? '已启用' : '已停用' }}
              </span>
            </div>
            <p class="endpoint">{{ item.endpoint }}</p>
            <div class="item-footer">
              <span class="muted">
                {{ item.has_key ? '密钥已在本机加密保存' : '未保存密钥' }}
              </span>
              <div class="item-actions">
                <button
                  type="button"
                  :disabled="blocked"
                  @click="probeProfile(item)"
                >
                  检查连接
                </button>
                <button
                  type="button"
                  :disabled="blocked"
                  @click="openEditor('profile', item)"
                >
                  {{ item.id === 'legacy' ? '复制为独立配置' : '编辑' }}
                </button>
                <button
                  v-if="item.id !== 'legacy'"
                  type="button"
                  :disabled="blocked"
                  @click="confirmDelete('profiles', item)"
                >
                  删除
                </button>
              </div>
            </div>
          </article>
          <p v-if="!profiles.length" class="list-empty">
            添加个人提供方后，可在聊天中选择不同的模型。
          </p>
        </template>

        <template v-if="section === 'plugins'">
          <section v-for="group in pluginGroups" :key="group.type" class="plugin-group" :aria-labelledby="'plugin-heading-' + group.type">
            <header class="plugin-heading">
              <h2 :id="'plugin-heading-' + group.type">{{ group.label }} <small v-if="scope && !loading">{{ group.items.length }}</small></h2>
              <button type="button" :disabled="blocked" @click="group.type === 'skill' ? importSkill() : openEditor('plugin')">
                <Plus :size="15" aria-hidden="true" />{{ group.type === 'skill' ? '导入 Skill' : '添加 MCP' }}
              </button>
            </header>
            <article v-for="item in group.items" :key="item.id" class="plugin-item">
              <div class="plugin-row">
                <div class="plugin-icon"><component :is="officeIcons[item.id] || group.icon" :size="20" aria-hidden="true" /></div>
                <div class="plugin-copy">
                  <h3>{{ item.name }} <span v-if="item.builtin" class="badge">内置</span></h3>
                  <p>{{ item.description || (item.transport === 'stdio' ? '本机 stdio' : item.url) }}</p>
                </div>
                <button type="button" class="plugin-switch" role="switch" :aria-checked="item.enabled" :disabled="blocked"
                  :aria-label="'启用' + item.name" @click="toggleItem('plugins', item, !item.enabled)">
                  <span aria-hidden="true"></span>
                </button>
              </div>
              <div class="plugin-controls">
                <small v-if="item.type === 'mcp' || item.resources?.length">{{ item.type === 'skill' ? item.resources.length + ' 项参考资源' : item.has_token ? '访问凭据已保存' : '外部工具服务' }}</small>
                <div class="item-actions">
                  <button v-if="item.type === 'mcp'" type="button" :disabled="blocked" @click="probeMcp(item)">连接并列出工具</button>
                  <button type="button" :disabled="blocked" @click="openEditor(item.type === 'skill' ? 'skill' : 'plugin', item)">{{ item.type === 'skill' ? '查看指令' : '编辑' }}</button>
                  <button v-if="!item.builtin" type="button" :disabled="blocked" @click="confirmDelete('plugins', item)">删除</button>
                </div>
              </div>
              <section v-if="item.id === 'builtin-practical-system'"
                class="business-connection"
                :class="toolConnectionTone"
                aria-label="业务工具连接"
                aria-live="polite"
              >
                <div class="business-connection-copy">
                  <strong><span class="business-connection-dot" aria-hidden="true"></span>{{ toolConnectionTitle }}</strong>
                  <p v-if="toolConnectionMessage && toolConnectionTone !== 'ready'">{{ toolConnectionMessage }}</p>
                  <p v-if="toolRetryAfter > 0" aria-live="off">请在 {{ toolRetryAfter }} 秒后重试。</p>
                  <p v-if="toolConnection?.action === 'review_result'">请先查看操作回执并核对实际结果。</p>
                  <details class="business-connection-details">
                    <summary>连接详情</summary>
                    <p v-if="toolConnectionMessage && toolConnectionTone === 'ready'">{{ toolConnectionMessage }}</p>
                    <dl>
                      <dt>连接阶段</dt><dd>{{ toolConnectionStage }}</dd>
                      <dt>错误码</dt><dd><code>{{ toolConnection?.error || '未记录' }}</code></dd>
                      <dt>HTTP 状态</dt><dd>{{ toolConnection?.http_status ?? '未记录' }}</dd>
                      <dt>已注册 school_capability</dt>
                      <dd>{{ toolRegistration?.school_capability === true ? '是' : toolRegistration?.school_capability === false ? '否' : '未知' }}</dd>
                      <dt>已注册工具数量</dt><dd>{{ toolRegistration?.tool_count ?? '未知' }}</dd>
                      <dt>已注册学校能力数量</dt><dd>{{ toolRegistration?.capability_count ?? '未知' }}</dd>
                      <dt>已加入模型请求的 school_capability</dt>
                      <dd>{{ toolDispatch?.school_capability === true ? '是' : toolDispatch?.school_capability === false ? '否' : '尚未构建请求或状态未知' }}</dd>
                      <dt>模型请求携带工具数量</dt><dd>{{ toolDispatch?.tool_count ?? '尚未构建请求或状态未知' }}</dd>
                    </dl>
                    <p>工具记录来自最近一轮模型任务。注册和加入请求不代表模型已接受或调用工具，也不代表业务执行成功。</p>
                  </details>
                </div>
                <button
                  v-if="toolActionLabel"
                  type="button"
                  :disabled="toolActionBlocked"
                  @click="handleToolConnectionAction"
                >
                  {{ toolActionPending ? '处理中…' : toolActionLabel }}
                </button>
              </section>
              <div v-if="mcpResults[item.id]" class="probe-results" role="status">
                <p>{{ mcpResults[item.id].message }}</p>
                <ul v-if="mcpResults[item.id].tools?.length">
                  <li v-for="tool in mcpResults[item.id].tools" :key="tool.name"><strong>{{ tool.name }}</strong><span>{{ tool.description }}</span></li>
                </ul>
              </div>
            </article>
            <p v-if="scope && !loading && !group.items.length" class="plugin-empty">{{ group.type === 'skill' ? '暂无已集成的 Skill' : '尚未添加 MCP 服务' }}</p>
          </section>
        </template>

        <template v-if="section === 'memories'">
          <p class="section-description">
            记忆保存在当前系统用户的本机工作区。启用后会随对话发送给所选模型。
          </p>
          <article
            v-for="item in workspace.memories"
            :key="item.id"
            class="item-card"
          >
            <div class="item-heading">
              <h2>{{ item.title }}</h2>
              <label class="check-label">
                <input
                  type="checkbox"
                  :checked="item.enabled"
                  :disabled="blocked"
                  @change="toggleItem('memories', item, $event.target.checked)"
                />
                启用
              </label>
            </div>
            <p class="preserve-text">{{ item.content }}</p>
            <div class="item-footer">
              <span class="muted">{{ formatTime(item.updated_at) }}</span>
              <div class="item-actions">
                <button
                  type="button"
                  :disabled="blocked"
                  @click="openEditor('memories', item)"
                >
                  编辑
                </button>
                <button
                  type="button"
                  :disabled="blocked"
                  @click="confirmDelete('memories', item)"
                >
                  删除
                </button>
              </div>
            </div>
          </article>
          <p v-if="!workspace.memories.length" class="list-empty">
            添加常用背景或偏好，供后续对话使用。
          </p>
        </template>

        <template v-if="section === 'tasks' || section === 'reminders'">
          <p class="section-description">
            仅在客户端已登录且解锁时运行。关闭、休眠或锁定期间的到期项目会记为错过，由你决定补跑或跳过。定时
            Agent 仅执行只读任务，不启用 MCP。
          </p>
          <article
            v-for="item in workspace[section]"
            :key="item.id"
            class="item-card"
          >
            <div class="item-heading">
              <div>
                <h2>{{ item.name }}</h2>
                <p>
                  {{
                    item.schedule === 'interval'
                      ? `每 ${item.interval_minutes} 分钟`
                      : '单次'
                  }}
                  · 下次 {{ formatTime(item.next_run_at) }}
                </p>
              </div>
              <label class="check-label">
                <input
                  type="checkbox"
                  :checked="item.enabled"
                  :disabled="blocked"
                  @change="toggleItem(section, item, $event.target.checked)"
                />
                启用
              </label>
            </div>
            <p class="preserve-text">{{ item.prompt || item.content }}</p>
            <div class="item-footer">
              <span class="muted">{{ scheduleStatus(item) }}</span>
              <div class="item-actions">
                <button
                  v-if="item.missed_count > 0 || item.last_status === 'missed'"
                  type="button"
                  :disabled="blocked"
                  @click="runScheduled(section, item)"
                >
                  补跑一次
                </button>
                <button
                  v-if="item.missed_count > 0 || item.last_status === 'missed'"
                  type="button"
                  :disabled="blocked"
                  @click="
                    workspaceEdit(
                      section,
                      'skip',
                      null,
                      item.id,
                      '已跳过错过项目。'
                    )
                  "
                >
                  跳过
                </button>
                <button
                  type="button"
                  :disabled="blocked"
                  @click="openEditor(section, item)"
                >
                  编辑
                </button>
                <button
                  type="button"
                  :disabled="blocked"
                  @click="confirmDelete(section, item)"
                >
                  删除
                </button>
              </div>
            </div>
          </article>
          <p v-if="!workspace[section].length" class="list-empty">
            {{
              section === 'tasks'
                ? '创建本机只读 Agent 定时任务。'
                : '创建只在本机提示的提醒。'
            }}
          </p>
        </template>

        <template v-if="section === 'status'">
          <p class="section-description">
            当前系统用户的本机工作区状态与最近运行记录。
          </p>
          <div class="status-grid">
            <article class="item-card">
              <h2>客户端</h2>
              <p>{{ statusText }}</p>
              <p v-if="scope" class="muted">{{ scope.origin }}</p>
            </article>
            <article class="item-card">
              <h2>存储范围</h2>
              <p>本机加密 · 学校与账号隔离</p>
              <p class="muted">
                {{ workspace.conversations.length }} 个会话 ·
                {{ workspace.memories.length }} 条记忆
              </p>
            </article>
          </div>
          <h2 class="list-title">最近事件</h2>
          <ol class="event-list">
            <li
              v-for="(event, index) in [...workspace.events].reverse()"
              :key="event.id || index"
            >
              <time>
                {{ formatTime(event.created_at || event.at || event.time) }}
              </time>
              <div>
                <strong>{{ event.name || event.type || '工作区事件' }}</strong>
                <span class="badge">{{ statusLabel(event.status) }}</span>
                <p>
                  {{
                    event.message ||
                    event.detail ||
                    event.error ||
                    event.content ||
                    ''
                  }}
                </p>
              </div>
            </li>
          </ol>
          <p v-if="!workspace.events.length" class="list-empty">
            暂无运行记录。
          </p>
        </template>
      </div>
      </div>
      <Teleport v-if="commandApproval" :to="editorDialog" :disabled="!approvalInEditor">
        <section class="agent-approval-card" :class="{ expanded: approvalExpanded, 'computer-approval': commandApproval.computer }" aria-labelledby="agent-confirmation-title">
          <header class="agent-approval-heading">
            <h2 id="agent-confirmation-title">{{ commandApproval.title }}</h2>
            <button type="button" :aria-expanded="approvalExpanded" aria-controls="agent-confirmation-details" @click="approvalExpanded = !approvalExpanded">
              {{ approvalExpanded ? '收起预览' : '展开预览' }}
            </button>
          </header>
          <div id="agent-confirmation-details" ref="approvalDetails" class="agent-approval-details" role="region" aria-label="操作详情" tabindex="0">
            <p>{{ commandApproval.scope.origin }} · 学校 {{ commandApproval.scope.school_id }} · 账号 {{ commandApproval.scope.account_id }}</p>
            <pre dir="auto">{{ commandApproval.description }}</pre>
            <AgentComputerPreview v-if="commandApproval.computer" :key="commandApproval.id" :frame="commandApproval.computer" />
          </div>
          <footer class="agent-approval-actions">
            <span v-if="approvalError" role="alert">{{ approvalError }}</span>
            <button type="button" :disabled="Boolean(decidingApproval)" @click="decideApproval($event, false)">{{ commandApproval.computer ? '拒绝并停止' : '拒绝' }}</button>
            <button type="button" class="primary" :disabled="Boolean(decidingApproval)" @click="decideApproval($event, true)">
              {{ commandApproval.computer ? commandApproval.computer.sending ? '发送这张截图' : '执行这一步' : '允许本次' }}
            </button>
          </footer>
        </section>
      </Teleport>
    </section>

    <AgentComputerPicker ref="computerPicker" :request="request" :disabled="Boolean(computerReason) || blocked || Boolean(commandApproval)"
      @select="selectComputer" />
    <AgentFilePreview v-if="section === 'chat' && activeConversation && filePreviewOpen"
      :key="activeConversation.id + ':' + (activeConversation.project_root || '')" :files="editedFiles"
      :read="readEditedFile" :docked="previewDocked" @close="toggleFilePreview(false)" @open-link="openMarkdownLink" />

    <dialog
      ref="editorDialog"
      class="editor-dialog"
      :aria-labelledby="approvalInEditor ? 'agent-confirmation-title' : 'editor-title'"
      @cancel="pending && $event.preventDefault()"
      @close="editorClosed"
    >
      <form v-show="!approvalInEditor" @submit.prevent="saveEditor">
        <header class="dialog-heading">
          <h2 id="editor-title">{{ editorTitle }}</h2>
          <button
            type="button"
            aria-label="关闭"
            :disabled="pending"
            @click="closeEditor"
          >
            关闭
          </button>
        </header>
        <div class="editor-body">
          <p v-if="editorError" class="notice error" role="alert">
            {{ editorError }}
          </p>
          <template v-if="editorType === 'profile'">
            <p class="muted">
              保存仅更新本机加密配置，点击“同步配置”后才上传或下载云端变更。
            </p>
            <label>
              <FormFieldLabel :required="true">提供方名称</FormFieldLabel>
              <input
                v-model="draft.name"
                required
                maxlength="80"
                autocomplete="off"
              />
            </label>
            <label>
              <FormFieldLabel :required="true" help="填写 HTTP/HTTPS 接口地址，启用前需完成接口配置">基础 URL</FormFieldLabel>
              <input
                v-model="draft.endpoint"
                type="url"
                required
                maxlength="500"
                placeholder="https://api.example.com/v1"
                autocomplete="off"
                spellcheck="false"
                @input="modelOptions = []"
              />
            </label>
            <p class="muted">
              兼容完整 /chat/completions 地址。HTTP 仅用于可信内网。
            </p>
            <p v-if="endpointChanged" class="inline-warning">
              地址已变更，需要重新输入密钥，避免将原密钥发送给其他主机。
            </p>
            <label>
              <FormFieldLabel :required="profileKeyRequired" :help="profileKeyHelp">API Key</FormFieldLabel>
              <span class="muted">
                {{
                  editingItem?.has_key
                    ? '已保存，地址不变时留空保留'
                    : '尚未保存'
                }}
              </span>
              <input
                v-model="draft.api_key"
                type="password"
                maxlength="2048"
                autocomplete="new-password"
                spellcheck="false"
                :disabled="draft.clear_key"
              />
            </label>
            <label v-if="editingItem?.has_key" class="check-label">
              <input v-model="draft.clear_key" type="checkbox" />
              清除已保存密钥
            </label>
            <label>
              <FormFieldLabel :required="true" help="启用前需配置可用模型，可获取列表或手动填写">默认模型</FormFieldLabel>
              <div class="input-action">
                <input
                  v-model="draft.model"
                  list="profile-model-options"
                  required
                  maxlength="120"
                  placeholder="选择或手动输入模型"
                  autocomplete="off"
                />
                <button
                  type="button"
                  :disabled="pending || modelLoading"
                  @click="loadEditorModels"
                >
                  {{ modelLoading ? '获取中' : '获取模型' }}
                </button>
              </div>
            </label>
            <datalist id="profile-model-options">
              <option
                v-for="item in modelOptions"
                :key="item.id"
                :value="item.id"
              />
            </datalist>
            <p class="muted">接口未实现模型列表时，可手动填写模型名称。</p>
            <label>
              <FormFieldLabel :required="false" help="兼容网关请按默认模型实际支持的思考参数选择">思考参数协议</FormFieldLabel>
              <select v-model="draft.reasoning_profile">
                <option value="">自动</option>
                <option value="openai">OpenAI Chat Completions</option>
                <option value="deepseek">DeepSeek 思考模式</option>
                <option value="qwen3.8">Qwen3.8（关闭、低、中、超高）</option>
              </select>
            </label>
            <label>
              <FormFieldLabel :required="false" help="填写同一接口支持的转写模型，仅用于本机语音输入">转写模型</FormFieldLabel>
              <input v-model="draft.transcription_model" maxlength="160" autocomplete="off" spellcheck="false"
                placeholder="如 gpt-transcribe" />
            </label>
            <label class="check-label">
              <input v-model="draft.enabled" type="checkbox" />
              启用提供方
            </label>
          </template>
          <template v-else-if="editorType === 'conversation'">
            <label>
              <FormFieldLabel :required="true">会话名称</FormFieldLabel>
              <input v-model="draft.title" required maxlength="120" />
            </label>
          </template>
          <template v-else-if="editorType === 'memories'">
            <label>
              <FormFieldLabel :required="true">标题</FormFieldLabel>
              <input v-model="draft.title" required maxlength="120" />
            </label>
            <label>
              <FormFieldLabel :required="true" help="保存并启用后用于后续会话">记忆内容</FormFieldLabel>
              <textarea
                v-model="draft.content"
                required
                rows="8"
                maxlength="12000"
              ></textarea>
            </label>
            <label class="check-label">
              <input v-model="draft.enabled" type="checkbox" />
              用于后续会话
            </label>
          </template>
          <template v-else-if="editorType === 'skill'">
            <p class="muted">
              {{
                editingItem?.description ||
                'Skill 指令只作为文本上下文，不执行包内脚本。'
              }}
            </p>
            <pre class="skill-content">{{ editingItem?.content }}</pre>
            <details
              v-for="resource in editingItem?.resources || []"
              :key="resource.path"
            >
              <summary>{{ resource.path }}</summary>
              <pre class="skill-content">{{ resource.content }}</pre>
            </details>
          </template>
          <template v-else-if="editorType === 'plugin'">
            <label>
              <FormFieldLabel :required="true">服务名称</FormFieldLabel>
              <input v-model="draft.name" required maxlength="80" />
            </label>
            <label>
              <FormFieldLabel :required="true">连接方式</FormFieldLabel>
              <select v-model="draft.transport">
                <option value="http">Streamable HTTP</option>
                <option value="stdio">本机 stdio</option>
              </select>
            </label>
            <template v-if="draft.transport === 'http'">
              <label>
                <FormFieldLabel :required="true" help="HTTP/HTTPS 地址，不含账号、密码、查询参数或片段">服务 URL</FormFieldLabel>
                <input
                  v-model="draft.url"
                  type="url"
                  required
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="https://example.com/mcp"
                />
              </label>
              <label>
                <FormFieldLabel :required="pluginTokenRequired" :help="pluginTokenRequired ? '服务地址已改变，请重新填写访问令牌' : '无需认证时可不填；已保存且地址不变时留空保留'">访问令牌</FormFieldLabel>
                <span v-if="editingItem?.has_token" class="muted">
                  已保存，留空保留
                </span>
                <input
                  v-model="draft.token"
                  type="password"
                  autocomplete="new-password"
                  spellcheck="false"
                />
              </label>
            </template>
            <template v-else>
              <label>
                <FormFieldLabel :required="true" help="填写可执行程序的绝对路径">可执行程序</FormFieldLabel>
                <input
                  v-model="draft.command"
                  required
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="/absolute/path/to/program"
                />
              </label>
              <label>
                <FormFieldLabel :required="false" help="留空表示无参数；最多 64 项，每项须为字符串">参数（JSON 字符串数组）</FormFieldLabel>
                <textarea
                  v-model="draft.args_text"
                  rows="3"
                  spellcheck="false"
                  placeholder='["--option", "value"]'
                ></textarea>
              </label>
              <label>
                <FormFieldLabel :required="false" help="值须为字符串；命令和参数不变时留空保留，填写 {} 清空">环境变量（JSON 对象）</FormFieldLabel>
                <textarea
                  v-model="draft.env_text"
                  rows="3"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder='{"NAME":"value"}'
                ></textarea>
              </label>
              <p class="muted">
                已保存的环境变量不回显，命令和参数不变时留空保留，填写 {}
                可清空。更改命令或参数后需重新填写。请勿在命令参数中填写凭据。保存并启用时，请在此处核对命令和参数，再选择是否允许。
              </p>
              <div class="command-preview">
                <strong>命令预览</strong>
                <code>{{ draft.command }} {{ draft.args_text }}</code>
              </div>
            </template>
            <label class="check-label">
              <input v-model="draft.enabled" type="checkbox" />
              启用服务
            </label>
          </template>
          <template
            v-else-if="editorType === 'tasks' || editorType === 'reminders'"
          >
            <label>
              <FormFieldLabel :required="true">名称</FormFieldLabel>
              <input v-model="draft.name" required maxlength="120" />
            </label>
            <label>
              <FormFieldLabel :required="true">{{ editorType === 'tasks' ? '只读任务内容' : '提醒内容' }}</FormFieldLabel>
              <textarea
                v-model="draft.content"
                required
                rows="5"
                maxlength="12000"
              ></textarea>
            </label>
            <template v-if="editorType === 'tasks'">
              <label>
                <FormFieldLabel :required="true" help="选择已启用的学校模型或个人提供方">模型来源</FormFieldLabel>
                <select
                  v-model="draft.source"
                  @change="draft.model = defaultModel(draft.source)"
                >
                  <option value="school" :disabled="!school.enabled">
                    学校统一模型
                  </option>
                  <option
                    v-for="item in enabledProfiles"
                    :key="item.id"
                    :value="item.id"
                  >
                    {{ item.name }}
                  </option>
                </select>
              </label>
              <label>
                <FormFieldLabel v-if="draft.source !== 'school'" :required="true">模型</FormFieldLabel><span v-else>模型（学校配置）</span>
                <input
                  v-model="draft.model"
                  required
                  :readonly="draft.source === 'school'"
                  maxlength="120"
                />
              </label>
            </template>
            <div class="form-grid">
              <label>
                <FormFieldLabel :required="true">计划</FormFieldLabel>
                <select v-model="draft.schedule">
                  <option value="once">单次</option>
                  <option value="interval">按间隔</option>
                </select>
              </label>
              <label v-if="draft.schedule === 'interval'">
                <FormFieldLabel :required="true" help="5-525600 的整数，最多 1 年">间隔（分钟）</FormFieldLabel>
                <input
                  v-model.number="draft.interval_minutes"
                  required
                  type="number"
                  min="5"
                  step="1"
                />
              </label>
            </div>
            <label>
              <FormFieldLabel :required="true" help="使用本机时区，必须晚于当前时间">{{ draft.schedule === 'interval' ? '首次运行时间' : '运行时间' }}</FormFieldLabel>
              <input
                v-model="draft.local_time"
                required
                type="datetime-local"
              />
            </label>
            <p class="muted">
              使用本机时区；间隔至少 5 分钟。客户端关闭、锁定或休眠时暂停执行。
            </p>
            <label class="check-label">
              <input v-model="draft.enabled" type="checkbox" />
              启用
            </label>
          </template>
        </div>
        <footer class="dialog-actions">
          <button type="button" :disabled="pending" @click="closeEditor">
            {{ editorType === 'skill' ? '关闭' : '取消' }}
          </button>
          <button
            v-if="editorType !== 'skill'"
            type="submit"
            class="primary"
            :disabled="pending || modelLoading"
          >
            {{
              pending ? '保存中' : editorType === 'profile' ? '保存到本机' : '保存'
            }}
          </button>
        </footer>
      </form>
    </dialog>
    <dialog
      ref="confirmDialog"
      class="confirm-dialog"
      aria-labelledby="confirm-title"
    >
      <h2 id="confirm-title">{{ confirmation.title }}</h2>
      <p>{{ confirmation.description }}</p>
      <div class="dialog-actions">
        <button type="button" autofocus @click="confirmDialog.close()">
          取消
        </button>
        <button type="button" class="primary" @click="executeConfirmation">
          确认
        </button>
      </div>
    </dialog>
    <dialog ref="menuGuideDialog" class="menu-guide-dialog" aria-labelledby="menu-guide-title">
      <template v-if="menuGuide">
        <header><h2 id="menu-guide-title">{{ menuGuide.title }}操作说明</h2><button type="button" autofocus @click="menuGuideDialog.close()">关闭</button></header>
        <p>{{ menuGuide.purpose }}</p>
        <h3>开始前</h3><ul><li v-for="(item, index) in menuGuide.prerequisites" :key="index">{{ item }}</li></ul>
        <h3>当前怎么操作</h3><ol><li v-for="(step, index) in menuGuide.steps" :key="index"><strong>{{ step.action }}</strong><p>完成标志：{{ step.expected }}</p><p>下一步：{{ step.next }}</p></li></ol>
        <h3>完成后做什么</h3><ul><li v-for="(item, index) in menuGuide.next" :key="index">{{ item }}</li></ul>
        <h3>遇到问题</h3><ul><li v-for="(item, index) in menuGuide.issues" :key="index">{{ item }}</li></ul>
      </template>
    </dialog>
  </main>
</template>

<script setup>
import { invoke } from '@tauri-apps/api/core';
import {
  Activity, ArrowDown, ArrowUp, Bell, BookOpen, Brain, Cable, Check, ChevronDown, CircleHelp,
  CircleUserRound, Clock3, Copy, Ellipsis, FileSpreadsheet, FileText, Folder, Mic, Monitor, PanelLeftClose, PanelLeftOpen, PanelRightOpen, Pencil,
  Plus, Presentation, Puzzle, RefreshCw, Search, Server, Settings2, Shield, ShieldCheck, ShieldOff,
  Square, SquarePen, SquareTerminal, Trash2, X
} from '@lucide/vue';
import AgentAttachments from './AgentAttachments.vue';
import AgentMessageQueue from './AgentMessageQueue.vue';
import AgentSubtasks from './AgentSubtasks.vue';
import AgentComposerAdd from './AgentComposerAdd.vue';
import AgentComputerPicker from './AgentComputerPicker.vue';
import AgentComputerPreview from './AgentComputerPreview.vue';
import AgentUsage from './AgentUsage.vue';
import AgentProgress from './AgentProgress.vue';
import AgentFilePreview from './AgentFilePreview.vue';
import AgentActivity from './AgentActivity.vue';
import { storedReply } from '../agent/reply.mjs';
import { usageWithProgress } from '../agent/run-progress.mjs';
import FormFieldLabel from '../../shared/components/FormFieldLabel.vue';
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch
} from 'vue';
import menuGuides from '../../shared/operation-guides.json';
import { renderAgentMarkdown, resolveAgentMarkdownUrl } from '../../shared/agentMarkdown';
import { useWindowAppearance } from './useWindowAppearance';
import { useAgentDictation } from './useAgentDictation';
const mainNavigation = [
  { id: 'plugins', label: '插件', icon: Puzzle },
  { id: 'tasks', label: '定时任务', icon: Clock3 },
  { id: 'reminders', label: '提醒', icon: Bell }
];
const settingsNavigation = [
  { id: 'models', label: '模型', icon: Server },
  { id: 'memories', label: '记忆', icon: Brain },
  { id: 'status', label: '运行状态', icon: Activity }
];
const accessOptions = [
  { id: 'read', label: '仅可查看', icon: ShieldCheck, description: '读取附件、工作区和已授权的学校数据。' },
  { id: 'confirm', label: '确认后修改', icon: Shield, description: '写入文件、修改学校数据或调用 MCP 前逐次确认。' },
  { id: 'full', label: '完全访问', icon: ShieldOff, description: '直接写入所选工作区、调用已启用的 MCP。学校写操作和操作电脑仍需确认。' }
];
const compactWindow = window.matchMedia('(max-width: 720px)');
const sidebarOpen = ref(!compactWindow.matches);
const emptyWorkspace = () => ({
  active_conversation_id: '',
  conversations: [],
  memories: [],
  plugins: [],
  tasks: [],
  reminders: [],
  events: []
});
const section = ref('chat'),
  scope = ref(null),
  profiles = ref([]),
  school = ref({ enabled: false, model: '' });
useWindowAppearance(scope);
const menuGuideDialog = ref(null);
const menuGuide = computed(() => menuGuides.find(item => item.key === `agent.${section.value}`));
const conflicts = ref([]),
  conflictChoices = reactive({}),
  syncing = ref(false),
  cloudError = ref('');
const conflictSides = [
  { id: 'local', label: '本机' },
  { id: 'cloud', label: '云端' }
];
const workspace = reactive(emptyWorkspace());
const officeIcons = { 'builtin-excel': FileSpreadsheet, 'builtin-word': FileText, 'builtin-ppt-master': Presentation };
const pluginGroups = computed(() => [
  { type: 'skill', label: 'Skills', icon: BookOpen, items: workspace.plugins.filter(item => item.type === 'skill') },
  { type: 'mcp', label: 'MCP 服务', icon: Cable, items: workspace.plugins.filter(item => item.type === 'mcp') }
]);
const workMode = ref('chat'), attachments = ref([]), liveUsage = ref(null), liveGoal = ref(null);
const streamUsage = ref(null), generationInfo = ref(null);
const currentUsage = computed(() => usageWithProgress(liveUsage.value, streamUsage.value, model.value));
const tokenNumber = new Intl.NumberFormat('zh-CN');
const accessMode = ref('confirm');
const openMenu = ref('');
const attachmentPicker = ref(null);
const computerPicker = ref(null), computerWindow = ref(null), computerActive = ref(false);
const selectedResourceIds = ref([]);
let sentDraft = null;
const failedDraft = ref(null);
const followLatest = ref(true);
const copiedIndex = ref(-1);
let copyTimer;
const queuedTurns = ref([]), steering = ref([]), steerOpen = ref(false);
let continueQueueFor = '';
const conversationQueue = computed(() => queuedTurns.value.filter(item =>
  item.conversation_id === workspace.active_conversation_id &&
  !steering.value.some(entry => entry.id === item.id && entry.status === 'applied')
));
const goalStates = { active: '进行中', paused: '已暂停', completed: '已完成', blocked: '需要处理' };
const stepStates = { pending: '待办', active: '进行中', done: '已完成' };
const history = ref([]),
  prompt = ref(''),
  source = ref('school'),
  model = ref(''),
  search = ref('');
const activeText = ref(''),
  runId = ref(''),
  pollError = ref(''),
  busy = ref(false),
  loading = ref(true),
  pending = ref(false),
  stopping = ref(false);
const savedHistory = computed(() => history.value.map(message => {
  if (message.role !== 'assistant') return message;
  const { text, thought } = storedReply(message.text, activeConversation.value?.model);
  let activity = message.activity_contains_reply ? withoutReply(message.activity, message.text) : message.activity;
  if (thought) activity = [...(activity || []), { id: 'previous-thought', kind: 'thinking', text: thought }];
  return { ...message, text, activity, html: renderAgentMarkdown(text, scope.value?.origin) };
}));
const heldReply = ref(null);
const activeMarkdown = computed(() => heldReply.value?.id === runId.value
  ? heldReply.value.html : renderAgentMarkdown(activeText.value, scope.value?.origin));
const liveSubtasks = ref([]);
const liveActivity = ref([]);
const expandedActivities = ref({});
const renderedHistory = computed(() => {
  if (!busy.value && !activeText.value) return savedHistory.value;
  const activity = withoutReply(liveActivity.value, activeText.value);
  if (!activeText.value && !activity.length && !liveSubtasks.value.length) return savedHistory.value;
  return [...savedHistory.value, {
    role: 'assistant', live: true, text: activeText.value, html: activeMarkdown.value,
    activity_run_id: runId.value, activity, subtasks: liveSubtasks.value
  }];
});
function withoutReply(entries = [], reply) {
  if (!reply || !entries.length) return entries;
  const lastTool = entries.findLastIndex(entry => entry.kind === 'tool');
  return entries.filter((entry, index) => index <= lastTool || entry.kind !== 'text');
}
const reasoningEffort = ref('');
const personalReasoning = ref(null);
const effortLabels = { none: '关闭思考', minimal: '极低思考', low: '低思考', medium: '中等思考', high: '高思考', xhigh: '超高思考', max: '最高思考' };
const dictationLabels = { requesting: '正在请求麦克风权限', recording: '正在录音', transcribing: '正在转写' };
const { state: dictationState, error: dictationError, start: startDictation, stop: stopDictation, cancel: cancelDictation } = useAgentDictation(request, transcript => {
  const addition = `${prompt.value && !/\s$/.test(prompt.value) ? '\n' : ''}${transcript}`;
  prompt.value = (prompt.value + addition).slice(0, 12000);
  nextTick(() => promptInput.value?.focus());
});
const error = ref(''),
  notice = ref(''),
  toolStatus = ref('');
const localRefreshBlocked = ref(false);
const legacyStoragePending = ref(false);
const toolConnection = ref(null),
  toolRegistration = ref(null),
  toolDispatch = ref(null),
  toolActionPending = ref(false),
  toolRetryAt = ref(0),
  clockNow = ref(Date.now());
const toolConnectionStates = {
  idle: '业务工具尚未连接', connecting: '正在连接业务工具', ready: '业务工具已连接',
  disabled: '业务工具未启用', no_capabilities: '当前账号无可用业务能力',
  authorization_required: '业务会话已失效', binding_required: '业务工具需要账号绑定',
  rate_limited: '业务工具连接暂受限', error: '业务工具连接失败', paused: '业务工具已暂停',
  task_expired: '业务任务已过期', task_budget_exhausted: '业务任务调用额度已用完'
};
const toolConnectionStage = computed(() => ({ policy: '学校工具配置', session: '学校授权', capabilities: '读取功能', task: '准备业务任务', call: '业务调用' })[toolConnection.value?.stage] || '未记录');
const toolConnectionTitle = computed(() => toolConnection.value
  ? toolConnection.value.auto_retry ? '业务工具等待重连' : `${toolConnectionStates[toolConnection.value.state]}${['ready', 'no_capabilities'].includes(toolConnection.value.state) ? ` · ${toolConnection.value.capability_count} 项能力` : ''}`
  : loading.value ? '正在读取业务工具状态' : '业务工具状态暂不可用');
const toolConnectionMessage = computed(() => {
  const connection = toolConnection.value;
  if (!connection) return loading.value ? '正在加载当前账号的学校授权功能。' : '尚未取得业务工具状态，请重新加载。';
  const message = connection.message || ({
    idle: '开始连接后可使用学校已授权的功能。',
    connecting: '正在加载当前账号的学校授权功能。',
    disabled: '请在插件中启用内置学校 Skill。',
    no_capabilities: '学校已连接，当前账号尚无可调用的业务能力。',
    authorization_required: '请核对当前登录账号后重新连接。',
    binding_required: '请完成当前账号绑定后重新连接。',
    rate_limited: '请等待后重试连接。', error: '未能加载学校业务工具，请重试连接。',
    paused: '请按当前提示恢复业务工具连接。',
    task_expired: '请明确确认后新建业务任务，再继续调用。',
    task_budget_exhausted: '当前业务任务已达到调用上限，请明确确认后新建业务任务。'
  })[connection.state] || '';
  return connection.action === 'authorize' && !connection.can_manage_cli
    ? `${message} 请联系学校管理员开放当前账号的 CLI 能力。` : message;
});
const toolConnectionTone = computed(() => toolConnection.value?.state === 'ready'
  ? 'ready' : toolConnection.value?.state === 'connecting' || toolConnection.value?.auto_retry ? 'connecting'
    : ['idle', 'disabled'].includes(toolConnection.value?.state) || !toolConnection.value ? '' : 'unavailable');
const toolRetryAfter = computed(() => Math.max(0, Math.ceil((toolRetryAt.value - clockNow.value) / 1000)));
const toolActionLabel = computed(() => {
  if (toolConnection.value?.action === 'authorize' && !toolConnection.value.can_manage_cli) return '';
  return ({ connect: '连接业务工具', retry: '重试连接', authorize: '打开 CLI 授权', login: '使用当前账号重新连接',
    binding: '打开绑定设置', new_task: '新建业务任务', review_result: '核对结果后继续' })[toolConnection.value?.action] || '';
});
const toolActionBlocked = computed(() => blocked.value || bootstrapping || editorDialog.value?.open
  || modelLoading.value || listingChatModels.value || toolConnection.value?.state === 'connecting' || toolRetryAfter.value > 0);
const editorDialog = ref(null),
  confirmDialog = ref(null),
  messageList = ref(null),
  promptInput = ref(null);
const editorType = ref(''),
  editingItem = ref(null),
  draft = reactive({}),
  editorError = ref(''),
  modelOptions = ref([]),
  modelLoading = ref(false),
  chatModels = ref([]),
  listingChatModels = ref(false);
const mcpResults = reactive({}),
  confirmation = reactive({ title: '', description: '', action: null });
const commandApproval = ref(null), approvalInEditor = ref(false), approvalDetails = ref(null);
const approvalExpanded = ref(false);
const decidingApproval = ref(''), approvalError = ref('');
let approvalRevision = 0;
let generation = 0,
  modelGeneration = 0,
  chatModelGeneration = 0,
  disposed = false,
  bootstrapping = false,
  polling = false,
  pollTimer,
  statusTimer,
  clockTimer;
let mutationRevision = 0;
let modelRound = null, streamRevision = null;
let toolMetadataRunId = '';
const channels = new Map(),
  promptDrafts = new Map();
function cancelChannel(name) {
  channels.delete(name);
}
watch(
  () => [draft.endpoint, draft.api_key],
  () => {
    modelGeneration++;
    modelLoading.value = false;
    modelOptions.value = [];
    cancelChannel('editor-models');
  }
);
const sectionLabel = computed(
  () => [...mainNavigation, ...settingsNavigation].find((item) => item.id === section.value)?.label || 'Agent'
);
const activeConversation = computed(() =>
  workspace.conversations.find(
    (item) => item.id === workspace.active_conversation_id
  )
);
const folderName = computed(() => activeConversation.value?.project_root?.split(/[\\/]/).filter(Boolean).at(-1) || activeConversation.value?.project_root || '');
const editedFiles = computed(() => activeConversation.value?.edited_files || []);
const previewWindow = window.matchMedia('(min-width: 1100px)');
const previewDocked = ref(previewWindow.matches);
const filePreviewChoice = ref(null);
const filePreviewOpen = computed(() => (previewDocked.value || !commandApproval.value)
  && (filePreviewChoice.value ?? (editedFiles.value.length > 0 && previewDocked.value)));
watch([() => workspace.active_conversation_id, () => activeConversation.value?.project_root], () => { filePreviewChoice.value = null; });
function fitFilePreview(event) {
  previewDocked.value = event.matches;
}
function toggleFilePreview(open) {
  closeMenu();
  filePreviewChoice.value = open;
  nextTick(() => document.getElementById(open ? 'agent-preview-close' : 'agent-preview-toggle')?.focus());
}
function readEditedFile(path, cursor) {
  return request('preview-file', { conversation_id: workspace.active_conversation_id, path, ...cursor }, 'file-preview');
}
const currentGoal = computed(() => {
  if (workMode.value !== 'goal') return null;
  const goal = (busy.value && liveGoal.value) || activeConversation.value?.goal;
  if (!busy.value && goal?.status === 'active') return { ...goal, status: 'paused', note: '上次运行已中断，可以继续剩余步骤。' };
  return goal;
});
const resumeGoal = computed(() => ['active', 'paused', 'blocked'].includes(currentGoal.value?.status));
const selectedAccess = computed(() => {
  const mode = workMode.value === 'plan' ? 'read' : accessMode.value;
  return accessOptions.find(option => option.id === mode);
});
const computerReason = computed(() => busy.value ? '当前任务结束后可选择窗口'
  : workMode.value !== 'chat' ? '请切换到对话模式' : accessMode.value === 'read' ? '仅可查看时无法操作电脑'
  : attachments.value.length || selectedResourceIds.value.length || attachmentPicker.value?.picking ? '请先移除附件、技能和插件' : '');
const pluginReason = computed(() => computerWindow.value ? '操作电脑时不调用插件' : workMode.value === 'plan' ? '计划模式无法调用 MCP 插件'
  : accessMode.value === 'read' ? '仅可查看时无法调用 MCP 插件' : '');
const attachmentReason = computed(() => computerWindow.value ? '操作电脑时不添加附件' : attachmentPicker.value?.picking ? '正在读取附件'
  : busy.value ? '当前任务结束后可添加附件' : attachments.value.length >= 4 ? '每条消息最多 4 个附件' : '');
const selectedResources = computed(() => workspace.plugins.filter(item =>
  selectedResourceIds.value.includes(item.id) && item.enabled &&
  (item.type === 'skill' || (item.type === 'mcp' && !pluginReason.value))
));
watch(selectedResources, items => {
  if (items.length !== selectedResourceIds.value.length) {
    selectedResourceIds.value = items.map(item => item.id);
    notice.value = '已移除当前不可用的技能或插件。';
  }
});
watch([workMode, accessMode, source, model, () => workspace.active_conversation_id], () => {
  computerWindow.value = null;
  computerPicker.value?.close();
});
const sendLabel = computed(() => computerWindow.value ? '预览窗口并发送' : resumeGoal.value ? '继续目标'
  : { chat: '发送', plan: '生成计划', goal: '开始目标' }[workMode.value]);
const operations = computed(() => (Array.isArray(activeConversation.value?.operations)
  ? activeConversation.value.operations : []).slice(-50).reverse());
const emptyChat = computed(() => !history.value.length && !busy.value && !activeText.value && !currentGoal.value && !operations.value.length && !conversationQueue.value.length);
const operationStorageError = ref('');

function receiptUrl(item) {
  if (!scope.value || item.origin !== scope.value.origin
    || item.school_id !== scope.value.school_id || item.account_id !== scope.value.account_id
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.operation_id || '')) return '';
  try {
    const url = new URL(item.receipt_url);
    if (url.protocol !== 'https:' || url.origin !== scope.value.origin || url.username || url.password
      || url.pathname !== '/pc/index.html' || url.hash || url.searchParams.size !== 1
      || url.searchParams.get('cli_operation') !== item.operation_id) return '';
    return url.href;
  } catch { return ''; }
}

function operationStatus(state) {
  return ({ preparing: '预览请求已准备', pending: '等待确认', approved: '已批准，等待执行',
    executing: '执行中，结果待核对', completed: '执行完成', failed: '执行失败', unknown: '结果待核对',
    denied: '已拒绝', cancelled: '已取消', expired: '已过期' })[state] || '状态待核对';
}

function applyOperationState(value) {
  operationStorageError.value = text(value?.operation_storage_error);
  const item = value?.operation;
  const conversation = workspace.conversations.find(entry => entry.id === value?.conversation_id);
  if (!item?.operation_id || !conversation) return;
  conversation.operations = [...(Array.isArray(conversation.operations) ? conversation.operations : [])
    .filter(entry => entry.operation_id !== item.operation_id), item].slice(-50);
}

async function openOperation(item) {
  if (!receiptUrl(item)) return;
  try { await request('open-operation', { operation_id: item.operation_id }); }
  catch (reason) { error.value = reason.message; }
}
function openActivityReceipt(id) {
  const operation = operations.value.find(item => item.operation_id === id);
  if (operation) return openOperation(operation);
}

function focusApproval() {
  approvalExpanded.value = true;
  nextTick(() => approvalDetails.value?.focus());
}

async function copyOperation(item) {
  const url = receiptUrl(item);
  if (!url) return;
  try { if (await request('copy-operation', { operation_id: item.operation_id })) notice.value = '回执地址已复制。'; }
  catch { notice.value = '未能访问剪贴板，请选择上方回执地址手动复制。'; }
}
async function copyReply(text, index) {
  try {
    if (await request('copy-reply', { text })) {
      copiedIndex.value = index;
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => { copiedIndex.value = -1; }, 1800);
    }
  } catch (reason) { error.value = reason.message; }
}
const filteredConversations = computed(() =>
  workspace.conversations
    .filter((item) =>
      (item.title || '新会话')
        .toLowerCase()
        .includes(search.value.toLowerCase())
    )
    .slice()
    .sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0))
);
const enabledProfiles = computed(() =>
  profiles.value.filter((item) => item.enabled)
);
const selectedProfile = computed(() => enabledProfiles.value.find(item => item.id === source.value));
const reasoningKey = computed(() => selectedProfile.value && model.value.trim()
  ? JSON.stringify([selectedProfile.value.id, selectedProfile.value.revision, model.value.trim()]) : '');
const reasoningLevels = computed(() => {
  const levels = source.value === 'school' ? school.value.reasoning_levels
    : personalReasoning.value?.key === reasoningKey.value ? personalReasoning.value.levels : [];
  return (levels || []).filter(level => Object.hasOwn(effortLabels, level));
});
const effectiveEffort = computed(() => reasoningLevels.value.includes(reasoningEffort.value) ? reasoningEffort.value : '');
const dictationModel = computed(() => {
  const config = source.value === 'school' ? school.value : selectedProfile.value;
  return config?.enabled && config.transcription_model && config.revision && workspace.active_conversation_id
    ? { mode: source.value === 'school' ? 'school' : 'personal', profile_id: config.id, revision: config.revision } : null;
});
watch(reasoningKey, (key, _, cleanup) => {
  if (!key) return;
  const [profileId, , modelId] = JSON.parse(key);
  const timer = setTimeout(async () => {
    try {
      const result = await request('model-capabilities', { profile_id: profileId, model: modelId }, 'model-capabilities');
      if (result && key === reasoningKey.value) personalReasoning.value = { key, levels: result.reasoning_levels };
    } catch { /* 未取得模型能力时使用模型默认值。 */ }
  }, 180);
  cleanup(() => { clearTimeout(timer); cancelChannel('model-capabilities'); });
});
watch(() => JSON.stringify([dictationModel.value, workspace.active_conversation_id, model.value]), () => {
  cancelDictation();
  dictationError.value = '';
});
const selectedConflictCount = computed(
  () =>
    conflicts.value.filter((item) =>
      ['local', 'cloud'].includes(conflictChoices[item.id])
    ).length
);
const missedItems = computed(
  () =>
    workspace.tasks.filter(
      (item) => item.missed_count > 0 || item.last_status === 'missed'
    ).length
);
const blocked = computed(
  () => !scope.value || loading.value || pending.value || busy.value
);
watch([blocked, loading, pending, section, commandApproval], () => closeMenu());
const canSend = computed(
  () =>
    scope.value && !loading.value && !pending.value && !commandApproval.value &&
    (busy.value ? runId.value && prompt.value.trim() && !attachments.value.length :
      (prompt.value.trim() || attachments.value.length || resumeGoal.value) &&
      model.value.trim() && (source.value === 'school'
      ? school.value.enabled
      : enabledProfiles.value.some((item) => item.id === source.value)))
);
const statusText = computed(() =>
  loading.value
    ? '正在加载'
    : syncing.value
      ? '正在同步配置'
      : busy.value
        ? '任务运行中'
        : scope.value
          ? '客户端已登录'
          : '等待登录解锁'
);
const providerChanged = computed(
  () =>
    history.value.length &&
    activeConversation.value &&
    (activeConversation.value.mode !==
      (source.value === 'school' ? 'school' : 'personal') ||
      (source.value !== 'school' &&
        activeConversation.value.profile_id !== source.value))
);
const endpointChanged = computed(
  () =>
    editorType.value === 'profile' &&
    editingItem.value?.has_key &&
    draft.endpoint?.trim() !== editingItem.value.endpoint
);
const profileKeyRequired = computed(() => Boolean(
  endpointChanged.value || (!draft.clear_key && (
    (draft.enabled && !editingItem.value?.has_key) ||
    (editingItem.value && draft.endpoint?.trim() !== editingItem.value.endpoint)
  ))
));
const profileKeyHelp = computed(() => {
  if (endpointChanged.value) return '地址已变更，请重新输入密钥；如已勾选清除，请先取消清除。';
  if (draft.clear_key) return '保存后清除已有密钥并停用提供方。';
  if (profileKeyRequired.value) return '启用前或修改已有接口地址后需填写密钥。';
  return editingItem.value?.has_key ? '密钥不回显，地址不变时留空保留。' : '停用时可暂不填写，启用前需补齐密钥。';
});
const pluginTokenRequired = computed(() => Boolean(editingItem.value?.url && editingItem.value.has_token && editingItem.value.url !== draft.url?.trim()));
const editorTitle = computed(
  () =>
    ({
      profile:
        editingItem.value?.id && editingItem.value.id !== 'legacy'
          ? '编辑提供方'
          : '添加提供方',
      conversation: '重命名会话',
      memories: editingItem.value ? '编辑记忆' : '添加记忆',
      plugin: editingItem.value ? '编辑 MCP 服务' : '添加 MCP 服务',
      skill: editingItem.value?.name || 'Skill 指令',
      tasks: editingItem.value ? '编辑定时任务' : '创建定时任务',
      reminders: editingItem.value ? '编辑提醒' : '添加提醒'
    })[editorType.value]
);
const text = (value) => (typeof value === 'string' ? value : '');
async function openMarkdownLink(event) {
  const link = event.target?.closest?.('a');
  if (!link || !event.currentTarget.contains(link)) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.type === 'auxclick' && event.button !== 1) return;
  const url = resolveAgentMarkdownUrl(link.getAttribute('href'), scope.value?.origin);
  if (!url) return;
  const version = generation;
  try {
    await request('open-external', { url });
  } catch (reason) {
    if (!disposed && version === generation) error.value = reason.message || '无法打开链接。';
  }
}
function readHistory(value) {
  return Array.isArray(value)
    ? value
        .filter(
          (item) =>
            ['user', 'assistant', 'subtasks'].includes(item?.role) &&
            typeof item.text === 'string'
        )
        .slice(-60)
    : [];
}
function defaultModel(id) {
  return id === 'school'
    ? school.value.model
    : profiles.value.find((item) => item.id === id)?.model || '';
}
function formatTime(value) {
  const n = Number(value);
  return n > 0
    ? new Date(n < 1e12 ? n * 1000 : n).toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      })
    : '暂无';
}
function lastMessage(item) {
  const messages = readHistory(item.history);
  return (
    messages.at(-1)?.text?.slice(0, 48) ||
    (item.model ? item.model : '等待开始')
  );
}
function statusLabel(status) {
  return (
    {
      pending: '等待运行',
      running: '运行中',
      done: '已完成',
      completed: '已完成',
      error: '失败',
      cancelled: '已停止',
      missed: '已错过',
      skipped: '已跳过'
    }[status] ||
    status ||
    '尚未运行'
  );
}
function scheduleStatus(item) {
  return `${statusLabel(item.last_status)}${item.last_run_at ? ` · 上次 ${formatTime(item.last_run_at)}` : ''}${item.missed_count > 0 ? ` · 错过 ${item.missed_count} 次` : ''}`;
}
function localDate(value) {
  const date = new Date(
    (Number(value) || Math.floor(Date.now() / 1000) + 600) * 1000
  );
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
function clearDraft() {
  for (const key of Object.keys(draft)) delete draft[key];
  modelOptions.value = [];
  modelGeneration++;
  cancelChannel('editor-models');
  editorError.value = '';
  editingItem.value = null;
}
function wipe() {
  heldReply.value = null;
  cancelDictation();
  dictationError.value = '';
  generation++;
  modelGeneration++;
  chatModelGeneration++;
  clearTimeout(pollTimer);
  approvalRevision++;
  commandApproval.value = null;
  approvalInEditor.value = false;
  decidingApproval.value = '';
  approvalError.value = '';
  channels.clear();
  promptDrafts.clear();
  computerWindow.value = null;
  computerActive.value = false;
  computerPicker.value?.close();
  scope.value = null;
  localRefreshBlocked.value = false;
  legacyStoragePending.value = false;
  profiles.value = [];
  resetConflicts();
  syncing.value = false;
  cloudError.value = '';
  school.value = { enabled: false, model: '' };
  Object.assign(workspace, emptyWorkspace());
  history.value = [];
  prompt.value = '';
  attachments.value = [];
  selectedResourceIds.value = [];
  workMode.value = 'chat';
  accessMode.value = 'confirm';
  reasoningEffort.value = '';
  personalReasoning.value = null;
  expandedActivities.value = {};
  closeMenu();
  liveUsage.value = null;
  resetStream();
  liveGoal.value = null;
  liveSubtasks.value = [];
  sentDraft = null;
  failedDraft.value = null;
  copiedIndex.value = -1;
  clearTimeout(copyTimer);
  queuedTurns.value = [];
  steering.value = [];
  steerOpen.value = false;
  continueQueueFor = '';
  activeText.value = '';
  runId.value = '';
  pollError.value = '';
  busy.value = false;
  pending.value = false;
  loading.value = false;
  toolStatus.value = '';
  toolConnection.value = null;
  toolRegistration.value = null;
  toolDispatch.value = null;
  toolMetadataRunId = '';
  toolActionPending.value = false;
  toolRetryAt.value = 0;
  operationStorageError.value = '';
  source.value = 'school';
  model.value = '';
  chatModels.value = [];
  for (const key of Object.keys(mcpResults)) delete mcpResults[key];
  editorDialog.value?.close();
  confirmDialog.value?.close();
  clearDraft();
  notice.value = '';
}
async function request(action, payload = {}, channel = '') {
  const version = generation;
  const ticket = Symbol();
  if (channel) channels.set(channel, ticket);
  const stale = () => disposed || version !== generation || (channel && channels.get(channel) !== ticket);
  try {
    const result = await invoke('agent_request', { input: { ...payload, action } });
    if (stale()) return null;
    if (!result || typeof result !== 'object') throw new Error('客户端返回的数据无效。');
    return result;
  } catch (reason) {
    if (stale()) return null;
    const [status, message] = Array.isArray(reason) ? reason : [0, reason?.message || reason];
    if ([401, 403, 423].includes(status)) {
      wipe();
      error.value = status === 423 ? '客户端已锁定，请解锁后重试。'
        : text(message) || '登录已失效，请重新登录。';
      return null;
    }
    throw new Error(status === 408 && action === 'sync'
      ? '同步超时，本机配置仍已保存，请重新点击“同步配置”。'
      : text(message) || '无法连接客户端。');
  } finally {
    if (channel && channels.get(channel) === ticket) channels.delete(channel);
  }
}

async function refreshApproval() {
  const revision = ++approvalRevision;
  try {
    const result = await request('pending-confirmation');
    if (!result || revision !== approvalRevision || disposed) return;
    const next = result.confirmation;
    const changed = next?.id !== commandApproval.value?.id;
    commandApproval.value = next;
    approvalInEditor.value = Boolean(next && editorDialog.value?.open);
    if (!changed) return;
    approvalExpanded.value = Boolean(next?.computer);
    decidingApproval.value = '';
    approvalError.value = '';
    if (next) {
      menuGuideDialog.value?.close();
      confirmDialog.value?.close();
      if (next.run_id && !approvalInEditor.value) openSection('chat');
      await nextTick();
      if (commandApproval.value?.id === next.id && approvalDetails.value) {
        approvalDetails.value.scrollTop = 0;
        approvalDetails.value.focus({ preventScroll: true });
      }
    }
  } catch (reason) {
    if (revision === approvalRevision && !disposed) error.value = reason.message;
  }
}

async function decideApproval(event, allowed) {
  const item = commandApproval.value;
  if (!event.isTrusted || !item || decidingApproval.value) return;
  decidingApproval.value = item.id;
  approvalError.value = '';
  try {
    await request('decide-confirmation', { id: item.id, allowed });
    await refreshApproval();
  } catch (reason) {
    if (commandApproval.value?.id === item.id) approvalError.value = reason.message;
    await refreshApproval();
  } finally {
    if (decidingApproval.value === item.id) decidingApproval.value = '';
  }
}

function applyWorkspace(value, select = false) {
  const data = value?.workspace || value;
  if (!data || !Array.isArray(data.conversations)) return false;
  const previousSource = source.value,
    previousModel = model.value;
  const previousId = workspace.active_conversation_id;
  const nextId = text(data.active_conversation_id);
  const transitioned = nextId !== previousId;
  if (transitioned && previousId) {
    promptDrafts.set(previousId, { prompt: prompt.value, files: attachments.value, resourceIds: selectedResourceIds.value, mode: workMode.value, access: accessMode.value, effort: reasoningEffort.value });
  }
  Object.assign(workspace, {
    active_conversation_id: nextId,
    ...Object.fromEntries(
      [
        'conversations',
        'memories',
        'plugins',
        'tasks',
        'reminders',
        'events'
      ].map((key) => [key, Array.isArray(data[key]) ? data[key] : []])
    )
  });
  const retainedIds = new Set(workspace.conversations.map((item) => item.id));
  for (const id of promptDrafts.keys()) {
    if (!retainedIds.has(id)) promptDrafts.delete(id);
  }
  if (transitioned) {
    heldReply.value = null;
    followLatest.value = true;
    copiedIndex.value = -1;
    failedDraft.value = null;
    continueQueueFor = '';
    steering.value = [];
    closeMenu();
    prompt.value = promptDrafts.get(nextId)?.prompt || '';
    attachments.value = promptDrafts.get(nextId)?.files || [];
    selectedResourceIds.value = promptDrafts.get(nextId)?.resourceIds || [];
    const access = promptDrafts.get(nextId)?.access ?? activeConversation.value?.access_mode;
    accessMode.value = accessOptions.some(option => option.id === access) ? access : 'confirm';
    liveUsage.value = null;
    resetStream();
    liveGoal.value = null;
    liveSubtasks.value = [];
    expandedActivities.value = {};
  }
  if (select || transitioned) {
    history.value = readHistory(activeConversation.value?.history);
    if (activeConversation.value) {
      workMode.value = (transitioned && promptDrafts.get(nextId)?.mode) || activeConversation.value.work_mode || 'chat';
      reasoningEffort.value = promptDrafts.get(nextId)?.effort ?? activeConversation.value.reasoning_effort ?? '';
      source.value =
        activeConversation.value.mode === 'personal'
          ? activeConversation.value.profile_id || 'legacy'
          : 'school';
      model.value =
        source.value === 'school'
          ? school.value.model
          : activeConversation.value.model || defaultModel(source.value);
    }
    activeText.value = '';
    chatModels.value = [];
    chatModelGeneration++;
    listingChatModels.value = false;
    cancelChannel('chat-models');
  }
  reconcileSource(previousSource, previousModel);
  if (transitioned) scrollMessages();
  return true;
}
function sourceAvailable(id) {
  return id === 'school'
    ? school.value.enabled
    : enabledProfiles.value.some((item) => item.id === id);
}
function reconcileSource(fallbackSource = '', fallbackModel = '') {
  if (!sourceAvailable(source.value)) {
    if (sourceAvailable(fallbackSource)) {
      source.value = fallbackSource;
      model.value = fallbackModel || defaultModel(fallbackSource);
    } else {
      source.value = school.value.enabled
        ? 'school'
        : enabledProfiles.value[0]?.id || 'school';
      model.value = defaultModel(source.value);
    }
  }
  if (source.value === 'school' || !model.value)
    model.value = defaultModel(source.value);
}
function resetConflicts() {
  conflicts.value = [];
  for (const id of Object.keys(conflictChoices)) delete conflictChoices[id];
}
function applyProfiles(value) {
  if (!Array.isArray(value)) throw new Error('本机提供方配置数据无效。');
  const previousSource = source.value,
    previousDefault = defaultModel(previousSource);
  profiles.value = value;
  reconcileSource();
  if (source.value === previousSource && model.value === previousDefault) {
    model.value = defaultModel(source.value);
  }
  if (
    previousSource !== source.value ||
    previousDefault !== defaultModel(source.value)
  ) {
    chatModels.value = [];
    chatModelGeneration++;
    listingChatModels.value = false;
    cancelChannel('chat-models');
  }
}
function applySchool(value) {
  if (!value || typeof value !== 'object') return;
  school.value = { enabled: value.enabled === true, model: text(value.model), revision: text(value.revision),
    reasoning_levels: Array.isArray(value.reasoning_levels) ? value.reasoning_levels : [], transcription_model: text(value.transcription_model) };
  if (source.value === 'school') model.value = school.value.model;
}
function applyToolConnection(value) {
  const connection = value?.tool_connection || value?.run?.tool_connection;
  if (!connection || typeof connection !== 'object' || !Object.hasOwn(toolConnectionStates, connection.state)) return;
  toolConnection.value = {
    state: connection.state,
    stage: text(connection.stage),
    error: typeof connection.error === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(connection.error) ? connection.error : '',
    http_status: Number.isInteger(connection.http_status) && connection.http_status >= 100 && connection.http_status <= 599 ? connection.http_status : null,
    message: text(connection.message).slice(0, 2048),
    capability_count: Number.isInteger(connection.capability_count) && connection.capability_count >= 0 ? connection.capability_count : 0,
    action: text(connection.action),
    auto_retry: connection.auto_retry === true,
    can_manage_cli: connection.can_manage_cli === true
  };
  const retryAfter = Number(connection.retry_after);
  clockNow.value = Date.now();
  toolRetryAt.value = Number.isFinite(retryAfter) && retryAfter > 0 ? clockNow.value + retryAfter * 1000 : 0;
}
function applyToolMetadata(value, id) {
  computerActive.value = (value?.run || value)?.computer_active === true;
  if (id && id !== toolMetadataRunId) {
    toolMetadataRunId = id;
    toolRegistration.value = null;
    toolDispatch.value = null;
  }
  const registration = value?.tool_registration || value?.run?.tool_registration;
  const dispatch = value?.tool_dispatch || value?.run?.tool_dispatch;
  if (registration && typeof registration === 'object') {
    toolRegistration.value = {
      school_capability: typeof registration.school_capability === 'boolean' ? registration.school_capability : null,
      capability_count: Number.isInteger(registration.capability_count) && registration.capability_count >= 0 ? registration.capability_count : null,
      tool_count: Array.isArray(registration.tool_names) ? registration.tool_names.length : null
    };
  }
  if (dispatch && typeof dispatch === 'object') {
    toolDispatch.value = {
      school_capability: typeof dispatch.school_capability === 'boolean' ? dispatch.school_capability : null,
      tool_count: Number.isInteger(dispatch.tool_count) && dispatch.tool_count >= 0 ? dispatch.tool_count : null
    };
  }
}
async function syncProfiles(resolveConflicts = false) {
  if (blocked.value || editorDialog.value?.open) return;
  const resolutions = resolveConflicts
    ? conflicts.value
        .filter((item) => ['local', 'cloud'].includes(conflictChoices[item.id]))
        .map((item) => ({
          id: item.id,
          choice: conflictChoices[item.id],
          local_revision: item.local_revision,
          cloud_revision: item.cloud_revision
        }))
    : [];
  if (resolveConflicts && !resolutions.length) return;
  mutationRevision++;
  pending.value = true;
  syncing.value = true;
  error.value = '';
  notice.value = '';
  try {
    const value = await request(
      'sync',
      resolutions.length ? { resolutions } : {}
    );
    if (!value) return;
    applySchool(value.school);
    applyProfiles(value.profiles);
    resetConflicts();
    conflicts.value = Array.isArray(value.conflicts) ? value.conflicts : [];
    cloudError.value = text(value.cloud_error);
    notice.value = text(value.sync_summary) || '配置同步已结束。';
    if (conflicts.value.length) section.value = 'models';
  } catch (reason) {
    error.value = reason.message;
  } finally {
    syncing.value = false;
    pending.value = false;
  }
}
function applyBootstrap(value) {
  if (!value.scope || typeof value.scope !== 'object')
    throw new Error('当前学校与账号信息不可用。');
  const changed =
    scope.value && JSON.stringify(scope.value) !== JSON.stringify(value.scope);
  if (changed) {
    wipe();
    error.value = '';
  }
  scope.value = value.scope;
  legacyStoragePending.value = value.legacy_storage_pending === true;
  localRefreshBlocked.value = Boolean(value.memory_error);
  applyToolConnection(value);
  applySchool(value.school);
  cloudError.value = text(value.cloud_error);
  let nextProfiles = Array.isArray(value.profiles)
    ? value.profiles
    : legacyStoragePending.value ? [] : profiles.value;
  if (
    !nextProfiles.length &&
    (value.personal?.endpoint || value.personal?.has_key)
  )
    nextProfiles = [
      { ...value.personal, id: 'legacy', name: '旧版个人配置' }
    ];
  const firstLoad = !workspace.active_conversation_id;
  applyProfiles(nextProfiles);
  applyWorkspace(value.workspace, firstLoad || changed);
  const incoming = readHistory(value.history);
  const historyChanged = JSON.stringify(history.value) !== JSON.stringify(incoming);
  if (historyChanged) history.value = incoming;
  if (
    !model.value &&
    !activeConversation.value?.model &&
    !history.value.length
  ) {
    source.value = school.value.enabled
      ? 'school'
      : enabledProfiles.value[0]?.id || 'school';
    model.value = defaultModel(source.value);
  }
  if (source.value === 'school') model.value = school.value.model;
  const run = value.run;
  if (Array.isArray(value.queued_turns)) queuedTurns.value = value.queued_turns;
  steering.value = run?.steering || [];
  steerOpen.value = run?.steer_open === true;
  liveSubtasks.value = run?.subtasks || [];
  if (run?.status === 'running') applyStream(run);
  else resetStream();
  liveUsage.value = run?.usage || null;
  liveGoal.value = run?.goal || null;
  applyOperationState(run || value);
  busy.value = run ? run.status === 'running' : value.busy === true;
  runId.value = text(run?.run_id || value.run_id);
  if (!busy.value) pollError.value = '';
  applyToolMetadata(value, runId.value);
  toolStatus.value = text(
    run?.tools_status ||
      run?.tool_status ||
      value.tools_status ||
      value.tool_status
  );
  activeText.value = run?.status === 'running' ? text(run.text) : '';
  if (value.memory_error) error.value = text(value.memory_error);
  else if (run?.status === 'error')
    error.value = text(run.error) || '任务执行失败。';
  if (busy.value && runId.value) schedulePoll();
  if (firstLoad || changed || historyChanged || busy.value) scrollMessages();
}
async function refreshWorkspace(select = false) {
  const value = await request('workspace');
  if (value && !applyWorkspace(value, select))
    throw new Error('工作区数据无效。');
}
async function bootstrap(reason = '') {
  const manual = reason === 'retry' || reason === 'migrate';
  if (
    disposed ||
    (localRefreshBlocked.value && !manual) ||
    bootstrapping ||
    pending.value ||
    modelLoading.value ||
    listingChatModels.value
  )
    return;
  bootstrapping = true;
  loading.value = true;
  error.value = '';
  try {
    const value = await request(reason === 'migrate' ? 'migrate-legacy-storage' : 'bootstrap');
    if (value) {
      applyBootstrap(value);
      if (!localRefreshBlocked.value && !value.workspace && !busy.value)
        await refreshWorkspace(!workspace.active_conversation_id);
    }
  } catch (reason) {
    localRefreshBlocked.value = true;
    error.value = reason.message;
  } finally {
    loading.value = false;
    bootstrapping = false;
  }
}
async function perform(
  action,
  payload,
  success,
  { select = false, refresh = false } = {}
) {
  if (blocked.value) return null;
  const version = generation;
  mutationRevision++;
  pending.value = true;
  error.value = '';
  notice.value = '';
  try {
    const result = await request(action, payload);
    if (!result) return null;
    applyToolConnection(result);
    if (refresh && !applyWorkspace(result, select))
      await refreshWorkspace(select);
    if (disposed || version !== generation) return null;
    if (success) notice.value = success;
    return result;
  } catch (reason) {
    if (version === generation) error.value = reason.message;
    return null;
  } finally {
    if (version === generation) pending.value = false;
  }
}
async function workspaceEdit(
  target,
  operation,
  item,
  id,
  success,
  select = false
) {
  return perform(
    'workspace-edit',
    {
      section: target,
      operation,
      ...(item ? { item } : {}),
      ...(id ? { id } : {})
    },
    success,
    { refresh: true, select }
  );
}
async function newConversation() {
  const previousSource = source.value,
    previousModel = model.value;
  const value = await workspaceEdit(
    'conversations',
    'save',
    {
      title: '新会话',
      mode: source.value === 'school' ? 'school' : 'personal',
      profile_id: source.value === 'school' ? '' : source.value,
      model: model.value
    },
    null,
    '已创建会话。',
    true
  );
  if (value) {
    source.value = previousSource;
    model.value =
      previousSource === 'school' ? school.value.model : previousModel;
    openSection('chat');
    prompt.value = '';
    await nextTick();
    promptInput.value?.focus();
  }
}
async function selectConversation(item) {
  if (item.id === workspace.active_conversation_id) {
    openSection('chat');
    return;
  }
  const value = await workspaceEdit(
    'conversations',
    'select',
    null,
    item.id,
    '',
    true
  );
  if (value) openSection('chat');
}
function sourceChanged() {
  model.value = defaultModel(source.value);
  reasoningEffort.value = '';
  chatModels.value = [];
  chatModelGeneration++;
  listingChatModels.value = false;
  cancelChannel('chat-models');
}
async function loadChatModels() {
  if (blocked.value || source.value === 'school') return;
  const version = ++chatModelGeneration,
    selected = source.value;
  listingChatModels.value = true;
  error.value = '';
  try {
    const value = await request(
      'models',
      { profile_id: selected },
      'chat-models'
    );
    if (value && version === chatModelGeneration && selected === source.value) {
      chatModels.value = (value.models || []).filter(
        (item) => typeof item.id === 'string'
      );
      notice.value =
        value.message ||
        (chatModels.value.length
          ? `已获取 ${chatModels.value.length} 个模型。`
          : '未返回模型列表，可手动输入。');
    }
  } catch (reason) {
    if (version === chatModelGeneration)
      error.value = `${reason.message} 可手动输入模型。`;
  } finally {
    if (version === chatModelGeneration) listingChatModels.value = false;
  }
}
function openEditor(type, item = null) {
  if (blocked.value) return;
  clearDraft();
  editorType.value = type;
  editingItem.value = item;
  const common = { enabled: item?.enabled ?? true };
  if (type === 'profile')
    Object.assign(draft, common, {
      name: item?.name || '',
      endpoint: item?.endpoint || '',
      model: item?.model || '',
      reasoning_profile: item?.reasoning_profile || '',
      transcription_model: item?.transcription_model || '',
      api_key: '',
      clear_key: false
    });
  else if (type === 'memories' || type === 'conversation')
    Object.assign(draft, common, {
      title: item?.title || '',
      content: item?.content || ''
    });
  else if (type === 'plugin')
    Object.assign(draft, common, {
      name: item?.name || '',
      transport: item?.transport || 'http',
      url: item?.url || '',
      token: '',
      command: item?.command || '',
      args_text: JSON.stringify(item?.args || []),
      env_text: ''
    });
  else if (['tasks', 'reminders'].includes(type))
    Object.assign(draft, common, {
      name: item?.name || '',
      content: item?.prompt || item?.content || '',
      source: item
        ? item.mode === 'personal'
          ? item.profile_id || 'legacy'
          : 'school'
        : source.value,
      model:
        item?.mode === 'school' || (!item && source.value === 'school')
          ? school.value.model
          : item?.model || defaultModel(source.value),
      schedule: item?.schedule || 'once',
      interval_minutes: item?.interval_minutes || 5,
      local_time: localDate(item?.next_run_at)
    });
  editorDialog.value?.showModal();
  nextTick(() =>
    editorDialog.value?.querySelector('input, textarea, select')?.focus()
  );
}
function closeEditor() {
  if (!pending.value) editorDialog.value?.close();
}
function editorClosed() {
  clearDraft();
  modelLoading.value = false;
}
function profilePayload() {
  if (endpointChanged.value && !draft.api_key?.trim())
    throw new Error('修改接口地址后必须重新输入 API Key。');
  return {
    id: editingItem.value?.id || '',
    ...(editingItem.value?.revision
      ? { revision: editingItem.value.revision }
      : {}),
    name: draft.name.trim(),
    enabled: draft.enabled,
    endpoint: draft.endpoint.trim(),
    model: draft.model.trim(),
    reasoning_profile: draft.reasoning_profile,
    transcription_model: draft.transcription_model.trim(),
    api_key: draft.api_key || '',
    clear_key: draft.clear_key === true
  };
}
async function loadEditorModels() {
  if (pending.value || modelLoading.value) return;
  const version = ++modelGeneration,
    endpoint = draft.endpoint?.trim(),
    key = draft.api_key;
  modelLoading.value = true;
  editorError.value = '';
  try {
    if (!endpoint) throw new Error('请先填写基础 URL。');
    if (endpointChanged.value && !key?.trim())
      throw new Error('接口地址已更改，请先重新输入 API Key。');
    const value = await request(
      'models',
      {
        ...(editingItem.value?.id ? { profile_id: editingItem.value.id } : {}),
        endpoint,
        api_key: key || ''
      },
      'editor-models'
    );
    if (
      value &&
      version === modelGeneration &&
      endpoint === draft.endpoint?.trim() &&
      key === draft.api_key
    ) {
      modelOptions.value = (value.models || []).filter(
        (item) => typeof item.id === 'string'
      );
      if (!modelOptions.value.length)
        editorError.value =
          value.message || '未返回模型列表，请手动填写模型名称。';
    }
  } catch (reason) {
    if (version === modelGeneration)
      editorError.value = `${reason.message} 可手动填写模型名称。`;
  } finally {
    if (version === modelGeneration) modelLoading.value = false;
  }
}
async function saveEditor() {
  if (pending.value || busy.value || loading.value) return;
  editorError.value = '';
  const type = editorType.value,
    item = editingItem.value;
  let payload;
  try {
    if (type === 'profile') payload = profilePayload();
    else if (type === 'conversation')
      payload = { id: item.id, title: draft.title.trim() };
    else if (type === 'memories')
      payload = {
        ...(item ? { id: item.id } : {}),
        title: draft.title.trim(),
        content: draft.content.trim(),
        enabled: draft.enabled
      };
    else if (type === 'plugin') {
      payload = {
        ...(item ? { id: item.id } : {}),
        type: 'mcp',
        name: draft.name.trim(),
        enabled: draft.enabled,
        transport: draft.transport
      };
      if (draft.transport === 'http') {
        if (
          item?.url &&
          item.url !== draft.url.trim() &&
          item.has_token &&
          !draft.token.trim()
        )
          throw new Error('修改服务地址后请重新输入访问令牌。');
        payload.url = draft.url.trim();
        if (draft.token) payload.token = draft.token;
      } else {
        const args = JSON.parse(draft.args_text || '[]');
        if (!Array.isArray(args) || args.some((arg) => typeof arg !== 'string'))
          throw new Error('参数必须是 JSON 字符串数组。');
        payload.command = draft.command.trim();
        payload.args = args;
        if (draft.env_text.trim()) {
          const env = JSON.parse(draft.env_text);
          if (
            !env ||
            Array.isArray(env) ||
            typeof env !== 'object' ||
            Object.values(env).some((value) => typeof value !== 'string')
          )
            throw new Error('环境变量必须是字符串值的 JSON 对象。');
          payload.env = env;
        }
      }
    } else if (['tasks', 'reminders'].includes(type)) {
      const timestamp = Math.floor(new Date(draft.local_time).getTime() / 1000);
      if (!Number.isFinite(timestamp))
        throw new Error('请选择有效的运行时间。');
      if (timestamp <= Date.now() / 1000)
        throw new Error('运行时间必须晚于当前时间。');
      if (
        draft.schedule === 'interval' &&
        (!Number.isInteger(draft.interval_minutes) ||
          draft.interval_minutes < 5)
      )
        throw new Error('运行间隔至少为 5 分钟。');
      payload = {
        ...(item ? { id: item.id } : {}),
        name: draft.name.trim(),
        enabled: draft.enabled,
        schedule: draft.schedule,
        next_run_at: timestamp,
        interval_minutes:
          draft.schedule === 'interval' ? draft.interval_minutes : 0,
        ...(type === 'tasks'
          ? {
              prompt: draft.content.trim(),
              mode: draft.source === 'school' ? 'school' : 'personal',
              profile_id: draft.source === 'school' ? '' : draft.source,
              model: draft.model.trim()
            }
          : { content: draft.content.trim() })
      };
    } else return;
  } catch (reason) {
    editorError.value =
      reason instanceof SyntaxError
        ? 'JSON 格式无效，请检查参数与环境变量。'
        : reason.message;
    return;
  }
  mutationRevision++;
  pending.value = true;
  error.value = '';
  notice.value = '';
  try {
    const value = await request(
      type === 'profile' ? 'save' : 'workspace-edit',
      type === 'profile'
        ? payload
        : {
            section:
              type === 'plugin'
                ? 'plugins'
                : type === 'conversation'
                  ? 'conversations'
                  : type,
            operation: 'save',
            item: payload
          }
    );
    if (!value) return;
    if (type === 'profile') {
      applyProfiles(value.profiles);
      resetConflicts();
    } else if (!applyWorkspace(value)) await refreshWorkspace();
    if (type === 'plugin' && item) delete mcpResults[item.id];
    notice.value = type === 'profile'
      ? '已加密保存到本机，待手动同步云端。'
      : '已保存。';
    editorDialog.value?.close();
    clearDraft();
  } catch (reason) {
    editorError.value = reason.message;
  } finally {
    draft.api_key = '';
    draft.token = '';
    draft.env_text = '';
    pending.value = false;
  }
}
function confirmDelete(target, item) {
  if (blocked.value) return;
  Object.assign(confirmation, {
    title: target === 'conversations' ? '删除会话' : '删除项目',
    description: `确认删除“${item.name || item.title || '此项目'}”？${target === 'conversations' ? '会话文本与上下文将从当前工作区移除。' : target === 'profiles' ? '先从本机移除，点击“同步配置”后再同步云端删除。' : '此操作无法撤销。'}`,
    action: async () => {
      const value =
        target === 'profiles'
          ? await perform(
              'delete-profile',
              { id: item.id, revision: item.revision },
              '提供方已从本机删除，待手动同步云端。'
            )
          : await workspaceEdit(
              target,
              'delete',
              null,
              item.id,
              '已删除。',
              target === 'conversations'
            );
      if (value && target === 'profiles') {
        applyProfiles(value.profiles);
        resetConflicts();
      }
    }
  });
  confirmDialog.value?.showModal();
}
function executeConfirmation() {
  const action = confirmation.action;
  confirmDialog.value?.close();
  confirmation.action = null;
  action?.();
}
async function toggleItem(target, item, enabled) {
  const value = await workspaceEdit(
    target,
    'save',
    item.builtin ? { id: item.id, enabled } : { ...item, enabled },
    null,
    enabled ? '已启用。' : '已停用。'
  );
  if (value && item.builtin) await refreshStatus();
  else if (!value) await refreshWorkspace().catch(() => {});
}
async function importSkill() {
  await perform('import-skill', {}, 'Skill 已导入。', { refresh: true });
}
function openSection(id) {
  const returning = section.value !== id;
  section.value = id;
  closeMenu();
  if (compactWindow.matches) sidebarOpen.value = false;
  if (id === 'chat' && returning) jumpToLatest();
}
function toggleSidebar() {
  sidebarOpen.value = !sidebarOpen.value;
  closeMenu();
  nextTick(() => document.querySelector(sidebarOpen.value ? '.sidebar-brand .icon-button' : '#agent-show-sidebar')?.focus());
}
function fitSidebar() {
  sidebarOpen.value = !compactWindow.matches;
  closeMenu();
}
function closeMenu(returnFocus = false) {
  const menu = openMenu.value;
  if (!menu) return;
  openMenu.value = '';
  if (returnFocus) document.querySelector(`[data-agent-menu="${menu}"] > button`)?.focus();
}
function toggleMenu(menu) {
  openMenu.value = openMenu.value === menu ? '' : menu;
}
function dismissMenu(event) {
  if (!openMenu.value) return;
  const menu = event.target instanceof Element ? event.target.closest('[data-agent-menu]') : null;
  if (menu?.dataset.agentMenu !== openMenu.value) closeMenu();
}
function dismissMenuOnEscape(event) {
  if (!openMenu.value) {
    if (compactWindow.matches && sidebarOpen.value && !event.target.closest('dialog')) toggleSidebar();
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  closeMenu(true);
}
function chooseAccess(access) {
  if (workMode.value !== 'plan') accessMode.value = access;
  closeMenu(true);
}
function chooseFolder(clear) {
  closeMenu();
  return perform(clear ? 'clear-folder' : 'pick-folder', { conversation_id: workspace.active_conversation_id }, '', { refresh: true });
}
function pickAttachments() {
  return perform('pick-attachments', {
    conversation_id: workspace.active_conversation_id,
    retained_ids: attachments.value.map(file => file.attachment_id).filter(Boolean)
  }, '');
}
function chooseAttachment() {
  closeMenu(true);
  attachmentPicker.value?.choose();
}
function openComputer() {
  closeMenu(true);
  if (!computerReason.value && !blocked.value) computerPicker.value?.open();
}
function selectComputer(item) {
  computerWindow.value = item;
  nextTick(() => promptInput.value?.focus());
}
function draftDelegation() {
  closeMenu();
  const instruction = '请委派一个只读子智能体，独立分析下列问题并说明依据。\n';
  if (!prompt.value.startsWith(instruction)) {
    if (prompt.value.length + instruction.length > promptInput.value.maxLength) {
      error.value = '草稿已接近字数上限，请缩短后再添加委派要求。';
    } else {
      prompt.value = instruction + prompt.value;
    }
  }
  nextTick(() => promptInput.value?.focus());
}
function executePlan() {
  if (workMode.value === 'plan' && accessMode.value === 'full') accessMode.value = 'confirm';
  workMode.value = 'goal';
  prompt.value = ['按上一条计划执行。', prompt.value.trim()].filter(Boolean).join('\n');
  return send(true);
}
async function probeProfile(item) {
  const value = await perform('probe', { profile_id: item.id }, '');
  if (value) {
    if (value.ok === false) error.value = value.message || '连接失败。';
    else notice.value = value.message || '连接正常。';
  }
}
async function probeMcp(item) {
  delete mcpResults[item.id];
  const value = await perform('probe-mcp', { id: item.id }, '');
  if (value)
    mcpResults[item.id] = {
      message:
        value.message || `已连接，返回 ${(value.tools || []).length} 个工具。`,
      tools: value.tools || []
    };
}
async function runScheduled(target, item) {
  const value = await workspaceEdit(
    target,
    'run',
    null,
    item.id,
    '已提交补跑。'
  );
  if (value) await bootstrap();
}
async function directQueuedToRun(item, id) {
  const value = await request('steer', { run_id: id, conversation_id: item.conversation_id, id: item.id });
  if (value && busy.value && id === runId.value) {
    if (!steering.value.some(entry => entry.id === item.id)) steering.value = [...steering.value, { id: item.id, status: 'pending' }];
    schedulePoll(0);
  }
}
async function queueDraft(redirect = false) {
  if (!busy.value || !canSend.value || (redirect && (!steerOpen.value || selectedResourceIds.value.length))) return;
  const version = generation, id = runId.value;
  const item = { conversation_id: workspace.active_conversation_id, id: crypto.randomUUID(), prompt: prompt.value.trim(), resource_ids: [...selectedResourceIds.value] };
  mutationRevision++;
  pending.value = true;
  error.value = '';
  try {
    const value = await request('queue-message', { ...item, run_id: id });
    if (!value) return;
    queuedTurns.value = value.queued_turns;
    prompt.value = '';
    selectedResourceIds.value = [];
    if (redirect && busy.value) await directQueuedToRun(item, id);
  } catch (reason) {
    if (version === generation) error.value = reason.message;
  } finally {
    if (version === generation) {
      pending.value = false;
      resumeQueueIfReady();
      nextTick(() => promptInput.value?.focus());
    }
  }
}
async function steerQueued(item) {
  if (pending.value || !busy.value || !steerOpen.value) return;
  const version = generation;
  pending.value = true;
  error.value = '';
  try { await directQueuedToRun(item, runId.value); }
  catch (reason) { if (version === generation) error.value = reason.message; }
  finally { if (version === generation) { pending.value = false; resumeQueueIfReady(); } }
}
async function removeQueued(item, restore = false) {
  if (pending.value) return;
  const version = generation;
  mutationRevision++;
  pending.value = true;
  try {
    const value = await request('remove-queued', { id: item.id, conversation_id: item.conversation_id });
    if (!value) return;
    queuedTurns.value = value.queued_turns;
    if (restore) {
      computerWindow.value = null;
      prompt.value = item.prompt;
      selectedResourceIds.value = (item.resource_ids || []).filter(id => workspace.plugins.some(plugin => plugin.id === id && plugin.enabled));
      if (selectedResourceIds.value.length < (item.resource_ids?.length || 0)) notice.value = '部分技能或插件已停用，请重新选择本条消息的资源。';
      nextTick(() => promptInput.value?.focus());
    }
  } catch (reason) { if (version === generation) error.value = reason.message; }
  finally { if (version === generation) { pending.value = false; resumeQueueIfReady(); } }
}
function resumeQueueIfReady() {
  if (!continueQueueFor || busy.value || pending.value || loading.value || disposed) return;
  const same = workspace.active_conversation_id === continueQueueFor;
  continueQueueFor = '';
  if (same) sendNextQueued();
}
function sendNextQueued() {
  const next = conversationQueue.value[0];
  if (next && !blocked.value) return send(false, next);
}
function resumeInterrupted() {
  if (!computerWindow.value && history.value.findLast(message => message.role === 'user')?.computer)
    notice.value = '如需继续操作电脑，请先核对已执行的步骤，再点击加号重新选择窗口。';
  prompt.value = '请接着上一次未完成的内容继续，已执行的操作先核对结果。';
  promptInput.value?.focus();
}
function restoreInterrupted() {
  computerWindow.value = null;
  prompt.value = failedDraft.value.prompt;
  attachments.value = failedDraft.value.files;
  selectedResourceIds.value = failedDraft.value.resourceIds;
  promptInput.value?.focus();
}
async function send(newGoal = false, queued = null) {
  if (busy.value) return queueDraft();
  if (queued ? blocked.value : !canSend.value) return;
  const version = generation;
  const content = queued ? queued.prompt : prompt.value.trim();
  const files = queued ? [] : attachments.value.slice();
  const resourceIds = queued ? queued.resource_ids ?? [] : [...selectedResourceIds.value];
  const resume = newGoal !== true && resumeGoal.value;
  if (!queued) followLatest.value = true;
  mutationRevision++;
  if (source.value === 'school') model.value = school.value.model;
  pending.value = true;
  error.value = '';
  notice.value = '';
  activeText.value = '';
  try {
    const value = queued ? await request('start-queued', { id: queued.id, conversation_id: queued.conversation_id }) : await request('start', {
      mode: source.value === 'school' ? 'school' : 'personal',
      ...(source.value !== 'school' ? { profile_id: source.value } : {}),
      model: model.value.trim(),
      reasoning_effort: effectiveEffort.value,
      work_mode: workMode.value,
      access_mode: accessMode.value,
      resume_goal: resume,
      attachments: files,
      resource_ids: resourceIds,
      ...(computerWindow.value ? { computer_window: computerWindow.value.target } : {}),
      conversation_id: workspace.active_conversation_id || undefined,
      prompt: content
    });
    if (!value) return;
    if (!text(value.run_id))
      throw new Error('客户端未返回任务编号，请同步配置。');
    computerWindow.value = null;
    applyToolConnection(value);
    applyToolMetadata(value, value.run_id);
    history.value = readHistory(value.history);
    if (queued) {
      queuedTurns.value = value.queued_turns;
      workMode.value = queued.work_mode;
      accessMode.value = queued.access_mode;
      source.value = queued.mode === 'school' ? 'school' : queued.profile_id;
      model.value = queued.model;
      reasoningEffort.value = queued.reasoning_effort || '';
    } else {
      prompt.value = '';
      attachments.value = [];
      selectedResourceIds.value = [];
    }
    failedDraft.value = null;
    sentDraft = workMode.value === 'goal' ? null : { conversation: value.conversation_id, prompt: content, files, resourceIds };
    steering.value = [];
    steerOpen.value = value.steer_open === true;
    liveUsage.value = null;
    resetStream();
    liveGoal.value = null;
    liveSubtasks.value = [];
    toolStatus.value = text(value.tools_status || value.tool_status);
    runId.value = value.run_id;
    pollError.value = '';
    busy.value = true;
    if (value.workspace) applyWorkspace(value.workspace);
    schedulePoll();
    scrollMessages();
  } catch (reason) {
    if (version === generation) error.value = reason.message;
  } finally {
    if (version === generation) pending.value = false;
  }
}
function resetStream() {
  modelRound = streamRevision = null;
  generationInfo.value = null;
  streamUsage.value = null;
  liveActivity.value = [];
}
function applyStream(value) {
  if (!value.stream_only) modelRound = value.model_round ?? null;
  streamRevision = value.stream_revision ?? null;
  streamUsage.value = value.stream_usage || null;
  generationInfo.value = value.generation || null;
  const entries = Array.isArray(value.activity) ? value.activity : [];
  liveActivity.value = value.thought_preview
    ? [...entries, { id: 'preview', kind: 'thinking', text: value.thought_preview }]
    : entries;
  activeText.value = text(value.text);
  toolStatus.value = text(value.tools_status || value.tool_status);
}
function schedulePoll(delay = document.hidden ? 1000 : modelRound !== null ? 90 : 350) {
  clearTimeout(pollTimer);
  if (!disposed && busy.value && runId.value) pollTimer = setTimeout(poll, delay);
}
async function poll() {
  if (!busy.value || !runId.value || disposed) return;
  if (polling) {
    schedulePoll();
    return;
  }
  polling = true;
  const id = runId.value;
  const version = generation;
  try {
    const value = await request('poll', { run_id: id, model_round: modelRound, stream_revision: streamRevision });
    if (!value || id !== runId.value || version !== generation) return;
    pollError.value = '';
    if (value.stream_only) {
      if (!value.unchanged) {
        applyStream(value);
        scrollMessages();
      }
      schedulePoll();
      return;
    }
    applyToolConnection(value);
    applyToolMetadata(value, id);
    const refreshed = applyWorkspace(value);
    applyOperationState(value);
    const nextSteering = value.steering || [];
    if (nextSteering.some((entry, index) => entry.status === 'applied' && steering.value[index]?.status !== 'applied')) {
      history.value = readHistory(value.history);
    }
    steering.value = nextSteering;
    steerOpen.value = value.steer_open === true;
    liveUsage.value = value.usage || null;
    liveGoal.value = value.goal || null;
    liveSubtasks.value = value.subtasks || [];
    applyStream(value);
    if (value.status === 'running') schedulePoll();
    else if (['done', 'error', 'cancelled'].includes(value.status)) {
      busy.value = false;
      if (Array.isArray(value.history))
        history.value = readHistory(value.history);
      else if (activeText.value)
        history.value = [
          ...history.value,
          { role: 'assistant', text: activeText.value }
        ].slice(-60);
      activeText.value = '';
      resetStream();
      if (value.status === 'error')
        error.value = text(value.error) || '任务执行失败。';
      if (value.status === 'cancelled')
        notice.value = text(value.error) || '任务已停止。';
      const redirected = steering.value.some(item => item.status === 'applied');
      if (redirected) queuedTurns.value = queuedTurns.value.filter(item => !steering.value.some(entry => entry.id === item.id && entry.status === 'applied'));
      failedDraft.value = value.status !== 'done' && !redirected ? sentDraft : null;
      if (value.progress_error) error.value = `运行记录保存失败，${value.progress_error}`;
      sentDraft = null;
      if (!refreshed) await refreshWorkspace();
      steering.value = [];
      steerOpen.value = false;
      if (value.status === 'done' && !value.progress_error && !value.operation_pending &&
        !['blocked', 'paused'].includes(value.goal?.status) && value.operation_state !== 'unknown') {
        continueQueueFor = value.conversation_id;
        resumeQueueIfReady();
      }
    } else throw new Error('客户端返回的任务状态无效。');
    scrollMessages();
  } catch (reason) {
    if (disposed || id !== runId.value || version !== generation) return;
    if (busy.value) {
      pollError.value = reason.message;
      if (reason.message === 'Agent 运行已结束，请重新读取' || reason.message === 'Agent 运行不属于当前账号') {
        await bootstrap();
      }
      schedulePoll(3000);
    } else {
      error.value = reason.message;
    }
  } finally {
    polling = false;
  }
}
async function stop() {
  if (!runId.value || pending.value) return;
  pending.value = true;
  stopping.value = true;
  error.value = '';
  try {
    const value = await request('cancel', { run_id: runId.value });
    if (value) {
      notice.value = '已请求停止任务。';
      schedulePoll();
    }
  } catch (reason) {
    error.value = reason.message;
  } finally {
    pending.value = false;
    stopping.value = false;
  }
}
async function handleToolConnectionAction() {
  if (toolActionBlocked.value || bootstrapping) return;
  const action = toolConnection.value?.action;
  const requestAction = ({ connect: 'reconnect', retry: 'reconnect', login: 'reconnect',
    authorize: 'open-cli-authorization', binding: 'open-binding', new_task: 'restart-business-task', review_result: 'reconnect' })[action];
  if (!requestAction) return;
  const version = generation;
  toolActionPending.value = true;
  try {
    const value = await perform(requestAction, {}, '');
    if (value && version === generation && text(value.message)) notice.value = text(value.message);
  } finally {
    if (version === generation) toolActionPending.value = false;
  }
}
function handlePromptKeydown(event) {
  if (
    event.key === 'Enter' &&
    !event.shiftKey &&
    !event.isComposing &&
    event.keyCode !== 229
  ) {
    event.preventDefault();
    send();
  }
}
function keepSelection() {
  const selection = window.getSelection();
  const list = messageList.value;
  if (!selection || selection.isCollapsed || !list?.contains(selection.anchorNode)) {
    heldReply.value = null;
    return;
  }
  followLatest.value = false;
  const live = list.querySelector('.live-reply');
  if (live && selection.containsNode(live, true)) {
    if (!heldReply.value) heldReply.value = { id: runId.value, html: activeMarkdown.value };
  } else if (live) heldReply.value = null;
}
function trackPosition(event) {
  const list = event.currentTarget;
  followLatest.value = !heldReply.value && list.scrollHeight - list.clientHeight - list.scrollTop <= 3;
}
function pauseOnScrollUp(event) {
  if (event.deltaY < 0 && event.currentTarget.scrollTop > 0 && !event.target.closest('.agent-activity-thinking')) {
    followLatest.value = false;
  }
}
function jumpToLatest() {
  if (heldReply.value) {
    window.getSelection()?.removeAllRanges();
    heldReply.value = null;
  }
  followLatest.value = true;
  scrollMessages(true);
}
async function scrollMessages(explicit = false) {
  await nextTick();
  const list = messageList.value;
  if (!list || !followLatest.value) return;
  const selection = window.getSelection();
  if (!explicit && selection && !selection.isCollapsed && list.contains(selection.anchorNode)) {
    followLatest.value = false;
    return;
  }
  list.scrollTop = list.scrollHeight;
}
async function refreshStatus() {
  if (
    disposed ||
    localRefreshBlocked.value ||
    document.hidden ||
    !scope.value ||
    loading.value ||
    bootstrapping ||
    busy.value ||
    pending.value ||
    editorDialog.value?.open ||
    modelLoading.value ||
    listingChatModels.value
  )
    return;
  const revision = mutationRevision,
    selectedSource = source.value,
    selectedModel = model.value,
    conversationId = workspace.active_conversation_id;
  bootstrapping = true;
  try {
    const value = await request('bootstrap');
    if (
      !value ||
      revision !== mutationRevision ||
      document.hidden ||
      busy.value ||
      pending.value ||
      editorDialog.value?.open ||
      selectedSource !== source.value ||
      selectedModel !== model.value ||
      conversationId !== workspace.active_conversation_id
    )
      return;
    applyBootstrap(value);
  } catch (reason) {
    if (revision === mutationRevision) {
      localRefreshBlocked.value = true;
      error.value = reason.message;
    }
  } finally {
    bootstrapping = false;
  }
}
function restoreVisibility() {
  if (!document.hidden) {
    if (busy.value) schedulePoll(0);
    else bootstrap();
    refreshApproval();
  }
}
onMounted(() => {
  compactWindow.addEventListener('change', fitSidebar);
  previewWindow.addEventListener('change', fitFilePreview);
  window.addEventListener('practical-agent-confirmation', refreshApproval);
  document.addEventListener('pointerdown', dismissMenu);
  document.addEventListener('focusin', dismissMenu);
  bootstrap().then(refreshApproval);
  statusTimer = setInterval(refreshStatus, 5000);
  clockTimer = setInterval(() => { clockNow.value = Date.now(); }, 1000);
  document.addEventListener('visibilitychange', restoreVisibility);
  document.addEventListener('selectionchange', keepSelection);
});
onBeforeUnmount(() => {
  disposed = true;
  compactWindow.removeEventListener('change', fitSidebar);
  previewWindow.removeEventListener('change', fitFilePreview);
  window.removeEventListener('practical-agent-confirmation', refreshApproval);
  document.removeEventListener('pointerdown', dismissMenu);
  document.removeEventListener('focusin', dismissMenu);
  clearInterval(statusTimer);
  clearInterval(clockTimer);
  wipe();
  document.removeEventListener('visibilitychange', restoreVisibility);
  document.removeEventListener('selectionchange', keepSelection);
});
</script>

<style scoped>
.message-usage { display: inline-flex; flex-wrap: wrap; gap: 3px 10px; margin-left: 6px; color: var(--muted); font-size: 11px; font-variant-numeric: tabular-nums; }
.file-preview-toggle { display: inline-flex; align-items: center; gap: 5px; border: 0; padding: 6px; color: var(--muted); background: transparent; }
.file-preview-toggle[aria-expanded="true"] { color: inherit; background: var(--sidebar); }
.file-preview-toggle small { font-variant-numeric: tabular-nums; }
@media (max-width: 1099px) { .file-preview-toggle span { display: none; } }
.agent-panel-content { display: contents; }
.chat-panel .agent-panel-content { display: flex; flex: 1; min-height: 0; flex-direction: column; overflow-y: auto; overscroll-behavior: contain; }
.awaiting-command { min-height: 0; }
.awaiting-command .agent-panel-content {
  display: flex; flex: 1; min-height: 0; flex-direction: column; overflow: auto;
}
.agent-approval-card {
  display: flex; flex: none; flex-direction: column; min-width: 0;
  max-height: min(38dvh, 270px); margin: 8px clamp(14px, 2vw, 28px) 16px;
  padding: 12px 14px; gap: 8px; border: 1px solid var(--border);
  border-radius: 10px; background: var(--surface);
}
.agent-approval-card.expanded { max-height: min(64dvh, 460px); }
.agent-approval-card.computer-approval.expanded { max-height: 74dvh; }
.computer-approval .agent-approval-details pre { font-family: inherit; font-size: 13px; line-height: 1.6; unicode-bidi: plaintext; }
.agent-approval-heading { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.agent-approval-heading h2 { margin: 0; min-width: 0; max-height: 2.8em; overflow: auto; overflow-wrap: anywhere; font-size: 14px; line-height: 1.4; }
.agent-approval-heading button { flex: none; min-height: 26px; padding: 2px 7px; font-size: 12px; }
.agent-approval-details {
  min-height: 0; overflow: auto; overscroll-behavior: contain; overflow-wrap: anywhere;
  padding: 10px 12px; border-radius: 6px; background: var(--sidebar);
}
.agent-approval-details p { margin: 0 0 8px; color: var(--muted); font-size: 12px; }
.agent-approval-details pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.65 ui-monospace, monospace; }
.agent-approval-actions { display: flex; flex: none; align-items: center; justify-content: flex-end; gap: 8px; }
.agent-approval-actions span { flex: 1; min-width: 0; max-height: 3em; overflow: auto; color: var(--error); overflow-wrap: anywhere; font-size: 12px; }
.agent-approval-actions button { min-height: 36px; }
.editor-dialog .agent-approval-card { margin: 0; border: 0; }
@media (max-width: 640px) {
  .main-panel .agent-approval-card { position: fixed; inset: auto 10px 10px; z-index: 2; margin: 0; }
}
.business-connection { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 16px; margin: 12px 0 0 48px; padding: 9px 12px; border-radius: 8px; background: var(--sidebar); }
.business-connection-copy { min-width: 0; }
.business-connection strong { display: flex; align-items: center; gap: 8px; font-size: 12px; line-height: 1.7; font-weight: 600; }
.business-connection p { margin-top: 3px; font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
.business-connection button { flex: none; }
.business-connection-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--muted); }
.ready .business-connection-dot { background: #44825e; }
.connecting .business-connection-dot { background: var(--primary); }
.unavailable .business-connection-dot { background: var(--caution); }
.business-connection-details { margin-top: 7px; font-size: 12px; }
.business-connection-details summary { cursor: pointer; line-height: 1.7; }
.business-connection-details dl { display: grid; grid-template-columns: minmax(0, 1fr) minmax(72px, 1fr); gap: 6px 16px; margin: 9px 0; }
.business-connection-details dt, .business-connection-details dd { margin: 0; line-height: 1.6; overflow-wrap: anywhere; }
.business-connection-details code { font-size: inherit; }
.business-connection.ready { padding-block: 6px; }
.business-connection.ready .business-connection-copy { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; }
.business-connection.ready .business-connection-details { margin-top: 0; }
.business-connection.ready .business-connection-details[open] { flex-basis: 100%; }
@media (max-width: 720px) {
  .business-connection { margin-left: 0; }
}
.operation-receipts { margin: 20px 0; padding: 14px; border: 1px solid var(--line, #d9dce3); border-radius: 8px; }
.operation-receipts summary { cursor: pointer; font-weight: 600; }
.operation-receipts > p { font-size: 12px; line-height: 1.6; }
.operation-receipt-list { max-height: 300px; overflow-y: auto; }
.operation-receipt-list article { display: flex; flex-direction: column; gap: 8px; padding: 14px 0; border-top: 1px solid var(--line, #d9dce3); }
.operation-receipt-list span, .operation-receipt-list small, .operation-receipt-list code { font-size: 12px; overflow-wrap: anywhere; }
.operation-receipt-list input { box-sizing: border-box; width: 100%; min-width: 0; font-size: 12px; }
.operation-receipt-actions { display: flex; flex-wrap: wrap; gap: 8px; }
</style>

<style scoped>
.menu-guide-dialog { box-sizing: border-box; width: min(760px, calc(100vw - 32px)); max-height: 85vh; overflow: auto; padding: 0 24px 24px; border: 1px solid var(--border); border-radius: 13px; background: var(--surface); color: inherit; }
.menu-guide-dialog header { position: sticky; top: 0; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding-block: 16px; background: var(--surface); }
.menu-guide-dialog h2 { margin: 0; font-size: 20px; }
.menu-guide-dialog h3 { margin: 24px 0 8px; font-size: 15px; }
.menu-guide-dialog p, .menu-guide-dialog li { font-size: 14px; line-height: 1.75; overflow-wrap: anywhere; }
.menu-guide-dialog li { margin: 10px 0; }
.menu-guide-dialog li p { margin: 4px 0; }
</style>
