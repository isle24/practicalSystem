<template>
  <el-config-provider :locale="zhCn" :z-index="10000">
  <DesktopTitlebar v-if="isDesktopShell" :auto-hide="desktopBarPreferences.state.autoHideStatusBar" :active="isLoggedIn && !desktopIsLocked && !pendingSsoResume && !wechatBlocked && !startupState.loading" :menu-open="nativeProfileMenuOpen" :maximized="nativeWindowState.maximized" :locked="desktopIsLocked" :controls="controlNativeWindow" @window-action="closeDesktopTransient" @error="message => ElMessage.error(message)">
      <template v-if="isCampusOs" #window-name>{{ focusedWindow?.module.name || '桌面' }}</template>
      <template v-if="isCampusOs" #demo>
        <SchoolDemoSwitcher :actor="permissionState.context" :request="request" platform="pc" inline />
      </template>
      <template v-if="isCampusOs" #tools>
        <div class="os-menu-actions">
          <button type="button" class="os-menu-button" aria-label="搜索应用模块" title="搜索应用模块" aria-keyshortcuts="Control+K Meta+K" @click="openDesktopLauncher">
            <Search :size="15" aria-hidden="true" /><kbd>{{ osSearchShortcut }}</kbd>
          </button>
          <button v-if="canOpenDownloads" type="button" class="os-menu-button" aria-label="下载中心" title="下载中心" @click="openDownloadCenter()"><FolderOpen :size="16" aria-hidden="true" /></button>
          <button type="button" class="os-menu-button" :aria-label="osMessageLabel" title="消息中心" @click="openMessageCenter">
            <Bell :size="16" aria-hidden="true" />
            <i v-if="messageUnreadCount" class="os-menu-badge" aria-hidden="true">{{ messageUnreadCount > 99 ? '99+' : messageUnreadCount }}</i>
          </button>
        </div>
      </template>
      <div v-if="!pendingSsoResume" :class="isCampusOs ? 'os-menu-actions' : 'taskbar-status'" aria-label="系统状态">
        <button v-if="pendingReviewCount" type="button" class="pending-review-button" @click="openPendingReviews">待审批 {{ pendingReviewCount }}</button>
        <ClientDownloadButton compact />
        <ProfileMenu ref="nativeProfileMenu" :can-lock="desktopLock.supported" @lock="lockClient" :name="operatorName" :role="roleText" :avatar="profileState.form.avatar" :avatar-style="topAvatarStyle" :version="clientVersion" :accounts="switchableLoginAccounts" :roles="switchAccountState.roles" :role-id="Number(permissionState.context.role_id)" @switch-role="switchLoginRole" :account-name="switchAccountName" :account-meta="switchAccountMeta" :switching="switchAccountState.loading || switchAccountsLoading" :busy="loginState.loading" :error="switchAccountState.message" :context-key="workspaceContextKey" placement="bottom" @open-change="handleNativeProfileMenuOpen" @settings="handleOperatorClick" @switch="switchLoginAccount" @logout="submitLogout" />
        <span class="taskbar-clock">{{ clock }}</span>
      </div>
  </DesktopTitlebar>
  <div class="desktop-lock-content" :class="{ 'desktop-lock-content-hidden': desktopIsLocked }" :inert="desktopIsLocked ? true : undefined" :aria-hidden="desktopIsLocked ? 'true' : undefined">
  <main v-if="startupState.loading || startupState.error" class="startup-shell" :class="{ native: isDesktopShell }"><section><strong>{{ startupState.error ? '连接未完成' : '正在连接并加载登录会话...' }}</strong><span v-if="startupState.error">{{ startupState.error }}</span><el-button v-if="startupState.error" type="primary" @click="initializeSession">重试</el-button></section></main>
  <main v-else-if="!isLoggedIn || pendingSsoResume" class="login-shell" :class="{ 'login-shell-native': isDesktopShell }" :style="loginPageStyle" :inert="passwordRecoveryVisible ? true : undefined" :aria-hidden="passwordRecoveryVisible ? 'true' : undefined">
    <section class="login-panel" :class="{ 'login-panel-scan': loginMethod === 'wechat' }">
      <header class="login-brand">
        <img v-if="loginPageState.school_logo_url" :src="backendUrl(loginPageState.school_logo_url)" alt="">
        <Building2 v-else :size="28" aria-hidden="true" />
        <div class="login-brand-name"><strong>实践管理系统</strong><span>{{ loginSchoolName }}</span></div>
        <button class="login-icon login-mode-switch" type="button" :disabled="loginEntryBusy"
          :aria-label="loginSwitchLabel" :data-tip="loginSwitchLabel" @click="selectLoginMethod(loginMethod === 'password' ? 'wechat' : 'password')">
          <QrCode v-if="loginMethod === 'password'" :size="18" aria-hidden="true" /><Monitor v-else :size="18" aria-hidden="true" />
        </button>
      </header>
      <h1 v-if="loginMethod === 'password'" class="login-view-title">账号密码登录</h1>
      <p v-if="pendingSsoResume">请登录后继续应用授权；若要求重新验证，请使用账号密码或企业微信。</p>
      <p v-else-if="cliEntryMode">{{ cliEntryMode === 'authorize' ? '登录后核对设备及授权码，再确认 CLI 授权。' : cliEntryMode === 'operation' ? '登录当前学校账号，核对本次业务操作并确认。' : '登录后查看并管理本人的 CLI 会话。' }}</p>
      <WechatLogin v-if="loginMethod === 'wechat' && loginPanelActive" ref="wechatLogin" compact :request="request" :public-origin="publicSchoolOrigin" @logged-in="onFreshAuthentication" />
      <IamLogin v-else-if="loginMethod === 'iam' && iamOptions.available && loginPanelActive" ref="iamLogin" :key="publicSchoolOrigin" :request="request" :public-origin="publicSchoolOrigin" :display-name="iamOptions.display_name" @logged-in="onFreshAuthentication" />
      <template v-else-if="loginMethod === 'password'">
      <form class="login-credentials" @submit.prevent="submitLogin">
      <label>
        <FormFieldLabel :required="true">账号</FormFieldLabel>
        <input ref="loginNameInput" v-model="loginForm.login_name" :disabled="loginState.loading || loginCaptcha.state.loading" autocomplete="username" autocapitalize="none" :spellcheck="false" placeholder="请输入账号" required>
      </label>
      <div class="login-password-field">
        <label for="pc-login-password"><FormFieldLabel :required="true">密码</FormFieldLabel></label>
        <input id="pc-login-password" v-model="loginForm.password" :disabled="loginState.loading || loginCaptcha.state.loading" autocomplete="current-password" placeholder="请输入密码" :type="passwordVisible ? 'text' : 'password'" required>
        <button type="button" :aria-label="passwordVisible ? '隐藏密码' : '显示密码'" :disabled="loginState.loading" @mousedown.prevent @click="passwordVisible = !passwordVisible">
          <EyeOff v-if="passwordVisible" :size="18" /><Eye v-else :size="18" />
        </button>
      </div>
      <LoginCaptchaInput v-if="loginCaptcha.state.required" v-model="loginCaptcha.state.code" :captcha="loginCaptcha.state.captcha" :busy="loginState.loading || loginCaptcha.state.loading" @refresh="loginCaptcha.refresh" />
      <small v-if="loginCaptcha.state.error" role="alert">{{ loginCaptcha.state.error }}</small>
      <button type="submit" class="login-submit-button" :disabled="loginState.loading || loginCaptcha.state.loading">
        <LogIn :size="17" />
        登录
      </button>
      </form>
      <div v-if="registerState.enabled" class="login-register">
        <button type="button" class="login-secondary-button" @click="toggleRegisterForm">
          {{ registerState.open ? '收起注册' : '注册测试账号' }}
        </button>
        <div v-if="registerState.open" class="login-register-form">
          <label>
            <FormFieldLabel :required="true">注册角色</FormFieldLabel>
            <select v-model="registerForm.role_type">
              <option
                v-for="role in registerRoleOptions"
                :key="role.role_type"
                :value="role.role_type"
              >
                {{ role.name || roleTypeNames[role.role_type] || role.role_type }}
              </option>
            </select>
          </label>
          <label><FormFieldLabel :required="true">姓名</FormFieldLabel><input v-model="registerForm.name" autocomplete="name"></label>
          <label><FormFieldLabel :required="true">登录账号</FormFieldLabel><input v-model="registerForm.login_name" autocomplete="username"></label>
          <label><FormFieldLabel :required="true" help="至少 6 位；用于账号密码登录。">密码</FormFieldLabel><input v-model="registerForm.password" autocomplete="new-password" type="password"></label>
          <label><FormFieldLabel :required="false">手机</FormFieldLabel><input v-model="registerForm.mobile" autocomplete="tel"></label>
          <label v-if="registerForm.role_type === 'student'"><FormFieldLabel :required="false">学号</FormFieldLabel><input v-model="registerForm.student_num"></label>
          <label v-if="registerForm.role_type === 'teacher'"><FormFieldLabel :required="false">工号</FormFieldLabel><input v-model="registerForm.teacher_num"></label>
          <button type="button" class="login-submit-button" :disabled="registerState.loading" @click="submitRegister">
            创建并登录
          </button>
        </div>
      </div>
      </template>
      <small v-if="loginState.message">{{ loginState.message }}</small>
      <small v-if="registerState.message">{{ registerState.message }}</small>
      <nav class="login-links" aria-label="其他登录选项">
        <button v-if="loginMethod !== 'iam' && iamOptions.available" type="button" class="login-icon" :disabled="loginEntryBusy" :aria-label="iamOptions.display_name" :data-tip="iamOptions.display_name" @click="openIamLogin"><ShieldCheck :size="17" aria-hidden="true" /></button>
        <button v-if="wechatPanel?.canSwitch" type="button" class="login-icon" :aria-label="wechatViewLabel" :data-tip="wechatViewLabel" @click="wechatPanel.toggleView()"><UsersRound :size="17" aria-hidden="true" /></button>
        <button type="button" class="login-icon" :disabled="loginState.loading || registerState.loading" aria-label="忘记密码" data-tip="忘记密码" @click="openPasswordRecovery"><LockKeyholeOpen :size="17" aria-hidden="true" /></button>
        <button v-if="isDesktopShell && !pendingSsoResume && !cliEntryMode" type="button" class="login-icon" aria-label="切换学校" data-tip="切换学校" @click="openConnectionEntry('switch-school')"><Building2 :size="17" aria-hidden="true" /></button>
        <button v-if="isDesktopShell" type="button" class="login-icon" aria-label="检查更新" :data-tip="`检查更新 · v${clientVersion}`" @click="checkLoginUpdate(true)"><RefreshCw :size="17" aria-hidden="true" /></button>
        <ClientDownloadButton compact class="login-icon" data-tip="下载客户端" />
        <details :key="loginMethod" class="login-help" @keydown.esc.prevent="closeLoginHelp">
          <summary class="login-icon" aria-label="登录帮助" data-tip="登录帮助"><CircleHelp :size="17" aria-hidden="true" /></summary>
          <div class="login-help-content">
            <strong>登录帮助</strong>
            <p>用手机企业微信扫码，或点击本机账号登录。学校开启自动绑定后，系统按工号或学号登录，缺少账号时会向教务系统核实并开户。若提示绑定，请在本页验证一次本人账号和密码。</p>
            <template v-if="wechatLogin?.waiting">
              <p>本次登录剩余 {{ wechatLogin.seconds }} 秒</p>
              <div class="login-help-actions" @click="closeLoginHelp">
                <button v-if="!wechatLogin.registering" type="button" :disabled="wechatLogin.busy" @click="wechatLogin.create()">刷新二维码</button>
                <button type="button" :disabled="wechatLogin.busy" @click="wechatLogin.cancel()">取消登录</button>
              </div>
            </template>
          </div>
        </details>
      </nav>
    </section>
  </main>

  <CliOperationEntry v-else-if="cliEntryMode === 'operation' && !wechatBlocked" :key="cliSessionKey" :operation-id="cliOperationId" :session-key="cliSessionKey" :account-name="operatorName" @close="closeCliEntry" @logout="submitLogout" />
  <CliAccessEntry v-else-if="cliEntryMode === 'authorize' && !wechatBlocked" :key="cliSessionKey" :user-code="cliUserCode" :session-key="cliSessionKey" :account-name="operatorName" @close="closeCliEntry" @logout="submitLogout" />

  <main v-else-if="!wechatBlocked" class="desktop-shell" :class="{ 'desktop-shell-campus-os': isCampusOs, 'desktop-shell-custom-wallpaper': customDesktopWallpaper, 'desktop-shell-mac': desktopStyleMode === 'mac', 'desktop-shell-maximized': !isDesktopShell && hasMaximizedWindow, 'desktop-shell-native': isDesktopShell, 'desktop-shell-dock-auto-hide': dockShouldAutoHide }" :style="desktopStyle" @click.left="closeDesktopContextMenu" @contextmenu.prevent="openDesktopContextMenu">
    <header v-if="isCampusOs && !isDesktopShell" class="os-menubar">
      <div class="os-menu-brand">
        <img v-if="loginPageState.school_logo_url" :src="backendUrl(loginPageState.school_logo_url)" alt="">
        <Building2 v-else :size="17" aria-hidden="true" />
        <strong>实践管理系统</strong>
        <span class="os-menu-window" :title="focusedWindow?.module.name">{{ focusedWindow?.module.name || '桌面' }}</span>
      </div>
      <div class="os-menu-demo">
        <SchoolDemoSwitcher :actor="permissionState.context" :request="request" platform="pc" inline />
      </div>
      <div class="os-menu-actions" aria-label="系统状态">
        <button v-if="pendingReviewCount" type="button" class="pending-review-button" @click="openPendingReviews">待审批 {{ pendingReviewCount }}</button>
        <button type="button" class="os-menu-button" aria-label="搜索应用模块" title="搜索应用模块" aria-keyshortcuts="Control+K Meta+K" @click="openDesktopLauncher">
          <Search :size="15" aria-hidden="true" /><kbd>{{ osSearchShortcut }}</kbd>
        </button>
        <button v-if="canOpenDownloads" type="button" class="os-menu-button" aria-label="下载中心" title="下载中心" @click="openDownloadCenter()"><FolderOpen :size="16" aria-hidden="true" /></button>
        <button type="button" class="os-menu-button" :aria-label="osMessageLabel" title="消息中心" @click="openMessageCenter">
          <Bell :size="16" aria-hidden="true" />
          <i v-if="messageUnreadCount" class="os-menu-badge" aria-hidden="true">{{ messageUnreadCount > 99 ? '99+' : messageUnreadCount }}</i>
        </button>
        <ClientDownloadButton compact />
        <ProfileMenu ref="webProfileMenu" :can-lock="desktopLock.supported" @lock="lockClient" avatar-only :name="operatorName" :role="roleText" :avatar="profileState.form.avatar" :avatar-style="topAvatarStyle" :version="clientVersion" :accounts="switchableLoginAccounts" :roles="switchAccountState.roles" :role-id="Number(permissionState.context.role_id)" @switch-role="switchLoginRole" :account-name="switchAccountName" :account-meta="switchAccountMeta" :switching="switchAccountState.loading || switchAccountsLoading" :busy="loginState.loading" :error="switchAccountState.message" :context-key="workspaceContextKey" placement="bottom" @open-change="handleWebProfileMenuOpen" @settings="handleOperatorClick" @switch="switchLoginAccount" @logout="submitLogout" />
        <span class="taskbar-clock">{{ clock }}</span>
      </div>
    </header>
    <section class="workspace">
      <SchoolDemoSwitcher v-if="!isCampusOs" :actor="permissionState.context" :request="request" platform="pc" />
      <AdaptiveDesktopGrid
        ref="desktopGridRef"
        :modules="visibleDesktopModules"
        :storage-key="desktopPositionStorageKey"
        :density="localTheme.current.value.density"
        :module-href="moduleHref"
        :is-focused="isModuleFocused"
        :can-edit="canEditDesktopModule"
        :backend-url="backendUrl"
        @open="openModule"
        @edit="editDesktopModule"
        @drop-module="addDesktopShortcutFromDrop"
        @warning="ElMessage.warning"
      />

      <TransitionGroup name="skin-window" :css="localTheme.look.effective.value !== 'classic'">
      <DesktopWindow
        v-for="win in visibleWindows"
        :key="win.id"
        :title="win.module.name"
        :menu-key="win.module.id"
        :icon="win.module.icon"
        :color="win.module.color"
        :icon-name="win.module.menu?.icon"
        :icon-url="win.module.iconUrl"
        :backend-url="backendUrl"
        :z-index="win.zIndex"
        :initial-left="win.left"
        :initial-top="win.top"
        :initial-width="win.width"
        :initial-height="win.height"
        :initially-maximized="win.module.id === 'educationSync' && canViewEducationPlanInbox"
        :active="focusedWindowId === win.id"
        :appearance="desktopStyleMode"
        :covered="win.hasDirectives === true && win.directivesOpen"
        :tour-enabled="!win.sidebarPreview && win.hasDirectives !== null && !(win.hasDirectives && win.directivesOpen) && Boolean(moduleTourKey(win.module))"
        @focus="focusWindow(win.id)"
        @minimize="minimizeWindow(win.id)"
        @close="closeWindow(win.id)"
        @tour="(element, force) => startModuleTour(win, element, force)"
      >
        <template v-if="win.module.id !== 'profile' || win.hasDirectives" #actions>
          <button v-if="win.hasDirectives && !win.sidebarPreview" type="button" class="window-guide-button" :aria-expanded="win.directivesOpen" @click="win.directivesOpen = !win.directivesOpen">
            <FileText :size="14" /><span>{{ win.directivesOpen ? '返回模块' : '指示文件' }}</span>
          </button>
          <button v-if="isDirectSchoolAdmin && hasPermission('log:view') && sidebarItems(win).length" type="button" class="window-guide-button" title="查看模块菜单操作日志" @click="openSidebarLogs">
            <FileClock :size="14" />
            <span>操作日志</span>
          </button>
          <button v-if="!win.sidebarPreview && win.module.id !== 'profile'" type="button" class="window-guide-button" title="操作说明" @click="openGuide(win)">
            <BookOpen :size="14" />
            <span>操作说明</span>
          </button>
        </template>

        <template v-if="win.hasDirectives !== undefined" #cover>
          <DirectiveReader
            :key="[workspaceContextKey, schoolDemo.selection, win.module.id].join(':')"
            v-model:expanded="win.directivesOpen"
            :module-key="win.module.id"
            :module-name="win.module.name"
            :request="request"
            @available="value => { win.hasDirectives = value; if (!value) win.directivesOpen = false; }"
          />
        </template>

        <div v-if="win.module.id === 'profile'" class="profile-app">
          <ProfileSettingsLayout v-model="profileSection" :guide="operationGuideForWindow(win)" :desktop="isDesktopClient" :can-choose-wallpaper="localTheme.look.personalAllowed.value">
            <template #help>
              <el-button :icon="BookOpen" @click="openGuide(win)">操作说明</el-button>
            </template>
            <template #actions>
              <el-button :icon="RefreshCw" :loading="profileState.loading" @click="loadProfile">重新读取</el-button>
              <el-button type="primary" :icon="Save" :loading="profileState.loading" @click="saveProfile">保存修改</el-button>
            </template>
            <template #message>
              <el-alert v-if="profileState.message" :type="profileAlertType" :closable="false" show-icon :title="profileState.message" />
            </template>
            <template #general>
              <section class="profile-panel-card"><h3>CLI 设备</h3><p>查看当前账号已授权的 CLI 设备，并撤销不再使用的会话。</p><el-button @click="openCliSessions">管理 CLI 会话</el-button></section>
              <section class="profile-panel-card profile-card-main">
                <div class="avatar-edit">
                  <label
                    for="profile-avatar-file"
                    class="avatar-upload-button"
                    :class="{ disabled: profileState.loading }"
                    aria-label="上传头像"
                    @click="guardProfileAssetClick"
                  >
                    <span class="avatar-preview" :style="avatarStyle">
                      <UserRound v-if="!profileState.form.avatar" :size="42" />
                    </span>
                    <span class="asset-action"><ImagePlus :size="15" /></span>
                  </label>
                  <input
                    id="profile-avatar-file"
                    class="hidden-file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    @change="handleAvatarSelected"
                  >
                  <div>
                    <strong>{{ profileState.form.name || operatorName }}</strong>
                    <small>{{ roleText }} / {{ schoolDataText }}</small>
                  </div>
                </div>
                <div class="profile-form-grid">
                  <label>
                    <FormFieldLabel :required="false" help="留空保留当前姓名。">姓名</FormFieldLabel>
                    <input v-model="profileState.form.name">
                  </label>
                  <label>
                    <FormFieldLabel :required="false">邮箱</FormFieldLabel>
                    <input v-model="profileState.form.email">
                  </label>
                  <div class="profile-mobile-binding">
                    <span>手机号</span>
                    <MobileBinding :mobile="profileState.form.mobile" :verified="profileState.form.mobile_verified" @verified="onMobileVerified" />
                  </div>
                </div>
              </section>

            </template>
            <template #appearance>
              <section class="profile-panel-card">
                <header>
                  <strong>桌面操作习惯</strong>
                  <small>只保存在本机，选择后立即生效。切换主题时保留此设置。</small>
                </header>
                <div class="desktop-style-options" role="radiogroup" aria-label="桌面操作习惯">
                  <label :class="{ active: desktopStyleMode === 'windows' }">
                    <Monitor :size="18" aria-hidden="true" />
                    <span><strong>Windows 风格</strong><small>右侧窗口按钮，底部任务栏</small></span>
                    <input type="radio" name="desktop-style" value="windows" :checked="desktopStyleMode === 'windows'" @change="setDesktopStyle('windows')">
                  </label>
                  <label :class="{ active: desktopStyleMode === 'mac' }">
                    <LayoutGrid :size="18" aria-hidden="true" />
                    <span><strong>Mac 风格</strong><small>左侧窗口按钮，悬浮 Dock</small></span>
                    <input type="radio" name="desktop-style" value="mac" :checked="desktopStyleMode === 'mac'" @change="setDesktopStyle('mac')">
                  </label>
                </div>
                <small v-if="isDesktopShell" class="client-version">客户端版本 v{{ clientVersion }}</small>
              </section>
              <section v-if="textScaleSupported" class="profile-panel-card">
                <header>
                  <strong>默认界面字号</strong>
                  <small>本机保存，选择后立即应用，重新打开学校工作台时恢复。</small>
                </header>
                <el-radio-group :model-value="textScale" aria-label="界面字号" :disabled="textScaleChanging" @update:model-value="setTextScale">
                  <el-radio-button v-for="scale in textScaleOptions" :key="scale" :value="scale">{{ Math.round(scale * 100) }}%</el-radio-button>
                </el-radio-group>
              </section>
              <ThemeSettings :theme="localTheme" />
              <DesktopBarSettings :preferences="desktopBarPreferences.state" :native="isDesktopShell" :mac="desktopStyleMode === 'mac'" @change="desktopBarPreferences.setPreference" />
              <section
                v-if="localTheme.look.personalAllowed.value"
                ref="wallpaperSectionRef"
                class="profile-panel-card"
                :class="{ focused: profileState.focus === 'wallpaper' }"
              >
                <header>
                  <strong>桌面壁纸</strong>
                  <small>选择后立即应用到 PC 工作台。</small>
                </header>
                <WallpaperLibrary
                  :key="`${permissionState.context.school_database_id}:${permissionState.context.account_id}`"
                  :selection="profileState.form"
                  :school-default-url="localTheme.look.schoolWallpaper.value"
                  :revision="localTheme.look.personalRevision.value"
                  @applied="applyWallpaperSelection"
                />
              </section>

            </template>
            <template #accounts>
              <AccountLinks :session-key="accountImportSessionKey" :current-account-id="Number(permissionState.context.account_id || 0)" @changed="loadSwitchableAccounts" @switch="switchLoginAccount" />
              <DesktopLockSettings v-if="desktopLock.supported" :lock="desktopLock" @close="profileSection = 'general'" />
              <CredentialVaultSettings v-if="isDesktopClient" :key="accountImportSessionKey" :session-key="accountImportSessionKey" />
            </template>
            <template #notifications>
              <section class="profile-panel-card">
                <header>
                  <strong>消息接收</strong>
                  <small>用于系统消息、企业微信和邮件通知。</small>
                </header>
                <div class="notify-list">
                  <label>
                    <span>
                      <strong>站内消息</strong>
                      <small>系统内消息中心提醒</small>
                    </span>
                    <el-switch v-model="profileState.form.notify.system" />
                  </label>
                  <label>
                    <span>
                      <strong>企业微信</strong>
                      <small>{{ profileWechatBindingText }}</small>
                      <el-button v-if="wechatBindingRoles.includes(currentRoleType)" link type="primary" @click.prevent="wechatBinding.open">{{ wechatStatus?.bound ? '重新绑定' : '绑定企业微信' }}</el-button>
                    </span>
                    <el-switch v-model="profileState.form.notify.wechat" />
                  </label>
                  <label>
                    <span>
                      <strong>邮件</strong>
                      <small>发送到个人邮箱</small>
                    </span>
                    <el-switch v-model="profileState.form.notify.email" />
                  </label>
                  <label>
                    <span>
                      <strong>业务短信</strong>
                      <small>仅接收已配置流程的业务通知，需先绑定已验证手机号</small>
                    </span>
                    <el-switch v-model="profileState.form.notify.sms" />
                  </label>
                  <label>
                    <span>
                      <strong>全天接收</strong>
                      <small>关闭后可设置每日接收时间，支持跨午夜</small>
                    </span>
                    <el-switch v-model="profileQuietAllDay" />
                  </label>
                  <div v-if="!profileQuietAllDay" class="notify-hours" role="group" aria-label="消息接收时间">
                    <span>
                      <strong>接收时间</strong>
                      <small>开始时间晚于结束时间时按跨午夜处理</small>
                    </span>
                    <span class="profile-notify-time-range">
                      <input v-model="profileState.form.wechat_quiet.start" type="time" aria-label="开始接收时间">
                      <em>至</em>
                      <input v-model="profileState.form.wechat_quiet.end" type="time" aria-label="结束接收时间">
                    </span>
                  </div>
                </div>
              </section>
            </template>
            <template #signature>
              <SignatureSettings :key="`${permissionState.context.school_database_id}:${permissionState.context.account_id}`" />
            </template>
            <template #storage><PreviewCacheSettings /></template>
          </ProfileSettingsLayout>
        </div>

        <ModuleCollection
          v-else-if="isModuleCollection(win.module.id)"
          :guide="operationGuideForWindow(win)"
          :title="win.module.name"
          :description="win.module.scope"
          :items="collectionModuleItems(win.module.id)"
          :show-actions="isLoggedIn"
          :loading="desktopLauncherState.loading"
          :is-desktop-shortcut="isDesktopShortcut"
          :is-default-desktop-shortcut="isDefaultDesktopShortcut"
          :shortcut-title="launcherShortcutTitle"
          :backend-url="backendUrl"
          @open="openModule"
          @toggle="toggleDesktopShortcut"
        />

        <div v-else class="app-body" :class="{ 'no-sidebar': !sidebarItems(win).length }">
          <ModuleSidebar
            v-if="sidebarItems(win).length"
            :key="workspaceContextKey"
            :module-key="win.module.id"
            :can-edit="isDirectSchoolAdmin"
            :role-type="currentRoleType"
            :items="sidebarItems(win)"
            :active-key="practiceSidebarActiveKey(win)"
            :label="win.module.id === 'config' ? '设置' : '模块'"
            :storage-key="moduleSidebarStorageKey(win)"
            @preview="value => win.sidebarPreview = value"
            @select="panel => activateWindowPanel(win, panel)"
          />

          <BusinessPage v-show="!win.sidebarPreview" class="content" :page-key="win.module.id + '/' + win.panel" :guide="operationGuideForWindow(win)" :inline-guide="!['expenseManage', 'pluginCenter', 'favorite', 'directiveFiles'].includes(win.module.id)">
            <el-alert
              v-if="permissionState.error"
              type="warning"
              :closable="false"
              show-icon
              :title="permissionState.error"
            />

            <div class="module-workspace">
              <section class="module-content-panel" :class="{ 'bounded-workspace': ['teachingPlanCenter', 'educationSync', 'workflow', 'iamConfig'].includes(win.module.id) || (win.module.id === 'config' && ['workflowSettings', 'iamConfig'].includes(win.panel)) }">
                <BaseVisitRecordPanel
                  v-if="canViewBases && (win.module.id === 'baseVisitRecords' || (win.module.id === 'companyManage' && win.panel === 'baseVisitRecords' && (isAdminRole || teacherManagesBases)))"
                  :managed-only="isTeacherRole && win.module.id === 'companyManage'"
                  :session-key="[permissionState.context.school_id, permissionState.context.account_id, permissionState.context.role_id, permissionState.context.role_type].join(':')"
                />
                <VisitReportPanel
                  v-else-if="canViewBases && isAdminRole && win.module.id === 'companyManage' && ['baseVisitIssues', 'baseVisitDecisions'].includes(win.panel)"
                  :key="win.panel" :kind="win.panel === 'baseVisitIssues' ? 'issues' : 'decisions'" :api="visits" :dialog="OperationDialog"
                  :session-key="[permissionState.context.school_id, permissionState.context.account_id, permissionState.context.role_id, permissionState.context.role_type].join(':')"
                />
                <BaseVisitPanel
                  v-else-if="canViewBases && (win.module.id === 'baseVisits' || (win.module.id === 'companyManage' && win.panel === 'baseVisits' && (isAdminRole || teacherManagesBases)))"
                  :managed-only="isTeacherRole && win.module.id === 'companyManage'"
                  :notice-id="win.visitNoticeId"
                  @notice-opened="win.visitNoticeId = 0"
                  :session-key="[permissionState.context.school_id, permissionState.context.account_id, permissionState.context.role_id, permissionState.context.role_type].join(':')"
                />
                <div v-else-if="['internship', 'companyManage'].includes(win.module.id)" class="internship-panel">
                  <el-alert
                    v-if="internshipState.message"
                    type="warning"
                    :closable="false"
                    show-icon
                    :title="internshipState.message"
                  />
                  <el-alert
                    v-else-if="internshipState.savedMessage"
                    type="success"
                    :closable="true"
                    show-icon
                    :title="internshipState.savedMessage"
                    @close="internshipState.savedMessage = ''"
                  />

                  <OperationDialog
                    v-if="focusedWindowId === win.id"
                    :visible="Boolean(internshipState.dialog.type)"
                    :title="internshipState.dialog.title"
                    :busy="internshipState.loading"
                    :dialog-class="{
                        'history-dialog': baseWorkflowDialog || baseUsageDetail,
                        'task-detail-dialog': editingBaseApplication || (internshipState.dialog.entity !== 'base_transfer' && ['catalog', 'baseAction', 'arrangementDetail', 'planDetail', 'implementationDetail', 'base', 'contentDetail', 'planImport', 'baseImport'].includes(internshipState.dialog.type)),
                        'internship-complex-dialog': editingBaseApplication || ['catalog', 'planDetail', 'implementationDetail', 'base', 'planImport', 'baseImport'].includes(internshipState.dialog.type),
                    }"
                    @close="closeInternshipDialog"
                  >

                      <BaseApplicationAction
                        v-if="internshipState.dialog.type === 'baseAction'"
                        :row="internshipState.dialog.row"
                        :action="internshipState.dialog.entity"
                        :departments="baseOptions.departments"
                        :request="request"
                        @busy="internshipState.loading = $event"
                        @cancel="closeInternshipDialog"
                        @saved="baseActionSaved"
                      />
                      <InternshipBaseForm
                        v-else-if="internshipState.dialog.type === 'base'"
                        :detail="internshipState.baseDetail"
                        :loading="internshipState.loading"
                        :options="baseOptions"
                        :readonly="internshipState.dialog.readonly"
                        :can-sync-teachers="['super_admin', 'school_admin'].includes(currentRoleType)"
                        @cancel="closeInternshipDialog"
                        @submit="submitInternshipBase"
                      />

                      <InternshipBaseProfile
                        v-else-if="internshipState.dialog.type === 'catalog'"
                        v-model="internshipState.baseDetail.profile"
                        :submitted="internshipState.baseDetail.application"
                        :direct="internshipState.baseDetail.can_direct_edit"
                        v-model:status="internshipState.baseDetail.item.status"
                        :base="internshipState.baseDetail.item"
                        :options="baseOptions"
                        :source="internshipState.baseDetail.source"
                        :statistics="internshipState.baseDetail.reception_stats"
                        :readonly="internshipState.dialog.readonly"
                        :message="internshipState.message"
                        :loading="internshipState.loading"
                        ready
                        @close="closeInternshipDialog"
                        @submit="saveCatalogBase"
                      >
                        <template v-if="internshipState.dialog.entity === 'base_application'">
                          <div class="submission-meta">
                            <el-tag :type="statusTagType(internshipState.dialog.row.status)">申报{{ statusText(internshipState.dialog.row.status) }}</el-tag>
                            <span>提交人 {{ internshipState.dialog.row.submitter_name || '—' }}</span>
                            <span>创建时间 {{ internshipState.dialog.row.created_at || '—' }}</span>
                            <span>{{ internshipState.dialog.row.profile_json ? '申报资料 · 接纳人数按当前统计显示' : '旧申报未保存完整资料，以下展示当前基地资料' }}</span>
                          </div>
                        </template>
                        <template #review>
                          <WorkflowHistory v-for="entity in baseDetailWorkflows(true)" :key="entity" :entity-type="entity" collapse-snapshots
                            :entity-id="internshipState.dialog.row.id" :account-id="businessAccountId" :request="request" :backend-url="backendUrl" @updated="refreshInternshipPlanWorkflow" />
                        </template>
                        <template v-if="internshipState.dialog.entity === 'base_application'" #history>
                          <div v-if="internshipState.dialog.row.attachments?.length" class="submission-meta">
                            <strong>申报附件</strong>
                            <el-button v-for="file in internshipState.dialog.row.attachments" :key="file.file_id" link type="primary" @click="previewFile(file)">预览 {{ file.name }}</el-button>
                          </div>
                          <div v-if="!internshipState.dialog.row.profile_json" class="legacy-application">
                            <strong>原申报内容</strong>
                            <div class="rich-content-view" v-html="safeRichHtml(internshipState.dialog.row.content)" />
                          </div>
                          <WorkflowHistory v-for="entity in baseDetailWorkflows(false)" :key="entity" :entity-type="entity" collapse-snapshots
                            :entity-id="internshipState.dialog.row.id" :account-id="businessAccountId" :request="request" :backend-url="backendUrl" @updated="refreshInternshipPlanWorkflow" />
                        </template>
                        <template v-if="canReviewBaseDetail" #actions>
                          <el-button type="primary" :loading="internshipState.loading" @click="reviewBaseFlow(internshipState.dialog.row, 'accept')">一键通过</el-button>
                        </template>
                      </InternshipBaseProfile>

                      <InternshipBaseProfile
                        v-else-if="editingBaseApplication"
                        v-model="internshipState.baseFlowForm.profile"
                        :base="internshipState.baseDetail.item"
                        :options="baseOptions"
                        :message="internshipState.message"
                        :source="internshipState.baseDetail.source"
                        :statistics="internshipState.baseDetail.reception_stats"
                        :ready="!!internshipState.baseDetail.item && !internshipState.baseDetail.disabled_reason"
                        :loading="internshipState.loading || internshipState.baseFlowBaseLoading"
                        application
                        @close="closeInternshipDialog"
                        @submit="submitBaseFlow"
                      >
                        <label class="picker">
                          <FormFieldLabel :required="true">实习基地</FormFieldLabel>
                          <el-select-v2 v-model="internshipState.baseFlowForm.base_id" filterable clearable
                            :disabled="internshipState.loading || internshipState.baseFlowBaseLoading" placeholder="请选择尚未申报的基地" no-data-text="暂无可申报的基地" no-match-text="没有匹配的可申报基地" :options="applicationBaseOptions"
                            @change="loadBaseFlowBaseAvailability()" />
                        </label>
                      </InternshipBaseProfile>

                      <InternshipPlanDetail
                        v-else-if="internshipState.dialog.type === 'planDetail'"
                        :can-manage="canManageInternshipPlan"
                        :plan="internshipState.planDetail"
                        :status-tag-type="statusTagType"
                        :status-text="statusText"
                        @add-task="openTaskFromPlan"
                        @close="closeInternshipDialog"
                        @edit-plan="openPlanDialog"
                        @edit-task="openArrangementDialog"
                        @implementation="openImplementationDetail"
                      />

                      <InternshipImplementationDetail
                        v-else-if="internshipState.dialog.type === 'implementationDetail'"
                        :can-manage="canManageInternship"
                        :detail="internshipState.implementationDetail"
                        :loading="internshipState.loading"
                        :options="internshipState.options"
                        :status-tag-type="statusTagType"
                        :status-text="statusText"
                        @add-student="bindImplementationStudent"
                        @close="closeInternshipDialog"
                        @edit-task="openArrangementDialog"
                        @export="exportImplementationDocument"
                        @remove-student="unbindImplementationStudent"
                        @save="submitImplementationSheet"
                      />

                      <div v-else-if="internshipState.dialog.type === 'planImport'" class="plan-import-preview">
                        <div class="plan-import-header">
                          <small>逐行确认业务归属；重复记录默认跳过，仅草稿或退回记录可选择更新。</small>
                          <div class="plan-import-summary has-actions">
                            <article><span>原始行</span><strong>{{ internshipState.planImport.summary.source_rows }}</strong></article>
                            <article><span>拆分后</span><strong>{{ internshipState.planImport.summary.preview_rows }}</strong></article>
                            <article><span>错误行</span><strong>{{ internshipState.planImport.summary.error_rows }}</strong></article>
                            <article><span>重复行</span><strong>{{ internshipState.planImport.summary.duplicate_rows }}</strong></article>
                            <el-button size="small" @click="confirmAllPlanImportTypes">确认全部建议分类</el-button>
                          </div>
                        </div>
                        <el-table :width-storage-key="`app:internshipState-planImport-items:${win.module.id}:${win.panel}`" local-pagination :data="internshipState.planImport.items" height="100%" stripe size="small">
                          <el-table-column prop="row_number" label="行" width="62" fixed="left" />
                          <el-table-column prop="course_name" label="课程名称" min-width="170" fixed="left" />
                          <el-table-column prop="category_name" label="实习类别" width="110" />
                          <el-table-column label="归属范围" width="150">
                            <template #default="{ row }">{{ `${planScopeLabel(row)}：${planScopeName(row) || '-'}` }}</template>
                          </el-table-column>
                          <el-table-column prop="dep_name" label="学院" min-width="130" />
                          <el-table-column prop="profession_name" label="专业" min-width="150" />
                          <el-table-column prop="internship_credit" label="实习学分" width="90" />
                          <el-table-column label="业务归属" width="150">
                            <template #header><FormFieldLabel :required="true">业务归属</FormFieldLabel></template>
                            <template #default="{ row }">
                              <el-select v-model="row.business_type" size="small" :disabled="Boolean(row.errors?.length)" placeholder="请选择业务归属">
                                <el-option v-for="item in internshipState.planImport.business_types" :key="item.value" :label="item.label" :value="item.value" />
                              </el-select>
                            </template>
                          </el-table-column>
                          <el-table-column label="确认" width="78">
                            <template #header><FormFieldLabel :required="true">确认</FormFieldLabel></template>
                            <template #default="{ row }"><el-switch v-model="row.business_type_confirmed" :disabled="Boolean(row.errors?.length)" /></template>
                          </el-table-column>
                          <el-table-column label="重复处理" width="120">
                            <template #header><FormFieldLabel :required="false">重复处理</FormFieldLabel></template>
                            <template #default="{ row }">
                              <el-select v-if="row.duplicate" v-model="row.duplicate_action" size="small" placeholder="请选择重复处理方式">
                                <el-option label="跳过" value="skip" />
                                <el-option v-if="['draft', 'modify'].includes(row.duplicate.status)" label="更新草稿" value="update" />
                              </el-select>
                              <span v-else>-</span>
                            </template>
                          </el-table-column>
                          <el-table-column label="校验结果" min-width="220">
                            <template #default="{ row }">
                              <span v-if="row.errors?.length" class="import-error-text">{{ row.errors.join('；') }}</span>
                              <span v-else-if="row.duplicate">重复：{{ statusText(row.duplicate.status) }}</span>
                              <span v-else class="import-ok-text">可导入</span>
                            </template>
                          </el-table-column>
                        </el-table>
                      </div>

                      <div v-else-if="internshipState.dialog.type === 'baseImport'" class="plan-import-preview">
                        <div class="plan-import-header">
                          <el-alert type="warning" :closable="false" show-icon
                            title="同名基地将更新，表中空白会清空对应旧值。导入仅维护基地列表，不发起申报，不更改历史接纳人数。" />
                          <div class="base-import-actions">
                            <span>{{ internshipState.baseImport.file?.name || '实习基地汇总表' }}</span>
                            <el-button :icon="Download" :disabled="internshipState.loading" @click="downloadBaseImportTemplate">下载模板</el-button>
                            <el-button :icon="Upload" :disabled="internshipState.loading" @click="chooseBaseImportExcel">重新选择文件</el-button>
                          </div>
                          <div class="plan-import-summary">
                            <article><span>基地资料</span><strong>{{ internshipState.baseImport.summary.source_rows }}</strong></article>
                            <article><span>错误行</span><strong>{{ internshipState.baseImport.summary.error_rows }}</strong></article>
                            <article><span>警告行</span><strong>{{ internshipState.baseImport.summary.warning_rows }}</strong></article>
                            <article><span>更新基地</span><strong>{{ internshipState.baseImport.summary.duplicate_rows }}</strong></article>
                          </div>
                          <el-alert
                            v-if="internshipState.message"
                            type="error"
                            :closable="false"
                            show-icon
                            :title="internshipState.message"
                          />
                          <el-alert
                            v-if="!internshipState.baseImport.can_confirm"
                            type="error"
                            :closable="false"
                            show-icon
                            title="存在错误行，确认时可选择跳过错误行，只导入有效基地资料"
                          />
                        </div>
                        <el-table :width-storage-key="`app:internshipState-baseImport-items:${win.module.id}:${win.panel}`" local-pagination :data="internshipState.baseImport.items" height="100%" stripe size="small" row-key="row_number" v-loading="internshipState.loading">
                          <el-table-column prop="row_number" label="行" width="62" fixed="left" />
                          <el-table-column prop="base_name" label="基地名称" min-width="210" fixed="left" />
                          <el-table-column prop="declaration_year" label="申报年份" width="92" />
                          <el-table-column prop="dep_name" label="学院" min-width="130" />
                          <el-table-column label="服务专业" min-width="220">
                            <template #default="{ row }">{{ (row.profession_names || []).join('、') || '-' }}</template>
                          </el-table-column>
                          <el-table-column prop="company_name" label="合作或依托单位" min-width="210" />
                          <el-table-column prop="base_category" label="基地类别" min-width="150" />
                          <el-table-column prop="base_level" label="基地类型" width="100" />
                          <el-table-column label="校验结果" width="300" fixed="right">
                            <template #default="{ row }">
                              <div v-if="row.errors?.length || row.warnings?.length" class="import-validation-message">
                                <p v-for="(message, index) in row.errors || []" :key="`error-${index}`" class="import-error-text">错误：{{ message }}</p>
                                <p v-for="(message, index) in row.warnings || []" :key="`warning-${index}`" class="import-warning-text">警告：{{ message }}</p>
                              </div>
                              <span v-if="!row.errors?.length" class="import-ok-text">{{ row.duplicate?.base_id ? '更新基地' : '新增基地' }}</span>
                            </template>
                          </el-table-column>
                        </el-table>
                      </div>

                      <WorkflowHistory v-else-if="internshipState.dialog.type === 'workflow'" :entity-type="internshipState.dialog.entity"
                        :entity-id="internshipState.dialog.row.id" :initial-decision="internshipState.dialog.status"
                        :account-id="businessAccountId" :request="request" :backend-url="backendUrl" @updated="refreshInternshipPlanWorkflow" />

                      <div v-else-if="internshipState.dialog.type === 'contentDetail'" class="content-detail-view">
                        <el-alert v-if="canReviewBaseDetail && internshipState.message" :title="internshipState.message" type="error" :closable="false" show-icon />
                        <div v-if="internshipState.dialog.facts" class="base-usage-facts">
                          <div v-for="field in internshipState.dialog.facts" :key="field.label"><span>{{ field.label }}</span>{{ detailFieldText(field.value) }}</div>
                        </div>
                        <section v-for="field in internshipState.dialog.fields || []" :key="field.label">
                          <span>{{ field.label }}</span>
                          <div v-if="field.rich" class="rich-content-view" v-html="safeRichHtml(field.value)" />
                          <div v-else-if="field.file" class="material-detail-file">
                            <el-button
                              v-if="field.value?.url"
                              :icon="FileText"
                              type="primary"
                              plain
                              @click="openFileUrl(field.value)"
                            >
                              {{ field.value.name || '查看附件' }}
                            </el-button>
                            <span v-else>{{ field.value?.name || '未上传附件' }}</span>
                          </div>
                          <pre v-else>{{ detailFieldText(field.value) }}</pre>
                        </section>
                      </div>

                      <div v-else-if="internshipState.dialog.type === 'syllabusGuide'" class="operation-form single syllabus-guide-form">
                        <label>
                          <FormFieldLabel :required="true" help="先选择实习任务，再填写材料并保存草稿或发布。">实习任务</FormFieldLabel>
                          <el-select-v2
                            v-model="internshipState.syllabusGuideForm.arrangement_id"
                            filterable
                            placeholder="请选择实习任务"
                            @change="handleSyllabusGuideArrangementChange"
                           :options="(internshipState.options.arrangements).map(arrangement => ({ label: internshipArrangementLabel(arrangement), value: arrangement.id }))" />
                        </label>
                        <label>
                          <FormFieldLabel :required="true">材料名称</FormFieldLabel>
                          <input
                            v-model="internshipState.syllabusGuideForm.title"
                            :placeholder="`请输入${syllabusGuideTypeName(internshipState.syllabusGuideForm.document_type)}名称`"
                            maxlength="180"
                          >
                        </label>
                        <label class="span-2">
                          <FormFieldLabel :required="false">材料内容</FormFieldLabel>
                          <textarea
                            v-model="internshipState.syllabusGuideForm.content"
                            rows="10"
                            maxlength="20000"
                            :placeholder="`请输入${syllabusGuideTypeName(internshipState.syllabusGuideForm.document_type)}内容`"
                          />
                          <small class="material-content-counter">{{ textLength(internshipState.syllabusGuideForm.content) }}/20000</small>
                        </label>
                        <label class="span-2">
                          <FormFieldLabel :required="false" help="可上传 Word、PDF 等材料附件。">材料附件</FormFieldLabel>
                          <div class="material-file-row">
                            <button
                              v-if="internshipState.syllabusGuideForm.file"
                              type="button"
                              class="material-file-link"
                              :disabled="!internshipState.syllabusGuideForm.file.url"
                              @click="openFileUrl(internshipState.syllabusGuideForm.file)"
                            >
                              <FileText :size="17" />
                              <span>{{ internshipState.syllabusGuideForm.file.name }}</span>
                            </button>
                            <span v-else>支持 Word、PDF 等常用材料格式</span>
                            <div>
                              <el-button
                                v-if="internshipState.syllabusGuideForm.file_id"
                                text
                                @click="clearSyllabusGuideFile"
                              >
                                移除
                              </el-button>
                              <el-button :icon="Upload" :loading="internshipState.syllabusGuideUploading" @click="chooseSyllabusGuideFile">
                                {{ internshipState.syllabusGuideForm.file_id ? '更换附件' : '上传附件' }}
                              </el-button>
                            </div>
                          </div>
                        </label>
                      </div>

                      <div v-else-if="internshipState.dialog.type === 'arrangement'" class="operation-form">
                        <small class="span-2">按计划、教师、班级和日期填写任务。已有生效任务的变更需经审核后生效。</small>
                        <label>
                          <FormFieldLabel :required="true" help="先选择计划，年级或届次、学院和专业自动带出。">实习计划</FormFieldLabel>
                          <el-select-v2 v-model="internshipState.arrangementForm.plan_id" clearable filterable placeholder="请选择实习计划" @change="handleArrangementPlanChange" :options="(arrangementPlanOptions()).map(plan => ({ label: internshipPlanLabel(plan), value: plan.id }))" />
                        </label>
                        <label><FormFieldLabel :required="true">任务标题</FormFieldLabel><input v-model="internshipState.arrangementForm.title"></label>
                        <label><FormFieldLabel :required="true" help="同一计划下不可重复。">任务编号</FormFieldLabel><input v-model="internshipState.arrangementForm.task_no" placeholder="同一计划下唯一"></label>
                        <label><FormFieldLabel :required="false">批次</FormFieldLabel><input v-model="internshipState.arrangementForm.batch_no"></label>
                        <!-- 暂时隐藏学期输入，后续需要时恢复。 -->
                        <!--
                        <label><span>学期</span><input v-model="internshipState.arrangementForm.semester"></label>
                        -->
                        <label>
                          <span>{{ planScopeLabel(arrangementSelectedPlan()) }}</span>
                          <input :value="planScopeName(arrangementSelectedPlan())" disabled>
                        </label>
                        <label>
                          <span>学院</span>
                          <el-select-v2 v-model="internshipState.arrangementForm.dep_id" filterable disabled placeholder="选择计划后自动带出学院" :options="arrangementDepartmentOptions()" :props="{ label: 'dep_name', value: 'dep_id' }" />
                        </label>
                        <label>
                          <span>专业</span>
                          <el-select-v2 v-model="internshipState.arrangementForm.profession_id" filterable disabled placeholder="选择计划后自动带出专业" :options="arrangementProfessionOptions()" :props="{ label: 'profession_name', value: 'profession_id' }" />
                        </label>
                        <label>
                          <FormFieldLabel :required="true">负责老师</FormFieldLabel>
                          <el-select-v2 v-model="internshipState.arrangementForm.teacher_id" clearable filterable placeholder="请选择负责老师" :options="arrangementTeacherOptions()" :props="{ label: 'teacher_name', value: 'teacher_id' }" />
                        </label>
                        <label>
                          <FormFieldLabel :required="true" help="至少选择一个班级，保存后同步任务学生范围。">任务班级</FormFieldLabel>
                          <el-select-v2 v-model="internshipState.arrangementForm.class_ids" multiple collapse-tags collapse-tags-tooltip filterable placeholder="请选择任务班级" :options="arrangementClassOptions()" :props="{ label: 'class_name', value: 'class_id' }" />
                        </label>
                        <label><FormFieldLabel :required="false">学分</FormFieldLabel><input v-model="internshipState.arrangementForm.credit" type="number" min="0" step="0.5"></label>
                        <label>
                          <FormFieldLabel :required="false">基地</FormFieldLabel>
                          <el-select-v2 v-model="internshipState.arrangementForm.base_id" clearable filterable placeholder="请选择实习基地" :options="internshipState.options.bases" :props="{ label: 'name', value: 'id' }" />
                        </label>
                        <label>
                          <FormFieldLabel :required="false" help="默认专业校外实习，可按任务调整。">类型</FormFieldLabel>
                          <el-select v-model="internshipState.arrangementForm.type" placeholder="请选择实习类型">
                            <el-option v-for="type in internshipState.options.types" :key="type" :label="arrangementTypeText(type)" :value="type" />
                          </el-select>
                        </label>
                        <label>
                          <FormFieldLabel :required="false" help="默认集中组织。">组织方式</FormFieldLabel>
                          <el-select v-model="internshipState.arrangementForm.organize_mode" placeholder="请选择组织方式">
                            <el-option v-for="mode in internshipState.options.organize_modes" :key="mode" :label="organizeModeText(mode)" :value="mode" />
                          </el-select>
                        </label>
                        <label><FormFieldLabel :required="true">开始日期</FormFieldLabel><input v-model="internshipState.arrangementForm.start_date" type="date"></label>
                        <label><FormFieldLabel :required="true" help="不得早于开始日期。">结束日期</FormFieldLabel><input v-model="internshipState.arrangementForm.end_date" type="date"></label>
                        <label><FormFieldLabel :required="false">地点</FormFieldLabel><input v-model="internshipState.arrangementForm.location"></label>
                        <label class="span-2">
                          <FormFieldLabel :required="false">任务说明</FormFieldLabel>
                          <textarea v-model="internshipState.arrangementForm.description" rows="3" />
                        </label>
                        <label v-if="internshipState.arrangementForm.id" class="span-2">
                          <FormFieldLabel :required="Boolean(internshipState.arrangementForm.id) &amp;&amp; !['draft', 'modify', 'wait'].includes(String(internshipState.arrangementForm.status || ''))" help="已生效任务的调整需提交变更申请，审核后生效。">变更申请原因</FormFieldLabel>
                          <textarea v-model="internshipState.arrangementForm.change_reason" rows="3" placeholder="已存在任务调整后需审核通过才会生效" />
                        </label>
                      </div>

                      <div v-else-if="internshipState.dialog.type === 'plan'" class="operation-form single">
                        <small>先选择类别与归属范围，再填写课程信息。保存草稿后可继续编辑，提交审核后等待审批。</small>
                        <small>{{ planApprovalHint(internshipState.dialog.row) }}</small>
                        <!-- 暂时隐藏学期输入，后续需要时恢复。 -->
                        <!--
                        <label>
                          <span>学期</span>
                          <input v-model="internshipState.planForm.semester">
                        </label>
                        -->
                        <label>
                          <FormFieldLabel :required="true" help="类别决定使用年级或毕业届次。">实习类别</FormFieldLabel>
                          <el-select v-model="internshipState.planForm.category_id" filterable placeholder="请选择实习类别" @change="handlePlanCategoryChange">
                            <el-option v-for="category in internshipState.options.internship_categories" :key="category.id" :label="category.name" :value="category.id" />
                          </el-select>
                        </label>
                        <label>
                          <FormFieldLabel :required="true">课程名称</FormFieldLabel>
                          <input v-model="internshipState.planForm.course_name" maxlength="180">
                        </label>
                        <label>
                          <FormFieldLabel :required="false">课程代码</FormFieldLabel>
                          <input v-model="internshipState.planForm.course_code" maxlength="120">
                        </label>
                        <label v-if="selectedPlanCategory()?.scope_type !== 'cohort'">
                          <FormFieldLabel :required="true">年级</FormFieldLabel>
                          <el-select v-model="internshipState.planForm.grade_id" filterable placeholder="请选择年级" @change="handlePlanGradeChange">
                            <el-option v-for="grade in internshipState.options.grades" :key="grade.grade_id" :label="grade.grade_name" :value="grade.grade_id" />
                          </el-select>
                        </label>
                        <label v-else>
                          <FormFieldLabel :required="true">毕业届次</FormFieldLabel>
                          <el-select v-model="internshipState.planForm.graduation_cohort_id" filterable placeholder="请选择毕业届次">
                            <el-option v-for="cohort in internshipState.options.graduation_cohorts" :key="cohort.cohort_id" :label="cohort.cohort_name" :value="cohort.cohort_id" />
                          </el-select>
                        </label>
                        <label>
                          <FormFieldLabel :required="true">学院</FormFieldLabel>
                          <el-select-v2 v-model="internshipState.planForm.dep_id" filterable placeholder="请选择学院" @change="handlePlanDepartmentChange" :options="internshipState.options.departments" :props="{ label: 'dep_name', value: 'dep_id' }" />
                        </label>
                        <label>
                          <FormFieldLabel :required="true" :help="selectedPlanCategory()?.scope_type === 'cohort' ? '须属于所选学院。' : '须与所选学院及年级一致。'">专业</FormFieldLabel>
                          <el-select-v2 v-model="internshipState.planForm.profession_id" filterable :disabled="!internshipState.planForm.dep_id || (selectedPlanCategory()?.scope_type !== 'cohort' &amp;&amp; !internshipState.planForm.grade_id)" placeholder="请选择专业" :options="planProfessionOptions()" :props="{ label: 'profession_name', value: 'profession_id' }" />
                        </label>
                        <label><FormFieldLabel :required="false" help="非负数，最多两位小数。">学分</FormFieldLabel><input v-model="internshipState.planForm.credit" type="number" min="0" step="0.01"></label>
                        <label>
                          <FormFieldLabel :required="false" help="默认按任务平均，可按课程要求调整。">成绩规则</FormFieldLabel>
                          <el-select v-model="internshipState.planForm.score_rule" placeholder="请选择成绩规则">
                            <el-option label="按任务平均" value="average" />
                            <el-option label="按任务累计" value="sum" />
                            <el-option label="按权重核定" value="weighted" />
                            <el-option label="人工核定" value="manual" />
                          </el-select>
                        </label>
                        <label>
                          <FormFieldLabel :required="false">计划内容</FormFieldLabel>
                          <textarea v-model="internshipState.planForm.content" rows="8" />
                        </label>
                      </div>

                      <div v-else-if="internshipState.dialog.type === 'score'" class="operation-form">
                        <label>
                          <FormFieldLabel :required="true">学生</FormFieldLabel>
                          <el-select
                            v-model="internshipState.scoreForm.pair_id"
                            filterable
                            remote
                            reserve-keyword
                            :remote-method="searchScorePairs"
                            :loading="internshipState.scorePairLoading"
                            placeholder="搜索学生、学号或任务"
                            @change="selectScorePair"
                          >
                            <el-option
                              v-for="pair in internshipState.lists.pairs.items"
                              :key="pair.id"
                              :label="`${pair.student_name} / ${pair.arrangement_title}`"
                              :value="pair.id"
                            />
                          </el-select>
                        </label>
                        <label><FormFieldLabel :required="false" help="0 至 100 分；任务成绩至少填写一项。">签到成绩</FormFieldLabel><input v-model="internshipState.scoreForm.sign_in_score" type="number"></label>
                        <label><FormFieldLabel :required="false" help="0 至 100 分。">日志成绩</FormFieldLabel><input v-model="internshipState.scoreForm.journal_score" type="number"></label>
                        <label><FormFieldLabel :required="false" help="0 至 100 分。">报告成绩</FormFieldLabel><input v-model="internshipState.scoreForm.report_score" type="number"></label>
                        <label><span>企业成绩</span><input v-model="internshipState.scoreForm.enterprise_score" type="number" disabled placeholder="毕业实习由企业评价自动写入"></label>
                        <label><FormFieldLabel :required="false">评语</FormFieldLabel><input v-model="internshipState.scoreForm.comment"></label>
                      </div>

                      <div v-else-if="internshipState.dialog.type === 'courseScore'" class="operation-form single">
                        <p>{{ internshipState.dialog.description }}</p>
                        <label><FormFieldLabel :required="true" help="填写 0 至 100 分的核定成绩。">课程成绩</FormFieldLabel><input v-model="internshipState.courseScoreForm.score_value" type="number" min="0" max="100" step="0.1"></label>
                        <label>
                          <FormFieldLabel :required="false">核定说明</FormFieldLabel>
                          <textarea v-model="internshipState.courseScoreForm.remark" rows="4" maxlength="1000" />
                        </label>
                      </div>

                      <div v-else-if="internshipState.dialog.type === 'baseFlow'" class="operation-form">
                        <el-alert v-if="internshipState.message" class="span-2" type="error" :closable="false" show-icon :title="internshipState.message" />
                        <label v-if="internshipState.baseFlowForm.type !== 'usage'">
                          <span>流程类型</span>
                          <el-select v-model="internshipState.baseFlowForm.type" disabled placeholder="请选择流程类型">
                            <el-option v-for="item in baseFlowTypes" :key="item.value" :label="item.label" :value="item.value" />
                          </el-select>
                        </label>
                        <label>
                          <FormFieldLabel :required="true" help="选择后自动显示基地资料。">实习基地</FormFieldLabel>
                          <el-select-v2 v-model="internshipState.baseFlowForm.base_id" clearable filterable placeholder="请选择实习基地" :options="baseFlowBaseOptions" :props="{ label: 'name', value: 'id' }" @change="loadBaseFlowBaseAvailability()" />
                        </label>
                        <label>
                          <FormFieldLabel :required="false" help="可跨学院选择，留空时使用基地所属学院。">{{ internshipState.baseFlowForm.type === 'usage' ? '本次使用学院' : '学院' }}</FormFieldLabel>
                          <el-select-v2 v-model="internshipState.baseFlowForm.dep_id" clearable filterable placeholder="默认使用基地所属学院" :options="baseOptions.departments" :props="{ label: 'dep_name', value: 'dep_id' }" />
                        </label>
                        <template v-if="internshipState.baseFlowForm.type === 'usage'">
                          <p v-if="internshipState.baseFlowBaseLoading" class="span-2">正在读取基地资料…</p>
                          <div v-else-if="internshipState.baseDetail.item" class="base-usage-facts span-2">
                            <div><span>基地所属学院</span>{{ internshipState.baseDetail.item.dep_name || '未维护' }}</div>
                            <div><span>基地负责人</span>{{ internshipState.baseDetail.profile?.manager_name || internshipState.baseDetail.item.manager_name || '未维护' }}</div>
                            <div><span>合作单位</span>{{ internshipState.baseDetail.profile?.company_name || internshipState.baseDetail.item.company_name || '未维护' }}</div>
                            <div><span>基地地址</span>{{ internshipState.baseDetail.item.address || '未维护' }}</div>
                            <small class="span-2">基地资料仅供查看，如需修改请到「基地列表」或「基地申报」。</small>
                          </div>
                        </template>
                        <label>
                          <FormFieldLabel :required="true">标题</FormFieldLabel>
                          <input v-model="internshipState.baseFlowForm.title" maxlength="180">
                        </label>
                        <label v-if="internshipState.baseFlowForm.type === 'usage'">
                          <FormFieldLabel :required="false">使用类型</FormFieldLabel>
                          <input v-model="internshipState.baseFlowForm.usage_type" maxlength="80" placeholder="文件制度、基地运行等">
                        </label>
                        <label v-if="internshipState.baseFlowForm.type === 'result'">
                          <FormFieldLabel :required="false">成果类型</FormFieldLabel>
                          <input v-model="internshipState.baseFlowForm.result_type" placeholder="成果、运行数据等">
                        </label>
                        <label v-if="internshipState.baseFlowForm.type === 'expense'">
                          <FormFieldLabel :required="false">费用金额</FormFieldLabel>
                          <input v-model="internshipState.baseFlowForm.amount" type="number">
                        </label>
                        <label class="span-2">
                          <FormFieldLabel :required="false">内容</FormFieldLabel>
                          <textarea v-model="internshipState.baseFlowForm.content" rows="7" maxlength="10000" />
                        </label>
                      </div>

                      <div v-else-if="internshipState.dialog.type === 'arrangementDetail'" class="operation-form single">
                        <section class="task-detail-view">
                          <div class="task-detail-grid">
                            <article>
                              <span>课程计划</span>
                              <strong>{{ internshipState.arrangementDetail.item?.course_name || '-' }}</strong>
                            </article>
                            <article>
                              <span>负责老师</span>
                              <strong>{{ internshipState.arrangementDetail.item?.teacher_name || '-' }}</strong>
                            </article>
                            <article>
                              <span>任务编号</span>
                              <strong>{{ internshipState.arrangementDetail.item?.task_no || '-' }}</strong>
                            </article>
                            <article>
                              <span>批次</span>
                              <strong>{{ internshipState.arrangementDetail.item?.batch_no || '-' }}</strong>
                            </article>
                            <article>
                              <span>时间</span>
                              <strong>{{ dateRangeText(internshipState.arrangementDetail.item?.start_date, internshipState.arrangementDetail.item?.end_date) }}</strong>
                            </article>
                            <article>
                              <span>地点</span>
                              <strong>{{ internshipState.arrangementDetail.item?.location || '-' }}</strong>
                            </article>
                            <article>
                              <span>绑定班级</span>
                              <strong>{{ internshipState.arrangementDetail.classes.length }} 个</strong>
                            </article>
                            <article>
                              <span>绑定学生</span>
                              <strong>{{ internshipState.arrangementDetail.students.length }} 人</strong>
                            </article>
                          </div>
                          <div class="task-detail-section">
                            <header>
                              <strong>绑定班级</strong>
                              <small>{{ internshipState.arrangementDetail.classes.length }} 个</small>
                            </header>
                            <el-table :width-storage-key="`app:internshipState-arrangementDetail-classes:${win.module.id}:${win.panel}`" local-pagination :data="internshipState.arrangementDetail.classes" max-height="220" stripe>
                              <el-table-column type="index" label="序号" width="66" align="center" />
                              <el-table-column prop="class_name" label="班级" min-width="150" />
                              <el-table-column prop="class_num" label="班号" width="120" />
                              <el-table-column prop="student_count_snapshot" label="学生数" width="90" />
                            </el-table>
                          </div>
                          <div class="task-detail-section">
                            <header>
                              <strong>绑定学生</strong>
                              <small>{{ internshipState.arrangementDetail.students.length }} 人</small>
                            </header>
                            <el-table :width-storage-key="`app:internshipState-arrangementDetail-students:${win.module.id}:${win.panel}`" local-pagination :data="internshipState.arrangementDetail.students" max-height="280" stripe>
                              <el-table-column type="index" label="序号" width="66" align="center" />
                              <el-table-column prop="student_name" label="学生" width="120" />
                              <el-table-column prop="student_num" label="学号" width="130" />
                              <el-table-column prop="class_name" label="班级" min-width="150" />
                              <el-table-column prop="teacher_name" label="负责老师" width="120" />
                              <el-table-column label="评分状态" width="100">
                                <template #default="{ row }">
                                  <el-tag :type="row.final_score !== null && row.final_score !== undefined ? 'success' : 'warning'">
                                    {{ row.final_score !== null && row.final_score !== undefined ? '已评分' : '待评分' }}
                                  </el-tag>
                                </template>
                              </el-table-column>
                              <el-table-column prop="final_score" label="总评" width="90" />
                              <el-table-column prop="score_teacher_name" label="评分人" width="120" />
                              <el-table-column prop="status" label="状态" width="90">
                                <template #default="{ row }">
                                  <el-tag :type="statusTagType(row.status)">{{ statusText(row.status) }}</el-tag>
                                </template>
                              </el-table-column>
                            </el-table>
                          </div>
                        </section>
                      </div>

                      <div v-else-if="['review', 'reopen'].includes(internshipState.dialog.type)" class="operation-form single">
                        <p>{{ internshipState.dialog.description }}</p>
                        <label v-if="internshipState.dialog.type === 'review'">
                          <FormFieldLabel :required="true">审核结论</FormFieldLabel>
                          <el-segmented v-model="internshipState.dialog.status" :options="reviewStatusOptions(internshipState.dialog.entity)" />
                        </label>
                        <label>
                          <FormFieldLabel :required="internshipState.dialog.type === 'reopen'" :submit-required="internshipState.dialog.type !== 'reopen' &amp;&amp; Number(reviewRule(internshipState.dialog.entity, internshipState.dialog.status).min || 0) &gt; 0" help="字数要求随审核结论变化；保存审核草稿时可先留空。">{{ internshipState.dialog.type === 'reopen' ? '修改理由' : (isRejectReviewStatus(internshipState.dialog.status) ? '退回原因' : '审核意见') }}</FormFieldLabel>
                          <textarea
                            v-model="internshipState.dialog.reason"
                            rows="5"
                            :maxlength="reviewRuleMax(internshipState.dialog.entity, internshipState.dialog.status)"
                            @input="trimReviewReasonMax"
                          />
                          <small class="review-counter">
                            <span>{{ reviewRuleText(internshipState.dialog.entity, internshipState.dialog.status, internshipState.dialog.type === 'reopen' ? '修改理由' : null) }}</span>
                            <span>{{ reviewReasonLength }}/{{ reviewRuleMaxText(internshipState.dialog.entity, internshipState.dialog.status) }}</span>
                          </small>
                        </label>
                      </div>

                      <div v-else-if="internshipState.dialog.type === 'timeline'" class="operation-form single">
                        <div class="timeline-view">
                          <section
                            v-for="(cycle, index) in internshipTimelineCycles"
                            :key="timelineCycleKey(cycle, index)"
                            class="timeline-cycle"
                          >
                            <span />
                            <div>
                              <header class="timeline-node-head">
                                <strong>{{ timelineCycleTitle(cycle) }}</strong>
                                <small>{{ timelineCycleTime(cycle) }}</small>
                              </header>
                              <p>{{ timelineCycleContent(cycle) }}</p>
                              <div v-if="cycle.branches?.length" class="timeline-branches">
                                <article
                                  v-for="(branch, branchIndex) in cycle.branches"
                                  :key="timelineBranchKey(branch, branchIndex)"
                                  class="timeline-branch"
                                  :class="{ reopen: isModifyAfterAcceptBranch(branch) }"
                                >
                                  <span />
                                  <div>
                                    <header class="timeline-node-head">
                                      <strong>{{ timelineBranchTitle(branch) }}</strong>
                                      <small>{{ timelineBranchTime(branch) }}</small>
                                    </header>
                                    <p v-if="timelineBranchContent(branch)">{{ timelineBranchContent(branch) }}</p>
                                    <p v-for="review in timelineBranchReviews(branch)" :key="review.id" class="timeline-review">
                                      <span>状态：{{ statusText(review.status) }}</span>
                                      <span>审核意见：{{ review.opinion || '-' }}</span>
                                      <span v-if="review.score !== null && review.score !== undefined">评分：{{ review.score }}</span>
                                    </p>
                                  </div>
                                </article>
                              </div>
                            </div>
                          </section>
                          <small v-if="!internshipTimelineCycles.length">暂无流程记录</small>
                        </div>
                      </div>

                      <footer v-if="!baseWorkflowDialog && !editingBaseApplication && !['base', 'catalog', 'baseAction', 'planDetail', 'implementationDetail'].includes(internshipState.dialog.type)">
                        <el-button @click="closeInternshipDialog">{{ internshipState.dialog.type === 'contentDetail' ? '关闭' : '取消' }}</el-button>
                        <el-button v-if="canReviewBaseDetail" type="primary" :loading="internshipState.loading" @click="reviewBaseFlow(internshipState.dialog.row, 'accept')">一键通过</el-button>
                        <template v-else-if="internshipState.dialog.type === 'plan'">
                          <el-button :disabled="internshipState.loading" :loading="internshipState.loading" @click="submitInternshipPlan('draft')">保存草稿</el-button>
                          <el-button type="primary" :disabled="internshipState.loading" :loading="internshipState.loading" @click="submitInternshipPlan('wait')">提交审核</el-button>
                        </template>
                        <template v-else-if="internshipState.dialog.type === 'arrangement'">
                          <el-button :disabled="internshipState.loading" :loading="internshipState.loading" @click="submitArrangement('draft')">保存草稿</el-button>
                          <el-button type="primary" :disabled="internshipState.loading" :loading="internshipState.loading" @click="submitArrangement('wait')">提交审核</el-button>
                        </template>
                        <template v-else-if="internshipState.dialog.type === 'baseFlow'">
                          <el-button :disabled="internshipState.loading || internshipState.baseFlowBaseLoading || baseUsageBlocked" :loading="internshipState.loading" @click="submitBaseFlow('draft')">保存草稿</el-button>
                          <el-button type="primary" :disabled="internshipState.loading || internshipState.baseFlowBaseLoading || baseUsageBlocked" :loading="internshipState.loading" @click="submitBaseFlow('wait')">提交审核</el-button>
                        </template>
                        <template v-else-if="internshipState.dialog.type === 'syllabusGuide'">
                          <el-button :disabled="internshipState.loading || internshipState.syllabusGuideUploading" :loading="internshipState.loading" @click="submitSyllabusGuide('draft')">保存草稿</el-button>
                          <el-button type="primary" :disabled="internshipState.loading || internshipState.syllabusGuideUploading" :loading="internshipState.loading" @click="submitSyllabusGuide('published')">发布材料</el-button>
                        </template>
                        <template v-else-if="internshipState.dialog.type === 'review'">
                          <el-button :disabled="internshipState.loading" :loading="internshipState.loading" @click="saveInternshipDialogReviewDraft">保存草稿</el-button>
                          <el-button type="primary" :disabled="internshipState.loading" :loading="internshipState.loading" @click="confirmInternshipDialog">提交审核</el-button>
                        </template>
                        <el-button v-else-if="internshipState.dialog.type === 'planImport'" type="warning" :disabled="internshipState.loading" :loading="internshipState.loading" @click="confirmPlanImportPreview">
                          {{ internshipState.planImport.summary.error_rows ? '跳过错误行并导入' : '确认导入' }}
                        </el-button>
                        <el-button v-else-if="internshipState.dialog.type === 'baseImport'" type="warning" :disabled="internshipState.loading || !internshipState.baseImport.summary.valid_rows" :loading="internshipState.loading" @click="confirmBaseImportPreview(true)">
                          {{ internshipState.baseImport.summary.error_rows ? '跳过错误行并导入' : '确认导入' }}
                        </el-button>
                        <el-button v-else-if="!['timeline', 'contentDetail', 'workflow'].includes(internshipState.dialog.type)" type="primary" :disabled="internshipState.loading" :loading="internshipState.loading" @click="confirmInternshipDialog">
                          确认
                        </el-button>
                      </footer>
                  </OperationDialog>

                  <EducationPlanSyncPanel
                    v-if="win.panel === 'educationPlanSync'"
                    :can-configure="['super_admin', 'school_admin'].includes(currentRoleType)"
                    :can-open-education-sync="canShowModule(educationSyncModule)"
                    @open-education-sync="openModule(decorateModule(educationSyncModule), { skipOpenPreference: true })"
                  />

                  <InternshipStudentChangePanel
                    v-else-if="win.panel === 'studentChanges'"
                    :session-key="workspaceContextKey"
                    :role-type="currentRoleType"
                    :options="internshipState.options"
                    :default-filters="internshipDefaultFilters"
                    :can-approve="canApproveInternship"
                  />

                  <EnterpriseEvaluationPanel
                    v-else-if="win.panel === 'enterpriseEvaluations'"
                    :session-key="workspaceContextKey"
                    :options="internshipState.options"
                    :default-filters="internshipDefaultFilters"
                    :can-manage="canManageInternship && isAdminRole"
                    :can-configure="['super_admin', 'school_admin'].includes(currentRoleType)"
                  />

                  <template v-else-if="win.panel === 'overview'">
                    <div class="internship-overview-work">
                      <div class="overview-switch">
                        <button
                          v-for="item in internshipOverviewTabs"
                          :key="item.key"
                          type="button"
                          :class="{ active: activeOverviewTab === item.key }"
                          @click="internshipState.overviewTab = item.key"
                        >
                          <span>{{ item.name }}</span>
                          <small>{{ item.count }}</small>
                        </button>
                      </div>
                      <div v-if="activeOverviewTab === 'metrics'" class="internship-overview">
                        <section v-for="item in internshipOverviewCards" :key="item.name" class="internship-stat" :class="item.theme">
                          <component :is="item.icon" :size="21" />
                          <span>{{ item.name }}</span>
                          <strong>{{ item.value }}</strong>
                        </section>
                      </div>
                      <StudentOwnPanel embedded
                        v-else-if="isStudentRole"
                        :description="studentPanelMeta(activeOverviewTab).description"
                        :empty-text="studentPanelMeta(activeOverviewTab).emptyText"
                        :fields="studentPanelFields(activeOverviewTab)"
                        :loading="internshipState.loading"
                        v-model:pagination="studentPanelList(activeOverviewTab).pagination"
                        :rows="studentPanelList(activeOverviewTab).items"
                        :status-formatter="statusText"
                        :status-tag-type="statusTagType"
                        :timeline-entity="studentTimelineEntity(activeOverviewTab)"
                        :title="studentPanelMeta(activeOverviewTab).title"
                        @page-change="page => loadInternshipPanel(activeOverviewTab, page)"
                        @refresh="refreshInternshipPanel(activeOverviewTab)"
                        @timeline="row => openTimelineDialog(studentTimelineEntity(activeOverviewTab), row)"
                      />
                      <section v-else-if="activeOverviewTab === 'arrangements'" class="internship-card overview-card-single">
                        <header>
                          <strong>近期任务</strong>
                          <ListPagination size="small" :disabled="internshipState.loading" layout="total, prev, pager, next"
                            :current-page="internshipState.lists.arrangements.pagination.page" v-model:page-size="internshipState.lists.arrangements.pagination.page_size"
                            :total="internshipState.lists.arrangements.pagination.total" @current-change="page => loadInternshipPanel('overview', page, 'arrangements')" />
                        </header>
                        <el-table :width-storage-key="`app:internshipState-lists-arrangements-items:${win.module.id}:${win.panel}`" :data="internshipState.lists.arrangements.items" delete-resource="internship.arrangement" @records-deleted="loadInternshipPanel('overview', 1, 'arrangements')" height="100%" stripe>
                          <el-table-column type="index" :index="index => tableSequence(index, internshipState.lists.arrangements.pagination)" label="序号" width="66" align="center" />
                          <el-table-column prop="title" label="任务" min-width="170" />
                          <!-- 暂时隐藏学期列，后续需要时恢复。 -->
                          <!--
                          <el-table-column prop="semester" label="学期" width="130" />
                          -->
                          <el-table-column label="范围" min-width="160">
                            <template #default="{ row }">
                              {{ arrangementScopeText(row) }}
                            </template>
                          </el-table-column>
                          <el-table-column label="状态" width="90">
                            <template #default="{ row }">
                              <el-tag :type="statusTagType(row.status)">{{ statusText(row.status) }}</el-tag>
                            </template>
                          </el-table-column>
                        </el-table>
                      </section>
                      <section v-else class="internship-card overview-card-single">
                        <header>
                          <strong>实习方式申请</strong>
                          <ListPagination size="small" :disabled="internshipState.loading" layout="total, prev, pager, next"
                            :current-page="internshipState.lists.applications.pagination.page" v-model:page-size="internshipState.lists.applications.pagination.page_size"
                            :total="internshipState.lists.applications.pagination.total" @current-change="page => loadInternshipPanel('overview', page, 'applications')" />
                        </header>
                        <el-table :width-storage-key="`app:internshipState-lists-applications-items:${win.module.id}:${win.panel}`" :data="internshipState.lists.applications.items" delete-resource="internship.application" @records-deleted="loadInternshipPanel('overview', 1, 'applications')" height="100%" stripe>
                          <el-table-column type="index" :index="index => tableSequence(index, internshipState.lists.applications.pagination)" label="序号" width="66" align="center" />
                          <el-table-column prop="student_name" label="学生" width="110" />
                          <el-table-column prop="arrangement_title" label="实习任务" min-width="170" />
                          <el-table-column label="状态" width="90">
                            <template #default="{ row }">
                              <el-tag :type="statusTagType(row.status)">{{ statusText(row.status) }}</el-tag>
                            </template>
                          </el-table-column>
                        </el-table>
                      </section>
                    </div>
                  </template>

                  <template v-else-if="isStudentOwnPanel(win.panel)">
                    <StudentOwnPanel
                      :description="studentPanelMeta(win.panel).description"
                      :empty-text="studentPanelMeta(win.panel).emptyText"
                      :fields="studentPanelFields(win.panel)"
                      :loading="internshipState.loading"
                      v-model:pagination="studentPanelList(win.panel).pagination"
                      :rows="studentPanelList(win.panel).items"
                      :status-formatter="statusText"
                      :status-tag-type="statusTagType"
                      :timeline-entity="studentTimelineEntity(win.panel)"
                      :title="studentPanelMeta(win.panel).title"
                      @page-change="page => loadInternshipPanel(win.panel, page)"
                      @refresh="refreshInternshipPanel(win.panel)"
                      @timeline="row => openTimelineDialog(studentTimelineEntity(win.panel), row)"
                    />
                  </template>

                  <el-empty v-else-if="win.module.id === 'companyManage' && isTeacherRole && baseOptions.has_managed_bases === false"
                    role="status" description="暂无您负责的基地">
                    <el-button :loading="internshipState.loading" @click="refreshInternshipPanel(win.panel)">刷新</el-button>
                  </el-empty>
                  <template v-else-if="['baseCatalog', 'baseFlows'].includes(win.panel)">
                    <DataListPanel page-toolbar :delete-resource="win.panel === 'baseCatalog' ? internshipResource(win.panel) : ''"
                      :columns="internshipListConfigs[win.panel].columns"
                      :filters="internshipListConfigs[win.panel].filters"
                      :filter-values="internshipState.filters[win.panel]"

                      :reserve-selection="false"
                      :loading="internshipState.loading"
                      v-model:pagination="internshipState.lists[win.panel].pagination"
                      :rows="internshipState.lists[win.panel].items"
                      :storage-key="dataListStorageKey(win, win.panel)"
                      @filter-change="setInternshipFilter(win.panel, $event)"
                      @page-change="page => loadInternshipPanel(win.panel, page)"
                      @reset="resetInternshipFilters(win.panel)"
                      @search="loadInternshipPanel(win.panel, 1)"

                    >
                      <template #toolbar>
                        <span v-if="win.panel === 'baseFlows'">年度接纳人数按关联学年起始年统计，有已通过的实施表时以审批合计为准。</span>
                        <el-switch v-if="win.panel === 'baseCatalog' && isDirectSchoolAdmin && canManageConfig"
                          :model-value="internshipState.teacherBaseDirectEdit === true" active-text="允许教师直接修改负责的基地"
                          :disabled="internshipState.loading || internshipState.teacherBaseDirectEdit == null" :loading="savingTeacherBaseEdit"
                          title="开启后，已绑定的教师可直接保存自己负责的基地资料。关闭后按原变更流程审批。"
                          :before-change="toggleTeacherBaseEdit" />
                        <el-button v-if="win.panel === 'baseCatalog' && canManageBases" :icon="Plus" @click="openBaseDialog()">
                          新增基地
                        </el-button>
                        <el-button v-if="win.panel === 'baseCatalog' && canManageBases" :icon="Download" :loading="internshipState.loading" @click="downloadBaseImportTemplate">
                          下载模板
                        </el-button>
                        <el-button v-if="win.panel === 'baseCatalog' && canManageBases" :icon="Upload" :loading="internshipState.importing" @click="chooseBaseImportExcel">
                          导入基地
                        </el-button>
                      </template>
                      <template #cell-name="{ row }">
                        <span v-if="win.panel === 'baseCatalog' && (canManageBases || row.can_direct_edit)" class="base-edit-name" role="button" tabindex="0"
                          title="双击编辑基地" @dblclick.stop="openBaseDialog(row)" @keydown.enter.prevent="openBaseDialog(row)">
                          {{ row.name || '未命名基地 #' + row.id }}
                        </span>
                        <span v-else>{{ row.name || '未命名基地 #' + row.id }}</span>
                      </template>
                      <template #cell-status="{ row }">
                        <span v-if="win.panel === 'baseFlows' || isTeacherRole">{{ row.status === 'enabled' ? '启用' : '停用' }}</span>
                        <el-switch v-else :model-value="row.status === 'enabled'" active-text="启用" inactive-text="停用" inline-prompt :width="54" :loading="Boolean(internshipState.baseStatusSaving[row.id])" :disabled="!canManageBases || internshipState.loading || !!row.status_blocked || row.base_state === '非正常'" :title="row.status_blocked || (row.base_state === '非正常' ? '请先修改非正常的基地状态' : '')" :aria-label="`${row.name}启用状态`" :before-change="() => changeBaseAvailability(row.id, row.status === 'enabled' ? 'disabled' : 'enabled', win.panel)" />
                      </template>
                      <template #actions="{ row }">
                        <el-button size="small" type="primary" plain @click="openBaseDialog(row, 'view')">
                          查看
                        </el-button>
                        <el-button v-if="win.panel === 'baseCatalog' && (canManageBases || row.can_direct_edit)" link type="primary" @click="openBaseDialog(row)">
                          编辑
                        </el-button>
                        <el-button v-if="win.panel === 'baseCatalog' && (canManageBases || row.can_direct_edit)" link type="primary" @click="openBaseDialog(row, 'base')">扩展资料</el-button>
                        <el-button v-if="canManageBases && row.base_type === 'long_term'" link type="success" @click="exportBaseDocument(row)">
                          导出 Word
                        </el-button>
                        <el-button v-if="win.panel === 'baseCatalog' && canManageBases" :disabled="row.has_submission_history" :title="row.has_submission_history ? '已有申报记录，须保留原基地' : ''" link type="danger" @click="removeSingleBase(row, win.panel)">
                          删除
                        </el-button>
                      </template>
                    </DataListPanel>
                  </template>

                  <template v-else-if="isBaseManagementFlowPanel(win.panel)">
                    <DataListPanel page-toolbar :delete-resource="internshipResource(win.panel)"
                      :columns="internshipListConfigs[win.panel].columns"
                      :filters="internshipListConfigs[win.panel].filters"
                      :filter-values="internshipState.filters[win.panel]"
                      :loading="internshipState.loading"
                      v-model:pagination="internshipState.lists[win.panel].pagination"
                      :rows="internshipState.lists[win.panel].items"
                      :storage-key="dataListStorageKey(win, win.panel)"
                      @filter-change="setInternshipFilter(win.panel, $event)"
                      @page-change="page => loadInternshipPanel(win.panel, page)"
                      @reset="resetInternshipFilters(win.panel)"
                      @search="loadInternshipPanel(win.panel, 1)"
                    >
                      <template #toolbar>
                        <el-button v-if="win.panel === 'baseApplications' && canManageBases" :icon="Plus" @click="openBaseFlowDialog(null, 'application')">
                          新增申报
                        </el-button>
                        <el-button v-if="win.panel === 'baseUsage' && canManageBases" :icon="Plus" @click="openBaseFlowDialog(null, 'usage')">
                          新增使用记录
                        </el-button>
                      </template>
                      <template #cell-base_name="{ row }">
                        <span v-if="win.panel === 'baseApplications' && (row.can_direct_edit || (canManageBases && row.can_manage_base) || ((canManageBases || isTeacherRole) && row.can_apply))"
                          class="base-edit-name" role="button" tabindex="0" title="双击编辑基地"
                          @dblclick.stop="editApplicationBase(row)" @keydown.enter.prevent="editApplicationBase(row)">
                          {{ row.base_name || '未命名基地 #' + row.base_id }}
                        </span>
                        <span v-else>{{ row.base_name || '—' }}</span>
                      </template>
                      <template #cell-base_status="{ row }">
                        <span>{{ row.base_status === 'enabled' ? '启用' : row.base_status === 'disabled' ? '停用' : '—' }}</span>
                      </template>
                      <template #actions="{ row }">
                        <el-button size="small" type="primary" plain @click="openInternshipContentDetail(win.panel, row)">
                          查看
                        </el-button>
                        <template v-if="win.panel === 'baseApplications'">
                          <el-button v-if="canManageBases && row.can_recall" link type="danger" @click="openBaseAction(row, 'recall')">撤销申报</el-button>
                          <el-button v-if="row.can_direct_edit" link type="primary" @click="editApplicationBase(row)">编辑基地</el-button>
                          <el-button v-if="row.can_direct_edit" link type="primary" @click="openBaseDialog({ id: row.base_id }, 'base', 'baseApplications')">扩展资料</el-button>
                          <el-button v-if="(canManageBases || isTeacherRole) && row.can_apply" link type="primary" @click="openBaseAction(row, 'base_change')">{{ row.exempt ? '免审变更' : '申请变更' }}</el-button>
                          <el-button v-if="isDirectSchoolAdmin && canManageBases && row.can_transfer_department" link type="primary" @click="openBaseAction(row, 'base_transfer')">迁移学院</el-button>
                          <el-button v-if="(canManageBases || isTeacherRole) && row.can_apply" link type="danger" @click="openBaseAction(row, 'base_withdrawal')">{{ row.exempt ? '免审撤销' : '申请撤销' }}</el-button>
                          <el-button v-if="row.change" link type="primary" @click="openBaseAction(row, 'base_change', true)">{{ row.change.can_review ? '审批变更' : '变更记录' }}</el-button>
                          <el-button v-if="row.withdrawal" link type="primary" @click="openBaseAction(row, 'base_withdrawal', true)">{{ row.withdrawal.can_review ? '审批撤销' : '撤销记录' }}</el-button>
                        </template>
                        <el-button v-if="canManageBases && ['draft', 'modify'].includes(row.status)" link type="primary" @click="openBaseFlowDialog(row, baseManagementFlowType(win.panel))">
                          编辑
                        </el-button>
                        <el-button v-if="canReviewRow(row, baseFlowEntity(row))" link type="success" @click="openReviewDialog(baseFlowEntity(row), row, 'accept')">
                          通过
                        </el-button>
                        <el-button v-if="canReviewRow(row, baseFlowEntity(row))" link type="warning" @click="openReviewDialog(baseFlowEntity(row), row, 'modify')">
                          退回
                        </el-button>
                        <el-button v-if="canRequestModification(row, baseFlowEntity(row))" link type="danger" @click="openReopenDialog(baseFlowEntity(row), row)">
                          通过后修改
                        </el-button>
                        <el-button link type="primary" @click="openTimelineDialog(baseFlowEntity(row), row)">
                          记录
                        </el-button>
                      </template>
                    </DataListPanel>
                  </template>

                  <template v-else-if="win.panel === 'arrangements'">
                    <div class="internship-list-only">
                      <DataListPanel page-toolbar :delete-resource="internshipResource('arrangements')"
                        :columns="internshipListConfigs.arrangements.columns"
                        :filters="internshipListConfigs.arrangements.filters"
                        :filter-values="internshipState.filters.arrangements"
                        :loading="internshipState.loading"
                        v-model:pagination="internshipState.lists.arrangements.pagination"
                        :rows="internshipState.lists.arrangements.items"
                        :storage-key="dataListStorageKey(win, 'arrangements')"
                        @filter-change="setInternshipFilter('arrangements', $event)"
                        @page-change="page => loadInternshipPanel('arrangements', page)"
                        @reset="resetInternshipFilters('arrangements')"
                        @search="loadInternshipPanel('arrangements', 1)"
                      >
                        <template #toolbar>
                          <el-button v-if="canManageInternship" :icon="Plus" @click="openArrangementDialog()">
                            新增任务
                          </el-button>
                          <el-button v-if="canManageInternship" :icon="Upload" :loading="internshipState.importing" @click="chooseArrangementImportExcel">
                            导入任务分配
                          </el-button>
                        </template>
                        <template #actions="{ row }">
                          <el-button size="small" type="primary" plain @click="openArrangementDetail(row)">
                            详情
                          </el-button>
                          <el-button size="small" type="success" plain @click="openTimelineDialog('arrangement', row)">
                            记录
                          </el-button>
                          <el-button v-if="canReviewRow(row, 'arrangement')" size="small" type="success" link @click="openReviewDialog('arrangement', row, 'accept')">
                            通过
                          </el-button>
                          <el-button v-if="canReviewRow(row, 'arrangement')" size="small" type="warning" link @click="openReviewDialog('arrangement', row, 'modify')">
                            退回
                          </el-button>
                          <el-button v-if="canRequestModification(row, 'arrangement')" size="small" type="danger" link @click="openReopenDialog('arrangement', row)">
                            通过后修改
                          </el-button>
                          <el-button v-if="canEditArrangementRow(row)" size="small" type="primary" link @click="openArrangementDialog(row)">
                            编辑
                          </el-button>
                        </template>
                      </DataListPanel>
                    </div>
                  </template>

                  <template v-else-if="win.panel === 'arrangementChanges'">
                    <DataListPanel :delete-resource="internshipResource('arrangementChanges')"
                      :columns="internshipListConfigs.arrangementChanges.columns"
                      :filters="internshipListConfigs.arrangementChanges.filters"
                      :filter-values="internshipState.filters.arrangementChanges"
                      :loading="internshipState.loading"
                      v-model:pagination="internshipState.lists.arrangementChanges.pagination"
                      :rows="internshipState.lists.arrangementChanges.items"
                      :storage-key="dataListStorageKey(win, 'arrangementChanges')"
                      @filter-change="setInternshipFilter('arrangementChanges', $event)"
                      @page-change="page => loadInternshipPanel('arrangementChanges', page)"
                      @reset="resetInternshipFilters('arrangementChanges')"
                      @search="loadInternshipPanel('arrangementChanges', 1)"
                    >
                      <template #actions="{ row }">
                        <el-button size="small" type="primary" plain @click="openArrangementDetail(row.arrangement_id)">
                          原任务
                        </el-button>
                        <el-button v-if="row.new_arrangement_id" size="small" type="success" plain @click="openArrangementDetail(row.new_arrangement_id)">
                          生效任务
                        </el-button>
                        <el-button v-if="canReviewRow(row, 'arrangement_change')" link type="primary" @click="openReviewDialog('arrangement_change', row, 'accept')">
                          通过
                        </el-button>
                        <el-button v-if="canReviewRow(row, 'arrangement_change')" link type="warning" @click="openReviewDialog('arrangement_change', row, 'modify')">
                          退回
                        </el-button>
                        <el-button v-if="canManageInternship && ['draft', 'modify'].includes(row.status)" link type="primary" @click="reopenArrangementChangeDialog(row)">
                          重新提交
                        </el-button>
                        <el-button size="small" type="primary" plain @click="openTimelineDialog('arrangement_change', row)">
                          记录
                        </el-button>
                      </template>
                    </DataListPanel>
                  </template>

                  <template v-else-if="win.panel === 'plans'">
                    <DataListPanel page-toolbar :delete-resource="internshipResource('plans')"
                      :columns="internshipListConfigs.plans.columns"
                      :filters="internshipListConfigs.plans.filters"
                      :filter-values="internshipState.filters.plans"
                      :loading="internshipState.loading"
                      v-model:pagination="internshipState.lists.plans.pagination"
                      :rows="internshipState.lists.plans.items"
                      :storage-key="dataListStorageKey(win, 'plans')"
                      @filter-change="setInternshipFilter('plans', $event)"
                      @page-change="page => loadInternshipPanel('plans', page)"
                      @reset="resetInternshipFilters('plans')"
                      @search="loadInternshipPanel('plans', 1)"
                    >
                      <template #toolbar>
                        <el-button v-if="canManageInternshipPlan" :icon="FileText" @click="openPlanDialog">
                          新增计划
                        </el-button>
                        <el-button v-if="canManageInternshipPlan" :icon="Download" @click="downloadPlanImportTemplate">
                          下载模板
                        </el-button>
                        <el-button v-if="canManageInternshipPlan" :icon="Upload" :loading="internshipState.importing" @click="choosePlanImportExcel">
                          导入计划表
                        </el-button>
                      </template>
                      <template #actions="{ row }">
                        <el-button size="small" type="primary" plain @click="openPlanDetail(row)">
                          查看
                        </el-button>
                        <el-button v-if="canEditInternshipPlan(row)" link type="primary" @click="openPlanDialog(row)">
                          {{ row.status === 'modify' ? '重新提交' : '编辑' }}
                        </el-button>
                        <el-button v-if="canReviewRow(row, 'plan')" link type="primary" @click="openReviewDialog('plan', row, 'accept')">
                          通过
                        </el-button>
                        <el-button v-if="canReviewRow(row, 'plan')" link type="warning" @click="openReviewDialog('plan', row, 'modify')">
                          退回
                        </el-button>
                        <el-button v-if="canRequestModification(row, 'plan')" link type="danger" @click="openReopenDialog('plan', row)">
                          通过后修改
                        </el-button>
                        <el-button size="small" type="primary" plain @click="openTimelineDialog('plan', row)">
                          记录
                        </el-button>
                        <el-button v-if="canManageInternshipPlan" link type="danger" :disabled="internshipState.loading" @click="deleteInternshipPlan(row)">删除</el-button>
                      </template>
                    </DataListPanel>
                  </template>

                  <template v-else-if="win.panel === 'implementationSheets'">
                    <DataListPanel :delete-resource="internshipResource('implementationSheets')"
                      :columns="internshipListConfigs.implementationSheets.columns"
                      :filters="internshipListConfigs.implementationSheets.filters"
                      :filter-values="internshipState.filters.implementationSheets"
                      :loading="internshipState.loading"
                      v-model:pagination="internshipState.lists.implementationSheets.pagination"
                      :rows="internshipState.lists.implementationSheets.items"
                      :storage-key="dataListStorageKey(win, 'implementationSheets')"
                      @filter-change="setInternshipFilter('implementationSheets', $event)"
                      @page-change="page => loadInternshipPanel('implementationSheets', page)"
                      @reset="resetInternshipFilters('implementationSheets')"
                      @search="loadInternshipPanel('implementationSheets', 1)"
                    >
                      <template #actions="{ row }">
                        <el-button size="small" type="primary" plain @click="openImplementationDetail(row)">
                          查看实施
                        </el-button>
                        <el-button v-if="canReviewRow(row, 'implementation_sheet')" link type="success" @click="openReviewDialog('implementation_sheet', row, 'accept')">
                          通过
                        </el-button>
                        <el-button v-if="canReviewRow(row, 'implementation_sheet')" link type="warning" @click="openReviewDialog('implementation_sheet', row, 'modify')">
                          退回
                        </el-button>
                        <el-button v-if="canRequestModification(row, 'implementation_sheet')" link type="danger" @click="openReopenDialog('implementation_sheet', row)">
                          通过后修改
                        </el-button>
                      </template>
                    </DataListPanel>
                  </template>

                  <template v-else-if="isSyllabusGuidePanel(win.panel)">
                    <DataListPanel page-toolbar :delete-resource="internshipResource(win.panel)"
                      :columns="internshipListConfigs[win.panel].columns"
                      :filters="internshipListConfigs[win.panel].filters"
                      :filter-values="internshipState.filters[win.panel]"
                      :loading="internshipState.loading"
                      v-model:pagination="internshipState.lists[win.panel].pagination"
                      :rows="internshipState.lists[win.panel].items"
                      :storage-key="dataListStorageKey(win, win.panel)"
                      @filter-change="setInternshipFilter(win.panel, $event)"
                      @page-change="page => loadInternshipPanel(win.panel, page)"
                      @reset="resetInternshipFilters(win.panel)"
                      @search="loadInternshipPanel(win.panel, 1)"
                    >
                      <template #toolbar>
                        <el-button v-if="canManageInternship" :icon="Plus" @click="openSyllabusGuideDialog(win.panel)">
                          新增{{ syllabusGuidePanelName(win.panel) }}
                        </el-button>
                      </template>
                      <template #actions="{ row }">
                        <el-button size="small" type="primary" plain @click="openInternshipContentDetail(win.panel, row)">
                          查看
                        </el-button>
                        <el-button v-if="canManageInternship" link type="primary" @click="openSyllabusGuideDialog(win.panel, row)">
                          编辑
                        </el-button>
                        <el-button size="small" type="primary" plain @click="openTimelineDialog('syllabus_guide', row)">
                          记录
                        </el-button>
                      </template>
                    </DataListPanel>
                  </template>

                  <template v-else-if="isInternshipReadOnlyListPanel(win.panel)">
                    <DataListPanel :delete-resource="internshipResource(win.panel)"
                      :columns="internshipListConfigs[win.panel].columns"
                      :filters="internshipListConfigs[win.panel].filters"
                      :filter-values="internshipState.filters[win.panel]"
                      :loading="internshipState.loading"
                      v-model:pagination="internshipState.lists[win.panel].pagination"
                      :rows="internshipState.lists[win.panel].items"
                      :storage-key="dataListStorageKey(win, win.panel)"
                      @filter-change="setInternshipFilter(win.panel, $event)"
                      @page-change="page => loadInternshipPanel(win.panel, page)"
                      @reset="resetInternshipFilters(win.panel)"
                      @search="loadInternshipPanel(win.panel, 1)"
                    >
                      <template #actions="{ row }">
                        <el-button v-if="hasInternshipContentDetail(win.panel)" size="small" type="primary" plain @click="openInternshipContentDetail(win.panel, row)">
                          查看
                        </el-button>
                        <el-button v-if="internshipTimelineEntity(win.panel)" size="small" type="primary" plain @click="openTimelineDialog(internshipTimelineEntity(win.panel), row)">
                          记录
                        </el-button>
                      </template>
                    </DataListPanel>
                  </template>

                  <template v-else-if="win.panel === 'requests'">
                    <section class="internship-request-panel">
                      <PageHeading title="申请管理" description="实习方式申请与延期申请分别审核，记录和结果独立留存。" :view-key="activeInternshipRequestTab" />
                      <el-segmented
                          :model-value="activeInternshipRequestTab"
                          :options="internshipRequestTabs"
                          @change="changeInternshipRequestTab"
                        />

                      <StudentOwnPanel embedded
                        v-if="isStudentRole"
                        :description="studentPanelMeta(activeInternshipRequestTab).description"
                        :empty-text="studentPanelMeta(activeInternshipRequestTab).emptyText"
                        :fields="studentPanelFields(activeInternshipRequestTab)"
                        :loading="internshipState.loading"
                        v-model:pagination="studentPanelList(activeInternshipRequestTab).pagination"
                        :rows="studentPanelList(activeInternshipRequestTab).items"
                        :status-formatter="statusText"
                        :status-tag-type="statusTagType"
                        :timeline-entity="studentTimelineEntity(activeInternshipRequestTab)"
                        :title="studentPanelMeta(activeInternshipRequestTab).title"
                        @page-change="page => loadInternshipPanel(activeInternshipRequestTab, page)"
                        @refresh="refreshInternshipPanel(activeInternshipRequestTab)"
                        @timeline="row => openTimelineDialog(studentTimelineEntity(activeInternshipRequestTab), row)"
                      />

                      <DataListPanel :delete-resource="internshipResource(activeInternshipRequestTab)"
                        v-else
                        :columns="internshipListConfigs[activeInternshipRequestTab].columns"
                        :filters="internshipListConfigs[activeInternshipRequestTab].filters"
                        :filter-values="internshipState.filters[activeInternshipRequestTab]"
                        :loading="internshipState.loading"
                        v-model:pagination="internshipState.lists[activeInternshipRequestTab].pagination"
                        :rows="internshipState.lists[activeInternshipRequestTab].items"
                        :storage-key="dataListStorageKey(win, activeInternshipRequestTab)"
                        @filter-change="setInternshipFilter(activeInternshipRequestTab, $event)"
                        @page-change="page => loadInternshipPanel(activeInternshipRequestTab, page)"
                        @reset="resetInternshipFilters(activeInternshipRequestTab)"
                        @search="loadInternshipPanel(activeInternshipRequestTab, 1)"
                      >
                        <template #actions="{ row }">
                          <el-button
                            v-if="canReviewRow(row, internshipRequestEntity(activeInternshipRequestTab))"
                            link
                            type="primary"
                            @click="openReviewDialog(internshipRequestEntity(activeInternshipRequestTab), row, 'accept')"
                          >
                            通过
                          </el-button>
                          <el-button
                            v-if="canReviewRow(row, internshipRequestEntity(activeInternshipRequestTab))"
                            link
                            type="warning"
                            @click="openReviewDialog(internshipRequestEntity(activeInternshipRequestTab), row, internshipRequestRejectStatus(activeInternshipRequestTab))"
                          >
                            退回
                          </el-button>
                          <el-button
                            v-if="canRequestModification(row, internshipRequestEntity(activeInternshipRequestTab))"
                            link
                            type="danger"
                            @click="openReopenDialog(internshipRequestEntity(activeInternshipRequestTab), row)"
                          >
                            通过后修改
                          </el-button>
                          <el-button
                            size="small"
                            type="primary"
                            plain
                            @click="openTimelineDialog(internshipRequestEntity(activeInternshipRequestTab), row)"
                          >
                            记录
                          </el-button>
                        </template>
                      </DataListPanel>
                    </section>
                  </template>

                  <template v-else-if="win.panel === 'pairs'">
                    <DataListPanel :delete-resource="internshipResource('pairs')"
                      :columns="internshipListConfigs.pairs.columns"
                      :filters="internshipListConfigs.pairs.filters"
                      :filter-values="internshipState.filters.pairs"
                      :loading="internshipState.loading"
                      v-model:pagination="internshipState.lists.pairs.pagination"
                      :rows="internshipState.lists.pairs.items"
                      :storage-key="dataListStorageKey(win, 'pairs')"
                      @filter-change="setInternshipFilter('pairs', $event)"
                      @page-change="page => loadInternshipPanel('pairs', page)"
                      @reset="resetInternshipFilters('pairs')"
                      @search="loadInternshipPanel('pairs', 1)"
                    >
                      <template #actions="{ row }">
                        <el-button v-if="canSaveInternshipScore" link type="primary" @click="prepareScore(row)">录入</el-button>
                      </template>
                    </DataListPanel>
                  </template>

                  <template v-else-if="win.panel === 'signIns'">
                    <DataListPanel :delete-resource="internshipResource('signIns')"
                      :columns="internshipListConfigs.signIns.columns"
                      :filters="internshipListConfigs.signIns.filters"
                      :filter-values="internshipState.filters.signIns"
                      :loading="internshipState.loading"
                      v-model:pagination="internshipState.lists.signIns.pagination"
                      :rows="internshipState.lists.signIns.items"
                      :storage-key="dataListStorageKey(win, 'signIns')"
                      @filter-change="setInternshipFilter('signIns', $event)"
                      @page-change="page => loadInternshipPanel('signIns', page)"
                      @reset="resetInternshipFilters('signIns')"
                      @search="loadInternshipPanel('signIns', 1)"
                    >
                      <template #actions="{ row }">
                        <el-button size="small" type="primary" plain @click="openTimelineDialog('sign_in', row)">
                          记录
                        </el-button>
                      </template>
                    </DataListPanel>
                  </template>

                  <template v-else-if="win.panel === 'journals'">
                    <DataListPanel :delete-resource="internshipResource('journals')"
                      :columns="internshipListConfigs.journals.columns"
                      :filters="internshipListConfigs.journals.filters"
                      :filter-values="internshipState.filters.journals"
                      :loading="internshipState.loading"
                      v-model:pagination="internshipState.lists.journals.pagination"
                      :rows="internshipState.lists.journals.items"
                      :storage-key="dataListStorageKey(win, 'journals')"
                      @filter-change="setInternshipFilter('journals', $event)"
                      @page-change="page => loadInternshipPanel('journals', page)"
                      @reset="resetInternshipFilters('journals')"
                      @search="loadInternshipPanel('journals', 1)"
                    >
                      <template #actions="{ row }">
                        <el-button size="small" type="primary" plain @click="openInternshipContentDetail('journals', row)">
                          查看
                        </el-button>
                        <el-button v-if="canReviewRow(row, 'journal')" link type="primary" @click="openReviewDialog('journal', row, 'accept')">
                          通过
                        </el-button>
                        <el-button v-if="canReviewRow(row, 'journal')" link type="warning" @click="openReviewDialog('journal', row, 'modify')">
                          退回
                        </el-button>
                        <el-button v-if="canRequestModification(row, 'journal')" link type="danger" @click="openReopenDialog('journal', row)">
                          通过后修改
                        </el-button>
                        <el-button size="small" type="primary" plain @click="openTimelineDialog('journal', row)">
                          记录
                        </el-button>
                      </template>
                    </DataListPanel>
                  </template>

                  <template v-else-if="win.panel === 'reports'">
                    <DataListPanel :delete-resource="internshipResource('reports')"
                      :columns="internshipListConfigs.reports.columns"
                      :filters="internshipListConfigs.reports.filters"
                      :filter-values="internshipState.filters.reports"
                      :loading="internshipState.loading"
                      v-model:pagination="internshipState.lists.reports.pagination"
                      :rows="internshipState.lists.reports.items"
                      :storage-key="dataListStorageKey(win, 'reports')"
                      @filter-change="setInternshipFilter('reports', $event)"
                      @page-change="page => loadInternshipPanel('reports', page)"
                      @reset="resetInternshipFilters('reports')"
                      @search="loadInternshipPanel('reports', 1)"
                    >
                      <template #actions="{ row }">
                        <el-button size="small" type="primary" plain @click="openInternshipContentDetail('reports', row)">
                          查看
                        </el-button>
                        <el-button v-if="canReviewRow(row, 'report')" link type="primary" @click="openReviewDialog('report', row, 'accept')">
                          通过
                        </el-button>
                        <el-button v-if="canReviewRow(row, 'report')" link type="warning" @click="openReviewDialog('report', row, 'modify')">
                          退回
                        </el-button>
                        <el-button v-if="canRequestModification(row, 'report')" link type="danger" @click="openReopenDialog('report', row)">
                          通过后修改
                        </el-button>
                        <el-button size="small" type="primary" plain @click="openTimelineDialog('report', row)">
                          记录
                        </el-button>
                      </template>
                    </DataListPanel>
                  </template>

                  <template v-else-if="win.panel === 'scores'">
                    <div class="internship-score-workspace">
                      <DataListPanel page-toolbar :delete-resource="internshipResource('scores')"
                        :columns="internshipListConfigs.scores.columns"
                        :filters="internshipListConfigs.scores.filters"
                        :filter-values="internshipState.filters.scores"
                        :loading="internshipState.loading"
                        v-model:pagination="internshipState.lists.scores.pagination"
                        :rows="internshipState.lists.scores.items"
                        :storage-key="dataListStorageKey(win, 'scores')"
                        @filter-change="setInternshipFilter('scores', $event)"
                        @page-change="page => loadInternshipPanel('scores', page)"
                        @reset="resetInternshipFilters('scores')"
                        @search="loadInternshipPanel('scores', 1)"
                      >
                        <template #toolbar>
                          <el-button v-if="canSaveInternshipScore" :icon="GraduationCap" @click="openScoreDialog">
                            录入成绩
                          </el-button>
                        </template>
                        <template #actions="{ row }">
                          <el-button v-if="canSaveInternshipScore" link type="primary" @click="openScoreDialog(row)">
                            {{ row.id ? '修改' : '录入' }}
                          </el-button>
                          <el-button v-if="row.id" size="small" type="primary" plain @click="openTimelineDialog('score', row)">
                            记录
                          </el-button>
                        </template>
                      </DataListPanel>
                      <section class="course-score-panel">
                        <header>
                          <strong>课程成绩汇总</strong>
                          <small>按实习计划的成绩规则汇总同一学生多个任务成绩</small>
                        </header>
                        <DataListPanel :delete-resource="internshipResource('courseScores')"
                          :columns="internshipListConfigs.courseScores.columns"
                          :filters="internshipListConfigs.courseScores.filters"
                          :filter-values="internshipState.filters.courseScores"
                          :loading="internshipState.loading"
                          v-model:pagination="internshipState.lists.courseScores.pagination"
                          :rows="internshipState.lists.courseScores.items"
                          :storage-key="dataListStorageKey(win, 'courseScores')"
                          @filter-change="setInternshipFilter('courseScores', $event)"
                          @page-change="page => loadInternshipPanel('courseScores', page)"
                          @reset="resetInternshipFilters('courseScores')"
                          @search="loadInternshipPanel('courseScores', 1)"
                        >
                          <template #actions="{ row }">
                            <el-button v-if="canSaveManualCourseScore(row)" link type="primary" @click="openCourseScoreDialog(row)">
                              核定
                            </el-button>
                          </template>
                        </DataListPanel>
                      </section>
                    </div>
                  </template>

                  <template v-else-if="win.panel === 'courseScores'">
                    <DataListPanel :delete-resource="internshipResource('courseScores')"
                      :columns="internshipListConfigs.courseScores.columns"
                      :filters="internshipListConfigs.courseScores.filters"
                      :filter-values="internshipState.filters.courseScores"
                      :loading="internshipState.loading"
                      v-model:pagination="internshipState.lists.courseScores.pagination"
                      :rows="internshipState.lists.courseScores.items"
                      :storage-key="dataListStorageKey(win, 'courseScores')"
                      @filter-change="setInternshipFilter('courseScores', $event)"
                      @page-change="page => loadInternshipPanel('courseScores', page)"
                      @reset="resetInternshipFilters('courseScores')"
                      @search="loadInternshipPanel('courseScores', 1)"
                    >
                      <template #actions="{ row }">
                        <el-button v-if="canSaveManualCourseScore(row)" link type="primary" @click="openCourseScoreDialog(row)">
                          核定
                        </el-button>
                      </template>
                    </DataListPanel>
                  </template>

                  <template v-else-if="win.panel === 'insurances'">
                    <p v-if="internshipState.options.insurance_registration && !internshipState.options.insurance_registration.can_register">
                      如需补录保单，请联系{{ internshipState.options.insurance_registration.role_label }}，通过{{ internshipState.options.insurance_registration.label }}办理。
                    </p>
                    <DataListPanel page-toolbar :delete-resource="internshipResource('insurances')"
                      :columns="internshipListConfigs.insurances.columns"
                      :filters="internshipListConfigs.insurances.filters"
                      :filter-values="internshipState.filters.insurances"
                      :loading="internshipState.loading"
                      v-model:pagination="internshipState.lists.insurances.pagination"
                      :rows="internshipState.lists.insurances.items"
                      :storage-key="dataListStorageKey(win, 'insurances')"
                      @filter-change="setInternshipFilter('insurances', $event)"
                      @page-change="page => loadInternshipPanel('insurances', page)"
                      @reset="resetInternshipFilters('insurances')"
                      @search="loadInternshipPanel('insurances', 1)"
                    >
                      <template v-if="internshipState.options.insurance_registration?.can_register" #toolbar>
                        <el-button type="primary" :icon="Plus" @click="insuranceRegistrationWindow = win.id">登记保险</el-button>
                      </template>
                      <template #actions="{ row }">
                        <el-button link type="primary" @click="openTimelineDialog('insurance', row)">记录</el-button>
                      </template>
                    </DataListPanel>
                    <OperationDialog
                      v-if="insuranceRegistrationWindow === win.id && internshipState.options.insurance_registration?.can_register"
                      :visible="true"
                      title="保险登记"
                      @close="insuranceRegistrationWindow = ''"
                    >
                      <InternshipInsuranceRegistration :load-pairs="fetchInternshipPairs" :save-insurance="saveInternshipInsurance" :upload-file="uploadFile" @saved="finishInsuranceRegistration" />
                    </OperationDialog>
                  </template>

                  <template v-else-if="win.panel === 'documents'">
                    <StudentOwnPanel
                      v-if="isStudentRole"
                      :description="studentPanelMeta('archiveMaterials').description"
                      :empty-text="studentPanelMeta('archiveMaterials').emptyText"
                      :fields="studentPanelFields('archiveMaterials')"
                      :loading="internshipState.loading"
                      v-model:pagination="studentPanelList('archiveMaterials').pagination"
                      :rows="studentPanelList('archiveMaterials').items"
                      :status-formatter="statusText"
                      :status-tag-type="statusTagType"
                      :title="studentPanelMeta('archiveMaterials').title"
                      @page-change="page => loadInternshipPanel('documents', page)"
                      @refresh="refreshInternshipPanel('documents')"
                    >
                      <template #actions="{ row }">
                        <el-button size="small" type="primary" @click="openArchiveDetail(row)">查看材料</el-button>
                      </template>
                    </StudentOwnPanel>
                    <DataListPanel page-toolbar
                      v-else
                      :columns="internshipListConfigs.archiveMaterials.columns"
                      :filters="internshipListConfigs.archiveMaterials.filters"
                      :filter-values="internshipState.filters.archiveMaterials"
                      :loading="internshipState.loading"
                      v-model:pagination="internshipState.lists.archiveMaterials.pagination"
                      :rows="internshipState.lists.archiveMaterials.items"
                      :storage-key="dataListStorageKey(win, 'archiveMaterials')"
                      @filter-change="setInternshipFilter('archiveMaterials', $event)"
                      @page-change="page => loadInternshipPanel('documents', page)"
                      @reset="resetInternshipFilters('archiveMaterials')"
                      @search="loadInternshipPanel('documents', 1)"
                    >
                      <template v-if="canConfigureInternshipArchive" #toolbar>
                        <el-button :icon="Settings" @click="archiveRequirementVisible = true">材料要求</el-button>
                      </template>
                      <template #actions="{ row }">
                        <el-button link type="primary" @click="openArchiveDetail(row)">查看档案</el-button>
                      </template>
                    </DataListPanel>
                  </template>
                </div>

                <TeachingPlanCenter
                  v-else-if="win.module.id === 'teachingPlanCenter'"
                  :session-key="workspaceContextKey"
                  :can-import="['super_admin', 'school_admin'].includes(currentRoleType) && hasPermission('teaching_plan:import')"
                  :can-assign="hasPermission('teaching_plan:assign')"
                  :can-change="hasPermission('teaching_plan:change')"
                  @open-target="openTeachingPlanTarget"
                />

                <SocialPracticePanel
                  v-else-if="win.module.id === 'socialPractice'"
                  :target-plan="win.teachingPlanTarget || null"
                  :enrollment-target="win.socialEnrollmentTarget || null"
                  @open-archives="activateWindowPanel(win, 'archives')"
                  @archive-panel="key => activateWindowPanel(win, key)"
                  @open-enrollments="project => { win.socialEnrollmentTarget = { project }; activateWindowPanel(win, 'implementations'); }"
                  @enrollments-opened="target => { if (win.socialEnrollmentTarget === target) win.socialEnrollmentTarget = null; }"
                  @target-opened="consumeTeachingPlanTarget(win, $event)"
                  :session-key="workspaceContextKey"
                  :panel="win.panel"
                  :role-type="currentRoleType"
                  :account-id="businessAccountId"
                  :has-permission="hasPermission"
                />

                <div v-else-if="isPracticeModule(win.module.id)" class="internship-panel practice-panel">
                  <el-alert
                    v-if="practiceModuleState(win.module.id).message"
                    type="warning"
                    :closable="false"
                    show-icon
                    :title="practiceModuleState(win.module.id).message"
                  />

                  <OperationDialog
                    :visible="Boolean(practiceModuleState(win.module.id).dialog.type)"
                    :title="practiceModuleState(win.module.id).dialog.title"
                    :busy="practiceModuleState(win.module.id).loading"
                    @close="closePracticeDialog(win.module.id)"
                  >
                    <el-alert v-if="practiceModuleState(win.module.id).message" class="operation-feedback" :title="practiceModuleState(win.module.id).message" type="warning" :closable="false" show-icon />

                      <div v-if="practiceModuleState(win.module.id).dialog.type === 'execution'" class="operation-form" :inert="practiceModuleState(win.module.id).loading">
                        <label>
                          <FormFieldLabel :required="true">类别</FormFieldLabel>
                          <el-segmented v-model="practiceModuleState(win.module.id).form.module_type" :disabled="win.panel === 'reports' && Boolean(practiceModuleState(win.module.id).form.id)" :options="practiceWriteModuleTypeOptions" @change="handlePracticeWriteModuleTypeChange(win.module.id)" />
                        </label>
                        <label>
                          <FormFieldLabel :required="true">项目</FormFieldLabel>
                          <el-select-v2 v-model="practiceModuleState(win.module.id).form.project_id" :disabled="win.panel === 'reports' && Boolean(practiceModuleState(win.module.id).form.id)" clearable filterable placeholder="请选择项目" @change="changePracticeExecutionProject(win.module.id)" :options="(practiceProjectOptions(win.module.id)).map(project => ({ label: project.title || project.course_name, value: project.id }))" />
                        </label>
                        <label v-if="win.panel === 'signIns'"><FormFieldLabel :required="false" help="留空使用当天日期。">日期</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.date" type="date"></label>
                        <label v-if="win.panel === 'signIns'"><FormFieldLabel :required="false">位置</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.location"></label>
                        <label v-if="win.panel === 'signIns'"><FormFieldLabel :required="false">经度</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.longitude" type="number"></label>
                        <label v-if="win.panel === 'signIns'"><FormFieldLabel :required="false">纬度</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.latitude" type="number"></label>
                        <label v-if="win.panel !== 'signIns'"><FormFieldLabel :required="false" help="留空使用材料类型与项目名称。">标题</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.title"></label>
                        <label v-if="win.panel !== 'signIns'"><FormFieldLabel :required="false" help="留空使用当天日期。">日期</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.date" type="date"></label>
                        <label v-if="win.panel !== 'signIns'" class="span-2">
                          <FormFieldLabel :required="practiceModuleState(win.module.id).dialog.type === 'execution'">内容</FormFieldLabel>
                          <textarea v-model="practiceModuleState(win.module.id).form.content" rows="7" />
                        </label>
                        <label v-if="win.panel === 'reports'" class="span-2">
                          <FormFieldLabel :required="false" submit-required help="草稿可暂不填写，提交审核前需补全。">反思小结</FormFieldLabel>
                          <textarea v-model="practiceModuleState(win.module.id).form.reflection_summary" rows="4" maxlength="5000" placeholder="请总结本项目的收获、问题和改进方向" />
                        </label>
                        <section v-if="win.panel === 'reports'" class="span-2">
                          <label><FormFieldLabel :required="false">报告附件</FormFieldLabel><input type="file" multiple :disabled="!practiceModuleState(win.module.id).form.report_ready" @change="uploadPracticeReportAttachments(win.module.id, $event)"></label>
                          <ul v-if="practiceModuleState(win.module.id).form.attachments.length">
                            <li v-for="file in practiceModuleState(win.module.id).form.attachments" :key="file.file_id">
                              <a v-if="file.url" :href="backendUrl(file.url)" target="_blank" rel="noopener noreferrer">{{ file.name }}</a>
                              <span v-else>{{ file.name }}</span>
                              <el-button link @click="removePracticeReportAttachment(win.module.id, file.file_id)">移除</el-button>
                            </li>
                          </ul>
                        </section>
                        <label class="span-2">
                          <FormFieldLabel :required="false">备注</FormFieldLabel>
                          <textarea v-model="practiceModuleState(win.module.id).form.remark" rows="3" />
                        </label>
                      </div>

                      <div v-else-if="practiceModuleState(win.module.id).dialog.type === 'scoreProject'" class="operation-form">
                        <label>
                          <FormFieldLabel :required="true">类别</FormFieldLabel>
                          <el-segmented v-model="practiceModuleState(win.module.id).form.module_type" :options="practiceWriteModuleTypeOptions" @change="handlePracticeScoreModuleTypeChange(win.module.id)" />
                        </label>
                        <label>
                          <FormFieldLabel :required="true">项目</FormFieldLabel>
                          <el-select-v2 v-model="practiceModuleState(win.module.id).form.project_id" clearable filterable placeholder="请选择项目" @change="changePracticeScoreProject(win.module.id)" :options="(practiceScoreProjectOptions(win.module.id)).map(project => ({ label: project.title || project.course_name, value: project.id }))" />
                        </label>
                        <label>
                          <FormFieldLabel :required="true">学生</FormFieldLabel>
                          <el-select-v2 v-model="practiceModuleState(win.module.id).form.student_id" clearable filterable placeholder="请选择学生" @change="applyPracticeScoreStudent(win.module.id)" :options="(practiceModuleState(win.module.id).scoreStudents).map(student => ({ label: `${student.student_name} / ${student.student_num}`, value: student.student_id }))" />
                        </label>
                        <label><FormFieldLabel :required="false" submit-required help="0 至 100 分；提交审核前需填齐三项成绩。">考勤与课堂表现</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.attendance_score" min="0" max="100" type="number"></label>
                        <label><FormFieldLabel :required="false" submit-required help="0 至 100 分；提交审核前需填齐三项成绩。">项目实操</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.material_score" min="0" max="100" type="number"></label>
                        <label><FormFieldLabel :required="false" submit-required help="0 至 100 分；提交审核前需填齐三项成绩。">项目报告</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.report_score" min="0" max="100" type="number"></label>
                        <label><span>项目成绩</span><input :value="practiceProjectScorePreview(win.module.id)" disabled placeholder="填写三项成绩后自动计算"></label>
                        <small class="span-2 practice-score-rule-hint">{{ practiceProjectScoreRuleText(win.module.id) }}</small>
                      </div>

                      <div v-else-if="practiceModuleState(win.module.id).dialog.type === 'planTeachers'" class="operation-form single">
                        <p>{{ practiceModuleState(win.module.id).dialog.description }}</p>
                        <label>
                          <FormFieldLabel :required="true" help="负责人自动纳入课程教师，无需重复选择。">课程负责人</FormFieldLabel>
                          <el-select-v2 v-model="practiceModuleState(win.module.id).dialog.course_leader_id" filterable placeholder="请选择课程负责人" :options="practiceModuleState(win.module.id).options.teachers" :props="{ label: 'teacher_name', value: 'teacher_id' }" />
                        </label>
                        <label>
                          <FormFieldLabel :required="false">任课教师</FormFieldLabel>
                          <el-select-v2 v-model="practiceModuleState(win.module.id).dialog.teacher_ids" multiple collapse-tags collapse-tags-tooltip filterable placeholder="请选择任课教师" :options="(practiceModuleState(win.module.id).options.teachers).map(teacher => ({ label: teacher.teacher_name, value: teacher.teacher_id, disabled: Number(teacher.teacher_id) === Number(practiceModuleState(win.module.id).dialog.course_leader_id) }))" />
                        </label>
                        <small>课程负责人自动属于本课程教师，无需在任课教师中重复选择。</small>
                      </div>

                      <div v-else-if="practiceModuleState(win.module.id).dialog.type === 'archivePlan'" class="operation-form single">
                        <p>请选择需要检查归档条件的开课任务。</p>
                        <label>
                          <FormFieldLabel :required="true">开课任务</FormFieldLabel>
                          <el-select-v2 v-model="practiceModuleState(win.module.id).dialog.plan_id" filterable placeholder="请选择开课任务" :options="(practiceArchivePlanOptions(win.module.id)).map(plan => ({ label: plan.title || plan.course_name, value: plan.id }))" />
                        </label>
                      </div>

                      <div v-else-if="practiceModuleState(win.module.id).dialog.type === 'archiveDetail'" class="practice-archive-detail">
                        <section class="practice-archive-summary">
                          <div><span>开课任务</span><strong>{{ practiceModuleState(win.module.id).dialog.archive?.plan_title || '-' }}</strong></div>
                          <div><span>归档版本</span><strong>V{{ practiceModuleState(win.module.id).dialog.archive?.version_no || 1 }}</strong></div>
                          <div><span>归档状态</span><strong>{{ practiceModuleState(win.module.id).dialog.archive?.status === 'archived' ? '已归档' : '已失效' }}</strong></div>
                          <div><span>归档时间</span><strong>{{ practiceModuleState(win.module.id).dialog.archive?.created_at || '-' }}</strong></div>
                        </section>
                        <div class="practice-archive-materials">
                          <article v-for="item in practiceArchiveDetailItems(win.module.id)" :key="item.key" :class="`is-${item.status}`">
                            <span>{{ practiceArchiveStatusText(item.status) }}</span>
                            <strong>{{ item.name }}</strong>
                            <small>{{ item.count || 0 }} / {{ item.required_count || 0 }}</small>
                            <small v-if="item.next_action">{{ item.next_action }}</small>
                            <small v-for="teacher in item.teachers || []" :key="teacher.teacher_id">{{ teacher.teacher_name || `教师 ${teacher.teacher_id}` }} · {{ practiceArchiveStatusText(teacher.status) }}</small>
                          </article>
                        </div>
                      </div>

                      <div v-else-if="practiceModuleState(win.module.id).dialog.type === 'edit'" class="operation-form" :inert="practiceModuleState(win.module.id).loading">
                        <small v-if="win.panel === 'plans'" class="span-2">{{ planApprovalHint(practiceModuleState(win.module.id).dialog.row) }}通过后请进入课表安排课程。</small>
                        <small v-else-if="win.panel === 'schedules'" class="span-2">先选择已通过的计划，再填写教师、场地及课节；保存课表后可关联发布项目。</small>
                        <small v-else-if="win.panel === 'projects'" class="span-2">先选择已发布课表，再填写项目标题；教师与学生范围由课表确定。</small>
                        <label>
                          <FormFieldLabel :required="true">类别</FormFieldLabel>
                          <el-segmented v-model="practiceModuleState(win.module.id).form.module_type" :options="practiceWriteModuleTypeOptions" @change="handlePracticeWriteModuleTypeChange(win.module.id)" />
                        </label>
                        <label>
                          <FormFieldLabel :required="['plans', 'projects', 'syllabus', 'lessonPlans', 'gradeRules', 'reflections'].includes(win.panel)">标题</FormFieldLabel>
                          <input v-model="practiceModuleState(win.module.id).form.title">
                        </label>
                        <label>
                          <FormFieldLabel :required="['plans', 'schedules'].includes(win.panel)">年级</FormFieldLabel>
                          <el-select v-model="practiceModuleState(win.module.id).form.grade_id" clearable filterable placeholder="请选择年级" @change="normalizePracticeCascade(win.module.id)">
                            <el-option v-for="grade in practiceModuleState(win.module.id).options.grades" :key="grade.grade_id" :label="grade.grade_name" :value="grade.grade_id" />
                          </el-select>
                        </label>
                        <label>
                          <FormFieldLabel :required="['plans', 'schedules'].includes(win.panel) || currentRoleType === 'college_admin'">学院</FormFieldLabel>
                          <el-select-v2 v-model="practiceModuleState(win.module.id).form.dep_id" clearable filterable placeholder="请选择学院" @change="normalizePracticeCascade(win.module.id)" :options="practiceModuleState(win.module.id).options.departments" :props="{ label: 'dep_name', value: 'dep_id' }" />
                        </label>
                        <label>
                          <FormFieldLabel :required="['plans', 'schedules'].includes(win.panel) || (currentRoleType === 'profession_admin' &amp;&amp; win.panel !== 'rooms')">专业</FormFieldLabel>
                          <el-select-v2 v-model="practiceModuleState(win.module.id).form.profession_id" clearable filterable placeholder="请选择专业" @change="handlePracticeProfessionChange(win.module.id)" :options="practiceProfessionOptions(win.module.id)" :props="{ label: 'profession_name', value: 'profession_id' }" />
                          <small v-if="['plans', 'schedules'].includes(win.panel)">仅显示所选年级及学院内可用的专业。</small>
                        </label>
                        <label>
                          <FormFieldLabel v-if="win.panel !== 'projects'" :required="win.panel === 'schedules'">任课教师</FormFieldLabel><span v-else>任课教师</span>
                          <el-select-v2
                            v-model="practiceModuleState(win.module.id).form.teacher_id"
                            clearable
                            filterable
                            :disabled="win.panel === 'projects'"
                            :placeholder="win.panel === 'projects' ? '选择课表后自动带出' : '请选择任课教师'"
                           :options="practiceModuleState(win.module.id).options.teachers" :props="{ label: 'teacher_name', value: 'teacher_id' }" />
                        </label>
                        <label v-if="practiceNeedsPlan(win.panel)">
                          <FormFieldLabel :required="['schedules', 'gradeRules'].includes(win.panel) || isTeacherRole" help="课表必须关联已审核通过的计划。">关联计划</FormFieldLabel>
                          <el-select-v2 v-model="practiceModuleState(win.module.id).form.plan_id" clearable filterable placeholder="请选择关联计划" @change="handlePracticePlanChange(win.module.id)" :options="(practicePlanOptions(win.module.id, win.panel)).map(plan => ({ label: plan.title || plan.course_name, value: plan.id }))" />
                        </label>
                        <label v-if="win.panel === 'projects'">
                          <FormFieldLabel :required="true" help="选择已发布课表，系统同步计划、教师与学生范围。">关联课表</FormFieldLabel>
                          <el-select-v2 v-model="practiceModuleState(win.module.id).form.schedule_id" clearable filterable placeholder="请选择关联课表" @change="handlePracticeScheduleChange(win.module.id)" :options="(practiceScheduleOptions(win.module.id)).map(schedule => ({ label: practiceScheduleLabel(schedule), value: schedule.id }))" />
                        </label>
                        <label v-if="win.panel === 'plans'">
                          <FormFieldLabel :required="false" help="默认手动填报。">来源</FormFieldLabel>
                          <el-select v-model="practiceModuleState(win.module.id).form.source_type" placeholder="请选择来源">
                            <el-option label="教务拉取" value="jw" />
                            <el-option label="手动填报" value="manual" />
                          </el-select>
                        </label>
                        <label v-if="win.panel === 'schedules'">
                          <FormFieldLabel :required="false" help="默认校内；校外需选择基地或填写地点。">地点类型</FormFieldLabel>
                          <el-select v-model="practiceModuleState(win.module.id).form.place_type" placeholder="请选择地点类型" @change="handlePracticePlaceTypeChange(win.module.id)">
                            <el-option label="校内" value="inside" />
                            <el-option label="校外" value="outside" />
                          </el-select>
                        </label>
                        <label v-if="win.panel === 'schedules' && practiceModuleState(win.module.id).form.place_type === 'inside'">
                          <FormFieldLabel :required="true">场地</FormFieldLabel>
                          <el-select-v2 v-model="practiceModuleState(win.module.id).form.room_id" clearable filterable placeholder="请选择场地" :options="practiceRoomOptions(win.module.id)" :props="{ label: 'name', value: 'id' }" />
                        </label>
                        <label v-if="win.panel === 'schedules' && practiceModuleState(win.module.id).form.place_type === 'outside'">
                          <FormFieldLabel :required="!String(practiceModuleState(win.module.id).form.location || '').trim()" help="校外基地与地点至少填写一项。">校外基地</FormFieldLabel>
                          <el-select-v2 v-model="practiceModuleState(win.module.id).form.base_id" clearable filterable placeholder="请选择校外基地" :options="practiceBaseOptions(win.module.id)" :props="{ label: 'name', value: 'id' }" />
                        </label>
                        <label v-if="win.panel === 'schedules'"><FormFieldLabel :required="true">日期</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.schedule_date" type="date"></label>
                        <label v-if="win.panel === 'schedules'">
                          <FormFieldLabel :required="true">起始课节</FormFieldLabel>
                          <el-select v-model="practiceModuleState(win.module.id).form.period_start_id" filterable placeholder="请选择起始课节">
                            <el-option v-for="period in practiceModuleState(win.module.id).options.periods" :key="period.id" :label="practicePeriodLabel(period)" :value="period.id" />
                          </el-select>
                        </label>
                        <label v-if="win.panel === 'schedules'">
                          <FormFieldLabel :required="true" help="结束课节不得早于起始课节。">结束课节</FormFieldLabel>
                          <el-select v-model="practiceModuleState(win.module.id).form.period_end_id" filterable placeholder="请选择结束课节">
                            <el-option v-for="period in practicePeriodEndOptions(win.module.id)" :key="period.id" :label="practicePeriodLabel(period)" :value="period.id" />
                          </el-select>
                        </label>
                        <label v-if="win.panel === 'schedules'"><FormFieldLabel :required="win.panel === 'schedules' &amp;&amp; practiceModuleState(win.module.id).form.place_type === 'outside' &amp;&amp; !practiceModuleState(win.module.id).form.base_id" help="校外课表未选择基地时需填写地点。">地点</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.location"></label>
                        <label v-if="win.panel === 'schedules'"><span>学生数</span><input v-model="practiceModuleState(win.module.id).form.student_count" type="number" disabled placeholder="保存时按专业自动计算"></label>
                        <label v-if="win.panel === 'projects'"><FormFieldLabel :required="false" help="留空沿用课表日期。">开始日期</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.start_date" type="date"></label>
                        <label v-if="win.panel === 'projects'"><FormFieldLabel :required="false" help="留空沿用课表日期；不得早于开始日期。">结束日期</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.end_date" type="date"></label>
                        <label v-if="win.panel === 'projects'"><span>学生范围</span><input v-model="practiceModuleState(win.module.id).form.student_count" type="number" disabled placeholder="保存时按年级和专业自动生成"></label>
                        <label v-if="win.panel === 'rooms'"><FormFieldLabel :required="true">名称</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.name"></label>
                        <label v-if="win.panel === 'rooms'"><FormFieldLabel :required="false">编号</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.code"></label>
                        <label v-if="win.panel === 'rooms'"><FormFieldLabel :required="false" help="留空按 0 保存，表示不限制容量。">容量</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.capacity" type="number"></label>
                        <label v-if="win.panel === 'rooms'"><FormFieldLabel :required="false">位置</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.location"></label>
                        <template v-if="win.panel === 'gradeRules'">
                          <label><FormFieldLabel :required="false" help="0 至 100；留空按 0 计算，三项合计必须为 100%。">考勤与课堂表现（%）</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.attendance_weight" type="number" min="0" max="100"></label>
                          <label><FormFieldLabel :required="false" help="0 至 100；留空按 0 计算，三项合计必须为 100%。">项目实操（%）</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.operation_weight" type="number" min="0" max="100"></label>
                          <label><FormFieldLabel :required="false" help="0 至 100；留空按 0 计算，三项合计必须为 100%。">项目报告（%）</FormFieldLabel><input v-model="practiceModuleState(win.module.id).form.report_weight" type="number" min="0" max="100"></label>
                          <label><span>比例合计</span><input :value="practiceGradeRuleTotal(win.module.id) + '%'" disabled></label>
                          <div class="practice-project-weights span-2">
                            <header>
                              <strong>课程项目权重</strong>
                              <span>合计 {{ practiceProjectWeightTotal(win.module.id) }}%</span>
                            </header>
                            <small v-if="!practiceModuleState(win.module.id).form.ratio_projects.length">当前开课任务暂无已发布项目</small>
                            <label v-for="project in practiceModuleState(win.module.id).form.ratio_projects" :key="project.project_id">
                              <FormFieldLabel :required="true" help="0 至 100；所有项目权重合计必须为 100%。">{{ project.title || `项目 ${project.project_id}` }}</FormFieldLabel>
                              <input v-model.number="project.weight" type="number" min="0" max="100">
                            </label>
                          </div>
                        </template>
                        <label v-if="practiceTextPanel(win.panel)" class="span-2">
                          <FormFieldLabel :required="practiceModuleState(win.module.id).dialog.type === 'execution'">内容</FormFieldLabel>
                          <textarea v-model="practiceModuleState(win.module.id).form.content" rows="8" />
                        </label>
                        <label v-if="!practiceDialogUsesWorkflowButtons(win.module.id) && practiceStatusUsesSwitch(win.panel)">
                          <FormFieldLabel :required="false">状态</FormFieldLabel>
                          <el-switch
                            v-model="practiceModuleState(win.module.id).form.status"
                            active-value="enabled"
                            inactive-value="disabled"
                            active-text="启用"
                            inactive-text="停用"
                          />
                        </label>
                      </div>

                      <div v-else-if="['review', 'reopen'].includes(practiceModuleState(win.module.id).dialog.type)" class="operation-form single">
                        <p>{{ practiceModuleState(win.module.id).dialog.description }}</p>
                        <template v-if="practiceModuleState(win.module.id).dialog.panel === 'reports'">
                          <div v-if="practiceModuleState(win.module.id).dialog.row.content" class="workflow-content">{{ practiceModuleState(win.module.id).dialog.row.content }}</div>
                          <div v-if="practiceModuleState(win.module.id).dialog.row.reflection_summary" class="workflow-content">{{ practiceModuleState(win.module.id).dialog.row.reflection_summary }}</div>
                          <ul v-if="practiceModuleState(win.module.id).dialog.row.attachments?.length">
                            <li v-for="file in practiceModuleState(win.module.id).dialog.row.attachments" :key="file.id"><a :href="backendUrl(file.url)" target="_blank" rel="noopener noreferrer">{{ file.name }}</a></li>
                          </ul>
                        </template>
                        <label v-if="practiceModuleState(win.module.id).dialog.type === 'review'">
                          <FormFieldLabel :required="true">审核结论</FormFieldLabel>
                          <el-segmented v-model="practiceModuleState(win.module.id).dialog.status" :options="practiceReviewStatusOptions()" />
                        </label>
                        <label>
                          <FormFieldLabel :required="practiceModuleState(win.module.id).dialog.type === 'reopen'" :submit-required="practiceModuleState(win.module.id).dialog.type !== 'reopen' &amp;&amp; Number(practiceReviewRule(win.module.id, practiceModuleState(win.module.id).dialog.entity, practiceModuleState(win.module.id).dialog.status).min || 0) &gt; 0" help="退回或通过后修改请说明原因，字数要求见下方。">{{ practiceModuleState(win.module.id).dialog.type === 'reopen' ? '修改理由' : (practiceModuleState(win.module.id).dialog.status === 'modify' ? '退回原因' : '审核意见') }}</FormFieldLabel>
                          <textarea
                            v-model="practiceModuleState(win.module.id).dialog.reason"
                            rows="5"
                            :maxlength="practiceReviewRuleMax(win.module.id, practiceModuleState(win.module.id).dialog.entity, practiceModuleState(win.module.id).dialog.status)"
                            @input="event => trimPracticeReviewReasonMax(win.module.id, event)"
                          />
                          <small class="review-counter">
                            <span>{{ practiceReviewRuleText(win.module.id, practiceModuleState(win.module.id).dialog.entity, practiceModuleState(win.module.id).dialog.status) }}</span>
                            <span>{{ textLength(practiceModuleState(win.module.id).dialog.reason) }}/{{ practiceReviewRuleMaxText(win.module.id, practiceModuleState(win.module.id).dialog.entity, practiceModuleState(win.module.id).dialog.status) }}</span>
                          </small>
                        </label>
                      </div>

                      <WorkflowHistory v-else-if="practiceModuleState(win.module.id).dialog.type === 'workflow'" :entity-type="practiceModuleState(win.module.id).dialog.workflowEntity" :entity-id="practiceModuleState(win.module.id).dialog.row.id" :account-id="businessAccountId" :request="request" :backend-url="backendUrl" @updated="loadPracticePanel(win.module.id, 'plans', 1, true)" />

                      <div v-else-if="practiceModuleState(win.module.id).dialog.type === 'timeline'" class="operation-form single">
                        <div class="timeline-view">
                          <section
                            v-for="(cycle, index) in practiceModuleState(win.module.id).dialog.cycles || []"
                            :key="timelineCycleKey(cycle, index)"
                            class="timeline-cycle"
                          >
                            <span />
                            <div>
                              <header class="timeline-node-head">
                                <strong>{{ timelineCycleTitle(cycle) }}</strong>
                                <small>{{ timelineCycleTime(cycle) }}</small>
                              </header>
                              <p>{{ timelineCycleContent(cycle) }}</p>
                              <div v-if="cycle.branches?.length" class="timeline-branches">
                                <article
                                  v-for="(branch, branchIndex) in cycle.branches"
                                  :key="timelineBranchKey(branch, branchIndex)"
                                  class="timeline-branch"
                                  :class="{ reopen: isModifyAfterAcceptBranch(branch) }"
                                >
                                  <span />
                                  <div>
                                    <header class="timeline-node-head">
                                      <strong>{{ timelineBranchTitle(branch) }}</strong>
                                      <small>{{ timelineBranchTime(branch) }}</small>
                                    </header>
                                    <p v-if="timelineBranchContent(branch)">{{ timelineBranchContent(branch) }}</p>
                                    <p v-for="review in timelineBranchReviews(branch)" :key="review.id" class="timeline-review">
                                      <span>状态：{{ statusText(review.status) }}</span>
                                      <span>审核意见：{{ review.opinion || '-' }}</span>
                                    </p>
                                  </div>
                                </article>
                              </div>
                            </div>
                          </section>
                          <small v-if="!practiceModuleState(win.module.id).dialog.cycles?.length">暂无流程记录</small>
                        </div>
                      </div>

                      <footer>
                        <el-button @click="closePracticeDialog(win.module.id)">取消</el-button>
                        <template v-if="practiceDialogUsesWorkflowButtons(win.module.id)">
                          <el-button :disabled="practiceModuleState(win.module.id).loading" :loading="practiceModuleState(win.module.id).loading" @click="submitPracticeWorkflowDialog(win.module.id, 'draft')">保存草稿</el-button>
                          <el-button type="primary" :disabled="practiceModuleState(win.module.id).loading" :loading="practiceModuleState(win.module.id).loading" @click="submitPracticeWorkflowDialog(win.module.id, 'wait')">提交审核</el-button>
                        </template>
                        <template v-else-if="practiceModuleState(win.module.id).dialog.type === 'review'">
                          <el-button :disabled="practiceModuleState(win.module.id).loading" :loading="practiceModuleState(win.module.id).loading" @click="savePracticeDialogReviewDraft(win.module.id)">保存草稿</el-button>
                          <el-button type="primary" :disabled="practiceModuleState(win.module.id).loading" :loading="practiceModuleState(win.module.id).loading" @click="confirmPracticeDialog(win.module.id)">提交审核</el-button>
                        </template>
                        <el-button v-else-if="practiceModuleState(win.module.id).dialog.type === 'archiveDetail'" type="primary" :icon="Download" :disabled="practiceModuleState(win.module.id).loading" :loading="practiceModuleState(win.module.id).loading" @click="downloadPracticeArchive(win.module.id)">
                          到下载中心领取归档包
                        </el-button>
                        <el-button v-else-if="!['timeline', 'archiveDetail', 'workflow'].includes(practiceModuleState(win.module.id).dialog.type)" type="primary" :disabled="practiceModuleState(win.module.id).loading" :loading="practiceModuleState(win.module.id).loading" @click="confirmPracticeDialog(win.module.id)">
                          确认
                        </el-button>
                      </footer>
                  </OperationDialog>

                  <div v-if="win.panel === 'overview'" class="practice-overview-work">
                    <div class="internship-overview">
                      <button
                        v-for="item in practiceOverviewCards(win.module.id)"
                        :key="item.name"
                        type="button"
                        class="internship-stat practice-stat-button"
                        :class="item.theme"
                        @click="activateWindowPanel(win, item.panel)"
                      >
                        <component :is="item.icon" :size="21" />
                        <strong>{{ item.value }}</strong>
                        <span>{{ item.name }}</span>
                      </button>
                    </div>
                    <section class="practice-flow-card">
                      <header>
                        <strong>{{ win.module.name }}流程</strong>
                        <small>按开课任务、教学准备、项目实施、成绩和归档闭环处理。</small>
                      </header>
                      <div>
                        <button
                          v-for="item in practiceSidebarItems().filter(panel => panel.key !== 'overview')"
                          :key="item.key"
                          type="button"
                          @click="activateWindowPanel(win, item.key)"
                        >
                          {{ item.name }}
                        </button>
                      </div>
                    </section>
                  </div>
                  <div v-else-if="win.panel === 'signIns' && practiceClassView(win.panel)" class="practice-score-workspace">
                    <nav class="text-tabs practice-score-tabs" aria-label="签到记录">
                      <button type="button" class="active" aria-current="page">教学班签到与请假</button>
                      <button type="button" @click="activateWindowPanel(win, 'signIns', true)">项目签到记录</button>
                      <button v-if="isTeacherRole" type="button" @click="activateWindowPanel(win, 'scores')">成绩记载表</button>
                    </nav>
                    <PracticeClassPanel :key="workspaceContextKey" :role="currentRoleType" :request="request"
                      :cache="practiceState.practice.classCache" view="attendance" />
                  </div>
                  <div v-else-if="['gradeRules', 'scores', 'courseScores'].includes(win.panel)" class="practice-score-workspace">
                    <nav class="text-tabs practice-score-tabs" aria-label="成绩管理">
                      <button v-if="canManagePracticeGradeRules(win.module.id)" type="button" :class="{ active: win.panel === 'gradeRules' }" @click="activateWindowPanel(win, 'gradeRules')">成绩方案</button>
                      <button v-if="!isStudentRole && currentRoleType !== 'profession_admin'" type="button" :class="{ active: practiceClassView(win.panel) === 'sheet' }" @click="activateWindowPanel(win, 'scores')">成绩录入与评定</button>
                      <button type="button" :class="{ active: practiceClassView(win.panel) === 'summary' }" @click="activateWindowPanel(win, 'courseScores')">课程汇总</button>
                      <button type="button" :class="{ active: win.panel === 'scores' && practiceState.practice.projectMode }" @click="activateWindowPanel(win, 'scores', true)">项目成绩</button>
                      <button type="button" :class="{ active: win.panel === 'courseScores' && practiceState.practice.projectMode }" @click="activateWindowPanel(win, 'courseScores', true)">项目汇总</button>
                    </nav>
                    <PracticeClassPanel v-if="practiceClassView(win.panel)" :key="workspaceContextKey"
                      :request="request" :role="currentRoleType" :view="practiceClassView(win.panel)"
                      :cache="practiceState.practice.classCache" @attendance="activateWindowPanel(win, 'signIns')"
                      @confirmed="practiceOverviewLoader.clear()" />
                    <DataListPanel v-else page-toolbar :delete-resource="practiceResource(win.module.id, win.panel)"
                      :columns="practiceListConfig(win.module.id, win.panel).columns"
                      :filters="practiceListConfig(win.module.id, win.panel).filters"
                      :filter-values="practiceModuleState(win.module.id).filters[win.panel]"
                      :loading="practiceModuleState(win.module.id).loading"
                      v-model:pagination="practiceModuleState(win.module.id).lists[win.panel].pagination"
                      :rows="practiceModuleState(win.module.id).lists[win.panel].items"
                      :storage-key="dataListStorageKey(win, win.panel)"
                      @filter-change="event => setPracticeFilter(win.module.id, win.panel, event)"
                      @page-change="page => loadPracticePanel(win.module.id, win.panel, page)"
                      @reset="resetPracticeFilters(win.module.id, win.panel)"
                      @search="loadPracticePanel(win.module.id, win.panel, 1)"
                    >
                      <template #toolbar>
                        <el-button v-if="showPracticeAddButton(win.module.id, win.panel)" :icon="Plus" @click="openPracticeDialog(win.module.id, win.panel)">新增{{ win.panel === 'scores' ? '成绩' : '成绩方案' }}</el-button>
                        <el-button :icon="RefreshCw" :loading="practiceModuleState(win.module.id).loading" @click="loadPracticePanel(win.module.id, win.panel, 1, true)">刷新</el-button>
                      </template>
                      <template #actions="{ row }">
                        <el-button v-if="showPracticeRowEdit(win.module.id, win.panel, row)" link type="primary" @click="openPracticeDialog(win.module.id, win.panel, row)">编辑</el-button>
                        <el-button v-if="canReviewPracticeRow(win.module.id, win.panel, row)" link type="primary" @click="openPracticeReviewDialog(win.module.id, win.panel, row, 'accept')">通过</el-button>
                        <el-button v-if="canReviewPracticeRow(win.module.id, win.panel, row)" link type="warning" @click="openPracticeReviewDialog(win.module.id, win.panel, row, 'modify')">退回</el-button>
                        <el-button v-if="canReopenPracticeRow(win.module.id, win.panel, row)" link type="danger" @click="openPracticeReopenDialog(win.module.id, win.panel, row)">通过后修改</el-button>
                        <el-button v-if="practiceReviewEntity(win.panel)" size="small" type="primary" plain @click="openPracticeTimelineDialog(win.module.id, win.panel, row)">记录</el-button>
                      </template>
                    </DataListPanel>
                  </div>
                  <div v-else-if="win.panel === 'schedules' && practiceModuleState(win.module.id).schedule.view === 'board'" class="practice-schedule-workspace">
                    <div class="practice-schedule-toolbar">
                      <FilterToolbar class="practice-schedule-filters data-list-filters" :values="practiceModuleState(win.module.id).filters.schedules">
                        <label class="data-list-filter-field">
                          <el-select
                            :model-value="practiceModuleState(win.module.id).module_type"
                            class="filter-select"
                            placeholder="请选择类别"
                            @update:model-value="value => changePracticeModuleType(win.module.id, value, 'schedules')"
                          >
                            <el-option label="全部类别" value="all" />
                            <el-option label="实验" value="lab" />
                            <el-option label="实训" value="training" />
                          </el-select>
                        </label>
                        <label class="data-list-filter-field">
                          <el-select v-model="practiceModuleState(win.module.id).filters.schedules.grade_id" class="filter-select" clearable filterable placeholder="请选择年级" @change="refreshPracticeScheduleBoard(win.module.id)">
                            <el-option v-for="grade in practiceModuleState(win.module.id).options.grades" :key="grade.grade_id" :label="grade.grade_name" :value="grade.grade_id" />
                          </el-select>
                        </label>
                        <label class="data-list-filter-field">
                          <el-select-v2 v-model="practiceModuleState(win.module.id).filters.schedules.dep_id" class="filter-select" clearable filterable placeholder="请选择学院" @change="refreshPracticeScheduleBoard(win.module.id)" :options="listDepartments(practiceModuleState(win.module.id).options, 'practice')" :props="{ label: 'dep_name', value: 'dep_id' }" />
                        </label>
                        <label class="data-list-filter-field">
                          <el-select-v2 v-model="practiceModuleState(win.module.id).filters.schedules.profession_id" :disabled="!practiceModuleState(win.module.id).filters.schedules.dep_id" class="filter-select" clearable filterable placeholder="请选择专业" @change="refreshPracticeScheduleBoard(win.module.id)" :options="practiceScheduleProfessionOptions(win.module.id)" :props="{ label: 'profession_name', value: 'profession_id' }" />
                        </label>
                      </FilterToolbar>
                      <div class="data-list-actions">
                        <PageHeading>
                          <el-button v-if="showPracticeAddButton(win.module.id, win.panel)" :icon="Plus" @click="openPracticeDialog(win.module.id, win.panel)">
                            新增{{ practicePanelLabel(win.panel) }}
                          </el-button>
                          <el-button :icon="RefreshCw" :loading="practiceModuleState(win.module.id).loading" @click="loadPracticePanel(win.module.id, win.panel, 1, true)">
                            刷新
                          </el-button>
                        </PageHeading>
                        <el-segmented
                          v-model="practiceModuleState(win.module.id).schedule.view"
                          :options="practiceScheduleViewOptions"
                          @change="loadPracticePanel(win.module.id, 'schedules', 1)"
                        />
                      </div>
                    </div>
                    <PracticeScheduleBoard
                      :week-start="practiceModuleState(win.module.id).schedule.week_start"
                      :periods="practiceModuleState(win.module.id).schedule.periods"
                      :rows="practiceModuleState(win.module.id).schedule.rows"
                      :loading="practiceModuleState(win.module.id).loading"
                      :readonly="!canManagePractice(win.module.id)"
                      @create="slot => openPracticeScheduleSlot(win.module.id, slot)"
                      @edit="row => openPracticeDialog(win.module.id, 'schedules', row)"
                      @previous-week="changePracticeScheduleWeek(win.module.id, -7)"
                      @next-week="changePracticeScheduleWeek(win.module.id, 7)"
                      @today="resetPracticeScheduleWeek(win.module.id)"
                    />
                  </div>
                  <section v-else-if="win.panel === 'archives' && practiceModuleState(win.module.id).archiveCheck" class="practice-archive-check">
                    <PageHeading :title="practiceModuleState(win.module.id).archiveCheck.plan?.title || '归档检查'" :description="practiceArchiveCheckSummary(win.module.id)" view-key="archive-check">
                      <el-button @click="closePracticeArchiveCheck(win.module.id)">返回版本列表</el-button>
                      <el-button v-if="canCreatePracticeArchive(win.module.id)" type="primary" :disabled="!practiceModuleState(win.module.id).archiveCheck.ready" :loading="practiceModuleState(win.module.id).loading" @click="confirmCreatePracticeArchive(win.module.id)">正式归档</el-button>
                    </PageHeading>
                    <div class="practice-archive-materials">
                      <article v-for="item in practiceModuleState(win.module.id).archiveCheck.items || []" :key="item.key" :class="`is-${item.status}`">
                        <span>{{ practiceArchiveStatusText(item.status) }}</span>
                        <strong>{{ item.name }}</strong>
                        <small>{{ item.count || 0 }} / {{ item.required_count || 0 }}</small>
                        <small v-if="item.next_action">{{ item.next_action }}</small>
                        <small v-for="teacher in item.teachers || []" :key="teacher.teacher_id">{{ teacher.teacher_name || `教师 ${teacher.teacher_id}` }} · {{ practiceArchiveStatusText(teacher.status) }}</small>
                      </article>
                    </div>
                  </section>
                  <DataListPanel page-toolbar :delete-resource="practiceResource(win.module.id, win.panel)"
                    v-else
                    :columns="practiceListConfig(win.module.id, win.panel).columns"
                    :filters="practiceListConfig(win.module.id, win.panel).filters"
                    :filter-values="practiceModuleState(win.module.id).filters[win.panel]"
                    :loading="practiceModuleState(win.module.id).loading"
                    v-model:pagination="practiceModuleState(win.module.id).lists[win.panel].pagination"
                    :rows="practiceModuleState(win.module.id).lists[win.panel].items"
                    :storage-key="dataListStorageKey(win, win.panel)"
                    @filter-change="event => setPracticeFilter(win.module.id, win.panel, event)"
                    @page-change="page => loadPracticePanel(win.module.id, win.panel, page)"
                    @reset="resetPracticeFilters(win.module.id, win.panel)"
                    @search="loadPracticePanel(win.module.id, win.panel, 1)"
                  >
                    <template #toolbar>
                      <el-button v-if="win.panel === 'signIns' && currentRoleType !== 'profession_admin'" type="primary" plain @click="activateWindowPanel(win, 'signIns')">教学班签到与请假</el-button>
                      <el-button
                        v-if="showPracticeAddButton(win.module.id, win.panel)"
                        :icon="Plus"
                        @click="openPracticeDialog(win.module.id, win.panel)"
                      >
                        新增{{ practicePanelLabel(win.panel) }}
                      </el-button>
                      <el-button v-if="win.panel === 'archives'" :icon="FolderOpen" @click="openPracticeArchiveCheck(win.module.id)">
                        归档检查
                      </el-button>
                      <el-button :icon="RefreshCw" :loading="practiceModuleState(win.module.id).loading" @click="loadPracticePanel(win.module.id, win.panel, 1, true)">
                        刷新
                      </el-button>
                      <el-segmented
                        v-if="win.panel === 'schedules'"
                        v-model="practiceModuleState(win.module.id).schedule.view"
                        :options="practiceScheduleViewOptions"
                        @change="loadPracticePanel(win.module.id, 'schedules', 1)"
                      />
                      <el-button
                        v-if="win.panel === 'schedules'"
                        :icon="Download"
                        :loading="practiceModuleState(win.module.id).loading"
                        @click="exportPracticeScheduleList(win.module.id)"
                      >
                        导出
                      </el-button>
                    </template>
                    <template #actions="{ row }">
                      <el-button v-for="file in win.panel === 'reports' ? row.attachments || [] : []" :key="file.id" link type="primary" tag="a" :href="backendUrl(file.url)" target="_blank" rel="noopener noreferrer">{{ file.name || '报告附件' }}</el-button>
                      <el-button v-if="win.panel === 'plans' && isAdminRole" link type="primary" @click="openPracticePlanTeachers(win.module.id, row)">
                        任课教师
                      </el-button>
                      <el-button v-if="showPracticeRowEdit(win.module.id, win.panel, row)" link type="primary" @click="openPracticeDialog(win.module.id, win.panel, row)">
                        编辑
                      </el-button>
                      <el-button v-if="canReviewPracticeRow(win.module.id, win.panel, row)" link type="primary" @click="openPracticeReviewDialog(win.module.id, win.panel, row, 'accept')">
                        通过
                      </el-button>
                      <el-button v-if="canReviewPracticeRow(win.module.id, win.panel, row)" link type="warning" @click="openPracticeReviewDialog(win.module.id, win.panel, row, 'modify')">
                        退回
                      </el-button>
                      <el-button v-if="canReopenPracticeRow(win.module.id, win.panel, row)" link type="danger" @click="openPracticeReopenDialog(win.module.id, win.panel, row)">
                        通过后修改
                      </el-button>
                      <el-button v-if="practiceReviewEntity(win.panel)" size="small" type="primary" plain @click="openPracticeTimelineDialog(win.module.id, win.panel, row)">
                        记录
                      </el-button>
                      <el-button v-if="win.panel === 'archives'" link type="primary" @click="openPracticeArchiveDetail(win.module.id, row)">
                        查看归档
                      </el-button>
                      <el-button v-if="win.panel === 'archives'" link type="success" @click="downloadPracticeArchive(win.module.id, row)">
                        到下载中心领取
                      </el-button>
                    </template>
                  </DataListPanel>
                </div>

                <div v-else-if="isUserManageWindow(win)" class="admin-panel user-admin-panel">
                  <el-alert v-if="userAdminState.listError" type="warning" :closable="false" show-icon>
                    {{ userAdminState.listError }}
                    <el-button link type="primary" @click="loadUserAccounts(userAdminState.retryPage)">重新查询</el-button>
                  </el-alert>
                  <DataListPanel page-toolbar delete-resource="admin.account"
                    :columns="userListColumns"
                    :filters="userListFilters"
                    :extra-filter-keys="['dep_id', 'profession_id', 'class_id']"
                    :filter-values="userAdminState.filters"
                    :loading="userAdminState.loading"
                    v-model:pagination="userAdminState.pagination"
                    :rows="userAdminState.items"
                    :storage-key="dataListStorageKey(win, 'users')"
                    @filter-change="setUserFilter"
                    @page-change="page => loadUserAccounts(page)"
                    @reset="resetUserFilters"
                    @search="loadUserAccounts(1)"
                  >
                    <template #filters>
                      <span v-if="userAdminState.filterOptionsError" role="alert">{{ userAdminState.filterOptionsError }}</span>
                      <RemoteAcademicSelect v-if="['teacher', 'student'].includes(userAdminState.filters.role_type)" :model-value="userAdminState.filters.dep_id" type="department" :role-type="userAdminState.filters.role_type" :session-key="userFilterSessionKey" label="学院" @update:model-value="value => setUserFilter({ key: 'dep_id', value })" />
                      <RemoteAcademicSelect v-if="userAdminState.filters.role_type === 'student'" :model-value="userAdminState.filters.profession_id" type="profession" role-type="student" :dep-id="userAdminState.filters.dep_id" :session-key="userFilterSessionKey" label="专业" @update:model-value="value => setUserFilter({ key: 'profession_id', value })" />
                      <RemoteAcademicSelect v-if="userAdminState.filters.role_type === 'student'" :model-value="userAdminState.filters.class_id" type="class" role-type="student" :dep-id="userAdminState.filters.dep_id" :profession-id="userAdminState.filters.profession_id" :session-key="userFilterSessionKey" label="班级" @update:model-value="value => setUserFilter({ key: 'class_id', value })" />
                      <span v-if="!['teacher', 'student'].includes(userAdminState.filters.role_type)" class="user-filter-hint">学院、专业、班级筛选请先选择教师或学生</span>
                    </template>
                    <template #toolbar>
                      <el-button v-if="canManageConfig" type="primary" :icon="Plus" @click="openUserDialog()">
                        新增用户
                      </el-button>
                      <el-button v-if="canManageAccounts" :icon="Upload" @click="openAccountImport('teacher')">导入教师</el-button>
                      <el-button v-if="canManageAccounts" :icon="UsersRound" @click="openAccountImport('student')">学生导入用户</el-button>
                      <el-button v-if="hasPermission('edu:data:import')" :icon="Upload" @click="openModule(modules.find(item => item.id === 'eduData'))">
                        导入学生档案
                      </el-button>
                      <el-button :icon="RefreshCw" :loading="userAdminState.loading" @click="loadUserAccounts(userAdminState.pagination.page || 1)">
                        刷新
                      </el-button>
                    </template>
                    <template #cell-wechat_bound="{ row }">
                      <el-button link :type="row.wechat_bound ? 'success' : 'primary'" :aria-label="`${row.name || row.login_name}的企业微信绑定`" @click="openUserDetailDialog(row, 'wechat')">{{ row.wechat_bound ? '已绑定' : '未绑定' }}</el-button>
                    </template>
                    <template #actions="{ row }">
                      <el-button v-if="canManageConfig" link type="primary" :disabled="!canMaintainUser(row)" @click="openUserDialog(row)">
                        编辑
                      </el-button>
                      <template v-if="canAssignModules">
                        <el-button v-for="role in row.roles?.filter(isScopedRole)" :key="role.id" link type="primary"
                          :disabled="!canChangeRoles(row)" :title="canChangeRoles(row) ? role.name : '不能修改本人的授权或更高级别账号'"
                          @click="moduleAccessTarget = { account: row, role }">
                          {{ row.roles.filter(isScopedRole).length > 1 ? role.name + '分管模块' : '分管模块' }}
                        </el-button>
                      </template>
                      <el-button
                        v-if="canManageConfig"
                        link
                        :type="row.status === 'enabled' ? 'warning' : 'success'"
                        :disabled="!canChangeRoles(row)"
                        @click="toggleUserStatus(row)"
                      >
                        {{ row.status === 'enabled' ? '停用' : '启用' }}
                      </el-button>
                      <el-button v-if="canManageConfig" link type="warning" :disabled="!canMaintainUser(row)" @click="openResetPasswordDialog(row)">
                        重置密码
                      </el-button>
                      <el-button
                        link
                        type="success"
                        :loading="userAdminState.passkeyLoadingId === row.id"
                        :disabled="!canGenerateLoginPasskey(row)"
                        @click="copyAdminLoginUrl(row)"
                      >
                        一键登录
                      </el-button>
                      <el-button link type="primary" @click="openUserDetailDialog(row, 'logs')">
                        日志
                      </el-button>
                      <el-button link type="primary" @click="openUserDetailDialog(row, 'bindings')">
                        账号绑定信息
                      </el-button>
                      <el-button link type="primary" @click="openUserDetailDialog(row, 'wechat')">
                        企业微信绑定 / 解绑
                      </el-button>
                    </template>
                  </DataListPanel>
                  <OperationDialog
                    :visible="userAdminState.dialogVisible"
                    :title="userAdminState.editing.id ? '编辑用户' : '新增用户'"
                    dialog-class="menu-dialog"
                    :busy="userAdminState.loading"
                    @close="closeUserDialog"
                  >
                      <div class="operation-form menu-dialog-form user-account-form" :inert="userAdminState.loading">
                        <el-alert v-if="userAdminState.message" class="span-2" :title="userAdminState.message" type="warning" :closable="false" show-icon />
                        <label><FormFieldLabel :required="true">姓名</FormFieldLabel><input v-model="userAdminState.editing.name" maxlength="80"></label>
                        <label><FormFieldLabel :required="true">登录账号</FormFieldLabel><input v-model="userAdminState.editing.login_name" maxlength="80"></label>
                        <label><FormFieldLabel :required="false">手机</FormFieldLabel><input v-model="userAdminState.editing.mobile"></label>
                        <label><FormFieldLabel :required="false">邮箱</FormFieldLabel><input v-model="userAdminState.editing.email"></label>
                        <label>
                          <FormFieldLabel :required="false">状态</FormFieldLabel>
                          <el-switch v-model="userAdminState.editing.status" :disabled="editingOwnAccount" active-value="enabled" inactive-value="disabled" active-text="启用" inactive-text="停用" />
                        </label>
                        <label>
                          <FormFieldLabel :required="false" help="填写时为 6 至 72 字节。编辑留空保留原密码，新建留空由系统生成初始密码。">{{ userAdminState.editing.id ? '新密码' : '初始密码' }}</FormFieldLabel>
                          <input v-model="userAdminState.editing.password" type="password" :placeholder="userAdminState.editing.id ? '留空保留原密码' : '留空使用系统初始密码'">
                        </label>
                        <label>
                          <FormFieldLabel :required="true" :help="userAdminState.singleRole ? '当前服务端仅支持一个角色。' : '至少选择一个角色。登录后可在头像菜单切换角色。'">所属角色</FormFieldLabel>
                          <el-select v-model="userAdminState.editing.role_ids" multiple :multiple-limit="userAdminState.singleRole ? 1 : 0" filterable :disabled="editingOwnAccount" placeholder="请选择角色" @change="handleUserRoleChange">
                            <el-option v-for="role in manageableUserRoles()" :key="role.id" :label="role.name" :value="Number(role.id)" />
                          </el-select>
                        </label>
                        <label>
                          <FormFieldLabel :required="true" help="每次登录默认使用此角色。">默认角色</FormFieldLabel>
                          <el-select v-model="userAdminState.editing.role_id" :disabled="editingOwnAccount || editingRoles.length < 2" placeholder="请先选择所属角色">
                            <el-option v-for="role in editingRoles" :key="role.id" :label="role.name" :value="Number(role.id)" />
                          </el-select>
                        </label>
                        <small v-if="editingOwnAccount" class="span-2">不能修改自己的角色和组织范围。</small>
                        <template v-else v-for="{ role, profile, roles } in editingProfiles" :key="role.id">
                          <div class="span-2 user-profile-heading">
                            <strong>{{ roles.map(item => item.name).join('、') }}</strong>
                            <small v-if="roles.length > 1">同类角色共用一份档案。</small>
                            <small v-if="isScopedRole(role)">保存后可在「组织范围」添加其他学院或专业，再设置分管模块。</small>
                          </div>
                          <label v-if="role.role_type === 'student'"><FormFieldLabel :required="false">学号</FormFieldLabel><input v-model="profile.student_num"></label>
                          <label v-if="role.role_type === 'teacher'"><FormFieldLabel :required="false">工号</FormFieldLabel><input v-model="profile.teacher_num"></label>
                          <label v-if="role.role_type === 'student'">
                            <FormFieldLabel :required="false">年级</FormFieldLabel>
                            <el-select v-model="profile.grade_id" clearable filterable placeholder="请选择年级" @change="handleUserAcademicChange(profile, 'grade_id')">
                              <el-option v-for="grade in adminState.options.grades" :key="grade.grade_id" :label="grade.grade_name" :value="grade.grade_id" />
                            </el-select>
                          </label>
                          <label v-if="role.role_type === 'student'">
                            <FormFieldLabel :required="false">毕业届次</FormFieldLabel>
                            <el-select v-model="profile.graduation_cohort_id" clearable filterable placeholder="请选择毕业届次">
                              <el-option v-for="cohort in adminState.options.graduationCohorts" :key="cohort.cohort_id" :label="cohort.cohort_name" :value="cohort.cohort_id" />
                            </el-select>
                          </label>
                          <label v-if="role.role_type === 'enterprise'">
                            <FormFieldLabel :required="false" help="已保存的企业可在「组织范围」中移除。">所属企业</FormFieldLabel>
                            <el-select-v2 v-model="profile.company_id" :clearable="!userAdminState.originalProfiles[role.id]?.company_id" filterable placeholder="请选择企业" :options="adminState.options.companies" :props="{ label: 'company_name', value: 'company_id' }" />
                          </label>
                          <label v-else>
                            <FormFieldLabel :required="true">{{ isScopedRole(role) ? '默认学院' : '所属学院' }}</FormFieldLabel>
                            <el-select-v2 v-model="profile.dep_id" clearable filterable placeholder="请选择所属学院" @change="handleUserAcademicChange(profile, 'dep_id')" :options="filterAcademicDepartments(adminState.options, profile)" :props="{ label: 'dep_name', value: 'dep_id' }" />
                          </label>
                          <label v-if="['student', 'profession_admin'].includes(role.role_type)">
                            <FormFieldLabel :required="true">{{ isScopedRole(role) ? '默认专业' : '所属专业' }}</FormFieldLabel>
                            <el-select-v2 v-model="profile.profession_id" clearable filterable placeholder="请选择所属专业" @change="handleUserAcademicChange(profile, 'profession_id')" :options="filterAcademicProfessions(adminState.options, profile)" :props="{ label: 'profession_name', value: 'profession_id' }" />
                          </label>
                          <label v-if="role.role_type === 'student'">
                            <FormFieldLabel :required="false" help="选择班级后同步年级、学院和专业，各项须一致。">所在班级</FormFieldLabel>
                            <el-select-v2 v-model="profile.class_id" clearable filterable placeholder="请选择所在班级" @change="handleUserAcademicChange(profile, 'class_id')" :options="filterAcademicClasses(adminState.options, profile)" :props="{ label: 'class_name', value: 'class_id' }" />
                          </label>
                          <label v-if="role.role_type === 'student'"><FormFieldLabel :required="false" help="可补充档案班号。">班号</FormFieldLabel><input v-model="profile.class_num"></label>
                        </template>
                      </div>
                      <footer>
                        <el-button :disabled="userAdminState.loading" @click="closeUserDialog">取消</el-button>
                        <el-button type="primary" :icon="Save" :loading="userAdminState.loading" @click="saveUserConfig">
                          保存
                        </el-button>
                      </footer>
                  </OperationDialog>
                  <OperationDialog
                    :visible="userAdminState.passwordDialogVisible"
                    title="重置密码"
                    dialog-class="menu-dialog"
                    :busy="userAdminState.loading"
                    @close="closeResetPasswordDialog"
                  >
                      <div class="operation-form menu-dialog-form">
                        <label><span>用户</span><input :value="userAdminState.passwordForm.name" disabled></label>
                        <label><FormFieldLabel :required="true" help="至少 6 位，重置后使用新密码登录。">新密码</FormFieldLabel><input v-model="userAdminState.passwordForm.password" type="password" placeholder="请输入新密码" maxlength="120"></label>
                      </div>
                      <footer>
                        <el-button @click="closeResetPasswordDialog">取消</el-button>
                        <el-button type="primary" :icon="Save" :loading="userAdminState.loading" @click="resetUserPassword">
                          保存
                        </el-button>
                      </footer>
                  </OperationDialog>
                  <OperationDialog
                    :visible="userAdminState.detailDialogVisible"
                    :title="userDetailTitle"
                    dialog-class="user-detail-dialog"
                    :busy="userAdminState.detailLoading"
                    @close="closeUserDetailDialog"
                  >
                      <div class="user-detail-body">
                        <section class="user-detail-summary">
                          <strong>{{ userAdminState.detail.account?.name || '-' }}</strong>
                          <span>{{ userAdminState.detail.account?.login_name || '-' }} / {{ userRolesText(userAdminState.detail.account) }}</span>
                        </section>
                        <el-alert v-if="userAdminState.message" :title="userAdminState.message" type="warning" :closable="false" />
                        <template v-if="userAdminState.detailMode === 'logs'">
                          <el-table :width-storage-key="`app:userAdminState-detail-logs:${win.module.id}:${win.panel}`"
                            v-bind="userLogOrder" :data="userAdminState.detail.logs"
                            height="340"
                            stripe
                            v-loading="userAdminState.detailLoading"
                          >
                            <el-table-column type="index" label="序号" width="66" align="center" :index="index => tableSequence(index, userAdminState.detailPagination)" />
                            <el-table-column prop="id" label="ID" width="76" />
                            <el-table-column column-key="action" label="操作" min-width="180">
                              <template #default="{ row }">
                                {{ row.operation || row.action || row.path || '-' }}
                              </template>
                            </el-table-column>
                            <el-table-column column-key="login_method" label="登录方式 / 结果" width="155" :formatter="logLoginText" />
                            <el-table-column column-key="terminal" label="终端" width="165" :formatter="row => row.terminal || '—'" />
                            <el-table-column prop="ip" label="IP" width="130" />
                            <el-table-column column-key="request" label="内容" min-width="240">
                              <template #default="{ row }">
                                {{ logPayloadText(row.payload) }}
                              </template>
                            </el-table-column>
                            <el-table-column prop="created_at" label="时间" width="168" />
                          </el-table>
                          <div class="user-detail-pagination">
                            <span>共 {{ userAdminState.detailPagination.total || 0 }} 条日志</span>
                            <ListPagination
                              size="small"
                              layout="prev, pager, next"
                              :current-page="userAdminState.detailPagination.page || 1"
                              v-model:page-size="userAdminState.detailPagination.page_size"
                              :total="userAdminState.detailPagination.total || 0"
                              @current-change="loadUserDetailPage"
                            />
                          </div>
                        </template>
                        <template v-else>
                          <section v-if="userAdminState.detailMode !== 'wechat'" class="detail-table-block">
                            <header>
                              <strong>其他登录账号</strong>
                              <small>{{ userAdminState.detail.boundAccounts.length }} 个</small>
                            </header>
                            <el-table :width-storage-key="`app:userAdminState-detail-boundAccounts:${win.module.id}:${win.panel}`" local-pagination :data="userAdminState.detail.boundAccounts" height="190" stripe v-loading="userAdminState.detailLoading">
                              <el-table-column type="index" label="序号" width="66" align="center" />
                              <el-table-column prop="id" label="ID" width="76" />
                              <el-table-column prop="login_name" label="登录账号" min-width="140" />
                              <el-table-column prop="role_name" label="角色" min-width="130" />
                              <el-table-column label="状态" width="96">
                                <template #default="{ row }">
                                  <el-tag :type="statusTagType(row.status)">
                                    {{ statusText(row.status) }}
                                  </el-tag>
                                </template>
                              </el-table-column>
                              <el-table-column prop="created_at" label="创建时间" width="168" />
                            </el-table>
                          </section>
                          <section class="detail-table-block">
                            <header>
                              <strong>企业微信绑定</strong>
                              <small>{{ userAdminState.detail.wechatAccounts.filter(item => item.valid).length }} 个有效绑定</small>
                            </header>
                            <el-table :width-storage-key="`app:userAdminState-detail-wechatAccounts:${win.module.id}:${win.panel}`" local-pagination :data="userAdminState.detail.wechatAccounts" height="190" stripe empty-text="尚未绑定企业微信" v-loading="userAdminState.detailLoading">
                              <el-table-column type="index" label="序号" width="66" align="center" />
                              <el-table-column prop="wechat_userid" label="企业微信账号" min-width="150" />
                              <el-table-column prop="wechat_name" label="姓名" min-width="120" />
                              <el-table-column prop="mobile" label="手机" min-width="130" />
                              <el-table-column prop="email" label="邮箱" min-width="160" />
                              <el-table-column label="状态" width="100"><template #default="{ row }"><el-tag :type="row.valid ? 'success' : 'warning'">{{ row.valid ? '有效' : '已失效' }}</el-tag></template></el-table-column>
                              <el-table-column prop="created_at" label="绑定时间" width="168" />
                              <el-table-column row-actions v-if="canUnbindUserWechat" label="操作">
                                <template #default="{ row }">
                                  <el-button link type="danger" :disabled="userAdminState.detailLoading || !canMaintainUser(userAdminState.detail.account)" @click="unbindUserWechat(row)">解绑</el-button>
                                </template>
                              </el-table-column>
                            </el-table>
                          </section>
                        </template>
                      </div>
                  </OperationDialog>
                  <small v-if="userAdminState.message">{{ userAdminState.message }}</small>
                </div>

                <div v-else-if="isArchiveManageWindow(win)" class="admin-panel archive-panel" :class="{ 'department-archive': archiveTypeForWindow(win) === 'department' }">
                  <PageHeading :title="archiveDefinitionForWindow(win).name + '管理'">
                    <el-button :icon="RefreshCw" :loading="archiveStateForWindow(win).loading" @click="loadArchiveItems(archiveTypeForWindow(win), archiveStateForWindow(win).pagination.page)">
                      刷新
                    </el-button>
                    <DepartmentFilterSettings v-if="archiveTypeForWindow(win) === 'department'" :key="workspaceContextKey" @saved="invalidateDepartmentFilters" />
                    <el-button :icon="Plus" :loading="archiveEditorLoading(win)" @click="openArchiveDialog(win)">
                      新增
                    </el-button>
                    <a
                      v-if="archiveTypeForWindow(win) === 'profession'"
                      class="archive-template-link"
                      :href="professionImportTemplateUrl()"
                      target="_blank"
                      rel="noopener noreferrer"
                    >下载模板</a>
                    <el-button
                      v-if="canImportArchiveExcel(archiveTypeForWindow(win))"
                      :icon="Upload"
                      :loading="archiveStateForWindow(win).importing"
                      @click="chooseArchiveExcel(archiveTypeForWindow(win))"
                    >
                      导入Excel
                    </el-button>
                  </PageHeading>
                  <div class="archive-filter-bar data-list-toolbar">
                    <div class="data-list-query">
                    <FilterToolbar class="data-list-filters" :values="archiveStateForWindow(win).filters">
                      <label :class="{ 'filter-active': hasFilterValue(archiveStateForWindow(win).filters.keyword) }">
                        <span>关键词</span>
                        <input
                          v-model="archiveStateForWindow(win).filters.keyword"
                          :placeholder="archiveKeywordPlaceholder(archiveTypeForWindow(win))"
                          @keyup.enter="loadArchiveItems(archiveTypeForWindow(win), 1)"
                        >
                      </label>
                      <label v-if="archiveTypeForWindow(win) === 'department'" :class="{ 'filter-active': archiveStates.department.filters.filter_teaching !== 'all' }">
                        <span>教学单位</span>
                        <el-select v-model="archiveStates.department.filters.filter_teaching" class="filter-select" @change="loadArchiveItems('department', 1)">
                          <el-option value="all" label="全部" />
                          <el-option value="true" label="是" />
                          <el-option value="false" label="否" />
                        </el-select>
                      </label>
                      <label :class="{ 'filter-active': archiveStateForWindow(win).filters.filter_flag !== 'all' }">
                        <span>状态</span>
                        <el-select
                          v-model="archiveStateForWindow(win).filters.filter_flag"
                          class="filter-select"
                          :class="{ 'is-filter-active': archiveStateForWindow(win).filters.filter_flag !== 'all' }"
                          filterable
                          placeholder="请选择状态"
                          @change="loadArchiveItems(archiveTypeForWindow(win), 1)"
                        >
                          <el-option v-for="option in archiveStatusFilterOptions" :key="option.value" :label="option.label" :value="option.value" />
                        </el-select>
                      </label>
                    </FilterToolbar>
                    <div class="data-list-query-actions">
                      <el-button type="primary" :icon="Search" :loading="archiveStateForWindow(win).loading" @click="loadArchiveItems(archiveTypeForWindow(win), 1)">
                        查询
                      </el-button>
                      <el-button @click="resetArchiveFilters(archiveTypeForWindow(win))">
                        重置
                      </el-button>
                    </div>
                    </div>
                  </div>
                  <el-table collapsible-filters :width-storage-key="`app:archiveStateForWindow-win-items:${win.module.id}:${win.panel}`" :data="archiveTypeForWindow(win) === 'department' ? orderedDepartments : archiveStateForWindow(win).items" :list-sort="archiveStateForWindow(win).filters" @list-sort="sort => sortArchive(archiveTypeForWindow(win), sort)" :row-key="archiveTypeForWindow(win) === 'department' ? 'dep_id' : undefined" :delete-resource="'archive.' + archiveTypeForWindow(win)" @records-deleted="loadArchiveItems(archiveTypeForWindow(win), 1)" height="100%" stripe highlight-current-row @row-click="archiveStateForWindow(win).message = ''">
                    <DepartmentOrderColumn
                      v-if="archiveTypeForWindow(win) === 'department' && canManageDepartments && !archiveStates.department.pagination.filtered && !archiveStates.department.filters.sort_by && !archiveStates.department.filters.list_filters"
                      :items="archiveStates.department.items"
                      :loading="archiveStates.department.loading"
                      @move="moveDepartmentRow"
                    />
                    <el-table-column v-else type="index" label="序号" width="66" align="center" :index="index => tableSequence(index, archiveStateForWindow(win).pagination)" />
                    <el-table-column :prop="archiveIdFieldForWindow(win)" label="ID" width="76" />
                    <el-table-column
                      v-for="field in archiveTableFieldsForWindow(win)"
                      :key="field.key"
                      :prop="field.key"
                      :label="field.label"
                      :min-width="field.minWidth || 120"
                    >
                      <template #default="{ row }">
                        <el-switch
                          v-if="archiveTypeForWindow(win) === 'department' && field.key === 'flag' && row.dep_id && canManageDepartments"
                          :model-value="row.flag === 'on'" inline-prompt active-text="启用" inactive-text="停用" :width="56"
                          :aria-label="`${row.dep_name}启用状态`" :loading="savingDepartments.has(row.dep_id)"
                          :disabled="archiveStates.department.loading || archiveStates.department.dialogVisible"
                          :before-change="() => changeDepartmentStatus(row)" @click.stop
                        />
                        <template v-else>{{ archiveFieldText(field, row[field.key]) }}</template>
                      </template>
                    </el-table-column>
                    <el-table-column row-actions label="操作">
                      <template #default="{ row }">
                        <el-button link type="primary" :loading="archiveEditorLoading(win)" :disabled="archiveTypeForWindow(win) === 'department' && savingDepartments.has(row.dep_id)" @click="openArchiveDialog(win, row)">编辑</el-button>
                        <el-button link type="danger" :disabled="archiveStateForWindow(win).loading || (archiveTypeForWindow(win) === 'department' && savingDepartments.has(row.dep_id))" @click="deleteArchiveConfig(archiveTypeForWindow(win), row)">删除</el-button>
                      </template>
                    </el-table-column>
                  </el-table>
                  <div class="archive-pagination data-list-pagination">
                    <span>共 {{ archiveStateForWindow(win).pagination.total || 0 }} 条</span>
                    <template v-if="archiveTypeForWindow(win) === 'department'">
                      <template v-if="canManageDepartments">
                        <el-button v-if="archiveStates.department.pagination.filtered" link type="primary" :disabled="archiveStates.department.loading" @click="resetArchiveFilters('department')">显示全部并排序</el-button>
                        <span v-else-if="archiveStates.department.filters.sort_by || archiveStates.department.filters.list_filters">取消表头排序和筛选后，可拖动序号保存学院顺序</span>
                        <span v-else-if="archiveStates.department.items.length > 1">拖动序号旁的手柄调整顺序，松开即保存</span>
                      </template>
                    </template>
                    <ListPagination
                      v-else
                      size="small"
                      layout="prev, pager, next"
                      :current-page="archiveStateForWindow(win).pagination.page || 1"
                      v-model:page-size="archiveStateForWindow(win).pagination.page_size"
                      :total="archiveStateForWindow(win).pagination.total || 0"
                      @current-change="page => loadArchiveItems(archiveTypeForWindow(win), page)"
                    />
                  </div>
                  <OperationDialog
                    :visible="archiveStateForWindow(win).dialogVisible"
                    :title="archiveStateForWindow(win).editing.id ? `编辑${archiveDefinitionForWindow(win).name}` : `新增${archiveDefinitionForWindow(win).name}`"
                    dialog-class="menu-dialog"
                    :busy="archiveStateForWindow(win).loading"
                    @close="closeArchiveDialog(archiveTypeForWindow(win))"
                  >
                      <div class="operation-form menu-dialog-form">
                      <label
                        v-for="field in archiveFieldsForWindow(win)"
                        :key="field.key"
                      >
                        <FormFieldLabel :required="field.required" :help="field.help">{{ field.label }}</FormFieldLabel>
                        <el-switch
                          v-if="archiveFieldUsesSwitch(field)"
                          v-model="archiveStateForWindow(win).editing[field.key]"
                          :active-value="archiveSwitchActiveValue(field)"
                          :inactive-value="archiveSwitchInactiveValue(field)"
                          :active-text="archiveSwitchActiveText(field)"
                          :inactive-text="archiveSwitchInactiveText(field)"
                        />
                        <el-select-v2
                          v-else-if="field.options"
                          v-model="archiveStateForWindow(win).editing[field.key]"
                          clearable
                          filterable
                          :placeholder="`请选择${field.label}`"
                          @change="handleArchiveFieldChange(archiveTypeForWindow(win), field.key)"
                         :options="archiveEditFieldOptions(field, archiveTypeForWindow(win))" :props="{ label: 'label', value: 'value' }" />
                        <input
                          v-else
                          v-model="archiveStateForWindow(win).editing[field.key]"
                          :type="field.inputType || 'text'"
                          :required="field.required"
                        >
                      </label>
                      </div>
                      <footer>
                        <el-button @click="closeArchiveDialog(archiveTypeForWindow(win))">取消</el-button>
                        <el-button type="primary" :icon="Save" :loading="archiveStateForWindow(win).loading" @click="saveArchiveConfig(archiveTypeForWindow(win))">
                          保存
                        </el-button>
                      </footer>
                  </OperationDialog>
                  <small v-if="archiveStateForWindow(win).message">{{ archiveStateForWindow(win).message }}</small>
                </div>

                <div v-else-if="win.module.id === 'config' && win.panel === 'operationGuides'" class="admin-panel guide-admin-panel">
                  <PageHeading>
                    <el-button type="primary" :icon="Plus" :disabled="!hasPermission('guide:save')" @click="openGuideAdminDialog()">
                      新增说明
                    </el-button>
                    <el-button :icon="RefreshCw" :loading="guideAdminState.loading" @click="loadGuideAdminItems(true)">
                      读取
                    </el-button>
                  </PageHeading>
                  <section class="guide-admin-list">
                    <el-table :width-storage-key="`app:guideAdminState-items:${win.module.id}:${win.panel}`" local-pagination :data="guideAdminState.items" delete-resource="guide.item" @records-deleted="loadGuideAdminItems(true)" height="100%" stripe>
                      <el-table-column type="index" label="序号" width="66" align="center" />
                      <el-table-column label="模块" width="150">
                        <template #default="{ row }">
                          {{ guideModuleName(row.module_key) }}
                        </template>
                      </el-table-column>
                      <el-table-column prop="title" label="标题" min-width="180" />
                      <el-table-column label="内容摘要" min-width="260">
                        <template #default="{ row }">
                          <span class="guide-content-preview">{{ guideContentPreview(row.content) }}</span>
                        </template>
                      </el-table-column>
                      <el-table-column prop="sort" label="排序" width="90" />
                      <el-table-column prop="updated_at" label="更新时间" width="168" />
                      <el-table-column row-actions label="操作">
                        <template #default="{ row }">
                          <el-button link type="primary" :disabled="!hasPermission('guide:save')" @click="openGuideAdminDialog(row)">
                            编辑
                          </el-button>
                          <el-button link type="danger" :disabled="!hasPermission('guide:delete')" @click="deleteGuideAdminItem(row)">
                            删除
                          </el-button>
                        </template>
                      </el-table-column>
                    </el-table>
                  </section>
                  <small v-if="guideAdminState.message">{{ guideAdminState.message }}</small>

                  <OperationDialog
                    :visible="guideAdminState.dialogVisible"
                    :title="guideAdminState.dialogMode === 'edit' ? '编辑操作说明' : '新增操作说明'"
                    dialog-class="guide-edit-dialog"
                    :busy="guideAdminState.loading"
                    @close="closeGuideAdminDialog"
                  >
                      <div class="guide-admin-fields">
                        <label>
                          <FormFieldLabel :required="true" help="选择本说明所属模块。">模块</FormFieldLabel>
                          <el-select v-model="guideAdminState.editing.module_key" filterable placeholder="选择模块">
                            <el-option
                              v-for="item in guideModuleOptions"
                              :key="item.value"
                              :label="item.label"
                              :value="item.value"
                            />
                          </el-select>
                        </label>
                        <label>
                          <FormFieldLabel :required="true">标题</FormFieldLabel>
                          <input v-model="guideAdminState.editing.title">
                        </label>
                        <label>
                          <FormFieldLabel :required="false" help="留空按 0 保存。">排序</FormFieldLabel>
                          <input v-model="guideAdminState.editing.sort" type="number">
                        </label>
                      </div>
                      <FormFieldLabel :required="false">说明内容</FormFieldLabel>
                      <div class="rich-editor-toolbar">
                        <button type="button" @click="applyGuideFormat('bold')">B</button>
                        <button type="button" @click="applyGuideFormat('insertUnorderedList')">列表</button>
                        <button type="button" @click="insertGuideTemplate">模板</button>
                      </div>
                      <div
                        ref="guideEditorRef"
                        class="rich-editor"
                        contenteditable="true"
                        @input="syncGuideEditor"
                        @paste="pasteGuideContent"
                        @drop.prevent
                      />
                      <footer>
                        <el-button @click="closeGuideAdminDialog">取消</el-button>
                        <el-button
                          type="primary"
                          :icon="Save"
                          :disabled="!hasPermission('guide:save')"
                          :loading="guideAdminState.loading"
                          @click="saveGuideAdminItem"
                        >
                          保存
                        </el-button>
                      </footer>
                  </OperationDialog>
                </div>

                <DirectiveManager v-else-if="win.module.id === 'directiveFiles' && canManageDirectives" :key="workspaceContextKey" :request="request">
                  <template #editor-heading="{ title }"><PageHeading :title="title" description="发布后，指定角色可在有权访问的模块中查看原件。" /></template>
                </DirectiveManager>

                <div v-else-if="win.module.id === 'doc'" class="module-content-panel">
                  <DocCenter :can-manage="hasPermission('doc:manage')" />
                </div>

                <div v-else-if="win.module.id === 'templateLib'" class="module-content-panel">
                  <TemplateLibrary
                    :can-manage="hasPermission('template:manage')"
                    :can-view-message-templates="canViewMessageTemplates"
                    :can-manage-message-templates="canManageMessageTemplates"
                    :can-configure-sms-templates="canConfigureSmsTemplates"
                  />
                </div>

                <div v-else-if="win.module.id === 'expenseManage'" class="module-content-panel">
                  <ExpensePanel :can-manage-budget="hasPermission('expense:budget:manage')" :can-budget="hasPermission('expense:budget:view')" :key="[workspaceContextKey,schoolDemo.selection].join(':')" :request="request" :backend-url="backendUrl" :account-id="businessAccountId" :open-inbox-item="expenseInboxSelection" :can-view="hasPermission('expense:view')" :can-create="hasPermission('expense:manage')" :can-export="hasPermission('expense:export')" @close-inbox-item="expenseInboxSelection = null" />
                </div>

                <div v-else-if="win.module.id === 'exportTask'" class="module-content-panel">
                  <ExportTaskCenter
                    :key="downloadTaskScope"
                    :target="win.exportTarget?.scope === downloadTaskScope ? win.exportTarget : null"
                    :account-id="businessAccountId"
                    :can-retry="!schoolDemo.selection && hasPermission('export:view') && (hasPermission('export:retry') || ['super_admin', 'school_admin'].includes(currentRoleType))"
                  />
                </div>

                <PluginPanel v-else-if="win.module.id === 'pluginCenter'" :can-manage="isSchoolConfigRole()" />
                <FavoritePanel
                  v-else-if="win.module.id === 'favorite'"
                  :edit-target="!workspaceFrozen && win.favoriteEdit?.source === workspaceContextKey ? win.favoriteEdit : null"
                  @edit-started="win.favoriteEdit = null"
                  @open-login="openFavoriteLogin"
                  :preferred-open-mode="desktopOpenPreferences.getMode"
                  :key="workspaceContextKey"
                  :session-key="workspaceContextKey"
                  :is-desktop="isFavoriteDesktop"
                  :set-desktop="setFavoriteDesktopShortcut"
                  @changed="refreshFavoriteShortcuts"
                />
                <NotebookPanel page-heading="PageHeading" v-else-if="win.module.id === 'notebook'" :key="noteSessionKey" :ref="el => setNotebookRef(win.id, el)" :request="request" :session-key="noteSessionKey" />
                <ReleaseNotesPanel page-heading="PageHeading" v-else-if="win.module.id === 'releaseNotes'" :request="request" />
                <ListFilterSettings v-else-if="win.module.id === 'config' && win.panel === 'listFilters' && canManageConfig" :key="workspaceContextKey" :catalog="filterCatalog" />
                <SchoolSettingsPanel v-else-if="win.module.id === 'config' && win.panel === 'schoolAppearance' && canManageConfig" :super-admin="permissionState.context.role_type === 'super_admin' && !permissionState.context.sso_impersonated" @updated="applyLoginPageData" />
                <CliPolicyPanel v-else-if="win.module.id === 'config' && win.panel === 'cliAuthorization' && canManageConfig" :key="cliSessionKey" :session-key="cliSessionKey" :public-origin="publicSchoolOrigin" />
                <SsoClientPanel v-else-if="win.module.id === 'config' && win.panel === 'ssoClients' && canManageConfig" :super-admin="permissionState.context.role_type === 'super_admin' && !permissionState.context.sso_impersonated && !permissionState.context.school_demo" />
                <IamSettingsPanel v-else-if="(win.module.id === 'iamConfig' || (win.module.id === 'config' && win.panel === 'iamConfig')) && hasPermission('iam:manage') && ['super_admin', 'school_admin'].includes(currentRoleType)" :session-key="workspaceContextKey" />
                <WorkflowSettingsPanel v-else-if="(win.module.id === 'workflow' || (win.module.id === 'config' && win.panel === 'workflowSettings')) && canManageWorkflows" :session-key="workspaceContextKey" />
                <MessageChannelSettings v-else-if="win.module.id === 'config' && win.panel === 'messageChannels' && canManageConfig" />
                <ReleaseManager v-else-if="win.module.id === 'config' && win.panel === 'releases' && canManageConfig" />
                <DatabaseSchemaPanel v-else-if="win.module.id === 'config' && win.panel === 'databaseSchema' && canManageConfig" :session-key="[noteSessionKey, permissionState.context.school_id, permissionState.context.role_id, permissionState.context.role_type].join(':')" />

                <div v-else-if="win.module.source === 'menu'" class="module-content-panel menu-module-panel">
                  <section class="menu-module-card">
                    <PageHeading :title="win.module.name" :description="win.module.scope" />
                    <div class="menu-module-grid">
                      <button
                        v-for="item in menuModuleChildren(win.module.menuId)"
                        :key="item.id"
                        type="button"
                        @click="openMenuModuleChild(item)"
                      >
                        <AppIcon class="menu-module-child-icon" :menu-key="item.module_key" :icon="item.icon ? resolveMenuIcon(item.icon) : null" :icon-name="item.icon" :icon-url="item.icon_url" :backend-url="backendUrl" />
                        <span>{{ item.name }}</span>
                        <small>{{ menuNodeTypeText(item.type) }}</small>
                      </button>
                    </div>
                    <div v-if="!menuModuleChildren(win.module.menuId).length" class="empty-grid-state">
                      暂无子菜单
                    </div>
                  </section>
                </div>

                <div v-else-if="win.module.id === 'message'" class="message-center-panel">
                  <div class="message-mode-tabs">
                    <button type="button" :class="{ active: !assistantVisible && !workflowInboxVisible }" @click="assistantVisible = false; workflowInboxVisible = false">通知与待办</button>
                    <button type="button" :class="{ active: workflowInboxVisible }" @click="showWorkflowInbox()">审批待办<span v-if="pendingReviewCount">（{{ pendingReviewCount }}）</span></button>
                    <button type="button" :class="{ active: assistantVisible }" @click="assistantVisible = true; workflowInboxVisible = false">问答助手</button>
                    <small>{{ realtimeStatus === 'connected' ? '实时连接' : '自动重连中' }}</small>
                  </div>
                  <AssistantPanel page-heading="PageHeading" v-if="assistantVisible" :key="noteSessionKey" :request="request" />
                  <WorkflowInbox page-heading="PageHeading" v-else-if="workflowInboxVisible" :notification-id="workflowNotificationId" :review-entry="reviewEntry"
                    :request="request" :backend-url="backendUrl" :account-id="businessAccountId" @pending-count="setPendingReviewCount" @open-expense="openExpenseFromWorkflowInbox" />
                  <template v-else>
                  <PageHeading title="通知与待办" view-key="messages" />
                  <div class="message-toolbar">
                    <el-select v-model="messageState.filters.type" placeholder="请选择消息类型" @change="loadMessages(1)">
                      <el-option
                        v-for="item in messageTypeOptions"
                        :key="item.value"
                        :label="item.label"
                        :value="item.value"
                      />
                    </el-select>
                    <el-select v-model="messageState.filters.status" placeholder="请选择消息状态" @change="loadMessages(1)">
                      <el-option
                        v-for="item in messageStatusOptions"
                        :key="item.value"
                        :label="item.label"
                        :value="item.value"
                      />
                    </el-select>
                    <el-input
                      v-model="messageState.filters.keyword"
                      clearable
                      placeholder="搜索标题、内容、发送人"
                      @clear="loadMessages(1)"
                      @keyup.enter="loadMessages(1)"
                    />
                    <el-button type="primary" :icon="Search" :loading="messageState.loading" @click="loadMessages(1)">
                      查询
                    </el-button>
                    <el-button :icon="RefreshCw" :loading="messageState.loading" @click="resetMessageFilters">
                      重置
                    </el-button>
                    <PageHeading>
                      <el-button
                        v-if="canSendMessages"
                        type="primary"
                        :icon="Plus"
                        :loading="messageState.sendDialog.sending"
                        @click="openMessageSendDialog"
                      >
                        发送消息
                      </el-button>
                      <el-button
                        v-if="canViewMessageTemplates"
                        :icon="FileText"
                        :loading="messageState.templateLoading"
                        @click="openMessageTemplateManager"
                      >
                        {{ canManageMessageTemplates ? '流程模板管理' : '流程模板查看' }}
                      </el-button>
                      <el-button
                        type="primary"
                        plain
                        :disabled="messageUnreadCount <= 0"
                        :loading="messageState.loading"
                        @click="markAllMessagesRead"
                      >
                        全部已读
                      </el-button>
                    </PageHeading>
                  </div>

                  <section class="message-im-layout">
                    <aside class="message-summary-strip message-conversation-list">
                    <button
                      v-for="item in messageTypeOptions"
                      :key="`summary-${item.value}`"
                      type="button"
                      :class="{ active: messageState.filters.type === item.value }"
                      @click="setMessageType(item.value)"
                    >
                      <span>{{ item.label }}</span>
                      <strong>{{ messageTypeUnread(item.value) }}</strong>
                    </button>
                    </aside>

                    <div class="message-im-thread">

                  <el-alert
                    v-if="messageState.message"
                    type="warning"
                    :closable="false"
                    show-icon
                    :title="messageState.message"
                  />

                  <section class="message-timeline" v-loading="messageState.loading">
                    <template v-if="messageGroups.length">
                      <BusinessCardList resource="message.inbox" :rows="messageState.items" @deleted="refreshMessageInbox">
                      <div
                        v-for="group in messageGroups"
                        :key="group.key"
                        class="message-day-group"
                      >
                        <div class="message-day-separator">
                          <span>{{ group.label }}</span>
                        </div>
                        <article
                          v-for="item in group.items"
                          :key="item.target_id"
                          class="message-bubble"
                          :class="{ unread: !item.is_read, urgent: item.level === 'urgent', own: isOwnMessage(item) }"
                          @click="handleMessageClick(item)"
                        >
                          <header>
                            <span class="message-kind" :class="item.type">{{ messageTypeText(item.type) }}</span>
                            <strong>{{ item.title }}</strong>
                            <small>{{ messageTimeText(item) }}</small>
                          </header>
                          <p>{{ item.content }}</p>
                          <footer>
                            <BusinessRecordCheck :row="item" />
                            <span>{{ isOwnMessage(item) ? '我发送' : (item.sender_name || '系统') }}</span>
                            <el-tag size="small" :type="messageLevelTagType(item.level)">
                              {{ messageLevelText(item.level) }}
                            </el-tag>
                            <em>{{ item.is_read ? `已读 ${item.read_at || ''}` : '未读' }}</em>
                            <button v-if="workflowNoticeId(item)" type="button" class="message-review-button" @click.stop="handleMessageClick(item)">打开审批</button>
                            <el-button v-else-if="item.link_url" type="primary" link @click.stop="openMessageLink(item)">查看关联</el-button>
                          </footer>
                        </article>
                      </div>
                    </BusinessCardList>
                    </template>
                    <div v-else class="module-empty-state">
                      <strong>暂无消息</strong>
                      <span>新的待办、审核结果和系统通知会在这里按时间显示。</span>
                    </div>
                  </section>

                  <div class="file-pagination">
                    <span>共 {{ messageState.pagination.total }} 条消息，未读 {{ messageUnreadCount }} 条</span>
                    <ListPagination
                      size="small"
                      layout="prev, pager, next"
                      :current-page="messageState.pagination.page"
                      v-model:page-size="messageState.pagination.page_size"
                      :total="messageState.pagination.total"
                      @current-change="loadMessages"
                    />
                  </div>
                    </div>
                  </section>

                  </template>
                  <OperationDialog
                    :visible="messageState.sendDialog.visible"
                    title="发送消息"
                    dialog-class="message-send-dialog"
                    :busy="messageState.sendDialog.sending"
                    @close="closeMessageSendDialog"
                  >
                      <div class="message-send-body">
                        <small>先确定发送范围和收件人，再填写内容或选择模板；发送前可预览最终收件人。</small>
                        <div class="message-send-grid">
                          <label class="message-send-field">
                            <FormFieldLabel :required="true">发送方式</FormFieldLabel>
                            <el-select v-model="messageState.sendDialog.form.send_mode" placeholder="请选择发送方式" @change="handleMessageSendModeChange">
                              <el-option label="直接填写" value="manual" />
                              <el-option label="使用模板" value="template" />
                            </el-select>
                          </label>
                          <label v-if="messageState.sendDialog.form.send_mode === 'template'" class="message-send-field">
                            <FormFieldLabel :required="true">消息模板</FormFieldLabel>
                            <el-select-v2 v-model="messageState.sendDialog.form.template_code" filterable placeholder="请选择模板" @change="handleMessageTemplateChange" :options="(enabledMessageTemplates).map(item => ({ label: `${item.name} / ${item.code}`, value: item.code }))" />
                          </label>
                          <label v-else class="message-send-field">
                            <FormFieldLabel :required="false" help="默认普通。">消息级别</FormFieldLabel>
                            <el-select v-model="messageState.sendDialog.form.level" placeholder="请选择消息级别">
                              <el-option
                                v-for="item in messageLevelOptions"
                                :key="item.value"
                                :label="item.label"
                                :value="item.value"
                              />
                            </el-select>
                          </label>
                          <label class="message-send-field">
                            <FormFieldLabel :required="true">发送范围</FormFieldLabel>
                            <el-select v-model="messageState.sendDialog.form.send_scope" placeholder="请选择发送范围" @change="handleMessageSendScopeChange">
                              <el-option label="指定人员" value="custom" />
                              <el-option label="按角色发送" value="role" />
                              <el-option label="全部账号" value="all" />
                            </el-select>
                          </label>
                          <label v-if="messageState.sendDialog.form.send_scope === 'role'" class="message-send-field">
                            <FormFieldLabel :required="true">接收角色</FormFieldLabel>
                            <el-select v-model="messageState.sendDialog.form.role_type" placeholder="请选择角色">
                              <el-option
                                v-for="item in messageTargetRoleOptions"
                                :key="item.value"
                                :label="item.label"
                                :value="item.value"
                              />
                            </el-select>
                          </label>
                          <label v-else class="message-send-field">
                            <span>接收说明</span>
                            <div class="message-send-hint">
                              {{ messageSendScopeHint }}
                            </div>
                          </label>
                        </div>
                        <section class="message-recipient-preview"><el-checkbox v-model="messageState.sendDialog.form.include_sender">发送一份给自己</el-checkbox><el-button size="small" :loading="messagePreview.loading" @click="loadFinalMessageTargets">预览最终收件人</el-button><span v-if="messagePreview.count !== null">{{ messagePreview.count }} 人：{{ messagePreview.items.map(item => item.name || item.login_name).join('、') }}{{ messagePreview.count > messagePreview.items.length ? '等' : '' }}</span><span v-if="messagePreview.error">{{ messagePreview.error }}</span></section>
                        <div v-if="messageState.sendDialog.form.send_scope === 'custom'" class="message-send-target-panel">
                          <div class="message-send-target-tools">
                            <el-select v-model="messageState.sendDialog.filters.role_type" clearable placeholder="角色" @change="loadMessageTargets">
                              <el-option
                                v-for="item in messageTargetRoleOptions"
                                :key="item.value"
                                :label="item.label"
                                :value="item.value"
                              />
                            </el-select>
                            <el-input
                              v-model="messageState.sendDialog.filters.keyword"
                              clearable
                              placeholder="搜索姓名、账号、手机、角色"
                              @keyup.enter="loadMessageTargets"
                            />
                            <el-button type="primary" :icon="Search" :loading="messageState.targetLoading" @click="loadMessageTargets">
                              查找
                            </el-button>
                          </div>
                          <label class="message-send-field wide">
                            <FormFieldLabel :required="true" help="至少选择一名收件人；发送前可预览最终名单。">收件人</FormFieldLabel>
                            <el-select-v2
                              v-model="messageState.sendDialog.form.account_ids"
                              multiple
                              filterable
                              collapse-tags
                              collapse-tags-tooltip
                              placeholder="请选择收件人"
                             :options="(messageState.targetOptions).map(item => ({ label: messageTargetLabel(item), value: item.id }))" />
                          </label>
                        </div>
                        <div v-if="messageState.sendDialog.form.send_mode === 'manual'" class="message-send-grid message-send-grid-compact">
                          <label class="message-send-field">
                            <FormFieldLabel :required="false" help="默认系统消息。">消息类型</FormFieldLabel>
                            <el-select v-model="messageState.sendDialog.form.type" placeholder="请选择消息类型">
                              <el-option
                                v-for="item in messageTypeOptions.filter(option => option.value !== 'all')"
                                :key="item.value"
                                :label="item.label"
                                :value="item.value"
                              />
                            </el-select>
                          </label>
                          <label class="message-send-field">
                            <FormFieldLabel :required="false" help="默认普通。">消息级别</FormFieldLabel>
                            <el-select v-model="messageState.sendDialog.form.level" placeholder="请选择消息级别">
                              <el-option
                                v-for="item in messageLevelOptions"
                                :key="item.value"
                                :label="item.label"
                                :value="item.value"
                              />
                            </el-select>
                          </label>
                        </div>
                        <label class="message-send-field wide">
                          <FormFieldLabel :required="false" help="待办同时发送站内消息和企业微信，按学校和接收人的通知设置投递。">发送渠道</FormFieldLabel>
                          <el-checkbox-group :model-value="messageChannels(messageState.sendDialog.form)" @update:model-value="messageState.sendDialog.form.channels = $event">
                            <el-checkbox value="internal" disabled>站内消息</el-checkbox>
                            <el-checkbox value="wechat" :disabled="messageState.sendDialog.form.type === 'todo'">企业微信</el-checkbox>
                          </el-checkbox-group>
                        </label>
                        <label v-if="messageState.sendDialog.form.send_mode === 'template'" class="message-send-field wide message-template-vars">
                          <FormFieldLabel :required="false" help="留空按空对象处理；填写时须为有效 JSON 对象。">模板变量 JSON</FormFieldLabel>
                          <el-input
                            v-model="messageState.sendDialog.form.variables_text"
                            type="textarea"
                            :rows="6"
                            placeholder="{ &quot;module_name&quot;: &quot;实习日志&quot;, &quot;status_text&quot;: &quot;通过&quot; }"
                          />
                        </label>
                        <section v-if="messageState.sendDialog.form.send_mode === 'template' && currentMessageTemplate()" class="message-template-preview">
                          <strong>{{ currentMessageTemplate().title_tpl }}</strong>
                          <p>{{ currentMessageTemplate().content_tpl }}</p>
                          <small>变量：{{ messageTemplateVariableText(currentMessageTemplate()) }}</small>
                        </section>
                        <label v-if="messageState.sendDialog.form.send_mode === 'manual'" class="message-send-field wide message-send-title">
                          <FormFieldLabel :required="true">标题</FormFieldLabel>
                          <el-input v-model="messageState.sendDialog.form.title" maxlength="180" show-word-limit />
                        </label>
                        <label v-if="messageState.sendDialog.form.send_mode === 'manual'" class="message-send-field wide message-send-content">
                          <FormFieldLabel :required="true">内容</FormFieldLabel>
                          <el-input
                            v-model="messageState.sendDialog.form.content"
                            type="textarea"
                            :rows="4"
                            maxlength="1000"
                            show-word-limit
                          />
                        </label>
                        <label class="message-send-field wide message-send-link">
                          <FormFieldLabel :required="false" help="可填写系统内页面地址或完整网页链接。">关联地址</FormFieldLabel>
                          <el-input v-model="messageState.sendDialog.form.link_url" placeholder="#panel=internship:applications 或 https://..." />
                        </label>
                      </div>
                      <footer>
                        <el-button @click="closeMessageSendDialog">取消</el-button>
                        <el-button
                          type="primary"
                          :icon="Save"
                          :loading="messageState.sendDialog.sending"
                          @click="submitMessageSend"
                        >
                          发送
                        </el-button>
                      </footer>
                  </OperationDialog>

                  <OperationDialog
                    :visible="messageState.templateManager.visible"
                    title="流程审核待办/消息模板管理"
                    dialog-class="message-template-dialog"
                    :busy="messageState.templateLoading || messageState.templateSyncing"
                    @close="closeMessageTemplateManager"
                  >
                      <div class="data-list-toolbar message-template-filter-bar">
                        <div class="data-list-query">
                        <FilterToolbar class="data-list-filters" :values="messageState.templateFilters">
                        <el-select v-model="messageState.templateFilters.type" placeholder="请选择消息类型" @change="loadMessageTemplates(1)">
                          <el-option
                            v-for="item in messageTemplateTypeOptions"
                            :key="item.value"
                            :label="item.label"
                            :value="item.value"
                          />
                        </el-select>
                        <el-select v-model="messageState.templateFilters.status" placeholder="请选择状态" @change="loadMessageTemplates(1)">
                          <el-option label="全部状态" value="all" />
                          <el-option label="启用" value="enabled" />
                          <el-option label="停用" value="disabled" />
                        </el-select>
                        <el-input v-model="messageState.templateFilters.keyword" clearable placeholder="搜索名称、编码、内容" @keyup.enter="loadMessageTemplates(1)" />
                        </FilterToolbar>
                        <div class="data-list-query-actions">
                        <el-button type="primary" :icon="Search" :loading="messageState.templateLoading" @click="loadMessageTemplates(1)">查询</el-button>
                        </div>
                        </div>
                        <div class="data-list-actions">
                        <el-button
                          v-if="canManageMessageTemplates"
                          :icon="RefreshCw"
                          :loading="messageState.templateSyncing"
                          @click="syncDefaultMessageTemplates"
                        >
                          同步默认流程模板
                        </el-button>
                        <el-button v-if="canManageMessageTemplates" type="primary" :icon="Plus" @click="openMessageTemplateEdit()">新增</el-button>
                        </div>
                      </div>
                      <div class="message-template-table">
                        <el-table collapsible-filters v-bind="templateOrder" :width-storage-key="`app:messageState-templates:${win.module.id}:${win.panel}`" :data="messageState.templates" delete-resource="message.template" @records-deleted="loadMessageTemplates(1)" height="100%" stripe v-loading="messageState.templateLoading">
                          <el-table-column type="index" label="序号" width="66" align="center" :index="index => tableSequence(index, messageState.templatePagination)" />
                          <template #empty>
                            <div class="template-empty-state">
                              <strong>{{ messageTemplateEmptyTitle }}</strong>
                              <span>{{ messageTemplateEmptyText }}</span>
                              <el-button
                                v-if="canManageMessageTemplates"
                                type="primary"
                                :icon="RefreshCw"
                                :loading="messageState.templateSyncing"
                                @click="syncDefaultMessageTemplates"
                              >
                                同步默认流程模板
                              </el-button>
                            </div>
                          </template>
                          <el-table-column prop="name" label="模板名称" min-width="150" />
                          <el-table-column prop="code" label="模板编码" min-width="180" />
                          <el-table-column column-key="type" label="类型" width="100">
                            <template #default="{ row }">{{ messageTypeText(row.type) }}</template>
                          </el-table-column>
                          <el-table-column column-key="level" label="级别" width="90">
                            <template #default="{ row }">{{ messageLevelText(row.level) }}</template>
                          </el-table-column>
                          <el-table-column prop="title_tpl" label="标题模板" min-width="210" show-overflow-tooltip />
                          <el-table-column column-key="status" label="状态" width="90">
                            <template #default="{ row }">
                              <el-tag :type="row.status === 'enabled' ? 'success' : 'info'" size="small">{{ row.status === 'enabled' ? '启用' : '停用' }}</el-tag>
                            </template>
                          </el-table-column>
                          <el-table-column row-actions label="操作">
                            <template #default="{ row }">
                              <template v-if="canManageMessageTemplates">
                                <el-button link type="primary" @click="openMessageTemplateEdit(row)">编辑</el-button>
                                <el-button link type="danger" :disabled="row.is_system" @click="removeMessageTemplate(row)">删除</el-button>
                              </template>
                              <span v-else>-</span>
                            </template>
                          </el-table-column>
                        </el-table>
                      </div>
                      <footer>
                        <span>共 {{ messageState.templatePagination.total }} 个流程审核待办/消息模板</span>
                        <ListPagination
                          size="small"
                          layout="prev, pager, next"
                          :current-page="messageState.templatePagination.page"
                          v-model:page-size="messageState.templatePagination.page_size"
                          :total="messageState.templatePagination.total"
                          @current-change="loadMessageTemplates"
                        />
                      </footer>
                  </OperationDialog>

                  <OperationDialog
                    :visible="messageState.templateEdit.visible"
                    :title="messageState.templateEdit.form.id ? '编辑消息模板' : '新增消息模板'"
                    dialog-class="message-template-edit-dialog"
                    :busy="messageState.templateEdit.saving"
                    @close="closeMessageTemplateEdit"
                  >
                      <div class="message-template-edit-body">
                        <label><FormFieldLabel :required="true">模板名称</FormFieldLabel><el-input v-model="messageState.templateEdit.form.name" maxlength="180" /></label>
                        <label><FormFieldLabel v-if="!messageState.templateEdit.form.is_system" :required="true" help="2 至 120 位，支持字母、数字、下划线、点、冒号和连字符。">模板编码</FormFieldLabel><span v-else>模板编码</span><el-input v-model="messageState.templateEdit.form.code" :disabled="messageState.templateEdit.form.is_system" maxlength="120" /></label>
                        <label><FormFieldLabel :required="false">消息类型</FormFieldLabel><el-select v-model="messageState.templateEdit.form.type" placeholder="请选择消息类型"><el-option v-for="item in messageTemplateTypeOptions.filter(option => option.value !== 'all')" :key="item.value" :label="item.label" :value="item.value" /></el-select></label>
                        <label><FormFieldLabel :required="false">消息级别</FormFieldLabel><el-select v-model="messageState.templateEdit.form.level" placeholder="请选择消息级别"><el-option v-for="item in messageLevelOptions" :key="item.value" :label="item.label" :value="item.value" /></el-select></label>
                        <label><FormFieldLabel :required="false">状态</FormFieldLabel><el-switch v-model="messageState.templateEdit.form.status" active-value="enabled" inactive-value="disabled" active-text="启用" inactive-text="停用" /></label>
                        <label><FormFieldLabel :required="false" help="留空按 100 保存。">排序</FormFieldLabel><el-input v-model.number="messageState.templateEdit.form.sort" type="number" /></label>
                        <label>
                          <FormFieldLabel :required="false" help="待办同时发送站内消息和企业微信。校级管理员可设置短信。">发送渠道</FormFieldLabel>
                          <el-checkbox-group :model-value="messageChannels(messageState.templateEdit.form)" @update:model-value="messageState.templateEdit.form.channels = $event">
                            <el-checkbox value="internal" disabled>站内消息</el-checkbox>
                            <el-checkbox value="wechat" :disabled="messageState.templateEdit.form.type === 'todo'">企业微信</el-checkbox>
                            <el-checkbox value="sms" :disabled="!canConfigureSmsTemplates">短信</el-checkbox>
                          </el-checkbox-group>
                        </label>
                        <label class="wide"><FormFieldLabel :required="true">标题模板</FormFieldLabel><el-input v-model="messageState.templateEdit.form.title_tpl" maxlength="255" show-word-limit /></label>
                        <label class="wide"><FormFieldLabel :required="true">内容模板</FormFieldLabel><el-input v-model="messageState.templateEdit.form.content_tpl" type="textarea" :rows="4" /></label>
                        <label class="wide"><FormFieldLabel :required="false">跳转地址模板</FormFieldLabel><el-input v-model="messageState.templateEdit.form.link_url_tpl" placeholder="#panel={module_key}:{panel_key}" /></label>
                        <label class="wide"><FormFieldLabel :required="false" help="留空按空对象处理；填写时须为有效 JSON 对象。">变量说明 JSON</FormFieldLabel><el-input v-model="messageState.templateEdit.form.variables_text" type="textarea" :rows="5" /></label>
                        <label class="wide"><FormFieldLabel :required="false">说明</FormFieldLabel><el-input v-model="messageState.templateEdit.form.description" type="textarea" :rows="2" maxlength="500" show-word-limit /></label>
                      </div>
                      <footer>
                        <el-button @click="closeMessageTemplateEdit">取消</el-button>
                        <el-button type="primary" :loading="messageState.templateEdit.saving" @click="submitMessageTemplate">保存</el-button>
                      </footer>
                  </OperationDialog>
                </div>

                <div v-else-if="win.module.id === 'file' && win.panel === 'fileManage'" class="admin-panel file-admin">
                  <FilterToolbar class="admin-toolbar file-toolbar" :values="fileState.filters">
                    <el-input
                      v-model="fileState.filters.keyword"
                      clearable
                      placeholder="搜索文件名、上传人、MD5"
                      @keyup.enter="loadFiles(1)"
                    />
                    <el-select v-model="fileState.filters.status" placeholder="请选择文件状态" @change="loadFiles(1)">
                      <el-option label="全部文件" value="all" />
                      <el-option label="正常文件" value="active" />
                      <el-option label="已删除" value="deleted" />
                    </el-select>
                    <el-select v-model="fileState.filters.category" clearable placeholder="分类" @change="loadFiles(1)">
                      <el-option label="学生材料" value="student" />
                      <el-option label="个人资源" value="profile" />
                      <el-option label="通用文件" value="general" />
                    </el-select>
                    <template #actions><el-button :icon="RefreshCw" :loading="fileState.loading" @click="loadFiles(fileState.pagination.page)">
                      读取
                    </el-button>
                  </template></FilterToolbar>
                  <el-table collapsible-filters v-bind="fileOrder" :width-storage-key="`app:fileState-items:${win.module.id}:${win.panel}`" :data="fileState.items" delete-resource="file.item" @records-deleted="loadFiles(1)" height="100%" stripe>
                    <el-table-column type="index" label="序号" width="66" align="center" :index="index => tableSequence(index, fileState.pagination)" />
                    <el-table-column column-key="name" label="文件" min-width="220">
                      <template #default="{ row }">
                        <div class="file-cell">
                          <FolderOpen :size="17" />
                          <span>
                            <strong>{{ row.name }}</strong>
                            <small>{{ row.blob.ext }} / {{ row.blob.mime_type || '-' }}</small>
                          </span>
                        </div>
                      </template>
                    </el-table-column>
                    <el-table-column column-key="category" label="分类" width="110">
                      <template #default="{ row }">
                        <el-tag>{{ fileCategoryText(row.category) }}</el-tag>
                      </template>
                    </el-table-column>
                    <el-table-column column-key="size" label="大小" width="100">
                      <template #default="{ row }">
                        {{ formatFileSize(row.blob.size) }}
                      </template>
                    </el-table-column>
                    <el-table-column column-key="uploader_name" label="上传人" min-width="140">
                      <template #default="{ row }">
                        {{ row.uploader.name || row.uploader.login_name || '-' }}
                      </template>
                    </el-table-column>
                    <el-table-column prop="created_at" label="上传时间" width="168" />
                    <el-table-column column-key="client" label="设备信息" min-width="220">
                      <template #default="{ row }">
                        <div class="device-cell">
                          <HardDrive :size="16" />
                          <span>
                            <strong>{{ row.device.client || '-' }} / {{ row.device.ip || '-' }}</strong>
                            <small :title="row.device.user_agent || '-'">{{ compactUserAgent(row.device.user_agent) }}</small>
                          </span>
                        </div>
                      </template>
                    </el-table-column>
                    <el-table-column column-key="status" label="状态" width="96">
                      <template #default="{ row }">
                        <el-tag :type="row.status === 'deleted' ? 'info' : 'success'">
                          {{ row.status === 'deleted' ? '已删除' : '正常' }}
                        </el-tag>
                      </template>
                    </el-table-column>
                    <el-table-column row-actions label="操作">
                      <template #default="{ row }">
                        <el-button link type="primary" :disabled="!row.url || row.status === 'deleted'" @click="openFileUrl(row)">
                          预览
                        </el-button>
                      </template>
                    </el-table-column>
                  </el-table>
                  <div class="file-pagination">
                    <span>共 {{ fileState.pagination.total }} 个文件</span>
                    <ListPagination
                      size="small"
                      layout="prev, pager, next"
                      :current-page="fileState.pagination.page"
                      v-model:page-size="fileState.pagination.page_size"
                      :total="fileState.pagination.total"
                      @current-change="loadFiles"
                    />
                  </div>
                  <small v-if="fileState.message">{{ fileState.message }}</small>
                </div>

                <div v-else-if="win.module.id === 'config' && win.panel === 'practicePeriods'" class="admin-panel practice-period-admin">
                  <PracticePeriodManager :can-manage="canManagePracticePeriods" />
                </div>

                <div v-else-if="win.module.id === 'config' && win.panel === 'menuManage'" class="admin-panel menu-admin">
                  <div class="admin-toolbar">
                    <PageHeading>
                      <el-button :icon="Plus" @click="openMenuDialog()">
                        新增主菜单
                      </el-button>
                      <el-button :icon="ListTree" :disabled="!adminState.menu.selected || adminState.menu.selected.type === 'button'" @click="openMenuDialog(null, adminState.menu.selected)">
                        新增子级
                      </el-button>
                      <el-button
                        :icon="Edit3"
                        :disabled="!adminState.menu.selected"
                        @click="openMenuDialog(adminState.menu.selected)"
                      >
                        编辑
                      </el-button>
                      <el-button
                        type="danger"
                        :icon="Trash2"
                        :disabled="!adminState.menu.selected"
                        @click="deleteMenuConfig(adminState.menu.selected)"
                      >
                        删除菜单
                      </el-button>
                      <el-button :icon="RefreshCw" :loading="adminState.loading" @click="loadAdminFoundation(true)">
                        刷新
                      </el-button>
                    </PageHeading>
                    <el-input
                      v-model="adminState.menu.keyword"
                      class="menu-search-input"
                      clearable
                      placeholder="搜索菜单名称、权限码、路径"
                      @input="filterMenuTree"
                    />
                    <el-button @click="setMenuTreeExpanded(true)">
                      一键展开
                    </el-button>
                    <el-button @click="setMenuTreeExpanded(false)">
                      一键收缩
                    </el-button>
                  </div>
                  <section class="menu-tree-panel menu-tree-full">
                    <header>
                      <strong>菜单树</strong>
                      <small>{{ adminState.menu.items.length }} 项</small>
                    </header>
                    <el-tree
                      :key="adminState.menu.treeKey"
                      ref="menuTreeRef"
                      class="permission-tree menu-edit-tree"
                      @vue:mounted="adminState.menu.keyword && filterMenuTree()"
                      :data="adminState.menus"
                      :props="treeProps"
                      node-key="id"
                      :default-expanded-keys="adminState.menu.expandedKeys"
                      highlight-current
                      :current-node-key="adminState.menu.selected?.id"
                      :expand-on-click-node="false"
                      :filter-node-method="filterMenuNode"
                      @node-click="selectMenu"
                    >
                      <template #default="{ data }">
                        <span class="tree-node menu-manage-node">
                          <span class="menu-node-main">
                            <strong>{{ data.name }}</strong>
                            <small>{{ data.code || '未配置权限码' }}</small>
                          </span>
                          <span class="menu-node-meta">
                            <em>{{ menuNodeKind(data) }}</em>
                            <small>{{ menuNodeTypeText(data.type) }} / {{ data.platform }} / {{ data.path || '-' }}{{ data.is_module === 'true' ? ' / 模块' : '' }}</small>
                          </span>
                        </span>
                      </template>
                    </el-tree>
                  </section>
                  <small v-if="adminState.menu.message">{{ adminState.menu.message }}</small>

                  <MenuEditDialog
                    :visible="adminState.menu.dialogVisible"
                    :mode="adminState.menu.dialogMode"
                    :form="adminState.menu.editing"
                    :parent-options="parentMenuTreeOptions"
                    :tree-props="treeProps"
                    :icon-uploading="adminState.menu.iconUploading"
                    :loading="adminState.menu.loading"
                    :backend-url="backendUrl"
                    @close="closeMenuDialog"
                    @save="saveMenuConfig"
                    @select-icon="handleMenuIconSelected"
                  />
                </div>

                <div v-else-if="win.module.id === 'config' && win.panel === 'roleMenus'" class="admin-panel">
                  <div class="admin-toolbar">
                    <el-select
                      v-model="adminState.roleMenus.role_id"
                      filterable
                      placeholder="选择角色"
                      :disabled="adminState.roleMenus.saving"
                      @change="loadRolePermissions()"
                    >
                      <el-option
                        v-for="role in adminState.roles"
                        :key="role.id"
                        :label="`${role.name} / ${role.role_type}`"
                        :value="role.id"
                      />
                    </el-select>
                    <PageHeading>
                      <el-button :icon="RefreshCw" :loading="adminState.roleMenus.loading" :disabled="adminState.roleMenus.saving" @click="loadRolePermissions(true)">
                        读取
                      </el-button>
                      <el-button
                        type="primary"
                        :icon="Save"
                        :loading="adminState.roleMenus.saving"
                        :disabled="!roleMenusReady"
                        @click="saveRoleMenuConfig"
                      >
                        保存
                      </el-button>
                    </PageHeading>
                  </div>
                  <small v-if="roleMenusReady">选中一项即授予该项权限，目录和子项可分别设置。</small>
                  <el-tree
                    v-if="roleMenusReady"
                    :key="adminState.roleMenus.loaded_role_id"
                    class="permission-tree role-permission-tree"
                    :data="adminState.menus"
                    :props="treeProps"
                    :default-checked-keys="adminState.roleMenus.menu_ids"
                    :inert="adminState.roleMenus.saving ? true : undefined"
                    node-key="id"
                    show-checkbox
                    check-strictly
                    default-expand-all
                    @check="updateRoleMenuSelection"
                  >
                    <template #default="{ data }">
                      <span class="tree-node menu-manage-node">
                        <span class="menu-node-main">
                          <strong>{{ data.name }}</strong>
                          <small>{{ data.code || '未配置权限码' }}</small>
                        </span>
                        <span class="menu-node-meta">
                          <em>{{ menuNodeKind(data) }}</em>
                          <small>{{ menuNodeTypeText(data.type) }} / {{ data.platform }}</small>
                        </span>
                      </span>
                    </template>
                  </el-tree>
                  <small v-if="adminState.roleMenus.loading" role="status">正在读取角色权限</small>
                  <small v-else-if="adminState.roleMenus.message" role="status">{{ adminState.roleMenus.message }}</small>
                </div>

                <div v-else-if="win.module.id === 'config' && win.panel === 'organizationScope'" class="admin-panel">
                  <div class="admin-toolbar scope-toolbar">
                    <label>
                      <FormFieldLabel :required="true">账号</FormFieldLabel>
                      <RemoteAccountSelect
                        :key="accountImportSessionKey"
                        v-model="adminState.scope.account_id"
                        :multiple="false"
                        endpoint="/admin/account-options"
                        :disabled="adminState.scope.loading"
                        @change="handleScopeAccountChange"
                      />
                    </label>
                    <label>
                      <FormFieldLabel :required="true">已分配角色</FormFieldLabel>
                      <el-select
                        v-model="adminState.scope.role_id"
                        :disabled="adminState.scope.loading || !adminState.scope.account"
                        filterable
                        placeholder="选择角色"
                        @change="loadOrganizationScopeConfig"
                      >
                        <el-option
                          v-for="role in scopeRoles"
                          :key="role.id"
                          :label="role.name"
                          :value="role.id"
                        />
                      </el-select>
                    </label>
                    <PageHeading>
                      <el-button :icon="SlidersHorizontal" :disabled="!scopeEditable || adminState.scope.loading || adminState.scope.scopes.length >= 100" @click="addScopeRow">
                        添加
                      </el-button>
                      <el-button
                        type="primary"
                        :icon="Save"
                        :loading="adminState.scope.loading"
                        :disabled="!scopeEditable"
                        @click="saveScopeConfig"
                      >
                        保存
                      </el-button>
                      <el-button v-if="isScopedRole(scopeRole) && canAssignModules && adminState.scope.account?.roles" :disabled="!scopeEditable || adminState.scope.loading || scopeChanged || !adminState.scope.scopes.length"
                        @click="moduleAccessTarget = { account: adminState.scope.account, role: scopeRole }">分管模块</el-button>
                    </PageHeading>
                  </div>
                  <small v-if="adminState.scope.account && !canChangeRoles(adminState.scope.account)">不能修改本人的组织范围或更高级别账号的授权。</small>
                  <small v-else-if="scopeRole && ['super_admin', 'school_admin'].includes(scopeRole.role_type)">校级管理员使用全校范围。</small>
                  <small v-else-if="scopeEditable">每行一个组织范围，最多 100 条。<template v-if="isScopedRole(scopeRole) && canAssignModules && adminState.scope.account?.roles">{{ scopeChanged ? '请先保存组织范围，再设置分管模块。' : '可分别设置各组织的分管模块。' }}</template></small>
                  <el-table :width-storage-key="`app:adminState-scope-scopes:${win.module.id}:${win.panel}`" :data="adminState.scope.scopes" height="100%" stripe>
                    <el-table-column type="index" label="序号" width="66" align="center" />
                    <el-table-column label="学院" min-width="150">
                      <template #header><FormFieldLabel :required="scopeDepartmentRequired" help="按所选角色限定学院。">学院</FormFieldLabel></template>
                      <template #default="{ row }">
                        <el-select-v2 :disabled="!scopeEditable || adminState.scope.loading" v-model="row.dep_id" clearable filterable :placeholder="scopeDepartmentRequired ? '请选择学院' : '不限'" @change="row.profession_id = null; row.class_id = null" :options="(adminState.options.departments).map(dep => ({ label: dep.dep_name, value: String(dep.dep_id) }))" />
                      </template>
                    </el-table-column>
                    <el-table-column v-if="scopeProfessionRequired || scopeRole?.role_type === 'enterprise'" label="专业" min-width="160">
                      <template #header><FormFieldLabel :required="scopeProfessionRequired" help="请先选择学院。">专业</FormFieldLabel></template>
                      <template #default="{ row }">
                        <el-select-v2 :disabled="!scopeEditable || adminState.scope.loading || !row.dep_id" v-model="row.profession_id" clearable filterable :placeholder="scopeProfessionRequired ? '请选择专业' : '不限'" @change="row.class_id = null" :options="filterAcademicProfessions(adminState.options, row).map(profession => ({ label: profession.profession_name, value: String(profession.profession_id) }))" />
                      </template>
                    </el-table-column>
                    <el-table-column v-if="['student', 'enterprise'].includes(scopeRole?.role_type)" label="班级" min-width="160">
                      <template #header><FormFieldLabel :required="false" help="与已选学院、专业一致；留空不限定班级。">班级</FormFieldLabel></template>
                      <template #default="{ row }">
                        <el-select-v2 :disabled="!scopeEditable || adminState.scope.loading || !row.profession_id" v-model="row.class_id" clearable filterable placeholder="不限" :options="filterAcademicClasses(adminState.options, row).map(clazz => ({ label: clazz.class_name, value: String(clazz.class_id) }))" />
                      </template>
                    </el-table-column>
                    <el-table-column v-if="scopeRole?.role_type === 'enterprise'" label="企业" min-width="180">
                      <template #header><FormFieldLabel :required="false" help="按角色需要限定企业。">企业</FormFieldLabel></template>
                      <template #default="{ row }">
                        <el-select-v2 :disabled="!scopeEditable || adminState.scope.loading" v-model="row.company_id" clearable filterable placeholder="不限" :options="(adminState.options.companies).map(company => ({ label: company.company_name, value: String(company.company_id) }))" />
                      </template>
                    </el-table-column>
                    <el-table-column label="操作" width="90" fixed="right">
                      <template #default="{ row }">
                        <el-button link type="danger" :disabled="!scopeEditable || adminState.scope.loading" @click="removeScopeRow(row)">
                          移除
                        </el-button>
                      </template>
                    </el-table-column>
                  </el-table>
                  <small v-if="adminState.scope.message">{{ adminState.scope.message }}</small>
                </div>

                <EduDataPanel
                  v-else-if="win.module.id === 'eduData'"
                  :can-import="hasPermission('edu:data:import')"
                  :can-confirm="hasPermission('edu:data:confirm')"
                  :can-issue="hasPermission('edu:data:issue')"
                  :can-manage-accounts="canManageAccounts"
                  :session-key="accountImportSessionKey"
                  :offering-request="win.offeringRequest"
                  @open-target="openTeachingPlanTarget($event, true)"
                />

                <PeopleDirectoryPanel
                  v-else-if="win.module.directory && canShowModule(win.module)"
                  :key="workspaceContextKey + ':' + win.module.id"
                  :kind="win.module.directory"
                  :show-atlas="!schoolDemo.selection"
                  :blocked="desktopIsLocked || workspaceFrozen || wechatBlocked || win.minimized"
                  :session-key="workspaceContextKey"
                  :class-request="win.studentClassRequest"
                  :can-view-timetable="canShowModule(educationSyncModule)"
                />

                <EducationClassPanel
                  v-else-if="win.module.classResource && canShowModule(win.module)"
                  :key="workspaceContextKey"
                  :resource="win.module.classResource"
                  :refresh-request="win.classRefresh"
                  :can-view-students="canShowModule(studentDirectoryModule)"
                  @open-students="openClassStudents"
                  @open-sync="openClassSyncJob"
                />

                <EducationDataSyncPanel
                  v-else-if="win.module.id === 'educationSync' && hasPermission('edu:sync:manage') && ['super_admin', 'school_admin'].includes(currentRoleType)"
                  :session-key="workspaceContextKey"
                  :job-request="win.classJobRequest"
                  :active="focusedWindowId === win.id && !win.minimized && !workspaceFrozen"
                  :can-view-classes="canShowModule(educationSyncResultModules.classManage)"
                  :can-view-offerings="canShowModule(educationSyncResultModules.eduData)"
                  :can-view-internship-plans="canViewEducationPlanInbox"
                  @open-result="openEducationSyncResult"
                />

                <div v-else-if="win.module.id === 'dataManage' || (win.module.id === 'config' && win.panel === 'dataManage')" class="admin-panel data-manage-panel">
                  <section class="maintenance-card danger">
                    <header>
                      <div>
                        <strong>清除测试数据</strong>
                        <span>清空除超级管理员外的账号、用户业务数据、消息、文件记录和操作日志，保留角色、菜单、基础档案、流程配置和系统配置。</span>
                      </div>
                      <el-tag :type="dataManageState.isTest ? 'warning' : 'danger'">
                        {{ dataManageState.isTest ? '测试环境' : '正式环境保护' }}
                      </el-tag>
                    </header>
                    <p v-if="dataManageState.environmentLoading">正在读取运行模式...</p>
                    <p v-else-if="dataManageState.isTest">
                      当前 APP_MODE={{ dataManageState.mode }}，仅超级管理员可执行。任务将异步分批处理，教务导入数据默认保留。
                    </p>
                    <p v-else>
                      当前 APP_MODE={{ dataManageState.mode }}，服务端已禁止执行测试数据清理。
                    </p>
                    <div v-if="dataManageState.options.length" class="cleanup-scope-list">
                      <label v-for="item in dataManageState.options" :key="item.key" class="cleanup-scope-item">
                        <input v-model="dataManageState.selectedScopes" type="checkbox" :value="item.key" :disabled="dataManageState.clearLoading">
                        <span>{{ item.name }}</span>
                      </label>
                    </div>
                    <label class="cleanup-preserve-option">
                      <input v-model="dataManageState.preserveEduData" type="checkbox" :disabled="dataManageState.clearLoading">
                      保留教务导入的学生、教师和计划数据
                    </label>
                    <div v-if="dataManageState.task" class="cleanup-task-progress">
                      <div><strong>{{ cleanupStatusName(dataManageState.task.status) }}</strong><span>{{ dataManageState.task.progress }}%</span></div>
                      <el-progress :percentage="dataManageState.task.progress" :status="dataManageState.task.status === 'failed' ? 'exception' : undefined" />
                      <small>已处理 {{ dataManageState.task.affected_rows || 0 }} / {{ dataManageState.task.total_rows || 0 }} 行</small>
                    </div>
                    <footer>
                      <el-button
                        type="danger"
                        :icon="Trash2"
                        :disabled="!dataManageState.clearAllowed || dataManageState.environmentLoading || ['queued', 'processing'].includes(dataManageState.task?.status)"
                        :loading="dataManageState.clearLoading"
                        @click="clearCurrentTestData"
                      >
                        提交异步清理任务
                      </el-button>
                    </footer>
                  </section>
                  <el-alert
                    v-if="dataManageState.message"
                    type="warning"
                    :closable="false"
                    show-icon
                    :title="dataManageState.message"
                  />
                </div>

                <div v-else-if="win.module.id === 'log'" class="admin-panel log-panel">
                  <FilterToolbar class="admin-toolbar log-toolbar" :values="logState.filters">
                    <el-input v-model="logState.filters.keyword" clearable placeholder="账号、姓名、登录方式、终端等" @keyup.enter="loadLogs(1)" />
                    <el-input v-model="logState.filters.action" clearable placeholder="动作" @keyup.enter="loadLogs(1)" />
                    <el-input v-model="logState.filters.ip" clearable placeholder="IP" @keyup.enter="loadLogs(1)" />
                    <div class="date-range-filter">
                      <label>
                        <span>开始日期</span>
                        <input v-model="logState.filters.date_from" type="date">
                      </label>
                      <em>至</em>
                      <label>
                        <span>结束日期</span>
                        <input v-model="logState.filters.date_to" type="date">
                      </label>
                    </div>
                    <template #actions><el-button type="primary" :icon="Search" :loading="logState.loading" @click="loadLogs(1)">
                      查询
                    </el-button>
                    <el-button :icon="RefreshCw" :loading="logState.loading" @click="resetLogFilters()">
                      重置
                    </el-button>
                  </template></FilterToolbar>
                  <el-table collapsible-filters :width-storage-key="`app:logState-items:${win.module.id}:${win.panel}`" v-bind="logOrder" :data="logState.items" height="100%" stripe>
                    <el-table-column type="index" label="序号" width="66" align="center" :index="index => tableSequence(index, logState.pagination)" />
                    <el-table-column prop="created_at" label="时间" width="168" />
                    <el-table-column column-key="user_name" label="账号" min-width="150">
                      <template #default="{ row }">
                        {{ row.user_name || row.login_name || row.account_id || '-' }}
                      </template>
                    </el-table-column>
                    <el-table-column column-key="action" label="操作 / 接口" min-width="280">
                      <template #default="{ row }">
                        <span class="log-endpoint">
                          <em>{{ row.method || logMethodText(row.action) }}</em>
                          <span class="log-operation">
                            <strong :title="row.operation || row.action || row.path">{{ row.operation || row.action || '未命名操作' }}</strong>
                            <small v-if="row.path" :title="row.path">{{ row.path }}</small>
                          </span>
                        </span>
                      </template>
                    </el-table-column>
                    <el-table-column column-key="login_method" label="登录方式 / 结果" width="155" :formatter="logLoginText" />
                    <el-table-column column-key="terminal" label="终端" width="165" :formatter="row => row.terminal || '—'" />
                    <el-table-column column-key="http_status" label="HTTP" width="96">
                      <template #default="{ row }">
                        <el-tag :type="logStatusTagType(row.status_code)">
                          {{ row.status_code || '-' }}
                        </el-tag>
                      </template>
                    </el-table-column>
                    <el-table-column column-key="response_code" label="业务码" width="96">
                      <template #default="{ row }">
                        <el-tag :type="row.response_code == null ? 'info' : Number(row.response_code) === 0 ? 'success' : 'warning'">
                          {{ row.response_code ?? '-' }}
                        </el-tag>
                      </template>
                    </el-table-column>
                    <el-table-column column-key="duration_ms" label="耗时" width="98">
                      <template #default="{ row }">
                        {{ logDurationText(row.duration_ms) }}
                      </template>
                    </el-table-column>
                    <el-table-column prop="ip" label="IP" width="140" />
                    <el-table-column column-key="response_message" label="响应消息" min-width="220">
                      <template #default="{ row }">
                        <span class="log-payload" :title="row.payload?.login_failure_reason || row.response_message || row.error || '-'">
                          {{ row.payload?.login_failure_reason || row.response_message || row.error || '-' }}
                        </span>
                      </template>
                    </el-table-column>
                    <el-table-column column-key="request" label="请求摘要" min-width="240">
                      <template #default="{ row }">
                        <span class="log-payload" :title="payloadText(row.payload)">{{ payloadText(row.payload) }}</span>
                      </template>
                    </el-table-column>
                    <el-table-column prop="source_table" label="分表" width="138" />
                    <el-table-column row-actions label="详情">
                      <template #default="{ row }">
                        <el-button link type="primary" @click="openLogDetail(row)">查看</el-button>
                      </template>
                    </el-table-column>
                  </el-table>
                  <div class="file-pagination">
                    <span>共 {{ logState.pagination.total }} 条日志，{{ logState.tables.length }} 个分表</span>
                    <ListPagination
                      size="small"
                      layout="prev, pager, next"
                      :current-page="logState.pagination.page"
                      v-model:page-size="logState.pagination.page_size"
                      :total="logState.pagination.total"
                      @current-change="loadLogs"
                    />
                  </div>
                  <small v-if="logState.message">{{ logState.message }}</small>
                  <OperationDialog
                    :visible="logDetailState.visible"
                    title="操作日志详情"
                    dialog-class="log-detail-dialog"
                    @close="logDetailState.visible = false"
                  >
                    <div class="log-detail-content" v-if="logDetailState.row">
                      <div class="log-detail-summary">
                        <strong>{{ logDetailState.row.operation || logDetailState.row.action || '未命名操作' }}</strong>
                        <span>{{ logDetailState.row.created_at }} / {{ logDetailState.row.user_name || logDetailState.row.login_name || '-' }}</span>
                      </div>
                      <pre>{{ logDetailText(logDetailState.row) }}</pre>
                    </div>
                  </OperationDialog>
                </div>

                <div v-else-if="win.module.id === 'stat'" class="admin-panel stat-panel">
                  <section class="stat-report-content">
                    <PageHeading :title="currentStatReport.name" :description="currentStatReport.description" :view-key="statState.report">
                      <el-button v-if="canViewPracticeScreen" :icon="practiceScreenModule.icon" size="small" type="primary" plain @click="openModule(practiceScreenModule)">实践教学大屏</el-button>
                      <small>{{ statState.generated_at ? `生成时间 ${statState.generated_at}` : '等待生成' }}</small>
                    </PageHeading>
                    <FilterToolbar class="stat-filter-bar" :values="statState.filters">
                      <!-- 暂时隐藏学期筛选，后续需要时恢复。 -->
                      <!--
                      <label>
                        <span>学期</span>
                        <el-select v-model="statState.filters.semester" clearable filterable placeholder="全部">
                          <el-option v-for="item in semesterOptions()" :key="item.value" :label="item.label" :value="item.value" />
                        </el-select>
                      </label>
                      -->
                      <label v-if="!isPracticeScoreSheetReport()" :class="{ 'filter-active': hasFilterValue(statState.filters.category_id) }">
                        <span>实习类别</span>
                        <el-select v-model="statState.filters.category_id" class="filter-select" :class="{ 'is-filter-active': hasFilterValue(statState.filters.category_id) }" clearable filterable placeholder="全部" @change="handleStatFilterChange('category_id')">
                          <el-option v-for="item in statInternshipCategoryOptions()" :key="item.value" :label="item.label" :value="item.value" />
                        </el-select>
                      </label>
                      <label v-if="isPracticeScoreSheetReport() || selectedStatInternshipCategory()?.scope_type === 'grade'" :class="{ 'filter-active': hasFilterValue(statState.filters.grade_id) }">
                        <span>年级</span>
                        <el-select v-model="statState.filters.grade_id" class="filter-select" :class="{ 'is-filter-active': hasFilterValue(statState.filters.grade_id) }" clearable filterable placeholder="全部" @change="handleStatFilterChange('grade_id')">
                          <el-option v-for="item in statGradeOptions()" :key="item.value" :label="item.label" :value="item.value" />
                        </el-select>
                      </label>
                      <label v-if="!isPracticeScoreSheetReport() && selectedStatInternshipCategory()?.scope_type === 'cohort'" :class="{ 'filter-active': hasFilterValue(statState.filters.graduation_cohort_id) }">
                        <span>毕业届次</span>
                        <el-select v-model="statState.filters.graduation_cohort_id" class="filter-select" :class="{ 'is-filter-active': hasFilterValue(statState.filters.graduation_cohort_id) }" clearable filterable placeholder="全部" @change="handleStatFilterChange('graduation_cohort_id')">
                          <el-option v-for="item in statGraduationCohortOptions()" :key="item.value" :label="item.label" :value="item.value" />
                        </el-select>
                      </label>
                      <label :class="{ 'filter-active': hasFilterValue(statState.filters.dep_id) }">
                        <span>学院</span>
                        <el-select-v2 v-model="statState.filters.dep_id" class="filter-select" :class="{ 'is-filter-active': hasFilterValue(statState.filters.dep_id) }" clearable filterable placeholder="全部" @change="handleStatFilterChange('dep_id')" :options="statDepartmentOptions()" :props="{ label: 'label', value: 'value' }" />
                      </label>
                      <label :class="{ 'filter-active': hasFilterValue(statState.filters.profession_id) }">
                        <span>专业</span>
                        <el-select-v2 v-model="statState.filters.profession_id" class="filter-select" :class="{ 'is-filter-active': hasFilterValue(statState.filters.profession_id) }" clearable filterable placeholder="请选择专业" :disabled="!statState.filters.dep_id" @change="handleStatFilterChange('profession_id')" :options="statProfessionOptions()" :props="{ label: 'label', value: 'value' }" />
                      </label>
                      <label :class="{ 'filter-active': hasFilterValue(statState.filters.class_id) }">
                        <span>班级</span>
                        <el-select-v2 v-model="statState.filters.class_id" class="filter-select" :class="{ 'is-filter-active': hasFilterValue(statState.filters.class_id) }" clearable filterable placeholder="全部" @change="handleStatFilterChange('class_id')" :options="statClassOptions()" :props="{ label: 'label', value: 'value' }" />
                      </label>
                      <label v-if="isPracticeScoreSheetReport()" :class="{ 'filter-active': hasFilterValue(statState.filters.module_type) }">
                        <span>模块</span>
                        <el-select v-model="statState.filters.module_type" class="filter-select" :class="{ 'is-filter-active': hasFilterValue(statState.filters.module_type) }" filterable placeholder="实训" @change="handleStatFilterChange('module_type')">
                          <el-option label="实训" value="training" />
                          <el-option label="实验" value="lab" />
                        </el-select>
                      </label>
                      <label v-if="isPracticeScoreSheetReport()" :class="{ 'filter-active': hasFilterValue(statState.filters.plan_id) }">
                        <span>教学计划</span>
                        <el-select-v2 v-model="statState.filters.plan_id" class="filter-select" :class="{ 'is-filter-active': hasFilterValue(statState.filters.plan_id) }" clearable filterable placeholder="全部计划" @change="handleStatFilterChange('plan_id')" :options="practiceScoreSheetPlanOptions()" :props="{ label: 'label', value: 'value' }" />
                      </label>
                      <label :class="{ 'filter-active': hasFilterValue(statState.filters.keyword) }">
                        <span>关键词</span>
                        <input v-model="statState.filters.keyword" placeholder="学生、学号、基地、教师">
                      </label>
                      <template #actions><el-button type="primary" :icon="Search" :loading="statState.loading" @click="loadStats(1)">
                          查询
                        </el-button>
                        <el-button :icon="RefreshCw" :loading="statState.loading" @click="resetStatFilters">
                          重置
                        </el-button>
                      </template>
                    </FilterToolbar>
                    <el-alert
                      v-if="statState.message"
                      type="warning"
                      :closable="false"
                      show-icon
                      :title="statState.message"
                    />
                    <div class="stat-grid">
                      <section v-for="item in statCards" :key="item.name" class="stat-card">
                        <component :is="item.icon" :size="22" />
                        <strong>{{ item.value }}</strong>
                        <span>{{ item.name }}</span>
                        <small>{{ item.desc }}</small>
                      </section>
                    </div>
                    <section class="stat-detail-panel">
                      <PageHeading>
                        <el-button v-if="!isPracticeScoreSheetReport()" size="small" :icon="Download" :loading="statState.loading" @click="exportStatReport">导出统计表</el-button>
                      </PageHeading>
                      <section v-if="isPracticeScoreSheetReport()" class="course-score-sheet" v-loading="statState.loading">
                        <header>
                          <div class="course-score-heading">
                            <strong>{{ loginSchoolName }}{{ statState.sheet_meta.title || currentStatReport.name }}</strong>
                            <small>{{ statState.sheet_meta.module_name || '实训' }}成绩记载 / 共 {{ statState.pagination.total }} 人</small>
                          </div>
                          <PageHeading>
                            <el-button
                              size="small"
                              :icon="Download"
                              :loading="statState.loading"
                              :disabled="!statState.filters.plan_id"
                              @click="exportPracticeScoreSheetFile"
                            >
                              导出 Excel
                            </el-button>
                            <el-button
                              size="small"
                              :icon="Printer"
                              :loading="statState.loading"
                              :disabled="!statState.selectedStudentIds.length"
                              @click="printPracticeScoreSheet('selected')"
                            >
                              打印选中
                            </el-button>
                            <el-button
                              size="small"
                              type="primary"
                              :icon="Printer"
                              :loading="statState.loading"
                              :disabled="!statState.filters.plan_id"
                              @click="printPracticeScoreSheet('all')"
                            >
                              打印全部
                            </el-button>
                          </PageHeading>
                        </header>
                        <div class="course-score-meta">
                          <span v-for="item in courseScoreSheetMetaItems" :key="item.key">
                            <em>{{ item.label }}</em>
                            <strong>{{ item.value || '-' }}</strong>
                          </span>
                        </div>
                        <div class="course-score-scroll">
                          <CourseScoreTable
                            v-bind="statOrder"
                            :rows="statState.rows"
                            v-model:selected-student-ids="statState.selectedStudentIds"
                            :attendance-indexes="scoreSheetAttendanceIndexes"
                            :project-indexes="scoreSheetProjectIndexes"
                            :all-visible-selected="allVisibleScoreRowsSelected"
                            :format-cell="statCellText"
                            :score-cell="scoreSheetCell"
                            :storage-key="`course-score:${currentStatReport.key}`"
                            @select-all="toggleAllVisibleScoreRows"
                          />
                        </div>
                        <footer>
                          <span>注：考勤与课堂表现、项目实操、课程报告按成绩规则记录，空白表示未录入。</span>
                          <span>生成时间：{{ statState.generated_at || '-' }}</span>
                        </footer>
                      </section>
                      <el-table v-bind="statOrder" :width-storage-key="`app:statState-rows:${win.module.id}:${win.panel}:${currentStatReport.key}`" v-else :data="statState.rows" height="100%" stripe v-loading="statState.loading">
                        <el-table-column type="index" label="序号" width="66" align="center" :index="index => tableSequence(index, statState.pagination)" />
                        <el-table-column
                          v-for="column in currentStatColumns"
                          :key="column.key"
                          :label="column.label"
                          :prop="column.key"
                          :width="column.width"
                          :min-width="column.min_width"
                          show-overflow-tooltip
                        >
                          <template #default="{ row }">
                            <el-tag v-if="column.type === 'status'" :type="statusTagType(row[column.key])">
                              {{ statusText(row[column.key]) }}
                            </el-tag>
                            <span v-else>{{ statCellText(row[column.key]) }}</span>
                          </template>
                        </el-table-column>
                      </el-table>
                      <div class="file-pagination">
                        <span>共 {{ statState.pagination.total }} 条，生成时间 {{ statState.generated_at || '-' }}</span>
                        <ListPagination
                          size="small"
                          layout="prev, pager, next"
                          :current-page="statState.pagination.page"
                          v-model:page-size="statState.pagination.page_size"
                          :total="statState.pagination.total"
                          @current-change="loadStats"
                        />
                      </div>
                    </section>
                  </section>
                </div>

                <div v-else-if="win.module.id === 'config' && win.panel === 'wechatProxy'" v-loading="wechatProxy.syncing" element-loading-text="正在同步企业微信菜单" class="admin-panel wechat-config-panel">
                  <PageHeading>
                    <el-button type="primary" :icon="Save" :loading="wechatProxy.loading" :disabled="!wechatConfigReady || wechatProxy.syncing || wechatProxy.checking || !hasPermission('wechat:proxy:save')" @click="saveProxy">
                      保存配置
                    </el-button>
                    <el-button :icon="RefreshCw" :loading="wechatProxy.syncing" :disabled="!wechatConfigReady || wechatProxy.loading || wechatProxy.checking || !hasPermission('wechat:proxy:save')" @click="syncProxyMenu">
                      立即同步菜单
                    </el-button>
                    <el-button :icon="CheckCircle2" :loading="wechatProxy.checking" :disabled="!wechatConfigReady || wechatProxy.loading || wechatProxy.syncing || !hasPermission('wechat:proxy:test')" @click="checkProxyConfig">
                      测试配置
                    </el-button>
                    <el-button :icon="RefreshCw" :loading="wechatProxy.loading" :disabled="wechatProxy.syncing || wechatProxy.checking" @click="loadProxy">
                      重新读取
                    </el-button>
                  </PageHeading>
                  <div class="wechat-config-layout">
                    <section class="settings-form wechat-app-form">
                      <label><FormFieldLabel :required="false" help="企业微信自建应用可留空。">应用 AppID</FormFieldLabel><input v-model="wechatProxy.app_id" placeholder="企业微信自建应用无需填写"></label>
                      <label><FormFieldLabel :required="wechatProxy.auto_bind_by_number" help="调用接口或启用自动绑定前需配置。修改后请重新确认工号和学号规则。">企业 ID</FormFieldLabel><input v-model="wechatProxy.corp_id" placeholder="wwxxxxxxxx" @input="wechatProxy.auto_bind_by_number = false"></label>
                      <label><FormFieldLabel :required="false" help="使用应用菜单与消息前需配置对应 AgentId。">AgentId</FormFieldLabel><input v-model="wechatProxy.agent_id" placeholder="1000002"></label>
                      <label v-for="field in wechatCredentials" :key="field.key">
                        <FormFieldLabel :required="false" :help="field.help">{{ field.label }}</FormFieldLabel>
                        <input v-model="wechatProxy[field.key]" type="password" autocomplete="new-password"
                          :disabled="wechatProxy['clear_' + field.key]"
                          :placeholder="wechatProxy[field.key + '_configured'] ? '已配置，留空保留' : '尚未配置'">
                        <el-switch v-if="wechatProxy[field.key + '_configured']" v-model="wechatProxy['clear_' + field.key]"
                          active-text="保存时清空" @change="wechatProxy[field.key] = ''" />
                      </label>
                      <label><FormFieldLabel :required="false" help="留空直连；填写时须为服务端允许的 HTTPS 代理地址。">代理地址</FormFieldLabel><input v-model="wechatProxy.proxy_url" placeholder="https://proxy.example.com/wechat-proxy"></label>
                      <label>
                        <FormFieldLabel :required="false">允许未绑定企业微信登录</FormFieldLabel>
                        <el-switch v-model="wechatProxy.allow_unbound_login" :disabled="!isDirectSchoolAdmin" active-text="允许" inactive-text="不允许" />
                      </label>
                      <small>关闭后，教师和学生须绑定企业微信后才能使用系统，管理员不受限制。</small>
                      <label>
                        <FormFieldLabel :required="false" help="仅当本校企业微信成员 UserId 统一使用工号或学号时开启。唯一匹配已有账号时自动绑定并登录，兼任管理员也适用。缺少账号时从教务系统核实身份，仅开通普通教师或学生账号。">按工号或学号自动绑定</FormFieldLabel>
                        <el-switch v-model="wechatProxy.auto_bind_by_number" :disabled="!isDirectSchoolAdmin || !wechatProxy.corp_id.trim()" active-text="开启" inactive-text="关闭" />
                      </label>
                      <small>默认关闭。{{ !isDirectSchoolAdmin ? '仅学校管理员和超级管理员可修改。' : !wechatProxy.corp_id.trim() ? '请先填写企业 ID。' : '开启后，缺少账号的师生会按教务资料自动开户。请先在「数据管理 → 教务同步」启用教务接口。重号、停用或绑定冲突时不自动开户。' }}</small>
                      <label>
                        <FormFieldLabel :required="false">启用代理</FormFieldLabel>
                        <el-switch
                          v-model="wechatProxy.proxy_enabled"
                          active-text="启用"
                          inactive-text="停用"
                        />
                      </label>
                    </section>
                    <section class="wechat-menu-editor">
                      <header>
                        <strong>应用菜单</strong>
                        <small>一级最多 3 个，每个一级菜单最多 5 个子菜单</small>
                      </header>
                      <small>只改开关时，点击「保存配置」即可，已保存的凭据和菜单保持不变。「立即同步菜单」会覆盖企业微信应用菜单。</small>
                      <div class="wechat-menu-actions">
                        <el-button :icon="Plus" :disabled="wechatProxy.menu.length >= 3" @click="addWechatMenu()">
                          一级菜单
                        </el-button>
                        <el-button :icon="ListTree" :disabled="wechatProxy.selectedMenuIndex < 0 || (wechatProxy.menu[wechatProxy.selectedMenuIndex]?.children || []).length >= 5" @click="addWechatMenu(wechatProxy.selectedMenuIndex)">
                          子菜单
                        </el-button>
                        <el-button :icon="Trash2" :disabled="wechatProxy.selectedMenuIndex < 0" @click="removeSelectedWechatMenu">
                          删除菜单
                        </el-button>
                      </div>
                      <div class="wechat-menu-board">
                        <button
                          v-for="(menu, index) in wechatProxy.menu"
                          :key="`main-${index}`"
                          type="button"
                          :class="{ active: wechatProxy.selectedMenuIndex === index && wechatProxy.selectedSubMenuIndex < 0 }"
                          @click="selectWechatMenu(index)"
                        >
                          {{ menu.name || `菜单 ${index + 1}` }}
                        </button>
                      </div>
                      <div v-if="wechatProxy.selectedMenuIndex >= 0" class="wechat-submenu-board">
                        <button
                          v-for="(menu, index) in wechatProxy.menu[wechatProxy.selectedMenuIndex]?.children || []"
                          :key="`sub-${index}`"
                          type="button"
                          :class="{ active: wechatProxy.selectedSubMenuIndex === index }"
                          @click="selectWechatMenu(wechatProxy.selectedMenuIndex, index)"
                        >
                          {{ menu.name || `子菜单 ${index + 1}` }}
                        </button>
                      </div>
                      <section v-if="selectedWechatMenu" class="menu-form wechat-menu-form">
                        <label><FormFieldLabel :required="true" help="一级菜单最多 16 字节，子菜单最多 40 字节。">菜单名称</FormFieldLabel><input v-model="selectedWechatMenu.name"></label>
                        <label>
                          <FormFieldLabel :required="true">菜单类型</FormFieldLabel>
                          <el-select v-model="selectedWechatMenu.type" placeholder="请选择菜单类型">
                            <el-option label="跳转网页" value="view" />
                            <el-option label="点击事件" value="click" />
                            <el-option label="小程序" value="miniprogram" />
                          </el-select>
                        </label>
                        <label v-if="selectedWechatMenu.type === 'view'"><FormFieldLabel :required="!selectedWechatMenu.children?.length" help="含子菜单的一级菜单不执行跳转或点击动作。">URL</FormFieldLabel><input v-model="selectedWechatMenu.url"></label>
                        <label v-if="selectedWechatMenu.type === 'click'"><FormFieldLabel :required="!selectedWechatMenu.children?.length" help="含子菜单的一级菜单不执行跳转或点击动作。">Key</FormFieldLabel><input v-model="selectedWechatMenu.key"></label>
                        <label v-if="selectedWechatMenu.type === 'miniprogram'"><FormFieldLabel :required="!selectedWechatMenu.children?.length" help="含子菜单的一级菜单不执行跳转或点击动作。">AppID</FormFieldLabel><input v-model="selectedWechatMenu.appid"></label>
                        <label v-if="selectedWechatMenu.type === 'miniprogram'"><FormFieldLabel :required="!selectedWechatMenu.children?.length" help="含子菜单的一级菜单不执行跳转或点击动作。">页面路径</FormFieldLabel><input v-model="selectedWechatMenu.pagepath"></label>
                      </section>
                      <small v-else>请先新增或选择菜单。</small>
                    </section>
                  </div>
                  <small v-if="wechatProxy.message">{{ wechatProxy.message }}</small>
                  <small v-if="wechatProxy.checkResult" class="wechat-check-result">
                    已连接：{{ wechatProxy.checkResult.agent_name || '企业微信应用' }}（AgentId {{ wechatProxy.checkResult.agent_id }}），检测于 {{ wechatProxy.checkResult.checked_at }}
                  </small>
                </div>

                <div v-else class="module-empty-state">
                  <strong>功能未开放</strong>
                  <span>请选择左侧已开放的功能菜单。</span>
                </div>
              </section>

            </div>
          </BusinessPage>
        </div>
      </DesktopWindow>
      </TransitionGroup>
    </section>

    <PracticeScreenEntry v-if="practiceScreenOpen && canViewPracticeScreen && !desktopIsLocked && !workspaceFrozen"
      :key="workspaceContextKey" @close="practiceScreenOpen = false" />
    <DesktopDownloadTaskStrip
      v-if="downloadTaskScope"
      :key="downloadTaskScope"
      :scope-key="downloadReminderScope"
      :suspended="workspaceFrozen || desktopIsLocked || desktopLauncherState.visible || practiceScreenOpen"
      @open-center="openDownloadCenter"
    />

    <FavoriteAutoLogin v-if="favoriteLoginId && isLoggedIn && !desktopIsLocked && !workspaceFrozen"
      :key="workspaceContextKey + ':' + favoriteLoginId" :id="favoriteLoginId"
      @saved="useFavoriteClientWindow" @close="favoriteLoginId = 0" />
    <div
      v-if="desktopContextMenu.visible"
      class="desktop-context-menu"
      role="menu"
      aria-label="桌面操作"
      :style="{ left: `${desktopContextMenu.x}px`, top: `${desktopContextMenu.y}px` }"
      @click.stop
      @contextmenu.prevent
    >
      <template v-if="desktopContextMenu.module">
        <strong class="desktop-context-title">{{ desktopContextMenu.module.name }}</strong>
        <button type="button" @click="openDesktopContextModule"><LogIn :size="16" /><span>打开</span></button>
        <button v-if="canSetFavoriteLogin(desktopContextMenu.module)" type="button" @click="openFavoriteLogin(desktopContextMenu.module.favoriteId)">
          <LockKeyholeOpen :size="16" /><span>设置账号密码</span>
        </button>
        <small class="desktop-context-caption">打开方式 · 仅当前设备</small>
        <button v-for="option in desktopOpenModeOptions(desktopContextMenu.module)" :key="option.value" type="button" role="menuitemradio" :aria-checked="desktopOpenPreferences.getMode(desktopContextMenu.module.id) === option.value" @click="setDesktopOpenMode(option.value)"><CheckCircle2 :size="16" :class="{ 'desktop-mode-unselected': desktopOpenPreferences.getMode(desktopContextMenu.module.id) !== option.value }" /><span>{{ option.label }}</span></button>
        <button v-if="canEditDesktopModule(desktopContextMenu.module)" type="button" @click="editDesktopContextModule"><Edit3 :size="16" /><span>编辑</span></button>
      </template>
      <template v-else>
      <button v-if="localTheme.look.personalAllowed.value" type="button" @click="openWallpaperSettings">
        <ImagePlus :size="16" />
        <span>更换壁纸</span>
      </button>
      <button type="button" @click="closeDesktopContextMenu(); openProfile()">
        <UserRound :size="16" />
        <span>个人设置</span>
      </button>
      <button type="button" @click="resetDesktopPositions">
        <RotateCcw :size="16" />
        <span>恢复默认布局</span>
      </button>
      </template>
    </div>

    <OperationDialog :visible="Boolean(messageNotice) && !desktopIsLocked && !wechatBlocked" title="消息详情" @close="messageNotice = null">
      <MessageNoticeBody v-if="messageNotice" :item="messageNotice" />
      <template #footer><el-button type="primary" @click="messageNotice = null">关闭</el-button></template>
    </OperationDialog>

    <OperationDialog
      :visible="guideState.visible"
      :title="guideState.title"
      :dialog-class="['guide-dialog', { 'expense-guide-drawer': guideState.drawer }]"
      :resizable="!guideState.drawer"
      :maximizable="!guideState.drawer"
      @close="closeGuide"
    >
        <div class="guide-content rich-content">
          <el-alert v-if="guideState.message" type="warning" :closable="false" :title="guideState.message" />
          <div v-if="guideState.loading" class="guide-loading">正在读取学校补充说明...</div>
          <article v-html="sanitizeRichHtml(guideState.content)" />
        </div>
        <footer>
          <el-button type="primary" @click="closeGuide">知道了</el-button>
        </footer>
    </OperationDialog>

    <OperationDialog
      :visible="passwordState.visible"
      title="修改密码"
      dialog-class="password-dialog"
      :busy="passwordState.loading"
      :resizable="false"
      @close="closePasswordDialog"
    >
        <form class="operation-form single password-form" @submit.prevent="submitOwnPassword">
          <el-alert v-if="passwordState.message" type="warning" :closable="false" show-icon :title="passwordState.message" />
          <label>
            <FormFieldLabel :required="true">当前密码</FormFieldLabel>
            <input v-model="passwordState.form.current_password" type="password" autocomplete="current-password" maxlength="120" placeholder="请输入当前密码">
          </label>
          <label>
            <FormFieldLabel :required="true" help="6 至 120 位，不能与当前密码相同。">新密码</FormFieldLabel>
            <input v-model="passwordState.form.new_password" type="password" autocomplete="new-password" maxlength="120" placeholder="6 至 120 位">
          </label>
          <label>
            <FormFieldLabel :required="true" help="须与新密码一致。">确认新密码</FormFieldLabel>
            <input v-model="passwordState.form.confirm_password" type="password" autocomplete="new-password" maxlength="120" placeholder="请再次输入新密码">
          </label>
          <small>修改成功后保留当前登录，其他已登录设备将被下线。</small>
        </form>
        <footer>
          <el-button :disabled="passwordState.loading" @click="closePasswordDialog">取消</el-button>
          <el-button type="primary" :loading="passwordState.loading" @click="submitOwnPassword">确认修改</el-button>
        </footer>
    </OperationDialog>

    <DesktopLauncher
      v-if="desktopLauncherState.visible"
      v-model:keyword="desktopLauncherState.keyword"
      @reorder="setDesktopModuleOrder"
      :visible="desktopLauncherState.visible"
      :keyboard-navigation="isCampusOs"
      :modules="launcherFilteredModules"
      :loading="desktopLauncherState.loading"
      :message="desktopLauncherState.message"
      :backend-url="backendUrl"
      :is-desktop-shortcut="isDesktopShortcut"
      :is-default-desktop-shortcut="isDefaultDesktopShortcut"
      :shortcut-title="launcherShortcutTitle"
      @close="closeDesktopLauncher"
      @open="openLauncherModule"
      @toggle="toggleDesktopShortcut"
    />

    <button type="button" class="notebook-floating-button" title="快捷记事本" aria-label="快捷记事本" @click="openNotebook">
      <FileText :size="19" />
    </button>

    <InternshipArchiveDetail
      v-if="archiveDetailVisible"
      :key="downloadTaskScope"
      @open-downloads="openDownloadCenter"
      v-model="archiveDetailVisible"
      :plan-id="archiveDetailPlanId"
      :can-manage="canManageInternshipArchive"
      :can-edit-appraisal="canSaveInternshipScore"
      :can-approve="canApproveInternship"
      @changed="loadInternshipPanel('documents')"
    />

    <InternshipArchiveRequirementDialog
      v-if="archiveRequirementVisible"
      v-model="archiveRequirementVisible"
      @saved="loadInternshipPanel('documents')"
    />

    <button v-if="dockShouldAutoHide" type="button" class="native-taskbar-edge" :aria-label="desktopStyleMode === 'mac' ? '显示 Dock' : '显示任务栏'" aria-controls="desktop-taskbar" @pointerenter="nativeDockHovered = true" @pointerleave="nativeDockHovered = false" @focus="nativeDockHovered = true" @blur="nativeDockHovered = false" />
    <footer
      id="desktop-taskbar"
      class="taskbar"
      :class="{ 'taskbar-revealed': nativeDockHovered || desktopLauncherState.visible || (!isCampusOs && (webProfileMenuOpen || showGlobalSearchResults)) }"
      @pointerenter="nativeDockHovered = true"
      @pointerleave="nativeDockHovered = false"
    >
      <div v-if="!isCampusOs" class="taskbar-brand">
        <span class="brand-mark">实</span>
        <strong>实践管理系统</strong>
      </div>
      <div class="taskbar-center">
        <DockTooltip label="启动台">
          <button type="button" class="taskbar-icon-button taskbar-launcher-button" aria-label="启动台" @click="openDesktopLauncher">
            <AppIcon class="taskbar-glyph" menu-key="apps" />
          </button>
        </DockTooltip>
        <div v-if="!isCampusOs" class="global-search-wrap">
          <DockTooltip label="搜索" :disabled="dockSearchFocused">
            <label class="global-search">
              <Search :size="16" />
              <input
                v-model="keyword"
                type="search"
                aria-label="搜索模块、基地或消息"
                placeholder="搜索模块、基地或消息"
                @focus="dockSearchFocused = true"
                @blur="dockSearchFocused = false"
                @keyup.enter="submitGlobalSearch"
              >
            </label>
          </DockTooltip>
          <div v-if="showGlobalSearchResults" class="global-search-results">
            <button
              v-for="module in globalSearchResults"
              :key="module.id"
              type="button"
              @mousedown.prevent="openGlobalSearchModule(module)"
            >
              <AppIcon class="search-result-glyph" :menu-key="module.id" :icon="module.icon" :color="module.color" :icon-name="module.menu?.icon" :icon-url="module.iconUrl" :backend-url="backendUrl" />
              <span>
                <strong>{{ module.name }}</strong>
                <small>{{ module.scope }}</small>
              </span>
            </button>
          </div>
        </div>
        <div class="taskbar-apps">
          <template v-if="desktopStyleMode === 'mac'">
            <DockTooltip v-for="module in visibleDesktopModules" :key="`dock-${module.id}`" :label="module.name">
              <button type="button" class="dock-pinned-app" :aria-label="module.name"
                :class="{ active: isModuleFocused(module.id), running: isModuleOpen(module.id) }"
                @click="openModule(module)">
                <AppIcon class="taskbar-glyph" :menu-key="module.id" :icon="module.icon" :color="module.color" :icon-name="module.menu?.icon" :icon-url="module.iconUrl" :backend-url="backendUrl" />
              </button>
            </DockTooltip>
          </template>
          <DockTooltip v-for="win in taskbarWindows" :key="win.id" :label="win.module.name">
            <component
              :is="isCampusOs ? 'button' : 'a'"
              :type="isCampusOs ? 'button' : undefined"
              :href="isCampusOs ? undefined : windowHref(win)"
              :aria-label="win.module.name"
              :class="{ active: focusedWindowId === win.id && !win.minimized, running: isCampusOs || !win.minimized }"
              @click="toggleTaskWindow(win.id)"
            >
              <AppIcon class="taskbar-glyph" :menu-key="win.module.id" :icon="win.module.icon" :color="win.module.color" :icon-name="win.module.menu?.icon" :icon-url="win.module.iconUrl" :backend-url="backendUrl" />
            </component>
          </DockTooltip>
          <DockTooltip label="消息中心">
            <button
              type="button"
              class="taskbar-icon-button message-taskbar-button"
              :class="{ active: isModuleFocused('message'), running: isModuleOpen('message') }"
              aria-label="消息中心"
              @click="toggleMessageTaskWindow"
            >
              <AppIcon class="taskbar-glyph" menu-key="message" />
              <i v-if="messageUnreadCount > 0">{{ messageUnreadCount > 99 ? '99+' : messageUnreadCount }}</i>
            </button>
          </DockTooltip>
        </div>
      </div>
      <div v-if="!isDesktopShell && !isCampusOs" class="taskbar-status" aria-label="系统状态">
        <button v-if="pendingReviewCount" type="button" class="pending-review-button" @click="openPendingReviews">待审批 {{ pendingReviewCount }}</button>
        <ClientDownloadButton compact />
        <ProfileMenu ref="webProfileMenu" :can-lock="desktopLock.supported" @lock="lockClient" avatar-only :name="operatorName" :role="roleText" :avatar="profileState.form.avatar" :avatar-style="topAvatarStyle" :version="clientVersion" :accounts="switchableLoginAccounts" :roles="switchAccountState.roles" :role-id="Number(permissionState.context.role_id)" @switch-role="switchLoginRole" :account-name="switchAccountName" :account-meta="switchAccountMeta" :switching="switchAccountState.loading || switchAccountsLoading" :busy="loginState.loading" :error="switchAccountState.message" :context-key="workspaceContextKey" placement="top" @open-change="handleWebProfileMenuOpen" @settings="handleOperatorClick" @switch="switchLoginAccount" @logout="submitLogout" />
        <span class="taskbar-clock">{{ clock }}</span>
      </div>
    </footer>
    <ModuleAccessDialog v-if="moduleAccessTarget && canAssignModules" v-bind="moduleAccessTarget" @close="moduleAccessTarget = null" />
    <input
      ref="archiveImportInputRef"
      type="file"
      accept=".xls,.xlsx"
      hidden
      @change="handleArchiveImportFile"
    >
    <input
      ref="arrangementImportInputRef"
      type="file"
      accept=".xls,.xlsx"
      hidden
      @change="handleArrangementImportFile"
    >
    <input
      ref="planImportInputRef"
      type="file"
      accept=".xls,.xlsx"
      hidden
      @change="handlePlanImportFile"
    >
    <input
      ref="baseImportInputRef"
      type="file"
      accept=".xls,.xlsx"
      hidden
      @change="handleBaseImportFile"
    >
    <input
      ref="syllabusGuideFileInputRef"
      type="file"
      accept=".doc,.docx,.pdf,.xls,.xlsx,.ppt,.pptx,.zip,.txt"
      hidden
      @change="handleSyllabusGuideFile"
    >
  </main>
    <OperationDialog :visible="cliEntryMode === 'sessions' && Boolean(cliSessionKey) && !startupState.loading && !pendingSsoResume"
      title="我的 CLI 会话" dialog-class="cli-session-dialog" @close="closeCliEntry">
      <CliSessionList :key="cliSessionKey" :session-key="cliSessionKey" />
      <template #footer><el-button @click="closeCliEntry">返回桌面</el-button></template>
    </OperationDialog>
    <AccountImportDialog v-if="accountImportState.visible" :visible="true" :mode="accountImportState.mode" :session-key="accountImportSessionKey" @close="accountImportState.visible = false" @completed="refreshImportedAccounts" />
    <ProfessionImportDialog v-if="professionImportVisible" :visible="true" @close="professionImportVisible = false" @completed="handleProfessionImportCompleted" />
    <WechatBindingGate :show="wechatShow" :state="wechatBinding.state" :status="wechatStatus" :account-name="operatorName" :role-name="roleText" :in-wechat="wechatBinding.inWechat" :binding-url="wechatBindingUrl" :dismissible="!wechatBlocked" @start="wechatBinding.start" @bind="wechatBinding.bind" @recheck="wechatBinding.recheck" @copy="wechatBinding.copyLink" @close="wechatBinding.close" @logout="submitLogout" />
    <OperationDialog :visible="Boolean(currentExternalItem)" title="外部网页" @close="currentExternalItem = null"><EmbeddedExternalPage v-if="currentExternalItem" :item="currentExternalItem" @close="currentExternalItem = null" /></OperationDialog>
    <DesktopUpdateStatus v-if="DesktopUpdateStatus" />
    <ReleaseNotice v-if="isLoggedIn && !wechatBlocked" :key="noteSessionKey" :request="request" :session-key="noteSessionKey" :suppressed="desktopLauncherState.visible || practiceScreenOpen || Boolean(moduleTour)" @open="openModule(modules.find(item => item.id === 'releaseNotes'))" />
    <Teleport to="body">
      <div v-if="passwordRecoveryVisible && !desktopIsLocked" class="password-recovery-mask" role="dialog" aria-modal="true" aria-label="找回密码" @keydown.esc.prevent="passwordRecoveryVisible = false" @click.self="passwordRecoveryVisible = false">
        <PasswordRecovery :request="request" :public-origin="publicSchoolOrigin" @close="passwordRecoveryVisible = false" @done="passwordRecovered" />
      </div>
    </Teleport>
  </div>
  <DesktopLockScreen v-if="desktopLock.supported && desktopIsLocked" :lock="desktopLockDisplay" :public-origin="publicSchoolOrigin" />
  <ModuleOnboardingTour
    v-if="moduleTour"
    :key="moduleTour.windowId"
    :steps="moduleTour.steps"
    :window-element="moduleTour.element"
    @finish="finishModuleTour"
    @dismiss="moduleTour = null"
  />
  </el-config-provider>
</template>

<script setup>
import { orderedRows, useListOrder } from './utils/tableOrder';
import '../../shared/loginIcons.css';
import BusinessCardList from '../../shared/components/BusinessCardList.vue';
import BusinessRecordCheck from '../../shared/components/BusinessRecordCheck.vue';
import { BUSINESS_RECORD_SESSION, internshipResource, isSchoolWideAdminRole, practiceResource } from '../../shared/businessRecords';
import { useWechatBinding } from '../../shared/useWechatBinding';
import { departmentListKey, filterAcademicClasses, filterAcademicProfessions, listProfessions, listDepartments } from '../../shared/academicCascade.js';
import WechatBindingGate from '../../shared/components/WechatBindingGate.vue';
import { closeFilePreview, previewFile } from '../../shared/filePreview';
import ClientDownloadButton from './components/ClientDownloadButton.vue';
import { isBaseWorkflow, normalizeTimelineCycles, trustedImportHistory, workflowEventOutcome } from '../../shared/workflowPresentation';
import { profileValue, receptionYears } from '../../shared/baseProfile';
import SchoolDemoSwitcher from '../../shared/components/SchoolDemoSwitcher.vue';
import { resetSchoolDemo, schoolDemo } from '../../shared/schoolDemo';
import BusinessPage from './components/BusinessPage.vue';
import RowActionMenu from '../../shared/components/RowActionMenu.vue';
import { hasMaximizedWindow } from './composables/useMaximizedWindows';
import { useNativeWindowState } from './composables/useNativeWindowState';
import { useLocalTheme } from './composables/useLocalTheme';
import { useDesktopBarPreferences } from './composables/useDesktopBarPreferences';
import { useDesktopOpenPreferences } from './composables/useDesktopOpenPreferences';
import { sanitizeRichHtml } from '../../shared/richHtml';
import { useDesktopLock } from './composables/useDesktopLock';
import ProfileMenu from './components/ProfileMenu.vue';
import FilterToolbar from './components/FilterToolbar.vue';
import IamLogin from '../../shared/components/IamLogin.vue';
import { computed, inject, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, shallowRef, watch } from 'vue';
import { provideTableFilters } from './utils/tableFilters';
import { TABLE_WIDTH_SCOPE } from './utils/tableWidths';
import { ElMessage, ElMessageBox } from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import {
  Bell,
  BookOpen,
  BriefcaseBusiness,
  Building2,
  CalendarCheck,
  CalendarRange,
  ChartColumn,
  CheckCircle2,
  CircleHelp,
  ClipboardList,
  createLucideIcon,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileClock,
  FileBadge2,
  FileText,
  FlaskConical,
  FolderOpen,
  Globe2,
  GraduationCap,
  HardDrive,
  ImagePlus,
  List,
  LayoutGrid,
  ListTree,
  LockKeyholeOpen,
  LogIn,
  LogOut,
  MapPin,
  MessageCircle,
  Monitor,
  MoreHorizontal,
  Network,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Table2,
  Tags,
  Trash2,
  Upload,
  UsersRound,
  UserRound,
  Workflow,
} from '@lucide/vue';
import DesktopWindow from './components/DesktopWindow.vue';
import { moduleTourKey, tourConfig } from './config/tourConfig';
import LoginCaptchaInput from '../../shared/components/LoginCaptchaInput.vue';
import FormFieldLabel from '../../shared/components/FormFieldLabel.vue';
import { useLoginCaptcha } from '../../shared/composables/useLoginCaptcha';
import { groupMessagesByDay, messageTimeText, openMessageNotice, resolveMessageLink, workflowNoticeId } from '../../shared/messageCenter';
import MessageNoticeBody from '../../shared/components/MessageNoticeBody.vue';
import { useRealtimeMessages } from '../../shared/useRealtimeMessages';
import ReleaseNotice from '../../shared/components/ReleaseNotice.vue';
import { openExternalLink } from './utils/externalLinks';
import { ssoResume, finishSsoResume } from './utils/ssoClient';
import AdaptiveDesktopGrid from './components/AdaptiveDesktopGrid.vue';
import AppIcon from '../../shared/components/AppIcon.vue';
import DockTooltip from './components/DockTooltip.vue';
import DesktopDownloadTaskStrip from './components/DesktopDownloadTaskStrip.vue';
import DepartmentOrderColumn from './components/DepartmentOrderColumn.vue';
import { visits } from './api/baseVisits';
import OperationDialog from './components/OperationDialog.vue';
import ShortcutTile from './components/ShortcutTile.vue';
import { DEFAULT_DESKTOP_MODULE_IDS, useDesktopLauncher } from './composables/useDesktopLauncher';
import { scopeIdsForModule } from '../../shared/moduleAccess';
import { usePermissions } from './composables/usePermissions';
import { buildLaunchableMenuModules, mergeLaunchableModules as mergeMenuModules } from './utils/menuModules';
import { tableSequence } from './utils/table';
import { findOperationGuide, loadOperationGuides, renderOperationGuide } from './utils/operationGuides';
import { backendUrl, frontendPublicUrl, request, waitForPendingRefresh, invalidateSessionRequests } from './api/client';
import {
  changeOwnPassword,
  changeAdminAccountStatus,
  createDataCleanupTask,
  deleteArchiveItem,
  exportInternshipBaseWord,
  exportInternshipImplementationPdf,
  fetchAdminAccountDetail,
  fetchAdminAccounts,
  fetchUserFilterOptions,
  fetchAdminMenus,
  fetchAdminOptions,
  fetchAdminRoles,
  fetchArchiveList,
  fetchDesktopShortcuts,
  fetchDataEnvironment,
  fetchDataCleanupOptions,
  fetchDataCleanupTask,
  fetchFavorites,
  fetchFileList,
  fetchSwitchableAccounts,
  fetchInternshipArchiveMaterials,
  fetchInternshipApplications,
  fetchInternshipArrangementChanges,
  fetchInternshipArrangementDetail,
  fetchInternshipArrangements,
  fetchInternshipDelays,
  fetchInternshipBaseFlows,
  fetchInternshipBaseDetail,
  fetchInternshipBaseImportTemplate,
  fetchInternshipBases,
  fetchInternshipCourseScores,
  fetchInternshipInsurances,
  fetchInternshipJournals,
  fetchInternshipOptions,
  fetchInternshipOverview,
  fetchInternshipPairs,
  fetchInternshipPlans,
  fetchInternshipPlanDeleteImpact,
  removeInternshipPlan,
  fetchInternshipReports,
  fetchInternshipReviewDraft,
  fetchInternshipSafetyLetters,
  fetchInternshipScores,
  fetchInternshipSignIns,
  fetchInternshipStats,
  exportPracticeScoreSheet,
  exportInternshipStatistics,
  exportPracticeSchedules,
  fetchInternshipSyllabusGuides,
  fetchInternshipImplementationSheets,
  fetchInternshipImplementationDetail,
  fetchInternshipTeacherWorkReports,
  fetchInternshipInspections,
  fetchInternshipTimeline,
  fetchInternshipPlanImportTemplate,
  fetchLoginPageSettings,
  fetchMessages,
  fetchMessageTargets,
  fetchMessageTemplates,
  fetchMessageSummary,
  fetchOrganizationScopes,
  fetchOperationGuide,
  fetchOperationGuides,
  fetchOperationLogs,
  fetchPracticeList,
  fetchPracticeOptions,
  fetchPracticeOverview,
  fetchPracticeExecutionList,
  fetchPracticeExecutionTimeline,
  fetchPracticeArchiveCheck,
  fetchPracticeArchiveDetail,
  exportPracticeArchive,
  fetchPracticeArchives,
  fetchPracticeCourseScores,
  fetchPracticePlanTeachers,
  fetchPracticeProjectStudents,
  fetchPracticeScheduleWeek,
  fetchPracticeReviewDraft,
  fetchPracticeTimeline,
  fetchProfileSettings,
  fetchRolePermissions,
  fetchWechatConfig,
  checkWechatConfig,
  generateAdminLoginPasskey,
  importArchiveExcel,
  professionImportTemplateUrl,
  importInternshipArrangementAssignments,
  previewInternshipPlanImport,
  confirmInternshipPlanImport,
  previewInternshipBaseImport,
  confirmInternshipBaseImport,
  deleteMenu as deleteMenuApi,
  deleteOperationGuide,
  login as loginApi,
  logout as logoutApi,
  markMessagesRead,
  passkeyLogin,
  fetchRegisterOptions,
  registerAccount,
  reviewInternshipBaseFlow,
  reviewInternshipApplication,
  reviewInternshipArrangement,
  reviewInternshipArrangementChange,
  reviewInternshipDelay,
  reviewInternshipDocument,
  reviewInternshipJournal,
  reviewInternshipPlan,
  reviewInternshipReport,
  requestInternshipModification,
  requestPracticeExecutionModification,
  requestPracticeModification,
  createPracticeArchive,
  reviewPracticeExecution,
  savePracticePlanTeachers,
  resetAdminAccountPassword,
  reviewPracticeItem,
  saveArchiveItem,
  moveDepartment,
  setDepartmentStatus,
  saveAdminAccount,
  saveInternshipArrangement,
  saveInternshipArrangementChange,
  saveInternshipBase,
  removeInternshipBase,
  setInternshipBaseStatus,
  saveInternshipBaseFlow,
  saveInternshipCourseScore,
  saveInternshipPlan,
  saveInternshipImplementationSheet,
  saveInternshipInsurance,
  saveInternshipPair,
  saveInternshipReviewDraft,
  saveInternshipSyllabusGuide,
  saveInternshipScore,
  savePracticeExecution,
  savePracticeItem,
  savePracticeReviewDraft,
  savePracticeProjectScore,
  saveDesktopShortcuts,
  saveMenu as saveMenuApi,
  saveMessageTemplate,
  sendMessage,
  syncMessageTemplates,
  saveOrganizationScopes,
  saveOperationGuide,
  saveProfileSettings,
  saveRoleMenus,
  saveWechatConfig,
  syncWechatMenu,
  switchAccount,
  removeInternshipPair,
  uploadMenuIcon,
  uploadProfileAsset,
  uploadFile,
  deleteMessageTemplate,
  unbindAdminWechat,
} from './api/system';
import { asyncPanel } from '../../shared/asyncPanel';
import PracticeScreenEntry from './components/practice-screen/PracticeScreenEntry.vue';
const { DesktopLockScreen, DesktopTitlebar, DesktopUpdateStatus } = inject('desktopControls', {});
const DirectiveReader = asyncPanel(() => import('../../shared/components/DirectiveReader.vue'));
const PracticeClassPanel = asyncPanel(() => import('../../shared/components/practice/PracticeClassPanel.vue'));

const templateOrder = useListOrder(page => loadMessageTemplates(page));
const logOrder = useListOrder(page => loadLogs(page));
const userLogOrder = useListOrder(page => loadUserDetailPage(page));
const fileOrder = useListOrder(page => loadFiles(page));
const statOrder = useListOrder(page => loadStats(page));

const RemoteAccountSelect = asyncPanel(() => import('./components/RemoteAccountSelect.vue'));
const DesktopLauncher = asyncPanel(() => import('./components/DesktopLauncher.vue'));
const DesktopBarSettings = asyncPanel(() => import('./components/DesktopBarSettings.vue'));
const ProfileSettingsLayout = asyncPanel(() => import('./components/profile/ProfileSettingsLayout.vue'));
const ModuleAccessDialog = asyncPanel(() => import('./components/ModuleAccessDialog.vue'));
const WechatLogin = asyncPanel(() => import('../../shared/components/WechatLogin.vue'));
const EmbeddedExternalPage = asyncPanel(() => import('./components/EmbeddedExternalPage.vue'));
const FavoriteAutoLogin = asyncPanel(() => import('./components/FavoriteAutoLogin.vue'));
const FavoritePanel = asyncPanel(() => import('./components/FavoritePanel.vue'));
const RemoteAcademicSelect = asyncPanel(() => import('./components/RemoteAcademicSelect.vue'));
const IconUpload = asyncPanel(() => import('./components/IconUpload.vue'));
const ModuleCollection = asyncPanel(() => import('./components/ModuleCollection.vue'));
const ModuleSidebar = asyncPanel(() => import('./components/ModuleSidebar.vue'));
const PreviewCacheSettings = asyncPanel(() => import('./components/PreviewCacheSettings.vue'));
const CliPolicyPanel = asyncPanel(() => import('./components/cli/CliPolicyPanel.vue'));
const CliAccessEntry = asyncPanel(() => import('./components/cli/CliAccessEntry.vue'));
const CliSessionList = asyncPanel(() => import('./components/cli/CliSessionList.vue'));
const CliOperationEntry = asyncPanel(() => import('./components/cli/CliOperationEntry.vue'));
const MessageChannelSettings = asyncPanel(() => import('./components/MessageChannelSettings.vue'));
const WallpaperLibrary = asyncPanel(() => import('./components/WallpaperLibrary.vue'));
const SignatureSettings = asyncPanel(() => import('./components/profile/SignatureSettings.vue'));
const WorkflowHistory = asyncPanel(() => import('../../shared/components/WorkflowHistory.vue'));
const WorkflowInbox = asyncPanel(() => import('../../shared/components/WorkflowInbox.vue'));
const InternshipInsuranceRegistration = asyncPanel(() => import('../../shared/components/InternshipInsuranceRegistration.vue'));
const DesktopLockSettings = asyncPanel(() => import('./components/DesktopLockSettings.vue'));
const PasswordRecovery = asyncPanel(() => import('../../shared/components/PasswordRecovery.vue'));
const ThemeSettings = asyncPanel(() => import('./components/profile/ThemeSettings.vue'));
const AccountLinks = asyncPanel(() => import('./components/profile/AccountLinks.vue'));
const CredentialVaultSettings = asyncPanel(() => import('./components/profile/CredentialVaultSettings.vue'));
const CourseScoreTable = asyncPanel(() => import('./components/CourseScoreTable.vue'));
const ModuleOnboardingTour = asyncPanel(() => import('./components/ModuleOnboardingTour.vue'));
const ReleaseManager = asyncPanel(() => import('./components/ReleaseManager.vue'));
const ReleaseNotesPanel = asyncPanel(() => import('../../shared/components/ReleaseNotesPanel.vue'));
const DirectiveManager = asyncPanel(() => import('../../shared/components/DirectiveManager.vue'));
const NotebookPanel = asyncPanel(() => import('../../shared/components/NotebookPanel.vue'));
const MobileBinding = asyncPanel(() => import('./components/MobileBinding.vue'));
const DataListPanel = asyncPanel(() => import('./components/DataListPanel.vue'));
const PracticePeriodManager = asyncPanel(() => import('./components/PracticePeriodManager.vue'));
const PracticeScheduleBoard = asyncPanel(() => import('./components/PracticeScheduleBoard.vue'));
const AccountImportDialog = asyncPanel(() => import('./components/AccountImportDialog.vue'));
const ProfessionImportDialog = asyncPanel(() => import('./components/ProfessionImportDialog.vue'));
const EnterpriseEvaluationPanel = asyncPanel(() => import('./components/EnterpriseEvaluationPanel.vue'));
const ExportTaskCenter = asyncPanel(() => import('./components/ExportTaskCenter.vue'));
const InternshipArchiveDetail = asyncPanel(() => import('./components/InternshipArchiveDetail.vue'));
const InternshipArchiveRequirementDialog = asyncPanel(() => import('./components/InternshipArchiveRequirementDialog.vue'));
const BaseApplicationAction = asyncPanel(() => import('../../shared/components/BaseApplicationAction.vue'));
const InternshipBaseProfile = asyncPanel(() => import('./components/InternshipBaseProfile.vue'));
const InternshipBaseForm = asyncPanel(() => import('./components/InternshipBaseForm.vue'));
const InternshipImplementationDetail = asyncPanel(() => import('./components/InternshipImplementationDetail.vue'));
const InternshipPlanDetail = asyncPanel(() => import('./components/InternshipPlanDetail.vue'));
const MenuEditDialog = asyncPanel(() => import('./components/MenuEditDialog.vue'));
const ListFilterSettings = asyncPanel(() => import('./components/ListFilterSettings.vue'));
const DepartmentFilterSettings = asyncPanel(() => import('./components/DepartmentFilterSettings.vue'));
const TeachingPlanCenter = asyncPanel(() => import('./components/TeachingPlanCenter.vue'));
const StudentOwnPanel = asyncPanel(() => import('./components/StudentOwnPanel.vue'));
const SocialPracticePanel = asyncPanel(() => import('./components/SocialPracticePanel.vue'));
const WorkflowSettingsPanel = asyncPanel(() => import('./components/WorkflowSettingsPanel.vue'));
const ExpensePanel = asyncPanel(() => import('./components/ExpensePanel.vue'));
const BaseVisitPanel = asyncPanel(() => import('./components/BaseVisitPanel.vue'));
const VisitReportPanel = asyncPanel(() => import('../../shared/components/base-visit/VisitReportPanel.vue'));
const BaseVisitRecordPanel = asyncPanel(() => import('./components/BaseVisitRecordPanel.vue'));
const EducationPlanSyncPanel = asyncPanel(() => import('./components/EducationPlanSyncPanel.vue'));
const EducationDataSyncPanel = asyncPanel(() => import('./components/EducationDataSyncPanel.vue'));
const EducationClassPanel = asyncPanel(() => import('./components/EducationClassPanel.vue'));
const PeopleDirectoryPanel = asyncPanel(() => import('./components/PeopleDirectoryPanel.vue'));
const EduDataPanel = asyncPanel(() => import('./components/EduDataPanel.vue'));
const InternshipStudentChangePanel = asyncPanel(() => import('./components/InternshipStudentChangePanel.vue'));
const TemplateLibrary = asyncPanel(() => import('./components/TemplateLibrary.vue'));
const DocCenter = asyncPanel(() => import('./components/DocCenter.vue'));
const DatabaseSchemaPanel = asyncPanel(() => import('./components/DatabaseSchemaPanel.vue'));
const SchoolSettingsPanel = asyncPanel(() => import('./components/SchoolSettingsPanel.vue'));
const SsoClientPanel = asyncPanel(() => import('./components/SsoClientPanel.vue'));
const IamSettingsPanel = asyncPanel(() => import('./components/IamSettingsPanel.vue'));
const PluginPanel = asyncPanel(() => import('./components/PluginPanel.vue'));
const AssistantPanel = asyncPanel(() => import('../../shared/components/AssistantPanel.vue'));

const { state: permissionState, hasPermission, load, invalidateLoad: invalidatePermissionLoad } = usePermissions();
const desktopLock = useDesktopLock();
const lockRefreshing = ref(false);
const desktopIsLocked = computed(() => desktopLock.supported && (desktopLock.locked || lockRefreshing.value));
const desktopLockDisplay = computed(() => ({ ...desktopLock, locked: desktopIsLocked.value, busy: desktopLock.busy || lockRefreshing.value }));
const passwordRecoveryVisible = ref(false);
let unlockVersion = 0;
const keyword = ref('');
const clock = ref('');
const loginNameInput = ref(null);
const passwordVisible = ref(false);
const wallpaperSectionRef = ref(null);
const profileSection = ref('general');
const menuTreeRef = ref(null);
const archiveImportInputRef = ref(null);
const archiveImportType = ref('');
const arrangementImportInputRef = ref(null);
const planImportInputRef = ref(null);
const baseImportInputRef = ref(null);
const syllabusGuideFileInputRef = ref(null);
const focusedWindowId = ref(null);
const zIndexSeed = ref(20);
const storedDesktopStyle = localStorage.getItem('practical:desktop-style');
const macDevice = /^mac/i.test(window.__PRACTICAL_DESKTOP__?.platform || navigator.platform);
const desktopStyleMode = ref(['windows', 'mac'].includes(storedDesktopStyle) ? storedDesktopStyle : macDevice ? 'mac' : 'windows');
const clientVersion = window.__PRACTICAL_DESKTOP__?.version || 'Web';
const wallpaperCacheKey = 'practical_pc_wallpaper';
const publicSchoolOrigin = window.__PRACTICAL_DESKTOP__?.serverOrigin || window.location.origin;
const themeScope = computed(() => permissionState.context.user_id ? `${publicSchoolOrigin}:${permissionState.context.school_database_id}:${permissionState.context.user_id}` : '');
const localTheme = useLocalTheme(themeScope, computed(() => Number(permissionState.context.account_id || 0)), loadLoginPageSettings);
const isCampusOs = computed(() => localTheme.look.effective.value === 'campus_os');
const osSearchShortcut = macDevice ? '⌘K' : 'Ctrl+K';
let launcherTrigger = null;
const iconRegistry = {
  Bell,
  BookOpen,
  BriefcaseBusiness,
  Building2,
  CalendarCheck,
  CalendarRange,
  ChartColumn,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  FileClock,
  FileText,
  FlaskConical,
  FolderOpen,
  Globe2,
  GraduationCap,
  HardDrive,
  ImagePlus,
  List,
  LayoutGrid,
  ListTree,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Network,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Table2,
  Tags,
  Trash2,
  Upload,
  UsersRound,
  UserRound,
  Workflow,
};
const loginForm = reactive({
  login_name: '',
  password: '',
});
const loginState = reactive({
  loading: false,
  message: '',
});
const loginCaptcha = useLoginCaptcha({ loginName: () => loginForm.login_name, request });
const registerForm = reactive({
  role_type: 'student',
  name: '',
  login_name: '',
  password: '',
  mobile: '',
  email: '',
  student_num: '',
  teacher_num: '',
});
const registerState = reactive({
  enabled: false,
  open: false,
  loading: false,
  message: '',
  roles: [],
});
const switchAccountState = reactive({
  roles: [],
  singleRole: false,
  loading: false,
  open: false,
  items: [],
  message: '',
});
const desktopGridRef = ref(null);
const desktopPositionStorageKey = computed(() => `practical:pc:desktop-positions:${window.__PRACTICAL_DESKTOP__?.serverOrigin || window.location.origin}:${permissionState.context.account_id || 'guest'}`);
const desktopLauncher = useDesktopLauncher({
  allModules: computed(() => allLaunchableModules.value),
  launcherModules: computed(() => [...desktopEntryModules.value, ...allLaunchableModules.value.filter(module => ['pluginCenter', 'favorite', 'notebook', 'releaseNotes'].includes(module.id))]),
  favoriteItems: computed(() => favoriteState.items),
  defaultModuleIds: DEFAULT_DESKTOP_MODULE_IDS,
  searchText: moduleSearchText,
  orderStorageKey: () => `practical:pc:desktop-order:${window.__PRACTICAL_DESKTOP__?.serverOrigin || window.location.origin}:${permissionState.context.account_id || 'guest'}`,
});
const desktopLauncherState = desktopLauncher.state;
let desktopShortcutsVersion = 0;
let desktopRevision = '';
let desktopLoadedAt = 0;
let favoriteLoadedAt = 0;
let desktopChanges;
const loginPageState = reactive({
  loading: false,
  message: '',
  school_name: '成都锦城学院',
  school_logo_url: '',
  login_background_url: '',
  default_login_method: 'wechat',
});
const wechatCredentials = [
  { key: 'secret', label: '应用 Secret', help: '使用企业微信应用接口前需配置。' },
  { key: 'token', label: '回调 Token', help: '接收企业微信回调时需与后台配置一致。' },
  { key: 'encoding_aes_key', label: 'EncodingAESKey', help: '接收加密回调时需与企业微信后台一致。' },
];
let savedWechatConfig = null;
const wechatProxy = reactive({
  loadedFor: '',
  app_id: '',
  corp_id: '',
  agent_id: '',
  secret: '',
  token: '',
  encoding_aes_key: '',
  proxy_url: '',
  proxy_enabled: false,
  allow_unbound_login: false,
  auto_bind_by_number: false,
  menu: [],
  selectedMenuIndex: -1,
  selectedSubMenuIndex: -1,
  loading: false,
  checking: false,
  checkResult: null,
  syncing: false,
  message: '',
});
const wechatBinding = useWechatBinding({
  context: () => permissionState.context, request, backendUrl,
  publicOrigin: () => window.__PRACTICAL_DESKTOP__?.serverOrigin || backendUrl('/'),
});
const wechatBlocked = wechatBinding.blocked;
const wechatShow = wechatBinding.show;
const wechatBindingUrl = wechatBinding.publicUrl;
const wechatStatus = wechatBinding.status;
const accountImportState = reactive({ visible: false, mode: 'teacher' });
const logState = reactive({
  loading: false,
  message: '',
  filters: {
    keyword: '',
    action: '',
    ip: '',
    date_from: '',
    date_to: '',
  },
  items: [],
  tables: [],
  pagination: {
    page: 1,
    page_size: 20,
    total: 0,
  },
});
const logDetailState = reactive({ visible: false, row: null });
const workflowInboxVisible = ref(false);
const workflowNotificationId = ref(0);
const reviewEntry = ref(0);
const pendingReviewCount = ref(0);
const expenseInboxSelection = ref(null);
const messageNotice = ref(null);
const messageState = reactive({
  loading: false,
  targetLoading: false,
  templateLoading: false,
  templateSyncing: false,
  templateDefaultSynced: false,
  message: '',
  filters: {
    type: 'all',
    status: 'all',
    keyword: '',
  },
  items: [],
  targetOptions: [],
  templates: [],
  templateFilters: {
    type: 'all',
    status: 'draft',
    keyword: '',
  },
  templatePagination: {
    page: 1,
    page_size: 100,
    total: 0,
  },
  templateManager: {
    visible: false,
  },
  templateEdit: {
    visible: false,
    saving: false,
    form: emptyMessageTemplateForm(),
  },
  summary: {
    unread: 0,
    by_type: {},
  },
  pagination: {
    page: 1,
    page_size: 20,
    total: 0,
  },
  sendDialog: {
    visible: false,
    sending: false,
    filters: {
      keyword: '',
      role_type: '',
    },
    form: emptyMessageSendForm(),
  },
});
const createStatState = () => ({
  report: 'overview',
  filters: {
    semester: '',
    dep_id: '',
    profession_id: '',
    category_id: '',
    grade_id: '',
    graduation_cohort_id: '',
    class_id: '',
    module_type: 'all',
    plan_id: '',
    keyword: '',
  },
  cards: [],
  columns: [],
  rows: [],
  selectedStudentIds: [],
  sheet_meta: {},
  pagination: {
    page: 1,
    page_size: 20,
    total: 0,
  },
  generated_at: '',
  loading: false,
  message: '',
});
const statState = reactive(createStatState());
const profileState = reactive({
  loading: false,
  message: '',
  saved: false,
  focus: '',
  form: emptyProfile(),
});
const passwordState = reactive({
  visible: false,
  loading: false,
  message: '',
  form: emptyPasswordForm(),
});
const desktopContextMenu = reactive({
  visible: false,
  x: 0,
  y: 0,
  module: null,
});
const guideState = reactive({
  visible: false,
  drawer: false,
  title: '',
  content: '',
  loading: false,
  message: '',
});
const guideAdminState = reactive({
  items: [],
  selected: null,
  editing: emptyGuideForm(),
  dialogVisible: false,
  dialogMode: 'create',
  loading: false,
  message: '',
});
const guideEditorRef = ref(null);
let guideReadVersion = 0;
let guideAdminVersion = 0;
let roleMenuRequest = 0;
const treeProps = {
  label: 'name',
  children: 'children',
};
const adminState = reactive({
  loading: false,
  roles: [],
  menus: [],
  menu: {
    items: [],
    editing: emptyMenu(),
    selected: null,
    keyword: '',
    expanded: true,
    expandedKeys: [],
    treeKey: 0,
    dialogVisible: false,
    dialogMode: 'create',
    loading: false,
    iconUploading: false,
    message: '',
  },
  roleMenus: {
    role_id: null,
    loaded_role_id: null,
    saved_menu_ids: [],
    menu_ids: [],
    permissions: [],
    loading: false,
    saving: false,
    message: '',
  },
  options: {
    accounts: [],
    departments: [],
    grades: [],
    graduationCohorts: [],
    internshipCategories: [],
    professions: [],
    classes: [],
    companies: [],
  },
  scope: {
    account_id: null,
    account: null,
    role_id: null,
    scopes: [],
    loadedScopes: '',
    loading: false,
    message: '',
  },
});
const roleMenusReady = computed(() => Boolean(adminState.roleMenus.role_id)
  && adminState.roleMenus.role_id === adminState.roleMenus.loaded_role_id
  && !adminState.roleMenus.loading);
const adminFoundationCache = { key: '', promise: null, loadedAt: 0 };
const practiceOptionsLoader = createScopedPanelLoader(60000);
const practiceOverviewLoader = createScopedPanelLoader(60000);
const practiceListConfigs = new Map();
const moduleAccessTarget = ref(null);
const scopeRoles = computed(() => adminState.scope.account?.roles
  ?? adminState.roles.filter(role => Number(role.id) === Number(adminState.scope.account?.role_id)));
const scopeRole = computed(() => scopeRoles.value.find(role => Number(role.id) === Number(adminState.scope.role_id)));
const scopeDepartmentRequired = computed(() => isScopedRole(scopeRole.value) || ['teacher', 'student'].includes(scopeRole.value?.role_type));
const scopeProfessionRequired = computed(() => ['student', 'profession_admin'].includes(scopeRole.value?.role_type));
const scopeEditable = computed(() => canManageConfig.value && scopeRole.value && canChangeRoles(adminState.scope.account)
  && !['school_admin', 'super_admin'].includes(scopeRole.value.role_type) && Boolean(adminState.scope.loadedScopes));
const scopeChanged = computed(() => adminState.scope.loadedScopes !== JSON.stringify(adminState.scope.scopes));
let organizationScopeRequest = 0;
let statRequest = 0;
let practiceLoadRequest = 0;
const practicePanelRequests = new Map();
let internshipLoadRequest = 0;
const internshipPanelRequests = new Map();

const userAdminState = reactive({
  items: [],
  listError: '',
  retryPage: 1,
  roleOptions: [],
  filterOptionsError: '',
  filters: {
    keyword: '',
    role_type: '',
    status: 'all',
    wechat_bound: 'all',
    dep_id: '',
    profession_id: '',
    class_id: '',
  },
  editing: emptyUserForm(),
  originalProfiles: {},
  roleEditable: true,
  singleRole: false,
  dialogVisible: false,
  passwordDialogVisible: false,
  passwordForm: {
    id: null,
    name: '',
    password: '',
  },
  detailDialogVisible: false,
  detailMode: 'logs',
  detailLoading: false,
  detail: emptyUserDetail(),
  detailPagination: {
    page: 1,
    page_size: 20,
    total: 0,
  },
  passkeyLoadingId: null,
  passkeyUrl: '',
  pagination: {
    page: 1,
    page_size: 20,
    total: 0,
  },
  loading: false,
  message: '',
});

const practiceScreenModule = {
  id: 'practiceScreen', name: '实践教学大屏', color: 'blue',
  icon: createLucideIcon('MonitorChart', [
    ['rect', { x: 2, y: 3, width: 20, height: 14, rx: 2 }],
    ['path', { d: 'M8 21h8M12 17v4M6 12l4-4 3 3 5-5' }],
  ]),
  scope: '三维校园 / 上课位置 / 基地分布 / 实习打卡',
};
const modules = [
  {
    id: 'directiveFiles', name: '指示文件管理', icon: FileBadge2, color: 'blue',
    scope: '按模块、发布范围和可见角色维护指示文件', defaultPanel: 'documents',
  },
  {
    id: 'iamConfig', name: '统一身份认证', icon: ShieldCheck, color: 'blue',
    scope: '学校认证应用 / 回调地址 / 登录入口',
    viewPermission: 'iam:manage', managePermission: 'iam:manage', defaultPanel: 'iamConfig',
  },
  {
    id: 'workflow', name: '工作流', icon: ClipboardList, color: 'blue',
    scope: '可视化审批设计 / 节点人员 / 版本发布',
    viewPermission: 'workflow:manage', managePermission: 'workflow:manage', defaultPanel: 'designer',
  },
  {
    id: 'teachingPlanCenter', name: '教学计划中心', icon: ClipboardList, color: 'blue',
    scope: '原始教学计划 / 学院分配 / 补齐与变更',
    viewPermission: 'teaching_plan:view', managePermission: 'teaching_plan:assign', defaultPanel: 'records',
  },
  {
    id: 'internship',
    name: '实习管理',
    icon: BriefcaseBusiness,
    color: 'blue',
    scope: '学院 / 专业 / 任务绑定',
    viewPermission: 'internship:view',
    managePermission: 'internship:manage',
  },
  {
    id: 'practice',
    name: '实验实训管理',
    icon: FlaskConical,
    color: 'teal',
    scope: '实验与实训统一管理',
    viewPermission: 'practice:view',
    managePermission: 'practice:manage',
    defaultPanel: 'overview',
  },
  practiceScreenModule,
  {
    id: 'socialPractice',
    name: '社会实践管理',
    icon: Workflow,
    color: 'green',
    scope: '项目管理 / 实施申请 / 成果归档',
    viewPermission: 'social_practice:view',
    managePermission: 'social_practice:plan:manage',
    defaultPanel: 'overview',
  },
  {
    id: 'dataCenter',
    name: '数据管理',
    icon: HardDrive,
    color: 'red',
    scope: '统计报表与学校基础数据',
    collection: true,
    childIds: ['stat', 'userManage', 'studentDirectory', 'teacherDirectory', 'gradeManage', 'departmentManage', 'professionManage', 'classManage', 'administrativeClass', 'teachingClass', 'companyManage', 'eduData', 'educationSync', 'dataManage'],
    adminOnly: true,
  },
  {
    id: 'auditCenter',
    name: '日志审计',
    icon: FileClock,
    color: 'amber',
    scope: '操作日志与导出任务',
    collection: true,
    childIds: ['log', 'exportTask'],
    childNames: { log: '操作日志' },
  },
  {
    id: 'resourceCenter',
    name: '资源中心',
    icon: FolderOpen,
    color: 'blue',
    scope: '文件、文档、模板与收藏',
    collection: true,
    childIds: ['file', 'doc', 'templateLib', 'pluginCenter', 'favorite', 'notebook', 'releaseNotes'],
    childNames: { templateLib: '模板库' },
  },
  {
    id: 'stat',
    name: '统计报表',
    icon: ChartColumn,
    color: 'amber',
    scope: '按数据范围聚合',
    viewPermission: 'stat:view',
    managePermission: 'stat:manage',
    collectionParent: 'dataCenter',
  },
  {
    id: 'log',
    name: '操作日志',
    icon: FileClock,
    color: 'red',
    scope: '学校日志',
    viewPermission: 'log:view',
    managePermission: 'log:manage',
    collectionParent: 'auditCenter',
  },
  {
    id: 'file',
    name: '文件管理',
    icon: FolderOpen,
    color: 'blue',
    scope: '学校文件库',
    viewPermission: 'file:view',
    managePermission: 'file:manage',
    defaultPanel: 'fileManage',
    collectionParent: 'resourceCenter',
  },
  {
    id: 'doc',
    name: '文档中心',
    icon: BookOpen,
    color: 'green',
    scope: '制度 / 流程 / 帮助文档',
    viewPermission: 'doc:view',
    managePermission: 'doc:manage',
    defaultPanel: 'docList',
    collectionParent: 'resourceCenter',
  },
  {
    id: 'templateLib',
    name: '模板库',
    icon: FileText,
    color: 'teal',
    scope: '流程审核待办/消息模板 / 材料文件模板',
    viewPermission: 'template:view',
    managePermission: 'template:manage',
    defaultPanel: 'templateList',
    collectionParent: 'resourceCenter',
  },
  {
    id: 'exportTask',
    name: '导出任务',
    icon: FileClock,
    color: 'amber',
    scope: '导出队列 / 下载记录',
    viewPermission: 'export:view',
    managePermission: 'export:create',
    defaultPanel: 'taskList',
    collectionParent: 'auditCenter',
  },
  {
    id: 'pluginCenter',
    name: '插件中心',
    icon: Globe2,
    color: 'teal',
    scope: '受控 Web/OAuth 应用入口',
    viewPermission: '',
    managePermission: '',
    defaultPanel: 'pluginList',
    collectionParent: 'resourceCenter',
  },
  {
    id: 'favorite',
    name: '收藏夹',
    icon: Star,
    color: 'blue',
    scope: '常用网址 / 桌面快捷方式',
    viewPermission: '',
    managePermission: '',
    defaultPanel: 'favoriteList',
    collectionParent: 'resourceCenter',
  },
  {
    id: 'notebook', name: '记事本', icon: FileText, color: 'amber',
    scope: '个人备忘录 / Markdown', viewPermission: '', managePermission: '', defaultPanel: 'notes', collectionParent: 'resourceCenter',
  },
  {
    id: 'releaseNotes', name: '更新说明', icon: FileText, color: 'green', scope: '版本更新历史', viewPermission: '', managePermission: '', defaultPanel: 'notes', collectionParent: 'resourceCenter',
  },
  {
    id: 'userManage',
    name: '用户管理',
    icon: UsersRound,
    color: 'blue',
    scope: '学校账号',
    viewPermission: 'config:user',
    managePermission: 'config:manage',
    defaultPanel: 'userManage',
    adminOnly: true,
    collectionParent: 'dataCenter',
  },
  {
    id: 'studentDirectory',
    name: '学生列表',
    directory: 'student',
    icon: UsersRound,
    color: 'teal',
    scope: '按年级、学院、专业、行政班浏览学生图谱和名单',
    viewPermission: 'edu:data:view',
    collectionParent: 'dataCenter',
  },
  {
    id: 'teacherDirectory',
    name: '教师列表',
    directory: 'teacher',
    icon: FileBadge2,
    color: 'blue',
    scope: '按学院和专业浏览教师图谱和名单',
    viewPermission: 'edu:data:view',
    collectionParent: 'dataCenter',
  },
  {
    id: 'gradeManage',
    name: '年级管理',
    icon: GraduationCap,
    color: 'amber',
    scope: '入学年级基础档案',
    viewPermission: 'config:grade',
    managePermission: 'config:manage',
    defaultPanel: 'gradeManage',
    adminOnly: true,
    collectionParent: 'dataCenter',
  },
  {
    id: 'graduationCohortManage',
    name: '毕业届次管理',
    icon: CalendarRange,
    color: 'blue',
    scope: '毕业实习届次档案',
    viewPermission: 'config:graduation-cohort',
    managePermission: 'config:manage',
    defaultPanel: 'graduationCohortManage',
    adminOnly: true,
    launcherHidden: true,
  },
  {
    id: 'internshipCategoryManage',
    name: '实习类别管理',
    icon: Tags,
    color: 'teal',
    scope: '实习类别及归属维度',
    viewPermission: 'config:internship-category',
    managePermission: 'config:manage',
    defaultPanel: 'internshipCategoryManage',
    adminOnly: true,
    launcherHidden: true,
  },
  {
    id: 'departmentManage',
    name: '学院管理',
    icon: Building2,
    color: 'green',
    scope: '学院基础档案',
    viewPermission: 'config:department',
    managePermission: 'config:manage',
    defaultPanel: 'departmentManage',
    adminOnly: true,
    collectionParent: 'dataCenter',
  },
  {
    id: 'professionManage',
    name: '专业管理',
    icon: GraduationCap,
    color: 'teal',
    scope: '专业基础档案',
    viewPermission: 'config:profession',
    managePermission: 'config:manage',
    defaultPanel: 'professionManage',
    adminOnly: true,
    collectionParent: 'dataCenter',
  },
  {
    id: 'classManage',
    name: '班级管理',
    icon: UsersRound,
    color: 'gray',
    scope: '班级基础档案',
    viewPermission: 'config:class',
    managePermission: 'config:manage',
    defaultPanel: 'classManage',
    adminOnly: true,
    collectionParent: 'dataCenter',
  },
  {
    id: 'administrativeClass',
    name: '行政班',
    icon: UsersRound,
    color: 'teal',
    scope: '核对教务同步的班号、年级、学院、专业与关联人数',
    viewPermission: 'edu:sync:manage',
    classResource: 'administrative_class',
    adminOnly: true,
    collectionParent: 'dataCenter',
  },
  {
    id: 'teachingClass',
    name: '教学班',
    icon: BookOpen,
    color: 'blue',
    scope: '核对教务同步的教学班、课程、开课学院与任课教师',
    viewPermission: 'edu:sync:manage',
    classResource: 'teaching_class',
    adminOnly: true,
    collectionParent: 'dataCenter',
  },
  {
    id: 'expenseManage',
    name: '经费管理',
    icon: ClipboardList,
    color: 'amber',
    scope: '实践经费预算 / 基地建设费用申请 / 审批',
    viewPermission: 'expense:view',
    managePermission: 'expense:manage',
    defaultPanel: 'expenses',
  },
  {
    id: 'companyManage',
    name: '基地管理',
    icon: Building2,
    color: 'amber',
    scope: '基地列表 / 基地申报 / 基地审批 / 基地巡查 / 走访记录 / 问题清单 / 三类清单 / 基地统计',
    viewPermission: 'internship:view',
    managePermission: 'internship:manage',
    defaultPanel: 'baseCatalog',
    collectionParent: 'dataCenter',
  },
  {
    id: 'baseVisits',
    name: '基地巡查',
    icon: CalendarCheck,
    color: 'amber',
    scope: '走访安排 / 时间填写 / 走访记录',
    viewPermission: 'internship:view',
    managePermission: 'internship:manage',
    defaultPanel: 'baseVisits',
  },
  {
    id: 'baseVisitRecords',
    name: '走访记录',
    icon: FileText,
    color: 'amber',
    scope: '查看走访记录 / 填写与修正',
    viewPermission: 'internship:view',
    managePermission: 'internship:manage',
    defaultPanel: 'baseVisitRecords',
  },
  {
    id: 'eduData',
    name: '教务数据',
    icon: Upload,
    color: 'blue',
    scope: '教务学生、课程计划与开课情况导入',
    viewPermission: 'edu:data:view',
    managePermission: 'edu:data:import',
    defaultPanel: 'eduData',
    collectionParent: 'dataCenter',
  },
  {
    id: 'educationSync',
    name: '教务同步',
    icon: RefreshCw,
    color: 'blue',
    scope: '行政班、学生、教职工、教学班、课表与实习计划来源同步',
    viewPermission: 'edu:sync:manage',
    managePermission: 'edu:sync:manage',
    defaultPanel: 'educationSync',
    adminOnly: true,
    collectionParent: 'dataCenter',
  },
  {
    id: 'dataManage',
    name: '测试数据清理',
    icon: HardDrive,
    color: 'red',
    scope: '测试数据清理',
    viewPermission: 'config:view',
    managePermission: 'config:manage',
    defaultPanel: 'dataManage',
    adminOnly: true,
    collectionParent: 'dataCenter',
  },
  {
    id: 'config',
    name: '系统配置',
    icon: Settings,
    color: 'gray',
    scope: '学校设置',
    viewPermission: 'config:view',
    managePermission: 'config:manage',
    defaultPanel: 'schoolAppearance',
  },
  {
    id: 'profile',
    name: '个人设置',
    icon: UserRound,
    color: 'green',
    scope: '个人资料 / 桌面偏好 / 消息接收',
    viewPermission: '',
    managePermission: '',
  },
];

const messageModule = {
  id: 'message',
  name: '消息中心',
  icon: MessageCircle,
  color: 'teal',
  scope: '站内消息 / 待办提醒 / 审核结果',
  defaultPanel: 'inbox',
};

const wallpaperPresets = [
  {
    key: 'default',
    name: '清爽蓝绿',
    background: 'linear-gradient(135deg, rgba(31, 115, 210, .18), transparent 36%), linear-gradient(225deg, rgba(15, 143, 126, .18), transparent 38%), #eef3f8',
  },
  {
    key: 'light',
    name: '浅灰办公',
    background: 'linear-gradient(135deg, rgba(83, 96, 111, .14), transparent 34%), #f4f7fb',
  },
  {
    key: 'campus',
    name: '校园绿',
    background: 'linear-gradient(135deg, rgba(46, 125, 79, .20), transparent 34%), linear-gradient(225deg, rgba(185, 109, 8, .13), transparent 36%), #edf6f1',
  },
  {
    key: 'warm',
    name: '暖光',
    background: 'linear-gradient(135deg, rgba(185, 109, 8, .16), transparent 32%), linear-gradient(225deg, rgba(199, 67, 80, .10), transparent 34%), #f7f3ec',
  },
];
const roleTypeNames = {
  super_admin: '超级管理员',
  school_admin: '学校管理员',
  college_admin: '学院管理员',
  profession_admin: '专业管理员',
  teacher: '教师',
  student: '学生',
  enterprise: '企业用户',
};
const messageTypeOptions = [
  { label: '全部类型', value: 'all' },
  { label: '系统通知', value: 'system' },
  { label: '待办提醒', value: 'todo' },
  { label: '处理结果', value: 'result' },
  { label: '预警提醒', value: 'alert' },
];
const messageTemplateTypeOptions = messageTypeOptions;
const messageStatusOptions = [
  { label: '全部消息', value: 'all' },
  { label: '未读消息', value: 'unread' },
  { label: '已读消息', value: 'read' },
];
const messageTypeNames = Object.fromEntries(messageTypeOptions.map(item => [item.value, item.label.replace('全部类型', '全部')]));
const messageLevelNames = {
  normal: '普通',
  important: '重要',
  urgent: '紧急',
};
const messageLevelOptions = [
  { label: '普通', value: 'normal' },
  { label: '重要', value: 'important' },
  { label: '紧急', value: 'urgent' },
];
const messageTargetRoleOptions = [
  { label: '学生', value: 'student' },
  { label: '教师', value: 'teacher' },
  { label: '专业管理员', value: 'profession_admin' },
  { label: '学院管理员', value: 'college_admin' },
  { label: '学校管理员', value: 'school_admin' },
  { label: '超级管理员', value: 'super_admin' },
];

function emptyMessageSendForm() {
  return {
    send_mode: 'manual',
    template_code: '',
    variables_text: '{}',
    send_scope: 'custom',
    role_type: '',
    account_ids: [],
    include_sender: false,
    type: 'system',
    level: 'normal',
    title: '',
    content: '',
    link_url: '',
    channels: ['internal'],
  };
}

function emptyMessageTemplateForm(row = {}) {
  const channels = Array.isArray(row.channels) ? row.channels : ['internal'];
  return {
    id: row.id || null,
    name: row.name || '',
    code: row.code || '',
    title_tpl: row.title_tpl || '',
    content_tpl: row.content_tpl || '',
    type: row.type || 'system',
    level: row.level || 'normal',
    description: row.description || '',
    variables_text: JSON.stringify(row.variables || {}, null, 2),
    link_url_tpl: row.link_url_tpl || '',
    status: row.status || 'enabled',
    sort: row.sort ?? 100,
    is_system: Boolean(row.is_system),
    channels: ['internal', ...channels.filter(channel => channel !== 'internal')],
    saved_channels: ['internal', ...channels.filter(channel => channel !== 'internal')],
  };
}

const archiveDefinitions = [
  {
    type: 'department',
    name: '学院',
    idField: 'dep_id',
    fields: [
      { key: 'dep_name', label: '学院名称', required: true, minWidth: 180 },
      { key: 'dep_short_name', label: '学院简称', required: false },
      { key: 'dep_code', label: '学院代码', required: false, minWidth: 104 },
      { key: 'is_teaching_unit', label: '是否为教学单位', options: 'boolean', required: false, help: '新增默认否。启用的教学单位会出现在普通列表的学院筛选中。' },
      { key: 'sort', label: '排序', inputType: 'number', required: false },
      { key: 'flag', label: '状态', options: 'flag', required: false, minWidth: 102 },
    ],
  },
  {
    type: 'grade',
    name: '年级',
    idField: 'grade_id',
    fields: [
      { key: 'grade_code', label: '年级代码', required: false },
      { key: 'grade_name', label: '年级名称', required: true },
      { key: 'is_current', label: '当前年级', options: 'boolean', required: false },
      { key: 'sort', label: '排序', inputType: 'number', required: false },
      { key: 'flag', label: '状态', options: 'flag', required: false },
    ],
  },
  {
    type: 'graduation_cohort',
    name: '毕业届次',
    idField: 'cohort_id',
    fields: [
      { key: 'cohort_name', label: '届次名称', required: true },
      { key: 'cohort_year', label: '毕业年份', inputType: 'number', required: true, help: '填写 2000 至 2999 之间的毕业年份' },
      { key: 'is_current', label: '当前届次', options: 'boolean', required: false },
      { key: 'sort', label: '排序', inputType: 'number', required: false },
      { key: 'flag', label: '状态', options: 'flag', required: false },
    ],
  },
  {
    type: 'internship_category',
    name: '实习类别',
    idField: 'id',
    fields: [
      { key: 'name', label: '类别名称', required: true },
      { key: 'code', label: '类别代码', required: true, help: '以小写字母开头，仅支持小写字母、数字和下划线' },
      { key: 'scope_type', label: '归属维度', options: 'scopeType', required: false },
      { key: 'sort', label: '排序', inputType: 'number', required: false },
      { key: 'status', label: '状态', options: 'status', required: false },
    ],
  },
  {
    type: 'profession',
    name: '专业',
    idField: 'profession_id',
    fields: [
      { key: 'grade_id', label: '所属年级', options: 'grades', required: false },
      { key: 'dep_id', label: '所属学院', options: 'departments', required: false },
      { key: 'profession_name', label: '专业名称', required: true },
      { key: 'profession_short_name', label: '专业简称', required: false },
      { key: 'profession_code', label: '专业代码', required: false },
      { key: 'sort', label: '排序', inputType: 'number', required: false },
      { key: 'flag', label: '状态', options: 'flag', required: false },
    ],
  },
  {
    type: 'class',
    name: '班级',
    idField: 'class_id',
    fields: [
      { key: 'grade_id', label: '所属年级', options: 'grades', required: false },
      { key: 'dep_id', label: '所属学院', options: 'departments', required: false },
      { key: 'profession_id', label: '所属专业', options: 'professions', required: false },
      { key: 'class_name', label: '班级名称', required: true },
      { key: 'class_short_name', label: '班级简称', required: false },
      { key: 'class_num', label: '班号', required: false },
      { key: 'sort', label: '排序', inputType: 'number', required: false },
      { key: 'flag', label: '状态', options: 'flag', required: false },
    ],
  },
  {
    type: 'company',
    name: '基地',
    idField: 'company_id',
    fields: [
      { key: 'company_name', label: '基地名称', required: true },
      { key: 'credit_code', label: '信用代码', required: false },
      { key: 'contact_name', label: '联系人', required: false },
      { key: 'contact_mobile', label: '联系电话', required: false },
      { key: 'address', label: '地址', required: false },
      { key: 'unit_type', label: '单位类型', required: false },
      { key: 'enterprise_level', label: '企业等级', required: false },
      { key: 'flag', label: '状态', options: 'flag', required: false },
    ],
  },
];
const archiveManagePanels = {
  archive: 'department',
  departmentManage: 'department',
  gradeManage: 'grade',
  graduationCohortManage: 'graduation_cohort',
  internshipCategoryManage: 'internship_category',
  professionManage: 'profession',
  classManage: 'class',
};
const archiveManageModules = {
  departmentManage: 'department',
  gradeManage: 'grade',
  graduationCohortManage: 'graduation_cohort',
  internshipCategoryManage: 'internship_category',
  professionManage: 'profession',
  classManage: 'class',
};
const archiveStatusFilterOptions = [
  { label: '全部', value: 'all' },
  { label: '启用', value: 'on' },
  { label: '停用', value: 'off' },
];
const userListColumns = [
  { key: 'id', label: 'ID', width: 76 },
  { key: 'name', label: '姓名', minWidth: 130 },
  { key: 'login_name', label: '登录账号', minWidth: 130 },
  { key: 'role_name', label: '所属角色', minWidth: 200, formatter: userRolesText },
  { key: 'mobile', label: '手机', minWidth: 130 },
  { key: 'email', label: '邮箱', minWidth: 170 },
  { key: 'status', label: '账号状态', width: 100, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
  { key: 'wechat_bound', label: '企业微信', width: 112, fixed: 'right', required: true, tooltip: false },
  { key: 'created_at', label: '创建时间', minWidth: 160 },
];
const userListFilters = computed(() => [
  { key: 'keyword', label: '关键词', placeholder: '姓名/账号/手机/邮箱/角色' },
  {
    key: 'role_type',
    label: '角色',
    type: 'select',
    options: userAdminState.roleOptions,
  },
  {
    key: 'status',
    label: '状态',
    type: 'select',
    options: [
      { label: '全部', value: 'all' },
      { label: '启用', value: 'enabled' },
      { label: '停用', value: 'disabled' },
    ],
  },
  {
    key: 'wechat_bound',
    label: '企业微信',
    type: 'select',
    options: [{ label: '全部绑定状态', value: 'all' }, { label: '已绑定', value: 'bound' }, { label: '未绑定', value: 'unbound' }],
  },
]);
const userFilterSessionKey = computed(() => JSON.stringify([
  permissionState.context.school_database_id, permissionState.context.account_id,
  permissionState.context.role_id, permissionState.context.role_type,
  permissionState.context.organization_scopes, permissionState.context.module_scopes?.userManage, permissionState.dataScope,
]));
let userFilterRolesRequest = 0;
let userAccountsRequest = 0;
let userAccountsController = null;

const defaultInternshipReviewRules = {
  arrangement: {
    accept: { min: 0, max: 300 },
    modify: { min: 5, max: 500 },
  },
  arrangement_change: {
    accept: { min: 0, max: 300 },
    modify: { min: 5, max: 500 },
    refuse: { min: 5, max: 500 },
  },
  application: {
    accept: { min: 0, max: 200 },
    modify: { min: 5, max: 500 },
    skipped: { min: 0, max: 200 },
  },
  journal: {
    accept: { min: 0, max: 200 },
    modify: { min: 5, max: 500 },
  },
  report: {
    accept: { min: 0, max: 300 },
    modify: { min: 8, max: 800 },
  },
  plan: {
    accept: { min: 0, max: 300 },
    modify: { min: 8, max: 800 },
  },
  delay: {
    accept: { min: 0, max: 300 },
    refuse: { min: 5, max: 500 },
    modify: { min: 5, max: 500 },
  },
  base_application: {
    accept: { min: 0, max: 300 },
    modify: { min: 5, max: 500 },
  },
  base_usage: {
    accept: { min: 0, max: 300 },
    modify: { min: 5, max: 500 },
  },
  base_result: {
    accept: { min: 0, max: 300 },
    modify: { min: 5, max: 500 },
  },
  base_expense: {
    accept: { min: 0, max: 300 },
    modify: { min: 5, max: 500 },
  },
  syllabus_guide: {
    accept: { min: 0, max: 300 },
    modify: { min: 5, max: 500 },
  },
  implementation_sheet: {
    accept: { min: 0, max: 300 },
    modify: { min: 5, max: 500 },
  },
  teacher_work_report: {
    accept: { min: 0, max: 300 },
    modify: { min: 5, max: 500 },
  },
  inspection: {
    accept: { min: 0, max: 300 },
    modify: { min: 5, max: 500 },
  },
};

const baseFlowTypes = [
  { value: 'application', label: '基地申报' },
  { value: 'usage', label: '基地审批' },
];

const archiveStates = reactive(Object.fromEntries(
  archiveDefinitions.map(definition => [definition.type, createArchiveState(definition.type)]),
));
const savingDepartments = reactive(new Set());
const professionImportVisible = ref(false);

const fileState = reactive({
  items: [],
  filters: {
    keyword: '',
    status: 'all',
    category: '',
  },
  pagination: {
    page: 1,
    page_size: 20,
    total: 0,
  },
  loading: false,
  message: '',
});

const favoriteState = reactive({ items: [], loading: false, message: '', pagination: { page: 1 } });
let favoritesVersion = 0;
const notebookRefs = new Map();
const noteSessionKey = computed(() => [window.location.origin, permissionState.context.school_database_id, permissionState.context.account_id].join(':'));
const assistantVisible = ref(false);
const { status: realtimeStatus } = useRealtimeMessages({
  sessionKey: () => permissionState.context.account_id && !desktopIsLocked.value && !wechatBlocked.value ? `${noteSessionKey.value}:${permissionState.context.role_id}` : '',
  request,
  backendOrigin: backendUrl('/'),
  invalidate: async (topic) => {
    if (topic !== 'messages' || wechatBlocked.value) return;
    if (!messageState.loading && openWindows.some(win => win.module.id === 'message' && !win.minimized)) await loadMessages();
    else await loadMessageSummary();
  },
});
function setNotebookRef(id, el) { if (el) notebookRefs.set(id, el); else notebookRefs.delete(id); }

const dataManageState = reactive({
  clearLoading: false,
  environmentLoading: false,
  mode: 'production',
  isTest: false,
  clearAllowed: false,
  options: [],
  selectedScopes: [],
  preserveEduData: true,
  task: null,
  message: '',
});
let cleanupPollTimer = null;
const archiveRequirementVisible = ref(false);
const insuranceRegistrationWindow = ref('');

const internshipSidebarItems = [
  { key: 'overview', name: '总览', icon: ChartColumn },
  { key: 'baseApplications', name: '我负责的基地', icon: FileText },
  { key: 'baseCatalog', name: '基地资料', icon: Building2 },
  { key: 'plans', name: '计划表', icon: FileText, permission: 'internship:plan' },
  { key: 'educationPlanSync', name: '教务计划同步', icon: RefreshCw, permission: 'internship:plan', adminOnly: true },
  { key: 'implementationSheets', name: '实习实施', icon: ClipboardList },
  { key: 'arrangements', name: '实习任务', icon: CalendarCheck },
  { key: 'syllabuses', name: '实习大纲', icon: BookOpen },
  { key: 'guides', name: '实习指导书', icon: FileText },
  { key: 'signIns', name: '签到记录', icon: MapPin },
  { key: 'journals', name: '实习日志', icon: FileClock },
  { key: 'reports', name: '实习报告', icon: FileText },
  { key: 'studentChanges', name: '实习资料变更', icon: Workflow },
  { key: 'insurances', name: '保险登记', icon: ShieldCheck },
  { key: 'enterpriseEvaluations', name: '企业评价', icon: Building2 },
  { key: 'requests', name: '申请管理', icon: ClipboardList },
  { key: 'teacherWorkReports', name: '教师工作报告', icon: FileText },
  { key: 'scores', name: '成绩管理', icon: GraduationCap },
  { key: 'courseScores', name: '课程成绩', icon: GraduationCap },
  { key: 'inspections', name: '巡查记录', icon: Search, permission: 'internship:archive' },
  { key: 'documents', name: '归档材料', icon: FolderOpen },
];
const socialPracticeSidebarItems = [
  { key: 'overview', name: '总览', icon: ChartColumn },
  { key: 'plans', name: '计划管理', icon: FileText },
  { key: 'centralized', name: '项目管理', icon: UsersRound },
  { key: 'implementations', name: '实施申请', icon: ClipboardList },
  { key: 'participants', name: '报名情况', icon: UsersRound },
  { key: 'safety', name: '安全材料', icon: ShieldCheck },
  { key: 'attendance', name: '签到记录', icon: MapPin },
  { key: 'patchSigns', name: '补签申请', icon: CalendarCheck },
  { key: 'materials', name: '成果材料', icon: FileText },
  { key: 'scores', name: '成绩管理', icon: CheckCircle2 },
  { key: 'archives', name: '归档管理', icon: FolderOpen, adminOnly: true },
  { key: 'statistics', name: '统计分析', icon: ChartColumn, adminOnly: true },
];
const syllabusGuidePanels = ['syllabuses', 'guides'];
const baseManagementSidebarItems = [
  { key: 'baseCatalog', name: '基地列表', icon: Building2 },
  { key: 'baseApplications', name: '基地申报', icon: FileText },
  { key: 'baseUsage', name: '基地审批', icon: ClipboardList },
  { key: 'baseVisits', name: '基地巡查', icon: CalendarCheck },
  { key: 'baseVisitRecords', name: '走访记录', icon: FileText },
  { key: 'baseVisitIssues', name: '在册基地问题清单', icon: ClipboardList },
  { key: 'baseVisitDecisions', name: '三类清单', icon: FileText },
  { key: 'baseFlows', name: '基地统计', icon: Building2 },
];

const archiveDetailVisible = ref(false);
const archiveDetailPlanId = ref(0);

const internshipState = reactive({
  loading: false,
  message: '',
  savedMessage: '',
  reviewOpinion: '',
  importing: false,
  overviewTab: 'metrics',
  requestTab: 'applications',
  dialog: emptyOperationDialog(),
  overview: emptyInternshipOverview(),
  options: emptyInternshipOptions(),
  baseDetail: {},
  baseStatusSaving: {},
  teacherBaseDirectEdit: null,
  baseFlowBaseLoading: false,
  planDetail: {},
  implementationDetail: emptyImplementationDetail(),
  planImport: emptyPlanImportState(),
  baseImport: emptyBaseImportState(),
  arrangementDetail: emptyArrangementDetail(),
  arrangementForm: emptyArrangementForm(),
  planForm: emptyPlanForm(),
  scoreForm: emptyScoreForm(),
  scorePairLoading: false,
  courseScoreForm: emptyCourseScoreForm(),
  baseFlowForm: emptyBaseFlowForm(),
  syllabusGuideForm: emptySyllabusGuideForm(),
  syllabusGuideUploading: false,
  filters: {
    arrangements: emptyInternshipFilters(),
    arrangementChanges: emptyInternshipFilters(),
    plans: emptyInternshipFilters(),
    syllabuses: { ...emptyInternshipFilters(), document_type: 'syllabus' },
    guides: { ...emptyInternshipFilters(), document_type: 'guide' },
    implementationSheets: emptyInternshipFilters(),
    applications: emptyInternshipFilters(),
    pairs: emptyInternshipFilters(),
    signIns: emptyInternshipFilters(),
    journals: emptyInternshipFilters(),
    reports: emptyInternshipFilters(),
    teacherWorkReports: emptyInternshipFilters(),
    delays: emptyInternshipFilters(),
    scores: emptyInternshipFilters(),
    courseScores: emptyInternshipFilters(),
    inspections: emptyInternshipFilters(),
    archiveMaterials: emptyInternshipFilters(),
    baseCatalog: emptyInternshipFilters(),
    baseFlows: emptyInternshipFilters(),
    baseApplications: { ...emptyInternshipFilters(), type: 'application' },
    baseUsage: { ...emptyInternshipFilters(), type: 'usage' },
    insurances: emptyInternshipFilters(),
    safetyLetters: emptyInternshipFilters(),
  },
  lists: {
    arrangements: emptyPagedList(),
    arrangementChanges: emptyPagedList(),
    plans: emptyPagedList(),
    syllabuses: emptyPagedList(),
    guides: emptyPagedList(),
    implementationSheets: emptyPagedList(),
    applications: emptyPagedList(),
    pairs: emptyPagedList(),
    signIns: emptyPagedList(),
    journals: emptyPagedList(),
    reports: emptyPagedList(),
    teacherWorkReports: emptyPagedList(),
    delays: emptyPagedList(),
    scores: emptyPagedList(),
    courseScores: emptyPagedList(),
    inspections: emptyPagedList(),
    archiveMaterials: emptyPagedList(),
    baseCatalog: emptyPagedList(),
    baseFlows: emptyPagedList(),
    baseApplications: emptyPagedList(),
    baseUsage: emptyPagedList(),
    insurances: emptyPagedList(),
    safetyLetters: emptyPagedList(),
  },
});
const internshipOptionsLoader = createScopedPanelLoader();
const baseOptionsLoader = createScopedPanelLoader();
const baseOptions = ref(emptyInternshipOptions());
const internshipOverviewLoader = createScopedPanelLoader();
const internshipDefaultFilters = computed(() => {
  const filters = defaultScopedFilters();
  normalizeFilterCascade(filters, internshipState.options, '', 'internship');
  return filters;
});

const practiceState = reactive({
  practice: createPracticeModuleState(),
});

const openWindows = reactive([]);

const moduleSearchKeywords = {
  directiveFiles: '指示文件 教育部 学校 文件 发布 政策 制度',
  workflow: '工作流 审批流程 画布 拖拽 节点 会签 或签 抄送 发布 版本',
  internship: '学生 教师 学院 专业 企业 任务 绑定 申请管理 实习方式申请 审核 签到 日志 报告 延期 成绩 归档 实习任务 实习计划',
  practice: '实验 实训 教学计划 课表 项目 过程记录 成绩 审核 课节',
  practiceScreen: '数据大屏 3D 校园 教学楼 课程 教室 排课 实验实训 社会实践 签到 基地走访',
  dataCenter: '数据管理 统计 用户 学生列表 教师列表 老师 图谱 学号 工号 年级 学院 专业 班级 行政班 教学班 基地 测试数据',
  auditCenter: '日志审计 操作日志 导出任务',
  resourceCenter: '资源中心 文件 文档 模板 插件 网盘 收藏夹',
  pluginCenter: '插件 应用 网盘 OAuth 外部服务',
  stat: '统计 报表 数据 概览 分析 学院 专业 学生 成绩',
  log: '日志 审计 操作 接口 账号 IP 登录 工作台 基础档案 流程配置',
  file: '文件 附件 上传 下载 预览 头像 壁纸 材料',
  doc: '文档 制度 流程 帮助 操作说明',
  templateLib: '模板 表格 材料 下载 模板管理 流程消息 待办',
  exportTask: '导出 下载 队列 任务',
  favorite: '收藏 收藏夹 网址 常用 网站 快捷方式 桌面',
  userManage: '用户 账号 角色 学生 老师 管理员 绑定 日志',
  gradeManage: '年级 当前年级 入学年级',
  graduationCohortManage: '毕业届次 当前届次 毕业实习',
  internshipCategoryManage: '实习类别 归属维度 年级 届次',
  departmentManage: '学院 院系 部门',
  professionManage: '专业',
  classManage: '班级',
  studentDirectory: '学生列表 学生档案 学号 姓名 年级 学院 专业 班级 行政班 教学班 课表 3D 图谱 大屏',
  teacherDirectory: '教师列表 老师 教师档案 工号 姓名 学院 专业 3D 图谱 大屏',
  administrativeClass: '教务同步 行政班 班级 班号 关联学生 来源核对',
  teachingClass: '教务同步 教学班 学年 学期 开课情况 课程号 教师 上课时间 地点 来源核对',
  companyManage: '基地管理 基地列表 基地统计 基地申报 基地审批 运行记录 使用记录 基地巡查 走访安排 走访检查 走访记录 问题清单 三类清单 合作单位 企业',
  teachingPlanCenter: '教学计划 开课计划 导入 分类 学院 分配 补齐 来源 变更',
  eduData: '教务数据 学生 教师 开课计划 开课情况 导入 模板 差异 候选',
  educationSync: '教务数据同步 行政班 学生 教职工 教学班 开课情况 课表 学期 来源记录 执行计划课程 实习计划 网关 接口 任务 诊断',
  iamConfig: '统一身份认证 IAM OAuth 学校 登录 应用 回调',
  dataManage: '数据 管理 清理 测试数据 初始化',
  config: '设置 配置 菜单 权限 角色 企业微信 操作说明 学校',
  profile: '个人设置 头像 壁纸 背景 消息接收 密码 资料 界面字号 字体',
  message: '消息 通知 待办 审核结果 站内信',
};
const launcherModuleIds = modules.filter(module => !module.collectionParent && !module.launcherHidden).map(module => module.id);
const launcherModuleIdSet = new Set(launcherModuleIds);
const configSidebarDefinitions = [
  { key: 'schoolAppearance', name: '学校设置', permission: 'config:manage', schoolConfig: true, icon: Building2 },
  { key: 'listFilters', name: '列表筛选配置', permission: 'config:manage', schoolConfig: true, icon: SlidersHorizontal },
  { key: 'cliAuthorization', name: 'CLI 授权', permission: 'config:manage', schoolConfig: true, icon: ShieldCheck },
  { key: 'ssoClients', name: '授权应用', permission: 'config:manage', schoolConfig: true, icon: Globe2 },
  { key: 'iamConfig', name: '统一身份认证', permission: 'iam:manage', schoolConfig: true, icon: ShieldCheck },
  { key: 'messageChannels', name: '消息渠道', permission: 'config:manage', schoolConfig: true, icon: MessageCircle },
  { key: 'releases', name: '版本与更新', permission: 'config:manage', schoolConfig: true, icon: Download },
  { key: 'databaseSchema', name: '数据库结构', permission: 'config:manage', schoolConfig: true, icon: Table2 },
  { key: 'userManage', name: '用户管理', permission: 'config:user', icon: UsersRound },
  { key: 'gradeManage', name: '年级管理', permission: 'config:grade', icon: GraduationCap },
  { key: 'graduationCohortManage', name: '毕业届次管理', permission: 'config:graduation-cohort', icon: CalendarRange },
  { key: 'internshipCategoryManage', name: '实习类别管理', permission: 'config:internship-category', icon: Tags },
  { key: 'departmentManage', name: '学院管理', permission: 'config:department', icon: Building2 },
  { key: 'professionManage', name: '专业管理', permission: 'config:profession', icon: GraduationCap },
  { key: 'classManage', name: '班级管理', permission: 'config:class', icon: UsersRound },
  { key: 'practicePeriods', name: '课节配置', permission: 'practice:period:manage', schoolConfig: true, icon: CalendarCheck },
  { key: 'menuManage', name: '菜单管理', permission: 'config:view', schoolConfig: true, icon: ListTree },
  { key: 'roleMenus', name: '角色权限', permission: 'config:view', schoolConfig: true, icon: ShieldCheck },
  { key: 'organizationScope', name: '组织范围', permission: 'config:view', schoolConfig: true, icon: Network },
  { key: 'operationGuides', name: '操作说明', permission: 'config:view', schoolConfig: true, icon: BookOpen },
  { key: 'wechatProxy', name: '企业微信应用', permission: 'config:view', schoolConfig: true, icon: Globe2 },
];

const isDesktopClient = Boolean(window.__PRACTICAL_DESKTOP__);
const isDesktopShell = Boolean(window.__PRACTICAL_DESKTOP__?.windowControls && (window.__PRACTICAL_DESKTOP__.windowLabel || 'school') === 'school');
const { state: nativeWindowState, control: controlNativeWindow, textScaleSupported, textScale, textScaleOptions, textScaleChanging, setTextScale } = useNativeWindowState(isDesktopShell);
const nativeProfileMenuOpen = ref(false);
const webProfileMenuOpen = ref(false);
const nativeDockHovered = ref(false);
const dockSearchFocused = ref(false);
const workspaceSourceEpoch = ref(0);
const workspaceFrozen = ref(false);
let activeWorkspaceTransition = null;
const workspaceIdentityKey = computed(() => JSON.stringify([publicSchoolOrigin, permissionState.context.school_database_id, permissionState.context.school_id, permissionState.context.user_id, permissionState.context.account_id, permissionState.context.role_id, permissionState.context.role_type]));
watch(workspaceIdentityKey, () => {
  archiveDetailVisible.value = false;
  archiveDetailPlanId.value = 0;
});
const workspaceContextKey = computed(() => JSON.stringify([workspaceSourceEpoch.value, workspaceIdentityKey.value]));
const wechatConfigReady = computed(() => wechatProxy.loadedFor === workspaceContextKey.value);
const downloadTaskScope = computed(() => permissionState.context.account_id && !schoolDemo.error
  ? JSON.stringify([workspaceContextKey.value, schoolDemo.subject?.id, schoolDemo.subject?.role_id])
  : '');
const canOpenDownloads = computed(() => Boolean(downloadTaskScope.value) && canShowModule(modules.find(item => item.id === 'exportTask')));
let downloadTargetSequence = 0;
function openDownloadCenter({ id = null, action = 'list' } = {}) {
  if (!downloadTaskScope.value || desktopIsLocked.value || workspaceFrozen.value) return;
  openModule(modules.find(item => item.id === 'exportTask'), { direct: true });
  const win = openWindows.find(item => item.module.id === 'exportTask');
  if (win) win.exportTarget = { id, action, nonce: ++downloadTargetSequence, scope: downloadTaskScope.value };
}
const startupState = reactive({ loading: true, error: '' });
const cliEntryParams = new URLSearchParams(window.location.search);
const cliUserCode = cliEntryParams.get('cli_authorize')?.trim() || '';
const cliOperationId = cliEntryParams.get('cli_operation')?.trim() || '';
const cliEntryMode = ref(cliEntryParams.has('cli_operation') ? 'operation' : cliEntryParams.has('cli_authorize') ? 'authorize' : cliEntryParams.get('cli_sessions') === '1' ? 'sessions' : '');
const iamEntryRequested = window.location.hash === '#login=iam';
const pendingSsoResume = ref(Boolean(ssoResume()));
const nativeLoginMethod = window.__PRACTICAL_DESKTOP__?.loginMethod;
const loginMethod = ref(iamEntryRequested ? 'iam' : pendingSsoResume.value ? 'password' : nativeLoginMethod || 'wechat');
watch(loginMethod, () => {
  passwordVisible.value = false;
  loginForm.password = '';
  registerForm.password = '';
});
const loginSwitchLabel = computed(() => loginMethod.value === 'password' ? '企业微信扫码登录' : '账号密码登录');
const loginEntryBusy = computed(() => loginState.loading || registerState.loading || loginCaptcha.state.loading);
const iamOptions = reactive({ enabled: false, available: false, display_name: '统一身份认证' });
const iamLogin = ref(null);
const wechatLogin = ref(null);
const wechatPanel = computed(() => wechatLogin.value?.panel);
const wechatViewLabel = computed(() => wechatPanel.value?.mobileSelected ? '返回快捷登录' : '切换其他企业微信');
const loginInConnectionWindow = ref(false);
const loginPanelActive = computed(() => !passwordRecoveryVisible.value && !loginInConnectionWindow.value);
const tableWidthScope = computed(() => permissionState.context.account_id
  ? JSON.stringify([publicSchoolOrigin, permissionState.context.school_database_id || permissionState.context.school_id,
    permissionState.context.account_id, permissionState.context.role_id, permissionState.context.role_type]) : '');
provide(TABLE_WIDTH_SCOPE, tableWidthScope);
const desktopBarPreferences = useDesktopBarPreferences(themeScope);
const desktopOpenScope = computed(() => permissionState.context.account_id ? `${publicSchoolOrigin}:${permissionState.context.school_database_id}:${permissionState.context.account_id}` : '');
const desktopOpenPreferences = useDesktopOpenPreferences(desktopOpenScope);
const favoriteLoginId = ref(0);
watch([workspaceContextKey, desktopIsLocked, workspaceFrozen], () => { favoriteLoginId.value = 0; }, { flush: 'sync' });
const dockShouldAutoHide = computed(() => desktopBarPreferences.state.autoHideDock && hasMaximizedWindow.value);
const messagePreview = reactive({ loading: false, count: null, items: [], error: '' });
const currentExternalItem = ref(null);
let messagePreviewVersion = 0;
let clockTimer;
const isLoggedIn = computed(() => Boolean(permissionState.context.account_id));
const nativeLoginVisible = computed(() => isDesktopShell && !startupState.loading && !startupState.error
  && (!isLoggedIn.value || pendingSsoResume.value) && !desktopIsLocked.value && loginPanelActive.value);
let nextLoginUpdateCheck = 0;

function checkLoginUpdate(interactive) {
  window.__PRACTICAL_DESKTOP__.checkUpdate(interactive).catch(error => {
    nextLoginUpdateCheck = 0;
    if (interactive) loginState.message = error.message;
  });
}

function refreshLoginUpdate(event) {
  if (!nativeLoginVisible.value || document.hidden || navigator.onLine === false) return;
  if (event?.type !== 'online' && Date.now() < nextLoginUpdateCheck) return;
  nextLoginUpdateCheck = Date.now() + 300000;
  checkLoginUpdate(false);
}

watch(nativeLoginVisible, () => refreshLoginUpdate());
const businessAccountId = computed(() => schoolDemo.subject?.id || permissionState.context.account_id);
const downloadReminderScope = computed(() => JSON.stringify([publicSchoolOrigin,
  permissionState.context.school_database_id || permissionState.context.school_id, businessAccountId.value]));
const currentRoleType = computed(() => schoolDemo.subject?.role_type || permissionState.context.role_type || '');
const isDirectSchoolAdmin = computed(() => isSchoolConfigRole() && !schoolDemo.selection && !permissionState.context.sso_impersonated);
const canAssignModules = computed(() => isDirectSchoolAdmin.value && hasPermission('config:user'));
const canManageDirectives = computed(() => !schoolDemo.selection && !permissionState.context.sso_impersonated
  && ['super_admin', 'school_admin', 'college_admin'].includes(currentRoleType.value));
provide(BUSINESS_RECORD_SESSION, { role: currentRoleType, request, key: tableWidthScope });
const isStudentRole = computed(() => currentRoleType.value === 'student');
const isTeacherRole = computed(() => currentRoleType.value === 'teacher');
const isAdminRole = computed(() => ['super_admin', 'school_admin', 'college_admin', 'profession_admin'].includes(currentRoleType.value));
const practiceScreenOpen = ref(false);
const canViewPracticeScreen = computed(() => isLoggedIn.value && isAdminRole.value && !schoolDemo.selection && hasPermission('stat:view', 'stat')
  && (permissionState.context.school_name || permissionState.context.school?.school_name) === '成都锦城学院');
watch([workspaceContextKey, desktopIsLocked, workspaceFrozen, wechatBlocked, canViewPracticeScreen], () => {
  practiceScreenOpen.value = false;
}, { flush: 'sync' });
const canViewBases = computed(() => (isTeacherRole.value || isAdminRole.value) && hasPermission('internship:view', 'companyManage'));
const teacherManagesBases = computed(() => isTeacherRole.value && baseOptions.value.has_managed_bases === true);
const visibleBaseManagementSidebarItems = computed(() => {
  if (!isTeacherRole.value) return baseManagementSidebarItems;
  const keys = ['baseCatalog', 'baseApplications'];
  if (teacherManagesBases.value) keys.push('baseUsage', 'baseVisits', 'baseVisitRecords');
  return baseManagementSidebarItems.filter(item => keys.includes(item.key))
    .map(item => item.key === 'baseUsage' ? { ...item, name: '运行记录' } : item);
});
const canManageBases = computed(() => isAdminRole.value && hasPermission('internship:manage', 'companyManage'));
const canApproveBases = computed(() => isAdminRole.value && hasPermission('internship:approve', 'companyManage'));
const configChildModuleIds = new Set(['userManage', 'gradeManage', 'graduationCohortManage', 'internshipCategoryManage', 'departmentManage', 'professionManage', 'classManage']);
const schoolConfigModuleIds = new Set(['gradeManage', 'graduationCohortManage', 'internshipCategoryManage', 'departmentManage', 'professionManage', 'classManage', 'dataManage']);
const visibleModules = computed(() => modules.map(decorateModule).filter(canShowModule));
const menuModuleItems = computed(() => buildLaunchableMenuModules(permissionState.menus, modules, resolveMenuIcon)
  .filter(item => (!permissionState.context.module_access && !['directiveFiles', 'practiceScreen', 'companyManage'].includes(item.id)) || canShowModule(item)));
const allLaunchableModules = computed(() => {
  const merged = mergeMenuModules(visibleModules.value, menuModuleItems.value);
  const available = new Set(merged.map(item => item.id));
  return merged.filter(item => !item.collection || item.childIds.some(id => available.has(id)))
    .map(item => isTeacherRole.value && item.id === 'companyManage'
      ? { ...item, collectionParent: '', scope: '本人负责的基地资料、申报、运行记录、巡查安排和走访记录' } : item);
});
const desktopEntryModules = computed(() => allLaunchableModules.value.filter(module => !module.collectionParent && !module.launcherHidden));
const mainEntryModules = computed(() => desktopEntryModules.value.filter(module => launcherModuleIdSet.has(module.id) || module.source === 'menu'));
const globalSearchKeyword = computed(() => keyword.value.trim().toLowerCase());
const searchCandidateModules = computed(() => {
  const items = [...allLaunchableModules.value, ...favoriteDesktopShortcuts.value];
  if (isLoggedIn.value) {
    items.push(messageModule);
  }
  return items;
});
const globalSearchResults = computed(() => {
  const value = globalSearchKeyword.value;
  if (!value) {
    return [];
  }
  return searchCandidateModules.value
    .filter(module => moduleSearchText(module).includes(value))
    .slice(0, 8);
});
const visibleDesktopModules = desktopLauncher.visibleDesktopModules;
const launcherFilteredModules = desktopLauncher.filteredModules;
const customDesktopShortcutItems = desktopLauncher.customShortcutItems;
const desktopShortcutPayloadItems = desktopLauncher.payloadItems;
const favoriteDesktopShortcuts = desktopLauncher.favoriteDesktopShortcuts;
const showGlobalSearchResults = computed(() => globalSearchKeyword.value && globalSearchResults.value.length > 0);
const visibleWindows = computed(() => openWindows.filter(win => !win.minimized));
const focusedWindow = computed(() => visibleWindows.value.find(win => win.id === focusedWindowId.value));
const moduleTour = shallowRef(null);
const completedModuleTours = new Set();
const moduleTourAvailable = computed(() => isLoggedIn.value && !desktopIsLocked.value && !workspaceFrozen.value && !wechatBlocked.value);
watch([focusedWindow, moduleTourAvailable], ([win, available]) => {
  if (!available || win?.id !== moduleTour.value?.windowId) moduleTour.value = null;
});
const taskbarWindows = computed(() => openWindows.filter(win => win.module.id !== 'message'
  && !(desktopStyleMode.value === 'mac' && visibleDesktopModules.value.some(module => module.id === win.module.id))));
const canManageConfig = computed(() => hasPermission('config:manage') && ['super_admin', 'school_admin'].includes(permissionState.context.role_type));
provideTableFilters(tableWidthScope, canManageConfig);
const canManageDepartments = computed(() => isDirectSchoolAdmin.value && canManageConfig.value && hasPermission('config:department'));
const canManageWorkflows = computed(() => ['super_admin', 'school_admin'].includes(currentRoleType.value) && (hasPermission('workflow:manage') || hasPermission('config:manage')));
const cliSessionKey = computed(() => isLoggedIn.value && !workspaceFrozen.value && !wechatBlocked.value && !desktopIsLocked.value
  ? JSON.stringify([workspaceContextKey.value, permissionState.permissions, permissionState.dataScope, permissionState.context.organization_scopes, permissionState.context.module_access, permissionState.context.module_scopes]) : '');

function closeCliEntry() {
  cliEntryMode.value = '';
  const url = new URL(window.location.href);
  url.searchParams.delete('cli_authorize');
  url.searchParams.delete('cli_sessions');
  url.searchParams.delete('cli_operation');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

function openCliSessions() {
  cliEntryMode.value = 'sessions';
  const url = new URL(window.location.href);
  url.searchParams.delete('cli_authorize');
  url.searchParams.set('cli_sessions', '1');
  url.searchParams.delete('cli_operation');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}
const canManageAccounts = computed(() => ['super_admin', 'school_admin'].includes(permissionState.context.role_type));
const accountImportSessionKey = computed(() => canManageAccounts.value && permissionState.context.account_id
  ? [noteSessionKey.value, permissionState.context.school_id, permissionState.context.role_id, permissionState.context.role_type].join(':')
  : '');
const canViewUserAdmin = computed(() => ['super_admin', 'school_admin', 'college_admin', 'profession_admin'].includes(permissionState.context.role_type)
  && (!permissionState.context.module_access || hasPermission('config:user')));
const canSendMessages = computed(() => ['super_admin', 'school_admin'].includes(currentRoleType.value));
const canUnbindUserWechat = computed(() => ['super_admin', 'school_admin'].includes(currentRoleType.value));
const wechatBindingRoles = ['teacher', 'student', 'super_admin', 'school_admin', 'college_admin', 'profession_admin'];
const profileQuietAllDay = computed({
  get: () => profileState.form.wechat_quiet.start === '00:00' && profileState.form.wechat_quiet.end === '24:00',
  set: (value) => {
    profileState.form.wechat_quiet = value
      ? { start: '00:00', end: '24:00' }
      : { start: '08:00', end: '22:00' };
  },
});
const profileWechatBindingText = computed(() => {
  if (!wechatBindingRoles.includes(currentRoleType.value)) return '当前角色无需绑定';
  return wechatStatus.value?.bound ? '已绑定企业微信' : '未绑定企业微信';
});

function openAccountImport(mode) {
  if (!canManageAccounts.value) return;
  accountImportState.mode = mode;
  accountImportState.visible = true;
}

function refreshImportedAccounts() {
  if (canManageAccounts.value) loadUserAccounts(userAdminState.pagination.page || 1);
}

watch(accountImportSessionKey, () => { accountImportState.visible = false; });
const canManageMessageTemplates = computed(() => ['super_admin', 'school_admin'].includes(currentRoleType.value) || hasPermission('template:manage'));
const canConfigureSmsTemplates = computed(() => isSchoolConfigRole() && canManageConfig.value);
const canViewMessageTemplates = computed(() => ['super_admin', 'school_admin'].includes(currentRoleType.value) || hasPermission('template:view') || hasPermission('template:manage'));
const hasMessageTemplateFilters = computed(() => messageState.templateFilters.type !== 'all'
  || !['all', 'enabled'].includes(messageState.templateFilters.status)
  || Boolean(String(messageState.templateFilters.keyword || '').trim()));
const messageTemplateEmptyTitle = computed(() => (
  hasMessageTemplateFilters.value ? '当前筛选无流程模板' : '暂无启用流程审核待办/消息模板'
));
const messageTemplateEmptyText = computed(() => {
  if (hasMessageTemplateFilters.value) {
    return '请调整类型、状态或关键词后重新查询。';
  }

  return canManageMessageTemplates.value
    ? '默认流程模板会自动写入学校业务库；学生提交、老师审核、通过后修改都会按启用模板发送待办和消息。'
    : '未读取到默认流程模板，请联系管理员同步。';
});
const canManageInternship = computed(() => hasPermission('internship:manage'));
const canManageInternshipArchive = computed(() => hasPermission('internship:archive'));
const canConfigureInternshipArchive = computed(() => (
  canManageInternshipArchive.value
  && ['super_admin', 'school_admin'].includes(currentRoleType.value)
));
const canSaveInternshipScore = computed(() => hasPermission('internship:score') || canManageInternship.value);
const canManageInternshipPlan = computed(() => hasPermission('internship:plan') && isAdminRole.value);
const canApproveInternship = computed(() => hasPermission('internship:approve') && !isStudentRole.value);
const canReviewArrangement = computed(() => (
  isAdminRole.value && (canManageInternship.value || canApproveInternship.value)
));
const canManagePractice = () => hasPermission('practice:manage') && !isStudentRole.value;
const canApprovePractice = () => hasPermission('practice:approve') && !isStudentRole.value;
const canManagePracticePeriods = computed(() => hasPermission('practice:period:manage'));
const statReports = [
  { key: 'overview', name: '实习总览', description: '实习任务、任务绑定和过程材料汇总。', icon: ChartColumn },
  { key: 'department', name: '学院统计', description: '按学院统计学生参与、审核进度和成绩分布。', icon: Building2 },
  { key: 'profession', name: '专业统计', description: '按专业统计实习覆盖、提交进度和材料归档。', icon: GraduationCap },
  { key: 'teacher', name: '任务老师统计', description: '按任务老师统计学生数量和评阅进度。', icon: UsersRound },
  { key: 'student', name: '学生过程统计', description: '查看学生申请、签到、日志、报告、成绩的过程状态。', icon: UserRound },
  { key: 'archive', name: '归档材料统计', description: '统计保险、安全承诺和报告归档材料完整性。', icon: FolderOpen },
  { key: 'practice_score_sheet', name: '实验实训成绩记载表', description: '按开课任务查看原项目成绩。2026 版教学班记载表请到「实验实训 → 成绩管理」查看和导出。', icon: Table2 },
];
const visibleStatReports = computed(() => {
  const scopes = permissionState.context.module_scopes;
  if (!permissionState.context.module_access) return statReports;
  return statReports.filter(report => report.key === 'practice_score_sheet'
    ? (scopes?.statPractice?.length ?? hasPermission('practice:view'))
    : (scopes?.statInternship?.length ?? hasPermission('internship:view')));
});
const currentStatReport = computed(() => visibleStatReports.value.find(item => item.key === statState.report) || visibleStatReports.value[0] || statReports[0]);
const statCardIcons = [UserRound, ClipboardList, CheckCircle2, UsersRound, GraduationCap, MapPin];
const scoreSheetAttendanceIndexes = Array.from({ length: 16 }, (_, index) => index + 1);
const scoreSheetProjectIndexes = Array.from({ length: 12 }, (_, index) => index + 1);
const allVisibleScoreRowsSelected = computed(() => {
  const ids = statState.rows.map(row => Number(row.student_id)).filter(Boolean);
  return ids.length > 0 && ids.every(id => statState.selectedStudentIds.includes(id));
});
const guideModuleOptions = computed(() => modules.filter(item => item.id !== 'practiceScreen').map(item => ({
  label: moduleDisplayName(item),
  value: item.id,
})));
const statCards = computed(() => {
  const cards = statState.cards.length ? statState.cards : [
    { name: '实习任务', value: internshipState.overview.arrangements || 0, desc: '可见数据内任务数量' },
    { name: '任务绑定', value: internshipState.overview.active_pairs || 0, desc: '有效任务级师生绑定' },
    { name: '待评日志', value: internshipState.overview.journals_waiting || 0, desc: '待评阅实习日志' },
    { name: '实习方式申请', value: internshipState.overview.applications_waiting || 0, desc: '集中、分散、自主实习待审申请' },
  ];
  return cards.map((item, index) => ({
    ...item,
    icon: statCardIcons[index % statCardIcons.length],
  }));
});
const currentStatColumns = computed(() => statState.columns || []);
const courseScoreSheetMetaItems = computed(() => {
  const meta = statState.sheet_meta || {};
  return [
    { key: 'course_number', label: '选课课号', value: meta.course_number },
    { key: 'course_name', label: '名称', value: meta.course_name },
    { key: 'teacher_name', label: '教师姓名', value: meta.teacher_name },
    { key: 'teacher_unit', label: '教师单位', value: meta.teacher_unit },
    { key: 'class_time', label: '上课时间', value: meta.class_time },
    { key: 'location', label: '地点', value: meta.location },
  ];
});
const messageGroups = computed(() => groupMessagesByDay(messageState.items));
const messageUnreadCount = computed(() => Number(messageState.summary.unread || 0));
const osMessageLabel = computed(() => messageUnreadCount.value ? `消息中心，${messageUnreadCount.value} 条未读` : '消息中心');
const enabledMessageTemplates = computed(() => messageState.templates.filter(item => item.status === 'enabled'));
const messageSendScopeHint = computed(() => {
  const form = messageState.sendDialog.form;
  if (form.send_scope === 'all') {
    return '发送给当前学校所有启用账号';
  }
  if (form.send_scope === 'role') {
    const roleName = messageTargetRoleOptions.find(item => item.value === form.role_type)?.label;
    return roleName ? `发送给所有${roleName}` : '请选择接收角色';
  }
  return '从下方列表选择一个或多个收件人';
});
const selectedWechatMenu = computed(() => {
  const main = wechatProxy.menu[wechatProxy.selectedMenuIndex];
  if (!main) {
    return null;
  }
  if (wechatProxy.selectedSubMenuIndex >= 0) {
    return (main.children || [])[wechatProxy.selectedSubMenuIndex] || null;
  }
  return main;
});
const visibleInternshipSidebarItems = computed(() => internshipSidebarItems
  .filter(internshipSidebarItemVisible)
  .map((item) => ({
    ...item,
    name: internshipRolePanelName(item.key),
  })));
const internshipRequestTabs = computed(() => [
  { label: '实习方式申请', value: 'applications' },
  { label: '延期申请', value: 'delays' },
]);
const activeInternshipRequestTab = computed(() => (
  internshipRequestTabs.value.some(item => item.value === internshipState.requestTab)
    ? internshipState.requestTab
    : internshipRequestTabs.value[0].value
));
const parentMenuTreeOptions = computed(() => [
  {
    id: 0,
    name: '顶级',
    children: selectableParentMenus(adminState.menus),
  },
]);
const nativeProfileMenu = ref(null);
const webProfileMenu = ref(null);
const operatorName = computed(() => profileState.form.name?.trim() || permissionState.context.user_name || (permissionState.context.user_id ? `用户 ${permissionState.context.user_id}` : '未登录'));
const switchableLoginAccounts = computed(() => {
  const currentAccountId = Number(permissionState.context.account_id || 0);
  return (switchAccountState.items || []).filter((account) => {
    const accountId = Number(account?.id || 0);
    const hasRole = Boolean(account?.role_id || account?.role_type || account?.role_name);
    return accountId > 0 && accountId !== currentAccountId && !account?.is_current && account?.status !== 'disabled' && hasRole;
  });
});
const schoolDataText = computed(() => {
  if (!isLoggedIn.value) {
    return '未登录';
  }
  return permissionState.context.school_name || permissionState.context.school?.school_name || '成都锦城学院';
});
const roleText = computed(() => permissionState.context.role_name || roleTypeNames[permissionState.context.role_type] || permissionState.context.role_type || permissionState.context.role_id || '-');
const loginSchoolName = computed(() => loginPageState.school_name || '成都锦城学院');
const registerRoleOptions = computed(() => registerState.roles.length
  ? registerState.roles
  : [
      { role_type: 'student', name: '学生' },
      { role_type: 'teacher', name: '教师' },
    ]);
const editingOwnAccount = computed(() => !userAdminState.roleEditable);
const editingRoles = computed(() => manageableUserRoles().filter(role => userAdminState.editing.role_ids.includes(Number(role.id))));
const editingProfiles = computed(() => {
  const groups = new Map();
  for (const role of editingRoles.value) {
    if (!isScopedRole(role) && !['student', 'teacher', 'enterprise'].includes(role.role_type)) continue;
    const key = ['student', 'teacher'].includes(role.role_type) ? role.role_type : role.id;
    if (!groups.has(key)) groups.set(key, { role, profile: userAdminState.editing.role_profiles[role.id], roles: [] });
    groups.get(key).roles.push(role);
  }
  return [...groups.values()];
});
const loginPageStyle = computed(() => loginPageState.login_background_url ? {
  background: `linear-gradient(rgba(15,23,42,.18), rgba(15,23,42,.18)), url("${safeCssUrl(loginPageState.login_background_url)}") center / cover no-repeat`,
} : {});
const selectedWallpaper = computed(() => wallpaperPresets.find(item => item.key === profileState.form.wallpaper) || wallpaperPresets[0]);
const customDesktopWallpaper = computed(() => Boolean(profileState.form.wallpaper_url || localTheme.current.value.wallpaper_id || selectedWallpaper.value.key !== 'default'));
const desktopStyle = computed(() => ({
  background: profileState.form.wallpaper_url
    ? `linear-gradient(135deg, rgba(30, 42, 54, .20), rgba(30, 42, 54, .08)), url("${safeCssUrl(profileState.form.wallpaper_url)}") center / cover no-repeat`
    : selectedWallpaper.value.key === 'default' && (isCampusOs.value
      || (localTheme.look.personalAllowed.value && localTheme.look.effective.value !== 'classic')) ? undefined : selectedWallpaper.value.background,
  ...localTheme.styles.value,
  ...(customDesktopWallpaper.value ? { '--desktop-label-color': localTheme.current.value.text } : {}),
}));
const avatarStyle = computed(() => (profileState.form.avatar ? {
  backgroundImage: `url("${safeCssUrl(profileState.form.avatar)}")`,
} : {}));
const topAvatarStyle = computed(() => (profileState.form.avatar ? {
  backgroundImage: `url("${safeCssUrl(profileState.form.avatar)}")`,
} : {}));
const profileAlertType = computed(() => (profileState.saved ? 'success' : 'warning'));
const userDetailTitle = computed(() => ({ logs: '操作日志', wechat: '企业微信绑定', bindings: '账号绑定信息' })[userAdminState.detailMode] || '用户详情');
const reviewReasonLength = computed(() => textLength(internshipState.dialog.reason));
const internshipTimelineCycles = computed(() => internshipState.dialog.cycles || []);

function resolveMenuIcon(iconName) {
  if (!iconName) {
    return LayoutGrid;
  }
  if (typeof iconName !== 'string') {
    return iconName;
  }
  return iconRegistry[iconName.trim()] || LayoutGrid;
}

function isModuleCollection(moduleId) {
  return Boolean(modules.find(module => module.id === moduleId)?.collection);
}

function collectionModuleItems(moduleId) {
  const collection = modules.find(module => module.id === moduleId && module.collection);
  if (!collection) {
    return [];
  }
  const available = new Map(allLaunchableModules.value.map(module => [module.id, module]));
  return collection.childIds
    .map((id) => {
      const item = available.get(id);
      return item && collection.childNames?.[id] ? { ...item, name: collection.childNames[id] } : item;
    })
    .filter(Boolean);
}

function canShowModule(module) {
  if (module.id === 'practiceScreen') return canViewPracticeScreen.value;
  const key = ['baseVisits', 'baseVisitRecords'].includes(module.id) ? 'companyManage' : module.directory ? 'eduData' : module.id;
  const access = permissionState.context.module_access?.[key];
  if (access && !access.length) return false;
  if (module.directory) return isAdminRole.value && (module.directory === 'student' || !schoolDemo.selection) && hasPermission('edu:data:view', 'eduData');
  if (module.id === 'stat' && !visibleStatReports.value.length) return false;
  if (module.id === 'directiveFiles') return canManageDirectives.value;
  if (module.id === 'iamConfig') return hasPermission('iam:manage') && ['super_admin', 'school_admin'].includes(currentRoleType.value);
  if (module.id === 'workflow') return canManageWorkflows.value;
  if (module.id === 'educationSync' || module.classResource) return hasPermission('edu:sync:manage') && ['super_admin', 'school_admin'].includes(currentRoleType.value);
  if (module.id === 'teachingPlanCenter') return hasPermission('teaching_plan:view') && ['super_admin', 'school_admin', 'college_admin'].includes(currentRoleType.value);
  if (module.source === 'menu') {
    return isLoggedIn.value && module.menu?.visible !== 'false';
  }
  if (module.collection) {
    return isLoggedIn.value && (!module.adminOnly || isAdminRole.value);
  }
  if (module.id === 'profile') {
    return isLoggedIn.value;
  }
  if (['pluginCenter', 'favorite', 'notebook', 'releaseNotes', 'exportTask'].includes(module.id)) {
    return isLoggedIn.value;
  }
  if (module.id === 'config') {
    return configSidebarItemsForCurrentRole().length > 0;
  }
  if (module.id === 'userManage') {
    return canViewUserAdmin.value;
  }
  if (['companyManage', 'baseVisits', 'baseVisitRecords'].includes(module.id)) {
    return canViewBases.value;
  }
  if (module.id === 'expenseManage') {
    return hasPermission('expense:view') || hasPermission('expense:budget:view');
  }
  if (schoolConfigModuleIds.has(module.id)) {
    return canShowSchoolConfigModule(module);
  }
  if (!hasPermission(module.viewPermission)) {
    return false;
  }
  if (module.adminOnly) {
    return ['super_admin', 'school_admin'].includes(currentRoleType.value);
  }
  if (module.id === 'practice') {
    return ['student', 'teacher', 'super_admin', 'school_admin', 'college_admin', 'profession_admin'].includes(currentRoleType.value);
  }
  if (module.id === 'internship') {
    return ['student', 'teacher', 'super_admin', 'school_admin', 'college_admin', 'profession_admin'].includes(currentRoleType.value);
  }
  return true;
}

function canShowSchoolConfigModule(module) {
  if (!isSchoolConfigRole()) {
    return false;
  }
  if (module.id === 'dataManage') {
    return hasPermission('config:view') || hasPermission('config:manage');
  }
  return !module.viewPermission || hasPermission(module.viewPermission);
}

function isSchoolConfigRole() {
  return isSchoolWideAdminRole(currentRoleType.value);
}

function canAccessConfigSidebarItem(item) {
  if (item.schoolConfig && !isSchoolConfigRole()) {
    return false;
  }
  return !item.permission || hasPermission(item.permission);
}

function configSidebarItemsForCurrentRole() {
  return configSidebarDefinitions.filter(canAccessConfigSidebarItem);
}

const internshipOverviewCards = computed(() => [
  { name: '实习任务', value: internshipState.overview.arrangements || 0, theme: 'primary', icon: CalendarCheck },
  { name: '任务绑定', value: internshipState.overview.active_pairs || 0, theme: 'green', icon: UsersRound },
  { name: '待评日志', value: internshipState.overview.journals_waiting || 0, theme: 'teal', icon: FileClock },
  { name: '待评报告', value: internshipState.overview.reports_waiting || 0, theme: 'primary', icon: FileText },
  { name: '今日签到', value: internshipState.overview.today_sign_ins || 0, theme: 'green', icon: MapPin },
  { name: '实习方式申请', value: internshipState.overview.applications_waiting || 0, theme: 'amber', icon: ClipboardList },
]);
const internshipOverviewTabs = computed(() => {
  const tabs = [
  ];
  if (isStudentRole.value) {
    tabs.push(
      {
        key: 'arrangements',
        name: '我的任务',
        count: studentPanelList('arrangements').pagination.total || 0,
      },
      {
        key: 'applications',
        name: '实习方式申请',
        count: studentPanelList('applications').pagination.total || 0,
      },
    );
    return tabs;
  }
  tabs.push({ key: 'metrics', name: '数据概览', count: `${internshipOverviewCards.value.length} 项` });
  tabs.push(
    {
      key: 'arrangements',
      name: '近期任务',
      count: internshipState.lists.arrangements.pagination.total || 0,
    },
    {
      key: 'applications',
      name: '实习方式申请',
      count: internshipState.overview.applications_waiting || 0,
    },
  );
  return tabs;
});
const activeOverviewTab = computed(() => {
  const keys = new Set(internshipOverviewTabs.value.map(item => item.key));
  return keys.has(internshipState.overviewTab) ? internshipState.overviewTab : internshipOverviewTabs.value[0]?.key || 'metrics';
});

/** 返回实习大纲或指导书的列表配置 */
function syllabusGuideListConfig(listKey, filename) {
  return {
    listKey,
    filename,
    filters: internshipListFilters(listKey, ['grade_id', 'dep_id', 'profession_id', 'arrangement_id', 'status', 'keyword']),
    columns: [
      { prop: 'title', label: '标题', minWidth: 180 },
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'arrangement_title', label: '实习任务', minWidth: 190 },
      { prop: 'dep_name', label: '学院', minWidth: 130 },
      { prop: 'profession_name', label: '专业', minWidth: 130 },
      { prop: 'creator_name', label: '录入人', width: 110 },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
      { prop: 'created_at', label: '创建时间', width: 168 },
      { prop: 'content', label: '内容摘要', minWidth: 240, formatter: row => contentSummary(row.content) },
    ],
  };
}

function baseProfileColumns(application) {
  const options = internshipState.options;
  const defaults = application
    ? ['declaration_year', 'base_level', 'planned_content']
    : ['base_category', 'base_level', 'declaration_year', 'company_name', 'profession_text', 'manager_name', 'manager_phone'];
  const aliases = { profession_text: 'profession_names', expected_student_visits: 'annual_student_count' };
  const fields = Object.entries(options.base_profile_fields)
    .filter(([key]) => !['dep_id', 'base_name', 'base_state'].includes(key))
    .map(([key, [label, type]]) => ({
      key, label, filterType: ['money', 'count'].includes(type) ? 'number' : '', minWidth: type === 'multiline' || key === 'company_name' ? 196 : 128, defaultVisible: defaults.includes(key),
      formatter: row => {
        const profile = application ? row.profile_json : row.profile;
        if (profile && Object.hasOwn(profile, key)) return key === 'visit_participants' ? profileValue(profile[key]) : profile[key] ?? '—';
        if (!application) return row[aliases[key] || key] ?? '—';
        if (key === 'base_level') return baseFlowDetailText(row);
        return key === 'planned_content' ? contentSummary(row.content) : '—';
      },
    }));
  const sources = Object.entries(options.base_profile_sources).map(([key, label]) => ({
    key, label, minWidth: 154, defaultVisible: false,
    formatter: row => profileValue((application ? row.profile_json?.source : row.source)?.[key]),
  }));
  return [...fields, ...sources];
}

function baseReceptionColumns(listKey) {
  const years = internshipState.lists[listKey].items.flatMap(row => Object.keys(row.reception_stats || {}));
  if (listKey === 'baseFlows') years.push(String(new Date().getFullYear()));
  return receptionYears(years).reverse().map(year => ({
    key: 'reception_' + year, label: year + '年接纳人数', minWidth: 146, defaultVisible: listKey === 'baseFlows',
    formatter: row => {
      const stat = row.reception_stats?.[year];
      return stat?.student_count ?? '—';
    },
  }));
}

function baseListConfig(listKey) {
  const statistics = listKey === 'baseFlows';
  return {
    listKey,
    filename: statistics ? '基地统计' : '基地列表',
    filters: internshipListFilters(listKey, [
      'dep_id', 'profession_id', 'base_type', 'status', 'base_category',
      'base_level', 'is_project_approved', 'company_id', 'declaration_year', 'keyword',
    ]),
    columns: [
      { prop: 'name', label: '基地名称', minWidth: 210, formatter: row => row.name || '未命名基地 #' + row.id },
      { prop: 'dep_name', label: '依托学院', minWidth: 130 },
      ...baseReceptionColumns(listKey),
      { prop: 'base_state', label: '基地状态', width: 100 },
      { prop: 'base_type', label: '基地性质', minWidth: 110, defaultVisible: false,
        formatter: row => ({ long_term: '长期基地', temporary: '临时基地' })[row.base_type] || row.base_type || '—' },
      { prop: 'status', label: '启用状态', width: 104, tooltip: false, formatter: row => row.status === 'enabled' ? '启用' : '停用' },
      ...baseProfileColumns(false),
      { prop: 'is_project_approved', label: '是否立项', width: 100, formatter: row => row.is_project_approved ? '是' : '否' },
      { prop: 'created_at', label: '创建时间', width: 168 },
      { prop: 'reception_source', label: '接纳人数来源', minWidth: 240, defaultVisible: statistics },
    ],
  };
}

const internshipListConfigs = reactive({
  baseCatalog: computed(() => baseListConfig('baseCatalog')),
  baseFlows: computed(() => baseListConfig('baseFlows')),
  baseApplications: computed(() => baseManagementFlowConfig('baseApplications', 'application', '基地申报')),
  baseUsage: computed(() => baseManagementFlowConfig('baseUsage', 'usage', isTeacherRole.value ? '运行记录' : '基地审批')),
  arrangements: computed(() => ({
    listKey: 'arrangements',
    filename: '实习任务',
    filters: internshipListFilters('arrangements', ['grade_id', 'dep_id', 'profession_id', 'plan_id', 'type', 'organize_mode', 'status', 'keyword']),
    columns: [
      { prop: 'title', label: '实习任务', minWidth: 180 },
      { key: 'plan', label: '课程计划', minWidth: 180, formatter: row => row.course_name || row.course_code || '-' },
      { prop: 'teacher_name', label: '负责老师', width: 120 },
      { prop: 'task_no', label: '任务编号', width: 140 },
      { prop: 'batch_no', label: '批次', width: 100 },
      // 暂时隐藏学期列，后续需要时恢复。
      // { prop: 'semester', label: '学期', width: 130 },
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'class_names', label: '绑定班级', minWidth: 180 },
      { key: 'type', label: '类型', width: 130, formatter: row => arrangementTypeText(row.type) },
      { key: 'mode', label: '组织方式', width: 100, formatter: row => organizeModeText(row.organize_mode) },
      { prop: 'credit', label: '学分', width: 80 },
      { prop: 'student_count', label: '人数', width: 80 },
      { prop: 'task_binding_count', label: '绑定人数', width: 90 },
      { prop: 'task_score_progress_text', label: '任务评分', width: 100 },
      { key: 'date', label: '时间', minWidth: 170, formatter: row => `${row.start_date || '-'} 至 ${row.end_date || '-'}` },
      { key: 'scope', label: '范围', minWidth: 190, formatter: row => arrangementScopeText(row) },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
    ],
  })),
  arrangementChanges: computed(() => ({
    listKey: 'arrangementChanges',
    filename: '任务变更',
    filters: internshipListFilters('arrangementChanges', ['grade_id', 'dep_id', 'profession_id', 'arrangement_id', 'status', 'keyword']),
    columns: [
      { prop: 'arrangement_title', label: '原任务', minWidth: 190 },
      { prop: 'course_name', label: '课程计划', minWidth: 170 },
      { prop: 'teacher_name', label: '原负责老师', width: 120 },
      { prop: 'task_no', label: '任务编号', width: 140 },
      { key: 'change_title', label: '拟变更任务', minWidth: 190, formatter: row => row.payload?.title || '-' },
      { key: 'change_date', label: '拟变更时间', minWidth: 170, formatter: row => `${row.payload?.start_date || '-'} 至 ${row.payload?.end_date || '-'}` },
      { key: 'new_arrangement_title', label: '生效任务', minWidth: 190, formatter: row => row.new_arrangement_title || '-' },
      { prop: 'new_task_no', label: '新任务编号', width: 140 },
      { prop: 'new_teacher_name', label: '新负责老师', width: 120 },
      { prop: 'reason', label: '变更原因', minWidth: 220 },
      { prop: 'submitter_name', label: '提交人', width: 110 },
      { prop: 'submitted_at', label: '提交时间', width: 168 },
      { prop: 'reviewer_name', label: '审核人', width: 110 },
      { prop: 'review_opinion', label: '审核意见', minWidth: 180 },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
    ],
  })),
  applications: computed(() => ({
    listKey: 'applications',
    filename: '实习方式申请',
    filters: internshipListFilters('applications', ['grade_id', 'dep_id', 'profession_id', 'class_id', 'status', 'keyword']),
    columns: [
      { prop: 'student_name', label: '学生', width: 110 },
      { prop: 'student_num', label: '学号', width: 130 },
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'arrangement_title', label: '实习任务', minWidth: 190 },
      { prop: 'dep_name', label: '学院', minWidth: 130 },
      { prop: 'profession_name', label: '专业', minWidth: 130 },
      { prop: 'status', label: '申请状态', width: 100, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
      { key: 'teacher_status', label: '教师审核', width: 100, formatter: row => statusText(row.teacher_status) },
      { key: 'admin_status', label: '管理审核', width: 100, formatter: row => statusText(row.admin_status) },
      { prop: 'created_at', label: '提交时间', width: 168 },
    ],
  })),
  plans: computed(() => ({
    listKey: 'plans',
    filename: '计划表',
    filters: internshipPlanFilters(),
    columns: [
      { prop: 'course_name', label: '课程名称', minWidth: 180 },
      { prop: 'course_code', label: '课程代码', width: 130 },
      { prop: 'category_name', label: '实习类别', width: 110 },
      // 暂时隐藏学期列，后续需要时恢复。
      // { prop: 'semester', label: '学期', width: 130 },
      { key: 'scope_name', label: '归属范围', width: 150, formatter: row => `${planScopeLabel(row)}：${planScopeName(row) || '-'}` },
      { prop: 'dep_name', label: '学院', minWidth: 150 },
      { prop: 'profession_name', label: '专业', minWidth: 150 },
      { prop: 'credit', label: '学分', width: 80 },
      { prop: 'task_count', label: '任务数', width: 80 },
      { prop: 'task_student_count', label: '绑定学生', width: 90 },
      { prop: 'task_score_progress_text', label: '任务评分', width: 100 },
      { key: 'score_rule', label: '成绩规则', width: 110, formatter: row => scoreRuleText(row.score_rule) },
      { key: 'content', label: '计划内容', minWidth: 220, formatter: row => contentSummary(planContentText(row.plan_content)) },
      { prop: 'submitter_name', label: '提交人', width: 120 },
      { key: 'approval_progress_text', label: '审核进度', width: 130, formatter: row => row.workflow?.instance_id ? `第 ${row.workflow.round} 轮 · ${statusText(row.status)}` : row.approval_progress_text },
      { key: 'current_approval_name', label: '当前节点', width: 130, formatter: row => row.workflow?.instance_id ? (row.status === 'wait' ? `配置流程第 ${row.workflow.active_position} 节点` : '本轮已结束') : row.current_approval_name },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
      { prop: 'created_at', label: '提交时间', width: 168 },
    ],
  })),
  pairs: computed(() => ({
    listKey: 'pairs',
    filename: '任务绑定',
    filters: internshipListFilters('pairs', ['grade_id', 'dep_id', 'profession_id', 'class_id', 'status', 'keyword']),
    columns: [
      { prop: 'student_name', label: '学生', width: 120 },
      { prop: 'student_num', label: '学号', width: 130 },
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'dep_name', label: '学院', minWidth: 130 },
      { prop: 'profession_name', label: '专业', minWidth: 130 },
      { prop: 'class_name', label: '班级', minWidth: 130 },
      { prop: 'arrangement_title', label: '实习任务', minWidth: 190 },
      { prop: 'task_no', label: '任务编号', width: 140 },
      { prop: 'batch_no', label: '批次', width: 100 },
      { prop: 'teacher_name', label: '负责老师', width: 120 },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
      { prop: 'created_at', label: '创建时间', width: 168 },
    ],
  })),
  signIns: computed(() => ({
    listKey: 'signIns',
    filename: '签到记录',
    filters: internshipListFilters('signIns', ['grade_id', 'dep_id', 'profession_id', 'class_id', 'arrangement_id', 'keyword']),
    columns: [
      { prop: 'student_name', label: '学生', width: 110 },
      { prop: 'student_num', label: '学号', width: 130 },
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'arrangement_title', label: '实习任务', minWidth: 180 },
      { prop: 'date', label: '日期', width: 110 },
      { prop: 'sign_time', label: '签到时间', width: 168 },
      { prop: 'location', label: '地点', minWidth: 150 },
      { key: 'sign_type', label: '方式', width: 90, formatter: row => signTypeText(row.sign_type) },
    ],
  })),
  journals: computed(() => ({
    listKey: 'journals',
    filename: '实习日志',
    filters: internshipListFilters('journals', ['grade_id', 'dep_id', 'profession_id', 'class_id', 'arrangement_id', 'status', 'keyword']),
    columns: [
      { prop: 'student_name', label: '学生', width: 110 },
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'title', label: '日志标题', minWidth: 180 },
      { prop: 'date', label: '日期', width: 110 },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
      { prop: 'content', label: '内容摘要', minWidth: 220, formatter: row => contentSummary(row.content) },
    ],
  })),
  reports: computed(() => ({
    listKey: 'reports',
    filename: '实习报告',
    filters: internshipListFilters('reports', ['grade_id', 'dep_id', 'profession_id', 'class_id', 'arrangement_id', 'status', 'keyword']),
    columns: [
      { prop: 'student_name', label: '学生', width: 110 },
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'title', label: '报告标题', minWidth: 180 },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
      { prop: 'submitted_at', label: '提交时间', width: 168 },
      { prop: 'content', label: '内容摘要', minWidth: 240, formatter: row => contentSummary(row.content) },
    ],
  })),
  delays: computed(() => ({
    listKey: 'delays',
    filename: '延期申请',
    filters: internshipListFilters('delays', ['grade_id', 'dep_id', 'profession_id', 'class_id', 'arrangement_id', 'config_key', 'status', 'keyword']),
    columns: [
      { prop: 'student_name', label: '学生', width: 110 },
      { prop: 'student_num', label: '学号', width: 130 },
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'arrangement_title', label: '实习任务', minWidth: 190 },
      { key: 'config_key', label: '延期类型', width: 110, formatter: row => delayConfigText(row.config_key) },
      { prop: 'requested_date', label: '申请延期至', width: 120 },
      { prop: 'reason', label: '原因', minWidth: 220 },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
      { prop: 'created_at', label: '申请时间', width: 168 },
    ],
  })),
  scores: computed(() => ({
    listKey: 'scores',
    filename: '实习成绩',
    filters: internshipListFilters('scores', ['grade_id', 'dep_id', 'profession_id', 'class_id', 'arrangement_id', 'keyword']),
    columns: [
      { prop: 'student_name', label: '学生', width: 110 },
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'arrangement_title', label: '实习任务', minWidth: 180 },
      { key: 'score_status', label: '评分状态', width: 90, tag: true, tagType: row => row.final_score !== null && row.final_score !== undefined ? 'success' : 'warning', formatter: row => row.final_score !== null && row.final_score !== undefined ? '已评分' : '待评分' },
      { prop: 'sign_in_score', label: '签到', width: 80 },
      { prop: 'journal_score', label: '日志', width: 80 },
      { prop: 'report_score', label: '报告', width: 80 },
      { prop: 'enterprise_score', label: '企业', width: 80 },
      { prop: 'final_score', label: '总评', width: 90 },
      { prop: 'teacher_name', label: '评分人', width: 110 },
    ],
  })),
  courseScores: computed(() => ({
    listKey: 'courseScores',
    filename: '课程成绩汇总',
    filters: internshipListFilters('courseScores', ['grade_id', 'dep_id', 'profession_id', 'class_id', 'plan_id', 'keyword']),
    columns: [
      { prop: 'student_name', label: '学生', width: 110 },
      { prop: 'student_num', label: '学号', width: 130 },
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'course_name', label: '课程计划', minWidth: 180 },
      { key: 'score_rule', label: '成绩规则', width: 110, formatter: row => scoreRuleText(row.score_rule) },
      { key: 'course_score_status', label: '汇总状态', width: 100, tag: true, tagType: row => row.course_score_status === 'complete' ? 'success' : 'warning', formatter: row => courseScoreStatusText(row.course_score_status) },
      { prop: 'task_count', label: '任务数', width: 80 },
      { prop: 'scored_task_count', label: '已评分', width: 80 },
      { key: 'course_final_score', label: '课程成绩', width: 100, formatter: row => row.course_final_score ?? '-' },
      { prop: 'task_score_text', label: '任务成绩', minWidth: 240 },
      { prop: 'manual_score_remark', label: '核定说明', minWidth: 160 },
      { key: 'manual_score_operator_name', label: '核定人', width: 110, formatter: row => row.manual_score_operator_name || row.manual_score_operator_login || '-' },
      { prop: 'manual_score_updated_at', label: '核定时间', width: 168 },
      { prop: 'class_name', label: '班级', minWidth: 130 },
    ],
  })),
  archiveMaterials: computed(() => ({
    listKey: 'archiveMaterials',
    filename: '归档材料',
    filters: internshipListFilters('archiveMaterials', ['grade_id', 'dep_id', 'profession_id', 'archive_status', 'keyword']),
    columns: [
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'dep_name', label: '学院', minWidth: 130 },
      { prop: 'profession_name', label: '专业', minWidth: 130 },
      { prop: 'course_code', label: '课程代码', width: 130 },
      { prop: 'course_name', label: '课程名称', minWidth: 190 },
      { prop: 'task_count', label: '任务数', width: 80 },
      { prop: 'student_task_count', label: '学生任务数', width: 100 },
      { prop: 'class_count', label: '班级数', width: 80 },
      { prop: 'material_progress', label: '归档进度', width: 100 },
      { prop: 'archive_status_text', label: '归档状态', width: 100 },
    ],
  })),
  insurances: computed(() => ({
    listKey: 'insurances',
    filename: '保险记录',
    filters: internshipListFilters('insurances', ['grade_id', 'dep_id', 'profession_id', 'class_id', 'arrangement_id', 'keyword']),
    columns: [
      { prop: 'student_name', label: '学生', width: 110 },
      { prop: 'student_num', label: '学号', width: 130 },
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'arrangement_title', label: '实习任务', minWidth: 180 },
      { prop: 'insurance_company', label: '保险公司', minWidth: 160 },
      { prop: 'policy_number', label: '保单号', minWidth: 150 },
      { prop: 'start_date', label: '开始', width: 110 },
      { prop: 'end_date', label: '结束', width: 110 },
    ],
  })),
  safetyLetters: computed(() => ({
    listKey: 'safetyLetters',
    filename: '安全承诺',
    filters: internshipListFilters('safetyLetters', ['grade_id', 'dep_id', 'profession_id', 'class_id', 'arrangement_id', 'keyword']),
    columns: [
      { prop: 'student_name', label: '学生', width: 110 },
      { prop: 'student_num', label: '学号', width: 130 },
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'arrangement_title', label: '实习任务', minWidth: 180 },
      { prop: 'signed_at', label: '签署时间', minWidth: 160 },
      { key: 'status', label: '状态', width: 90, formatter: row => statusText(row.status) },
    ],
  })),
  syllabuses: computed(() => syllabusGuideListConfig('syllabuses', '实习大纲')),
  guides: computed(() => syllabusGuideListConfig('guides', '实习指导书')),
  implementationSheets: computed(() => ({
    listKey: 'implementationSheets',
    filename: '实习实施',
    filters: internshipListFilters('implementationSheets', ['grade_id', 'dep_id', 'profession_id', 'plan_id', 'type', 'organize_mode', 'status', 'keyword']),
    columns: [
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'arrangement_title', label: '实习任务', minWidth: 190 },
      { prop: 'course_name', label: '课程计划', minWidth: 170 },
      { prop: 'task_no', label: '任务编号', width: 120 },
      { prop: 'dep_name', label: '学院', minWidth: 130 },
      { prop: 'profession_name', label: '专业', minWidth: 130 },
      { prop: 'teacher_name', label: '负责老师', width: 120 },
      { prop: 'total_people', label: '人数', width: 80 },
      { prop: 'total_amount', label: '经费', width: 100 },
      { key: 'date', label: '实施时间', minWidth: 180, formatter: row => dateRangeText(row.start_date, row.end_date) },
      { prop: 'location', label: '实施地点', minWidth: 150 },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
    ],
  })),
  teacherWorkReports: computed(() => ({
    listKey: 'teacherWorkReports',
    filename: '实习指导教师工作报告',
    filters: internshipListFilters('teacherWorkReports', ['grade_id', 'dep_id', 'profession_id', 'arrangement_id', 'status', 'keyword']),
    columns: [
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'arrangement_title', label: '实习任务', minWidth: 190 },
      { prop: 'teacher_name', label: '任务老师', width: 120 },
      { prop: 'guidance_count', label: '负责人数', width: 100 },
      { prop: 'summary', label: '工作总结', minWidth: 220, formatter: row => contentSummary(row.summary) },
      { prop: 'problems', label: '问题', minWidth: 180, formatter: row => contentSummary(row.problems) },
      { prop: 'suggestions', label: '建议', minWidth: 180, formatter: row => contentSummary(row.suggestions) },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
      { prop: 'created_at', label: '提交时间', width: 168 },
    ],
  })),
  inspections: computed(() => ({
    listKey: 'inspections',
    filename: '实习巡查记录',
    filters: internshipListFilters('inspections', ['grade_id', 'dep_id', 'profession_id', 'class_id', 'arrangement_id', 'result', 'keyword']),
    columns: [
      { prop: 'grade_name', label: '届次', width: 100 },
      { prop: 'arrangement_title', label: '实习任务', minWidth: 190 },
      { prop: 'student_name', label: '学生', width: 110 },
      { prop: 'student_num', label: '学号', width: 130 },
      { prop: 'dep_name', label: '学院', minWidth: 130 },
      { prop: 'profession_name', label: '专业', minWidth: 130 },
      { prop: 'inspector_name', label: '巡查人', width: 110 },
      { key: 'result', label: '结果', width: 90, formatter: row => inspectionResultText(row.result) },
      { prop: 'remark', label: '说明', minWidth: 220 },
      { prop: 'created_at', label: '记录时间', width: 168 },
    ],
  })),
});

const filterCatalog = computed(() => {
  const lists = Object.entries(internshipListConfigs).map(([key, config]) => {
    const base = ['baseCatalog', 'baseFlows', 'baseApplications', 'baseUsage'].includes(key);
    return { list: (base ? 'companyManage:' : 'internship:') + key,
      label: (base ? '基地管理 / ' : '实习管理 / ') + config.filename,
      columns: config.columns, filters: config.filters, profile: base && key !== 'baseUsage' };
  });
  const practice = [...practiceSidebarItems().slice(1), { key: 'gradeRules', name: '成绩方案' }, { key: 'courseScores', name: '课程汇总' }];
  for (const { key, name } of practice) {
    const config = practiceListConfig('practice', key);
    lists.push({ list: 'practice:' + key, label: '实验实训 / ' + name, columns: config.columns, filters: config.filters });
  }
  lists.push({ list: 'userManage:users', label: '用户管理', columns: userListColumns, filters: userListFilters.value });
  return lists;
});

function internshipRolePanelName(key) {
  if (!isStudentRole.value) {
    return internshipSidebarItems.find(item => item.key === key)?.name || '实习管理';
  }

  const names = {
    overview: '总览',
    arrangements: '我的任务',
    requests: '申请管理',
    applications: '实习方式申请',
    pairs: '任务老师',
    signIns: '我的签到',
    journals: '我的日志',
    reports: '我的报告',
    studentChanges: '资料变更',
    delays: '延期申请',
    scores: '我的成绩',
    courseScores: '课程成绩',
    documents: '我的材料',
  };
  return names[key] || internshipSidebarItems.find(item => item.key === key)?.name || '实习管理';
}

function internshipSidebarItemVisible(item) {
  if (['baseApplications', 'baseCatalog'].includes(item.key)) return isTeacherRole.value && internshipState.options.has_managed_bases;
  if (item.permission && !hasPermission(item.permission)) {
    return false;
  }
  if (item.adminOnly && !isAdminRole.value) {
    return false;
  }
  if (!isStudentRole.value) {
    return !item.studentOnly;
  }
  return ['overview', 'arrangements', 'requests', 'signIns', 'journals', 'reports', 'studentChanges', 'insurances', 'scores', 'courseScores', 'documents'].includes(item.key);
}

function isInternshipReadOnlyListPanel(panel) {
  return ['teacherWorkReports', 'inspections'].includes(panel);
}

/** 判断是否为实习大纲或指导书列表 */
function isSyllabusGuidePanel(panel) {
  return syllabusGuidePanels.includes(panel);
}

/** 返回材料列表对应的文档类型 */
function syllabusGuideDocumentType(panel) {
  return panel === 'guides' ? 'guide' : 'syllabus';
}

/** 返回材料类型名称 */
function syllabusGuideTypeName(documentType) {
  return documentType === 'guide' ? '实习指导书' : '实习大纲';
}

/** 返回材料列表名称 */
function syllabusGuidePanelName(panel) {
  return syllabusGuideTypeName(syllabusGuideDocumentType(panel));
}

function hasInternshipContentDetail(panel) {
  return [...syllabusGuidePanels, 'teacherWorkReports', 'inspections'].includes(panel);
}

function openInternshipContentDetail(panel, row) {
  if (panel === 'baseApplications') return openBaseDialog(row, 'application');
  const definitions = {
    baseUsage: {
      title: row.title || (isTeacherRole.value ? '运行记录' : '基地审批'),
      entity: 'base_usage',
      facts: [
        { label: '实习基地', value: row.base_name },
        { label: '状态', value: statusText(row.status) },
        ...(row.base_department === row.dep_name
          ? [{ label: '所属及使用学院', value: row.dep_name }]
          : [{ label: '基地所属学院', value: row.base_department }, { label: '本次使用学院', value: row.dep_name }]),
        { label: '使用类型', value: baseFlowDetailText(row) },
        { label: '提交人', value: row.submitter_name },
        { label: '创建时间', value: row.created_at },
      ],
      fields: row.content ? [{ label: '使用内容', value: row.content, rich: true }] : [],
    },
    journals: {
      title: row.title || '实习日志',
      fields: [
        { label: '学生', value: row.student_name },
        { label: '实习任务', value: row.arrangement_title },
        { label: '日期', value: row.date },
        { label: '日志内容', value: row.content, rich: true },
        { label: '附件', value: row.attachment_ids || row.file_ids },
      ],
    },
    reports: {
      title: row.title || '实习报告',
      fields: [
        { label: '学生', value: row.student_name },
        { label: '实习任务', value: row.arrangement_title },
        { label: '提交时间', value: row.submitted_at || row.created_at },
        { label: '报告内容', value: row.content, rich: true },
        { label: '附件', value: row.attachment_ids || row.file_ids },
      ],
    },
    teacherWorkReports: {
      title: `${row.teacher_name || '指导教师'}工作报告`,
      fields: [
        { label: '实习任务', value: row.arrangement_title },
        { label: '负责人数', value: row.guidance_count },
        { label: '工作总结', value: row.summary, rich: true },
        { label: '存在问题', value: row.problems, rich: true },
        { label: '改进建议', value: row.suggestions, rich: true },
        { label: '附件', value: row.attachment_ids || row.file_ids },
      ],
    },
    inspections: {
      title: '实习巡查记录',
      fields: [
        { label: '实习任务', value: row.arrangement_title },
        { label: '巡查人', value: row.inspector_name },
        { label: '巡查结果', value: inspectionResultText(row.result) },
        { label: '巡查说明', value: row.remark, rich: true },
      ],
    },
  };
  const definition = isSyllabusGuidePanel(panel)
    ? {
        title: row.title || syllabusGuidePanelName(panel),
        fields: [
          { label: '材料类型', value: syllabusGuidePanelName(panel) },
          { label: '实习任务', value: row.arrangement_title },
          { label: '所属学院', value: row.dep_name },
          { label: '适用专业', value: row.profession_name },
          { label: '录入人', value: row.creator_name },
          { label: `${syllabusGuidePanelName(panel)}内容`, value: row.content, rich: true },
          {
            label: '附件',
            file: true,
            value: row.file_id ? {
              id: row.file_id,
              name: row.download_name || row.file_name || `附件 #${row.file_id}`,
              url: row.file_url || '',
            } : null,
          },
        ],
      }
    : definitions[panel];
  if (!definition) {
    return;
  }
  internshipState.message = '';
  internshipState.dialog = { ...emptyOperationDialog(), type: 'contentDetail', ...definition, row };
}

function isInternshipDocumentReviewEntity(entity) {
  return ['syllabus_guide', 'implementation_sheet', 'teacher_work_report', 'inspection'].includes(entity);
}

function internshipTimelineEntity(panel) {
  const map = {
    syllabuses: 'syllabus_guide',
    guides: 'syllabus_guide',
    implementationSheets: 'implementation_sheet',
    teacherWorkReports: 'teacher_work_report',
    inspections: 'inspection',
    insurances: 'insurance',
    safetyLetters: 'safety_letter',
  };
  return map[panel] || '';
}

function internshipListFilters(listKey, adminKeys) {
  if (isStudentRole.value) {
    return [];
  }
  if (isTeacherRole.value) {
    return listKey === 'arrangements' ? [] : internshipFilters(['grade_id', 'student_keyword'], internshipState.filters[listKey] || {});
  }
  const filters = internshipFilters(adminKeys, internshipState.filters[listKey] || {}, listKey);
  if (['baseCatalog', 'baseFlows'].includes(listKey)) {
    for (const filter of filters) {
      if (filter.key === 'keyword') filter.placeholder = '基地、单位、专业、负责人';
      if (filter.key === 'status') {
        filter.label = '启用状态';
        filter.options = [{ value: 'enabled', label: '启用' }, { value: 'disabled', label: '停用' }];
      }
    }
  }
  return filters;
}

function internshipPlanFilters() {
  if (isStudentRole.value) {
    return [];
  }
  const values = internshipState.filters.plans || {};
  const category = selectedInternshipCategory(values.category_id);
  const scopeKey = category?.scope_type === 'cohort'
    ? 'graduation_cohort_id'
    : (category ? 'grade_id' : null);
  const keys = isTeacherRole.value
    ? ['category_id', scopeKey, 'keyword'].filter(Boolean)
    : ['category_id', scopeKey, 'dep_id', 'profession_id', 'status', 'keyword'].filter(Boolean);
  return internshipFilters(keys, values);
}

function canSaveManualCourseScore(row) {
  return canSaveInternshipScore.value && row?.score_rule === 'manual';
}

function isStudentOwnPanel(panel) {
  return isStudentRole.value && ['arrangements', 'applications', 'signIns', 'journals', 'reports', 'delays', 'scores', 'courseScores'].includes(panel);
}

function studentPanelList(panel) {
  return internshipState.lists[panel] || emptyPagedList();
}

function studentTimelineEntity(panel) {
  const map = {
    arrangements: 'arrangement',
    applications: 'application',
    signIns: 'sign_in',
    journals: 'journal',
    reports: 'report',
    delays: 'delay',
    scores: 'score',
  };
  return map[panel] || '';
}

function studentPanelMeta(panel) {
  const metas = {
    arrangements: {
      title: '我的任务',
      description: '展示管理员已分配给当前学生的实习任务。',
      emptyText: '暂无实习任务',
    },
    applications: {
      title: '实习方式申请',
      description: '只展示当前学生本人的集中、分散或自主实习方式申请。',
      emptyText: '暂无实习方式申请',
    },
    pairs: {
      title: '任务老师',
      description: '展示当前学生每个实习任务绑定的负责老师。',
      emptyText: '暂无任务老师',
    },
    signIns: {
      title: '我的签到',
      description: '只展示当前学生本人的签到记录。',
      emptyText: '暂无签到记录',
    },
    journals: {
      title: '我的日志',
      description: '只展示当前学生本人的实习日志和评阅状态。',
      emptyText: '暂无实习日志',
    },
    reports: {
      title: '我的报告',
      description: '只展示当前学生本人的实习报告和评阅状态。',
      emptyText: '暂无实习报告',
    },
    delays: {
      title: '我的延期',
      description: '只展示当前学生本人的截止延期申请和审核状态。',
      emptyText: '暂无延期申请',
    },
    scores: {
      title: '我的成绩',
      description: '展示当前学生本人按任务记录的实习成绩。',
      emptyText: '暂无成绩记录',
    },
    courseScores: {
      title: '课程成绩',
      description: '展示当前学生本人按课程计划汇总后的最终成绩。',
      emptyText: '暂无课程成绩',
    },
    archiveMaterials: {
      title: '我的归档材料',
      description: '展示当前学生本人各项实习归档材料的完整性。',
      emptyText: '暂无归档材料',
    },
    insurances: {
      title: '保险记录',
      description: '只展示当前学生本人的保险材料。',
      emptyText: '暂无保险记录',
    },
    safetyLetters: {
      title: '安全承诺',
      description: '只展示当前学生本人的安全承诺签署记录。',
      emptyText: '暂无安全承诺记录',
    },
  };
  return metas[panel] || { title: '我的实习', description: '', emptyText: '暂无数据' };
}

function studentPanelFields(panel) {
  const fields = {
    arrangements: [
      // 暂时隐藏学期字段，后续需要时恢复。
      // { key: 'semester', label: '学期' },
      { key: 'teacher_name', label: '任务老师' },
      { key: 'task_no', label: '任务编号' },
      { key: 'batch_no', label: '批次' },
      { key: 'type', label: '类型', formatter: row => arrangementTypeText(row.type) },
      { key: 'organize_mode', label: '组织方式', formatter: row => organizeModeText(row.organize_mode) },
      { key: 'date', label: '时间', formatter: row => `${row.start_date || '-'} 至 ${row.end_date || '-'}` },
      { key: 'location', label: '地点' },
    ],
    applications: [
      { key: 'grade_name', label: '届次' },
      { key: 'arrangement_title', label: '实习任务' },
      { key: 'teacher_status', label: '教师审核', formatter: row => statusText(row.teacher_status) },
      { key: 'admin_status', label: '管理审核', formatter: row => statusText(row.admin_status) },
      { key: 'created_at', label: '提交时间' },
    ],
    pairs: [
      { key: 'grade_name', label: '届次' },
      { key: 'teacher_name', label: '任务老师' },
      { key: 'arrangement_title', label: '实习任务' },
      { key: 'created_at', label: '创建时间' },
    ],
    signIns: [
      { key: 'grade_name', label: '届次' },
      { key: 'arrangement_title', label: '实习任务' },
      { key: 'date', label: '日期' },
      { key: 'sign_time', label: '签到时间' },
      { key: 'sign_type', label: '方式', formatter: row => signTypeText(row.sign_type) },
      { key: 'location', label: '地点' },
    ],
    journals: [
      { key: 'grade_name', label: '届次' },
      { key: 'arrangement_title', label: '实习任务' },
      { key: 'date', label: '日期' },
      { key: 'content', label: '内容' },
    ],
    reports: [
      { key: 'grade_name', label: '届次' },
      { key: 'arrangement_title', label: '实习任务' },
      { key: 'submitted_at', label: '提交时间' },
      { key: 'content', label: '内容' },
    ],
    delays: [
      { key: 'grade_name', label: '届次' },
      { key: 'arrangement_title', label: '实习任务' },
      { key: 'config_key', label: '延期类型', formatter: row => delayConfigText(row.config_key) },
      { key: 'requested_date', label: '申请延期至' },
      { key: 'reason', label: '原因' },
      { key: 'created_at', label: '申请时间' },
    ],
    scores: [
      { key: 'grade_name', label: '届次' },
      { key: 'arrangement_title', label: '实习任务' },
      { key: 'sign_in_score', label: '签到' },
      { key: 'journal_score', label: '日志' },
      { key: 'report_score', label: '报告' },
      { key: 'enterprise_score', label: '企业' },
      { key: 'final_score', label: '总评' },
    ],
    courseScores: [
      { key: 'grade_name', label: '届次' },
      { key: 'course_name', label: '课程计划', formatter: row => row.course_name || row.course_code || '-' },
      { key: 'score_rule', label: '成绩规则', formatter: row => scoreRuleText(row.score_rule) },
      { key: 'course_score_status', label: '汇总状态', formatter: row => courseScoreStatusText(row.course_score_status) },
      { key: 'task_count', label: '任务数' },
      { key: 'scored_task_count', label: '已评分' },
      { key: 'course_final_score', label: '课程成绩', formatter: row => row.course_final_score ?? '-' },
      { key: 'manual_score_remark', label: '核定说明' },
      { key: 'manual_score_operator_name', label: '核定人', formatter: row => row.manual_score_operator_name || row.manual_score_operator_login || '-' },
      { key: 'task_score_text', label: '任务成绩' },
    ],
    archiveMaterials: [
      { key: 'grade_name', label: '届次' },
      { key: 'course_name', label: '课程' },
      { key: 'arrangement_title', label: '实习任务' },
      { key: 'arrangement_type_text', label: '实习类型' },
      { key: 'material_progress', label: '归档进度' },
      { key: 'missing_materials', label: '缺失材料' },
    ],
    insurances: [
      { key: 'grade_name', label: '届次' },
      { key: 'arrangement_title', label: '实习任务' },
      { key: 'insurance_company', label: '保险公司' },
      { key: 'policy_number', label: '保单号' },
      { key: 'start_date', label: '开始日期' },
      { key: 'end_date', label: '结束日期' },
    ],
    safetyLetters: [
      { key: 'grade_name', label: '届次' },
      { key: 'arrangement_title', label: '实习任务' },
      { key: 'signed_at', label: '签署时间' },
    ],
  };
  return fields[panel] || [];
}

function sidebarItems(win) {
  if (win.module.source === 'menu') {
    return [];
  }
  if (['message', 'doc', 'templateLib', 'exportTask', 'favorite', 'baseVisits', 'baseVisitRecords'].includes(win.module.id)) {
    return [];
  }
  if (win.module.id === 'companyManage') {
    return visibleBaseManagementSidebarItems.value;
  }
  if (win.module.id === 'userManage' || archiveManageModules[win.module.id] || win.module.id === 'dataManage') {
    return [];
  }
  if (win.module.id === 'file') {
    return [{ key: 'fileManage', name: '文件列表', icon: FolderOpen }];
  }
  if (win.module.id === 'internship') {
    return visibleInternshipSidebarItems.value;
  }
  if (win.module.id === 'socialPractice') {
    return socialPracticeSidebarItems.filter(item => !item.adminOnly || isAdminRole.value);
  }
  if (isPracticeModule(win.module.id)) {
    return practiceSidebarItems();
  }
  if (win.module.id === 'config') {
    return configSidebarItemsForCurrentRole();
  }
  if (win.module.id === 'stat') {
    return visibleStatReports.value;
  }

  return [];
}

/** 返回当前账号的模块侧栏缓存键 */
function moduleSidebarStorageKey(win) {
  const revision = win.module.id === 'companyManage' ? ':base-menu-v3' : '';
  return `practical:pc:sidebar:${Number(permissionState.context.account_id || 0)}:${win.module.id}${revision}`;
}

/** 返回当前账号的列表字段缓存键 */
function dataListStorageKey(win, listKey) {
  return `practical:pc:columns:${Number(permissionState.context.account_id || 0)}:${win.module.id}:${listKey}`;
}

function openMessageCenter() {
  openModuleWindow(messageModule, { reuse: true, direct: true });
}

function openPendingReviews() {
  if (!pendingReviewCount.value || workspaceFrozen.value || desktopIsLocked.value || wechatBlocked.value) return;
  openMessageCenter();
  showWorkflowInbox(0, true);
}

const reviewScope = computed(() => isLoggedIn.value && !startupState.loading && !workspaceFrozen.value && !desktopIsLocked.value && !wechatBlocked.value
  ? downloadTaskScope.value : '');
let reviewCountVersion = 0;
function setPendingReviewCount(count) {
  reviewCountVersion++;
  pendingReviewCount.value = count;
}
async function loadPendingReviewCount() {
  const source = reviewScope.value;
  if (!source) return;
  const version = ++reviewCountVersion;
  try {
    const data = await request('/workflow/inbox?kind=review&count_only=1');
    if (source === reviewScope.value && version === reviewCountVersion) pendingReviewCount.value = Number(data.pagination.total);
  } catch {
    if (source === reviewScope.value && version === reviewCountVersion) pendingReviewCount.value = 0;
  }
}
watch(reviewScope, () => {
  pendingReviewCount.value = 0;
  loadPendingReviewCount();
}, { immediate: true });

function toggleMessageTaskWindow() {
  const win = openWindows.find(item => item.module.id === 'message');
  if (!win) {
    openMessageCenter();
    return;
  }
  toggleTaskWindow(win.id);
}

let messageSummaryVersion = 0;
let messageListController;
async function loadMessageSummary() {
  if (!isLoggedIn.value || wechatBlocked.value) {
    resetMessageState();
    return;
  }

  const version = ++messageSummaryVersion;
  const source = workspaceContextKey.value;
  try {
    const data = await fetchMessageSummary();
    if (version !== messageSummaryVersion || source !== workspaceContextKey.value) return;
    messageState.summary = {
      unread: Number(data.unread || 0),
      by_type: data.by_type || {},
    };
  } catch (error) {
    if (version === messageSummaryVersion && source === workspaceContextKey.value) messageState.message = error.message;
  }
}

async function refreshMessageInbox() {
  await loadMessages(1);
}

async function loadMessages(page = messageState.pagination.page || 1) {
  if (!isLoggedIn.value || wechatBlocked.value || (messageState.loading && !messageListController)) return;
  messageListController?.abort();
  const controller = new AbortController();
  messageListController = controller;
  const source = workspaceContextKey.value;
  const current = () => controller === messageListController && source === workspaceContextKey.value;
  const summaryVersion = ++messageSummaryVersion;
  messageState.loading = true;
  messageState.message = '';
  try {
    const data = await fetchMessages({
      page,
      page_size: messageState.pagination.page_size,
      type: messageState.filters.type,
      status: messageState.filters.status,
      keyword: messageState.filters.keyword,
    }, { signal: controller.signal });
    if (!current()) return;
    messageState.items = data.items || [];
    messageState.pagination = {
      page: Number(data.pagination?.page || page),
      page_size: Number(data.pagination?.page_size || messageState.pagination.page_size),
      total: Number(data.pagination?.total || 0),
    };
    if (summaryVersion === messageSummaryVersion) {
      if (data.summary) messageState.summary = data.summary;
      else await loadMessageSummary();
    }
  } catch (error) {
    if (current()) messageState.message = error.message;
  } finally {
    if (controller === messageListController) {
      messageListController = null;
      messageState.loading = false;
    }
  }
}

function resetMessageFilters() {
  messageState.filters = {
    type: 'all',
    status: 'all',
    keyword: '',
  };
  loadMessages(1);
}

function resetMessageState() {
  messageNotice.value = null;
  workflowNotificationId.value = 0;
  reviewEntry.value = 0;
  workflowInboxVisible.value = false;
  messageListController?.abort();
  messageListController = null;
  messageState.loading = false;
  messageSummaryVersion++;
  messageState.filters = { type: 'all', status: 'all', keyword: '' };
  messageState.message = '';
  messageState.items = [];
  messageState.summary = {
    unread: 0,
    by_type: {},
  };
  messageState.pagination = {
    page: 1,
    page_size: 20,
    total: 0,
  };
}

function setMessageType(type) {
  if (messageState.filters.type === type) return;
  messageState.filters.type = type;
  loadMessages(1);
}

function showWorkflowInbox(notificationId = 0, fromPending = false) {
  assistantVisible.value = false;
  workflowNotificationId.value = notificationId;
  reviewEntry.value = fromPending ? reviewEntry.value + 1 : 0;
  workflowInboxVisible.value = true;
}

function handleMessageClick(item) {
  const id = workflowNoticeId(item);
  if (!id && item.type === 'todo' && item.link_url) return openMessageLink(item);
  if (!item.is_read) markSingleMessageRead(item);
  if (id) showWorkflowInbox(id);
}

async function openMessageLink(item) {
  const source = workspaceContextKey.value;
  if (!item.is_read) await markSingleMessageRead(item);
  if (source !== workspaceContextKey.value || !isLoggedIn.value || wechatBlocked.value) return;
  const link = String(item.link_url || '').trim();
  if (!link) {
    return;
  }
  if (link.startsWith('#')) {
    window.location.hash = link;
    handleHashNavigation();
    return;
  }
  const url = resolveMessageLink(link);
  if (!url) return ElMessage.warning('关联地址无效，请通过业务菜单查找。');
  window.open(url.href, '_blank', 'noopener,noreferrer');
}

async function markSingleMessageRead(item) {
  if (!item?.target_id) {
    return;
  }

  const source = workspaceContextKey.value;
  try {
    const data = await markMessagesRead({ ids: [item.target_id] });
    if (source !== workspaceContextKey.value) return;
    messageSummaryVersion++;
    item.is_read = true;
    item.read_at = new Date().toLocaleString();
    if (data.summary) {
      messageState.summary = data.summary;
    } else {
      await loadMessageSummary();
    }
    if (messageState.filters.status === 'unread') {
      loadMessages(messageState.pagination.page);
    }
  } catch (error) {
    if (source === workspaceContextKey.value) messageState.message = error.message;
  }
}

async function markAllMessagesRead() {
  if (messageUnreadCount.value <= 0 || messageState.loading) return;
  const source = workspaceContextKey.value;
  messageState.loading = true;
  messageState.message = '';
  try {
    const data = await markMessagesRead({ all: true });
    if (source !== workspaceContextKey.value) return;
    messageSummaryVersion++;
    messageState.items = messageState.items.map(item => ({
      ...item,
      is_read: true,
      read_at: item.read_at || new Date().toLocaleString(),
    }));
    messageState.summary = data.summary || { unread: 0, by_type: {} };
    if (messageState.filters.status === 'unread') {
      messageState.items = [];
      messageState.pagination = {
        ...messageState.pagination,
        page: 1,
        total: 0,
      };
    }
  } catch (error) {
    if (source === workspaceContextKey.value) messageState.message = error.message;
  } finally {
    if (source === workspaceContextKey.value) messageState.loading = false;
  }
}

function messageTypeUnread(type) {
  if (type === 'all') {
    return messageUnreadCount.value;
  }
  return Number(messageState.summary.by_type?.[type] || 0);
}

function messageTypeText(type) {
  return messageTypeNames[type] || type || '系统通知';
}

function messageLevelText(level) {
  return messageLevelNames[level] || level || '普通';
}

function messageLevelTagType(level) {
  if (level === 'urgent') {
    return 'danger';
  }
  if (level === 'important') {
    return 'warning';
  }
  return 'info';
}

function isOwnMessage(item) {
  return Number(item?.sender_id || 0) > 0
    && Number(item.sender_id) === Number(permissionState.context.account_id || 0);
}

function messageTargetLabel(item) {
  const name = item?.name || item?.login_name || `账号${item?.id || ''}`;
  const loginName = item?.login_name && item.login_name !== name ? ` / ${item.login_name}` : '';
  const roleName = roleTypeNames[item?.role_type] || item?.role_name || item?.role_type || '未分配角色';
  const mobile = item?.mobile ? ` / ${item.mobile}` : '';
  return `${name}${loginName} / ${roleName}${mobile}`;
}

async function openMessageSendDialog() {
  if (!canSendMessages.value) {
    messageState.message = '当前角色不能发送消息';
    return;
  }
  messageState.message = '';
  messageState.sendDialog.visible = true;
  messageState.sendDialog.form = emptyMessageSendForm();
  if (!enabledMessageTemplates.value.length) {
    Object.assign(messageState.templateFilters, { type: 'all', status: 'enabled', keyword: '' });
    await loadMessageTemplates(1);
  }
  if (!messageState.targetOptions.length) {
    await loadMessageTargets();
  }
}

function handleMessageSendModeChange() {
  const form = messageState.sendDialog.form;
  if (form.send_mode === 'template' && !form.template_code && enabledMessageTemplates.value.length) {
    form.template_code = enabledMessageTemplates.value[0].code;
    handleMessageTemplateChange();
  }
}

function handleMessageTemplateChange() {
  const template = currentMessageTemplate();
  if (!template) {
    return;
  }
  formApplyMessageTemplate(messageState.sendDialog.form, template);
}

function messageChannels(form) {
  return form.type === 'todo' ? [...new Set(['internal', 'wechat', ...form.channels])] : form.channels;
}

function formApplyMessageTemplate(form, template) {
  form.type = template.type || form.type;
  form.level = template.level || form.level;
  form.link_url = '';
  const channels = Array.isArray(template.channels) ? template.channels : ['internal'];
  form.channels = ['internal', ...(channels.includes('wechat') ? ['wechat'] : [])];
  if (!form.variables_text || form.variables_text === '{}') {
    form.variables_text = JSON.stringify(messageTemplateVariableDefaults(template), null, 2);
  }
}

function currentMessageTemplate() {
  const code = messageState.sendDialog.form.template_code;
  return messageState.templates.find(item => item.code === code) || null;
}

function messageTemplateVariableText(template) {
  const variables = template?.variables || {};
  if (!variables || !Object.keys(variables).length) {
    return '无';
  }
  return Object.entries(variables)
    .map(([key, value]) => `${key}：${value}`)
    .join('；');
}

function messageTemplateVariableDefaults(template) {
  const variables = template?.variables || {};
  return Object.keys(variables).reduce((defaults, key) => {
    defaults[key] = '';
    return defaults;
  }, {});
}

function handleMessageSendScopeChange() {
  const form = messageState.sendDialog.form;
  form.account_ids = [];
  if (form.send_scope !== 'role') {
    form.role_type = '';
  }
  if (form.send_scope === 'custom' && !messageState.targetOptions.length) {
    loadMessageTargets();
  }
}

function closeMessageSendDialog() {
  if (messageState.sendDialog.sending) {
    return;
  }
  messageState.sendDialog.visible = false;
}

async function loadMessageTargets() {
  if (!canSendMessages.value || messageState.targetLoading) {
    return;
  }

  messageState.targetLoading = true;
  messageState.message = '';
  try {
    const data = await fetchMessageTargets({
      keyword: messageState.sendDialog.filters.keyword,
      role_type: messageState.sendDialog.filters.role_type,
      limit: 300,
    });
    messageState.targetOptions = data.items || [];
  } catch (error) {
    messageState.message = error.message;
  } finally {
    messageState.targetLoading = false;
  }
}

async function submitMessageSend() {
  if (messageState.sendDialog.sending) {
    return;
  }

  const form = messageState.sendDialog.form;
  let variables = {};
  try {
    variables = form.send_mode === 'template' ? parseJsonObject(form.variables_text, '模板变量 JSON') : {};
  } catch (error) {
    return;
  }
  const payload = {
    send_scope: form.send_scope,
    role_type: form.send_scope === 'role' ? String(form.role_type || '').trim() : '',
    account_ids: (form.account_ids || []).map(Number).filter(Boolean),
    include_sender: Boolean(form.include_sender),
    template_code: form.send_mode === 'template' ? String(form.template_code || '').trim() : '',
    variables,
    type: form.type,
    level: form.level,
    title: String(form.title || '').trim(),
    content: String(form.content || '').trim(),
    link_url: String(form.link_url || '').trim(),
    channels: ['internal', ...(messageChannels(form).includes('wechat') ? ['wechat'] : [])],
  };

  if (payload.send_scope === 'custom' && !payload.account_ids.length) {
    messageState.message = '请选择收件人';
    return;
  }
  if (payload.send_scope === 'role' && !payload.role_type) {
    messageState.message = '请选择接收角色';
    return;
  }
  if (form.send_mode === 'template' && !payload.template_code) {
    messageState.message = '请选择消息模板';
    return;
  }
  if (form.send_mode === 'manual' && !payload.title) {
    messageState.message = '请填写消息标题';
    return;
  }
  if (form.send_mode === 'manual' && !payload.content) {
    messageState.message = '请填写消息内容';
    return;
  }
  if (payload.send_scope === 'all' && !window.confirm('确认发送给当前学校所有启用账号？')) {
    return;
  }

  messageState.sendDialog.sending = true;
  messageState.message = '';
  try {
    const data = await sendMessage(payload);
    if (data.summary) {
      messageState.summary = data.summary;
    }
    messageState.sendDialog.visible = false;
    messageState.sendDialog.form = emptyMessageSendForm();
    await loadMessages(1);
  } catch (error) {
    messageState.message = error.message;
  } finally {
    messageState.sendDialog.sending = false;
  }
}

async function openMessageTemplateManager() {
  if (!canViewMessageTemplates.value) {
    messageState.message = '当前角色不能查看消息模板';
    return;
  }
  messageState.templateManager.visible = true;
  Object.assign(messageState.templateFilters, { type: 'all', status: 'enabled', keyword: '' });
  messageState.templatePagination.page = 1;
  if (canManageMessageTemplates.value) {
    await syncDefaultMessageTemplates(false);
  }
  await loadMessageTemplates(1);
}

function closeMessageTemplateManager() {
  if (messageState.templateLoading || messageState.templateEdit.saving) {
    return;
  }
  messageState.templateManager.visible = false;
}

async function loadMessageTemplates(page = messageState.templatePagination.page || 1) {
  if (!(canViewMessageTemplates.value || canSendMessages.value) || messageState.templateLoading) {
    return;
  }
  messageState.templateLoading = true;
  messageState.message = '';
  try {
    if (page === 1 && shouldSyncDefaultMessageTemplates()) {
      await ensureDefaultMessageTemplates();
    }
    let data = await fetchMessageTemplates({
      ...templateOrder.listSort,
      page,
      page_size: messageState.templatePagination.page_size,
      type: messageState.templateFilters.type,
      status: messageState.templateFilters.status,
      keyword: messageState.templateFilters.keyword,
    });
    const shouldAutoSync = page === 1
      && canManageMessageTemplates.value
      && (data.items || []).length === 0
      && messageState.templateFilters.type === 'all'
      && ['all', 'enabled'].includes(messageState.templateFilters.status)
      && !String(messageState.templateFilters.keyword || '').trim();
    if (shouldAutoSync) {
      await syncDefaultMessageTemplates(false);
      data = await fetchMessageTemplates({
      ...templateOrder.listSort,
        page,
        page_size: messageState.templatePagination.page_size,
        type: messageState.templateFilters.type,
        status: messageState.templateFilters.status,
        keyword: messageState.templateFilters.keyword,
      });
    }
    messageState.templates = data.items || [];
    messageState.templatePagination = {
      ...messageState.templatePagination,
      ...(data.pagination || {}),
    };
  } catch (error) {
    messageState.message = error.message;
  } finally {
    messageState.templateLoading = false;
  }
}

async function syncDefaultMessageTemplates(showMessage = true) {
  if (!canManageMessageTemplates.value || messageState.templateSyncing) {
    return;
  }
  messageState.templateSyncing = true;
  messageState.message = '';
  try {
    const data = await syncMessageTemplates();
    messageState.templateDefaultSynced = true;
    if (showMessage) {
      await loadMessageTemplates(1);
      messageState.message = `已同步默认流程模板，当前系统模板 ${data.system_total || 0} 个`;
    }
  } catch (error) {
    messageState.message = error.message;
  } finally {
    messageState.templateSyncing = false;
  }
}

async function ensureDefaultMessageTemplates() {
  if (!canManageMessageTemplates.value || messageState.templateDefaultSynced || messageState.templateSyncing) {
    return;
  }

  messageState.templateSyncing = true;
  try {
    await syncMessageTemplates();
    messageState.templateDefaultSynced = true;
  } finally {
    messageState.templateSyncing = false;
  }
}

function shouldSyncDefaultMessageTemplates() {
  return canManageMessageTemplates.value
    && !messageState.templateDefaultSynced
    && messageState.templateFilters.type === 'all'
    && ['all', 'enabled'].includes(messageState.templateFilters.status)
    && !String(messageState.templateFilters.keyword || '').trim();
}

function openMessageTemplateEdit(row = null) {
  if (!canManageMessageTemplates.value) {
    messageState.message = '当前账号不能维护消息模板';
    return;
  }
  messageState.templateEdit.form = emptyMessageTemplateForm(row || {});
  messageState.templateEdit.visible = true;
}

function closeMessageTemplateEdit() {
  if (messageState.templateEdit.saving) {
    return;
  }
  messageState.templateEdit.visible = false;
}

async function submitMessageTemplate() {
  if (messageState.templateEdit.saving) {
    return;
  }
  const form = messageState.templateEdit.form;
  let variables = {};
  try {
    variables = parseJsonObject(form.variables_text, '变量说明 JSON');
  } catch (error) {
    return;
  }
  if (!String(form.name || '').trim()) {
    messageState.message = '请填写模板名称';
    return;
  }
  if (!String(form.code || '').trim()) {
    messageState.message = '请填写模板编码';
    return;
  }
  if (!String(form.title_tpl || '').trim()) {
    messageState.message = '请填写标题模板';
    return;
  }
  if (!String(form.content_tpl || '').trim()) {
    messageState.message = '请填写内容模板';
    return;
  }

  messageState.templateEdit.saving = true;
  messageState.message = '';
  try {
    const channels = messageChannels(form);
    await saveMessageTemplate({
      id: form.id || undefined,
      name: form.name,
      code: form.code,
      title_tpl: form.title_tpl,
      content_tpl: form.content_tpl,
      type: form.type,
      level: form.level,
      description: form.description,
      variables,
      link_url_tpl: form.link_url_tpl,
      status: form.status,
      sort: Number(form.sort || 100),
      is_system: form.is_system,
      ...(!form.id || channels.length !== form.saved_channels.length || channels.some(channel => !form.saved_channels.includes(channel))
        ? { channels }
        : {}),
    });
    messageState.templateEdit.visible = false;
    await loadMessageTemplates(messageState.templatePagination.page || 1);
  } catch (error) {
    messageState.message = error.message;
  } finally {
    messageState.templateEdit.saving = false;
  }
}

async function removeMessageTemplate(row) {
  if (!row?.id || row.is_system || (!isSchoolConfigRole() && !window.confirm(`确认删除模板「${row.name || row.code}」？`))) {
    return;
  }
  messageState.templateLoading = true;
  messageState.message = '';
  try {
    await deleteMessageTemplate(row.id);
    messageState.templateLoading = false;
    await loadMessageTemplates(messageState.templatePagination.page || 1);
  } catch (error) {
    messageState.message = error.message;
  } finally {
    messageState.templateLoading = false;
  }
}

function parseJsonObject(value, label) {
  const text = String(value || '').trim();
  if (!text) {
    return {};
  }
  try {
    const data = JSON.parse(text);
    if (!data || Array.isArray(data) || typeof data !== 'object') {
      throw new Error();
    }
    return data;
  } catch (error) {
    messageState.message = `${label}格式不正确`;
    throw new Error(messageState.message);
  }
}

function dateRangeText(startDate, endDate) {
  const start = startDate || '-';
  const end = endDate || '-';
  if (start === '-' && end === '-') {
    return '-';
  }
  return `${start} 至 ${end}`;
}

function renderClock() {
  const now = new Date();
  clock.value = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function moduleSearchText(module) {
  return [
    module.id,
    module.name,
    module.scope,
    module.defaultPanel,
    moduleSearchKeywords[module.id],
  ].filter(Boolean).join(' ').toLowerCase();
}

function decorateModule(module) {
  return {
    ...module,
    name: moduleDisplayName(module),
  };
}

function moduleDisplayName(module) {
  if (module.classResource || module.directory || ['dataManage', 'companyManage', 'baseVisits', 'baseVisitRecords', 'educationSync', 'workflow', 'iamConfig'].includes(module.id)) {
    return module.name;
  }
  const item = permissionState.menus.find(menu => moduleMatchesMenu(module, menu));
  if (!item) {
    return module.name;
  }
  if (configChildModuleIds.has(module.id)) {
    return item.parent_name || item.name || module.name;
  }
  return item.root_name || item.name || module.name;
}

function moduleMatchesMenu(module, menu) {
  if (!module?.viewPermission || !menu) {
    return false;
  }
  if (module.viewPermission === 'internship:view' && menu.module_key) return menu.module_key === module.id;
  if (menu.code === module.viewPermission) {
    return true;
  }
  const path = String(menu.path || '');
  if (!path) {
    return false;
  }
  return path.split(/[/?#]/).filter(Boolean).includes(module.id);
}

function submitGlobalSearch() {
  const module = globalSearchResults.value[0];
  if (module) {
    openGlobalSearchModule(module);
  }
}

function openGlobalSearchModule(module) {
  keyword.value = '';
  if (module.id === 'message') {
    openMessageCenter();
    return;
  }
  openModule(module);
}

function openModule(module, options = {}) {
  if (wechatBlocked.value || workspaceFrozen.value || !module || !canShowModule(module)) return;
  const mode = options.skipOpenPreference || options.direct ? '' : desktopOpenPreferences.getMode(String(module.id));
  const external = desktopModuleExternalUrl(module);
  if ((module.type === 'favoriteLink' && module.url) || external) {
    launchExternalModule(module, external, mode).catch(error => ElMessage.error(error.message));
    return;
  }
  if (mode === 'client') {
    const url = new URL('/pc/index.html', window.location.origin);
    url.hash = `module=${encodeURIComponent(module.id)}`;
    window.open(url.href, '_blank', 'noopener,noreferrer');
    return;
  }
  if (mode === 'browser') {
    const url = new URL('/pc/index.html', publicSchoolOrigin);
    url.hash = `module=${encodeURIComponent(module.id)}`;
    if (window.__PRACTICAL_DESKTOP__?.openExternal) window.__PRACTICAL_DESKTOP__.openExternal(url.href, 'browser').catch(error => ElMessage.error(error.message));
    else window.open(url.href, '_blank', 'noopener,noreferrer');
    return;
  }
  if (module.id === 'practiceScreen') {
    if (!desktopIsLocked.value) practiceScreenOpen.value = true;
    return;
  }
  openModuleWindow(module, { reuse: module.id !== 'notebook', direct: options.direct });
}

async function launchExternalModule(module, external, mode) {
  const workspace = workspaceContextKey.value;
  const onCurrent = item => {
    if (workspace === workspaceContextKey.value && !workspaceFrozen.value && !desktopIsLocked.value) currentExternalItem.value = item;
  };
  if (module.type === 'favoriteLink') return openExternalLink(module, mode || undefined, onCurrent);
  const targetMode = mode || 'browser';
  if (targetMode === 'client' && external.origin === new URL(publicSchoolOrigin).origin) {
    const local = new URL(external.href);
    const base = new URL(window.location.origin);
    local.host = base.host;
    local.protocol = base.protocol;
    window.open(local.href, '_blank', 'noopener,noreferrer');
    return;
  }
  return openExternalLink({ url: external.href }, targetMode, onCurrent);
}

const educationSyncResultModules = {
  administrativeClass: modules.find(module => module.id === 'administrativeClass'),
  teachingClass: modules.find(module => module.id === 'teachingClass'),
  classManage: modules.find(module => module.id === 'classManage'),
  eduData: modules.find(module => module.id === 'eduData'),
  internship: modules.find(module => module.id === 'internship'),
};
const educationSyncModule = modules.find(module => module.id === 'educationSync');
const studentDirectoryModule = modules.find(module => module.id === 'studentDirectory');
const canViewEducationPlanInbox = computed(() => canShowModule(educationSyncResultModules.internship) && hasPermission('internship:plan'));

function openClassStudents(classId) {
  if (!canShowModule(studentDirectoryModule) || workspaceFrozen.value || wechatBlocked.value) return;
  openModule(studentDirectoryModule, { direct: true });
  const win = openWindows.find(item => item.module.id === 'studentDirectory');
  if (win) win.studentClassRequest = { classId, sessionKey: workspaceContextKey.value };
}

function openClassSyncJob(job) {
  if (!canShowModule(educationSyncModule) || workspaceFrozen.value || wechatBlocked.value) return;
  openModule(educationSyncModule, { direct: true });
  const win = openWindows.find(item => item.module.id === 'educationSync');
  if (win) win.classJobRequest = { job, sessionKey: workspaceContextKey.value };
}

function openEducationSyncResult(moduleId) {
  const module = educationSyncResultModules[moduleId];
  if (!module || !canShowModule(module) || workspaceFrozen.value || wechatBlocked.value) return;
  if (moduleId === 'internship' && !hasPermission('internship:plan')) return;
  openModule(decorateModule(module), { direct: true });
  const win = openWindows.find(item => item.module.id === moduleId);
  if (module.classResource && win) {
    win.classRefresh = (win.classRefresh || 0) + 1;
  } else if (moduleId === 'eduData') {
    if (win) win.offeringRequest = (win.offeringRequest || 0) + 1;
  } else if (moduleId === 'internship') {
    activateWindowPanel(win, 'educationPlanSync');
  }
}

let teachingPlanTargetRequest = 0;
function consumeTeachingPlanTarget(win, token) {
  if (Number.isInteger(token) && token > 0 && win.teachingPlanTarget?.token === token) win.teachingPlanTarget = null;
}
async function openTeachingPlanTarget(item, fromCandidate = false) {
  const version = ++teachingPlanTargetRequest;
  const session = workspaceContextKey.value;
  const current = () => version === teachingPlanTargetRequest && session === workspaceContextKey.value && !workspaceFrozen.value && !desktopIsLocked.value;
  try {
    const detailUrl = fromCandidate
      ? `/edu-data/candidate-target?id=${encodeURIComponent(item.id)}`
      : `/teaching-plan-center/detail?id=${encodeURIComponent(item.source_id || item.id)}`;
    const detail = await request(detailUrl);
    if (!current()) return;
    if (!detail.target_id || Number(detail.target_id) !== Number(item.target_id)) throw new Error('计划绑定已变化，请刷新后重试');
    const type = detail.target_type || detail.classification;
    const moduleId = type === 'internship' ? 'internship' : type === 'social_practice' ? 'socialPractice' : ['lab', 'training'].includes(type) ? 'practice' : '';
    const module = modules.find(value => value.id === moduleId);
    if (!module || !canShowModule(module)) throw new Error('当前账号无目标计划模块权限，请联系学校管理员');
    const row = detail.target_record || detail.target?.snapshot?.row;
    if (!row || Number(row.id) !== Number(detail.target_id)) throw new Error('目标计划详情不可用，请刷新后重试');
    openModule(module, { direct: true });
    const win = openWindows.find(value => value.module.id === moduleId);
    if (!win) return;
    win.panel = 'plans';
    const targetIsCurrent = () => current() && openWindows.includes(win) && !win.minimized && win.panel === 'plans';
    if (moduleId === 'socialPractice') {
      win.teachingPlanTarget = { id: Number(detail.target_id), token: version };
      return;
    }
    if (moduleId === 'internship') {
      await loadInternshipOptions();
      if (!targetIsCurrent()) return;
      internshipState.filters.plans.keyword = row.course_code || row.course_name || '';
      if (canEditInternshipPlan(row)) openPlanDialog(row);
      else openPlanDetail(row);
    } else {
      practiceModuleState('practice').module_type = type;
      await loadPracticeOptions('practice');
      if (!targetIsCurrent()) return;
      practiceModuleState('practice').filters.plans.keyword = row.title || row.course_name || '';
      if (showPracticeRowEdit('practice', 'plans', row)) await openPracticeDialog('practice', 'plans', row);
      else await openPracticeTimelineDialog('practice', 'plans', row);
    }
  } catch (error) { if (current()) ElMessage.error(error.message); }
}

function desktopModuleExternalUrl(module) {
  const value = module?.source === 'menu' ? module.menu?.url || (/^https?:\/\//i.test(String(module.menu?.path || '')) ? module.menu.path : '') : '';
  if (!value) return null;
  try {
    const url = new URL(value, publicSchoolOrigin);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url : null;
  } catch { return null; }
}

function desktopOpenModeOptions(module) {
  const external = module?.type === 'favoriteLink' || Boolean(desktopModuleExternalUrl(module));
  const options = [{ value: '', label: '使用默认方式' }];
  if (module?.auth_mode !== 'oidc' && (!desktopModuleExternalUrl(module) || desktopModuleExternalUrl(module).origin !== new URL(publicSchoolOrigin).origin)) options.push({ value: 'current', label: external ? '当前页打开' : '桌面窗口打开' });
  options.push({ value: 'client', label: isDesktopClient ? '独立窗口打开' : '新标签页打开' });
  if (isDesktopClient) options.push({ value: 'browser', label: '系统浏览器打开' });
  return options;
}

function canSetFavoriteLogin(module) {
  return module?.type === 'favoriteLink' && module.auth_mode !== 'oidc' && /^https:\/\//i.test(module.url) &&
    !module.requiresPost && !workspaceFrozen.value && !desktopIsLocked.value;
}

function openFavoriteLogin(id) {
  closeDesktopContextMenu();
  if (workspaceFrozen.value || desktopIsLocked.value || !isLoggedIn.value || wechatBlocked.value) return;
  favoriteLoginId.value = Number(id);
}

function useFavoriteClientWindow(id) {
  if (!desktopOpenPreferences.setMode('favorite-link-' + id, 'client')) {
    ElMessage.warning('请在此收藏的打开方式中选择客户端窗口');
  }
}

function canEditDesktopModule(module) {
  if (!isLoggedIn.value || workspaceFrozen.value) return false;
  if (module?.type === 'favoriteLink') return module.canEdit === true;
  return Number(module?.menuId || 0) > 0 && canManageConfig.value;
}

async function editDesktopModule(module) {
  if (!canEditDesktopModule(module)) return;
  closeDesktopContextMenu();
  const source = workspaceContextKey.value;
  if (module.type === 'favoriteLink') {
    const favorite = modules.find(item => item.id === 'favorite');
    openModuleWindow(favorite, { reuse: true, direct: true });
    const win = openWindows.find(item => item.module.id === 'favorite');
    if (win) win.favoriteEdit = { source, id: module.favoriteId };
    return;
  }
  const config = modules.find(item => item.id === 'config');
  openModuleWindow(config, { reuse: true, direct: true });
  const win = openWindows.find(item => item.module.id === 'config');
  if (win) win.panel = 'menuManage';
  await loadAdminFoundation();
  if (source !== workspaceContextKey.value || workspaceFrozen.value || !canManageConfig.value) return;
  const row = adminState.menu.items.find(item => Number(item.id) === Number(module.menuId));
  if (row) openMenuDialog(row);
  else ElMessage.error('模块配置不存在或没有编辑权限');
}

function setDesktopOpenMode(mode) {
  const module = desktopContextMenu.module;
  if (!module || !desktopOpenModeOptions(module).some(option => option.value === mode)) return;
  if (!desktopOpenPreferences.setMode(String(module.id), mode)) ElMessage.error(desktopOpenPreferences.state.error || '本机打开方式保存失败');
  closeDesktopContextMenu();
}

function openDesktopContextModule() {
  const module = desktopContextMenu.module;
  closeDesktopContextMenu();
  if (module) openModule(module);
}

function editDesktopContextModule() {
  const module = desktopContextMenu.module;
  if (module) editDesktopModule(module);
}

function openExpenseFromWorkflowInbox(item) {
  const module = modules.find(item => item.id === 'expenseManage');
  if (!module) return;
  expenseInboxSelection.value = null;
  if (hasPermission('expense:view')) openModule(module, { direct: true });
  else openModuleWindow(decorateModule(module), { reuse: true, direct: true });
  const workspace = workspaceContextKey.value;
  nextTick(() => {
    if (workspace === workspaceContextKey.value) expenseInboxSelection.value = item;
  });
}

function setDesktopStyle(style) {
  desktopStyleMode.value = style;
  localStorage.setItem('practical:desktop-style', style);
}

function openNotebook() {
  const notebook = modules.find(item => item.id === 'notebook');
  if (notebook) {
    openModuleWindow(notebook, { reuse: false });
  }
}

function openDesktopLauncher() {
  if (isCampusOs.value && !desktopLauncherState.visible) launcherTrigger = document.activeElement;
  desktopLauncherState.visible = true;
  loadFavorites();
}

function closeDesktopLauncher(restoreTrigger = true) {
  desktopLauncherState.visible = false;
  const trigger = launcherTrigger;
  launcherTrigger = null;
  if (restoreTrigger && trigger) nextTick(() => { if (trigger.isConnected) trigger.focus(); });
}

function openLauncherModule(module) {
  openModule(module);
  closeDesktopLauncher(false);
}

function handleDesktopSearchShortcut(event) {
  if (event.defaultPrevented || event.isComposing || event.repeat || !(event.metaKey || event.ctrlKey) || event.altKey
    || event.shiftKey || event.key.toLowerCase() !== 'k' || !isCampusOs.value || !isLoggedIn.value
    || desktopIsLocked.value || workspaceFrozen.value || desktopLauncherState.visible || practiceScreenOpen.value || moduleTour.value
    || !document.querySelector('.desktop-shell-campus-os')) return;
  const dialogs = document.querySelectorAll('body > .operation-mask, .el-overlay-dialog[aria-modal="true"]');
  if (document.body.classList.contains('el-popup-parent--hidden') || [...dialogs].some(dialog => dialog.getClientRects().length)) return;
  event.preventDefault();
  openDesktopLauncher();
}

function isDesktopShortcut(moduleId) {
  return desktopLauncher.isShortcut(moduleId);
}

function setDesktopModuleOrder(ids) {
  desktopLauncher.setModuleOrder(ids);
}

async function addDesktopShortcutFromDrop(moduleId) {
  if (!moduleId || isDefaultDesktopShortcut(moduleId) || isDesktopShortcut(moduleId)) return;
  await toggleDesktopShortcut(moduleId, true);
}

function isDefaultDesktopShortcut(moduleId) {
  return desktopLauncher.isDefaultShortcut(moduleId);
}

function launcherShortcutTitle(moduleId) {
  return desktopLauncher.shortcutTitle(moduleId);
}

async function toggleDesktopShortcut(moduleId, forceAdd = false) {
  if (isDefaultDesktopShortcut(moduleId) || desktopLauncherState.loading) {
    return;
  }

  const items = desktopShortcutPayloadItems.value.slice();
  const index = items.findIndex(item => item.type === 'module' && item.key === moduleId);
  if (index >= 0 && !forceAdd) {
    items.splice(index, 1);
  } else {
    items.push({ type: 'module', key: moduleId });
  }
  await persistDesktopShortcuts(items);
}

async function loadDesktopShortcuts() {
  if (workspaceFrozen.value) return;
  const version = ++desktopShortcutsVersion;
  const context = workspaceContextKey.value;
  const current = () => !workspaceFrozen.value && version === desktopShortcutsVersion && context === workspaceContextKey.value && isLoggedIn.value && !wechatBlocked.value;
  if (!isLoggedIn.value || wechatBlocked.value) {
    desktopLauncher.reset();
    desktopLauncherState.loading = false;
    return;
  }

  desktopLauncherState.loading = true;
  desktopLauncherState.message = '';
  try {
    const data = await fetchDesktopShortcuts({ revision: desktopRevision, isCurrent: current });
    if (!current()) return;
    desktopRevision = data.revision || '';
    desktopLoadedAt = Date.now();
    if (data.unchanged) return;
    desktopLauncher.setItems(data.items || []);
  } catch (error) {
    if (!current()) return;
    desktopLauncherState.message = error.message;
  } finally {
    if (current()) desktopLauncherState.loading = false;
  }
}

async function persistDesktopShortcuts(items) {
  if (workspaceFrozen.value || !isLoggedIn.value || wechatBlocked.value) return;
  const version = ++desktopShortcutsVersion;
  const context = workspaceContextKey.value;
  const current = () => !workspaceFrozen.value && version === desktopShortcutsVersion && context === workspaceContextKey.value && isLoggedIn.value && !wechatBlocked.value;
  desktopLauncherState.loading = true;
  desktopLauncherState.message = '';
  const previous = desktopLauncherState.items.slice();
  desktopLauncher.setItems([...items, ...previous.filter(item => item.auto_shared || item.locked)]);
  try {
    const data = await saveDesktopShortcuts({ items }, { isCurrent: current });
    if (!current()) return;
    desktopLauncher.setItems(data.items || []);
    desktopRevision = data.revision || '';
    desktopLoadedAt = Date.now();
    desktopChanges?.postMessage('shortcuts');
    await nextTick();
    if (!current()) return;
    syncShortcutWorkspace();
  } catch (error) {
    if (!current()) return;
    desktopLauncherState.items = previous;
    desktopLauncherState.message = error.message;
    ElMessage.error(error.message || '保存桌面快捷方式失败');
  } finally {
    if (current()) desktopLauncherState.loading = false;
  }
}

function syncShortcutWorkspace() {
  syncOpenWindowModules();
}

function moduleHref(module) {
  return `#module=${encodeURIComponent(module.id)}`;
}

function panelHref(win, panel) {
  return `#panel=${encodeURIComponent(win.module.id)}:${encodeURIComponent(panel)}`;
}

async function openGuide(win) {
  if (workspaceFrozen.value || !isLoggedIn.value) return;
  const version = ++guideReadVersion;
  const source = workspaceContextKey.value;
  const current = () => version === guideReadVersion && source === workspaceContextKey.value && !workspaceFrozen.value;
  await loadOperationGuides();
  if (!current()) return;
  const guide = operationGuideForWindow(win);
  const builtInContent = fallbackGuideContent(win, guide);
  guideState.drawer = win.module.id === 'expenseManage';
  guideState.title = `${guide.title}操作说明`;
  guideState.content = builtInContent;
  guideState.message = '';
  guideState.loading = true;
  guideState.visible = true;
  try {
    const data = await fetchOperationGuide(win.module.id);
    if (!current()) return;
    if (data.guide?.content) {
      const schoolTitle = data.guide.title ? `学校补充说明：${data.guide.title}` : '学校补充说明';
      guideState.content = `${builtInContent}<section><h3>${escapeHtml(schoolTitle)}</h3>${sanitizeRichHtml(data.guide.content)}</section>`;
    }
  } catch (error) {
    if (current()) guideState.message = error.message;
  } finally {
    if (current()) guideState.loading = false;
  }
}

function closeGuide() {
  guideReadVersion++;
  guideState.loading = false;
  guideState.visible = false;
}

/** 启动台收藏独立于列表分页和筛选。 */
async function loadFavorites() {
  if (!desktopLauncherState.visible || Date.now() - favoriteLoadedAt < 60000) return;
  if (workspaceFrozen.value || !isLoggedIn.value || wechatBlocked.value || favoriteState.loading) return;
  const version = ++favoritesVersion;
  const context = workspaceContextKey.value;
  const current = () => !workspaceFrozen.value && version === favoritesVersion && context === workspaceContextKey.value && isLoggedIn.value && !wechatBlocked.value;
  favoriteState.loading = true;
  favoriteState.message = '';
  try {
    let page = 1, total = 0; const items = [];
    do {
      const data = await fetchFavorites({ page, page_size: 200 }, { isCurrent: current });
      if (!current()) return;
      items.push(...data.items); total = data.pagination.total; page += 1;
      if (!data.items.length) break;
    } while (items.length < total);
    if (current()) {
      favoriteState.items = items;
      favoriteLoadedAt = Date.now();
    }
  } catch (error) { if (current()) favoriteState.message = error.message; }
  finally { if (current()) favoriteState.loading = false; }
}
async function refreshFavoriteShortcuts() {
  resetFavoriteState();
  desktopChanges?.postMessage('favorites');
  await Promise.all([loadDesktopShortcuts(), loadFavorites()]);
}

function isFavoriteDesktop(id) {
  return customDesktopShortcutItems.value.some(item => item.type === 'favorite' && Number(item.ref_id) === Number(id));
}

async function toggleFavoriteDesktop(row) {
  if (!row?.id || desktopLauncherState.loading) {
    return;
  }

  await setFavoriteDesktopShortcut(row, !isFavoriteDesktop(row.id));
}

async function setFavoriteDesktopShortcut(row, enabled) {
  if (!row?.id) {
    return;
  }
  if (row.auto_desktop || row.auto_shared || customDesktopShortcutItems.value.some(item => item.type === 'favorite' && Number(item.ref_id) === Number(row.id) && item.auto_shared)) {
    ElMessage.info('此收藏由管理员共享到桌面');
    return;
  }
  const items = desktopShortcutPayloadItems.value.slice();
  const index = items.findIndex(item => item.type === 'favorite' && Number(item.ref_id) === Number(row.id));
  if (!enabled && index >= 0) {
    items.splice(index, 1);
  } else if (enabled && index < 0) {
    items.push({ type: 'favorite', ref_id: Number(row.id) });
  } else {
    return;
  }
  await persistDesktopShortcuts(items);
}


function operationGuideForWindow(win) {
  const moduleId = win.module.id;
  let panel = win.panel || '';
  if (moduleId === 'companyManage' && isTeacherRole.value) panel = 'teacher';
  if (moduleId === 'profile') panel = profileSection.value;
  if (moduleId === 'stat') panel = statState.report;
  if (moduleId === 'message') panel = assistantVisible.value ? 'assistant' : workflowInboxVisible.value ? 'approvals' : '';
  if (moduleId === 'internship' && panel === 'requests') panel = activeInternshipRequestTab.value;
  const guide = findOperationGuide(moduleId, panel, win.panel);
  if (guide) {
    const panelName = sidebarItems(win).find(item => item.key === panel)?.name;
    return panelName ? { ...guide, title: panelName } : guide;
  }
  return {
    title: win.module.name || '当前入口',
    purpose: win.module.scope || '打开当前账号获准访问的页面或外部应用。',
    prerequisites: ['确认当前学校、账号与角色，并阅读目标页面的操作要求。'],
    steps: [
      { action: '读取当前入口页面，核对标题、来源与可见内容。', expected: '显示目标页面或访问提示。', next: '按页面已有入口继续。' },
      { action: '按当前页面实际提供的表单和按钮办理。', expected: '页面给出保存、提交或打开结果。', next: '核对目标记录实际状态。' },
    ],
    next: ['如需返回其他业务，通过启动台选择对应菜单。'],
    issues: ['此入口没有专属内置指南时，参考下方学校补充说明；访问失败联系管理员核对菜单路径与权限。'],
  };
}

function fallbackGuideContent(win, guide = operationGuideForWindow(win)) {
  return renderOperationGuide(guide);
}

function emptyGuideForm() {
  return {
    module_key: '',
    title: '',
    content: '',
    sort: 0,
  };
}

function guideModuleName(moduleKey) {
  return modules.find(item => item.id === moduleKey)?.name || moduleKey || '-';
}

function guideContentPreview(content) {
  const text = stripHtml(content).replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, 96) : '-';
}

function stripHtml(content) {
  const div = document.createElement('div');
  div.innerHTML = sanitizeRichHtml(content);
  return div.textContent || div.innerText || '';
}

function guideTemplateHtml(title = '操作说明') {
  return [
    `<section><h3>${escapeHtml(title)}操作流程</h3><ol><li>进入对应模块，按角色查看可处理事项。</li><li>根据页面提示完成提交、审核、退回或查看记录。</li><li>审核类操作会写入流程记录和审核意见。</li></ol></section>`,
    '<section><h3>流程规则</h3><p>学生仅处理本人任务，教师按任务绑定处理学生，管理员按业务归属、学院、专业和班级范围处理。</p></section>',
    '<section><h3>常见问题</h3><ul><li>看不到数据时，先确认当前角色和组织范围是否正确。</li><li>材料或记录异常时，可通过记录查看追溯每次提交和审核。</li></ul></section>',
  ].join('');
}

async function loadGuideAdminItems(force = false) {
  if (workspaceFrozen.value || !canManageConfig.value || guideAdminState.loading) {
    return;
  }
  if (!force && guideAdminState.items.length) {
    return;
  }

  const version = ++guideAdminVersion;
  const source = workspaceContextKey.value;
  const current = () => version === guideAdminVersion && source === workspaceContextKey.value && !workspaceFrozen.value;
  guideAdminState.loading = true;
  guideAdminState.message = '';
  try {
    const data = await fetchOperationGuides();
    if (!current()) return;
    guideAdminState.items = data.items || [];
  } catch (error) {
    if (current()) guideAdminState.message = error.message;
  } finally {
    if (current()) guideAdminState.loading = false;
  }
}

function openGuideAdminDialog(item = null) {
  if (workspaceFrozen.value || guideAdminState.loading || !hasPermission('guide:save')) return;
  if (!item) {
    guideAdminState.selected = null;
    guideAdminState.editing = {
      ...emptyGuideForm(),
      module_key: defaultGuideModuleKey(),
      content: guideTemplateHtml('操作说明'),
    };
    guideAdminState.dialogMode = 'create';
    guideAdminState.dialogVisible = true;
    nextTick(syncGuideEditorDom);
    return;
  }

  guideAdminState.selected = item;
  guideAdminState.editing = {
    module_key: item.module_key || '',
    title: item.title || '',
    content: item.content || '',
    sort: Number(item.sort || 0),
  };
  guideAdminState.dialogMode = 'edit';
  guideAdminState.dialogVisible = true;
  nextTick(syncGuideEditorDom);
}

function closeGuideAdminDialog() {
  guideAdminState.dialogVisible = false;
}

function defaultGuideModuleKey() {
  const usedKeys = new Set(guideAdminState.items.map(item => item.module_key));
  const unused = guideModuleOptions.value.find(item => !usedKeys.has(item.value));
  return unused?.value || guideModuleOptions.value[0]?.value || '';
}

function syncGuideEditorDom() {
  const editor = activeGuideEditor();
  if (editor && editor.innerHTML !== guideAdminState.editing.content) {
    editor.innerHTML = sanitizeRichHtml(guideAdminState.editing.content);
  }
}

function activeGuideEditor() {
  const editor = guideEditorRef.value;
  return Array.isArray(editor) ? editor.at(-1) : editor;
}

function syncGuideEditor() {
  const editor = activeGuideEditor();
  guideAdminState.editing.content = sanitizeRichHtml(editor?.innerHTML);
}

function pasteGuideContent(event) {
  event.preventDefault();
  const html = event.clipboardData?.getData('text/html');
  if (html) document.execCommand('insertHTML', false, sanitizeRichHtml(html));
  else document.execCommand('insertText', false, event.clipboardData?.getData('text/plain') || '');
  syncGuideEditor();
}

function applyGuideFormat(command) {
  const editor = activeGuideEditor();
  if (!editor) {
    return;
  }
  editor.focus();
  document.execCommand(command, false, null);
  syncGuideEditor();
}

function insertGuideTemplate() {
  const editor = activeGuideEditor();
  const html = guideTemplateHtml(guideModuleName(guideAdminState.editing.module_key));
  if (!editor) {
    guideAdminState.editing.content = html;
    return;
  }

  editor.focus();
  if (!guideAdminState.editing.content.trim()) {
    editor.innerHTML = html;
  } else {
    document.execCommand('insertHTML', false, html);
  }
  syncGuideEditor();
}

async function saveGuideAdminItem() {
  if (workspaceFrozen.value || guideAdminState.loading || !guideAdminState.editing.module_key || !hasPermission('guide:save')) {
    return;
  }

  syncGuideEditor();
  const version = ++guideAdminVersion;
  const source = workspaceContextKey.value;
  const current = () => version === guideAdminVersion && source === workspaceContextKey.value && !workspaceFrozen.value;
  guideAdminState.loading = true;
  guideAdminState.message = '';
  try {
    const data = await saveOperationGuide({
      module_key: guideAdminState.editing.module_key,
      title: guideAdminState.editing.title,
      content: guideAdminState.editing.content,
      sort: Number(guideAdminState.editing.sort || 0),
    });
    if (!current()) return;
    guideAdminState.items = data.items || [];
    guideAdminState.selected = guideAdminState.items.find(item => item.module_key === guideAdminState.editing.module_key) || null;
    guideAdminState.message = '已保存';
    closeGuideAdminDialog();
  } catch (error) {
    if (current()) guideAdminState.message = error.message;
  } finally {
    if (current()) guideAdminState.loading = false;
  }
}

async function deleteGuideAdminItem(row) {
  if (workspaceFrozen.value || guideAdminState.loading || !row?.id || !hasPermission('guide:delete')) {
    return;
  }
  if (!isSchoolConfigRole() && !window.confirm(`确认删除「${guideModuleName(row.module_key)}」的操作说明？`)) {
    return;
  }

  const version = ++guideAdminVersion;
  const source = workspaceContextKey.value;
  const current = () => version === guideAdminVersion && source === workspaceContextKey.value && !workspaceFrozen.value;
  guideAdminState.loading = true;
  guideAdminState.message = '';
  try {
    const data = await deleteOperationGuide(row.id);
    if (!current()) return;
    guideAdminState.items = data.items || [];
    if (guideAdminState.selected?.id === row.id) {
      guideAdminState.selected = null;
      guideAdminState.editing = emptyGuideForm();
    }
    guideAdminState.message = '已删除';
  } catch (error) {
    if (current()) guideAdminState.message = error.message;
  } finally {
    if (current()) guideAdminState.loading = false;
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function windowHref(win) {
  return `#window=${encodeURIComponent(win.id)}`;
}

function normalizeConfigPanel(panel) {
  const visibleItems = configSidebarItemsForCurrentRole();
  if (!visibleItems.length || visibleItems.some(item => item.key === panel)) {
    return panel;
  }
  return visibleItems[0].key;
}

function normalizeInternshipPanel(panel) {
  if (panel === 'applications' || panel === 'delays') {
    internshipState.requestTab = panel;
    return 'requests';
  }
  if (!isStudentRole.value && ['pairs', 'arrangementChanges'].includes(panel)) {
    return 'implementationSheets';
  }
  return panel;
}

function normalizeBaseManagementPanel(panel) {
  return visibleBaseManagementSidebarItems.value.some(item => item.key === panel) ? panel : 'baseCatalog';
}

function internshipRequestEntity(tab) {
  return tab === 'delays' ? 'delay' : 'application';
}

function internshipRequestRejectStatus(tab) {
  return tab === 'delays' ? 'refuse' : 'modify';
}

async function changeInternshipRequestTab(tab) {
  internshipState.requestTab = tab === 'delays' ? 'delays' : 'applications';
  await loadInternshipPanel(internshipState.requestTab, 1);
}

function defaultPanelForModule(module) {
  if (module.id === 'stat') return visibleStatReports.value[0]?.key;
  if (module.id === 'socialPractice' && isStudentRole.value) return 'centralized';
  if (module.id === 'config') {
    return normalizeConfigPanel(module.defaultPanel || 'menuManage');
  }
  return module.defaultPanel || 'overview';
}

function openModuleWindow(module, options = {}) {
  if (wechatBlocked.value) return;
  const existing = options.reuse ? openWindows.find(win => win.module.id === module.id) : null;
  if (existing) {
    if (options.direct) existing.directivesOpen = false;
    existing.minimized = false;
    focusWindow(existing.id);
    if (module.id === 'config') existing.panel = normalizeConfigPanel(existing.panel);
    if (module.id === 'companyManage') existing.panel = normalizeBaseManagementPanel(existing.panel);
    return;
  }

  const index = openWindows.length;
  const frame = defaultWindowFrame(index);
  const win = {
    id: `${module.id}-${Date.now()}`,
    module,
    panel: defaultPanelForModule(module),
    directivesOpen: !options.direct,
    hasDirectives: module.id === 'directiveFiles' || module.launcherHidden || (module.id === 'companyManage' && isTeacherRole.value) ? undefined : null,
    minimized: false,
    left: frame.left,
    top: frame.top,
    width: frame.width,
    height: frame.height,
    zIndex: ++zIndexSeed.value,
  };
  openWindows.push(win);
  focusedWindowId.value = win.id;
  if (module.id === 'companyManage') win.panel = normalizeBaseManagementPanel(win.panel);
}

function startModuleTour(win, element, force) {
  if (!moduleTourAvailable.value || focusedWindow.value?.id !== win.id) return;
  const moduleKey = moduleTourKey(win.module);
  if (!moduleKey) return;

  const storageKey = `sxxt_tour_completed_${moduleKey}`;
  if (!force) {
    if (moduleTour.value || completedModuleTours.has(storageKey)) return;
    try { if (localStorage.getItem(storageKey) === '1') return; } catch {}
  }
  const config = tourConfig[moduleKey];
  const steps = typeof config === 'function'
    ? config({
      internshipPanelName: internshipRolePanelName,
      isTeacher: isTeacherRole.value,
      settingsPanels: configSidebarItemsForCurrentRole(),
      canViewExpenses: hasPermission('expense:view'),
    })
    : config;
  if (steps.length) moduleTour.value = { windowId: win.id, steps, element, storageKey };
}

function finishModuleTour() {
  const { storageKey } = moduleTour.value;
  try { localStorage.setItem(storageKey, '1'); }
  catch { completedModuleTours.add(storageKey); }
  moduleTour.value = null;
}

function defaultWindowFrame(index = 0) {
  const viewportWidth = window.innerWidth || 1280;
  const viewportHeight = window.innerHeight || 760;
  const campusOs = isCampusOs.value;
  const iconReserve = viewportWidth >= 900 ? (campusOs ? 132 : 390) : (campusOs ? 64 : 120);
  const minWidth = viewportWidth >= 900 ? 680 : Math.min(680, viewportWidth);
  const left = Math.min(iconReserve + index * 28, Math.max(24, viewportWidth - minWidth - 30));
  const top = 60 + index * 24;
  const width = Math.max(minWidth, Math.min(campusOs ? 1160 : 1120, viewportWidth - left - (campusOs ? 28 : 30)));
  const height = Math.max(500, Math.min(campusOs ? 720 : 680, viewportHeight - top - (campusOs ? 88 : 70)));

  return { left, top, width, height };
}

function openProfile(section = '') {
  const profileModule = modules.find(item => item.id === 'profile');
  if (profileModule) {
    openModuleWindow(profileModule, { reuse: true, direct: Boolean(section) });
  }
  loginPageState.message = '';
  if (section === 'wallpaper' && localTheme.look.personalAllowed.value) {
    profileSection.value = 'appearance';
    profileState.focus = 'wallpaper';
    nextTick(() => {
      window.setTimeout(() => {
        const element = Array.isArray(wallpaperSectionRef.value) ? wallpaperSectionRef.value[0] : wallpaperSectionRef.value;
        element?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 80);
      window.setTimeout(() => {
        if (profileState.focus === 'wallpaper') {
          profileState.focus = '';
        }
      }, 1800);
    });
  }
}

function handleOperatorClick() {
  openProfile();
}

function closePasswordDialog() {
  if (passwordState.loading) {
    return;
  }
  passwordState.visible = false;
  passwordState.message = '';
  passwordState.form = emptyPasswordForm();
}

async function submitOwnPassword() {
  if (passwordState.loading) {
    return;
  }

  const currentPassword = String(passwordState.form.current_password || '');
  const newPassword = String(passwordState.form.new_password || '');
  if (!currentPassword) {
    passwordState.message = '请输入当前密码';
    return;
  }
  if (newPassword.length < 6 || newPassword.length > 120) {
    passwordState.message = '新密码长度应为 6 至 120 位';
    return;
  }
  if (newPassword !== passwordState.form.confirm_password) {
    passwordState.message = '两次输入的新密码不一致';
    return;
  }

  passwordState.loading = true;
  passwordState.message = '';
  try {
    await changeOwnPassword({
      current_password: currentPassword,
      new_password: newPassword,
      confirm_password: passwordState.form.confirm_password,
    });
    passwordState.visible = false;
    passwordState.form = emptyPasswordForm();
    ElMessage.success('密码已修改，其他设备已下线');
  } catch (error) {
    passwordState.message = error.message;
  } finally {
    passwordState.loading = false;
  }
}

function openDesktopContextMenu(event) {
  const target = event.target instanceof Element ? event.target : event.target?.parentElement;
  if (!isLoggedIn.value || target?.closest('.desktop-window, .desktop-task-strip, .topbar, .os-menubar, .taskbar, .login-layer, .desktop-context-menu')) {
    return;
  }
  const shortcut = target?.closest('[data-shortcut-id]');
  const module = shortcut?.closest('.desktop-canvas') ? visibleDesktopModules.value.find(item => String(item.id) === shortcut.dataset.shortcutId) : null;
  const width = module ? 216 : 172;
  const height = module ? 100 + desktopOpenModeOptions(module).length * 34 + (canEditDesktopModule(module) ? 34 : 0) + (canSetFavoriteLogin(module) ? 36 : 0) : 136;
  desktopContextMenu.module = module || null;
  desktopContextMenu.x = Math.max(8, Math.min(event.clientX, window.innerWidth - width - 8));
  desktopContextMenu.y = Math.max(8, Math.min(event.clientY, window.innerHeight - height - 8));
  desktopContextMenu.visible = true;
}

function closeDesktopContextMenu() {
  desktopContextMenu.visible = false;
  desktopContextMenu.module = null;
}

async function resetDesktopPositions() {
  const source = workspaceContextKey.value;
  closeDesktopContextMenu();
  try {
    await ElMessageBox.confirm('恢复当前账号的桌面图标默认位置？已添加的快捷方式不会移除。', '恢复默认布局', { type: 'warning', confirmButtonText: '恢复', cancelButtonText: '取消' });
    if (workspaceFrozen.value || source !== workspaceContextKey.value) return;
    desktopGridRef.value?.reset();
  } catch {
    // 取消时保留当前布局。
  }
}

function openWallpaperSettings() {
  closeDesktopContextMenu();
  openProfile('wallpaper');
}

function focusWindow(id) {
  const win = openWindows.find(item => item.id === id);
  if (!win || (focusedWindowId.value === id && win.zIndex === zIndexSeed.value)) {
    return;
  }
  win.zIndex = ++zIndexSeed.value;
  focusedWindowId.value = id;
}

function minimizeWindow(id) {
  const win = openWindows.find(item => item.id === id);
  if (!win) {
    return;
  }
  win.minimized = true;
  if (focusedWindowId.value === id) {
    focusedWindowId.value = visibleWindows.value.at(-1)?.id || null;
  }
}

async function closeWindow(id) {
  const notebook = notebookRefs.get(id);
  if (notebook && !(await notebook.beforeLeave())) return;
  const index = openWindows.findIndex(item => item.id === id);
  if (index === -1) {
    return;
  }
  openWindows.splice(index, 1);
  if (focusedWindowId.value === id) {
    focusedWindowId.value = visibleWindows.value.at(-1)?.id || openWindows.at(-1)?.id || null;
  }
}

function toggleTaskWindow(id) {
  const win = openWindows.find(item => item.id === id);
  if (!win) {
    return;
  }
  if (focusedWindowId.value === id && !win.minimized) {
    minimizeWindow(id);
    return;
  }
  win.minimized = false;
  focusWindow(id);
}

function openPcMessageTarget({ module, panel, item }) {
  const moduleId = module === 'internship' && panel === 'baseFlows' ? 'companyManage' : module;
  const target = moduleId === 'message' ? messageModule : allLaunchableModules.value.find(entry => entry.id === moduleId);
  if (!target) return { message: '当前身份无法打开关联页面。' };
  if (moduleId === 'baseVisits' && item.entity_type === 'base_visit_plan' && item.entity_id) {
    openModuleWindow(target, { reuse: true, direct: true });
    const win = openWindows.find(entry => entry.module.id === moduleId);
    if (win) win.visitNoticeId = item.entity_id;
    return;
  }
  const hash = panel ? '#panel=' + moduleId + ':' + panel : '#module=' + moduleId;
  history.replaceState(history.state, '', window.location.pathname + window.location.search + hash);
  return handleHashNavigation();
}

async function handleHashNavigation() {
  if (workspaceFrozen.value || !isLoggedIn.value || wechatBlocked.value) return;
  const url = new URL(window.location.href);
  const noticeId = Number(url.searchParams.get('workflow_notice'));
  if (Number.isSafeInteger(noticeId) && noticeId > 0) {
    openMessageCenter();
    showWorkflowInbox(noticeId);
    url.searchParams.delete('workflow_notice');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    return;
  }
  if (url.searchParams.has('message_notice')) {
    const source = workspaceContextKey.value;
    const current = () => source === workspaceContextKey.value && isLoggedIn.value && !workspaceFrozen.value && !wechatBlocked.value;
    const result = await openMessageNotice(request, current, openPcMessageTarget);
    if (current()) messageNotice.value = result;
    return;
  }
  const hash = window.location.hash.slice(1);
  if (!hash) {
    return;
  }

  if (hash.startsWith('internship-action=')) {
    const [listKey, action, id] = hash.slice(18).split(':').map(value => decodeURIComponent(value || ''));
    await handleInternshipHashAction(listKey, action, id);
    clearNavigationHash();
    return;
  }

  if (hash.startsWith('module=')) {
    const moduleId = decodeURIComponent(hash.slice(7));
    const module = allLaunchableModules.value.find(item => item.id === moduleId);
    if (module) {
      openModule(module, { skipOpenPreference: true });
      clearNavigationHash();
    }
    return;
  }

  if (hash.startsWith('window=')) {
    const windowId = decodeURIComponent(hash.slice(7));
    const win = openWindows.find(item => item.id === windowId);
    if (win) {
      win.minimized = false;
      focusWindow(win.id);
      clearNavigationHash();
    }
    return;
  }

  if (hash.startsWith('panel=')) {
    const value = hash.slice(6);
    const separator = value.indexOf(':');
    if (separator > 0) {
      let moduleId = decodeURIComponent(value.slice(0, separator));
      let panel = decodeURIComponent(value.slice(separator + 1));
      if (moduleId === 'practiceScreen') {
        openModule(practiceScreenModule, { skipOpenPreference: true });
        clearNavigationHash();
        return;
      }
      if (moduleId === 'internship' && panel === 'baseFlows') {
        moduleId = 'companyManage';
        panel = 'baseFlows';
      }
      if (moduleId === 'message') openMessageCenter();
      let win = openWindows.find(item => item.module.id === moduleId);
      if (!win) {
        const module = allLaunchableModules.value.find(item => item.id === moduleId);
        if (module) {
          openModuleWindow(module, { reuse: true });
          win = openWindows.at(-1);
        }
      }
      if (win) {
        win.minimized = false;
        if (moduleId === 'companyManage' && isTeacherRole.value && ['baseVisits', 'baseVisitRecords', 'baseUsage'].includes(panel)) {
          if (!await loadInternshipOptions(true) || window.location.hash.slice(1) !== hash) return;
        }
        activateWindowPanel(win, panel);
        clearNavigationHash();
      }
    }
  }
}

function clearNavigationHash() {
  history.replaceState(null, '', window.location.pathname + window.location.search);
}

function isModuleFocused(moduleId) {
  const focused = openWindows.find(win => win.id === focusedWindowId.value);
  return focused?.module.id === moduleId && !focused.minimized;
}

function isModuleOpen(moduleId) {
  return openWindows.some(win => win.module.id === moduleId);
}

function syncOpenWindowModules() {
  openWindows.forEach((win) => {
    const module = allLaunchableModules.value.find(item => item.id === win.module.id);
    if (module) {
      win.module = module;
    }
  });
}

function activateWindowPanel(win, panel, projectMode = false) {
  if (!win) {
    return;
  }
  win.directivesOpen = false;
  if (isPracticeModule(win.module.id)) {
    const state = practiceState.practice;
    const reload = win.panel === panel && state.projectMode !== projectMode;
    state.projectMode = projectMode === true;
    state.message = '';
    if (reload) loadPracticePanel(win.module.id, panel, 1);
  }
  if (win.module.id === 'message') {
    if (panel === 'approvals') showWorkflowInbox(0, true);
    else {
      assistantVisible.value = panel === 'assistant';
      workflowInboxVisible.value = false;
    }
  }
  if (win.module.id === 'socialPractice') {
    if (panel === 'teachers') panel = 'participants';
    if (panel === 'projects') panel = 'centralized';
    if (panel === 'declarations') panel = 'distributed';
  }
  if (win.module.id === 'config') {
    panel = normalizeConfigPanel(panel);
  }
  if (win.module.id === 'internship') {
    panel = normalizeInternshipPanel(panel);
  }
  if (win.module.id === 'stat' && !visibleStatReports.value.some(item => item.key === panel)) return;
  if (win.module.id === 'companyManage') {
    panel = normalizeBaseManagementPanel(panel);
  }
  win.panel = panel;
  focusWindow(win.id);
}

function focusLogin() {
  loginNameInput.value?.focus();
}

function applyRegisterOptions(data = {}) {
  const roles = (data.roles || []).filter(role => ['student', 'teacher'].includes(role.role_type));
  registerState.enabled = data.enabled === true;
  registerState.roles = roles;
  if (roles.length && !roles.some(role => role.role_type === registerForm.role_type)) {
    registerForm.role_type = roles[0].role_type;
  }
  if (!registerState.enabled) {
    registerState.open = false;
  }
}

async function loadRegisterOptions() {
  registerState.message = '';
  try {
    applyRegisterOptions(await fetchRegisterOptions());
  } catch (error) {
    registerState.enabled = false;
    registerState.open = false;
  }
}

function toggleRegisterForm() {
  registerState.open = !registerState.open;
  registerState.message = '';
}

function resetAuthenticatedWorkspace() {
  closeFilePreview();
  keyword.value = '';
  completedModuleTours.clear();
  resetAdminState();
  resetProfileState();
  resetMessageState();
  resetInternshipState();
  resetFavoriteState();
  openWindows.splice(0);
  focusedWindowId.value = null;
}

async function withWorkspaceTransition(action) {
  if (activeWorkspaceTransition) throw new Error('正在切换登录会话，请稍候');
  const transition = { loading: startupState.loading, identity: workspaceIdentityKey.value };
  activeWorkspaceTransition = transition;
  workspaceFrozen.value = true;
  startupState.loading = true;
  startupState.error = '';
  invalidateSessionRequests();
  guideReadVersion++;
  guideAdminVersion++;
  guideState.visible = false;
  guideState.loading = false;
  guideAdminState.dialogVisible = false;
  guideAdminState.loading = false;
  internshipState.loading = false;
  workspaceSourceEpoch.value++;
  closeDesktopTransient();
  closeFilePreview();
  try {
    await nextTick();
    await waitForPendingRefresh();
    return await action();
  } catch (error) {
    workspaceFrozen.value = true;
    workspaceSourceEpoch.value++;
    try {
      await load();
      if (permissionState.error) throw new Error(permissionState.error);
      if (workspaceIdentityKey.value !== transition.identity) resetAuthenticatedWorkspace();
      await wechatBinding.refresh();
      workspaceFrozen.value = false;
      if (isLoggedIn.value && !wechatBlocked.value) {
        loadDesktopData();
      }
    } catch (sessionError) {
      permissionState.context = {};
      permissionState.menus = [];
      permissionState.permissions = [];
      permissionState.dataScope = null;
      startupState.error = sessionError.message || '读取登录会话失败，请重试';
    }
    throw error;
  } finally {
    if (activeWorkspaceTransition === transition) {
      workspaceFrozen.value = false;
      startupState.loading = transition.loading;
      activeWorkspaceTransition = null;
    }
  }
}

async function submitRegister() {
  if (!registerState.enabled || registerState.loading) {
    return;
  }
  if (!registerForm.name.trim() || !registerForm.login_name.trim() || !registerForm.password.trim()) {
    registerState.message = '姓名、账号和密码不能为空';
    return;
  }

  registerState.loading = true;
  registerState.message = '';
  try {
    await withWorkspaceTransition(async () => {
      await registerAccount({
        ...registerForm,
        client: 'WEB',
      });
      registerState.open = false;
      await onFreshAuthentication();
    });
  } catch (error) {
    registerState.message = error.message;
  } finally {
    registerForm.password = '';
    registerState.loading = false;
  }
}

async function submitLogin() {
  passwordVisible.value = false;
  if (loginState.loading || loginCaptcha.state.loading) {
    return;
  }
  if (!loginForm.login_name.trim() || !loginForm.password) { loginState.message = '请输入账号和密码'; return; }
  if (!(await loginCaptcha.ready())) { loginState.message = loginCaptcha.state.error; return; }
  loginState.loading = true;
  loginState.message = '';
  try {
    await withWorkspaceTransition(async () => {
      await loginApi({
        login_name: loginForm.login_name,
        password: loginForm.password,
        client: 'WEB',
        ...loginCaptcha.payload(),
      });
      loginCaptcha.clear();
      await onFreshAuthentication();
    });
  } catch (error) {
    loginCaptcha.accept(error);
    loginState.message = error.message;
  } finally {
    loginForm.password = '';
    loginState.loading = false;
  }
}

async function onFreshAuthentication() {
  if (pendingSsoResume.value && finishSsoResume()) return;
  if (activeWorkspaceTransition) await refreshAuthenticatedSession(true);
  else await withWorkspaceTransition(() => refreshAuthenticatedSession(true));
}

async function openConnectionEntry(action) {
  loginForm.password = '';
  loginCaptcha.clear();
  loginInConnectionWindow.value = true;
  window.addEventListener('focus', resumeLoginPanel, { once: true });
  try {
    await window.__PRACTICAL_DESKTOP__.windowControls(action);
  } catch (error) {
    window.removeEventListener('focus', resumeLoginPanel);
    resumeLoginPanel();
    loginState.message = error.message || '请通过客户端菜单打开连接设置';
  }
}

function resumeLoginPanel(event) {
  loginInConnectionWindow.value = false;
  const method = event?.detail;
  if (isLoggedIn.value || !['wechat', 'iam'].includes(method)) return;
  loginMethod.value = method;
  if (method === 'iam' && !iamOptions.available) loadIamOptions();
}

function closeLoginHelp(event) {
  const details = event.currentTarget.closest('details');
  details.open = false;
  details.querySelector('summary').focus();
}

function selectLoginMethod(method) {
  if (method === 'password' && isDesktopShell && !pendingSsoResume.value && !cliEntryMode.value) return openConnectionEntry('connection');
  loginMethod.value = method;
  if (method === 'password') nextTick(focusLogin);
}

async function refreshAuthenticatedSession(resetWorkspace = false) {
  if (resetWorkspace) {
    resetAuthenticatedWorkspace();
    permissionState.context = {};
  }

  await load();
  if (permissionState.error) throw new Error(permissionState.error);
  await wechatBinding.refresh();
  workspaceFrozen.value = false;
  if (wechatBlocked.value) return;
  loadDesktopData();
  handleHashNavigation();
}

function loadDesktopData() {
  loadDesktopShortcuts();
  loadMessageSummary();
  loadProfile();
  if (hasPermission('config:user')) loadSwitchableAccounts();
}


const switchAccountsLoading = ref(false);
let switchAccountsRequestVersion = 0;
let switchAccountsController = null;
let switchAccountsLoadedAt = 0;

watch(workspaceContextKey, () => {
  applyWechatConfig({});
  Object.assign(wechatProxy, { loadedFor: '', loading: false, message: '' });
  switchAccountsRequestVersion++;
  switchAccountsController?.abort();
  switchAccountsController = null;
  switchAccountsLoadedAt = 0;
  switchAccountsLoading.value = false;
  switchAccountState.open = false;
  switchAccountState.items = [];
  switchAccountState.roles = [];
  switchAccountState.singleRole = false;
  switchAccountState.message = '';
}, { flush: 'sync' });

onBeforeUnmount(() => { switchAccountsRequestVersion++; switchAccountsController?.abort(); });

function handleNativeProfileMenuOpen(open) {
  nativeProfileMenuOpen.value = open;
  refreshProfileMenuAccounts(open);
}

function handleWebProfileMenuOpen(open) {
  webProfileMenuOpen.value = open;
  refreshProfileMenuAccounts(open);
}

function refreshProfileMenuAccounts(open) {
  if (open && isLoggedIn.value && !switchAccountsLoading.value && !switchAccountState.loading && Date.now() - switchAccountsLoadedAt >= 60000) loadSwitchableAccounts();
}

async function loadSwitchableAccounts() {
  const version = ++switchAccountsRequestVersion;
  switchAccountsController?.abort();
  switchAccountsController = null;
  if (!isLoggedIn.value) {
    switchAccountState.open = false;
    switchAccountState.items = [];
    switchAccountState.roles = [];
    switchAccountState.message = '';
    switchAccountsLoading.value = false;
    return;
  }

  const source = workspaceContextKey.value;
  const controller = new AbortController();
  switchAccountsController = controller;
  const current = () => version === switchAccountsRequestVersion && isLoggedIn.value && !workspaceFrozen.value && source === workspaceContextKey.value;
  switchAccountsLoading.value = true;
  switchAccountState.message = '';
  try {
    const data = await fetchSwitchableAccounts({ signal: controller.signal, isCurrent: current, refreshOnUnauthorized: false });
    if (!current()) return;
    switchAccountState.items = data.accounts || [];
    switchAccountState.roles = data.roles || [];
    switchAccountState.singleRole = !Array.isArray(data.roles);
    switchAccountsLoadedAt = Date.now();
    if (!switchableLoginAccounts.value.length) {
      switchAccountState.open = false;
    }
  } catch (error) {
    if (!current()) return;
    switchAccountState.open = false;
    switchAccountState.items = [];
    switchAccountState.roles = [];
    switchAccountState.message = error.message;
  } finally {
    if (version === switchAccountsRequestVersion) switchAccountsLoading.value = false;
    if (switchAccountsController === controller) switchAccountsController = null;
  }
}

function toggleSwitchAccountMenu() {
  if (switchAccountState.loading || switchAccountsLoading.value || !switchableLoginAccounts.value.length) {
    switchAccountState.open = false;
    return;
  }
  switchAccountState.open = !switchAccountState.open;
}

function switchLoginRole(roleId) {
  if (roleId === Number(permissionState.context.role_id) || !switchAccountState.roles.some(item => item.id === roleId)) return;
  return switchLoginAccount(permissionState.context.account_id, roleId);
}

async function switchLoginAccount(accountId, roleId) {
  const targetId = Number(accountId || 0);
  if (!targetId || (!roleId && targetId === Number(permissionState.context.account_id)) || switchAccountState.loading || switchAccountsLoading.value) {
    switchAccountState.open = false;
    return;
  }

  switchAccountState.loading = true;
  switchAccountState.open = false;
  switchAccountState.message = '';
  try {
    await withWorkspaceTransition(async () => {
      await wechatBinding.cancelScan();
      await switchAccount({
        account_id: targetId,
        role_id: roleId,
        client: 'WEB',
      });
      if (roleId) {
        if (schoolDemo.selection) resetSchoolDemo();
        clearNavigationHash();
      }
      await refreshAuthenticatedSession(true);
    });
    if (roleId) ElMessage.success(`已切换为${roleText.value}`);
    else switchAccountState.message = `已切换为 ${operatorName.value}`;
  } catch (error) {
    switchAccountState.message = error.message;
    if (roleId) ElMessage.error(error.message);
  } finally {
    switchAccountState.loading = false;
  }
}

function switchAccountName(account) {
  return account?.name || account?.login_name || '未命名账号';
}

function switchAccountMeta(account) {
  const roleName = account?.role_name || roleTypeNames[account?.role_type] || account?.role_type || '未分配角色';
  const loginName = account?.login_name ? ` / ${account.login_name}` : '';
  return `${roleName}${loginName}`;
}

async function consumeUrlPasskey() {
  const params = new URLSearchParams(window.location.search);
  const passkey = params.get('passkey') || params.get('login_key');
  if (!passkey) {
    return false;
  }
  params.delete('passkey');
  params.delete('login_key');
  const query = params.toString();
  history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);

  loginState.loading = true;
  loginState.message = '';
  try {
    await withWorkspaceTransition(() => passkeyLogin({
      passkey,
      client: 'WEB',
    }));
    return true;
  } catch (error) {
    loginState.message = error.message;
    return false;
  } finally {
    loginState.loading = false;
  }
}

async function submitLogout() {
  if (loginState.loading) {
    return;
  }
  loginState.loading = true;
  loginState.message = '';
  try {
    await withWorkspaceTransition(async () => {
      await wechatBinding.cancelScan();
      await logoutApi();
      resetAuthenticatedWorkspace();
      switchAccountState.items = [];
      switchAccountState.roles = [];
      switchAccountState.message = '';
      desktopLauncherState.items = [];
      desktopLauncherState.message = '';
      permissionState.context = {};
      await load();
      if (permissionState.error) throw new Error(permissionState.error);
      workspaceFrozen.value = false;
      await loadLoginPageSettings();
      loginMethod.value = loginPageState.default_login_method;
      loadRegisterOptions();
      await loadIamOptions();
    });
  } catch (error) {
    loginState.message = error.message;
  } finally {
    loginForm.password = ''; registerForm.password = '';
    loginState.loading = false;
  }
}

function emptyProfile() {
  return {
    ...readWallpaperCache(),
    name: '',
    avatar: '',
    mobile: '',
    mobile_verified: false,
    email: '',
    notify: {
      system: true,
      wechat: true,
      email: false,
      sms: false,
    },
    wechat_quiet: {
      start: '00:00',
      end: '24:00',
    },
  };
}

function emptyPasswordForm() {
  return {
    current_password: '',
    new_password: '',
    confirm_password: '',
  };
}

function schoolWallpaperSelection() {
  return { wallpaper_mode: 'school', wallpaper_id: null, wallpaper: 'default',
    wallpaper_url: localTheme.look.schoolWallpaper.value, personal_appearance_revision: localTheme.look.personalRevision.value };
}

function readWallpaperCache() {
  try {
    const account = permissionState.context.account_id;
    if (account && localTheme.look.personalAllowed.value) {
      const key = [wallpaperCacheKey, publicSchoolOrigin, permissionState.context.school_database_id, account].join(':');
      const data = JSON.parse(localStorage.getItem(key));
      if (data && localTheme.look.allowsSelection(data.personal_appearance_revision)) {
        return { wallpaper_mode: data.wallpaper_mode || 'school', wallpaper_id: data.wallpaper_id || null,
          wallpaper: data.wallpaper || 'default', wallpaper_url: data.wallpaper_url || '',
          personal_appearance_revision: data.personal_appearance_revision ?? 0 };
      }
    }
  } catch {}
  return schoolWallpaperSelection();
}

function cacheWallpaper() {
  try {
    const account = permissionState.context.account_id;
    if (!account) return;
    const key = [wallpaperCacheKey, publicSchoolOrigin, permissionState.context.school_database_id, account].join(':');
    localStorage.setItem(key, JSON.stringify({
      wallpaper_mode: profileState.form.wallpaper_mode,
      wallpaper_id: profileState.form.wallpaper_id,
      wallpaper: profileState.form.wallpaper,
      wallpaper_url: profileState.form.wallpaper_url,
      personal_appearance_revision: profileState.form.personal_appearance_revision,
    }));
  } catch {}
}

function emptyMenu() {
  return {
    id: null,
    parent_id: 0,
    name: '',
    code: '',
    path: '',
    url: '',
    platform: 'both',
    type: 'menu',
    sort: 0,
    icon: '',
    is_module: 'false',
    module_key: '',
    icon_url: '',
    icon_file_id: null,
    visible: 'true',
    status: 'enabled',
  };
}

function applyMenusData(data) {
  adminState.menus = normalizeMenuTree(data.menus || []);
  adminState.menu.items = data.items || [];
  setMenuTreeExpanded(adminState.menu.expanded);
}

function normalizeMenuTree(items, depth = 1) {
  return items.map(item => ({
    ...item,
    depth,
    children: normalizeMenuTree(item.children || [], depth + 1),
  }));
}

function selectableParentMenus(nodes) {
  return nodes
    .filter(node => node.id !== adminState.menu.editing.id && node.type !== 'button')
    .map(node => ({
      ...node,
      name: `${node.name}（${menuNodeKind(node)}）`,
      children: selectableParentMenus(node.children || []),
    }));
}

function menuNodeKind(node) {
  if (Number(node.parent_id || 0) === 0) {
    return '主菜单';
  }
  if (node.type === 'button') {
    return '按钮';
  }
  if (node.type === 'list' || (node.children || []).some(child => child.type === 'button')) {
    return '列表';
  }
  return '菜单';
}

function menuNodeTypeText(type) {
  const names = {
    directory: '目录',
    menu: '菜单',
    list: '列表',
    button: '按钮',
  };
  return names[type] || type || '-';
}

function filterMenuTree() {
  activeMenuTree()?.filter(adminState.menu.keyword || '');
}

function filterMenuNode(value, data) {
  const keywordValue = String(value || '').trim().toLowerCase();
  if (!keywordValue) {
    return true;
  }
  return [
    data.name,
    data.code,
    data.path,
    data.url,
    menuNodeTypeText(data.type),
    data.platform,
  ].filter(Boolean).some(item => String(item).toLowerCase().includes(keywordValue));
}

async function setMenuTreeExpanded(expanded) {
  adminState.menu.expanded = expanded;
  adminState.menu.keyword = '';
  adminState.menu.expandedKeys = expanded ? menuTreeNodeIds(adminState.menus) : [];
  adminState.menu.treeKey += 1;
  await nextTick();
  const tree = activeMenuTree();
  if (tree?.$el) {
    tree.$el.scrollTop = 0;
  }
  tree?.filter('');
}

function menuTreeNodeIds(nodes) {
  return (nodes || []).flatMap(node => [
    node.id,
    ...menuTreeNodeIds(node.children || []),
  ]).filter(Boolean);
}

function menuModuleChildren(menuId) {
  if (!menuId) {
    return [];
  }
  return (permissionState.menus || [])
    .filter(item => Number(item.parent_id || 0) === Number(menuId) && item.visible !== 'false')
    .filter(item => ['directory', 'menu', 'list'].includes(item.type || 'menu'));
}

function openMenuModuleChild(item) {
  const module = menuModuleItems.value.find(entry => entry.menuId === item.id);
  if (module && desktopModuleExternalUrl(module)) {
    openModule(module);
    return;
  }
  if (item?.url) {
    window.open(backendUrl(item.url), '_blank', 'noopener,noreferrer');
    return;
  }
  if (item?.path && /^https?:\/\//i.test(item.path)) {
    window.open(item.path, '_blank', 'noopener,noreferrer');
    return;
  }
  if (item?.path) {
    window.location.hash = item.path.startsWith('#') ? item.path : `#${item.path.replace(/^\/+/, '')}`;
  }
}

function activeMenuTree() {
  const tree = menuTreeRef.value;
  return Array.isArray(tree) ? tree.at(-1) : tree;
}

function selectMenu(row) {
  adminState.menu.selected = row;
  adminState.menu.message = '';
}

function openMenuDialog(row = null, parent = null) {
  if (row) {
    editMenu(row);
    adminState.menu.dialogMode = 'edit';
  } else {
    newMenu(parent);
    adminState.menu.dialogMode = 'create';
  }
  adminState.menu.dialogVisible = true;
}

function closeMenuDialog() {
  adminState.menu.dialogVisible = false;
}

function userRolesText(row) {
  if (!row?.roles?.length) return row?.role_name || roleTypeNames[row?.role_type] || '-';
  return row.roles.map(role => role.name + (row.roles.length > 1 && Number(role.id) === Number(row.role_id) ? '（默认）' : '')).join('、');
}

function isOwnAccount(id) {
  const context = permissionState.context;
  return Boolean(id) && [context.account_id, context.actor_account_id, context.impersonator_account_id].some(item => Number(item) === Number(id));
}

function canChangeRoles(row) {
  return row.role_editable !== false && !isOwnAccount(row.id) && canMaintainUser(row);
}

function isScopedRole(role) {
  return ['college_admin', 'profession_admin'].includes(role?.role_type);
}

function userRoleProfile(row = {}) {
  return {
    student_num: row.student_num || '',
    teacher_num: row.teacher_num || '',
    grade_id: row.grade_id || null,
    graduation_cohort_id: row.graduation_cohort_id || null,
    dep_id: row.dep_id || null,
    profession_id: row.profession_id || null,
    class_id: row.class_id || null,
    class_num: row.class_num || '',
    company_id: row.company_id || null,
    cate_id: row.cate_id || null,
  };
}

function emptyUserForm(row = {}) {
  const roleIds = row.role_ids?.map(Number) || (row.role_id ? [Number(row.role_id)] : []);
  return {
    id: row.id || null,
    name: row.name || '',
    login_name: row.login_name || '',
    role_id: Number(row.role_id) || null,
    role_ids: roleIds,
    role_profiles: Object.fromEntries(roleIds.map(id => [id, userRoleProfile(row.role_profiles?.[id] || (id === Number(row.role_id) ? row : {}))])),
    mobile: row.mobile || '',
    email: row.email || '',
    status: row.status || 'enabled',
    password: '',
  };
}

function emptyUserDetail() {
  return {
    account: null,
    boundAccounts: [],
    wechatAccounts: [],
    logs: [],
  };
}

function manageableUserRoles() {
  return adminState.roles.filter(role => permissionState.context.role_type === 'super_admin' || role.role_type !== 'super_admin');
}

function handleUserRoleChange() {
  const form = userAdminState.editing;
  if (!form.role_ids.includes(form.role_id)) form.role_id = form.role_ids[0] || null;
  for (const role of editingRoles.value) {
    if (form.role_profiles[role.id]) continue;
    const same = ['student', 'teacher'].includes(role.role_type)
      && adminState.roles.find(item => item.role_type === role.role_type && form.role_profiles[item.id]);
    form.role_profiles[role.id] = same ? form.role_profiles[same.id] : userRoleProfile();
  }
}

function handleUserAcademicChange(profile, field) {
  const { grade_id, dep_id, profession_id, class_id } = profile;
  const values = { grade_id, dep_id, profession_id, class_id };
  normalizeFilterCascade(values, adminState.options, field);
  if ((class_id && !values.class_id) || field === 'class_id') {
    const selected = adminState.options.classes.find(item => sameFilterValue(item.class_id, values.class_id));
    profile.class_num = selected?.class_num || '';
  }
  Object.assign(profile, values);
}

function canMaintainUser(row) {
  return permissionState.context.role_type === 'super_admin' || (row.role_type !== 'super_admin' && !row.roles?.some(role => role.role_type === 'super_admin'));
}

function canGenerateLoginPasskey(row) {
  if (!row || isOwnAccount(row.id) || !canMaintainUser(row)) return false;
  const roleType = permissionState.context.role_type;
  if (['super_admin', 'school_admin'].includes(roleType)) return true;
  return ['college_admin', 'profession_admin'].includes(roleType)
    && (row.roles || [row]).every(role => ['teacher', 'student'].includes(role.role_type));
}

async function openUserDialog(row = null) {
  const session = workspaceContextKey.value;
  const ready = await loadAdminFoundation();
  if (session !== workspaceContextKey.value || !canManageConfig.value) return;
  if (!ready) return ElMessage.warning('读取角色和组织选项失败，请重试');
  userAdminState.roleEditable = !row || canChangeRoles(row);
  userAdminState.singleRole = row ? !row.role_ids : switchAccountState.singleRole;
  userAdminState.editing = emptyUserForm(row || {});
  for (const { profile, roles } of editingProfiles.value) {
    for (const role of roles) userAdminState.editing.role_profiles[role.id] = profile;
  }
  userAdminState.originalProfiles = Object.fromEntries(Object.entries(userAdminState.editing.role_profiles).map(([id, profile]) => [id, { ...profile }]));
  userAdminState.message = '';
  userAdminState.dialogVisible = true;
}

function closeUserDialog() {
  userAdminState.dialogVisible = false;
}

async function saveUserConfig() {
  if (!canManageConfig.value || userAdminState.loading) {
    return;
  }

  const form = userAdminState.editing;
  if (!form.role_ids.length || !form.role_ids.includes(form.role_id) || editingRoles.value.length !== form.role_ids.length) {
    userAdminState.message = '请选择有效的所属角色和默认角色';
    return;
  }
  const profiles = {};
  if (!editingOwnAccount.value) {
    for (const { role, profile, roles } of editingProfiles.value) {
      const changed = roles.filter(item => Object.keys(profile).some(key => profile[key] !== userAdminState.originalProfiles[item.id]?.[key]));
      if (!changed.length) continue;
      if (role.role_type !== 'enterprise' && !profile.dep_id) {
        userAdminState.message = `请为${role.name}选择所属学院`;
        return;
      }
      if (['profession_admin', 'student'].includes(role.role_type) && !profile.profession_id) {
        userAdminState.message = `请为${role.name}选择所属专业`;
        return;
      }
      for (const item of changed) profiles[item.id] = profile;
    }
  }
  userAdminState.loading = true;
  userAdminState.message = '';
  try {
    const data = await saveAdminAccount(userAdminState.singleRole
      ? { ...form, ...form.role_profiles[form.role_id] }
      : { ...form, role_profiles: profiles });
    if (data?.initial_password) {
      await copyText(data.initial_password);
      userAdminState.message = `已保存，初始密码已复制：${data.initial_password}`;
    } else {
      userAdminState.message = '已保存';
    }
    userAdminState.dialogVisible = false;
    userAdminState.loading = false;
    await Promise.all([
      loadUserAccounts(userAdminState.pagination.page || 1),
      loadAdminFoundation(true),
    ]);
  } catch (error) {
    userAdminState.message = error.message;
  } finally {
    userAdminState.loading = false;
  }
}

async function toggleUserStatus(row) {
  if (!row || userAdminState.loading) {
    return;
  }
  const nextStatus = row.status === 'enabled' ? 'disabled' : 'enabled';
  const text = nextStatus === 'enabled' ? '启用' : '停用';
  if (!window.confirm(`确认${text}账号 ${row.login_name || row.name}？`)) {
    return;
  }

  userAdminState.loading = true;
  userAdminState.message = '';
  try {
    await changeAdminAccountStatus({
      id: row.id,
      status: nextStatus,
    });
    userAdminState.message = `已${text}`;
    userAdminState.loading = false;
    await Promise.all([
      loadUserAccounts(userAdminState.pagination.page || 1),
      loadAdminFoundation(true),
    ]);
  } catch (error) {
    userAdminState.message = error.message;
  } finally {
    userAdminState.loading = false;
  }
}

function openResetPasswordDialog(row) {
  userAdminState.passwordForm = {
    id: row.id,
    name: `${row.name || '-'} / ${row.login_name || '-'}`,
    password: '',
  };
  userAdminState.message = '';
  userAdminState.passwordDialogVisible = true;
}

function closeResetPasswordDialog() {
  userAdminState.passwordDialogVisible = false;
}

async function resetUserPassword() {
  if (!userAdminState.passwordForm.id || userAdminState.loading) {
    return;
  }
  if (!String(userAdminState.passwordForm.password || '').trim()) {
    userAdminState.message = '请输入新密码';
    return;
  }

  userAdminState.loading = true;
  userAdminState.message = '';
  try {
    await resetAdminAccountPassword({
      id: userAdminState.passwordForm.id,
      password: userAdminState.passwordForm.password,
    });
    userAdminState.message = '密码已重置';
    userAdminState.passwordDialogVisible = false;
  } catch (error) {
    userAdminState.message = error.message;
  } finally {
    userAdminState.loading = false;
  }
}

async function clearCurrentTestData() {
  if (permissionState.context.role_type !== 'super_admin' || dataManageState.clearLoading
    || ['queued', 'processing'].includes(dataManageState.task?.status)) {
    return;
  }
  if (!dataManageState.clearAllowed) {
    dataManageState.message = '当前不是测试环境，禁止清除测试数据';
    return;
  }
  if (!dataManageState.selectedScopes.length) {
    dataManageState.message = '请至少选择一个清理范围';
    return;
  }
  const confirmation = window.prompt('该操作会异步清理选中的测试数据。请输入 CLEAR_TEST_DATA 确认：');
  if (confirmation !== 'CLEAR_TEST_DATA') {
    dataManageState.message = '已取消或确认文本不正确';
    return;
  }

  dataManageState.clearLoading = true;
  dataManageState.message = '';
  try {
    const data = await createDataCleanupTask({
      confirmation,
      scopes: dataManageState.selectedScopes,
      preserve_edu_data: dataManageState.preserveEduData,
    });
    dataManageState.task = data.task || null;
    dataManageState.message = '清理任务已提交，可在本页查看进度';
    pollDataCleanupTask();
  } catch (error) {
    dataManageState.message = error.message;
    dataManageState.clearLoading = false;
  }
}

function cleanupStatusName(status) {
  return { queued: '排队中', processing: '清理中', completed: '已完成', failed: '执行失败' }[status] || status || '未开始';
}

function pollDataCleanupTask() {
  if (cleanupPollTimer) clearTimeout(cleanupPollTimer);
  const taskId = Number(dataManageState.task?.id || 0);
  if (!taskId) return;
  cleanupPollTimer = setTimeout(async () => {
    try {
    const data = await fetchDataCleanupTask(taskId);
      dataManageState.task = data.task || dataManageState.task;
      if (['completed', 'failed'].includes(dataManageState.task?.status)) {
        dataManageState.clearLoading = false;
        dataManageState.message = dataManageState.task.status === 'completed'
          ? `清理完成，影响 ${dataManageState.task.affected_rows || 0} 行`
          : (dataManageState.task.error_message || '清理任务执行失败');
        dataManageState.clearLoading = false;
        await loadAdminFoundation(true);
        await refreshFavoriteShortcuts();
        return;
      }
      pollDataCleanupTask();
    } catch (error) {
      dataManageState.message = error.message;
      dataManageState.clearLoading = false;
    }
  }, 1000);
}

async function loadDataCleanupOptions() {
  try {
    const data = await fetchDataCleanupOptions();
    dataManageState.options = data.items || [];
    if (!dataManageState.selectedScopes.length) {
      dataManageState.selectedScopes = dataManageState.options.map(item => item.key);
    }
  } catch (error) {
    dataManageState.message = error.message;
  }
}

async function loadDataEnvironment() {
  if (!['super_admin', 'school_admin'].includes(permissionState.context.role_type) || dataManageState.environmentLoading) {
    return;
  }

  dataManageState.environmentLoading = true;
  dataManageState.message = '';
  try {
    const data = await fetchDataEnvironment();
    dataManageState.mode = data.mode || 'production';
    dataManageState.isTest = data.is_test === true;
    dataManageState.clearAllowed = data.clear_allowed === true;
    if (dataManageState.clearAllowed) await loadDataCleanupOptions();
  } catch (error) {
    dataManageState.mode = 'production';
    dataManageState.isTest = false;
    dataManageState.clearAllowed = false;
    dataManageState.message = error.message;
  } finally {
    dataManageState.environmentLoading = false;
  }
}

async function copyAdminLoginUrl(row) {
  if (!row?.id || userAdminState.passkeyLoadingId) {
    return;
  }

  userAdminState.passkeyLoadingId = row.id;
  userAdminState.message = '';
  userAdminState.passkeyUrl = '';
  try {
    const data = await generateAdminLoginPasskey({
      id: row.id,
      client: 'WEB',
      return_url: frontendLoginReturnUrl(),
    });
    const url = data.login_url || buildPasskeyUrl(data.passkey);
    if (!url) {
      throw new Error('一键登录链接生成失败');
    }
    await copyText(url);
    userAdminState.passkeyUrl = url;
    userAdminState.message = `已复制 ${row.name || row.login_name || '账号'} 的一键登录链接，${data.expires_in || 600} 秒内有效`;
  } catch (error) {
    userAdminState.message = error.message;
  } finally {
    userAdminState.passkeyLoadingId = null;
  }
}

function frontendLoginReturnUrl() {
  return frontendPublicUrl();
}

function buildPasskeyUrl(passkey) {
  if (!passkey) {
    return '';
  }
  const url = new URL(frontendLoginReturnUrl());
  url.searchParams.set('passkey', passkey);
  return url.href;
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', 'readonly');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

async function openUserDetailDialog(row, mode) {
  userAdminState.detailMode = mode;
  userAdminState.detailDialogVisible = true;
  userAdminState.message = '';
  userAdminState.detail = emptyUserDetail();
  userAdminState.detailPagination = {
    page: 1,
    page_size: 20,
    total: 0,
  };
  await loadUserDetailData(row, 1);
}

async function loadUserDetailData(row, page = 1) {
  userAdminState.detailLoading = true;
  try {
    const data = await fetchAdminAccountDetail({
      ...userLogOrder.listSort,
      id: row.id,
      page,
      page_size: userAdminState.detailPagination.page_size || 20,
    });
    userAdminState.detail = {
      account: data.account || row,
      boundAccounts: data.bound_accounts || [],
      wechatAccounts: data.wechat_accounts || [],
      logs: data.operation_logs?.items || [],
    };
    userAdminState.detailPagination = {
      ...userAdminState.detailPagination,
      ...(data.operation_logs?.pagination || {}),
    };
  } catch (error) {
    userAdminState.message = error.message;
  } finally {
    userAdminState.detailLoading = false;
  }
}

async function loadUserDetailPage(page) {
  const account = userAdminState.detail.account;
  if (!account?.id) {
    return;
  }

  await loadUserDetailData(account, page);
}

async function unbindUserWechat(row) {
  const account = userAdminState.detail.account;
  const accountId = Number(row?.account_id || account?.id || 0);
  if (!canUnbindUserWechat.value || !accountId || !window.confirm('确认解除该账号的企业微信绑定？')) {
    return;
  }
  userAdminState.detailLoading = true;
  userAdminState.message = '';
  try {
    await unbindAdminWechat(accountId);
    await loadUserDetailData(account, userAdminState.detailPagination.page || 1);
    await loadUserAccounts(userAdminState.pagination.page || 1);
  } catch (error) {
    userAdminState.message = error.message;
    userAdminState.detailLoading = false;
  }
}

function closeUserDetailDialog() {
  userAdminState.detailDialogVisible = false;
}

function logPayloadText(payload) {
  if (!payload || typeof payload !== 'object') {
    return '-';
  }
  const path = payload.path || '';
  const status = payload.status_code ? `状态 ${payload.status_code}` : '';
  const duration = payload.duration_ms ? `${payload.duration_ms}ms` : '';
  return [path, status, duration].filter(Boolean).join(' / ') || '-';
}

function setUserFilter({ key, value }) {
  userAdminState.filters[key] = value ?? '';
  if (key === 'role_type') {
    if (!['teacher', 'student'].includes(value)) userAdminState.filters.dep_id = '';
    if (value !== 'student') {
      userAdminState.filters.profession_id = '';
      userAdminState.filters.class_id = '';
    }
  } else if (key === 'dep_id') {
    userAdminState.filters.profession_id = '';
    userAdminState.filters.class_id = '';
  } else if (key === 'profession_id') {
    userAdminState.filters.class_id = '';
  }
}

function resetUserFilters() {
  userAdminState.filters.keyword = '';
  userAdminState.filters.role_type = '';
  userAdminState.filters.status = 'all';
  userAdminState.filters.wechat_bound = 'all';
  userAdminState.filters.dep_id = '';
  userAdminState.filters.profession_id = '';
  userAdminState.filters.class_id = '';
  loadUserAccounts(1);
}

async function loadUserFilterRoles() {
  const current = ++userFilterRolesRequest;
  const sessionKey = userFilterSessionKey.value;
  userAdminState.filterOptionsError = '';
  try {
    const data = await fetchUserFilterOptions({ type: 'role' });
    if (current !== userFilterRolesRequest || sessionKey !== userFilterSessionKey.value) return;
    userAdminState.roleOptions = data.items.map(item => ({ label: item.label, value: item.id }));
  } catch (error) {
    if (current === userFilterRolesRequest && sessionKey === userFilterSessionKey.value && error.name !== 'AbortError') userAdminState.filterOptionsError = error.message;
  }
}

async function loadUserAccounts(page = 1) {
  if (!canViewUserAdmin.value) {
    return;
  }

  userAdminState.loading = true;
  userAdminState.message = '';
  userAdminState.listError = '';
  const current = ++userAccountsRequest;
  const sessionKey = userFilterSessionKey.value;
  userAccountsController?.abort();
  const controller = new AbortController();
  userAccountsController = controller;
  try {
    const data = await fetchAdminAccounts({
      page,
      page_size: userAdminState.pagination.page_size,
      ...userAdminState.filters,
    }, { signal: controller.signal });
    if (current !== userAccountsRequest || sessionKey !== userFilterSessionKey.value) return;
    userAdminState.items = data.accounts || [];
    userAdminState.pagination = {
      ...userAdminState.pagination,
      ...(data.pagination || {}),
    };
  } catch (error) {
    if (current === userAccountsRequest && sessionKey === userFilterSessionKey.value && error.name !== 'AbortError') {
      userAdminState.listError = error.message + (userAdminState.items.length ? ' 当前仍显示上次查询结果。' : '');
      userAdminState.retryPage = page;
    }
  } finally {
    if (current === userAccountsRequest) {
      userAdminState.loading = false;
      userAccountsController = null;
    }
  }
}

function newMenu(parent = null) {
  const parentId = parent?.id && parent.type !== 'button'
    ? parent.id
    : 0;
  adminState.menu.editing = {
    ...emptyMenu(),
    parent_id: parentId,
    type: defaultChildMenuType(parent),
  };
  adminState.menu.message = '';
}

function defaultChildMenuType(parent = null) {
  if (!parent) {
    return 'directory';
  }
  if (parent.type === 'directory') {
    return 'menu';
  }
  if (parent.type === 'menu') {
    return 'list';
  }
  if (parent.type === 'list') {
    return 'button';
  }

  return 'menu';
}

function editMenu(row) {
  adminState.menu.editing = {
    id: row.id,
    parent_id: Number(row.parent_id || 0),
    name: row.name || '',
    code: row.code || '',
    path: row.path || '',
    url: row.url || '',
    platform: row.platform || 'both',
    type: row.type || 'menu',
    sort: Number(row.sort || 0),
    icon: row.icon || '',
    is_module: row.is_module || 'false',
    module_key: row.module_key || '',
    icon_url: row.icon_url || '',
    icon_file_id: row.icon_file_id || null,
    visible: row.visible || 'true',
    status: row.status || 'enabled',
  };
  adminState.menu.message = '';
}

async function handleMenuIconSelected(file) {
  if (!file) {
    return;
  }
  if (!/\.(?:jpe?g|png|webp|gif)$/i.test(file.name)) {
    ElMessage.warning('请选择 JPG、PNG、WebP 或 GIF 格式的图标');
    return;
  }
  adminState.menu.iconUploading = true;
  adminState.menu.message = '';
  try {
    const data = await uploadMenuIcon(file);
    adminState.menu.editing.icon_url = data.url || '';
    adminState.menu.editing.icon_file_id = data.file_id || null;
  } catch (error) {
    adminState.menu.message = error.message;
  } finally {
    adminState.menu.iconUploading = false;
  }
}

async function saveMenuConfig() {
  adminState.menu.loading = true;
  adminState.menu.message = '';
  try {
    const isModule = adminState.menu.editing.is_module === 'true';
    const payload = {
      ...adminState.menu.editing,
      sort: Number(adminState.menu.editing.sort || 0),
      is_module: isModule ? 'true' : 'false',
      module_key: isModule ? String(adminState.menu.editing.module_key || '').trim() : '',
      icon_url: adminState.menu.editing.icon_url || '',
      icon_file_id: adminState.menu.editing.icon_file_id || null,
    };
    const data = await saveMenuApi(payload);
    applyMenusData(data);
    if (data.items?.length) {
      const saved = data.items.find(item => (payload.id && item.id === payload.id) || (item.name === payload.name && item.code === payload.code));
      if (saved) {
        editMenu(saved);
        adminState.menu.selected = saved;
      }
    }
    closeMenuDialog();
    adminState.menu.message = '菜单已保存，在线用户重新登录或会话到期后生效';
    await loadDesktopShortcuts();
    syncShortcutWorkspace();
  } catch (error) {
    adminState.menu.message = error.message;
  } finally {
    adminState.menu.loading = false;
  }
}

async function deleteMenuConfig(row) {
  if (!window.confirm(`确认删除菜单「${row.name}」？`)) {
    return;
  }

  adminState.menu.loading = true;
  adminState.menu.message = '';
  try {
    const data = await deleteMenuApi(row.id);
    applyMenusData(data);
    if (adminState.menu.editing.id === row.id || adminState.menu.selected?.id === row.id) {
      adminState.menu.selected = null;
      newMenu(null);
    }
    adminState.menu.message = '菜单已删除，在线用户重新登录或会话到期后生效';
  } catch (error) {
    adminState.menu.message = error.message;
  } finally {
    adminState.menu.loading = false;
  }
}

async function loadAdminFoundation(force = false) {
  if (!canManageConfig.value || wechatBlocked.value) return;
  const key = internshipFoundationSessionKey();
  if (!force && adminFoundationCache.key === key) {
    if (adminFoundationCache.promise) return adminFoundationCache.promise;
    if (Date.now() - adminFoundationCache.loadedAt < 60000) return true;
  }
  adminFoundationCache.loadedAt = 0;
  adminState.loading = true;
  const pending = (async () => {
    try {
      const [rolesData, menusData, optionsData] = await Promise.all([
        fetchAdminRoles(), fetchAdminMenus(), fetchAdminOptions(),
      ]);
      if (adminFoundationCache.promise !== pending || key !== internshipFoundationSessionKey()) return;
      adminState.roles = rolesData.roles || [];
      applyMenusData(menusData);
      adminState.options.accounts = [];
      adminState.options.departments = optionsData.departments || [];
      adminState.options.grades = optionsData.grades || [];
      adminState.options.graduationCohorts = optionsData.graduation_cohorts || [];
      adminState.options.internshipCategories = optionsData.internship_categories || [];
      adminState.options.professions = optionsData.professions || [];
      adminState.options.classes = optionsData.classes || [];
      adminState.options.companies = optionsData.companies || [];
      if (!adminState.roleMenus.role_id) adminState.roleMenus.role_id = adminState.roles[0]?.id || null;
      adminFoundationCache.loadedAt = Date.now();
      return true;
    } catch (error) {
      if (adminFoundationCache.promise === pending && key === internshipFoundationSessionKey()) {
        adminState.roleMenus.message = error.message;
        adminState.scope.message = error.message;
      }
    } finally {
      if (adminFoundationCache.promise === pending) {
        adminFoundationCache.promise = null;
        adminState.loading = false;
      }
    }
  })();
  adminFoundationCache.key = key;
  adminFoundationCache.promise = pending;
  return pending;
}

async function loadRolePermissions(refreshMenus = false) {
  const panel = adminState.roleMenus;
  const revision = ++roleMenuRequest;
  const session = internshipFoundationSessionKey();
  const roleId = panel.role_id;
  Object.assign(panel, { loaded_role_id: null, saved_menu_ids: [], menu_ids: [], permissions: [], loading: false, message: '' });
  if (!roleId || !canManageConfig.value) {
    return;
  }

  const current = () => revision === roleMenuRequest && session === internshipFoundationSessionKey() && panel.role_id === roleId;
  panel.loading = true;
  try {
    if (refreshMenus && !await loadAdminFoundation(true)) return;
    if (!current()) return;
    const data = await fetchRolePermissions(roleId);
    if (!current()) return;
    if (Number(data.role_id) !== Number(roleId)) throw new Error('返回的角色与所选角色不一致，请重新读取');
    panel.menu_ids = (data.menu_ids || []).map(Number);
    panel.saved_menu_ids = panel.menu_ids;
    panel.permissions = data.permissions || [];
    panel.loaded_role_id = roleId;
    panel.message = '';
  } catch (error) {
    if (current()) panel.message = error.message;
  } finally {
    if (current()) panel.loading = false;
  }
}

function updateRoleMenuSelection(_node, { checkedKeys }) {
  if (!roleMenusReady.value || adminState.roleMenus.saving) return;
  adminState.roleMenus.menu_ids = checkedKeys.map(Number);
}

async function saveRoleMenuConfig() {
  const panel = adminState.roleMenus;
  if (!roleMenusReady.value || panel.saving || !canManageConfig.value) return;
  if (panel.menu_ids.length === panel.saved_menu_ids.length && panel.menu_ids.every(id => panel.saved_menu_ids.includes(id))) {
    panel.message = '角色权限没有改动';
    return;
  }

  const roleId = panel.loaded_role_id;
  const revision = roleMenuRequest;
  const session = internshipFoundationSessionKey();
  const current = () => revision === roleMenuRequest && session === internshipFoundationSessionKey() && panel.role_id === roleId;
  panel.saving = true;
  panel.message = '';
  try {
    const data = await saveRoleMenus({
      role_id: roleId,
      menu_ids: panel.menu_ids,
    });
    if (!current()) return;
    if (Number(data.role_id) !== Number(roleId)) throw new Error('返回的角色与保存的角色不一致，请重新读取');
    panel.menu_ids = (data.menu_ids || []).map(Number);
    panel.saved_menu_ids = panel.menu_ids;
    panel.permissions = data.permissions || [];
    panel.message = '角色权限已保存，在线用户重新登录或会话到期后生效';
  } catch (error) {
    if (current()) panel.message = error.message;
  } finally {
    if (session === internshipFoundationSessionKey()) panel.saving = false;
  }
}

function handleScopeAccountChange(account) {
  adminState.scope.account = account;
  adminState.scope.role_id = account?.role_id || null;
  loadOrganizationScopeConfig();
}

async function loadOrganizationScopeConfig() {
  const revision = ++organizationScopeRequest;
  adminState.scope.scopes = [];
  adminState.scope.loadedScopes = '';
  adminState.scope.message = '';
  if (!adminState.scope.account_id || !scopeRole.value || !canManageConfig.value) {
    adminState.scope.loading = false;
    return;
  }

  adminState.scope.loading = true;
  adminState.scope.message = '';
  try {
    const data = await fetchOrganizationScopes({
      account_id: adminState.scope.account_id,
      role_id: adminState.scope.role_id,
    });
    if (revision !== organizationScopeRequest) return;
    adminState.scope.scopes = (data.organization_scopes || []).map(scopeRow);
    adminState.scope.loadedScopes = JSON.stringify(adminState.scope.scopes);
  } catch (error) {
    if (revision === organizationScopeRequest) adminState.scope.message = error.message;
  } finally {
    if (revision === organizationScopeRequest) adminState.scope.loading = false;
  }
}

function addScopeRow() {
  adminState.scope.scopes.push(scopeRow());
}

function removeScopeRow(row) {
  adminState.scope.scopes.splice(adminState.scope.scopes.indexOf(row), 1);
}

async function saveScopeConfig() {
  if (!scopeEditable.value || adminState.scope.loading) return;
  const rows = adminState.scope.scopes;
  if ((isScopedRole(scopeRole.value) && !rows.length) || (scopeDepartmentRequired.value && rows.some(row => !row.dep_id))) {
    adminState.scope.message = '请为每个组织范围选择学院';
    return;
  }
  if (scopeProfessionRequired.value && rows.some(row => !row.profession_id)) {
    adminState.scope.message = '请为每个组织范围选择专业';
    return;
  }
  const revision = ++organizationScopeRequest;
  adminState.scope.loading = true;
  adminState.scope.message = '';
  try {
    const payload = adminState.scope.scopes
      .map(scopePayload)
      .filter(scope => Object.values(scope).some(value => value !== null));
    const data = await saveOrganizationScopes({
      account_id: adminState.scope.account_id,
      role_id: adminState.scope.role_id,
      scopes: payload,
    });
    if (revision !== organizationScopeRequest) return;
    adminState.scope.scopes = (data.organization_scopes || []).map(scopeRow);
    adminState.scope.loadedScopes = JSON.stringify(adminState.scope.scopes);
    adminState.scope.message = '组织范围已保存，在线用户重新登录或会话到期后生效';
    if (userAdminState.items.some(row => Number(row.id) === Number(adminState.scope.account_id))) {
      loadUserAccounts(userAdminState.pagination.page);
    }
  } catch (error) {
    if (revision === organizationScopeRequest) adminState.scope.message = error.message;
  } finally {
    if (revision === organizationScopeRequest) adminState.scope.loading = false;
  }
}

function scopeRow(row = {}) {
  return {
    dep_id: row.dep_id ? String(row.dep_id) : '',
    profession_id: row.profession_id ? String(row.profession_id) : '',
    class_id: row.class_id ? String(row.class_id) : '',
    company_id: row.company_id ? String(row.company_id) : '',
    cate_id: row.cate_id ? String(row.cate_id) : '',
  };
}

function scopePayload(row) {
  return {
    dep_id: row.dep_id || null,
    profession_id: row.profession_id || null,
    class_id: row.class_id || null,
    company_id: row.company_id || null,
    cate_id: row.cate_id || null,
  };
}

function createArchiveState(type) {
  return {
    type,
    items: [],
    filters: {
      keyword: '',
      filter_flag: 'all',
      ...(type === 'department' ? { filter_teaching: 'all' } : {}),
    },
    pagination: {
      page: 1,
      page_size: 20,
      total: 0,
    },
    editing: emptyArchiveItem(type),
    dialogVisible: false,
    loading: false,
    importing: false,
    message: '',
  };
}

function archiveDefinition(type) {
  return archiveDefinitions.find(item => item.type === type) || archiveDefinitions[0];
}

function archiveStateByType(type) {
  return archiveStates[type] || archiveStates.department;
}

function archiveTypeForWindow(win) {
  return archiveManageModules[win.module.id] || archiveManagePanels[win.panel] || 'department';
}

function archiveStateForWindow(win) {
  return archiveStateByType(archiveTypeForWindow(win));
}

function archiveDefinitionForWindow(win) {
  return archiveDefinition(archiveTypeForWindow(win));
}

function archiveFieldsForWindow(win) {
  return archiveDefinitionForWindow(win).fields;
}

function archiveIdFieldForWindow(win) {
  return archiveDefinitionForWindow(win).idField;
}

function archiveTableFieldsForWindow(win) {
  return archiveFieldsForWindow(win).filter(field => field.key !== 'sort');
}

const orderedDepartments = computed(() => orderedRows(archiveStates.department.items, archiveStates.department.filters));

function sortArchive(type, sort) {
  Object.assign(archiveStateByType(type).filters, sort);
  if (type !== 'department') loadArchiveItems(type, 1);
}

function archiveRequestParams(type, page = null) {
  const state = archiveStateByType(type);
  if (type === 'department') return { all_departments: 1, ...state.filters, list_filters: '' };
  return {
    page: page || state.pagination.page || 1,
    page_size: state.pagination.page_size || 20,
    keyword: state.filters.keyword,
    filter_flag: state.filters.filter_flag || 'all',
    list_filters: state.filters.list_filters || '',
    sort_by: state.filters.sort_by,
    sort_dir: state.filters.sort_dir,
  };
}

function applyArchivePage(type, data = {}) {
  const state = archiveStateByType(type);
  state.items = data.items || [];
  state.pagination = {
    ...state.pagination,
    ...(data.pagination || {}),
  };
}

function archiveKeywordPlaceholder(type) {
  return {
    department: '学院名称、简称、代码',
    grade: '年级名称',
    graduation_cohort: '毕业届次名称、年份',
    internship_category: '实习类别名称、代码',
    profession: '专业名称、简称、代码',
    class: '班级名称、简称、班号',
    company: '基地名称、信用代码、联系人',
  }[type] || '关键词';
}

function resetArchiveFilters(type) {
  const state = archiveStateByType(type);
  state.filters.keyword = '';
  state.filters.filter_flag = 'all';
  state.filters.list_filters = '';
  if (type === 'department') state.filters.filter_teaching = 'all';
  state.pagination.page = 1;
  loadArchiveItems(type, 1);
}

function emptyArchiveItem(type = 'department') {
  const definition = archiveDefinitions.find(item => item.type === type) || archiveDefinitions[0];
  const item = {
    id: null,
    [definition.idField]: null,
  };

  definition.fields.forEach((field) => {
    if (field.key === 'flag') {
      item[field.key] = 'on';
      return;
    }
    if (field.key === 'status') {
      item[field.key] = 'enabled';
      return;
    }
    if (field.key === 'is_current' || field.key === 'is_teaching_unit') {
      item[field.key] = 'false';
      return;
    }
    if (field.key === 'scope_type') {
      item[field.key] = 'grade';
      return;
    }
    item[field.key] = '';
  });

  return item;
}

function isUserManageWindow(win) {
  return Boolean(win && (win.module.id === 'userManage' || (win.module.id === 'config' && win.panel === 'userManage')));
}

function isArchiveManageWindow(win) {
  return Boolean(win && (archiveManageModules[win.module.id] || (win.module.id === 'config' && archiveManagePanels[win.panel])));
}

function archiveUsesOrganizationOptions(type) {
  return type === 'profession' || type === 'class';
}

function archiveEditorLoading(win) {
  return adminState.loading && archiveUsesOrganizationOptions(archiveTypeForWindow(win));
}

async function openArchiveDialog(win, row = null) {
  const type = archiveTypeForWindow(win);
  if (archiveUsesOrganizationOptions(type)) {
    const scope = workspaceContextKey.value;
    const focus = focusedWindowId.value;
    const ready = await loadAdminFoundation();
    if (scope !== workspaceContextKey.value || focus !== focusedWindowId.value
      || workspaceFrozen.value || desktopIsLocked.value || wechatBlocked.value
      || !openWindows.includes(win) || win.minimized || !isArchiveManageWindow(win) || archiveTypeForWindow(win) !== type) return;
    if (!ready) {
      archiveStateByType(type).message = '读取关联选项失败，请重试。';
      return;
    }
  }
  if (row) {
    editArchiveItem(type, row);
  } else {
    newArchiveItem(type);
  }
  archiveStateByType(type).dialogVisible = true;
}

function closeArchiveDialog(type) {
  archiveStateByType(type).dialogVisible = false;
}

function newArchiveItem(type) {
  const state = archiveStateByType(type);
  state.editing = emptyArchiveItem(type);
  state.message = '';
}

function editArchiveItem(type, row) {
  const definition = archiveDefinition(type);
  const editing = emptyArchiveItem(type);
  editing.id = row[definition.idField];
  editing[definition.idField] = row[definition.idField];
  definition.fields.forEach((field) => {
    editing[field.key] = row[field.key] === null || row[field.key] === undefined ? '' : String(row[field.key]);
  });
  const state = archiveStateByType(type);
  state.editing = editing;
  state.message = '';
}

async function loadArchiveItems(type = 'department', page = null) {
  const state = archiveStateByType(type);
  if (!canManageConfig.value || state.loading) {
    return;
  }

  state.loading = true;
  state.message = '';
  try {
    const data = await fetchArchiveList(type, archiveRequestParams(type, page));
    applyArchivePage(type, data);
  } catch (error) {
    state.message = error.message;
  } finally {
    state.loading = false;
  }
}

function invalidateDepartmentFilters() {
  internshipOptionsLoader.clear();
  baseOptionsLoader.clear();
  practiceOptionsLoader.clear();
}

async function changeDepartmentStatus(row) {
  const state = archiveStates.department;
  const id = row.dep_id;
  if (!canManageDepartments.value || state.loading || savingDepartments.has(id)) return false;
  const scope = workspaceContextKey.value;
  savingDepartments.add(id);
  try {
    const { flag } = await setDepartmentStatus(id, row.flag === 'on' ? 'off' : 'on');
    if (scope !== workspaceContextKey.value) return false;
    const item = state.items.find(entry => entry.dep_id === id);
    if (item) item.flag = flag;
    if (state.filters.filter_flag !== 'all' && state.filters.filter_flag !== flag) {
      state.items = state.items.filter(entry => entry.dep_id !== id);
      state.pagination.total = state.items.length;
    }
    invalidateDepartmentFilters();
    ElMessage.success(`${row.dep_name}已${flag === 'on' ? '启用' : '停用'}`);
    void loadAdminFoundation(true);
  } catch (error) {
    if (scope === workspaceContextKey.value) ElMessage.error(error.message);
  } finally {
    savingDepartments.delete(id);
  }
  return false;
}

async function moveDepartmentRow({ id, target, done }) {
  const state = archiveStates.department;
  if (state.loading || !canManageDepartments.value) return;
  state.loading = true;
  state.message = '';
  try {
    const data = await moveDepartment(id, target);
    applyArchivePage('department', data);
    invalidateDepartmentFilters();
    const ranks = new Map(data.items.map(row => [Number(row.dep_id), row.sort]));
    adminState.options.departments.sort((a, b) => ranks.get(Number(a.dep_id)) - ranks.get(Number(b.dep_id)));
  } catch (error) {
    ElMessage.error(error.message);
    return;
  } finally {
    state.loading = false;
  }
  await nextTick();
  done();
}

async function saveArchiveConfig(type) {
  if (!canManageConfig.value) {
    return;
  }

  const state = archiveStateByType(type);
  state.loading = true;
  state.message = '';
  try {
    const definition = archiveDefinition(type);
    const payload = {
      type,
      id: state.editing.id || null,
      [definition.idField]: state.editing[definition.idField] || null,
    };
    definition.fields.forEach((field) => {
      payload[field.key] = state.editing[field.key];
    });
    const data = await saveArchiveItem({
      ...payload,
      ...archiveRequestParams(type, payload.id ? state.pagination.page : 1),
    });
    applyArchivePage(type, data);
    if (type === 'department') invalidateDepartmentFilters();
    state.message = '已保存';
    state.dialogVisible = false;
    await loadAdminFoundation(true);
  } catch (error) {
    state.message = error.message;
  } finally {
    state.loading = false;
  }
}

async function deleteArchiveConfig(type, row) {
  const state = archiveStateByType(type);
  if (!isSchoolConfigRole() && !window.confirm(`确认删除当前${archiveDefinition(type).name}？`)) {
    return;
  }

  state.loading = true;
  state.message = '';
  try {
    const definition = archiveDefinition(type);
    const data = await deleteArchiveItem({
      type,
      id: row[definition.idField],
      ...archiveRequestParams(type),
    });
    state.editing = emptyArchiveItem(type);
    applyArchivePage(type, data);
    if (type === 'department') invalidateDepartmentFilters();
    if (!state.items.length && (state.pagination.total || 0) > 0 && (state.pagination.page || 1) > 1) {
      applyArchivePage(type, await fetchArchiveList(type, archiveRequestParams(type, (state.pagination.page || 1) - 1)));
    }
    state.message = '已删除';
    await loadAdminFoundation(true);
  } catch (error) {
    state.message = error.message;
  } finally {
    state.loading = false;
  }
}

function canImportArchiveExcel(type) {
  return type === 'profession' || type === 'class';
}

function chooseArchiveExcel(type) {
  if (!canManageConfig.value || !canImportArchiveExcel(type)) {
    return;
  }

  if (type === 'profession') {
    professionImportVisible.value = true;
    return;
  }

  archiveImportType.value = type;
  if (archiveImportInputRef.value) {
    archiveImportInputRef.value.value = '';
    archiveImportInputRef.value.click();
  }
}

async function handleProfessionImportCompleted() {
  await Promise.all([
    loadArchiveItems('profession', 1),
    loadAdminFoundation(true),
  ]);
}

async function handleArchiveImportFile(event) {
  const file = event.target?.files?.[0];
  const type = archiveImportType.value;
  if (!file || !canImportArchiveExcel(type)) {
    return;
  }

  const state = archiveStateByType(type);
  state.importing = true;
  state.message = '';
  try {
    const data = await importArchiveExcel(type, file, archiveRequestParams(type, 1));
    applyArchivePage(type, data);
    state.editing = emptyArchiveItem(type);
    const failedText = data.failed ? `，失败 ${data.failed} 条` : '';
    const firstError = data.errors?.[0]?.message ? `；首条错误：${data.errors[0].message}` : '';
    state.message = `导入完成：新增 ${data.created || 0} 条，跳过 ${data.skipped || 0} 条${failedText}${firstError}`;
    await loadAdminFoundation(true);
  } catch (error) {
    state.message = error.message;
  } finally {
    state.importing = false;
    archiveImportType.value = '';
    if (event.target) {
      event.target.value = '';
    }
  }
}

function archiveFieldOptions(field) {
  if (field.options === 'flag') {
    return [
      { label: '启用', value: 'on' },
      { label: '停用', value: 'off' },
    ];
  }
  if (field.options === 'boolean') {
    return [
      { label: '是', value: 'true' },
      { label: '否', value: 'false' },
    ];
  }
  if (field.options === 'scopeType') {
    return [
      { label: '年级', value: 'grade' },
      { label: '毕业届次', value: 'cohort' },
    ];
  }
  if (field.options === 'status') {
    return [
      { label: '启用', value: 'enabled' },
      { label: '停用', value: 'disabled' },
    ];
  }
  if (field.options === 'departments') {
    return adminState.options.departments.map(item => ({ label: item.dep_name, value: String(item.dep_id) }));
  }
  if (field.options === 'grades') {
    return adminState.options.grades.map(item => ({ label: item.grade_name, value: String(item.grade_id) }));
  }
  if (field.options === 'professions') {
    return adminState.options.professions.map(item => ({ label: item.profession_name, value: String(item.profession_id) }));
  }
  return [];
}

function archiveFieldUsesSwitch(field) {
  return ['flag', 'boolean', 'status'].includes(field.options);
}

function archiveSwitchActiveValue(field) {
  if (field.options === 'boolean') {
    return 'true';
  }
  return field.options === 'status' ? 'enabled' : 'on';
}

function archiveSwitchInactiveValue(field) {
  if (field.options === 'boolean') {
    return 'false';
  }
  return field.options === 'status' ? 'disabled' : 'off';
}

function archiveSwitchActiveText(field) {
  return field.options === 'boolean' ? '是' : '启用';
}

function archiveSwitchInactiveText(field) {
  return field.options === 'boolean' ? '否' : '停用';
}

function archiveEditFieldOptions(field, type) {
  if (field.options !== 'professions' || type !== 'class') {
    return archiveFieldOptions(field);
  }

  const editing = archiveStateByType(type).editing;
  return filterAcademicProfessions(userAcademicOptions(), editing, { allowLinkedGrades: false })
    .map(item => ({ label: item.profession_name, value: String(item.profession_id) }));
}

function handleArchiveFieldChange(type, fieldKey) {
  if (type !== 'class') {
    return;
  }

  const editing = archiveStateByType(type).editing;
  if (fieldKey === 'profession_id') {
    const profession = filterAcademicProfessions(userAcademicOptions(), editing, { allowLinkedGrades: false })
      .find(item => sameFilterValue(item.profession_id, editing.profession_id));
    if (profession) {
      editing.grade_id = String(editing.grade_id || profession.grade_id || '');
      editing.dep_id = String(editing.dep_id || profession.dep_id || '');
    } else {
      editing.profession_id = '';
    }
    return;
  }

  if (!['grade_id', 'dep_id'].includes(fieldKey) || !editing.profession_id) {
    return;
  }

  const profession = adminState.options.professions.find(item => String(item.profession_id) === String(editing.profession_id));
  if (!profession) {
    editing.profession_id = '';
    return;
  }

  if (!filterAcademicProfessions(userAcademicOptions(), editing, { allowLinkedGrades: false }).some(item => sameFilterValue(item.profession_id, editing.profession_id))) {
    editing.profession_id = '';
  }
}

function archiveFieldText(field, value) {
  if (value === null || value === undefined || value === '') {
    return '-';
  }

  return archiveFieldOptions(field).find(item => item.value === String(value))?.label || value;
}

async function loadFiles(page = 1) {
  if (!hasPermission('file:view') || fileState.loading) {
    return;
  }

  fileState.loading = true;
  fileState.message = '';
  try {
    const data = await fetchFileList({
      ...fileOrder.listSort,
      page,
      page_size: fileState.pagination.page_size,
      keyword: fileState.filters.keyword,
      status: fileState.filters.status,
      category: fileState.filters.category,
    });
    fileState.items = data.items || [];
    fileState.pagination = {
      ...fileState.pagination,
      ...(data.pagination || {}),
    };
  } catch (error) {
    fileState.message = error.message;
  } finally {
    fileState.loading = false;
  }
}

function fileCategoryText(category) {
  const names = {
    student: '学生材料',
    profile: '个人资源',
    general: '通用文件',
  };
  return names[category] || category || '-';
}

function formatFileSize(size) {
  const value = Number(size || 0);
  if (value < 1024) {
    return `${value} B`;
  }
  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`;
  }
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

function compactUserAgent(userAgent) {
  const value = String(userAgent || '');
  if (!value) {
    return '-';
  }
  const browser = value.includes('Edg/') ? 'Edge' : value.includes('Chrome') ? 'Chrome' : value.includes('Safari') ? 'Safari' : value.includes('Firefox') ? 'Firefox' : '';
  const os = value.includes('Mac OS X') || value.includes('macOS') ? 'macOS' : value.includes('Windows') ? 'Windows' : value.includes('Android') ? 'Android' : value.includes('iPhone') ? 'iOS' : '';
  if (!browser && !os) {
    return value.length > 80 ? `${value.slice(0, 77)}...` : value;
  }
  return `${os || '设备'} / ${browser || '浏览器'}`;
}

function openFileUrl(row) {
  return previewFile(row);
}

async function loadLogs(page = 1) {
  if (!hasPermission('log:view') || logState.loading) {
    return;
  }

  logState.loading = true;
  logState.message = '';
  try {
    const data = await fetchOperationLogs({
      ...logOrder.listSort,
      page,
      page_size: logState.pagination.page_size,
      ...logState.filters,
    });
    logState.items = data.items || [];
    logState.tables = data.tables || [];
    logState.pagination = {
      ...logState.pagination,
      ...(data.pagination || {}),
    };
  } catch (error) {
    logState.message = error.message;
  } finally {
    logState.loading = false;
  }
}

function openLogDetail(row) {
  logDetailState.row = row;
  logDetailState.visible = true;
}

function logLoginText(row) {
  return [row.login_method, row.login_result].filter(Boolean).join(' / ') || '—';
}

function logDetailText(row) {
  const payload = row.payload ?? {};
  const creationSource = { iam: '统一认证首次登录', education_sync_manual: '手动教务同步', education_sync_scheduled: '定时教务同步' }[payload.trigger_source];
  const previousSession = row.login_method && row.login_method !== '管理员一键';
  return JSON.stringify({
    操作: row.operation || row.action || null,
    账号: row.login_name || null,
    账号ID: row.account_id,
    ...(creationSource ? {
      开户来源: creationSource,
      档案类型: payload.resource === 'teacher' ? '教师' : '学生',
      档案ID: payload.profile_id,
      ...(payload.job_id ? { 教务同步任务ID: payload.job_id } : {}),
      ...(payload.actor_account_id ? { 执行人账号ID: payload.actor_account_id } : {}),
    } : {}),
    ...(row.login_method && row.actor_account_id ? { 请求发起人账号ID: row.actor_account_id } : {}),
    ...(payload.impersonator_account_id ? { [previousSession ? '原会话代登授权人账号ID' : '代登授权人账号ID']: payload.impersonator_account_id } : {}),
    ...(payload.impersonated_account_id ? { [previousSession ? '原会话代登目标账号ID' : '代登目标账号ID']: payload.impersonated_account_id } : {}),
    ...(payload.iam_flow_id ? { 认证流水号: payload.iam_flow_id } : {}),
    ...(payload.iam_failure_stage ? { 认证失败环节: payload.iam_failure_stage } : {}),
    登录方式: row.login_method || '—',
    登录结果: row.login_result || '—',
    ...(row.payload?.login_failure_reason ? { 登录失败原因: row.payload.login_failure_reason } : {}),
    终端: row.terminal || '—',
    接口: `${row.method || ''} ${row.path || ''}`.trim(),
    HTTP状态: row.status_code,
    业务码: row.response_code,
    响应消息: row.response_message,
    错误: row.error,
    IP: row.ip,
    '请求 User-Agent': row.payload?.user_agent || null,
    请求参数: row.payload?.query || null,
    请求内容: row.payload?.input || null,
  }, null, 2);
}

async function loadStats(page = 1) {
  if (!hasPermission('stat:view') || wechatBlocked.value) {
    return;
  }

  const revision = ++statRequest;
  const session = internshipFoundationSessionKey();
  const report = statState.report;
  const current = () => revision === statRequest && session === internshipFoundationSessionKey() && report === statState.report;
  statState.loading = true;
  statState.message = '';
  try {
    if (isPracticeScoreSheetReport()) {
      practiceModuleState('practice').module_type = statState.filters.module_type || 'all';
      await loadPracticeOptions('practice');
    } else {
      await loadInternshipOptions();
    }
    if (!current()) return;
    applyAcademicDefaults(statState.filters, organizationScopeDefaults(statAcademicOptions(), statScopeKey()));
    normalizeStatCascade();
    const data = await fetchInternshipStats({ ...statQueryParams(page), ...statOrder.listSort });
    if (!current()) return;
    statState.cards = data.cards || [];
    statState.columns = data.columns || [];
    statState.rows = data.rows || [];
    statState.selectedStudentIds = [];
    statState.sheet_meta = data.sheet_meta || {};
    statState.pagination = {
      page: data.pagination?.page || page,
      page_size: data.pagination?.page_size || statState.pagination.page_size,
      total: data.pagination?.total || 0,
    };
    statState.generated_at = data.generated_at || '';
  } catch (error) {
    if (current()) statState.message = error.message;
  } finally {
    if (revision === statRequest) statState.loading = false;
  }
}

function statQueryParams(page = 1) {
  return {
    report: statState.report,
    page,
    page_size: statState.pagination.page_size,
    ...statState.filters,
  };
}

function openSidebarLogs() {
  openModuleWindow(modules.find(item => item.id === 'log'), { reuse: true, direct: true });
  resetLogFilters('模块菜单');
}

function resetLogFilters(action = '') {
  Object.assign(logState.filters, {
    keyword: '',
    action,
    ip: '',
    date_from: '',
    date_to: '',
  });
  loadLogs(1);
}

function resetStatFilters() {
  Object.assign(statState.filters, {
    semester: '',
    dep_id: '',
    profession_id: '',
    category_id: '',
    grade_id: '',
    graduation_cohort_id: '',
    class_id: '',
    module_type: 'all',
    plan_id: '',
    keyword: '',
  });
  statState.selectedStudentIds = [];
  applyAcademicDefaults(statState.filters, organizationScopeDefaults(statAcademicOptions(), statScopeKey()));
  normalizeStatCascade();
  loadStats(1);
}

function isPracticeScoreSheetReport() {
  return statState.report === 'practice_score_sheet';
}

function practiceScoreSheetPlanOptions() {
  const plans = statAcademicOptions().plans || [];
  const gradeId = statState.filters.grade_id;
  const depId = statState.filters.dep_id;
  const professionId = statState.filters.profession_id;
  const classId = statState.filters.class_id;
  return plans
    .filter(item => matchAcademicFilters(item, { grade_id: gradeId, dep_id: depId, profession_id: professionId, class_id: classId }))
    .map(item => ({
      value: item.id,
      label: item.course_name || item.title || `计划 ${item.id}`,
    }));
}

function scoreSheetCell(row, key) {
  return statCellText(row?.[key]);
}

function toggleAllVisibleScoreRows(event) {
  const visibleIds = statState.rows.map(row => Number(row.student_id)).filter(Boolean);
  const selectedIds = new Set(statState.selectedStudentIds);
  if (event.target.checked) {
    visibleIds.forEach(id => selectedIds.add(id));
  } else {
    visibleIds.forEach(id => selectedIds.delete(id));
  }
  statState.selectedStudentIds = Array.from(selectedIds);
}

async function exportPracticeScoreSheetFile() {
  if (statState.loading) {
    return;
  }
  if (!statState.filters.plan_id) {
    statState.message = '请先选择教学计划';
    return;
  }

  statState.loading = true;
  statState.message = '';
  try {
    await exportPracticeScoreSheet({
      ...statState.filters,
      plan_id: statState.filters.plan_id,
    });
    ElMessage.success('导出任务已创建，请在导出任务中下载');
  } catch (error) {
    statState.message = error.message;
  } finally {
    statState.loading = false;
  }
}

async function printPracticeScoreSheet(mode = 'all') {
  if (statState.loading) {
    return;
  }
  if (!statState.filters.plan_id) {
    statState.message = '请先选择教学计划';
    return;
  }

  let rows = [];
  let printWindow = null;
  if (mode === 'selected') {
    rows = statState.rows.filter(row => statState.selectedStudentIds.includes(Number(row.student_id)));
    if (!rows.length) {
      statState.message = '请先选择需要打印的学生';
      return;
    }
    printWindow = openScoreSheetPrintWindow();
  } else {
    printWindow = openScoreSheetPrintWindow();
    if (!printWindow) {
      return;
    }
    writeScoreSheetPrintLoading(printWindow);
    statState.loading = true;
    statState.message = '';
    try {
      rows = await collectPagedRows(fetchInternshipStats, {
        report: 'practice_score_sheet',
        ...statState.filters,
        page_size: 100,
      });
    } catch (error) {
      printWindow.close();
      statState.message = error.message;
    } finally {
      statState.loading = false;
    }
  }

  if (!rows.length) {
    printWindow?.close();
    if (!statState.message) {
      statState.message = '当前筛选条件下没有可打印的学生数据';
    }
    return;
  }

  const printRows = rows.map((row, index) => ({ ...row, sequence: index + 1 }));
  printScoreSheetDocument(printWindow, statState.sheet_meta, printRows);
}

function openScoreSheetPrintWindow() {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    statState.message = '浏览器阻止了打印窗口，请允许弹出窗口后重试';
    return null;
  }
  return printWindow;
}

function writeScoreSheetPrintLoading(printWindow) {
  printWindow.document.open();
  printWindow.document.write('<!doctype html><html><head><meta charset="utf-8"><title>成绩记载表</title></head><body><p>正在生成打印内容...</p></body></html>');
  printWindow.document.close();
}

function printScoreSheetDocument(printWindow, meta, rows) {
  if (!printWindow) {
    return;
  }
  const schoolName = printHtmlValue(meta?.school_name || loginSchoolName.value || '成都锦城学院');
  const title = `${schoolName}课程考核及成绩记载表（实验实训）`;
  const attendanceHeaders = scoreSheetAttendanceIndexes.map(index => `<th>${index}</th>`).join('');
  const projectHeaders = scoreSheetProjectIndexes.map(index => `<th>${index}</th>`).join('');
  const body = rows.map((row, index) => {
    const attendance = scoreSheetAttendanceIndexes.map(item => `<td>${printScoreValue(row[`attendance_${item}`])}</td>`).join('');
    const projects = scoreSheetProjectIndexes.map(item => `<td>${printScoreValue(row[`project_${item}`])}</td>`).join('');
    return `<tr><td>${index + 1}</td><td class="text-cell">${printScoreValue(row.student_num)}</td><td class="text-cell">${printScoreValue(row.student_name)}</td><td class="text-cell">${printScoreValue(row.class_name)}</td>${attendance}<td>${printScoreValue(row.attendance_total)}</td>${projects}<td>${printScoreValue(row.report_score)}</td><td>${printScoreValue(row.total_score)}</td></tr>`;
  }).join('');
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>${title}</title>
  <style>
    @page { size: A4 landscape; margin: 8mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #111; font-family: Arial, "Microsoft YaHei", sans-serif; }
    h1 { margin: 0 0 5mm; text-align: center; font-size: 16pt; font-weight: 700; }
    .meta { display: grid; grid-template-columns: 1fr 1fr 1.25fr 1.5fr; border: 1px solid #111; border-bottom: 0; font-size: 8pt; }
    .meta-item { min-height: 7mm; display: grid; grid-template-columns: auto 1fr; border-right: 1px solid #111; border-bottom: 1px solid #111; }
    .meta-item:nth-child(4n) { border-right: 0; }
    .meta-label, .meta-value { padding: 1.2mm 1.5mm; }
    .meta-label { font-weight: 700; white-space: nowrap; }
    .meta-value { min-width: 0; overflow-wrap: anywhere; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 6.3pt; }
    th, td { height: 7mm; border: 1px solid #111; padding: 0.7mm 0.4mm; text-align: center; vertical-align: middle; overflow: hidden; }
    th { font-weight: 700; white-space: nowrap; }
    .text-cell { word-break: break-all; }
    .note { margin-top: 3mm; font-size: 7pt; line-height: 1.5; }
    @media screen { body { padding: 12px; } table { min-width: 1200px; } .table-wrap { overflow-x: auto; } }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <div class="meta">
    <div class="meta-item"><span class="meta-label">学年</span><span class="meta-value">${printHtmlValue(meta?.academic_year)}</span></div>
    <div class="meta-item"><span class="meta-label">学期</span><span class="meta-value">${printHtmlValue(meta?.semester)}</span></div>
    <div class="meta-item"><span class="meta-label">选课课号</span><span class="meta-value">${printHtmlValue(meta?.course_number)}</span></div>
    <div class="meta-item"><span class="meta-label">名称</span><span class="meta-value">${printHtmlValue(meta?.course_name)}</span></div>
    <div class="meta-item"><span class="meta-label">教师姓名</span><span class="meta-value">${printHtmlValue(meta?.teacher_name)}</span></div>
    <div class="meta-item"><span class="meta-label">教师单位</span><span class="meta-value">${printHtmlValue(meta?.teacher_unit)}</span></div>
    <div class="meta-item"><span class="meta-label">上课时间</span><span class="meta-value">${printHtmlValue(meta?.class_time)}</span></div>
    <div class="meta-item"><span class="meta-label">地点</span><span class="meta-value">${printHtmlValue(meta?.location)}</span></div>
  </div>
  <div class="table-wrap">
    <table>
      <thead>
        <tr><th rowspan="2">序号</th><th rowspan="2">学号</th><th rowspan="2">姓名</th><th rowspan="2">行政班级</th><th colspan="17">考勤与课堂表现（占20%）</th><th colspan="12">项目（实操）成绩（占70%）</th><th rowspan="2">课程报告<br>10%</th><th rowspan="2">总分</th></tr>
        <tr>${attendanceHeaders}<th>小计</th>${projectHeaders}</tr>
      </thead>
      <tbody>${body}</tbody>
    </table>
  </div>
  <div class="note">注：考勤与课堂表现、项目实操、课程报告按成绩规则记录，空白表示未录入。生成时间：${printHtmlValue(new Date().toLocaleString('zh-CN'))}</div>
</body>
</html>`;
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.focus();
  printWindow.setTimeout(() => printWindow.print(), 250);
}

function printScoreValue(value) {
  return value === null || value === undefined || value === '' ? '' : printHtmlValue(value);
}

function printHtmlValue(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));
}

function logMethodText(action) {
  const match = String(action || '').trim().match(/^(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s+/i);
  return match ? match[1].toUpperCase() : '-';
}

function logStatusTagType(statusCode) {
  const code = Number(statusCode || 0);
  if (code >= 200 && code < 300) {
    return 'success';
  }
  if (code >= 400 && code < 500) {
    return 'warning';
  }
  if (code >= 500) {
    return 'danger';
  }
  return 'info';
}

function logDurationText(durationMs) {
  const value = Number(durationMs);
  if (!Number.isFinite(value) || value < 0) {
    return '-';
  }
  if (value < 1000) {
    return `${Math.round(value)}ms`;
  }
  return `${(value / 1000).toFixed(2)}s`;
}

function payloadText(payload) {
  if (payload === null || payload === undefined || payload === '') {
    return '-';
  }
  if (typeof payload === 'string') {
    return payload.length > 180 ? `${payload.slice(0, 177)}...` : payload;
  }
  const text = JSON.stringify(payload);
  return text.length > 180 ? `${text.slice(0, 177)}...` : text;
}

function emptyPagedList() {
  return {
    items: [],
    pagination: {
      page: 1,
      page_size: 20,
      total: 0,
    },
  };
}

function emptyInternshipOverview() {
  return {
    arrangements: 0,
    applications_waiting: 0,
    active_pairs: 0,
    journals_waiting: 0,
    reports_waiting: 0,
    today_sign_ins: 0,
  };
}

function emptyInternshipOptions() {
  return {
    types: [],
    organize_modes: [],
    departments: [],
    grades: [],
    graduation_cohorts: [],
    internship_categories: [],
    professions: [],
    classes: [],
    companies: [],
    teachers: [],
    students: [],
    bases: [],
    base_profile_fields: {},
    base_profile_sources: {},
    base_categories: [],
    base_levels: [],
    base_declaration_years: [],
    plans: [],
    arrangements: [],
    report_templates: [],
    review_rules: defaultInternshipReviewRules,
  };
}

function emptyArrangementDetail() {
  return {
    item: null,
    classes: [],
    students: [],
  };
}

function emptyImplementationDetail() {
  return {
    item: null,
    task: null,
    classes: [],
    students: [],
    changes: [],
    implementation_sheet: null,
    schedules: [],
    expenses: [],
  };
}

function emptyPlanImportState() {
  return {
    file: null,
    items: [],
    business_types: [],
    summary: {
      source_rows: 0,
      preview_rows: 0,
      error_rows: 0,
      duplicate_rows: 0,
    },
  };
}

function emptyBaseImportState() {
  return {
    file: null,
    items: [],
    can_confirm: false,
    summary: {
      source_rows: 0,
      error_rows: 0,
      warning_rows: 0,
      duplicate_rows: 0,
    },
  };
}

function emptyInternshipFilters() {
  return {
    keyword: '',
    semester: '',
    dep_id: '',
    base_id: '',
    base_type: '',
    base_category: '',
    base_level: '',
    is_project_approved: '',
    company_id: '',
    declaration_year: '',
    profession_id: '',
    grade_id: '',
    graduation_cohort_id: '',
    category_id: '',
    class_id: '',
    plan_id: '',
    arrangement_id: '',
    config_key: '',
    status: '',
    archive_status: '',
    result: '',
    type: '',
    organize_mode: '',
    document_type: '',
  };
}

function emptySyllabusGuideForm(documentType = 'syllabus') {
  return {
    id: null,
    uuid: '',
    arrangement_id: null,
    dep_id: null,
    profession_id: null,
    document_type: documentType,
    title: '',
    content: '',
    file_id: null,
    file: null,
    status: 'draft',
  };
}

function emptyArrangementForm() {
  return {
    plan_id: null,
    title: '',
    task_no: '',
    batch_no: '',
    semester: '',
    category_id: null,
    scope_type: 'grade',
    grade_id: null,
    graduation_cohort_id: null,
    base_id: null,
    dep_id: null,
    profession_id: null,
    teacher_id: null,
    class_ids: [],
    credit: '',
    type: 'major_external',
    organize_mode: 'centralized',
    start_date: '',
    end_date: '',
    location: '',
    description: '',
    change_reason: '',
    change_id: null,
    status: 'draft',
  };
}

function emptyPlanForm() {
  return {
    id: null,
    source_type: 'edu_system',
    course_code: '',
    course_name: '',
    category_id: null,
    grade_id: null,
    graduation_cohort_id: null,
    semester: '',
    dep_id: null,
    profession_id: null,
    credit: '',
    score_rule: 'average',
    content: '',
    status: 'wait',
  };
}

function emptyScoreForm() {
  return {
    pair_id: null,
    student_id: null,
    arrangement_id: null,
    sign_in_score: '',
    journal_score: '',
    report_score: '',
    enterprise_score: '',
    comment: '',
  };
}

async function searchScorePairs(keyword = '') {
  if (!canSaveInternshipScore.value) {
    return;
  }
  internshipState.scorePairLoading = true;
  try {
    const pairs = await fetchInternshipPairs({
      page: 1,
      page_size: 50,
      keyword,
    });
    setPagedList('pairs', pairs);
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.scorePairLoading = false;
  }
}

function emptyCourseScoreForm() {
  return {
    plan_id: null,
    student_id: null,
    score_value: '',
    remark: '',
  };
}

function emptyBaseFlowForm(row = {}) {
  return {
    id: row.id || null,
    type: row.flow_type || row.type || 'application',
    base_id: row.base_id || null,
    base_name: row.base_name || '',
    profile: {},
    dep_id: row.dep_id || null,
    title: row.title || '',
    content: row.content || '',
    base_type: row.base_type || 'fixed',
    usage_type: row.usage_type || '',
    result_type: row.result_type || '',
    amount: row.amount || '',
    status: row.status || 'draft',
  };
}

function emptyOperationDialog() {
  return {
    type: '',
    title: '',
    description: '',
    entity: '',
    status: '',
    row: null,
    reason: '',
    readonly: false,
    fields: [],
    cycles: [],
    course_leader_id: null,
    teacher_ids: [],
    plan_id: null,
    archive: null,
  };
}

function createPracticeModuleState() {
  const panels = ['plans', 'schedules', 'projects', 'signIns', 'journals', 'reports', 'syllabus', 'lessonPlans', 'gradeRules', 'scores', 'courseScores', 'reflections', 'archives', 'rooms'];
  return {
    projectMode: false,
    classCache: {},
    loading: false,
    message: '',
    overview: emptyPracticeOverview(),
    options: emptyPracticeOptions(),
    form: emptyPracticeForm(),
    module_type: 'all',
    schedule: {
      view: 'board',
      week_start: mondayOf(new Date()),
      rows: [],
      periods: [],
    },
    dialog: emptyOperationDialog(),
    archiveCheck: null,
    scoreStudents: [],
    scoreRule: null,
    courseScore: {
      plan: null,
      rule: null,
      summary: null,
    },
    filters: Object.fromEntries(panels.map(panel => [panel, emptyPracticeFilters()])),
    lists: Object.fromEntries(panels.map(panel => [panel, emptyPagedList()])),
  };
}

function emptyPracticeOverview() {
  return {
    plans_waiting: 0,
    schedules: 0,
    projects: 0,
    syllabus_waiting: 0,
    lesson_plans_waiting: 0,
    scores_submitted: 0,
    reflections_waiting: 0,
    today_schedules: 0,
  };
}

function emptyPracticeOptions() {
  return {
    departments: [],
    grades: [],
    professions: [],
    classes: [],
    teachers: [],
    students: [],
    bases: [],
    rooms: [],
    plans: [],
    schedules: [],
    review_rules: {},
    periods: [],
    current_teacher_id: null,
    current_student_id: null,
  };
}

function emptyPracticeFilters() {
  return {
    module_type: 'all',
    keyword: '',
    status: '',
    grade_id: '',
    dep_id: '',
    profession_id: '',
    class_id: '',
    plan_id: '',
    project_id: '',
    teacher_id: '',
    room_id: '',
    place_type: '',
    source_type: '',
  };
}

function emptyPracticeForm(row = {}) {
  const ratio = row.ratio_json && typeof row.ratio_json === 'object' && !Array.isArray(row.ratio_json) ? row.ratio_json : {};
  return {
    module_type: row.module_type || 'training',
    id: row.id || null,
    title: row.title || '',
    course_name: row.course_name || '',
    grade_id: row.grade_id || null,
    dep_id: row.dep_id || null,
    profession_id: row.profession_id || null,
    class_id: row.class_id || null,
    teacher_id: row.teacher_id || null,
    plan_id: row.plan_id || null,
    schedule_id: row.schedule_id || null,
    source_type: row.source_type || 'manual',
    place_type: row.place_type || 'inside',
    room_id: row.room_id || null,
    base_id: row.base_id || null,
    schedule_date: row.schedule_date || '',
    period_start_id: row.period_start_id || null,
    period_end_id: row.period_end_id || null,
    start_time: row.start_time || '',
    end_time: row.end_time || '',
    start_date: row.start_date || '',
    end_date: row.end_date || '',
    published_at: row.published_at || '',
    location: row.location || '',
    student_count: row.student_count || '',
    name: row.name || '',
    code: row.code || '',
    capacity: row.capacity || '',
    student_id: row.student_id || null,
    score_value: row.score_value || '',
    ratio_text: practiceRatioText(row.ratio_json),
    attendance_weight: ratio.attendance_weight ?? 20,
    operation_weight: ratio.operation_weight ?? 70,
    report_weight: ratio.report_weight ?? 10,
    ratio_projects: Array.isArray(ratio.projects) ? ratio.projects : [],
    content: row.content || '',
    remark: row.remark || '',
    status: row.status || 'wait',
  };
}

function emptyPracticeExecutionForm(row = {}) {
  const attachmentIds = Array.isArray(row.attachment_ids) ? row.attachment_ids.map(Number) : [];
  return {
    id: row.id || null,
    project_id: row.project_id || row.entity_id || null,
    student_id: row.student_id || null,
    title: row.title || '',
    date: row.date || '',
    content: row.content || '',
    reflection_summary: row.reflection_summary || '',
    attachment_ids: attachmentIds,
    attachments: attachmentIds.map(id => {
      const file = (row.attachments || []).find(item => Number(item.file_id || item.id) === id);
      return { file_id: id, name: file?.name || `附件 ${id}`, url: file?.url || '' };
    }),
    report_ready: Boolean(row.id),
    location: row.location || '',
    longitude: row.longitude || '',
    latitude: row.latitude || '',
    remark: row.remark || '',
    attendance_score: row.attendance_score ?? '',
    material_score: row.material_score ?? '',
    report_score: row.report_score ?? '',
    score_value: row.score_value ?? '',
  };
}

function practiceModuleState(module) {
  return practiceState.practice;
}

function practiceClassView(panel) {
  if (practiceState.practice.projectMode) return '';
  if (panel === 'signIns') return currentRoleType.value === 'profession_admin' ? '' : 'attendance';
  if (panel === 'courseScores') return 'summary';
  if (panel === 'scores') return isStudentRole.value || currentRoleType.value === 'profession_admin' ? 'summary' : 'sheet';
  return '';
}

function isPracticeModule(module) {
  return module === 'practice';
}

function practiceSidebarActiveKey(win) {
  if (isPracticeModule(win.module.id) && ['gradeRules', 'courseScores'].includes(win.panel)) {
    return 'scores';
  }
  return win.panel;
}

function practiceWriteModuleType(value) {
  return ['lab', 'training'].includes(value) ? value : 'training';
}

function practiceRequestModuleType(module, value = null) {
  return value || practiceModuleState(module).module_type || 'all';
}

function practicePeriodLabel(period) {
  const times = [period.start_time, period.end_time]
    .filter(Boolean)
    .map(value => String(value).slice(0, 5))
    .join('-');
  return [period.name, times].filter(Boolean).join(' / ');
}

function practicePeriodEndOptions(module) {
  const state = practiceModuleState(module);
  const start = state.options.periods.find(item => Number(item.id) === Number(state.form.period_start_id));
  if (!start) {
    return state.options.periods;
  }
  return state.options.periods.filter(item => Number(item.sort || 0) >= Number(start.sort || 0));
}

function practiceScheduleProfessionOptions(module) {
  const state = practiceModuleState(module);
  return listProfessions(state.options, state.filters.schedules);
}

function changePracticeModuleType(module, value, panel) {
  const state = practiceModuleState(module);
  state.module_type = value || 'all';
  Object.values(state.filters).forEach((filters) => {
    filters.module_type = state.module_type;
  });
  loadPracticePanel(module, panel, 1);
}

function refreshPracticeScheduleBoard(module) {
  const state = practiceModuleState(module);
  normalizeFilterCascade(state.filters.schedules, state.options, '', 'practice');
  loadPracticePanel(module, 'schedules', 1);
}

function changePracticeScheduleWeek(module, offset) {
  const state = practiceModuleState(module);
  state.schedule.week_start = addDaysToDate(state.schedule.week_start, offset);
  loadPracticePanel(module, 'schedules', 1);
}

function resetPracticeScheduleWeek(module) {
  const state = practiceModuleState(module);
  state.schedule.week_start = mondayOf(new Date());
  loadPracticePanel(module, 'schedules', 1);
}

function openPracticeScheduleSlot(module, slot) {
  openPracticeDialog(module, 'schedules');
  Object.assign(practiceModuleState(module).form, slot);
}

async function loadPracticeScheduleWeek(module, current = () => true) {
  const state = practiceModuleState(module);
  const filters = state.filters.schedules;
  if (!filters.grade_id || !filters.dep_id || !filters.profession_id) {
    state.schedule.rows = [];
    state.schedule.periods = state.options.periods || [];
    state.message = '请先选择年级、学院和专业';
    return;
  }
  const data = await fetchPracticeScheduleWeek(practiceRequestModuleType(module, filters.module_type), {
    week_start: state.schedule.week_start,
    grade_id: filters.grade_id,
    dep_id: filters.dep_id,
    profession_id: filters.profession_id,
  });
  if (!current()) return;
  state.schedule.week_start = data.week_start || state.schedule.week_start;
  state.schedule.periods = data.periods || state.options.periods || [];
  state.schedule.rows = data.items || [];
}

function mondayOf(date) {
  const value = new Date(date);
  const weekday = value.getDay() || 7;
  value.setDate(value.getDate() - weekday + 1);
  return dateText(value);
}

function addDaysToDate(value, offset) {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + offset);
  return dateText(date);
}

function dateText(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function practiceSidebarItems() {
  const items = [
    { key: 'overview', name: '总览', icon: ChartColumn },
    { key: 'plans', name: isStudentRole.value ? '我的课程' : '开课任务', icon: FileText, group: '教学准备与提交' },
    { key: 'schedules', name: '课表安排', icon: CalendarCheck },
    { key: 'projects', name: isStudentRole.value ? '我的项目' : '项目与任务', icon: Workflow, group: '教学实施与评阅' },
    { key: 'signIns', name: '签到记录', icon: MapPin, group: '教学实施与评阅' },
    { key: 'journals', name: '历史过程记录', icon: FileClock, group: '教学实施与评阅' },
    { key: 'reports', name: isStudentRole.value ? '项目报告' : '项目报告评阅', icon: FileText, group: '教学实施与评阅' },
    { key: 'syllabus', name: '课程大纲', icon: BookOpen, group: '教学准备与提交' },
    { key: 'lessonPlans', name: '教案编写', icon: FileText, group: '教学准备与提交' },
    { key: 'scores', name: '成绩管理', icon: GraduationCap, group: '教学实施与评阅' },
    { key: 'reflections', name: '课程教学反思', icon: FileClock, group: '教学准备与提交' },
    { key: 'archives', name: '归档中心', icon: FolderOpen, group: '教学实施与评阅' },
    { key: 'rooms', name: '场地管理', icon: Building2 },
  ];
  if (isStudentRole.value) {
    return items.filter(item => ['plans', 'reports', 'signIns', 'scores'].includes(item.key));
  }
  if (isTeacherRole.value) {
    const hidden = ['journals', 'schedules', 'rooms'];
    if (!canManagePracticeGradeRules('practice')) {
      hidden.push('syllabus');
    }
    return items.filter(item => !hidden.includes(item.key));
  }
  return items;
}

const practiceWriteModuleTypeOptions = [
  { label: '实验', value: 'lab' },
  { label: '实训', value: 'training' },
];

const practiceScheduleViewOptions = [
  { label: '周视图', value: 'board' },
  { label: '列表视图', value: 'list' },
];

function practicePanelEntity(panel) {
  return {
    plans: 'plan',
    schedules: 'schedule',
    projects: 'project',
    syllabus: 'syllabus',
    lessonPlans: 'lessonPlan',
    gradeRules: 'gradeRule',
    scores: 'score',
    reflections: 'reflection',
    rooms: 'room',
  }[panel] || '';
}

function practiceExecutionType(panel) {
  return {
    signIns: 'sign_in',
    journals: 'journal',
    reports: 'report',
  }[panel] || '';
}

function practiceReviewEntity(panel) {
  return {
    plans: 'plan',
    journals: 'journal',
    reports: 'report',
    syllabus: 'syllabus',
    lessonPlans: 'lessonPlan',
    reflections: 'reflection',
    scores: 'score',
  }[panel] || '';
}

function practiceReviewStatusOptions() {
  return [
    { label: '通过', value: 'accept' },
    { label: '修改', value: 'modify' },
  ];
}

function reviewStatusOptions(entity) {
  if (entity === 'delay') {
    return [
      { label: '通过', value: 'accept' },
      { label: '退回', value: 'refuse' },
    ];
  }
  if (entity === 'arrangement_change') {
    return [
      { label: '通过', value: 'accept' },
      { label: '修改', value: 'modify' },
      { label: '拒绝', value: 'refuse' },
    ];
  }
  return [
    { label: '通过', value: 'accept' },
    { label: '修改', value: 'modify' },
  ];
}

function isPracticeExecutionPanel(panel) {
  return Boolean(practiceExecutionType(panel));
}

function practicePanelLabel(panel) {
  if (panel === 'gradeRules') {
    return '成绩方案';
  }
  return practiceSidebarItems().find(item => item.key === panel)?.name || '数据';
}

function currentPracticeTeacherId(module) {
  return Number(practiceModuleState(module).options.current_teacher_id || 0);
}

function canManagePracticeGradeRules(module) {
  if (isAdminRole.value) {
    return true;
  }
  const teacherId = currentPracticeTeacherId(module);
  return isTeacherRole.value && teacherId > 0 && (practiceModuleState(module).options.plans || [])
    .some(plan => Number(plan.course_leader_id || 0) === teacherId);
}

function practiceGradeRuleTotal(module) {
  const form = practiceModuleState(module).form;
  return Number(form.attendance_weight || 0) + Number(form.operation_weight || 0) + Number(form.report_weight || 0);
}

function practiceProjectWeightTotal(module) {
  return Math.round((practiceModuleState(module).form.ratio_projects || [])
    .reduce((sum, project) => sum + Number(project.weight || 0), 0) * 100) / 100;
}

function evenPracticeProjectWeights(count) {
  if (count <= 0) {
    return [];
  }
  const base = Math.floor(10000 / count) / 100;
  return Array.from({ length: count }, (_, index) => index === count - 1
    ? Math.round((100 - base * (count - 1)) * 100) / 100
    : base);
}

function syncPracticeGradeRuleProjects(module) {
  const state = practiceModuleState(module);
  const projects = (state.options.projects || []).filter(project => (
    Number(project.plan_id || 0) === Number(state.form.plan_id || 0)
      && project.module_type === state.form.module_type
      && ['enabled', 'completed'].includes(String(project.status || ''))
  ));
  const existing = new Map((state.form.ratio_projects || []).map(project => [Number(project.project_id || 0), project]));
  const sameSet = projects.length > 0
    && projects.length === existing.size
    && projects.every(project => existing.has(Number(project.id)));
  const existingTotal = projects.reduce((sum, project) => sum + Number(existing.get(Number(project.id))?.weight || 0), 0);
  const weights = sameSet && Math.abs(existingTotal - 100) < 0.001
    ? projects.map(project => Number(existing.get(Number(project.id)).weight))
    : evenPracticeProjectWeights(projects.length);
  state.form.ratio_projects = projects.map((project, index) => ({
    project_id: Number(project.id),
    title: project.title || project.course_name || `项目 ${project.id}`,
    weight: weights[index] ?? 0,
    status: project.status || 'enabled',
  }));
}

function practiceNeedsPlan(panel) {
  return ['schedules', 'syllabus', 'lessonPlans', 'gradeRules', 'scores', 'reflections'].includes(panel);
}

function practiceTextPanel(panel) {
  return ['plans', 'syllabus', 'lessonPlans', 'reflections'].includes(panel);
}

function showPracticeAddButton(module, panel) {
  if (['overview', 'archives', 'courseScores'].includes(panel)) {
    return false;
  }
  if (panel === 'scores') {
    return canManagePractice(module) || canApprovePractice(module);
  }
  if (panel === 'gradeRules' || panel === 'syllabus') {
    return canManagePracticeGradeRules(module) && canManagePractice(module);
  }
  if (isTeacherRole.value && ['plans', 'schedules', 'rooms'].includes(panel)) {
    return false;
  }
  if (isTeacherRole.value && ['projects', 'reflections'].includes(panel)) {
    return canManagePracticeGradeRules(module) && canManagePractice(module);
  }
  if (panel === 'signIns') {
    return isStudentRole.value;
  }
  if (['journals', 'reports'].includes(panel)) {
    return isStudentRole.value;
  }
  return canManagePractice(module);
}

function showPracticeRowEdit(module, panel, row) {
  if (panel === 'signIns') {
    return false;
  }
  if (['journals', 'reports'].includes(panel)) {
    return isStudentRole.value && ['draft', 'modify'].includes(row?.status || '');
  }
  if (isTeacherRole.value && panel === 'lessonPlans') {
    return canManagePractice(module) && Number(row?.submitter_id || 0) === Number(businessAccountId.value || 0)
      && ['draft', 'modify'].includes(row?.status || '');
  }
  if (isTeacherRole.value && panel === 'scores') {
    return Number(row?.teacher_id || 0) === currentPracticeTeacherId(module)
      && ['draft', 'modify'].includes(row?.status || '');
  }
  if (isTeacherRole.value && ['plans', 'schedules', 'rooms'].includes(panel)) {
    return false;
  }
  if (isTeacherRole.value && ['projects', 'syllabus', 'gradeRules', 'reflections'].includes(panel)) {
    const teacherId = currentPracticeTeacherId(module);
    const plan = (practiceModuleState(module).options.plans || [])
      .find(item => Number(item.id) === Number(panel === 'plans' ? row?.id : row?.plan_id || 0));
    return teacherId > 0
      && Number(plan?.course_leader_id || 0) === teacherId
      && (!practiceReviewEntity(panel) || ['draft', 'modify'].includes(row?.status || ''));
  }
  if (practiceReviewEntity(panel)) {
    return canManagePractice(module) && ['draft', 'modify'].includes(row?.status || '');
  }
  return canManagePractice(module);
}

function practiceOverviewCards(module) {
  const overview = practiceModuleState(module).overview;
  return [
    { name: '待审开课任务', value: overview.plans_waiting || 0, theme: 'primary', icon: FileText, panel: 'plans' },
    { name: '课表安排', value: overview.schedules || 0, theme: 'green', icon: CalendarCheck, panel: 'schedules' },
    { name: '项目与任务', value: overview.projects || 0, theme: 'primary', icon: Workflow, panel: 'projects' },
    { name: overview.class_sessions == null ? '项目签到' : '教学班签到场次', value: overview.class_sessions ?? practiceModuleState(module).lists.signIns.pagination.total ?? 0, theme: 'green', icon: MapPin, panel: 'signIns' },
    { name: '项目报告', value: practiceModuleState(module).lists.reports.pagination.total || 0, theme: 'primary', icon: FileText, panel: 'reports' },
    { name: '待审大纲', value: overview.syllabus_waiting || 0, theme: 'teal', icon: BookOpen, panel: 'syllabus' },
    { name: '待审教案', value: overview.lesson_plans_waiting || 0, theme: 'amber', icon: FileText, panel: 'lessonPlans' },
    { name: '已交成绩教学班', value: overview.submitted_classes || 0, theme: 'primary', icon: GraduationCap, panel: 'courseScores' },
    { name: '待审课程反思', value: overview.reflections_waiting || 0, theme: 'teal', icon: FileClock, panel: 'reflections' },
    { name: '归档版本', value: practiceModuleState(module).lists.archives.pagination.total || 0, theme: 'amber', icon: FolderOpen, panel: 'archives' },
    { name: '今日课表', value: overview.today_schedules || 0, theme: 'green', icon: MapPin, panel: 'schedules' },
  ];
}

function practiceStatusUsesSwitch(panel) {
  return ['schedules', 'projects', 'gradeRules', 'rooms'].includes(panel);
}

function practiceDefaultStatus(panel) {
  if (practiceReviewEntity(panel)) {
    return 'draft';
  }
  return 'enabled';
}

function practiceRatioText(value) {
  if (Array.isArray(value)) {
    return value.map(item => `${item.name || item.label || '项目'}${item.weight || item.ratio || ''}%`).join('，');
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).map(([key, val]) => `${key}${val}%`).join('，');
  }
  return value ? String(value) : '';
}

function practiceListConfig(module, panel) {
  const key = `${module}:${panel}`;
  if (!practiceListConfigs.has(key)) {
    practiceListConfigs.set(key, computed(() => buildPracticeListConfig(module, panel)));
  }
  return practiceListConfigs.get(key).value;
}

function buildPracticeListConfig(module, panel) {
  const commonFilters = ['module_type', 'grade_id', 'dep_id', 'profession_id', 'status', 'keyword'];
  const filters = practiceFilters(module, panel, panel === 'schedules'
    ? ['module_type', 'grade_id', 'dep_id', 'profession_id', 'plan_id', 'place_type', 'status', 'keyword']
    : panel === 'projects'
      ? ['module_type', 'grade_id', 'dep_id', 'profession_id', 'plan_id', 'schedule_id', 'status', 'keyword']
    : panel === 'rooms'
      ? ['module_type', 'dep_id', 'status', 'keyword']
    : ['signIns', 'journals', 'reports'].includes(panel)
      ? ['module_type', 'grade_id', 'dep_id', 'profession_id', 'class_id', 'plan_id', 'project_id', 'status', 'date', 'keyword']
    : ['scores', 'courseScores'].includes(panel)
        ? ['module_type', 'grade_id', 'dep_id', 'profession_id', 'plan_id', 'keyword']
        : panel === 'archives'
          ? ['module_type', 'grade_id', 'dep_id', 'profession_id', 'plan_id', 'status', 'keyword']
        : commonFilters);
  const columns = {
    plans: [
      { prop: 'title', label: '开课任务', minWidth: 180 },
      { prop: 'grade_name', label: '年级', width: 100 },
      { prop: 'dep_name', label: '学院', minWidth: 140 },
      { prop: 'profession_name', label: '专业', minWidth: 140 },
      { prop: 'course_leader_name', label: '课程负责人', width: 120 },
      { prop: 'related_teacher_count', label: '任课教师数', width: 105 },
      { key: 'source_type', label: '来源', width: 100, formatter: row => practiceSourceText(row.source_type) },
      { key: 'approval_step', label: '审批流程', minWidth: 150, formatter: row => row.workflow?.instance_id ? `第 ${row.workflow.round} 轮 · ${row.status === 'wait' ? `节点 ${row.workflow.active_position}` : statusText(row.status)}` : '原业务审核' },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
      { prop: 'created_at', label: '创建时间', width: 168 },
    ],
    schedules: [
      { prop: 'title', label: '课表标题', minWidth: 180 },
      { prop: 'plan_title', label: '关联计划', minWidth: 160 },
      { prop: 'schedule_date', label: '日期', width: 110 },
      { key: 'time', label: '时间', width: 120, formatter: row => `${row.start_time || '-'}-${row.end_time || '-'}` },
      { key: 'place', label: '地点', minWidth: 180, formatter: row => row.room_name || row.base_name || row.location || '-' },
      { prop: 'student_count', label: '学生数', width: 90 },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
    ],
    projects: [
      { prop: 'title', label: '项目名称', minWidth: 180 },
      { prop: 'plan_title', label: '教学计划', minWidth: 160 },
      { prop: 'schedule_title', label: '关联课表', minWidth: 160 },
      { prop: 'grade_name', label: '年级', width: 100 },
      { prop: 'dep_name', label: '学院', minWidth: 130 },
      { prop: 'profession_name', label: '专业', minWidth: 140 },
      { prop: 'teacher_name', label: '负责人', width: 120 },
      { key: 'date_range', label: '执行日期', width: 160, formatter: row => [row.start_date, row.end_date].filter(Boolean).join(' 至 ') || '-' },
      { key: 'bound_student_count', label: '学生范围', width: 100, formatter: row => row.bound_student_count ?? row.student_count ?? 0 },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
    ],
    signIns: [
      { prop: 'student_name', label: '学生', width: 110 },
      { prop: 'student_num', label: '学号', width: 130 },
      { prop: 'project_title', label: '项目', minWidth: 180 },
      { prop: 'date', label: '日期', width: 110 },
      { prop: 'sign_time', label: '签到时间', width: 168 },
      { prop: 'location', label: '位置', minWidth: 180 },
      { prop: 'teacher_name', label: '负责老师', width: 120 },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
    ],
    journals: [
      { prop: 'title', label: '日志标题', minWidth: 180 },
      { prop: 'student_name', label: '学生', width: 110 },
      { prop: 'student_num', label: '学号', width: 130 },
      { prop: 'project_title', label: '项目', minWidth: 180 },
      { prop: 'date', label: '日期', width: 110 },
      { prop: 'content', label: '内容', minWidth: 240 },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
      { prop: 'created_at', label: '提交时间', width: 168 },
    ],
    reports: [
      { prop: 'title', label: '项目报告', minWidth: 180 },
      { prop: 'student_name', label: '学生', width: 110 },
      { prop: 'student_num', label: '学号', width: 130 },
      { prop: 'project_title', label: '项目', minWidth: 180 },
      { prop: 'content', label: '内容', minWidth: 240 },
      { prop: 'reflection_summary', label: '反思小结', minWidth: 220 },
      { prop: 'submitted_at', label: '提交时间', width: 168 },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
    ],
    syllabus: practiceDocumentColumns('大纲'),
    lessonPlans: practiceDocumentColumns('教案'),
    gradeRules: [
      { prop: 'title', label: '规则名称', minWidth: 180 },
      { prop: 'plan_title', label: '关联计划', minWidth: 160 },
      { key: 'ratio', label: '比例', minWidth: 220, formatter: row => practiceRatioText(row.ratio_json) || '-' },
      { prop: 'teacher_name', label: '任课教师', width: 120 },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
    ],
    scores: [
      { prop: 'student_name', label: '学生', width: 110 },
      { prop: 'student_num', label: '学号', width: 130 },
      { prop: 'grade_name', label: '年级', width: 100 },
      { prop: 'plan_title', label: '关联计划', minWidth: 160 },
      { prop: 'score_value', label: '成绩', width: 90 },
      { prop: 'teacher_name', label: '评分教师', width: 120 },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
    ],
    courseScores: [
      { prop: 'student_name', label: '学生', width: 110 },
      { prop: 'student_num', label: '学号', width: 130 },
      { prop: 'class_name', label: '班级', minWidth: 140 },
      { prop: 'expected_project_count', label: '应完成项目', width: 105 },
      { prop: 'accepted_project_count', label: '已通过项目', width: 105 },
      { prop: 'missing_project_count', label: '缺失成绩', width: 90 },
      { prop: 'preview_score', label: '试算成绩', width: 90, formatter: row => row.preview_score ?? '-' },
      { prop: 'final_score', label: '最终成绩', width: 90, formatter: row => row.final_score ?? '-' },
      { prop: 'status', label: '完成状态', width: 100, tag: true, tagType: row => row.status === 'completed' ? 'success' : 'warning', formatter: row => row.status === 'completed' ? '已完成' : '待完成' },
    ],
    reflections: practiceDocumentColumns('课程教学反思'),
    archives: [
      { prop: 'plan_title', label: '开课任务', minWidth: 180 },
      { prop: 'version_no', label: '版本', width: 82, formatter: row => `V${row.version_no || 1}` },
      { prop: 'grade_name', label: '年级', width: 100 },
      { prop: 'dep_name', label: '学院', minWidth: 130 },
      { prop: 'profession_name', label: '专业', minWidth: 140 },
      { prop: 'status', label: '状态', width: 100, tag: true, tagType: row => statusTagType(row.status), formatter: row => row.status === 'archived' ? '已归档' : '已失效' },
      { prop: 'created_at', label: '归档时间', width: 168 },
    ],
    rooms: [
      { prop: 'name', label: '场地名称', minWidth: 180 },
      { prop: 'code', label: '编号', width: 120 },
      { prop: 'dep_name', label: '学院', minWidth: 140 },
      { prop: 'room_type', label: '类型', width: 110 },
      { prop: 'capacity', label: '容量', width: 90 },
      { prop: 'location', label: '位置', minWidth: 180 },
      { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
    ],
  }[panel] || [];
  return {
    filters,
    columns: [
      {
        key: 'module_type',
        label: '类别',
        width: 90,
        tag: true,
        tagType: row => row.module_type === 'lab' ? 'warning' : 'success',
        formatter: row => row.module_type === 'lab' ? '实验' : '实训',
      },
      ...columns,
    ],
  };
}

function practiceDocumentColumns(label) {
  return [
    { prop: 'title', label: `${label}标题`, minWidth: 180 },
    { prop: 'plan_title', label: '关联计划', minWidth: 160 },
    { prop: 'grade_name', label: '年级', width: 100 },
    { prop: 'dep_name', label: '学院', minWidth: 130 },
    { prop: 'teacher_name', label: '任课教师', width: 120 },
    { prop: 'status', label: '状态', width: 90, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
    { prop: 'content', label: '内容', minWidth: 240 },
    { prop: 'created_at', label: '提交时间', width: 168 },
  ];
}

function practiceFilters(module, panel, keys) {
  if (isStudentRole.value) {
    return [];
  }
  if (isTeacherRole.value) {
    return practiceFilterDefinitions(module, panel, ['module_type', 'grade_id', 'keyword']);
  }
  return practiceFilterDefinitions(module, panel, keys);
}

function practiceFilterDefinitions(module, panel, keys) {
  const options = practiceModuleState(module).options;
  const values = practiceModuleState(module).filters[panel] || {};
  const definitions = {
    module_type: () => ({ key: 'module_type', label: '类别', type: 'select', options: practiceReadModuleTypeOptions() }),
    keyword: () => ({ key: 'keyword', label: '关键词', placeholder: '标题、课程、学生、内容' }),
    grade_id: () => ({ key: 'grade_id', label: '年级', type: 'select', options: optionItems(options.grades, 'grade_id', 'grade_name') }),
    dep_id: () => ({ key: 'dep_id', label: '学院', type: 'select', options: optionItems(listDepartments(options, departmentListKey('practice', panel)), 'dep_id', 'dep_name') }),
    profession_id: () => ({ key: 'profession_id', label: '专业', type: 'select', options: optionItems(listProfessions(options, values), 'profession_id', 'profession_name') }),
    class_id: () => ({ key: 'class_id', label: '班级', type: 'select', options: optionItems(filterAcademicClasses(options, values), 'class_id', 'class_name') }),
    plan_id: () => ({ key: 'plan_id', label: '教学计划', type: 'select', options: optionItems(filterAcademicItems(options.plans, values, ['grade_id', 'dep_id', 'profession_id', 'class_id']), 'id', 'title') }),
    project_id: () => ({ key: 'project_id', label: '项目', type: 'select', options: optionItems(filterAcademicItems(options.projects || [], values, ['grade_id', 'dep_id', 'profession_id', 'class_id', 'plan_id']), 'id', 'title') }),
    schedule_id: () => ({ key: 'schedule_id', label: '课表', type: 'select', options: optionItems(filterAcademicItems(options.schedules, values, ['grade_id', 'dep_id', 'profession_id', 'class_id', 'plan_id']), 'id', 'title') }),
    room_id: () => ({ key: 'room_id', label: '场地', type: 'select', options: optionItems(options.rooms, 'id', 'name') }),
    place_type: () => ({ key: 'place_type', label: '地点类型', type: 'select', options: practicePlaceTypeOptions() }),
    source_type: () => ({ key: 'source_type', label: '来源', type: 'select', options: practiceSourceTypeOptions() }),
    status: () => ({ key: 'status', label: '状态', type: 'select', options: statusOptions() }),
    date: () => ({ key: 'date', label: '日期', placeholder: 'YYYY-MM-DD' }),
  };
  return keys.map(key => definitions[key]?.()).filter(Boolean);
}

function practiceSourceTypeOptions() {
  return [
    { value: 'jw', label: '教务拉取' },
    { value: 'manual', label: '手动填报' },
  ];
}

function practicePlaceTypeOptions() {
  return [
    { value: 'inside', label: '校内' },
    { value: 'outside', label: '校外' },
  ];
}

function practiceReadModuleTypeOptions() {
  return [
    { value: 'all', label: '全部类别' },
    ...practiceWriteModuleTypeOptions,
  ];
}

function practiceSourceText(value) {
  return practiceSourceTypeOptions().find(item => item.value === value)?.label || value || '-';
}

function practiceProfessionOptions(module) {
  const state = practiceModuleState(module);
  if (state.dialog.panel === 'plans') {
    const { professions, classes, student_academics, students } = state.options;
    return filterAcademicProfessions({ professions, classes, student_academics, students }, state.form);
  }
  return filterAcademicProfessions(state.options, state.form);
}

function normalizePracticeCascade(module) {
  const state = practiceModuleState(module);
  const options = practiceProfessionOptions(module);
  const current = Number(state.form.profession_id || 0);
  if (current && !options.some(item => Number(item.profession_id) === current)) {
    state.form.profession_id = null;
  }
  normalizePracticeClass(module);
  normalizePracticePlan(module);
  normalizePracticeSchedule(module);
}

function normalizePracticeSchedule(module) {
  const state = practiceModuleState(module);
  const current = Number(state.form.schedule_id || 0);
  if (!current || practiceScheduleOptions(module).some(item => Number(item.id) === current)) {
    return;
  }
  state.form.schedule_id = null;
  state.form.teacher_id = null;
}

function handlePracticeProfessionChange(module) {
  const state = practiceModuleState(module);
  const profession = practiceProfessionOptions(module).find(item => Number(item.profession_id) === Number(state.form.profession_id || 0));
  if (!profession) {
    state.form.profession_id = null;
    normalizePracticeCascade(module);
    return;
  }
  state.form.grade_id = state.form.grade_id || profession.grade_id || null;
  state.form.dep_id = state.form.dep_id || profession.dep_id || null;
  normalizePracticeCascade(module);
}

function handlePracticePlanChange(module) {
  const state = practiceModuleState(module);
  const plan = state.options.plans.find(item => Number(item.id) === Number(state.form.plan_id || 0));
  if (!plan) {
    return;
  }
  ['grade_id', 'dep_id', 'profession_id', 'teacher_id', 'course_name'].forEach((field) => {
    if (hasFilterValue(plan[field])) {
      state.form[field] = plan[field];
    }
  });
  if (state.dialog.panel === 'gradeRules') {
    syncPracticeGradeRuleProjects(module);
  }
  if (state.dialog.panel === 'projects') normalizePracticeSchedule(module);
}

function handlePracticePlaceTypeChange(module) {
  const form = practiceModuleState(module).form;
  if (form.place_type === 'inside') {
    form.base_id = null;
    return;
  }
  form.room_id = null;
}

function handlePracticeScheduleChange(module) {
  const state = practiceModuleState(module);
  const schedule = state.options.schedules.find(item => Number(item.id) === Number(state.form.schedule_id || 0));
  if (!schedule) {
    return;
  }
  ['plan_id', 'grade_id', 'dep_id', 'profession_id', 'teacher_id', 'course_name'].forEach((field) => {
    if (hasFilterValue(schedule[field])) {
      state.form[field] = schedule[field];
    }
  });
  if (schedule.schedule_date) {
    state.form.start_date = state.form.start_date || schedule.schedule_date;
    state.form.end_date = state.form.end_date || schedule.schedule_date;
  }
  state.form.student_count = schedule.student_count || state.form.student_count || '';
}

function practiceClassOptions(module) {
  const state = practiceModuleState(module);
  return filterAcademicClasses(state.options, state.form);
}

function practicePlanOptions(module, panel) {
  const state = practiceModuleState(module);
  const planKeys = panel === 'schedules' ? ['grade_id', 'dep_id', 'profession_id'] : ['grade_id', 'dep_id', 'profession_id', 'class_id'];
  let plans = filterAcademicItems(practiceItemsByModuleType(state.options.plans, state.form.module_type), state.form, planKeys);
  if (isTeacherRole.value && ['projects', 'syllabus', 'gradeRules', 'reflections'].includes(panel)) {
    const teacherId = currentPracticeTeacherId(module);
    plans = plans.filter(item => Number(item.course_leader_id || 0) === teacherId);
  }
  if (panel === 'schedules') {
    return plans.filter(item => ['accept', 'enabled'].includes(String(item.status || '')));
  }
  return plans;
}

function practiceBaseOptions(module) {
  const state = practiceModuleState(module);
  const depId = state.form.dep_id;
  return (state.options.bases || []).filter(item => !hasFilterValue(depId) || !hasFilterValue(item.dep_id) || sameFilterValue(item.dep_id, depId));
}

function practiceScheduleOptions(module) {
  const state = practiceModuleState(module);
  const schedules = practiceItemsByModuleType(state.options.schedules, state.form.module_type)
    .filter(item => !state.form.plan_id || Number(item.plan_id) === Number(state.form.plan_id));
  return filterAcademicItems(schedules, state.form, ['grade_id', 'dep_id', 'profession_id']);
}

function practiceRoomOptions(module) {
  const state = practiceModuleState(module);
  return practiceItemsByModuleType(state.options.rooms, state.form.module_type);
}

function practiceProjectOptions(module) {
  const state = practiceModuleState(module);
  return practiceItemsByModuleType(state.options.projects || [], state.form.module_type);
}

function practiceScoreProjectOptions(module) {
  const state = practiceModuleState(module);
  const projects = practiceProjectOptions(module);
  if (!isTeacherRole.value) {
    return projects;
  }
  const teacherId = currentPracticeTeacherId(module);
  return projects.filter(project => Number(project.teacher_id || 0) === teacherId);
}

async function changePracticeExecutionProject(module) {
  const state = practiceModuleState(module);
  const { form, dialog } = state;
  const project = practiceProjectOptions(module).find(item => Number(item.id) === Number(form.project_id || 0));
  if (project?.module_type) {
    form.module_type = project.module_type;
  }
  if (dialog.panel !== 'reports' || form.id) return;
  Object.assign(form, { report_ready: false, attachment_ids: [], attachments: [] });
  if (!project) return;
  const session = internshipFoundationSessionKey();
  const current = () => state.form === form && state.dialog === dialog && session === internshipFoundationSessionKey();
  state.loading = true;
  state.message = '';
  try {
    const data = await fetchPracticeExecutionList(form.module_type, 'report', { project_id: project.id, page: 1, page_size: 1 });
    if (!current()) return;
    const existing = data.items?.find(item => Number(item.project_id || item.entity_id) === Number(project.id));
    if (existing && !['draft', 'modify'].includes(existing.status)) {
      state.message = '该项目已有已提交报告，请到项目报告列表查看';
      return;
    }
    if (existing) {
      Object.assign(form, emptyPracticeExecutionForm(existing));
      dialog.title = '编辑项目报告';
    }
    form.report_ready = true;
  } catch (error) {
    if (current()) state.message = error.message;
  } finally {
    if (current()) state.loading = false;
  }
}

async function uploadPracticeReportAttachments(module, event) {
  const state = practiceModuleState(module);
  const { form, dialog } = state;
  const files = [...(event.target.files || [])];
  event.target.value = '';
  if (!files.length || !form.report_ready || state.loading) return;
  const session = internshipFoundationSessionKey();
  const current = () => state.form === form && state.dialog === dialog && session === internshipFoundationSessionKey();
  state.message = '';
  state.loading = true;
  try {
    for (const file of files) {
      const uploaded = await uploadFile(file, { category: 'practice_report', is_temporary: 'true' });
      if (!current()) return;
      const id = Number(uploaded.file_id);
      if (!form.attachment_ids.includes(id)) {
        form.attachment_ids.push(id);
        form.attachments.push({ file_id: id, name: uploaded.name || file.name, url: uploaded.url || '' });
      }
    }
  } catch (error) {
    if (current()) state.message = error.message;
  } finally {
    if (current()) state.loading = false;
  }
}

function removePracticeReportAttachment(module, id) {
  const { form } = practiceModuleState(module);
  form.attachment_ids = form.attachment_ids.filter(fileId => fileId !== id);
  form.attachments = form.attachments.filter(file => file.file_id !== id);
}

async function changePracticeScoreProject(module) {
  const state = practiceModuleState(module);
  const project = practiceScoreProjectOptions(module).find(item => Number(item.id) === Number(state.form.project_id || 0));
  state.scoreStudents = [];
  state.scoreRule = null;
  if (!project) {
    state.form.student_id = null;
    return;
  }
  state.form.module_type = project.module_type;
  try {
    const data = await fetchPracticeProjectStudents(project.module_type, project.id);
    state.scoreStudents = data.items || [];
    state.scoreRule = data.rule || null;
    if (!state.scoreStudents.some(item => Number(item.student_id) === Number(state.form.student_id || 0))) {
      state.form.student_id = state.scoreStudents[0]?.student_id || null;
    }
    applyPracticeScoreStudent(module);
  } catch (error) {
    state.message = error.message;
  }
}

function applyPracticeScoreStudent(module) {
  const state = practiceModuleState(module);
  const student = state.scoreStudents.find(item => Number(item.student_id) === Number(state.form.student_id || 0));
  const items = student?.score_items && typeof student.score_items === 'object' ? student.score_items : {};
  state.form.id = student?.score_id || null;
  state.form.attendance_score = items.attendance_score ?? '';
  state.form.material_score = items.material_score ?? '';
  state.form.report_score = items.report_score ?? '';
  state.form.score_value = student?.score_value ?? '';
}

function practiceProjectScoreWeights(module) {
  const ratio = practiceModuleState(module).scoreRule?.ratio_json;
  return {
    attendance_score: Number(ratio?.attendance_weight ?? 20),
    material_score: Number(ratio?.operation_weight ?? 70),
    report_score: Number(ratio?.report_weight ?? 10),
  };
}

function practiceProjectScorePreview(module) {
  const form = practiceModuleState(module).form;
  const values = {
    attendance_score: form.attendance_score,
    material_score: form.material_score,
    report_score: form.report_score,
  };
  if (Object.values(values).some(value => value === '' || value === null || value === undefined || !Number.isFinite(Number(value)))) {
    return '';
  }
  const weights = practiceProjectScoreWeights(module);
  const score = Object.entries(values).reduce((total, [key, value]) => total + Number(value) * weights[key] / 100, 0);
  return Math.round(score * 100) / 100;
}

function practiceProjectScoreRuleText(module) {
  const weights = practiceProjectScoreWeights(module);
  return `计分规则：考勤与课堂表现 ${weights.attendance_score}% + 项目实操 ${weights.material_score}% + 项目报告 ${weights.report_score}%`;
}

function practiceCourseScorePlanOptions(module) {
  const state = practiceModuleState(module);
  const filters = state.filters.courseScores || {};
  return filterAcademicItems(state.options.plans || [], filters, ['grade_id', 'dep_id', 'profession_id', 'class_id'])
    .filter(plan => (!filters.module_type || filters.module_type === 'all' || plan.module_type === filters.module_type)
      && ['accept', 'enabled'].includes(String(plan.status || '')));
}

function selectedPracticeCourseScorePlan(module) {
  const state = practiceModuleState(module);
  const plans = practiceCourseScorePlanOptions(module);
  let plan = plans.find(item => Number(item.id) === Number(state.filters.courseScores.plan_id || 0));
  if (!plan) {
    plan = plans[0] || null;
    state.filters.courseScores.plan_id = plan?.id || '';
  }
  return plan;
}

function practiceArchivePlanOptions(module) {
  const state = practiceModuleState(module);
  const filters = state.filters.archives || {};
  return (state.options.plans || []).filter((plan) => {
    const matchesModule = !filters.module_type || filters.module_type === 'all' || plan.module_type === filters.module_type;
    const matchesGrade = !filters.grade_id || sameFilterValue(plan.grade_id, filters.grade_id);
    const matchesDepartment = !filters.dep_id || sameFilterValue(plan.dep_id, filters.dep_id);
    const matchesProfession = !filters.profession_id || sameFilterValue(plan.profession_id, filters.profession_id);
    return matchesModule && matchesGrade && matchesDepartment && matchesProfession
      && ['accept', 'enabled'].includes(String(plan.status || ''));
  });
}

function practiceArchiveDetailItems(module) {
  return practiceModuleState(module).dialog.archive?.snapshot_json?.items || [];
}

function practiceItemsByModuleType(items, moduleType) {
  return (items || []).filter(item => !item.module_type || item.module_type === moduleType);
}

function handlePracticeWriteModuleTypeChange(module) {
  const state = practiceModuleState(module);
  if (!practicePlanOptions(module, state.dialog.panel || 'plans').some(item => Number(item.id) === Number(state.form.plan_id || 0))) {
    state.form.plan_id = null;
  }
  if (!practiceScheduleOptions(module).some(item => Number(item.id) === Number(state.form.schedule_id || 0))) {
    state.form.schedule_id = null;
  }
  if (!practiceRoomOptions(module).some(item => Number(item.id) === Number(state.form.room_id || 0))) {
    state.form.room_id = null;
  }
  if (!practiceProjectOptions(module).some(item => Number(item.id) === Number(state.form.project_id || 0))) {
    state.form.project_id = null;
  }
  if (state.dialog.panel === 'reports' && !state.form.id) changePracticeExecutionProject(module);
}

async function handlePracticeScoreModuleTypeChange(module) {
  const state = practiceModuleState(module);
  handlePracticeWriteModuleTypeChange(module);
  state.scoreStudents = [];
  state.scoreRule = null;
  state.form.student_id = null;
  state.form.project_id = practiceScoreProjectOptions(module)[0]?.id || null;
  await changePracticeScoreProject(module);
}

function practiceScheduleLabel(schedule) {
  return [
    schedule.title || schedule.course_name || `课表 ${schedule.id}`,
    schedule.schedule_date,
    schedule.teacher_name,
    [schedule.start_time, schedule.end_time].filter(Boolean).join('-'),
  ].filter(Boolean).join(' / ');
}

function normalizePracticeClass(module) {
  const state = practiceModuleState(module);
  const current = Number(state.form.class_id || 0);
  if (!current || practiceClassOptions(module).some(item => Number(item.class_id) === current)) {
    return;
  }
  state.form.class_id = null;
}

function normalizePracticePlan(module) {
  const state = practiceModuleState(module);
  const current = Number(state.form.plan_id || 0);
  if (!current || practicePlanOptions(module, 'schedules').some(item => Number(item.id) === current)) {
    return;
  }
  state.form.plan_id = null;
}

function validatePracticeForm(module, panel, form) {
  if (!['lab', 'training'].includes(form.module_type)) {
    return '请选择实验或实训类别';
  }
  const title = String(form.title || form.course_name || '').trim();
  if (panel === 'plans') {
    if (!title) {
      return '请填写教学计划标题或课程名称';
    }
    if (!form.grade_id) {
      return '请选择年级';
    }
    if (!form.dep_id) {
      return '请选择学院';
    }
    if (!form.profession_id) {
      return '请选择专业';
    }
    if (!practiceProfessionOptions(module).some(item => Number(item.profession_id) === Number(form.profession_id))) return '专业与所选年级、学院不匹配，请重新选择';
    if (form.teacher_id && !practiceModuleState(module).options.teachers.some(item => Number(item.teacher_id) === Number(form.teacher_id))) return '任课教师不可用，请重新选择';
  }
  if (panel === 'gradeRules' && practiceGradeRuleTotal(module) !== 100) {
    return '成绩比例合计必须为 100%';
  }
  if (panel === 'gradeRules' && form.ratio_projects.length && Math.abs(practiceProjectWeightTotal(module) - 100) > 0.001) {
    return '课程项目权重合计必须为 100%';
  }
  if (panel !== 'schedules') {
    if (panel === 'projects') {
      if (!title) {
        return '请填写项目名称';
      }
      if (!form.schedule_id) {
        return '请选择已发布课表';
      }
      if (!form.teacher_id) {
        return '请选择项目负责人';
      }
      if (form.start_date && form.end_date && String(form.end_date) < String(form.start_date)) {
        return '项目结束日期不能早于开始日期';
      }
    }
    return '';
  }
  if (!form.plan_id) {
    return '请选择已审核通过的教学计划';
  }
  if (!practicePlanOptions(module, panel).some(item => Number(item.id) === Number(form.plan_id))) {
    return '请选择已审核通过且匹配当前条件的教学计划';
  }
  if (!form.teacher_id) {
    return '请选择任课教师';
  }
  if (!form.grade_id || !form.dep_id || !form.profession_id) {
    return '请选择完整的年级、学院和专业';
  }
  if (!form.schedule_date || !form.period_start_id || !form.period_end_id) {
    return '请选择日期和起止课节';
  }
  if (!practicePeriodEndOptions(module).some(item => Number(item.id) === Number(form.period_end_id))) {
    return '结束课节不能早于起始课节';
  }
  if ((form.place_type || 'inside') === 'inside' && !form.room_id) {
    return '请选择可用实验实训室';
  }
  if ((form.place_type || 'inside') === 'outside' && !form.base_id && !String(form.location || '').trim()) {
    return '校外安排需选择基地或填写地点';
  }
  return '';
}

function practiceQueryParams(module, panel, page = 1) {
  const state = practiceModuleState(module);
  const filters = state.filters[panel] || {};
  const params = {
    page,
    page_size: state.lists[panel]?.pagination.page_size || 20,
  };
  const entity = practicePanelEntity(panel);
  if (entity) {
    params.entity = entity;
  }
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) {
      params[key] = value;
    }
  });
  return params;
}

function setPracticeFilter(module, panel, event) {
  const state = practiceModuleState(module);
  const values = state.filters[panel];
  practicePanelRequests.delete(panel);
  values[event.key] = event.value ?? '';
  if (event.key === 'module_type') {
    state.module_type = values.module_type || 'all';
  }
  normalizeFilterCascade(values, state.options, event.key, departmentListKey('practice', panel));
  for (const definition of practiceFilterDefinitions(module, panel, ['schedule_id', 'project_id'])) {
    if (hasFilterValue(values[definition.key]) && !definition.options.some(item => sameFilterValue(item.value, values[definition.key]))) {
      values[definition.key] = '';
    }
  }
}

function resetPracticeFilters(module, panel) {
  const state = practiceModuleState(module);
  practicePanelRequests.delete(panel);
  state.filters[panel] = {
    ...emptyPracticeFilters(),
    ...organizationScopeDefaults(state.options, 'practice'),
  };
  normalizeFilterCascade(state.filters[panel], state.options, '', departmentListKey('practice', panel));
  loadPracticePanel(module, panel, 1);
}

function loadPracticeOptions(module) {
  if (!hasPermission('practice:view') || wechatBlocked.value) return;
  const state = practiceModuleState(module);
  const moduleType = state.module_type;
  return practiceOptionsLoader.load(
    () => `${internshipFoundationSessionKey()}:${state.module_type}`,
    () => fetchPracticeOptions(moduleType, { student_options: 'academic' }),
    (options) => {
      state.options = { ...emptyPracticeOptions(), ...(options || {}) };
      const defaults = organizationScopeDefaults(state.options, 'practice');
      Object.keys(state.filters).forEach(panel => {
        state.filters[panel].module_type = moduleType;
        applyAcademicDefaults(state.filters[panel], defaults);
        normalizeFilterCascade(state.filters[panel], state.options, '', departmentListKey('practice', panel));
      });
    },
  );
}

async function loadPracticePanel(module, panel = 'overview', page = 1, forceFoundation = false) {
  if (!hasPermission('practice:view') || wechatBlocked.value) {
    return;
  }
  const state = practiceModuleState(module);
  const revision = ++practiceLoadRequest;
  const moduleType = state.module_type;
  const scope = () => `${internshipFoundationSessionKey()}:${state.module_type}`;
  const key = scope();
  practicePanelRequests.set(panel, revision);
  const current = () => practicePanelRequests.get(panel) === revision && key === scope();
  state.loading = true;
  state.message = '';
  try {
    if (practiceClassView(panel)) {
      if (panel !== 'signIns' && isTeacherRole.value) await loadPracticeOptions(module);
      return;
    }
    if (forceFoundation) {
      practiceOptionsLoader.clear();
      practiceOverviewLoader.clear();
    }
    const optionsReady = loadPracticeOptions(module);
    if (panel === 'overview') {
      await waitForPanelLoads([
        optionsReady,
        practiceOverviewLoader.load(scope, () => fetchPracticeOverview(moduleType), (overview) => {
          state.overview = { ...emptyPracticeOverview(), ...(overview || {}) };
        }),
      ]);
      return;
    }
    if (!(await optionsReady) || !current()) return;
    if (panel === 'schedules' && state.schedule.view === 'board') {
      await loadPracticeScheduleWeek(module, current);
    } else if (panel === 'courseScores') {
      const plan = selectedPracticeCourseScorePlan(module);
      if (!plan) {
        state.courseScore = { plan: null, rule: null, summary: null };
        state.lists.courseScores.items = [];
        state.lists.courseScores.pagination = { ...state.lists.courseScores.pagination, page, total: 0 };
        return;
      }
      const data = await fetchPracticeCourseScores(plan.module_type, practiceQueryParams(module, panel, page));
      if (!current()) return;
      state.courseScore = {
        plan: data.plan || plan,
        rule: data.rule || null,
        summary: data.summary || null,
      };
      state.lists.courseScores.items = data.items || [];
      state.lists.courseScores.pagination = {
        ...state.lists.courseScores.pagination,
        ...(data.pagination || {}),
      };
    } else {
      const data = panel === 'archives'
        ? await fetchPracticeArchives(practiceRequestModuleType(module, state.filters[panel].module_type), practiceQueryParams(module, panel, page))
        : isPracticeExecutionPanel(panel)
        ? await fetchPracticeExecutionList(practiceRequestModuleType(module, state.filters[panel].module_type), practiceExecutionType(panel), practiceExecutionQueryParams(module, panel, page))
        : await fetchPracticeList(practiceRequestModuleType(module, state.filters[panel].module_type), practiceQueryParams(module, panel, page));
      if (!current()) return;
      state.lists[panel].items = data.items || [];
      state.lists[panel].pagination = {
        ...state.lists[panel].pagination,
        ...(data.pagination || {}),
      };
    }
  } catch (error) {
    if (revision === practiceLoadRequest && current()) state.message = error.message;
  } finally {
    if (revision === practiceLoadRequest) state.loading = false;
  }
}

async function exportPracticeScheduleList(module) {
  const state = practiceModuleState(module);
  if (state.loading) {
    return;
  }
  state.loading = true;
  state.message = '';
  try {
    const moduleType = practiceRequestModuleType(module, state.filters.schedules.module_type);
    const query = practiceQueryParams(module, 'schedules', 1);
    await exportPracticeSchedules(moduleType, query);
    ElMessage.success('课表导出任务已创建');
  } catch (error) {
    state.message = error.message;
  } finally {
    state.loading = false;
  }
}

async function openPracticeDialog(module, panel, row = null) {
  const state = practiceModuleState(module);
  state.message = '';
  state.form = panel === 'scores'
    ? emptyPracticeExecutionForm(row || {})
    : isPracticeExecutionPanel(panel)
    ? emptyPracticeExecutionForm(row || {})
    : emptyPracticeForm(row || {});
  state.form.module_type = row?.module_type || row?.entity_type || practiceWriteModuleType(state.module_type);
  if (!row) {
    if (isPracticeExecutionPanel(panel) || panel === 'scores') {
      state.form.project_id = (panel === 'scores' ? practiceScoreProjectOptions(module) : practiceProjectOptions(module))[0]?.id || null;
    } else {
      const defaults = organizationScopeDefaults(state.options, 'practice');
      state.form.grade_id = defaults.grade_id || currentGradeId(state.options) || null;
      state.form.dep_id = defaults.dep_id || state.options.departments[0]?.dep_id || null;
      state.form.profession_id = defaults.profession_id || null;
      state.form.class_id = defaults.class_id || null;
      state.form.plan_id = practiceNeedsPlan(panel) ? practicePlanOptions(module, panel)[0]?.id || null : null;
      state.form.status = practiceDefaultStatus(panel);
    }
  }
  state.dialog = {
    ...emptyOperationDialog(),
    type: panel === 'scores' ? 'scoreProject' : (isPracticeExecutionPanel(panel) ? 'execution' : 'edit'),
    title: `${row ? '编辑' : '新增'}${practicePanelLabel(panel)}`,
    entity: practicePanelEntity(panel),
    panel,
    row,
  };
  if (panel === 'gradeRules') {
    handlePracticePlanChange(module);
  }
  if (panel === 'scores') {
    await changePracticeScoreProject(module);
  }
  if (panel === 'reports' && !row?.id) await changePracticeExecutionProject(module);
}

function closePracticeDialog(module) {
  practiceModuleState(module).dialog = emptyOperationDialog();
}

async function confirmPracticeDialog(module) {
  const state = practiceModuleState(module);
  if (state.loading) {
    return;
  }
  if (state.dialog.type === 'execution') {
    await savePracticeExecutionDialog(module);
    return;
  }
  if (state.dialog.type === 'scoreProject') {
    await savePracticeProjectScoreDialog(module, 'wait');
    return;
  }
  if (state.dialog.type === 'planTeachers') {
    await savePracticePlanTeacherDialog(module);
    return;
  }
  if (state.dialog.type === 'archivePlan') {
    await loadPracticeArchiveCheck(module);
    return;
  }
  if (state.dialog.type === 'edit') {
    await savePractice(module);
    return;
  }
  if (state.dialog.type === 'review') {
    const error = validatePracticeReviewReason(module, state.dialog.entity, state.dialog.status, state.dialog.reason);
    if (error) {
      state.message = error;
      return;
    }
    await reviewPractice(module);
    return;
  }
  if (state.dialog.type === 'reopen') {
    const error = validatePracticeReviewReason(module, state.dialog.entity, 'modify', state.dialog.reason, '修改理由');
    if (error) {
      state.message = error;
      return;
    }
    await requestPracticeReopen(module);
  }
}

function practiceDialogUsesWorkflowButtons(module) {
  const state = practiceModuleState(module);
  if (state.dialog.type === 'scoreProject') {
    return true;
  }
  if (state.dialog.type === 'execution') {
    return Boolean(practiceReviewEntity(state.dialog.panel));
  }
  if (state.dialog.type !== 'edit') {
    return false;
  }
  return Boolean(practiceReviewEntity(state.dialog.panel));
}

async function submitPracticeWorkflowDialog(module, status) {
  const state = practiceModuleState(module);
  if (state.loading) {
    return;
  }
  if (state.dialog.type === 'execution') {
    await savePracticeExecutionDialog(module, status);
    return;
  }
  if (state.dialog.type === 'scoreProject') {
    await savePracticeProjectScoreDialog(module, status);
    return;
  }
  state.form.status = status;
  await savePractice(module, status);
}

function practiceExecutionQueryParams(module, panel, page = 1) {
  const state = practiceModuleState(module);
  const filters = state.filters[panel] || {};
  const params = {
    page,
    page_size: state.lists[panel]?.pagination.page_size || 20,
  };
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) {
      params[key] = value;
    }
  });
  return params;
}

async function savePracticeExecutionDialog(module, workflowStatus = 'wait') {
  const state = practiceModuleState(module);
  if (state.loading) {
    return;
  }
  const panel = state.dialog.row ? state.dialog.panel || currentPracticeDialogPanel(module) : currentPracticeDialogPanel(module);
  const execution = practiceExecutionType(panel);
  if (!state.form.project_id) {
    state.message = '请选择项目';
    return;
  }
  if (!['lab', 'training'].includes(state.form.module_type)) {
    state.message = '请选择实验或实训类别';
    return;
  }
  if (execution !== 'sign_in' && !String(state.form.content || '').trim()) {
    state.message = '请填写内容';
    return;
  }
  if (execution === 'report' && workflowStatus === 'wait' && !String(state.form.reflection_summary || '').trim()) {
    state.message = '提交审核前请填写反思小结';
    return;
  }
  if (execution === 'report' && !state.form.report_ready) {
    state.message = '请先确认该项目报告可编辑';
    return;
  }
  state.loading = true;
  state.message = '';
  try {
    const saved = await savePracticeExecution(state.form.module_type, execution, {
      id: state.form.id || undefined,
      project_id: state.form.project_id,
      student_id: state.form.student_id || undefined,
      title: state.form.title,
      date: state.form.date,
      content: state.form.content,
      reflection_summary: state.form.reflection_summary,
      ...(execution === 'report' ? { attachment_ids: state.form.attachment_ids } : {}),
      location: state.form.location,
      longitude: state.form.longitude,
      latitude: state.form.latitude,
      remark: state.form.remark,
      status: execution === 'sign_in' ? 'signed' : workflowStatus,
    });
    if (execution === 'report' && workflowStatus === 'draft') {
      state.form.id = saved.id;
      ElMessage.success('项目报告草稿已保存');
    } else closePracticeDialog(module);
    await loadPracticePanel(module, panel, state.lists[panel]?.pagination.page || 1, true);
  } catch (error) {
    state.message = error.message;
  } finally {
    state.loading = false;
  }
}

async function savePracticeProjectScoreDialog(module, workflowStatus = 'wait') {
  const state = practiceModuleState(module);
  if (!state.form.project_id || !state.form.student_id) {
    state.message = '请选择项目和学生';
    return;
  }
  if (!['lab', 'training'].includes(state.form.module_type)) {
    state.message = '请选择实验或实训类别';
    return;
  }
  state.loading = true;
  state.message = '';
  try {
    await savePracticeProjectScore(state.form.module_type, {
      project_id: state.form.project_id,
      student_id: state.form.student_id,
      attendance_score: state.form.attendance_score,
      material_score: state.form.material_score,
      report_score: state.form.report_score,
      status: workflowStatus,
    });
    closePracticeDialog(module);
    await loadPracticePanel(module, 'scores', state.lists.scores?.pagination.page || 1, true);
  } catch (error) {
    state.message = error.message;
  } finally {
    state.loading = false;
  }
}

function currentPracticeDialogPanel(module) {
  const state = practiceModuleState(module);
  if (state.dialog.panel) {
    return state.dialog.panel;
  }
  return Object.keys(state.lists).find(panel => practicePanelEntity(panel) === state.dialog.entity) || 'plans';
}

async function openPracticePlanTeachers(module, row) {
  const state = practiceModuleState(module);
  if (!row?.id || state.loading) {
    return;
  }
  state.dialog = {
    ...emptyOperationDialog(),
    type: 'planTeachers',
    title: '维护课程教师',
    description: row.title || row.course_name || `开课任务 ${row.id}`,
    row,
    plan_id: row.id,
  };
  state.loading = true;
  state.message = '';
  try {
    const data = await fetchPracticePlanTeachers(practiceWriteModuleType(row.module_type), row.id);
    const teachers = data.teachers || [];
    const leader = teachers.find(item => item.teacher_role === 'leader');
    state.dialog.course_leader_id = leader?.teacher_id || row.course_leader_id || null;
    state.dialog.teacher_ids = teachers
      .filter(item => item.teacher_role !== 'leader')
      .map(item => item.teacher_id);
  } catch (error) {
    state.message = error.message;
    closePracticeDialog(module);
  } finally {
    state.loading = false;
  }
}

async function savePracticePlanTeacherDialog(module) {
  const state = practiceModuleState(module);
  const { row, plan_id: planId, course_leader_id: leaderId } = state.dialog;
  if (!planId || !leaderId) {
    state.message = '请选择课程负责人';
    return;
  }
  const teacherIds = [...new Set((state.dialog.teacher_ids || [])
    .map(Number)
    .filter(teacherId => teacherId > 0 && teacherId !== Number(leaderId)))];
  state.loading = true;
  state.message = '';
  try {
    await savePracticePlanTeachers(practiceWriteModuleType(row?.module_type), {
      plan_id: planId,
      course_leader_id: leaderId,
      teacher_ids: teacherIds,
    });
    closePracticeDialog(module);
    await loadPracticePanel(module, 'plans', state.lists.plans.pagination.page || 1, true);
    ElMessage.success('课程教师已更新');
  } catch (error) {
    state.message = error.message;
  } finally {
    state.loading = false;
  }
}

function openPracticeArchiveCheck(module) {
  const state = practiceModuleState(module);
  state.archiveCheck = null;
  state.dialog = {
    ...emptyOperationDialog(),
    type: 'archivePlan',
    title: '归档检查',
    plan_id: practiceArchivePlanOptions(module)[0]?.id || null,
  };
}

async function loadPracticeArchiveCheck(module) {
  const state = practiceModuleState(module);
  const planId = Number(state.dialog.plan_id || 0);
  const plan = practiceArchivePlanOptions(module).find(item => Number(item.id) === planId);
  if (!plan) {
    state.message = '请选择可归档的开课任务';
    return;
  }
  state.loading = true;
  state.message = '';
  try {
    state.archiveCheck = await fetchPracticeArchiveCheck(practiceWriteModuleType(plan.module_type), planId);
    closePracticeDialog(module);
  } catch (error) {
    state.message = error.message;
  } finally {
    state.loading = false;
  }
}

function closePracticeArchiveCheck(module) {
  practiceModuleState(module).archiveCheck = null;
}

function practiceArchiveStatusText(status) {
  return {
    accepted: '已完成',
    pending: '待审核',
    modify: '需修改',
    missing: '未提交',
    draft: '草稿',
  }[status] || '未知';
}

function practiceArchiveCheckSummary(module) {
  const check = practiceModuleState(module).archiveCheck;
  if (!check) {
    return '';
  }
  if (check.ready) {
    return '必交材料已齐全且审核通过，可以正式归档';
  }
  return `缺少 ${check.missing_items?.length || 0} 项，待处理 ${check.pending_items?.length || 0} 项`;
}

function canCreatePracticeArchive(module) {
  if (!canManagePractice(module)) {
    return false;
  }
  if (isAdminRole.value) {
    return true;
  }
  const planId = Number(practiceModuleState(module).archiveCheck?.plan?.id || 0);
  const plan = (practiceModuleState(module).options.plans || []).find(item => Number(item.id) === planId);
  return isTeacherRole.value && Number(plan?.course_leader_id || 0) === currentPracticeTeacherId(module);
}

async function confirmCreatePracticeArchive(module) {
  const state = practiceModuleState(module);
  const check = state.archiveCheck;
  const planId = Number(check?.plan?.id || 0);
  if (!check?.ready || !planId || state.loading) {
    return;
  }
  if (!window.confirm(`确认归档开课任务「${check.plan.title || check.plan.course_name || planId}」？队列完成后将登记只读版本，可在下载中心领取。`)) {
    return;
  }
  const scope = downloadTaskScope.value;
  state.loading = true;
  state.message = '';
  try {
    const { task } = await createPracticeArchive(practiceWriteModuleType(check.plan.module_type), planId);
    if (scope !== downloadTaskScope.value) return;
    state.archiveCheck = null;
    ElMessage.success(`归档任务 #${task.id} 已提交，完成后可在下载中心领取`);
    openDownloadCenter({ id: task.id, action: 'locate' });
  } catch (error) {
    if (scope === downloadTaskScope.value) state.message = error.message;
  } finally {
    state.loading = false;
  }
}

async function openPracticeArchiveDetail(module, row) {
  const state = practiceModuleState(module);
  if (!row?.id || state.loading) {
    return;
  }
  state.dialog = {
    ...emptyOperationDialog(),
    type: 'archiveDetail',
    title: '归档版本详情',
    archive: row,
  };
  state.loading = true;
  state.message = '';
  try {
    state.dialog.archive = await fetchPracticeArchiveDetail(practiceWriteModuleType(row.module_type), row.id);
  } catch (error) {
    state.message = error.message;
    closePracticeDialog(module);
  } finally {
    state.loading = false;
  }
}

async function downloadPracticeArchive(module, row = null) {
  const state = practiceModuleState(module);
  const archive = row || state.dialog.archive;
  if (!archive?.id || state.loading) {
    return;
  }
  const scope = downloadTaskScope.value;
  state.loading = true;
  state.message = '';
  try {
    const { task } = await exportPracticeArchive(practiceWriteModuleType(archive.module_type), archive.id);
    if (scope !== downloadTaskScope.value) return;
    if (state.dialog.type === 'archiveDetail') closePracticeDialog(module);
    ElMessage.success(`领取任务 #${task.id} 已提交`);
    openDownloadCenter({ id: task.id, action: 'locate' });
  } catch (error) {
    if (scope === downloadTaskScope.value) state.message = error.message;
  } finally {
    state.loading = false;
  }
}

async function savePractice(module, workflowStatus = null) {
  const state = practiceModuleState(module);
  if (state.loading) {
    return;
  }
  const form = state.form, dialog = state.dialog, session = internshipFoundationSessionKey();
  const sameSession = () => state === practiceModuleState(module) && session === internshipFoundationSessionKey();
  const current = () => sameSession() && state.form === form && state.dialog === dialog;
  const panel = currentPracticeDialogPanel(module);
  const error = validatePracticeForm(module, panel, state.form);
  if (error) {
    state.message = error;
    return;
  }
  const payload = {
    ...state.form,
    entity: state.dialog.entity,
    status: workflowStatus || state.form.status,
    ratio_json: panel === 'gradeRules' ? {
      attendance_weight: Number(state.form.attendance_weight || 0),
      operation_weight: Number(state.form.operation_weight || 0),
      report_weight: Number(state.form.report_weight || 0),
      projects: state.form.ratio_projects || [],
    } : ratioTextToJson(state.form.ratio_text),
  };
  state.loading = true;
  state.message = '';
  try {
    const result = await savePracticeItem(form.module_type, panel === 'plans' ? planSubmissionPayload(form, payload) : payload);
    if (!current()) return;
    if (!Number.isInteger(Number(result?.id)) || Number(result.id) <= 0) throw new Error('保存结果未确认，请刷新列表核对');
    state.form.id = result.id;
    if (workflowStatus && result.status !== workflowStatus) {
      throw new Error('保存后的状态未确认为所选状态，请刷新列表核对后再操作');
    }
    closePracticeDialog(module);
    ElMessage.success(workflowStatus === 'wait' ? '已提交审核' : '已保存');
    await loadPracticePanel(module, panel, state.lists[panel]?.pagination.page || 1, true);
  } catch (error) {
    if (current()) state.message = error.message;
  } finally {
    if (sameSession()) state.loading = false;
  }
}

function ratioTextToJson(value) {
  const text = String(value || '').trim();
  if (!text) {
    return [];
  }
  return text.split(/[，,;\n]+/).map((part) => {
    const item = part.trim();
    const match = item.match(/^(.+?)(\d+(?:\.\d+)?)%?$/);
    return match ? { name: match[1].trim(), weight: Number(match[2]) } : { name: item, weight: null };
  });
}

function canReviewPracticeRow(module, panel, row) {
  if (panel === 'plans' && row?.workflow?.instance_id) return row.status === 'wait' && Boolean(row.workflow.can_review);
  return Boolean(row && row.status === 'wait' && practiceReviewEntity(panel) && canApprovePracticeRow(module, panel, row));
}

function canReopenPracticeRow(module, panel, row) {
  return Boolean(row && row.status === 'accept' && practiceReviewEntity(panel) && canApprovePracticeRow(module, panel, row));
}

function canApprovePracticeRow(module, panel, row) {
  if (!canApprovePractice(module)) {
    return false;
  }
  if (!isTeacherRole.value) {
    return true;
  }
  if (isPracticeExecutionPanel(panel)) {
    return true;
  }
  if (panel !== 'scores') {
    return false;
  }

  const teacherId = currentPracticeTeacherId(module);
  const plan = (practiceModuleState(module).options.plans || [])
    .find(item => Number(item.id) === Number(row?.plan_id || 0));
  return teacherId > 0 && Number(plan?.course_leader_id || 0) === teacherId;
}

async function openPracticeReviewDialog(module, panel, row, status) {
  if (panel === 'plans' && row?.workflow?.instance_id) { openPracticePlanWorkflow(module, row); return; }
  if (!canReviewPracticeRow(module, panel, row)) {
    practiceModuleState(module).message = '仅待审核数据可处理';
    return;
  }
  const state = practiceModuleState(module);
  const actionText = status === 'accept' ? '通过' : '退回';
  state.dialog = {
    ...emptyOperationDialog(),
    type: 'review',
    title: `${actionText}${practicePanelLabel(panel)}`,
    description: `请确认是否${actionText}「${row.title || row.name || row.id}」。`,
    entity: practiceReviewEntity(panel),
    panel,
    status,
    row,
    reason: status === 'accept' ? '同意' : '',
  };
  await loadPracticeDialogReviewDraft(module);
}

function openPracticePlanWorkflow(module, row) {
  const type = row.module_type || practiceModuleState(module).module_type;
  if (!['lab', 'training'].includes(type)) return;
  practiceModuleState(module).dialog = { ...emptyOperationDialog(), type: 'workflow', title: '教学计划审批', workflowEntity: `${type}_plan`, panel: 'plans', row };
}

function openPracticeReopenDialog(module, panel, row) {
  if (!canReopenPracticeRow(module, panel, row)) {
    practiceModuleState(module).message = '仅已通过数据可发起通过后修改';
    return;
  }
  const state = practiceModuleState(module);
  state.dialog = {
    ...emptyOperationDialog(),
    type: 'reopen',
    title: `通过后修改${practicePanelLabel(panel)}`,
    description: `此操作会新增审核记录，并将「${row.title || row.name || row.id}」改为需修改。`,
    entity: practiceReviewEntity(panel),
    panel,
    status: 'modify',
    row,
    reason: '',
  };
}

async function openPracticeTimelineDialog(module, panel, row) {
  if (panel === 'plans' && row?.workflow?.instance_id) { openPracticePlanWorkflow(module, row); return; }
  const state = practiceModuleState(module);
  state.dialog = {
    ...emptyOperationDialog(),
    type: 'timeline',
    title: `${practicePanelLabel(panel)}流程记录`,
    description: row.title || row.name || String(row.id),
    entity: practiceReviewEntity(panel),
    row,
  };
  const dialog = state.dialog;
  const session = internshipFoundationSessionKey();
  const current = () => state.dialog === dialog && session === internshipFoundationSessionKey();
  state.loading = true;
  state.message = '';
  try {
    const data = isPracticeExecutionPanel(panel)
      ? await fetchPracticeExecutionTimeline(practiceRequestModuleType(module, row.module_type), { execution: practiceExecutionType(panel), id: row.id })
      : await fetchPracticeTimeline(practiceRequestModuleType(module, row.module_type), { entity: practiceReviewEntity(panel), id: row.id });
    if (!current()) return;
    if (panel === 'plans' && data.workflow?.instance_id) { state.loading = false; openPracticePlanWorkflow(module, { ...row, workflow: data.workflow }); return; }
    state.dialog.cycles = normalizeTimelineCycles(data);
  } catch (error) {
    if (current()) state.message = error.message;
  } finally {
    if (current()) state.loading = false;
  }
}

async function loadPracticeDialogReviewDraft(module) {
  const state = practiceModuleState(module);
  const dialog = state.dialog;
  const { entity, panel, row } = dialog;
  if (!entity || !row?.id) {
    return;
  }
  const params = isPracticeExecutionPanel(panel)
    ? { execution: practiceExecutionType(panel), id: row.id }
    : { entity, id: row.id };
  const session = internshipFoundationSessionKey();
  const current = () => state.dialog === dialog && session === internshipFoundationSessionKey();
  let edited = false;
  const stopWatching = watch(() => [dialog.status, dialog.reason], () => { edited = true; }, { flush: 'sync' });
  try {
    const data = await fetchPracticeReviewDraft(practiceRequestModuleType(module, row.module_type), params);
    const draft = data.draft || null;
    if (current() && !edited && !state.loading && draft) {
      dialog.status = draft.review_status || dialog.status;
      dialog.reason = draft.opinion || '';
    }
  } catch (error) {
    if (current() && !edited) state.message = error.message;
  } finally {
    stopWatching();
  }
}

async function savePracticeDialogReviewDraft(module) {
  const state = practiceModuleState(module);
  if (state.loading) {
    return;
  }
  const { entity, panel, row, status, reason } = state.dialog;
  if (!entity || !row?.id) {
    return;
  }
  const payload = isPracticeExecutionPanel(panel)
    ? { execution: practiceExecutionType(panel), id: row.id, status, opinion: reason }
    : { entity, id: row.id, status, opinion: reason };
  state.loading = true;
  state.message = '';
  try {
    await savePracticeReviewDraft(practiceRequestModuleType(module, row.module_type), payload);
    state.message = '审核草稿已保存';
  } catch (error) {
    state.message = error.message;
  } finally {
    state.loading = false;
  }
}

function practiceReviewRule(module, entity, status) {
  return practiceModuleState(module).options.review_rules?.[entity]?.[status]
    || { min: 0, max: null };
}

function practiceReviewRuleText(module, entity, status, label = null) {
  const rule = practiceReviewRule(module, entity, status);
  const fieldLabel = label || (status === 'modify' ? '退回原因' : '审核意见');
  if (!rule.min && !rule.max) {
    return `${fieldLabel}字数不限制`;
  }
  if (rule.min && rule.max) {
    return `${fieldLabel}需 ${rule.min}-${rule.max} 字`;
  }
  if (rule.min) {
    return `${fieldLabel}至少 ${rule.min} 字`;
  }
  return `${fieldLabel}最多 ${rule.max} 字`;
}

function practiceReviewRuleMax(module, entity, status) {
  return practiceReviewRule(module, entity, status).max || null;
}

function practiceReviewRuleMaxText(module, entity, status) {
  return practiceReviewRuleMax(module, entity, status) || '不限';
}

function trimPracticeReviewReasonMax(module, event) {
  const state = practiceModuleState(module);
  const max = practiceReviewRuleMax(module, state.dialog.entity, state.dialog.status);
  if (!max) {
    return;
  }
  const chars = Array.from(String(event.target.value || ''));
  if (chars.length <= max) {
    return;
  }
  const value = chars.slice(0, max).join('');
  event.target.value = value;
  state.dialog.reason = value;
}

function validatePracticeReviewReason(module, entity, status, reason, label = null) {
  const rule = practiceReviewRule(module, entity, status);
  const length = textLength(reason);
  const fieldLabel = label || (status === 'modify' ? '退回原因' : '审核意见');
  if (rule.min && length < rule.min) {
    return `${fieldLabel}至少 ${rule.min} 字`;
  }
  if (rule.max && length > rule.max) {
    return `${fieldLabel}最多 ${rule.max} 字`;
  }
  return '';
}

async function reviewPractice(module) {
  const state = practiceModuleState(module);
  const panel = state.dialog.panel || practiceSidebarItems().find(item => practiceReviewEntity(item.key) === state.dialog.entity)?.key || 'plans';
  state.loading = true;
  state.message = '';
  try {
    if (isPracticeExecutionPanel(panel)) {
      await reviewPracticeExecution(practiceRequestModuleType(module, state.dialog.row.module_type), practiceExecutionType(panel), {
        id: state.dialog.row.id,
        status: state.dialog.status,
        opinion: state.dialog.reason,
      });
    } else {
      await reviewPracticeItem(practiceRequestModuleType(module, state.dialog.row.module_type), {
        entity: state.dialog.entity,
        id: state.dialog.row.id,
        status: state.dialog.status,
        opinion: state.dialog.reason,
      });
    }
    closePracticeDialog(module);
    await loadPracticePanel(module, panel, state.lists[panel]?.pagination.page || 1, true);
  } catch (error) {
    state.message = error.message;
  } finally {
    state.loading = false;
  }
}

async function requestPracticeReopen(module) {
  const state = practiceModuleState(module);
  const panel = state.dialog.panel || practiceSidebarItems().find(item => practiceReviewEntity(item.key) === state.dialog.entity)?.key || 'plans';
  state.loading = true;
  state.message = '';
  try {
    if (isPracticeExecutionPanel(panel)) {
      await requestPracticeExecutionModification(practiceRequestModuleType(module, state.dialog.row.module_type), {
        execution: practiceExecutionType(panel),
        id: state.dialog.row.id,
        opinion: state.dialog.reason,
      });
    } else {
      await requestPracticeModification(practiceRequestModuleType(module, state.dialog.row.module_type), {
        entity: state.dialog.entity,
        id: state.dialog.row.id,
        opinion: state.dialog.reason,
      });
    }
    closePracticeDialog(module);
    await loadPracticePanel(module, panel, state.lists[panel]?.pagination.page || 1, true);
  } catch (error) {
    state.message = error.message;
  } finally {
    state.loading = false;
  }
}

function setPagedList(key, data) {
  if (key === 'baseCatalog') internshipState.teacherBaseDirectEdit = data.teacher_base_direct_edit ?? null;
  internshipState.lists[key].items = data.items || [];
  internshipState.lists[key].pagination = {
    ...internshipState.lists[key].pagination,
    ...(data.pagination || {}),
  };
}

function hasFilterValue(value) {
  return value !== '' && value !== null && value !== undefined;
}

function isBaseList(key) {
  return departmentListKey('internship', key) === 'base';
}

function internshipListOptions(key) {
  return isBaseList(key) ? baseOptions.value : internshipState.options;
}

function internshipFilters(keys, values = {}, listKey = '') {
  const options = internshipListOptions(listKey);
  const visibleKeys = keys.filter(key => key !== 'semester'); // 暂时隐藏学期筛选，后续需要时恢复。
  const definitions = {
    keyword: () => ({ key: 'keyword', label: '关键词', placeholder: listKey === 'baseUsage' ? '基地、学院、标题或提交人' : '学生、学号、教师、标题' }),
    student_keyword: () => ({ key: 'keyword', label: '学生', placeholder: '姓名或学号' }),
    base_id: () => ({ key: 'base_id', label: '实习基地', type: 'select', options: optionItems(options.bases, 'id', 'name') }),
    base_type: () => ({ key: 'base_type', label: '基地性质', type: 'select', options: [{ value: 'long_term', label: '长期基地' }, { value: 'temporary', label: '临时基地' }] }),
    base_category: () => ({ key: 'base_category', label: '基地类别', type: 'select', options: valueOptions(options.base_categories) }),
    is_project_approved: () => ({ key: 'is_project_approved', label: '是否立项', type: 'select', options: [{ value: '1', label: '是' }, { value: '0', label: '否' }] }),
    base_level: () => ({ key: 'base_level', label: '基地类型', type: 'select', options: valueOptions(options.base_levels) }),
    company_id: () => ({ key: 'company_id', label: '合作单位', type: 'select', options: optionItems(options.companies, 'company_id', 'company_name') }),
    declaration_year: () => ({ key: 'declaration_year', label: '申报年份', type: 'select', options: valueOptions(options.base_declaration_years) }),
    category_id: () => ({ key: 'category_id', label: '实习类别', type: 'select', options: optionItems(options.internship_categories, 'id', 'name') }),
    grade_id: () => ({ key: 'grade_id', label: '年级', type: 'select', options: optionItems(options.grades, 'grade_id', 'grade_name') }),
    graduation_cohort_id: () => ({ key: 'graduation_cohort_id', label: '毕业届次', type: 'select', options: optionItems(options.graduation_cohorts, 'cohort_id', 'cohort_name') }),
    dep_id: () => ({ key: 'dep_id', label: listKey === 'baseUsage' ? '本次使用学院' : '学院', type: 'select', options: optionItems(listDepartments(options, departmentListKey('internship', listKey)), 'dep_id', 'dep_name') }),
    profession_id: () => ({ key: 'profession_id', label: '专业', type: 'select', options: optionItems(listProfessions(options, values), 'profession_id', 'profession_name') }),
    class_id: () => ({ key: 'class_id', label: '班级', type: 'select', options: optionItems(filterAcademicClasses(options, values), 'class_id', 'class_name') }),
    plan_id: () => ({ key: 'plan_id', label: '实习计划', type: 'select', options: optionItems(filterAcademicItems(options.plans, values, ['grade_id', 'dep_id', 'profession_id']), 'id', 'course_name') }),
    arrangement_id: () => ({ key: 'arrangement_id', label: '实习任务', type: 'select', options: optionItems(filterAcademicItems(options.arrangements, values, ['grade_id', 'dep_id', 'profession_id', 'class_id']), 'id', 'title') }),
    config_key: () => ({ key: 'config_key', label: '延期类型', type: 'select', options: delayConfigOptions() }),
    status: () => ({ key: 'status', label: '状态', type: 'select', options: statusOptions() }),
    archive_status: () => ({ key: 'archive_status', label: '归档状态', type: 'select', options: archiveStatusOptions() }),
    result: () => ({ key: 'result', label: '巡查结果', type: 'select', options: inspectionResultOptions() }),
    type: () => ({ key: 'type', label: '类型', type: 'select', options: internshipState.options.types.map(value => ({ value, label: arrangementTypeText(value) })) }),
    organize_mode: () => ({ key: 'organize_mode', label: '组织方式', type: 'select', options: internshipState.options.organize_modes.map(value => ({ value, label: organizeModeText(value) })) }),
  };
  return visibleKeys.map(key => definitions[key]?.()).filter(Boolean);
}

function baseFlowFilters(listKey) {
  if (isStudentRole.value) return [];
  const keys = isTeacherRole.value ? ['status', 'keyword'] : ['dep_id', 'base_id', 'status', 'keyword'];
  const filters = internshipFilters(keys, internshipState.filters[listKey], listKey);
  const status = filters.find(item => item.key === 'status');
  if (status && listKey === 'baseApplications') {
    status.options = ['draft', 'wait', 'accept', 'modify', 'withdrawn'].map(value => ({ value, label: statusText(value) }));
  }
  if (status && listKey === 'baseUsage' && isTeacherRole.value) {
    status.options = ['wait', 'accept', 'modify'].map(value => ({ value, label: statusText(value) }));
  }
  return filters;
}

function baseApplicationProgress(row) {
  if (row.status === 'withdrawn') return '已撤销，可重新申报';
  if (row.status !== 'accept') return row.workflow?.node_name || statusText(row.status);
  const actions = [['变更', row.change], ['撤销', row.withdrawal]];
  const progress = actions.filter(([, action]) => action?.status === 'wait' || action?.status === 'modify')
    .map(([name, action]) => name + (action.status === 'wait' ? ' · ' + action.node_name : '已退回'));
  return progress.join(' / ') || (row.change?.status === 'accept' ? '变更已生效' : '已通过');
}

function baseManagementFlowConfig(listKey, flowType, filename) {
  return {
    listKey,
    filename,
    filters: baseFlowFilters(listKey),
    columns: [
      { prop: 'title', label: filename, minWidth: 190 },
      { prop: 'base_name', label: '基地名称', minWidth: 180 },
      ...(flowType === 'application' ? [
        { prop: 'dep_name', label: '依托学院', minWidth: 130 },
        { key: 'application_progress', label: '办理进度', minWidth: 170, required: true, formatter: baseApplicationProgress },
        { key: 'base_state', label: '基地状态', width: 100, defaultVisible: false, formatter: row => row.profile_json?.base_state || '—' },
        ...baseProfileColumns(true),
        ...baseReceptionColumns(listKey),
      ] : [
        { prop: 'base_department', label: '基地所属学院', minWidth: 145 },
        { prop: 'dep_name', label: '本次使用学院', minWidth: 145 },
        { key: 'flow_detail', label: '使用类型', minWidth: 130, formatter: row => baseFlowDetailText(row) },
        { prop: 'content', label: '内容摘要', minWidth: 220, formatter: row => contentSummary(row.content) },
      ]),
      { prop: 'submitter_name', label: '提交人', width: 110 },
      ...(flowType === 'application' ? [{ prop: 'base_status', label: '基地启用状态', width: 148, tooltip: false, required: true }] : []),
      { prop: 'status', label: '审批状态', width: 92, tag: true, tagType: row => statusTagType(row.status), formatter: row => statusText(row.status) },
      { prop: 'created_at', label: '创建时间', width: 168 },
    ],
  };
}

function optionItems(items, valueKey, labelKey) {
  return (items || []).map(item => ({
    value: item[valueKey],
    label: item[labelKey] || item[valueKey],
  }));
}

function valueOptions(items = []) {
  return (items || []).map(value => ({ value, label: String(value) }));
}

function sameFilterValue(left, right) {
  return String(left ?? '') === String(right ?? '');
}

function matchAcademicFilters(item, values = {}, keys = ['grade_id', 'dep_id', 'profession_id', 'class_id']) {
  return keys.every((key) => {
    const expected = values[key];
    if (!hasFilterValue(expected)) {
      return true;
    }
    const actual = item?.[key];
    if (!hasFilterValue(actual)) {
      return true;
    }
    return sameFilterValue(actual, expected);
  });
}

function filterAcademicItems(items = [], values = {}, keys = ['grade_id', 'dep_id', 'profession_id', 'class_id']) {
  return (items || []).filter(item => matchAcademicFilters(item, values, keys));
}

function filterAcademicDepartments(options = {}, values = {}) {
  const departments = options.departments || [];
  if (!hasFilterValue(values.grade_id)) {
    return departments;
  }

  const depIds = new Set();
  [
    ...(options.professions || []),
    ...(options.classes || []),
    ...(options.student_academics ?? options.students ?? []),
    ...(options.plans || []),
  ].forEach((item) => {
    if (matchAcademicFilters(item, values, ['grade_id']) && hasFilterValue(item.dep_id)) {
      depIds.add(String(item.dep_id));
    }
  });

  if (!depIds.size) {
    return departments;
  }

  const filtered = departments.filter(item => depIds.has(String(item.dep_id)));
  if (hasFilterValue(values.dep_id)) {
    const selected = departments.find(item => sameFilterValue(item.dep_id, values.dep_id));
    if (selected && !filtered.some(item => sameFilterValue(item.dep_id, selected.dep_id))) {
      return [selected, ...filtered];
    }
  }

  return filtered;
}

function findSelectedPlan(values = {}, options = {}) {
  if (!hasFilterValue(values.plan_id)) {
    return null;
  }
  return (options.plans || []).find(item => sameFilterValue(item.id ?? item.plan_id, values.plan_id)) || null;
}

function findSelectedArrangement(values = {}, options = {}) {
  if (!hasFilterValue(values.arrangement_id)) {
    return null;
  }
  return (options.arrangements || []).find(item => sameFilterValue(item.id, values.arrangement_id)) || null;
}

function normalizeFilterCascade(values = {}, options = {}, changedKey = '', departmentKey = '') {
  if (departmentKey && changedKey === 'dep_id') {
    values.profession_id = '';
    values.class_id = '';
    values.plan_id = '';
    values.arrangement_id = '';
  }
  const selectedPlan = findSelectedPlan(values, options);
  if (changedKey === 'plan_id' && selectedPlan) {
    ['grade_id', 'dep_id', 'profession_id', 'class_id'].forEach((key) => {
      if (hasFilterValue(selectedPlan[key])) {
        values[key] = selectedPlan[key];
      }
    });
  }

  const selectedArrangement = findSelectedArrangement(values, options);
  if (changedKey === 'arrangement_id' && selectedArrangement) {
    ['grade_id', 'dep_id', 'profession_id'].forEach((key) => {
      if (hasFilterValue(selectedArrangement[key])) {
        values[key] = selectedArrangement[key];
      }
    });
  }

  const selectedClass = hasFilterValue(values.class_id)
    ? (options.classes || []).find(item => sameFilterValue(item.class_id, values.class_id))
    : null;
  if (hasFilterValue(values.class_id) && !selectedClass) {
    values.class_id = '';
  }
  if (changedKey === 'class_id' && selectedClass) {
    values.grade_id = values.grade_id || selectedClass.grade_id || '';
    values.dep_id = values.dep_id || selectedClass.dep_id || '';
    values.profession_id = values.profession_id || selectedClass.profession_id || '';
  }

  const selectedProfession = hasFilterValue(values.profession_id)
    ? (options.professions || []).find(item => sameFilterValue(item.profession_id, values.profession_id))
    : null;
  if (hasFilterValue(values.profession_id) && !selectedProfession) {
    values.profession_id = '';
    values.class_id = '';
  }
  if (changedKey === 'profession_id' && selectedProfession) {
    if (!hasFilterValue(values.graduation_cohort_id)) values.grade_id = values.grade_id || selectedProfession.grade_id || '';
    values.dep_id = values.dep_id || selectedProfession.dep_id || '';
  }

  const departments = options.departments || [];
  if (hasFilterValue(values.dep_id) && departments.length && !departments.some(item => sameFilterValue(item.dep_id, values.dep_id))) {
    values.dep_id = '';
    values.profession_id = '';
    values.class_id = '';
    values.plan_id = '';
  } else if (departmentKey && hasFilterValue(values.dep_id) && !listDepartments(options, departmentKey).some(item => sameFilterValue(item.dep_id, values.dep_id))) {
    values.dep_id = '';
  }

  if (hasFilterValue(values.profession_id)) {
    const professionVisible = (departmentKey ? listProfessions : filterAcademicProfessions)(options, values)
      .some(item => sameFilterValue(item.profession_id, values.profession_id));
    if (!professionVisible) {
      values.profession_id = '';
      values.class_id = '';
      values.plan_id = '';
    }
  }

  if (hasFilterValue(values.class_id)) {
    const classVisible = filterAcademicClasses(options, values)
      .some(item => sameFilterValue(item.class_id, values.class_id));
    if (!classVisible) {
      values.class_id = '';
      values.plan_id = '';
    }
  }

  if (hasFilterValue(values.arrangement_id)) {
    const arrangementVisible = filterAcademicItems(options.arrangements || [], values, ['grade_id', 'dep_id', 'profession_id', 'class_id'])
      .some(item => sameFilterValue(item.id, values.arrangement_id));
    if (!arrangementVisible) {
      values.arrangement_id = '';
    }
  }

  if (hasFilterValue(values.plan_id)) {
    const planVisible = filterAcademicItems(options.plans || [], values, ['grade_id', 'dep_id', 'profession_id', 'class_id'])
      .some(item => sameFilterValue(item.id ?? item.plan_id, values.plan_id));
    if (!planVisible) {
      values.plan_id = '';
    }
  }
}

function statScopeKey() {
  return isPracticeScoreSheetReport() ? 'statPractice' : 'statInternship';
}

const statOptions = computed(() => {
  const options = isPracticeScoreSheetReport() ? practiceModuleState('practice').options : internshipState.options;
  const scopes = permissionState.context.module_scopes?.[statScopeKey()];
  if (!scopes) return options;
  const within = row => scopes.some(scope => (!row.dep_id || Number(scope.dep_id) === Number(row.dep_id))
    && (!scope.profession_id || !row.profession_id || Number(scope.profession_id) === Number(row.profession_id)));
  return {
    ...options,
    departments: options.departments.filter(within),
    professions: options.professions.filter(within),
    classes: options.classes.filter(within),
    plans: options.plans.filter(within),
  };
});

function statAcademicOptions() {
  return statOptions.value;
}

function statGradeOptions() {
  return optionItems(statAcademicOptions().grades, 'grade_id', 'grade_name');
}

function statInternshipCategoryOptions() {
  return optionItems(internshipState.options.internship_categories, 'id', 'name');
}

function statGraduationCohortOptions() {
  return optionItems(internshipState.options.graduation_cohorts, 'cohort_id', 'cohort_name');
}

function selectedStatInternshipCategory() {
  return selectedInternshipCategory(statState.filters.category_id);
}

function statDepartmentOptions() {
  return optionItems(listDepartments(statAcademicOptions(), 'statistics'), 'dep_id', 'dep_name');
}

function statProfessionOptions() {
  return optionItems(listProfessions(statAcademicOptions(), statState.filters), 'profession_id', 'profession_name');
}

function statClassOptions() {
  return optionItems(filterAcademicClasses(statAcademicOptions(), statState.filters), 'class_id', 'class_name');
}

async function handleStatFilterChange(key) {
  if (key === 'module_type') {
    statState.filters.plan_id = '';
    practiceModuleState('practice').module_type = statState.filters.module_type || 'all';
    await loadPracticeOptions('practice');
    applyAcademicDefaults(statState.filters, organizationScopeDefaults(statAcademicOptions(), statScopeKey()));
  }

  normalizeStatCascade(key);
}

function normalizeStatCascade(changedKey = '') {
  if (!isPracticeScoreSheetReport()) {
    normalizeStatPlanScopeFilters(changedKey);
  }
  normalizeFilterCascade(statState.filters, statAcademicOptions(), changedKey, 'statistics');
  if (!isPracticeScoreSheetReport()) {
    normalizeStatPlanScopeFilters();
  }
}

function normalizeStatPlanScopeFilters(changedKey = '') {
  const category = selectedStatInternshipCategory();
  if (!category) {
    statState.filters.grade_id = '';
    statState.filters.graduation_cohort_id = '';
    return;
  }
  if (category.scope_type === 'cohort') {
    statState.filters.grade_id = '';
    if (changedKey === 'category_id' || !hasFilterValue(statState.filters.graduation_cohort_id)) {
      statState.filters.graduation_cohort_id = currentGraduationCohortId(internshipState.options);
    }
    return;
  }
  statState.filters.graduation_cohort_id = '';
  if (changedKey === 'category_id' || !hasFilterValue(statState.filters.grade_id)) {
    statState.filters.grade_id = currentGradeId(internshipState.options);
  }
}

function arrangementSelectedProfession() {
  const professionId = Number(internshipState.arrangementForm.profession_id || 0);
  return internshipState.options.professions.find(item => Number(item.profession_id) === professionId) || null;
}

function arrangementSelectedPlan() {
  const planId = Number(internshipState.arrangementForm.plan_id || 0);
  return internshipState.options.plans.find(item => Number(item.id) === planId) || null;
}

function selectedInternshipCategory(categoryId) {
  return internshipState.options.internship_categories.find(item => Number(item.id) === Number(categoryId || 0)) || null;
}

function selectedPlanCategory() {
  return selectedInternshipCategory(internshipState.planForm.category_id);
}

function planScopeLabel(plan) {
  return plan?.scope_type === 'cohort' || plan?.graduation_cohort_id || plan?.cohort_name ? '毕业届次' : '年级';
}

function planScopeName(plan) {
  return planScopeLabel(plan) === '毕业届次' ? (plan?.cohort_name || plan?.scope_name || '') : (plan?.grade_name || plan?.scope_name || '');
}

function firstArrangementGrade() {
  return internshipState.options.grades[0] || null;
}

function internshipPlanLabel(plan) {
  return [plan.course_name, plan.course_code, plan.category_name, planScopeName(plan), plan.profession_name].filter(Boolean).join(' / ') || `计划 ${plan.id}`;
}

/** 返回实习任务选择项名称 */
function internshipArrangementLabel(arrangement) {
  return [
    arrangement.title || arrangement.name,
    arrangement.task_no,
    arrangement.course_name,
    planScopeName(arrangement),
  ].filter(Boolean).join(' / ') || `任务 ${arrangement.id}`;
}

function arrangementPlanOptions() {
  return internshipState.options.plans;
}

function arrangementDepartmentOptions() {
  return internshipState.options.departments;
}

function arrangementProfessionOptions() {
  const plan = arrangementSelectedPlan();
  const values = { ...internshipState.arrangementForm };
  if (plan?.scope_type === 'cohort') values.grade_id = '';
  return filterAcademicProfessions(internshipState.options, values);
}

function arrangementTeacherOptions() {
  const depId = Number(internshipState.arrangementForm.dep_id || 0);
  const professionId = Number(internshipState.arrangementForm.profession_id || 0);
  return internshipState.options.teachers.filter((teacher) => {
    const matchDep = !depId || Number(teacher.dep_id || 0) === depId;
    const matchProfession = !professionId || !teacher.profession_id || Number(teacher.profession_id || 0) === professionId;
    return matchDep && matchProfession;
  });
}

function arrangementClassOptions() {
  const values = internshipState.arrangementForm;
  return filterAcademicClasses(internshipState.options, values.scope_type === 'cohort' ? { ...values, grade_id: '' } : values);
}

function planProfessionOptions() {
  const category = selectedPlanCategory();
  const values = { ...internshipState.planForm };
  if (category?.scope_type === 'cohort') values.grade_id = '';
  return filterAcademicProfessions(internshipState.options, values, { allowLinkedGrades: false })
    .filter(item => !hasFilterValue(values.grade_id) || sameFilterValue(item.grade_id, values.grade_id));
}

function handleArrangementGradeChange() {
  normalizeArrangementCascade();
}

function handleArrangementDepartmentChange() {
  normalizeArrangementCascade();
}

function handleArrangementProfessionChange() {
  const profession = arrangementSelectedProfession();
  if (!profession) {
    return;
  }
  internshipState.arrangementForm.dep_id = internshipState.arrangementForm.dep_id || profession.dep_id;
  if (internshipState.arrangementForm.scope_type !== 'cohort') {
    internshipState.arrangementForm.grade_id = internshipState.arrangementForm.grade_id || profession.grade_id;
  }
  normalizeArrangementClasses();
}

function handleArrangementPlanChange() {
  const plan = arrangementSelectedPlan();
  if (!plan) {
    return;
  }
  internshipState.arrangementForm.category_id = plan.category_id || null;
  internshipState.arrangementForm.scope_type = plan.scope_type || 'grade';
  internshipState.arrangementForm.grade_id = plan.grade_id || null;
  internshipState.arrangementForm.graduation_cohort_id = plan.graduation_cohort_id || null;
  internshipState.arrangementForm.dep_id = plan.dep_id || null;
  internshipState.arrangementForm.profession_id = plan.profession_id || null;
  internshipState.arrangementForm.credit = plan.credit ?? internshipState.arrangementForm.credit;
  internshipState.arrangementForm.title = internshipState.arrangementForm.title || plan.course_name || '';
  normalizeArrangementCascade();
}

function handlePlanGradeChange() {
  normalizePlanCascade();
}

function handlePlanCategoryChange() {
  const category = selectedPlanCategory();
  if (category?.scope_type === 'cohort') {
    internshipState.planForm.grade_id = null;
    internshipState.planForm.graduation_cohort_id = currentGraduationCohortId(internshipState.options) || null;
  } else {
    internshipState.planForm.graduation_cohort_id = null;
    internshipState.planForm.grade_id = internshipState.planForm.grade_id || currentGradeId(internshipState.options) || null;
  }
  normalizePlanCascade();
}

function handlePlanDepartmentChange() {
  normalizePlanCascade();
}

function normalizeArrangementCascade() {
  const plan = arrangementSelectedPlan();
  if (plan) {
    internshipState.arrangementForm.category_id = plan.category_id || null;
    internshipState.arrangementForm.scope_type = plan.scope_type || 'grade';
    internshipState.arrangementForm.grade_id = plan.grade_id || null;
    internshipState.arrangementForm.graduation_cohort_id = plan.graduation_cohort_id || null;
    internshipState.arrangementForm.dep_id = plan.dep_id || internshipState.arrangementForm.dep_id;
    internshipState.arrangementForm.profession_id = plan.profession_id || internshipState.arrangementForm.profession_id;
  }
  const profession = arrangementSelectedProfession();
  if (internshipState.arrangementForm.scope_type !== 'cohort' && !internshipState.arrangementForm.grade_id && profession?.grade_id) {
    internshipState.arrangementForm.grade_id = profession.grade_id;
  }
  if (!plan && !internshipState.arrangementForm.grade_id) {
    const grade = firstArrangementGrade();
    internshipState.arrangementForm.grade_id = grade?.grade_id || null;
  }

  if (!internshipState.arrangementForm.dep_id && profession?.dep_id) {
    internshipState.arrangementForm.dep_id = profession.dep_id;
  }
  if (!internshipState.arrangementForm.dep_id) {
    internshipState.arrangementForm.dep_id = arrangementDepartmentOptions()[0]?.dep_id || null;
  }

  normalizeArrangementProfession();
  normalizeArrangementClasses();
  normalizeArrangementTeacher();
}

function normalizeArrangementProfession() {
  const options = arrangementProfessionOptions();
  const current = Number(internshipState.arrangementForm.profession_id || 0);
  if (current && options.some(item => Number(item.profession_id) === current)) {
    return;
  }
  internshipState.arrangementForm.profession_id = options[0]?.profession_id || null;
}

function normalizeArrangementClasses() {
  const visibleIds = new Set(arrangementClassOptions().map(item => Number(item.class_id)));
  internshipState.arrangementForm.class_ids = (internshipState.arrangementForm.class_ids || []).filter(id => visibleIds.has(Number(id)));
}

function normalizeArrangementTeacher() {
  const teacherId = Number(internshipState.arrangementForm.teacher_id || 0);
  if (!teacherId) {
    return;
  }
  if (!arrangementTeacherOptions().some(item => Number(item.teacher_id) === teacherId)) {
    internshipState.arrangementForm.teacher_id = null;
  }
}

function normalizePlanCascade() {
  const category = selectedPlanCategory();
  if (category?.scope_type === 'cohort') {
    internshipState.planForm.grade_id = null;
    internshipState.planForm.graduation_cohort_id = internshipState.planForm.graduation_cohort_id || currentGraduationCohortId(internshipState.options) || null;
  } else {
    internshipState.planForm.graduation_cohort_id = null;
    internshipState.planForm.grade_id = internshipState.planForm.grade_id || currentGradeId(internshipState.options) || null;
  }
  const visible = planProfessionOptions();
  const current = Number(internshipState.planForm.profession_id || 0);
  if (current && visible.some(item => Number(item.profession_id) === current)) {
    return;
  }
  internshipState.planForm.profession_id = current ? null : visible[0]?.profession_id || null;
}

function scoreRuleText(value) {
  return {
    average: '按任务平均',
    sum: '按任务累计',
    weighted: '按权重核定',
    manual: '人工核定',
  }[value] || value || '-';
}

function courseScoreStatusText(value) {
  return value === 'complete' ? '已汇总' : '待汇总';
}

function statCellText(value) {
  return value === null || value === undefined || value === '' ? '-' : value;
}

function planContentText(value) {
  let text = '';
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      text = parsed?.content || parsed?.summary || value;
    } catch {
      text = value;
    }
  } else {
    text = value?.content || value?.summary || JSON.stringify(value || {});
  }
  text = String(text || '').replace(/\s+/g, ' ').trim();
  return text ? (text.length > 80 ? `${text.slice(0, 80)}...` : text) : '-';
}

function contentSummary(value, limit = 80) {
  const text = detailFieldText(value)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text || text === '-') {
    return '-';
  }
  return text.length > limit ? `${text.slice(0, limit)}...` : text;
}

function detailFieldText(value) {
  if (value === null || value === undefined || value === '') {
    return '-';
  }
  if (typeof value === 'string') {
    return value;
  }
  return JSON.stringify(value, null, 2);
}

function safeRichHtml(value) {
  return sanitizeRichHtml(detailFieldText(value));
}

async function exportStatReport() {
  if (statState.loading) {
    return;
  }
  statState.loading = true;
  statState.message = '';
  try {
    await exportInternshipStatistics({ report: statState.report, ...statState.filters });
    ElMessage.success('统计报表导出任务已创建');
  } catch (error) {
    statState.message = error.message;
  } finally {
    statState.loading = false;
  }
}

async function collectPagedRows(fetcher, params = {}) {
  const rows = [];
  let page = 1;
  let total = 0;
  do {
    const data = await fetcher({
      ...params,
      page,
      page_size: 100,
    });
    const items = data.items || data.rows || [];
    rows.push(...items);
    total = data.pagination?.total || rows.length;
    page += 1;
  } while (rows.length < total && page <= 200);

  return rows;
}

function semesterOptions() {
  const values = new Set();
  internshipState.options.arrangements.forEach((item) => {
    if (item.semester) {
      values.add(item.semester);
    }
  });
  internshipState.lists.plans.items.forEach((item) => {
    if (item.semester) {
      values.add(item.semester);
    }
  });
  return Array.from(values).map(value => ({ value, label: value }));
}

function statusOptions() {
  return ['draft', 'wait', 'accept', 'modify', 'refuse', 'enabled', 'changing', 'disabled', 'changed', 'active', 'removed'].map(value => ({
    value,
    label: statusText(value),
  }));
}

function archiveStatusOptions() {
  return [
    { value: 'complete', label: '完整' },
    { value: 'incomplete', label: '待补齐' },
    { value: 'archived', label: '已归档' },
    { value: 'missing', label: '待补齐' },
    { value: 'not_required', label: '不适用' },
  ];
}

function inspectionResultOptions() {
  return [
    { value: 'pass', label: '通过' },
    { value: 'fail', label: '不通过' },
  ];
}

function inspectionResultText(value) {
  return inspectionResultOptions().find(item => item.value === value)?.label || value || '-';
}

function delayConfigOptions() {
  return [
    { value: 'journal_deadline', label: '日志截止' },
    { value: 'report_deadline', label: '报告截止' },
  ];
}

function delayConfigText(value) {
  return delayConfigOptions().find(item => item.value === value)?.label || value || '-';
}

function baseFlowTypeText(value) {
  const names = {
    application: '基地申报',
    usage: '基地审批',
    result: '基地成果',
    expense: '基地费用',
  };
  return names[value] || value || '基地流程';
}

function baseManagementFlowType(panel) {
  return panel === 'baseUsage' ? 'usage' : 'application';
}

function baseManagementFlowPanel(type) {
  return type === 'usage' || type === 'base_usage' ? 'baseUsage' : 'baseApplications';
}

function isBaseManagementFlowPanel(panel) {
  return ['baseApplications', 'baseUsage'].includes(panel);
}

function baseFlowEntity(row = {}) {
  return {
    application: 'base_application',
    usage: 'base_usage',
    result: 'base_result',
    expense: 'base_expense',
  }[row.flow_type || row.type || 'application'] || 'base_application';
}

function isBaseFlowEntity(entity) {
  return ['base_application', 'base_usage', 'base_result', 'base_expense'].includes(entity);
}

function internshipReviewPanel(entity) {
  if (entity === 'application') {
    return 'applications';
  }
  const panels = {
    arrangement: 'arrangements',
    arrangement_change: 'arrangementChanges',
    syllabus_guide: 'syllabuses',
    implementation_sheet: 'implementationSheets',
    teacher_work_report: 'teacherWorkReports',
  };
  if (panels[entity]) {
    return panels[entity];
  }
  if (isBaseFlowEntity(entity)) {
    return baseManagementFlowPanel(entity);
  }
  return `${entity}s`;
}

function baseFlowDetailText(row) {
  if (row.profile_json) return row.profile_json.base_level || '—';
  if (row.base_type) {
    return row.base_type === 'fixed' ? '固定基地' : '实习点';
  }
  if (row.usage_type) {
    return row.usage_type;
  }
  if (row.result_type) {
    return row.result_type;
  }
  if (row.amount !== null && row.amount !== undefined && row.amount !== '') {
    return `费用 ${row.amount}`;
  }
  return '-';
}

function markBaseFlowItems(data, flowType) {
  return {
    ...data,
    items: (data.items || []).map(item => ({
      ...item,
      flow_type: flowType,
    })),
  };
}

async function handleInternshipHashAction(listKey, action, id) {
  let row = internshipState.lists[listKey]?.items.find(item => String(item.id) === String(id));
  if (!row && internshipState.lists[listKey]) {
    await loadInternshipPanel(listKey, internshipState.lists[listKey].pagination.page || 1);
    row = internshipState.lists[listKey]?.items.find(item => String(item.id) === String(id));
  }
  if (!row) {
    internshipState.message = '当前列表数据已刷新，请重新点击操作';
    return;
  }
  if (listKey === 'applications') {
    openReviewDialog('application', row, action);
  } else if (listKey === 'plans') {
    openReviewDialog('plan', row, action);
  } else if (listKey === 'journals') {
    openReviewDialog('journal', row, action);
  } else if (listKey === 'reports') {
    openReviewDialog('report', row, action);
  } else if (listKey === 'delays') {
    openReviewDialog('delay', row, action);
  } else if (listKey === 'pairs' && action === 'score') {
    prepareScore(row);
  }
}

function defaultScopedFilters(base = false) {
  const filters = emptyInternshipFilters();
  if (base && isTeacherRole.value) return filters;
  const options = base ? baseOptions.value : internshipState.options;
  const defaults = organizationScopeDefaults(options, base ? 'companyManage' : 'internship');
  applyAcademicDefaults(filters, defaults);
  normalizeFilterCascade(filters, options);
  applyAcademicDefaults(filters, defaults);
  return filters;
}

function applyDefaultScopedFilters(base = false) {
  const defaults = defaultScopedFilters(base);
  Object.keys(internshipState.filters).forEach((key) => {
    if (isBaseList(key) !== base) return;
    const current = {
      ...emptyInternshipFilters(),
      ...internshipState.filters[key],
    };
    applyAcademicDefaults(current, defaults);
    normalizeFilterCascade(current, internshipListOptions(key), '', departmentListKey('internship', key));
    internshipState.filters[key] = current;
  });
  if (!base) normalizePlanScopeFilters(internshipState.filters.plans);
}

function currentGradeId(options = internshipState.options) {
  const currentGrade = (options.grades || []).find(item => sameFilterValue(item.is_current, 'true') || sameFilterValue(item.is_current, 1));
  return currentGrade?.grade_id || options.grades?.[0]?.grade_id || '';
}

function currentGraduationCohortId(options = internshipState.options) {
  const current = (options.graduation_cohorts || []).find(item => sameFilterValue(item.is_current, 'true') || sameFilterValue(item.is_current, 1));
  return current?.cohort_id || options.graduation_cohorts?.[0]?.cohort_id || '';
}

function normalizePlanScopeFilters(filters, changedKey = '') {
  const category = selectedInternshipCategory(filters.category_id);
  if (!category) {
    filters.grade_id = '';
    filters.graduation_cohort_id = '';
    return;
  }
  if (category?.scope_type === 'cohort') {
    filters.grade_id = '';
    if (changedKey === 'category_id' || !hasFilterValue(filters.graduation_cohort_id)) {
      filters.graduation_cohort_id = currentGraduationCohortId(internshipState.options);
    }
    return;
  }

  filters.graduation_cohort_id = '';
  if (changedKey === 'category_id' || !hasFilterValue(filters.grade_id)) {
    filters.grade_id = currentGradeId(internshipState.options);
  }
}

function organizationScopeDefaults(options = internshipState.options, moduleKey = 'internship') {
  const defaults = {
    grade_id: currentGradeId(options),
    dep_id: '',
    profession_id: '',
    class_id: '',
  };
  const roleType = permissionState.context.role_type || '';
  const context = permissionState.context;
  const filter = context.data_scope?.filter ?? permissionState.dataScope?.filter;
  const classIds = scopeIdsForModule(context, moduleKey, 'class_id', filter);
  const professionIds = scopeIdsForModule(context, moduleKey, 'profession_id', filter);
  const depIds = scopeIdsForModule(context, moduleKey, 'dep_id', filter);
  const firstScope = (context.module_scopes?.[moduleKey] ?? context.organization_scopes ?? [])
    .find(item => item?.class_id || item?.profession_id || item?.dep_id) || {};
  const selectedClass = firstScopedOption(options.classes, 'class_id', classIds);

  if (selectedClass || firstScope.class_id) {
    defaults.class_id = selectedClass?.class_id || firstScope.class_id || '';
    defaults.profession_id = selectedClass?.profession_id || firstScope.profession_id || defaults.profession_id;
    defaults.dep_id = selectedClass?.dep_id || firstScope.dep_id || defaults.dep_id;
    defaults.grade_id = defaults.grade_id || selectedClass?.grade_id || '';
  }

  const selectedProfession = firstScopedOption(
    options.professions,
    'profession_id',
    [defaults.profession_id, ...professionIds].filter(Boolean),
  );
  if (selectedProfession || firstScope.profession_id) {
    defaults.profession_id = selectedProfession?.profession_id || firstScope.profession_id || '';
    defaults.dep_id = selectedProfession?.dep_id || firstScope.dep_id || defaults.dep_id;
    defaults.grade_id = defaults.grade_id || selectedProfession?.grade_id || '';
  }

  const selectedDepartment = firstScopedOption(
    options.departments,
    'dep_id',
    [defaults.dep_id, ...depIds, firstScope.dep_id].filter(Boolean),
  );
  if (selectedDepartment || firstScope.dep_id) {
    defaults.dep_id = selectedDepartment?.dep_id || firstScope.dep_id || defaults.dep_id;
  }

  if (roleType === 'college_admin' && !defaults.dep_id) {
    defaults.dep_id = firstNonEmpty(depIds) || (options.departments?.length === 1 ? options.departments[0]?.dep_id : '') || '';
  }

  if (roleType === 'profession_admin') {
    const selectedProfession = defaults.profession_id
      ? (options.professions || []).find(item => sameFilterValue(item.profession_id, defaults.profession_id))
      : null;
    const resolvedProfession = selectedProfession || (firstScope.profession_id
      ? (options.professions || []).find(item => sameFilterValue(item.profession_id, firstScope.profession_id))
      : null) || firstScopedOption(options.professions, 'profession_id', professionIds)
      || (options.professions?.length === 1 ? options.professions[0] : null);
    if (resolvedProfession) {
      defaults.profession_id = resolvedProfession.profession_id || defaults.profession_id;
      defaults.dep_id = resolvedProfession.dep_id || defaults.dep_id;
      defaults.grade_id = defaults.grade_id || resolvedProfession.grade_id || '';
    }
  }

  return defaults;
}

function firstScopedOption(items = [], key, ids = []) {
  const values = (ids || []).filter(hasFilterValue).map(item => String(item));
  if (!values.length) {
    return null;
  }
  return (items || []).find(item => values.includes(String(item?.[key] ?? ''))) || null;
}

function firstNonEmpty(items = []) {
  return (items || []).find(hasFilterValue) || '';
}

function applyAcademicDefaults(target, defaults) {
  Object.entries(defaults).forEach(([key, value]) => {
    if (value !== '' && (target[key] === '' || target[key] === null || target[key] === undefined)) {
      target[key] = value;
    }
  });
}

function internshipQueryParams(key, page) {
  const filters = internshipState.filters[key] || {};
  const params = {
    page,
    page_size: internshipState.lists[key]?.pagination.page_size || 20,
  };
  Object.entries(filters).forEach(([filterKey, value]) => {
    if (value !== '' && value !== null && value !== undefined) {
      params[filterKey] = value;
    }
  });
  return params;
}

function setInternshipFilter(listKey, event) {
  const values = internshipState.filters[listKey];
  internshipPanelRequests.delete(listKey);
  values[event.key] = event.value ?? '';
  normalizeFilterCascade(values, internshipListOptions(listKey), event.key, departmentListKey('internship', listKey));
  if (listKey === 'plans') {
    normalizePlanScopeFilters(values, event.key);
  }
}

function resetInternshipFilters(listKey) {
  internshipPanelRequests.delete(listKey);
  internshipState.filters[listKey] = defaultScopedFilters(isBaseList(listKey));
  if (isSyllabusGuidePanel(listKey)) {
    internshipState.filters[listKey].document_type = syllabusGuideDocumentType(listKey);
  }
  if (isBaseManagementFlowPanel(listKey)) {
    internshipState.filters[listKey].type = baseManagementFlowType(listKey);
  }
  if (listKey === 'plans') {
    normalizePlanScopeFilters(internshipState.filters[listKey]);
  }
  normalizeFilterCascade(internshipState.filters[listKey], internshipListOptions(listKey), '', departmentListKey('internship', listKey));
  loadInternshipPanel(listKey, 1);
}

async function loadArrangementDetail(id) {
  if (!id) {
    return emptyArrangementDetail();
  }
  return fetchInternshipArrangementDetail({ id });
}

function fillArrangementFormFromDetail(detail) {
  const item = detail.item || {};
  internshipState.arrangementForm = {
    ...emptyArrangementForm(),
    id: item.id || null,
    uuid: item.uuid || '',
    plan_id: item.plan_id || null,
    title: item.title || item.name || '',
    task_no: item.task_no || '',
    batch_no: item.batch_no || '',
    semester: item.semester || '',
    category_id: item.category_id || null,
    scope_type: item.scope_type || 'grade',
    grade_id: item.grade_id || null,
    graduation_cohort_id: item.graduation_cohort_id || null,
    base_id: item.base_id || null,
    dep_id: item.dep_id || null,
    profession_id: item.profession_id || null,
    teacher_id: item.teacher_id || null,
    class_ids: (detail.classes || []).map(row => row.class_id).filter(Boolean),
    credit: item.credit ?? '',
    type: item.type || 'major_external',
    organize_mode: item.organize_mode || 'centralized',
    start_date: item.start_date || '',
    end_date: item.end_date || '',
    location: item.location || '',
    description: item.description || '',
    change_reason: '',
    status: item.status || 'draft',
  };
  normalizeArrangementCascade();
}

function fillArrangementFormFromChange(row) {
  const payload = row?.payload && typeof row.payload === 'object' ? row.payload : {};
  internshipState.arrangementForm = {
    ...emptyArrangementForm(),
    id: row.arrangement_id || null,
    change_id: row.id || null,
    plan_id: payload.plan_id || null,
    title: payload.title || payload.name || row.arrangement_title || '',
    task_no: payload.task_no || row.task_no || '',
    batch_no: payload.batch_no || row.batch_no || '',
    category_id: row.category_id || null,
    scope_type: row.scope_type || 'grade',
    grade_id: row.grade_id || null,
    graduation_cohort_id: row.graduation_cohort_id || null,
    base_id: payload.base_id || null,
    dep_id: row.dep_id || null,
    profession_id: row.profession_id || null,
    teacher_id: payload.teacher_id || row.teacher_id || null,
    class_ids: Array.isArray(payload.class_ids) ? payload.class_ids : [],
    credit: payload.credit ?? '',
    type: payload.type || 'major_external',
    organize_mode: payload.organize_mode || 'centralized',
    start_date: payload.start_date || '',
    end_date: payload.end_date || '',
    location: payload.location || '',
    description: payload.description || '',
    change_reason: row.reason || '',
    status: 'enabled',
  };
  normalizeArrangementCascade();
}

function reopenArrangementChangeDialog(row) {
  if (!row || !['draft', 'modify'].includes(row.status)) {
    internshipState.message = '仅草稿或退回的任务变更可重新提交';
    return;
  }
  fillArrangementFormFromChange(row);
  internshipState.dialog = {
    ...emptyOperationDialog(),
    type: 'arrangement',
    title: '重新提交任务变更申请',
  };
}

async function openArrangementDialog(row = null) {
  if (row?.id) {
    internshipState.loading = true;
    internshipState.message = '';
    try {
      const detail = await loadArrangementDetail(row.id);
      fillArrangementFormFromDetail(detail);
      internshipState.dialog = {
        ...emptyOperationDialog(),
        type: 'arrangement',
        title: '提交任务变更申请',
      };
    } catch (error) {
      internshipState.message = error.message;
    } finally {
      internshipState.loading = false;
    }
    return;
  }

  const defaults = defaultScopedFilters();
  const defaultPlan = internshipState.options.plans.find(item => matchAcademicFilters(item, defaults, ['grade_id', 'dep_id', 'profession_id'])) || internshipState.options.plans[0] || null;
  internshipState.arrangementForm = {
    ...emptyArrangementForm(),
    plan_id: defaultPlan?.id || null,
    base_id: internshipState.options.bases[0]?.id || null,
    category_id: defaultPlan?.category_id || null,
    scope_type: defaultPlan?.scope_type || 'grade',
    grade_id: defaultPlan?.grade_id || defaults.grade_id || firstArrangementGrade()?.grade_id || null,
    graduation_cohort_id: defaultPlan?.graduation_cohort_id || null,
    dep_id: defaultPlan?.dep_id || defaults.dep_id || null,
    profession_id: defaultPlan?.profession_id || defaults.profession_id || null,
    credit: defaultPlan?.credit ?? '',
  };
  normalizeArrangementCascade();
  internshipState.dialog = {
    ...emptyOperationDialog(),
    type: 'arrangement',
    title: '新增实习任务',
  };
}

async function openArrangementDetail(row) {
  const id = typeof row === 'number' ? row : Number(row?.id || 0);
  if (!id) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  try {
    internshipState.arrangementDetail = {
      ...emptyArrangementDetail(),
      ...(await loadArrangementDetail(id)),
    };
    internshipState.dialog = {
      ...emptyOperationDialog(),
      type: 'arrangementDetail',
      title: '实习任务详情',
    };
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

/** 打开实习大纲或指导书编辑窗口 */
function openSyllabusGuideDialog(panel, row = null) {
  const documentType = row?.document_type || syllabusGuideDocumentType(panel);
  const arrangement = row?.arrangement_id
    ? internshipState.options.arrangements.find(item => Number(item.id) === Number(row.arrangement_id))
    : internshipState.options.arrangements[0] || null;
  internshipState.syllabusGuideForm = {
    ...emptySyllabusGuideForm(documentType),
    id: row?.id || null,
    uuid: row?.uuid || '',
    arrangement_id: row?.arrangement_id || arrangement?.id || null,
    dep_id: row?.dep_id || arrangement?.dep_id || null,
    profession_id: row?.profession_id || arrangement?.profession_id || null,
    title: row?.title || '',
    content: row?.content || '',
    file_id: row?.file_id || null,
    file: row?.file_id ? {
      id: row.file_id,
      name: row.download_name || row.file_name || `附件 #${row.file_id}`,
      url: row.file_url || '',
    } : null,
    status: row?.status || 'draft',
  };
  internshipState.dialog = {
    ...emptyOperationDialog(),
    type: 'syllabusGuide',
    title: `${row ? '编辑' : '新增'}${syllabusGuideTypeName(documentType)}`,
    row,
  };
}

/** 同步材料所属任务的学院和专业 */
function handleSyllabusGuideArrangementChange(arrangementId) {
  const arrangement = internshipState.options.arrangements.find(item => Number(item.id) === Number(arrangementId || 0));
  internshipState.syllabusGuideForm.dep_id = arrangement?.dep_id || null;
  internshipState.syllabusGuideForm.profession_id = arrangement?.profession_id || null;
}

/** 打开材料附件选择 */
function chooseSyllabusGuideFile() {
  if (internshipState.syllabusGuideUploading || !syllabusGuideFileInputRef.value) {
    return;
  }
  syllabusGuideFileInputRef.value.value = '';
  syllabusGuideFileInputRef.value.click();
}

/** 上传实习大纲或指导书附件 */
async function handleSyllabusGuideFile(event) {
  const file = event.target.files?.[0];
  if (!file || internshipState.syllabusGuideUploading) {
    return;
  }
  internshipState.syllabusGuideUploading = true;
  internshipState.message = '';
  try {
    const uploaded = await uploadFile(file, {
      category: 'internship_syllabus_guide',
      is_temporary: 'false',
    });
    internshipState.syllabusGuideForm.file_id = uploaded.file_id;
    internshipState.syllabusGuideForm.file = {
      id: uploaded.file_id,
      name: uploaded.name || file.name,
      url: uploaded.url || '',
    };
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.syllabusGuideUploading = false;
  }
}

/** 移除当前表单中的材料附件 */
function clearSyllabusGuideFile() {
  internshipState.syllabusGuideForm.file_id = null;
  internshipState.syllabusGuideForm.file = null;
}

/** 保存实习大纲或指导书 */
async function submitSyllabusGuide(status) {
  if (!canManageInternship.value || internshipState.loading || internshipState.syllabusGuideUploading) {
    return;
  }
  const form = internshipState.syllabusGuideForm;
  const materialName = syllabusGuideTypeName(form.document_type);
  if (!form.arrangement_id) {
    internshipState.message = '请选择实习任务';
    return;
  }
  if (!String(form.title || '').trim()) {
    internshipState.message = `请填写${materialName}名称`;
    return;
  }

  internshipState.loading = true;
  internshipState.message = '';
  try {
    await saveInternshipSyllabusGuide({
      id: form.id || undefined,
      uuid: form.uuid || undefined,
      arrangement_id: form.arrangement_id,
      dep_id: form.dep_id || undefined,
      profession_id: form.profession_id || undefined,
      document_type: form.document_type,
      title: String(form.title).trim(),
      content: form.content || '',
      file_id: form.file_id || undefined,
      status,
    });
    const panel = form.document_type === 'guide' ? 'guides' : 'syllabuses';
    internshipState.savedMessage = `${materialName}${status === 'published' ? '已发布' : '草稿已保存'}`;
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await loadInternshipPanel(panel, 1);
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function deleteInternshipPlan(row) {
  if (workspaceFrozen.value || !canManageInternshipPlan.value || internshipState.loading) return;
  const source = workspaceContextKey.value;
  const current = () => source === workspaceContextKey.value && !workspaceFrozen.value && canManageInternshipPlan.value;
  internshipState.loading = true;
  internshipState.message = '';
  try {
    let count = 0;
    if (isSchoolConfigRole()) {
      await removeInternshipPlan({ id: row.id });
    } else {
      const impact = await fetchInternshipPlanDeleteImpact(row.id);
      if (!current()) return;
      count = Number(impact.arrangement_count || 0);
      const titles = (impact.arrangements || []).slice(0, 8).map(item => item.title || `任务 ${item.id}`).join('、');
      const message = count
        ? `计划「${impact.course_name || row.course_name}」关联 ${count} 个实习任务：${titles}${count > 8 ? '等' : ''}。是否一并删除？历史材料、附件和审核记录仍保留。`
        : `确认删除计划「${impact.course_name || row.course_name}」？数据将保留用于历史追溯。`;
      try {
        await ElMessageBox.confirm(message, '删除实习计划', {
          confirmButtonText: count ? '一并删除' : '删除计划', cancelButtonText: '取消', type: 'warning',
        });
      } catch { return; }
      if (!current()) return;
      await removeInternshipPlan({ id: row.id, include_arrangements: count > 0, revision: impact.revision });
    }
    if (!current()) return;
    invalidateInternshipFoundation();
    await loadInternshipPanel('plans', internshipState.lists.plans.pagination.page || 1);
    if (!current()) return;
    internshipState.message = count ? `已删除计划及 ${count} 个关联实习任务` : '已删除实习计划';
  } catch (error) {
    if (current()) internshipState.message = error.message;
  } finally {
    if (current()) internshipState.loading = false;
  }
}

function openPlanDialog(row = null) {
  if (row) {
    const content = typeof row.plan_content === 'object' && row.plan_content !== null ? row.plan_content : {};
    internshipState.planForm = {
      ...emptyPlanForm(),
      id: row.id || null,
      source_type: row.source_type || 'edu_system',
      course_code: row.course_code || '',
      course_name: row.course_name || '',
      category_id: row.category_id || null,
      grade_id: row.grade_id || null,
      graduation_cohort_id: row.graduation_cohort_id || null,
      semester: row.semester || '',
      dep_id: row.dep_id || null,
      profession_id: row.profession_id || null,
      credit: row.credit ?? '',
      score_rule: row.score_rule || 'average',
      content: content.content || content.summary || '',
      plan_content: content,
      status: row.status || 'draft',
    };
  } else {
    const defaults = defaultScopedFilters();
    const defaultProfession = internshipState.options.professions.find(item => Number(item.profession_id) === Number(defaults.profession_id || 0)) || null;
    const defaultCategory = internshipState.options.internship_categories.find(item => item.scope_type === 'grade')
      || internshipState.options.internship_categories[0]
      || null;
    internshipState.planForm = {
      ...emptyPlanForm(),
      category_id: defaultCategory?.id || null,
      grade_id: defaultProfession?.grade_id || defaults.grade_id || currentGradeId(internshipState.options) || null,
      graduation_cohort_id: defaultCategory?.scope_type === 'cohort' ? currentGraduationCohortId(internshipState.options) || null : null,
      dep_id: defaultProfession?.dep_id || defaults.dep_id || internshipState.options.departments[0]?.dep_id || null,
      profession_id: defaultProfession?.profession_id || defaults.profession_id || null,
    };
  }
  normalizePlanCascade();
  internshipState.dialog = {
    ...emptyOperationDialog(),
    type: 'plan',
    title: row ? '编辑实习计划' : '新增实习计划',
    row,
  };
}

function openScoreDialog(row = null) {
  internshipState.scoreForm = emptyScoreForm();
  if (row) {
    internshipState.scoreForm.pair_id = row.pair_id || row.id;
    internshipState.scoreForm.student_id = row.student_id;
    internshipState.scoreForm.arrangement_id = row.arrangement_id;
    fillScoreFormFromExisting(row.student_id, row.arrangement_id, row);
  }
  if (!internshipState.lists.pairs.items.length) {
    searchScorePairs();
  }
  internshipState.dialog = {
    ...emptyOperationDialog(),
    type: 'score',
    title: '录入实习成绩',
  };
}

function openCourseScoreDialog(row) {
  if (!canSaveManualCourseScore(row)) {
    internshipState.message = '仅人工核定规则的课程成绩可维护';
    return;
  }
  internshipState.courseScoreForm = {
    ...emptyCourseScoreForm(),
    plan_id: row.plan_id,
    student_id: row.student_id,
    score_value: row.manual_score ?? row.course_final_score ?? '',
    remark: row.manual_score_remark || '',
  };
  internshipState.dialog = {
    ...emptyOperationDialog(),
    type: 'courseScore',
    title: '核定课程成绩',
    description: `${row.student_name || '-'} / ${row.course_name || row.course_code || '-'}`,
    row,
  };
}

const editingBaseApplication = computed(() => internshipState.dialog.type === 'baseFlow' && internshipState.baseFlowForm.type === 'application');
const baseWorkflowDialog = computed(() => internshipState.dialog.type === 'workflow' && isBaseWorkflow(internshipState.dialog.entity));
const baseUsageDetail = computed(() => internshipState.dialog.type === 'contentDetail' && internshipState.dialog.entity === 'base_usage');
const canReviewBaseDetail = computed(() => {
  const { type, entity, row } = internshipState.dialog;
  if (type === 'catalog' && entity === 'base_application' && !row.workflow) return canReviewRow(row, entity);
  return baseUsageDetail.value && canReviewRow(row, entity);
});
function baseDetailWorkflows(reviewable) {
  const { entity, row } = internshipState.dialog;
  if (entity !== 'base_application') return [];
  const flows = { base_application: row.workflow, base_change: row.change, base_withdrawal: row.withdrawal };
  return Object.keys(flows).filter(key => flows[key] && Boolean(flows[key].can_review) === reviewable);
}
const applicationBases = ref([]);
const applicationBaseOptions = computed(() => {
  const options = baseOptions.value;
  const departments = new Map(options.departments.map(row => [row.dep_id, row.dep_name]));
  const companies = new Map(options.companies.map(row => [row.company_id, row.company_name]));
  return applicationBases.value.map(base => ({
    value: base.id, disabled: !!base.disabled_reason,
    label: [base.disabled_reason, base.name, departments.get(base.dep_id), companies.get(base.company_id)].filter(Boolean).join(' · '),
  }));
});
const baseUsageBlocked = computed(() => internshipState.baseFlowForm.type === 'usage'
  && (!internshipState.baseDetail.item || !!internshipState.baseDetail.disabled_reason));
const baseFlowBaseOptions = computed(() => {
  const options = [...baseOptions.value.bases];
  const form = internshipState.baseFlowForm;
  if (form.base_id) {
    const index = options.findIndex(item => Number(item.id) === Number(form.base_id));
    const detail = internshipState.baseDetail;
    if (index < 0) {
      const name = detail.item?.name || form.base_name || '当前关联基地';
      const disabled = !internshipState.baseFlowBaseLoading && baseUsageBlocked.value;
      options.unshift({ id: form.base_id, name: disabled ? name + '（不可用）' : name, disabled });
    } else if (detail.disabled_reason) {
      options[index] = { ...options[index], name: options[index].name + ' · ' + detail.disabled_reason, disabled: true };
    }
  }
  return options;
});
let baseFlowBaseRequest = 0;
let baseOperationGeneration = 0;

async function loadBaseFlowBaseAvailability(snapshot = null, refresh = false) {
  const requestId = ++baseFlowBaseRequest;
  const session = internshipFoundationSessionKey();
  const baseId = Number(internshipState.baseFlowForm.base_id || 0);
  internshipState.baseFlowBaseLoading = false;
  internshipState.baseDetail = {};
  internshipState.baseFlowForm.profile = {};
  internshipState.message = '';
  const application = editingBaseApplication.value;
  const type = internshipState.baseFlowForm.type;
  if (!application && type !== 'usage') return;
  if (!baseId && !(refresh && application)) return;
  const current = () => requestId === baseFlowBaseRequest && session === internshipFoundationSessionKey()
    && internshipState.dialog.type === 'baseFlow' && internshipState.baseFlowForm.type === type;
  internshipState.baseFlowBaseLoading = true;
  try {
    if (refresh && application) {
      applicationBases.value = [];
      const params = { for_application: 1, module_key: 'companyManage' };
      if (internshipState.baseFlowForm.id) params.application_id = internshipState.baseFlowForm.id;
      const options = await fetchInternshipOptions(params);
      if (!current()) return;
      applicationBases.value = options.base_application_options;
    }
    if (!baseId) return;
    const detail = await fetchInternshipBaseDetail(application ? { id: baseId, for_application: 1 } : { id: baseId });
    if (!current()) return;
    if (!application) {
      internshipState.baseDetail = detail;
      internshipState.message = detail.disabled_reason || '';
      return;
    }
    if (detail.has_application && baseId !== Number(internshipState.dialog.row?.base_id)) {
      applicationBases.value = applicationBases.value.filter(item => Number(item.id) !== baseId);
      internshipState.baseFlowForm.base_id = null;
      internshipState.message = '该基地已有申报，请在基地申报列表中查看或修改原记录';
      return;
    }
    internshipState.baseDetail = detail;
    if (snapshot?.source) internshipState.baseDetail.source = snapshot.source;
    if (detail.disabled_reason) {
      internshipState.message = detail.disabled_reason;
      return;
    }
    const profile = { ...detail.profile, ...snapshot };
    for (const key of Object.keys(baseOptions.value.base_profile_fields)) {
      if (key.startsWith('received_') && !Object.hasOwn(snapshot || {}, key)) {
        profile[key] ??= detail.reception_stats?.[key.slice(-4)]?.student_count ?? null;
      }
    }
    if (detail.item.name) profile.base_name = detail.item.name;
    if (detail.item.dep_id) profile.dep_id = detail.item.dep_id;
    internshipState.baseFlowForm.profile = profile;
  } catch (error) {
    if (current()) internshipState.message = error.message;
  } finally {
    if (requestId === baseFlowBaseRequest) internshipState.baseFlowBaseLoading = false;
  }
}

function openBaseFlowDialog(row = null, flowType = '') {
  const form = emptyBaseFlowForm(row || {});
  if (!row) {
    form.type = flowType || 'application';
    if (!['application', 'usage'].includes(form.type)) {
      form.base_id = baseOptions.value.bases[0]?.id || null;
      form.dep_id = defaultScopedFilters(true).dep_id || baseOptions.value.departments[0]?.dep_id || null;
    }
  } else if (flowType) {
    form.type = flowType;
  }
  internshipState.baseFlowForm = form;
  internshipState.dialog = {
    ...emptyOperationDialog(),
    type: 'baseFlow',
    title: `${row ? '编辑' : '新增'}${form.type === 'usage' ? '使用记录' : baseFlowTypeText(form.type)}`,
    row,
  };
  loadBaseFlowBaseAvailability(row?.profile_json, true);
}

async function finishInsuranceRegistration() {
  insuranceRegistrationWindow.value = '';
  ElMessage.success('保险已登记');
  await loadInternshipPanel('insurances', 1);
}

function editApplicationBase(row) {
  if (!row.base_id) return;
  if (row.can_direct_edit || (canManageBases.value && row.can_manage_base)) {
    return openBaseDialog({ id: row.base_id }, 'catalog', 'baseApplications');
  }
  if (row.can_apply && (canManageBases.value || isTeacherRole.value)) openBaseAction(row, 'base_change');
}

async function openBaseDialog(row = null, mode = 'catalog', origin = 'baseCatalog') {
  if (internshipState.loading) return;
  const application = mode === 'application';
  const readonly = mode === 'view' || application;
  const session = internshipFoundationSessionKey();
  internshipState.loading = true;
  internshipState.message = '';
  internshipState.savedMessage = '';
  try {
    if (application && row.profile_json) {
      internshipState.baseDetail = {
        item: { id: row.base_id, dep_name: row.dep_name },
        profile: row.profile_json,
        source: row.profile_json.source,
        reception_stats: row.reception_stats,
      };
    } else if (row?.id) {
      const direct = !readonly && isTeacherRole.value;
      const detail = await fetchInternshipBaseDetail({ id: application ? row.base_id : row.id, ...(direct ? { direct_edit: 1 } : {}) });
      if (session !== internshipFoundationSessionKey()) return;
      if (direct && !detail.can_direct_edit) throw new Error('当前基地无法直接修改，请刷新后重试');
      if (!readonly && !direct && detail.application?.status === 'accept') {
        try {
          const flow = await request('/workflow/preview?entity_type=base_change&entity_id=' + detail.application.id);
          detail.application.steps = flow.nodes.map(node => node.name).join(' → ');
        } catch (error) { detail.application.blocked = error.message; }
        if (session !== internshipFoundationSessionKey()) return;
      }
      internshipState.baseDetail = detail;
    } else {
      const defaults = defaultScopedFilters(true);
      internshipState.baseDetail = {
        profile: { dep_id: defaults.dep_id || null },
        item: {
          base_type: 'long_term',
          dep_id: defaults.dep_id || null,
        },
        profession_ids: defaults.profession_id ? [defaults.profession_id] : [],
        teachers: [],
        mentors: [],
        existing_sites: [],
        budgets: [],
      };
    }
    internshipState.dialog = {
      ...emptyOperationDialog(),
      type: mode === 'base' ? 'base' : 'catalog',
      origin,
      requestId: 'base-' + Date.now() + '-' + Math.random().toString(36).slice(2),
      entity: application ? 'base_application' : '',
      title: application ? row.title || '查看基地申报' : `${readonly ? '查看' : row ? '编辑' : '新增'}实习基地`,
      readonly,
      row,
    };
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function saveCatalogBase() {
  const { item, profile, can_direct_edit: direct, teacher_fields } = internshipState.baseDetail;
  if ((!canManageBases.value && !direct) || internshipState.loading) return;
  internshipState.loading = true;
  internshipState.message = '';
  try {
    const panel = internshipState.dialog.origin;
    const data = direct ? Object.fromEntries(Object.keys(teacher_fields).map(key => [key, profile[key]])) : profile;
    const result = await saveInternshipBase({ id: item.id, profile: data, status: direct ? item.status : undefined, request_id: internshipState.dialog.requestId,
      application_version: internshipState.baseDetail.application?.updated_at });
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await loadInternshipPanel(panel, item.id ? internshipState.lists[panel].pagination.page : 1);
    internshipState.savedMessage = [result.workflow?.status === 'wait' ? '变更已提交，请到基地申报查看进度' : '基地资料已保存', ...(result.warnings || [])].join('。');
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function submitInternshipBase(form) {
  if ((!canManageBases.value && !internshipState.baseDetail.can_direct_edit) || internshipState.loading) {
    return;
  }
  const detail = internshipState.baseDetail;
  if ((!form.id || detail.application || detail.can_direct_edit) && !String(form.name || '').trim()) {
    internshipState.message = '请填写基地名称';
    return;
  }
  if (form.is_project_approved && !detail.item?.is_project_approved && detail.application?.required_fields?.includes('project_time') && !form.project_time) {
    internshipState.message = '请填写立项时间';
    return;
  }
  const legacyCourses = !detail.courses?.length && String(form.service_courses || '').trim();
  if (form.base_type === 'temporary') {
    const missing = [];
    if (!String(form.address || '').trim()) missing.push('基地所在位置');
    if (!(form.profession_ids || []).length) missing.push('服务专业');
    if (!(form.course_ids || []).length && !legacyCourses) missing.push('服务课程');
    if (!String(form.manager?.name || '').trim()) missing.push('基地负责人');
    if (missing.length) {
      internshipState.message = `请填写${missing.join('、')}`;
      return;
    }
  }

  internshipState.loading = true;
  internshipState.message = '';
  internshipState.savedMessage = '';
  try {
    const result = await saveInternshipBase({
      ...form,
      request_id: internshipState.dialog.requestId,
      application_version: internshipState.baseDetail.application?.updated_at,
      course_ids: form.base_type === 'temporary' && !form.course_ids?.length && legacyCourses ? undefined : form.course_ids,
      dep_id: form.dep_id || null,
      company_id: form.company_id || null,
      area: numericOrNull(form.area),
      capacity: numericOrNull(form.capacity),
      annual_student_count: numericOrNull(form.annual_student_count),
      current_student_count: numericOrNull(form.current_student_count),
      budgets: (form.budgets || []).map(item => ({ ...item, amount: numericOrNull(item.amount) })),
    });
    const panel = internshipState.dialog.origin;
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await loadInternshipPanel(panel, internshipState.lists[panel].pagination.page);
    internshipState.savedMessage = result.workflow?.status === 'wait' ? '变更已提交，请到基地申报查看进度' : '实习基地已保存';
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

const savingTeacherBaseEdit = ref(false);
async function toggleTeacherBaseEdit() {
  const session = internshipFoundationSessionKey();
  const enabled = !internshipState.teacherBaseDirectEdit;
  savingTeacherBaseEdit.value = true;
  try {
    const saved = await request('/config/save', { method: 'POST', body: JSON.stringify({
      group: 'internship', key: 'teacher_base_direct_edit', value: enabled, description: '允许教师直接修改负责的基地',
    }) });
    if (session !== internshipFoundationSessionKey()) return false;
    internshipState.teacherBaseDirectEdit = saved.value;
    ElMessage.success(saved.value ? '已允许教师直接修改负责的基地' : '教师修改基地已恢复原审批流程');
    return true;
  } catch (error) {
    ElMessage.error(error.message);
    return false;
  } finally {
    savingTeacherBaseEdit.value = false;
  }
}

async function changeBaseAvailability(id, status, panel) {
  if (!canManageBases.value || internshipState.loading || internshipState.baseStatusSaving[id]) return false;
  const session = internshipFoundationSessionKey();
  const generation = baseOperationGeneration;
  const current = () => generation === baseOperationGeneration && session === internshipFoundationSessionKey();
  internshipState.baseStatusSaving[id] = true;
  internshipState.message = '';
  try {
    const result = await setInternshipBaseStatus({ id, status });
    if (!current()) return false;
    for (const key of ['baseCatalog', 'baseFlows', 'baseApplications', 'baseUsage']) {
      for (const item of internshipState.lists[key].items) {
        const isBase = ['baseCatalog', 'baseFlows'].includes(key);
        if (Number(isBase ? item.id : item.base_id) === Number(id)) {
          item[isBase ? 'status' : 'base_status'] = result.status;
        }
      }
    }
    invalidateInternshipFoundation();
    internshipState.savedMessage = result.status === 'enabled' ? '基地已启用' : '基地已关闭';
    await loadInternshipPanel(panel, internshipState.lists[panel].pagination.page || 1);
  } catch (error) {
    if (current()) internshipState.message = error.message;
  } finally {
    if (current()) delete internshipState.baseStatusSaving[id];
  }
  return false;
}

async function removeSingleBase(row, panel) {
  if (!canManageBases.value || internshipState.loading) return;
  const session = internshipFoundationSessionKey();
  const generation = baseOperationGeneration;
  const current = () => generation === baseOperationGeneration && session === internshipFoundationSessionKey();
  const id = Number(row.id);
  if (!id) return;
  if (!isSchoolConfigRole()) {
    try {
      await ElMessageBox.confirm(`确认删除基地“${row.name || id}”？基地及关联申报将从列表隐藏，历史数据保留。`, '删除基地', {
        type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger',
      });
    } catch {
      return;
    }
  }
  if (!current()) return;
  internshipState.loading = true;
  internshipState.message = '';
  try {
    await removeInternshipBase({ id });
    if (!current()) return;
    internshipState.savedMessage = '已删除实习基地';
    invalidateInternshipFoundation();
    for (const key of ['baseCatalog', 'baseFlows', 'baseApplications', 'baseUsage']) {
      internshipState.lists[key].items = internshipState.lists[key].items.filter(item => Number(['baseCatalog', 'baseFlows'].includes(key) ? item.id : item.base_id) !== id);
    }
    await loadInternshipPanel(panel, 1);
  } catch (error) {
    if (current()) internshipState.message = error.message;
  } finally {
    if (current()) internshipState.loading = false;
  }
}

async function exportBaseDocument(row) {
  if (!row?.id || internshipState.loading) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  internshipState.savedMessage = '';
  try {
    await exportInternshipBaseWord({ id: row.id });
    internshipState.savedMessage = '基地申报书导出任务已创建，请在导出任务中下载';
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

function openPlanDetail(row) {
  internshipState.planDetail = row || {};
  internshipState.dialog = {
    ...emptyOperationDialog(),
    type: 'planDetail',
    title: '计划表详情',
    row,
  };
}

async function openTaskFromPlan(plan) {
  await openArrangementDialog();
  internshipState.arrangementForm.plan_id = plan?.id || null;
  handleArrangementPlanChange();
}

/** 下载计划表导入模板。 */
function downloadPlanImportTemplate() {
  return downloadInternshipImportTemplate(fetchInternshipPlanImportTemplate, '实习计划导入模板.xlsx');
}

/** 下载基地导入模板。 */
function downloadBaseImportTemplate() {
  return downloadInternshipImportTemplate(fetchInternshipBaseImportTemplate, '实习基地导入模板.xlsx');
}

/** 获取模板地址并触发文件下载。 */
async function downloadInternshipImportTemplate(fetchTemplate, fallbackName) {
  if (internshipState.loading) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  try {
    const result = await fetchTemplate();
    const link = document.createElement('a');
    link.href = backendUrl(result.url);
    link.download = result.download_name || fallbackName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

function choosePlanImportExcel() {
  if (!canManageInternshipPlan.value || internshipState.importing) {
    return;
  }
  planImportInputRef.value?.click();
}

async function handlePlanImportFile(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) {
    return;
  }
  internshipState.importing = true;
  internshipState.loading = true;
  internshipState.message = '';
  internshipState.savedMessage = '';
  try {
    internshipState.planImport = {
      ...emptyPlanImportState(),
      ...(await previewInternshipPlanImport(file)),
    };
    internshipState.dialog = {
      ...emptyOperationDialog(),
      type: 'planImport',
      title: '实习计划导入预览',
    };
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.importing = false;
    internshipState.loading = false;
  }
}

function confirmAllPlanImportTypes() {
  internshipState.planImport.items.forEach((item) => {
    if (!item.errors?.length) {
      item.business_type_confirmed = true;
    }
  });
}

async function confirmPlanImportPreview() {
  if (internshipState.loading) {
    return;
  }
  const rows = internshipState.planImport.items.filter(item => item.can_import && !item.errors?.length);
  if (!rows.length) {
    internshipState.message = '没有可导入的计划数据';
    return;
  }
  const unconfirmed = rows.filter(item => !item.business_type_confirmed);
  if (unconfirmed.length) {
    internshipState.message = `还有 ${unconfirmed.length} 行未确认业务归属`;
    return;
  }
  const fileId = internshipState.planImport.file?.id || internshipState.planImport.file?.file_id;
  if (!fileId) {
    internshipState.message = '导入文件信息已失效，请重新选择文件';
    return;
  }

  internshipState.loading = true;
  internshipState.message = '';
  internshipState.savedMessage = '';
  try {
    const result = await confirmInternshipPlanImport({
      import_file_id: fileId,
      rows,
    });
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await loadInternshipPanel('plans', 1);
    internshipState.savedMessage = `计划表导入完成：新增 ${result.created || 0}，更新 ${result.updated || 0}，分类 ${result.classified || 0}，跳过 ${result.skipped || 0}，失败 ${result.failed || 0}`;
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

function chooseBaseImportExcel() {
  if (!canManageBases.value || internshipState.importing) {
    return;
  }
  baseImportInputRef.value?.click();
}

async function handleBaseImportFile(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) {
    return;
  }
  internshipState.importing = true;
  internshipState.loading = true;
  internshipState.message = '';
  internshipState.savedMessage = '';
  try {
    internshipState.baseImport = {
      ...emptyBaseImportState(),
      ...(await previewInternshipBaseImport(file)),
    };
    internshipState.dialog = {
      ...emptyOperationDialog(),
      type: 'baseImport',
      title: '实习基地导入预览',
    };
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.importing = false;
    internshipState.loading = false;
  }
}

async function confirmBaseImportPreview(skipErrors = false) {
  if (internshipState.loading || !internshipState.baseImport.summary.valid_rows) {
    return;
  }
  const fileId = internshipState.baseImport.file?.id || internshipState.baseImport.file?.file_id;
  if (!fileId) {
    internshipState.message = '导入文件信息已失效，请重新选择文件';
    return;
  }

  internshipState.loading = true;
  internshipState.message = '';
  internshipState.savedMessage = '';
  try {
    const result = await confirmInternshipBaseImport({ import_file_id: fileId, skip_errors: skipErrors });
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await loadInternshipPanel('baseCatalog', 1);
    internshipState.savedMessage = '基地导入完成，新增 ' + result.created_bases + ' 个，更新 ' + result.updated_bases + ' 个，跳过 ' + (result.skipped_errors || 0) + ' 行';
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function openImplementationDetail(row) {
  const arrangementId = Number(row?.arrangement_id || row?.id || 0);
  if (!arrangementId) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  internshipState.savedMessage = '';
  try {
    internshipState.implementationDetail = {
      ...emptyImplementationDetail(),
      ...(await fetchInternshipImplementationDetail({ arrangement_id: arrangementId })),
    };
    internshipState.dialog = {
      ...emptyOperationDialog(),
      type: 'implementationDetail',
      title: '实习实施详情',
      row,
    };
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function reloadImplementationDetail() {
  const arrangementId = Number(internshipState.implementationDetail.task?.id || internshipState.implementationDetail.item?.id || 0);
  if (!arrangementId) {
    return;
  }
  internshipState.implementationDetail = {
    ...emptyImplementationDetail(),
    ...(await fetchInternshipImplementationDetail({ arrangement_id: arrangementId })),
  };
}

async function bindImplementationStudent(payload) {
  if (internshipState.loading) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  try {
    await saveInternshipPair(payload);
    invalidateInternshipFoundation();
    await reloadImplementationDetail();
    internshipState.savedMessage = '学生已绑定到实习任务';
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function unbindImplementationStudent(row) {
  if (!row?.id || internshipState.loading) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  try {
    await removeInternshipPair({ id: row.id, remove_reason: '实习实施页面解除绑定' });
    invalidateInternshipFoundation();
    await reloadImplementationDetail();
    internshipState.savedMessage = '学生任务绑定已解除';
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function submitImplementationSheet(payload) {
  if (!canManageInternship.value || internshipState.loading) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  internshipState.savedMessage = '';
  try {
    const result = await saveInternshipImplementationSheet(payload);
    invalidateInternshipFoundation();
    internshipState.implementationDetail = {
      ...emptyImplementationDetail(),
      ...(result.detail || await fetchInternshipImplementationDetail({ arrangement_id: payload.arrangement_id })),
    };
    internshipState.savedMessage = payload.status === 'wait' ? '实习实施表已提交审核' : '实习实施表草稿已保存';
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function exportImplementationDocument(row) {
  const arrangementId = Number(row?.arrangement_id || row?.id || 0);
  if (!arrangementId || internshipState.loading) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  internshipState.savedMessage = '';
  try {
    await exportInternshipImplementationPdf({ arrangement_id: arrangementId });
    internshipState.savedMessage = '实习实施经费表导出任务已创建，请在导出任务中下载';
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function openReviewDialog(entity, row, status) {
  if (entity === 'plan' && row?.workflow?.instance_id) { openInternshipPlanWorkflow(row); return; }
  if (entity === 'base_application' && row?.workflow) { openBaseWorkflowDialog(row, status); return; }
  if (!canReviewRow(row, entity)) {
    internshipState.message = '仅待审核数据可处理';
    return;
  }
  const actionText = status === 'accept' ? '通过' : '退回';
  const target = row.title || row.course_name || row.arrangement_title || row.student_name || row.id;
  const nodeText = entity === 'plan' && row.current_approval_name ? `当前节点：${row.current_approval_name}。` : '';
  internshipState.dialog = {
    ...emptyOperationDialog(),
    type: 'review',
    title: `${actionText}${reviewEntityName(entity)}`,
    description: `请确认是否${actionText}「${target}」。${nodeText}`,
    entity,
    status,
    row,
    reason: status === 'accept' ? '同意' : '',
  };
  await loadInternshipDialogReviewDraft();
}

function openReopenDialog(entity, row) {
  if (!canRequestModification(row, entity)) {
    internshipState.message = '仅已通过数据可发起通过后修改';
    return;
  }
  internshipState.dialog = {
    ...emptyOperationDialog(),
    type: 'reopen',
    title: `通过后修改${reviewEntityName(entity)}`,
    description: `此操作会新增审核记录，并将「${row.title || row.arrangement_title || row.student_name || row.id}」改为待提交人重新修改的状态。`,
    entity,
    status: 'modify',
    row,
    reason: '',
  };
}

function openInternshipPlanWorkflow(row) {
  internshipState.dialog = { ...emptyOperationDialog(), type: 'workflow', title: '实习计划审批', entity: 'internship_plan', row };
}

function refreshInternshipPlanWorkflow(instance) {
  if (internshipState.dialog.entity === 'internship_plan') return refreshInternshipPanel('plans');
  if (internshipState.dialog.type === 'catalog') {
    const event = instance?.history?.at(-1);
    return baseActionSaved(event && workflowEventOutcome(instance, event) || '审批已提交');
  }
  return refreshInternshipPanel('baseApplications', internshipState.lists.baseApplications.pagination.page);
}

function openBaseAction(row, entity, history = false) {
  const title = { recall: '撤销待审申报', base_change: '基地资料变更', base_transfer: '迁移学院', base_withdrawal: '基地申报撤销' }[entity];
  internshipState.message = internshipState.savedMessage = '';
  internshipState.dialog = { ...emptyOperationDialog(), type: history ? 'workflow' : 'baseAction', title, entity, row };
}

async function baseActionSaved(message) {
  closeInternshipDialog();
  await refreshInternshipPanel('baseApplications', internshipState.lists.baseApplications.pagination.page);
  internshipState.savedMessage = message;
}

function openBaseWorkflowDialog(row, status = '') {
  internshipState.dialog = { ...emptyOperationDialog(), type: 'workflow', title: '基地申报审批', entity: 'base_application', row, status: status === 'modify' ? 'modify' : '' };
}

async function openTimelineDialog(entity, row) {
  if (entity === 'plan' && row?.workflow?.instance_id) { openInternshipPlanWorkflow(row); return; }
  if (entity === 'base_application' && row?.workflow) { openBaseWorkflowDialog(row); return; }
  internshipState.dialog = {
    ...emptyOperationDialog(),
    type: 'timeline',
    title: `${reviewEntityName(entity)}流程记录`,
    description: row.title || row.arrangement_title || row.student_name || String(row.id),
    entity,
    row,
    cycles: [],
  };
  const dialog = internshipState.dialog;
  const session = internshipFoundationSessionKey();
  const current = () => internshipState.dialog === dialog && session === internshipFoundationSessionKey();
  internshipState.loading = true;
  internshipState.message = '';
  try {
    const data = await fetchInternshipTimeline({ entity, id: row.id });
    if (!current()) return;
    if (entity === 'plan' && data.workflow?.instance_id) { internshipState.loading = false; openInternshipPlanWorkflow({ ...row, workflow: data.workflow }); return; }
    internshipState.dialog.cycles = normalizeTimelineCycles(data);
  } catch (error) {
    if (current()) internshipState.message = error.message;
  } finally {
    if (current()) internshipState.loading = false;
  }
}

async function loadInternshipDialogReviewDraft() {
  const dialog = internshipState.dialog;
  const { entity, row } = dialog;
  if (!entity || !row?.id) {
    return;
  }
  const session = internshipFoundationSessionKey();
  const current = () => internshipState.dialog === dialog && session === internshipFoundationSessionKey();
  let edited = false;
  const stopWatching = watch(() => [dialog.status, dialog.reason], () => { edited = true; }, { flush: 'sync' });
  try {
    const data = await fetchInternshipReviewDraft({ entity, id: row.id });
    const draft = data.draft || null;
    if (current() && !edited && !internshipState.loading && draft) {
      dialog.status = draft.review_status || dialog.status;
      dialog.reason = draft.opinion || '';
    }
  } catch (error) {
    if (current() && !edited) internshipState.message = error.message;
  } finally {
    stopWatching();
  }
}

async function saveInternshipDialogReviewDraft() {
  if (internshipState.loading) {
    return;
  }
  const { entity, status, row, reason } = internshipState.dialog;
  if (!entity || !row?.id) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  try {
    await saveInternshipReviewDraft({
      entity,
      id: row.id,
      status,
      opinion: reason,
    });
    internshipState.message = '审核草稿已保存';
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

function closeInternshipDialog() {
  internshipState.dialog = emptyOperationDialog();
  internshipState.baseDetail = {};
  internshipState.planDetail = {};
  internshipState.implementationDetail = emptyImplementationDetail();
  internshipState.planImport = emptyPlanImportState();
  internshipState.baseImport = emptyBaseImportState();
  internshipState.arrangementDetail = emptyArrangementDetail();
  internshipState.courseScoreForm = emptyCourseScoreForm();
  internshipState.syllabusGuideForm = emptySyllabusGuideForm();
  internshipState.syllabusGuideUploading = false;
}

async function confirmInternshipDialog() {
  if (internshipState.loading) {
    return;
  }
  if (internshipState.dialog.type === 'arrangement') {
    await saveArrangement();
    return;
  }
  if (internshipState.dialog.type === 'plan') {
    await savePlan();
    return;
  }
  if (internshipState.dialog.type === 'score') {
    await saveScore();
    return;
  }
  if (internshipState.dialog.type === 'courseScore') {
    await saveCourseScore();
    return;
  }
  if (internshipState.dialog.type === 'baseFlow') {
    await saveBaseFlow();
    return;
  }
  if (internshipState.dialog.type === 'review') {
    const error = validateReviewReason(internshipState.dialog.entity, internshipState.dialog.status, internshipState.dialog.reason);
    if (error) {
      internshipState.message = error;
      return;
    }
    if (internshipState.dialog.entity === 'application') {
      await reviewApplication(internshipState.dialog.row, internshipState.dialog.status, internshipState.dialog.reason);
      return;
    }
    if (internshipState.dialog.entity === 'arrangement_change') {
      await reviewArrangementChange(internshipState.dialog.row, internshipState.dialog.status, internshipState.dialog.reason);
      return;
    }
    if (internshipState.dialog.entity === 'arrangement') {
      await reviewArrangement(internshipState.dialog.row, internshipState.dialog.status, internshipState.dialog.reason);
      return;
    }
    if (internshipState.dialog.entity === 'plan') {
      await reviewPlan(internshipState.dialog.row, internshipState.dialog.status, internshipState.dialog.reason);
      return;
    }
    if (internshipState.dialog.entity === 'delay') {
      await reviewDelay(internshipState.dialog.row, internshipState.dialog.status, internshipState.dialog.reason);
      return;
    }
    if (isBaseFlowEntity(internshipState.dialog.entity)) {
      await reviewBaseFlow(internshipState.dialog.row, internshipState.dialog.status, internshipState.dialog.reason);
      return;
    }
    await reviewStudentWork(internshipState.dialog.entity, internshipState.dialog.row, internshipState.dialog.status, internshipState.dialog.reason);
  }
  if (internshipState.dialog.type === 'reopen') {
    const error = validateReviewReason(internshipState.dialog.entity, 'modify', internshipState.dialog.reason, '修改理由');
    if (error) {
      internshipState.message = error;
      return;
    }
    await requestModification();
  }
}

function planApprovalHint(row) {
  if (row?.workflow?.instance_id && row.status === 'wait') return `当前为第 ${row.workflow.round} 轮审批，请在流程记录中查看节点并按要求签名。`;
  if (row?.status === 'modify') return '当前为退回修改；请核对审核意见，保存修改后重新提交审核。';
  if (row?.status === 'accept') return '当前已通过；修改须先发起通过后修改，再重新提交审核。';
  return '当前为草稿；配置流程已发布时提交进入配置审批，未配置时按原业务审核。';
}

const planSubmitRequests = new WeakMap();
function planSubmissionPayload(form, payload) {
  if (payload.status !== 'wait') return payload;
  const key = JSON.stringify([workspaceContextKey.value, payload]);
  let prior = planSubmitRequests.get(form);
  if (prior?.key !== key) {
    prior = { key, id: globalThis.crypto?.randomUUID?.() || `plan-${Date.now()}-${Math.random().toString(36).slice(2)}` };
    planSubmitRequests.set(form, prior);
  }
  return { ...payload, request_id: prior.id };
}

async function submitInternshipPlan(status) {
  if (internshipState.loading) {
    return;
  }
  internshipState.planForm.status = status;
  await savePlan();
}

async function submitArrangement(status) {
  if (internshipState.loading) {
    return;
  }
  internshipState.arrangementForm.status = status;
  await saveArrangement();
}

function reviewRule(entity, status) {
  return internshipState.options.review_rules?.[entity]?.[status]
    || defaultInternshipReviewRules[entity]?.[status]
    || { min: 0, max: null };
}

function reviewRuleText(entity, status, label = null) {
  const rule = reviewRule(entity, status);
  const fieldLabel = label || (isRejectReviewStatus(status) ? '退回原因' : '审核意见');
  if (!rule.min && !rule.max) {
    return `${fieldLabel}字数不限制`;
  }
  if (rule.min && rule.max) {
    return `${fieldLabel}需 ${rule.min}-${rule.max} 字`;
  }
  if (rule.min) {
    return `${fieldLabel}至少 ${rule.min} 字`;
  }
  return `${fieldLabel}最多 ${rule.max} 字`;
}

function reviewRuleMax(entity, status) {
  const max = reviewRule(entity, status).max;
  return max || null;
}

function reviewRuleMaxText(entity, status) {
  return reviewRuleMax(entity, status) || '不限';
}

function reviewEntityName(entity) {
  const names = {
    application: '实习方式申请',
    sign_in: '实习签到',
    journal: '实习日志',
    report: '实习报告',
    score: '实习成绩',
    plan: '实习计划',
    arrangement: '实习任务',
    arrangement_change: '任务变更',
    delay: '延期申请',
    insurance: '保险记录',
    safety_letter: '安全承诺',
    syllabus_guide: '大纲指导书',
    implementation_sheet: '实施表',
    teacher_work_report: '教师工作报告',
    inspection: '巡查记录',
    base_application: '基地申报',
    base_usage: '基地审批',
    base_result: '基地成果',
    base_expense: '基地费用',
  };
  return names[entity] || '审核事项';
}

function isRejectReviewStatus(status) {
  return ['modify', 'refuse'].includes(status);
}

function workflowActionText(action) {
  const names = {
    withdraw: '撤销申报',
    change: '变更资料',
    trusted_initial_accept: '\u9996\u6b21\u5bfc\u5165\u514d\u5ba1\u786e\u8ba4',
    submit: '提交',
    review: '审核',
    teacher_review: '教师审核',
    admin_review: '管理员审核',
    modify_after_accept: '通过后修改',
  };
  return names[action] || action || '记录';
}

function timelineCycleKey(cycle, index) {
  return `cycle-${cycle.record?.id || cycle.sequence || index}`;
}

function timelineCycleTitle(cycle) {
  const prefix = cycle.sequence ? `第 ${cycle.sequence} 次提交` : '提交记录';
  if (cycle.record) {
    return `${prefix}${timelineOperatorText(cycle.record)}：${statusText(cycle.record.from_status)} -> ${statusText(cycle.record.to_status)}`;
  }
  return cycle.sequence ? `第 ${cycle.sequence} 次流程记录` : '流程记录';
}

function timelineCycleTime(cycle) {
  return cycle.created_at || cycle.record?.created_at || '-';
}

function timelineCycleContent(cycle) {
  if (!cycle.record) {
    return '无提交内容';
  }
  return timelineContent({ record: cycle.record });
}

function timelineBranchKey(branch, index) {
  return `branch-${branch.record?.id || branch.review?.id || index}`;
}

function timelineBranchTitle(branch) {
  if (branch.record) {
    return `${workflowActionText(branch.record.action)}${timelineOperatorText(branch.record)}：${statusText(branch.record.from_status)} -> ${statusText(branch.record.to_status)}`;
  }
  const review = branch.review || branch.reviews?.[0];
  return `审核${timelineReviewerText(review)}：${statusText(review?.status)}`;
}

function timelineBranchTime(branch) {
  return branch.created_at || branch.record?.created_at || branch.review?.created_at || '-';
}

function timelineBranchReviews(branch) {
  if (Array.isArray(branch.reviews) && branch.reviews.length) {
    return branch.reviews;
  }
  return branch.review ? [branch.review] : [];
}

function timelineBranchContent(branch) {
  if (branch.record?.action === 'trusted_initial_accept') return trustedImportHistory(branch.record);
  if (timelineBranchReviews(branch).length) {
    return '';
  }
  if (branch.record) {
    return branch.record.content || branch.record.opinion || '';
  }
  return branch.review?.opinion || '';
}

function timelineOperatorText(record) {
  const name = record?.operator_name || record?.operator_login_name;
  return name ? `（${name}）` : '';
}

function timelineReviewerText(review) {
  const name = review?.reviewer_name || review?.teacher_name || review?.reviewer_login_name || review?.teacher_num;
  return name ? `（${name}）` : '';
}

function isModifyAfterAcceptBranch(branch) {
  return branch.record?.action === 'modify_after_accept' || branch.review?.status === 'modify';
}

function timelineContent(item) {
  if (item.record?.action === 'trusted_initial_accept') return trustedImportHistory(item.record);
  if (item.record) {
    if (item.record.action === 'submit' && isGenericSubmitContent(item.record.content)) {
      return submissionSnapshotText(internshipState.dialog.entity, internshipState.dialog.row);
    }
    return item.record.content || item.record.opinion || '-';
  }
  return item.review?.opinion || '-';
}

function isGenericSubmitContent(value) {
  return [
    '提交特殊申请',
    '提交补充申请',
    '提交实习方式申请',
    '提交实习签到',
    '提交实习日志',
    '提交实习报告',
    '提交延期申请',
    '提交实习计划',
  ].includes(String(value || '').trim());
}

function submissionSnapshotText(entity, row) {
  if (!row) {
    return '-';
  }
  const textMap = {
    application: row.remark || row.arrangement_title,
    sign_in: [row.date, row.sign_time, row.location].filter(Boolean).join(' / '),
    journal: [row.title, row.content].filter(Boolean).join('：'),
    report: [row.title, row.content].filter(Boolean).join('：'),
    plan: planContentText(row.plan_content),
    delay: row.reason,
  };
  const text = String(textMap[entity] || '').replace(/\s+/g, ' ').trim();
  return text ? (text.length > 180 ? `${text.slice(0, 180)}...` : text) : '-';
}

function canReviewRow(row, entity) {
  if (entity === 'base_application' && (!isAdminRole.value || (permissionState.context.module_access && !canApproveBases.value))) return false;
  if (entity === 'plan' && row?.workflow?.instance_id) return row.status === 'wait' && Boolean(row.workflow.can_review);
  if (entity === 'base_application' && row?.workflow) return Boolean(row.workflow.can_review);
  if (!row || row.status !== 'wait') {
    return false;
  }
  if (entity === 'plan') {
    return canManageInternshipPlan.value && canReviewPlanLevel(row);
  }
  if (['arrangement', 'arrangement_change'].includes(entity)) {
    return canReviewArrangement.value;
  }
  if (entity === 'application') {
    if (!canApproveInternship.value) {
      return false;
    }
    if (isTeacherRole.value) {
      return ['pending', 'wait'].includes(row.teacher_status);
    }
    if (isAdminRole.value) {
      return ['pending', 'wait'].includes(row.admin_status);
    }
    return false;
  }
  if (isBaseFlowEntity(entity)) return canApproveBases.value;
  if (entity === 'teacher_work_report') return isAdminRole.value && canApproveInternship.value;
  return canApproveInternship.value;
}

function canEditArrangementRow(row) {
  return canManageInternship.value && ['draft', 'modify'].includes(String(row?.status || ''));
}

function canEditInternshipPlan(row) {
  return canManageInternshipPlan.value && ['draft', 'modify'].includes(String(row?.status || ''));
}

function canReviewPlanLevel(row) {
  if (currentRoleType.value === 'super_admin') {
    return true;
  }
  const roles = Array.isArray(row.next_approval_role_types) ? row.next_approval_role_types : [];
  return roles.includes(currentRoleType.value);
}

function canRequestModification(row, entity) {
  if (!row || row.status !== 'accept') {
    return false;
  }
  if (![
    'application',
    'arrangement',
    'journal',
    'report',
    'plan',
    'delay',
    'base_usage',
    'base_result',
    'base_expense',
    'syllabus_guide',
    'implementation_sheet',
    'teacher_work_report',
    'inspection',
  ].includes(entity)) {
    return false;
  }
  if (entity === 'plan') {
    return canManageInternshipPlan.value;
  }
  if (entity === 'arrangement') {
    return canReviewArrangement.value;
  }
  if (isBaseFlowEntity(entity)) return canApproveBases.value;
  if (entity === 'teacher_work_report') return isAdminRole.value && canApproveInternship.value;
  return canApproveInternship.value;
}

function textLength(value) {
  return Array.from(String(value || '').trim()).length;
}

function trimReviewReasonMax(event) {
  const max = reviewRuleMax(internshipState.dialog.entity, internshipState.dialog.status);
  if (!max) {
    return;
  }
  const chars = Array.from(String(event.target.value || ''));
  if (chars.length <= max) {
    return;
  }
  const value = chars.slice(0, max).join('');
  event.target.value = value;
  internshipState.dialog.reason = value;
}

function validateReviewReason(entity, status, reason, label = null) {
  const rule = reviewRule(entity, status);
  const text = String(reason || '').trim();
  const length = textLength(text);
  const fieldLabel = label || (isRejectReviewStatus(status) ? '退回原因' : '审核意见');
  if (rule.min && length < rule.min) {
    return `${fieldLabel}至少 ${rule.min} 字`;
  }
  if (rule.max && length > rule.max) {
    return `${fieldLabel}最多 ${rule.max} 字`;
  }
  return '';
}

function internshipFoundationSessionKey() {
  return [
    permissionState.context.school_id || '',
    permissionState.context.school_database_id || '',
    permissionState.context.account_id || '',
    permissionState.context.role_type || '',
    permissionState.context.role_id || '',
    JSON.stringify(permissionState.dataScope || null),
    JSON.stringify(permissionState.context.module_scopes ?? null),
  ].join(':');
}

function applyInternshipOptions(options) {
  internshipState.options = {
    ...emptyInternshipOptions(),
    ...(options || {}),
  };
  if (!internshipState.arrangementForm.base_id && internshipState.options.bases.length) {
    internshipState.arrangementForm.base_id = internshipState.options.bases[0].id;
  }
  normalizeArrangementCascade();
  applyDefaultScopedFilters();
}

function invalidateInternshipFoundation() {
  internshipOptionsLoader.clear();
  baseOptionsLoader.clear();
  internshipOverviewLoader.clear();
}

function createScopedPanelLoader(maxAge = Infinity) {
  let key;
  let pending = null;
  let expiresAt = 0;
  return {
    async load(scope, request, apply) {
      const requestedKey = scope();
      if (key === requestedKey) {
        if (pending) return pending;
        if (Date.now() < expiresAt) return true;
      }
      key = requestedKey;
      expiresAt = 0;
      const current = request().then((data) => {
        if (pending !== current || scope() !== requestedKey) return;
        apply(data);
        expiresAt = Date.now() + maxAge;
        return true;
      }).finally(() => {
        if (pending === current) pending = null;
      });
      pending = current;
      return current;
    },
    clear() {
      pending = null;
      expiresAt = 0;
    },
  };
}

async function waitForPanelLoads(requests) {
  const failed = (await Promise.allSettled(requests)).find(result => result.status === 'rejected');
  if (failed) throw failed.reason;
}

async function loadInternshipOptions(base = false) {
  if (wechatBlocked.value || !hasPermission('internship:view', base ? 'companyManage' : 'internship')) return;
  if (base) {
    return baseOptionsLoader.load(internshipFoundationSessionKey, () => fetchInternshipOptions({ module_key: 'companyManage', student_options: 'academic' }), options => {
      baseOptions.value = { ...emptyInternshipOptions(), ...options };
      applyDefaultScopedFilters(true);
    });
  }
  return internshipOptionsLoader.load(internshipFoundationSessionKey, () => fetchInternshipOptions({ student_options: 'academic' }), applyInternshipOptions);
}

async function refreshInternshipPanel(panel = 'overview', page = 1) {
  invalidateInternshipFoundation();
  return loadInternshipPanel(panel, page);
}

async function loadInternshipPanel(panel = 'overview', page = 1, overviewList = '') {
  const base = isBaseList(panel);
  if (wechatBlocked.value || ['baseVisits', 'baseVisitRecords', 'baseVisitIssues', 'baseVisitDecisions', 'educationPlanSync'].includes(panel) || !hasPermission('internship:view', base ? 'companyManage' : 'internship')) {
    return;
  }

  const session = internshipFoundationSessionKey();
  const generation = baseOperationGeneration;
  const revision = ++internshipLoadRequest;
  const requestTab = activeInternshipRequestTab.value;
  const listKeys = panel === 'overview' ? (overviewList ? [overviewList] : ['arrangements', 'applications'])
    : panel === 'scores' ? ['scores', 'pairs', 'courseScores']
    : panel === 'requests' ? [requestTab]
    : panel === 'documents' ? ['archiveMaterials'] : [panel];
  listKeys.forEach(key => internshipPanelRequests.set(key, revision));
  const sameSession = () => generation === baseOperationGeneration && session === internshipFoundationSessionKey();
  const current = () => sameSession() && listKeys.some(key => internshipPanelRequests.get(key) === revision);
  const applyPage = (key, data) => { if (sameSession() && internshipPanelRequests.get(key) === revision) setPagedList(key, data); };
  internshipState.loading = true;
  internshipState.message = '';
  try {
    const optionsReady = loadInternshipOptions(base);
    if (panel === 'overview') {
      await waitForPanelLoads([
        internshipOverviewLoader.load(internshipFoundationSessionKey, fetchInternshipOverview, (overview) => {
          internshipState.overview = { ...emptyInternshipOverview(), ...(overview || {}) };
        }),
        optionsReady.then(async (ready) => {
          if (!ready || !current()) return;
          await waitForPanelLoads(listKeys.map(async key => {
            const params = internshipQueryParams(key, page);
            if (key === 'applications' && !isStudentRole.value) params.status = 'wait';
            const fetchPage = key === 'arrangements' ? fetchInternshipArrangements : fetchInternshipApplications;
            applyPage(key, await fetchPage(params));
          }));
        }),
      ]);
      return;
    }
    if (!(await optionsReady) || !current()) return;
    if (base && isTeacherRole.value && baseOptions.value.has_managed_bases === false) {
      applyPage(panel, emptyPagedList());
      return;
    }
    const params = (key) => internshipQueryParams(key, page);
    if (panel === 'arrangements') {
      applyPage('arrangements', await fetchInternshipArrangements(params('arrangements')));
    } else if (panel === 'arrangementChanges') {
      applyPage('arrangementChanges', await fetchInternshipArrangementChanges(params('arrangementChanges')));
    } else if (['baseCatalog', 'baseFlows'].includes(panel)) {
      applyPage(panel, await fetchInternshipBases({ ...params(panel), ...(isTeacherRole.value ? { managed_only: 1 } : {}) }));
    } else if (isBaseManagementFlowPanel(panel)) {
      const flowType = baseManagementFlowType(panel);
      const data = await fetchInternshipBaseFlows({
        ...params(panel),
        type: flowType,
      });
      applyPage(panel, markBaseFlowItems(data, flowType));
    } else if (panel === 'plans') {
      applyPage('plans', await fetchInternshipPlans(params('plans')));
    } else if (isSyllabusGuidePanel(panel)) {
      applyPage(panel, await fetchInternshipSyllabusGuides({
        ...params(panel),
        document_type: syllabusGuideDocumentType(panel),
      }));
    } else if (panel === 'implementationSheets') {
      applyPage('implementationSheets', await fetchInternshipImplementationSheets(params('implementationSheets')));
    } else if (panel === 'requests') {
      if (requestTab === 'delays') {
        applyPage('delays', await fetchInternshipDelays(params('delays')));
      } else {
        applyPage('applications', await fetchInternshipApplications(params('applications')));
      }
    } else if (panel === 'applications') {
      applyPage('applications', await fetchInternshipApplications(params('applications')));
    } else if (panel === 'pairs') {
      applyPage('pairs', await fetchInternshipPairs(params('pairs')));
    } else if (panel === 'signIns') {
      applyPage('signIns', await fetchInternshipSignIns(params('signIns')));
    } else if (panel === 'journals') {
      applyPage('journals', await fetchInternshipJournals(params('journals')));
    } else if (panel === 'reports') {
      applyPage('reports', await fetchInternshipReports(params('reports')));
    } else if (panel === 'teacherWorkReports') {
      applyPage('teacherWorkReports', await fetchInternshipTeacherWorkReports(params('teacherWorkReports')));
    } else if (panel === 'delays') {
      applyPage('delays', await fetchInternshipDelays(params('delays')));
    } else if (panel === 'scores') {
      const [scores, pairs, courseScores] = await Promise.all([
        fetchInternshipScores(params('scores')),
        fetchInternshipPairs({ page: 1, page_size: 50, keyword: internshipState.filters.pairs.keyword || '' }),
        fetchInternshipCourseScores(params('courseScores')),
      ]);
      applyPage('scores', scores);
      applyPage('pairs', pairs);
      applyPage('courseScores', courseScores);
    } else if (panel === 'courseScores') {
      applyPage('courseScores', await fetchInternshipCourseScores(params('courseScores')));
    } else if (panel === 'documents') {
      applyPage('archiveMaterials', await fetchInternshipArchiveMaterials(params('archiveMaterials')));
    } else if (panel === 'inspections') {
      applyPage('inspections', await fetchInternshipInspections(params('inspections')));
    } else if (panel === 'insurances') {
      applyPage('insurances', await fetchInternshipInsurances(params('insurances')));
    } else if (panel === 'safetyLetters') {
      applyPage('safetyLetters', await fetchInternshipSafetyLetters(params('safetyLetters')));
    }
  } catch (error) {
    if (revision === internshipLoadRequest && sameSession() && listKeys.every(key => internshipPanelRequests.get(key) === revision)) internshipState.message = error.message;
  } finally {
    if (sameSession() && revision === internshipLoadRequest) internshipState.loading = false;
  }
}

function openArchiveDetail(row) {
  const planId = Number(row?.plan_id || row?.id || 0);
  if (!planId) {
    internshipState.message = '未找到档案所属实习计划';
    return;
  }
  archiveDetailPlanId.value = planId;
  archiveDetailVisible.value = true;
}

async function submitBaseFlow(status) {
  if (internshipState.loading || internshipState.baseFlowBaseLoading) {
    return;
  }
  internshipState.baseFlowForm.status = status;
  await saveBaseFlow();
}

async function saveBaseFlow() {
  if (!canManageBases.value || baseUsageBlocked.value) {
    return;
  }
  if (!internshipState.baseFlowForm.base_id) {
    internshipState.message = '请选择实习基地';
    return;
  }
  const session = internshipFoundationSessionKey();
  const generation = baseOperationGeneration;
  const current = () => generation === baseOperationGeneration && session === internshipFoundationSessionKey();
  internshipState.loading = true;
  internshipState.message = '';
  try {
    const { id, type, base_id, dep_id, title, usage_type, content, status } = internshipState.baseFlowForm;
    const fields = type === 'usage' ? { id, type, base_id, dep_id, title, usage_type, content }
      : { ...internshipState.baseFlowForm, amount: numericOrNull(internshipState.baseFlowForm.amount) };
    await saveInternshipBaseFlow({
      ...fields,
      status: ['draft', 'wait'].includes(status) ? status : 'draft',
    });
    if (!current()) return;
    const panel = baseManagementFlowPanel(internshipState.baseFlowForm.type);
    internshipState.filters[panel].type = internshipState.baseFlowForm.type;
    internshipState.baseFlowForm = emptyBaseFlowForm();
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await loadInternshipPanel(panel);
  } catch (error) {
    if (current()) internshipState.message = error.message;
  } finally {
    if (current()) internshipState.loading = false;
  }
}

async function saveArrangement() {
  if (!canManageInternship.value) {
    return;
  }
  const form = internshipState.arrangementForm;
  if (!internshipState.arrangementForm.plan_id) {
    internshipState.message = '请选择实习计划';
    return;
  }
  if (!String(internshipState.arrangementForm.task_no || '').trim()) {
    internshipState.message = '请填写任务编号';
    return;
  }
  if (!internshipState.arrangementForm.teacher_id) {
    internshipState.message = '请选择负责老师';
    return;
  }
  if (!internshipState.arrangementForm.class_ids.length) {
    internshipState.message = '请选择任务班级';
    return;
  }
  const directSubmit = !form.id || ['draft', 'modify', 'wait'].includes(String(form.status || ''));
  if (form.id && !directSubmit && !String(form.change_reason || '').trim()) {
    internshipState.message = '请填写任务变更申请原因';
    return;
  }

  internshipState.loading = true;
  internshipState.message = '';
  internshipState.savedMessage = '';
  try {
    const payload = {
      ...form,
      name: form.title,
      base_id: form.base_id || null,
      dep_id: form.dep_id || null,
      profession_id: form.profession_id || null,
      teacher_id: form.teacher_id || null,
      class_ids: form.class_ids,
    };
    if (form.id && !directSubmit) {
      await saveInternshipArrangementChange({
        ...payload,
        arrangement_id: form.id,
        change_id: form.change_id || undefined,
        id: undefined,
        uuid: undefined,
        reason: form.change_reason,
        status: 'wait',
      });
      internshipState.savedMessage = '变更申请已提交，审核通过后生效';
    } else {
      await saveInternshipArrangement({
        ...payload,
        status: ['draft', 'wait'].includes(form.status) ? form.status : 'draft',
      });
      internshipState.savedMessage = form.status === 'wait' ? '任务已提交审核' : '任务草稿已保存';
    }
    internshipState.arrangementForm = {
      ...emptyArrangementForm(),
      plan_id: form.plan_id,
      base_id: form.base_id,
      grade_id: form.grade_id,
      dep_id: form.dep_id,
      profession_id: form.profession_id,
      teacher_id: form.teacher_id,
      credit: form.credit,
    };
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await Promise.all([
      loadInternshipPanel('arrangements'),
      loadInternshipPanel('arrangementChanges'),
      loadInternshipPanel('pairs'),
      loadInternshipOptions(),
    ]);
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function reviewArrangementChange(row, status, opinion = '') {
  if (internshipState.loading) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  try {
    await reviewInternshipArrangementChange({
      id: row.id,
      status,
      opinion: opinion || (status === 'accept' ? '同意任务变更' : '任务变更退回，请调整后重新提交'),
    });
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await Promise.all([
      loadInternshipPanel('arrangementChanges'),
      loadInternshipPanel('arrangements'),
      loadInternshipPanel('pairs'),
      loadInternshipOptions(),
    ]);
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function reviewArrangement(row, status, opinion = '') {
  if (internshipState.loading) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  try {
    await reviewInternshipArrangement({
      id: row.id,
      status,
      opinion: opinion || (status === 'accept' ? '同意任务安排' : '任务信息需要修改后重新提交'),
    });
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await Promise.all([
      loadInternshipPanel('arrangements'),
      loadInternshipPanel('implementationSheets'),
      loadInternshipOptions(),
    ]);
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

function chooseArrangementImportExcel() {
  if (!canManageInternship.value) {
    return;
  }
  if (arrangementImportInputRef.value) {
    arrangementImportInputRef.value.value = '';
    arrangementImportInputRef.value.click();
  }
}

async function handleArrangementImportFile(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || !canManageInternship.value) {
    return;
  }

  internshipState.importing = true;
  internshipState.loading = true;
  internshipState.message = '';
  try {
    const result = await importInternshipArrangementAssignments(file);
    invalidateInternshipFoundation();
    const errors = (result.errors || []).map(item => `第${item.row}行：${item.message}`).join('；');
    const changeText = result.change_submitted ? `，提交变更 ${result.change_submitted}` : '';
    internshipState.savedMessage = `导入完成：新增 ${result.created || 0}，更新 ${result.updated || 0}${changeText}，失败 ${result.failed || 0}`;
    internshipState.message = errors ? `${internshipState.savedMessage}。${errors}` : '';
    await Promise.all([
      loadInternshipPanel('arrangements'),
      loadInternshipPanel('pairs'),
      loadInternshipOptions(),
    ]);
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.importing = false;
    internshipState.loading = false;
  }
}

async function reviewApplication(row, status, opinion = '') {
  if (internshipState.loading) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  try {
    await reviewInternshipApplication({
      id: row.id,
      status,
      opinion: opinion || internshipState.reviewOpinion || (status === 'accept' ? '同意' : '请修改后重新提交'),
    });
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await Promise.all([
      loadInternshipPanel('applications'),
      loadInternshipPanel('pairs'),
    ]);
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function savePlan() {
  if (internshipState.loading) {
    return;
  }
  if (!canManageInternshipPlan.value) {
    return;
  }
  const form = internshipState.planForm;
  const dialog = internshipState.dialog;
  const session = internshipFoundationSessionKey();
  const sameSession = () => session === internshipFoundationSessionKey();
  const current = () => sameSession() && internshipState.planForm === form && internshipState.dialog === dialog;
  if (!String(form.course_name || '').trim()) {
    internshipState.message = '请填写课程名称';
    return;
  }
  const category = selectedPlanCategory();
  if (!category) {
    internshipState.message = '请选择实习类别';
    return;
  }
  if (category.scope_type === 'cohort' && !internshipState.planForm.graduation_cohort_id) {
    internshipState.message = '请选择毕业届次';
    return;
  }
  if (category.scope_type !== 'cohort' && !internshipState.planForm.grade_id) {
    internshipState.message = '请选择年级';
    return;
  }
  if (!internshipState.planForm.dep_id) {
    internshipState.message = '请选择学院';
    return;
  }
  if (!internshipState.planForm.profession_id) {
    internshipState.message = '请选择专业';
    return;
  }

  if (!planProfessionOptions().some(item => Number(item.profession_id) === Number(form.profession_id))) {
    internshipState.message = '所选专业与当前学院、年级不匹配，请重新选择';
    return;
  }
  if (form.credit !== '' && form.credit !== null && (!Number.isFinite(Number(form.credit)) || Number(form.credit) < 0)) {
    internshipState.message = '学分须为非负数';
    return;
  }

  internshipState.loading = true;
  internshipState.message = '';
  try {
    const result = await saveInternshipPlan(planSubmissionPayload(form, {
      id: internshipState.planForm.id || undefined,
      source_type: internshipState.planForm.source_type,
      course_code: internshipState.planForm.course_code,
      course_name: internshipState.planForm.course_name,
      category_id: internshipState.planForm.category_id,
      grade_id: category.scope_type === 'cohort' ? null : internshipState.planForm.grade_id,
      graduation_cohort_id: category.scope_type === 'cohort' ? internshipState.planForm.graduation_cohort_id : null,
      dep_id: internshipState.planForm.dep_id,
      profession_id: internshipState.planForm.profession_id,
      semester: internshipState.planForm.semester || '',
      credit: internshipState.planForm.credit === '' ? null : internshipState.planForm.credit,
      score_rule: internshipState.planForm.score_rule,
      plan_content: {
        ...(internshipState.planForm.plan_content || {}),
        content: internshipState.planForm.content,
      },
      status: internshipState.planForm.status,
    }));
    if (!current()) return;
    if (!Number.isInteger(Number(result?.id)) || Number(result.id) <= 0) throw new Error('保存结果未确认，请刷新计划列表核对');
    form.id = result.id;
    internshipState.planForm = emptyPlanForm();
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await Promise.all([
      loadInternshipPanel('plans'),
      loadInternshipOptions(),
    ]);
  } catch (error) {
    if (current()) internshipState.message = error.message;
  } finally {
    if (sameSession()) internshipState.loading = false;
  }
}

async function reviewPlan(row, status, opinion = '') {
  if (internshipState.loading) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  try {
    await reviewInternshipPlan({
      id: row.id,
      approval_level: row.next_approval_level || undefined,
      status,
      opinion: opinion || (status === 'accept' ? '同意' : '请修改后重新提交'),
    });
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await loadInternshipPanel('plans');
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function reviewDelay(row, status, opinion = '') {
  if (internshipState.loading) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  try {
    await reviewInternshipDelay({
      id: row.id,
      status,
      opinion: opinion || (status === 'accept' ? '同意延期' : '不同意延期'),
    });
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await loadInternshipPanel('delays');
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function reviewBaseFlow(row, status, opinion = '') {
  if (internshipState.loading) {
    return;
  }
  const entity = baseFlowEntity(row);
  internshipState.loading = true;
  internshipState.message = '';
  try {
    await reviewInternshipBaseFlow({
      entity,
      type: row.flow_type || row.type || 'application',
      id: row.id,
      status,
      opinion: opinion || (status === 'accept' ? '同意' : '请修改后重新提交'),
    });
    closeInternshipDialog();
    const panel = internshipReviewPanel(entity);
    await refreshInternshipPanel(panel, internshipState.lists[panel].pagination.page);
    internshipState.savedMessage = status === 'accept' ? '审核已通过' : '已退回修改';
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function reviewStudentWork(type, row, status, opinion = '') {
  if (internshipState.loading) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  try {
    const payload = {
      id: row.id,
      status,
      opinion: opinion || internshipState.reviewOpinion || (status === 'accept' ? '通过' : '请修改'),
    };
    if (type === 'journal') {
      await reviewInternshipJournal(payload);
      invalidateInternshipFoundation();
      await loadInternshipPanel('journals');
    } else if (type === 'report') {
      await reviewInternshipReport(payload);
      invalidateInternshipFoundation();
      await loadInternshipPanel('reports');
    } else if (isInternshipDocumentReviewEntity(type)) {
      await reviewInternshipDocument({ ...payload, entity: type });
      invalidateInternshipFoundation();
      await loadInternshipPanel(internshipReviewPanel(type));
    } else {
      throw new Error('该业务不支持当前审核入口');
    }
    closeInternshipDialog();
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function requestModification() {
  if (internshipState.loading) {
    return;
  }
  internshipState.loading = true;
  internshipState.message = '';
  try {
    const entity = internshipState.dialog.entity;
    await requestInternshipModification({
      entity,
      id: internshipState.dialog.row.id,
      opinion: internshipState.dialog.reason,
    });
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await loadInternshipPanel(internshipReviewPanel(entity));
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

function prepareScore(row) {
  openScoreDialog(row);
  const win = openWindows.find(item => item.module.id === 'internship' && item.id === focusedWindowId.value)
    || openWindows.find(item => item.module.id === 'internship');
  if (win) {
    win.panel = 'scores';
  }
  loadInternshipPanel('scores').then(() => {
    fillScoreFormFromExisting(row.student_id, row.arrangement_id);
  });
}

function selectScorePair(pairId) {
  const pair = internshipState.lists.pairs.items.find(item => item.id === pairId);
  if (!pair) {
    return;
  }
  internshipState.scoreForm.student_id = pair.student_id;
  internshipState.scoreForm.arrangement_id = pair.arrangement_id;
  fillScoreFormFromExisting(pair.student_id, pair.arrangement_id, pair);
}

function fillScoreFormFromExisting(studentId, arrangementId, fallback = null) {
  const score = internshipState.lists.scores.items.find(item =>
    Number(item.student_id) === Number(studentId) && Number(item.arrangement_id) === Number(arrangementId));
  const source = score || (fallback?.score_id ? fallback : null);
  if (!source) {
    internshipState.scoreForm.sign_in_score = '';
    internshipState.scoreForm.journal_score = '';
    internshipState.scoreForm.report_score = '';
    internshipState.scoreForm.enterprise_score = '';
    internshipState.scoreForm.comment = '';
    return;
  }
  internshipState.scoreForm.sign_in_score = source.sign_in_score ?? '';
  internshipState.scoreForm.journal_score = source.journal_score ?? '';
  internshipState.scoreForm.report_score = source.report_score ?? '';
  internshipState.scoreForm.enterprise_score = source.enterprise_score ?? '';
  internshipState.scoreForm.comment = source.comment || source.score_comment || '';
}

async function saveScore() {
  if (!canSaveInternshipScore.value || !internshipState.scoreForm.student_id || !internshipState.scoreForm.arrangement_id) {
    internshipState.message = '请先选择学生和实习任务';
    return;
  }

  internshipState.loading = true;
  internshipState.message = '';
  try {
    await saveInternshipScore({
      student_id: internshipState.scoreForm.student_id,
      arrangement_id: internshipState.scoreForm.arrangement_id,
      sign_in_score: numericOrNull(internshipState.scoreForm.sign_in_score),
      journal_score: numericOrNull(internshipState.scoreForm.journal_score),
      report_score: numericOrNull(internshipState.scoreForm.report_score),
      comment: internshipState.scoreForm.comment,
    });
    internshipState.scoreForm = emptyScoreForm();
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await loadInternshipPanel('scores');
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

async function saveCourseScore() {
  const scoreValue = numericOrNull(internshipState.courseScoreForm.score_value);
  if (!canSaveInternshipScore.value || !internshipState.courseScoreForm.plan_id || !internshipState.courseScoreForm.student_id) {
    internshipState.message = '请选择需要核定的课程成绩';
    return;
  }
  if (scoreValue === null || scoreValue < 0 || scoreValue > 100) {
    internshipState.message = '课程成绩必须在 0 到 100 之间';
    return;
  }

  internshipState.loading = true;
  internshipState.message = '';
  try {
    await saveInternshipCourseScore({
      plan_id: internshipState.courseScoreForm.plan_id,
      student_id: internshipState.courseScoreForm.student_id,
      score_value: scoreValue,
      remark: internshipState.courseScoreForm.remark,
    });
    closeInternshipDialog();
    invalidateInternshipFoundation();
    await Promise.all([
      loadInternshipPanel('courseScores', internshipState.lists.courseScores.pagination.page || 1),
      loadInternshipPanel('scores', internshipState.lists.scores.pagination.page || 1),
    ]);
  } catch (error) {
    internshipState.message = error.message;
  } finally {
    internshipState.loading = false;
  }
}

function numericOrNull(value) {
  return value === '' || value === null || value === undefined ? null : Number(value);
}

function arrangementTypeText(value) {
  const names = {
    cognition_internal: '认知校内',
    cognition_external: '认知校外',
    major_internal: '专业校内',
    major_external: '专业校外',
    production: '生产实习',
    graduation: '毕业实习',
  };
  return names[value] || value || '-';
}

function organizeModeText(value) {
  const names = {
    centralized: '集中',
    distributed: '分散',
    autonomous: '自主',
  };
  return names[value] || value || '-';
}

function arrangementScopeText(row) {
  return [
    row.dep_name || '全校',
    row.profession_name || '全部专业',
    planScopeName(row),
  ].filter(Boolean).join(' / ');
}

function signTypeText(value) {
  const names = {
    gps: '定位',
    qrcode: '扫码',
    manual: '补录',
  };
  return names[value] || value || '-';
}

function statusText(value) {
  const names = {
    withdrawn: '已撤销',
    draft: '草稿',
    wait: '待审核',
    accept: '已通过',
    modify: '需修改',
    refuse: '已退回',
    enabled: '启用',
    changing: '变更中',
    disabled: '停用',
    changed: '已变更',
    completed: '已完成',
    pending: '待处理',
    skipped: '跳过',
    active: '有效',
    removed: '已解除',
    signed: '已签署',
    complete: '完整',
    incomplete: '待补齐',
    archived: '已归档',
    missing: '待补齐',
    not_required: '不适用',
    confirmed: '已确认',
    published: '已发布',
  };
  return names[value] || value || '-';
}

function statusTagType(value) {
  if (['accept', 'enabled', 'active', 'signed', 'complete', 'completed', 'archived', 'confirmed', 'published'].includes(value)) {
    return 'success';
  }
  if (['wait', 'pending', 'draft', 'changing'].includes(value)) {
    return 'warning';
  }
  if (['modify', 'removed', 'disabled', 'changed', 'not_required'].includes(value)) {
    return 'info';
  }
  if (['refuse', 'incomplete', 'missing'].includes(value)) {
    return 'danger';
  }
  return 'primary';
}

function resetAdminState() {
  expenseInboxSelection.value = null;
  insuranceRegistrationWindow.value = '';
  guideReadVersion++;
  guideAdminVersion++;
  Object.assign(guideState, { visible: false, loading: false, title: '', content: '', message: '' });
  Object.assign(guideAdminState, { items: [], selected: null, editing: emptyGuideForm(), dialogVisible: false, loading: false, message: '' });
  Object.assign(adminFoundationCache, { key: '', promise: null, loadedAt: 0 });
  roleMenuRequest++;
  organizationScopeRequest++;
  adminState.loading = false;
  adminState.scope.loading = false;
  adminState.roles = [];
  adminState.menus = [];
  adminState.menu.items = [];
  adminState.menu.selected = null;
  adminState.menu.dialogVisible = false;
  adminState.menu.editing = emptyMenu();
  adminState.menu.keyword = '';
  adminState.menu.expanded = true;
  adminState.menu.expandedKeys = [];
  adminState.menu.treeKey = 0;
  adminState.menu.message = '';
  Object.assign(adminState.roleMenus, {
    role_id: null, loaded_role_id: null, saved_menu_ids: [], menu_ids: [], permissions: [], loading: false, saving: false, message: '',
  });
  adminState.options.accounts = [];
  adminState.options.departments = [];
  adminState.options.grades = [];
  adminState.options.graduationCohorts = [];
  adminState.options.internshipCategories = [];
  adminState.options.professions = [];
  adminState.options.classes = [];
  adminState.options.companies = [];
  moduleAccessTarget.value = null;
  adminState.scope.account = null;
  adminState.scope.loadedScopes = '';
  adminState.scope.account_id = null;
  adminState.scope.role_id = null;
  adminState.scope.scopes = [];
  adminState.scope.message = '';
  userAdminState.items = [];
  userAdminState.roleOptions = [];
  userAdminState.filterOptionsError = '';
  userFilterRolesRequest++;
  userAccountsRequest++;
  userAccountsController?.abort();
  userAccountsController = null;
  userAdminState.loading = false;
  userAdminState.filters.keyword = '';
  userAdminState.filters.role_type = '';
  userAdminState.filters.status = 'all';
  userAdminState.filters.wechat_bound = 'all';
  userAdminState.filters.dep_id = '';
  userAdminState.filters.profession_id = '';
  userAdminState.filters.class_id = '';
  userAdminState.editing = emptyUserForm();
  userAdminState.originalProfiles = {};
  userAdminState.roleEditable = true;
  userAdminState.singleRole = false;
  userAdminState.dialogVisible = false;
  userAdminState.passwordDialogVisible = false;
  userAdminState.passwordForm = {
    id: null,
    name: '',
    password: '',
  };
  userAdminState.detailDialogVisible = false;
  userAdminState.detailMode = 'logs';
  userAdminState.detailLoading = false;
  userAdminState.detail = emptyUserDetail();
  userAdminState.detailPagination = {
    page: 1,
    page_size: 20,
    total: 0,
  };
  userAdminState.pagination.page = 1;
  userAdminState.pagination.total = 0;
  userAdminState.passkeyLoadingId = null;
  userAdminState.passkeyUrl = '';
  userAdminState.message = '';
  userAdminState.listError = '';
  userAdminState.retryPage = 1;
  Object.entries(archiveStates).forEach(([type, state]) => {
    state.items = [];
    state.filters.keyword = '';
    state.filters.filter_flag = 'all';
    state.pagination.page = 1;
    state.pagination.total = 0;
    state.editing = emptyArchiveItem(type);
    state.selected = null;
    state.dialogVisible = false;
    state.loading = false;
    state.importing = false;
    state.message = '';
  });
  fileState.items = [];
  fileState.message = '';
  fileState.pagination.page = 1;
  fileState.pagination.total = 0;
  resetFavoriteState();
  dataManageState.clearLoading = false;
  dataManageState.environmentLoading = false;
  dataManageState.mode = 'production';
  dataManageState.isTest = false;
  dataManageState.clearAllowed = false;
  dataManageState.options = [];
  dataManageState.selectedScopes = [];
  dataManageState.preserveEduData = true;
  dataManageState.task = null;
  dataManageState.message = '';
}

function resetFavoriteState() {
  favoriteLoadedAt = 0;
  favoritesVersion++;
  favoriteState.items = [];
  favoriteState.pagination.page = 1;
  favoriteState.loading = false;
  favoriteState.message = '';
}

function resetInternshipState() {
  baseOperationGeneration++;
  internshipLoadRequest++;
  internshipPanelRequests.clear();
  baseFlowBaseRequest++;
  closeInternshipDialog();
  applicationBases.value = [];
  archiveRequirementVisible.value = false;
  internshipState.overviewTab = 'metrics';
  internshipState.requestTab = 'applications';
  internshipState.importing = false;
  internshipState.scorePairLoading = false;
  internshipState.baseStatusSaving = {};
  internshipState.baseFlowBaseLoading = false;
  internshipState.loading = false;
  statRequest++;
  Object.assign(statState, createStatState());
  practiceLoadRequest++;
  practicePanelRequests.clear();
  practiceState.practice = createPracticeModuleState();
  practiceOptionsLoader.clear();
  practiceOverviewLoader.clear();
  invalidateInternshipFoundation();
  internshipState.message = '';
  internshipState.savedMessage = '';
  internshipState.reviewOpinion = '';
  internshipState.overview = emptyInternshipOverview();
  internshipState.options = emptyInternshipOptions();
  baseOptions.value = emptyInternshipOptions();
  internshipState.arrangementForm = emptyArrangementForm();
  internshipState.planForm = emptyPlanForm();
  internshipState.scoreForm = emptyScoreForm();
  internshipState.courseScoreForm = emptyCourseScoreForm();
  internshipState.baseFlowForm = emptyBaseFlowForm();
  Object.keys(internshipState.filters).forEach((key) => {
    internshipState.filters[key] = emptyInternshipFilters();
  });
  Object.keys(internshipState.lists).forEach((key) => {
    internshipState.lists[key] = emptyPagedList();
  });
}

function applyWallpaperSelection(data) {
  const schoolChanged = data.personal_appearance_revision > localTheme.look.personalRevision.value;
  if (!localTheme.look.setAppearance(data.wallpaper_mode === 'school'
    ? { ...data, default_wallpaper_url: data.wallpaper_url || '' } : data)) return;
  profileState.form.personal_appearance_revision = data.personal_appearance_revision ?? 0;
  profileState.form.wallpaper_mode = data.wallpaper_mode || 'school';
  profileState.form.wallpaper_id = data.wallpaper_id || null;
  profileState.form.wallpaper = data.wallpaper || 'default';
  profileState.form.wallpaper_url = data.wallpaper_url || '';
  cacheWallpaper();
  if (schoolChanged) loadLoginPageSettings();
}

function onMobileVerified({ user }) {
  profileState.form.mobile = user.mobile;
  profileState.form.mobile_verified = user.mobile_verified;
  loadSwitchableAccounts();
}

function applyProfileData(data) {
  profileState.form.name = data.user?.name || '';
  profileState.form.avatar = data.user?.avatar || '';
  profileState.form.mobile = data.user?.mobile || '';
  profileState.form.mobile_verified = data.user?.mobile_verified === true;
  profileState.form.email = data.user?.email || '';
  applyWallpaperSelection(data.desktop || {});
  profileState.form.notify.system = data.notify?.system !== false;
  profileState.form.notify.wechat = data.notify?.wechat !== false;
  profileState.form.notify.email = Boolean(data.notify?.email);
  profileState.form.notify.sms = Boolean(data.notify?.sms);
  profileState.form.wechat_quiet = {
    start: data.wechat_quiet?.start || '00:00',
    end: data.wechat_quiet?.end || '24:00',
  };
}

function applyLoginPageData(data) {
  const payload = data?.data && typeof data.data === 'object' ? data.data : data || {};
  if (!localTheme.look.setSchool(payload)) return;
  loginPageState.school_name = payload.school_name || '成都锦城学院';
  loginPageState.school_logo_url = payload.school_logo_url || '';
  loginPageState.login_background_url = payload.login_background_url || payload.url || '';
  loginPageState.default_login_method = payload.default_login_method === 'password' ? 'password' : 'wechat';
}

async function loadLoginPageSettings() {
  if (loginPageState.loading) return;
  loginPageState.loading = true;
  loginPageState.message = '';
  try {
    applyLoginPageData(await fetchLoginPageSettings());
  } catch (error) {
    loginPageState.message = error.message;
  } finally {
    loginPageState.loading = false;
  }
}

async function loadIamOptions() {
  try {
    const options = await request('/auth/iam/options', { refreshOnUnauthorized: false });
    Object.assign(iamOptions, options);
    if (options.available) {
      try { if (sessionStorage.getItem(`practical:iam-login:${new URL(publicSchoolOrigin).origin}:WEB`)) loginMethod.value = 'iam'; } catch {}
    } else if (loginMethod.value === 'iam') {
      loginMethod.value = 'wechat';
      loginState.message = '当前学校尚未启用统一身份认证，请使用其他登录方式。';
    }
  } catch {
    iamOptions.available = false;
    if (loginMethod.value === 'iam') { loginMethod.value = 'wechat'; loginState.message = '读取学校认证入口失败，请重试或使用其他登录方式。'; }
  }
}

async function openIamLogin() {
  loginMethod.value = 'iam';
  await nextTick();
  iamLogin.value?.start();
}

let profileReadVersion = 0;
function resetProfileState() {
  profileReadVersion++;
  profileState.loading = false;
  Object.assign(profileState.form, emptyProfile());
  profileState.message = '';
  profileState.saved = false;
}

async function loadProfile() {
  if (!isLoggedIn.value || wechatBlocked.value) {
    return;
  }

  profileState.loading = true;
  profileState.message = '';
  profileState.saved = false;
  const source = workspaceContextKey.value;
  const version = ++profileReadVersion;
  try {
    const data = await fetchProfileSettings();
    if (source === workspaceContextKey.value && version === profileReadVersion) applyProfileData(data);
  } catch (error) {
    if (source === workspaceContextKey.value && version === profileReadVersion) profileState.message = error.message;
  } finally {
    if (version === profileReadVersion) profileState.loading = false;
  }
}

async function saveProfile() {
  if (!isLoggedIn.value) {
    return;
  }

  profileState.loading = true;
  profileState.message = '';
  profileState.saved = false;
  try {
    await persistProfileSettings('已保存');
  } catch (error) {
    profileState.message = error.message;
  } finally {
    profileState.loading = false;
  }
}

function guardProfileAssetClick(event) {
  if (profileState.loading) {
    event.preventDefault();
  }
}

async function handleAvatarSelected(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || !isLoggedIn.value) {
    return;
  }

  profileState.loading = true;
  profileState.message = '';
  profileState.saved = false;
  try {
    const data = await uploadProfileAsset('avatar', file);
    profileState.form.avatar = data.url || '';
    await persistProfileSettings('头像已更新');
  } catch (error) {
    profileState.message = error.message;
  } finally {
    profileState.loading = false;
  }
}

async function persistProfileSettings(message) {
  const data = await saveProfileSettings({
    name: profileState.form.name,
    avatar: profileState.form.avatar,
    mobile: profileState.form.mobile,
    email: profileState.form.email,
    notify: { ...profileState.form.notify },
    wechat_quiet: { ...profileState.form.wechat_quiet },
  });
  applyProfileData(data);
  permissionState.context.user_name = data.user?.name || permissionState.context.user_name;
  profileState.message = message;
  profileState.saved = true;
}

function safeCssUrl(value) {
  return String(value || '').replace(/["\\\n\r]/g, '');
}

async function loadProxy() {
  if (wechatProxy.loading || wechatProxy.syncing || wechatProxy.checking || !isLoggedIn.value || !hasPermission('wechat:proxy')) {
    return;
  }

  const scope = workspaceContextKey.value;
  wechatProxy.loading = true;
  wechatProxy.message = '';
  try {
    const data = await fetchWechatConfig();
    if (scope !== workspaceContextKey.value) return;
    applyWechatConfig(data);
    wechatProxy.loadedFor = scope;
  } catch (error) {
    if (scope === workspaceContextKey.value) wechatProxy.message = error.message;
  } finally {
    if (scope === workspaceContextKey.value) wechatProxy.loading = false;
  }
}

function applyWechatConfig(data) {
  wechatProxy.app_id = data.app_id || '';
  wechatProxy.corp_id = data.corp_id || '';
  wechatProxy.agent_id = data.agent_id || '';
  for (const { key } of wechatCredentials) {
    wechatProxy[key] = '';
    wechatProxy[key + '_configured'] = Boolean(data[key + '_configured'] || data[key]);
    wechatProxy['clear_' + key] = false;
  }
  wechatProxy.proxy_url = data.proxy_url || '';
  wechatProxy.proxy_enabled = Boolean(data.proxy_enabled);
  wechatProxy.allow_unbound_login = data.allow_unbound_login === true;
  wechatProxy.auto_bind_by_number = data.auto_bind_by_number === true;
  wechatProxy.menu = normalizeWechatMenu(data.menu || []);
  savedWechatConfig = data.partial_save ? wechatConfigPayload() : null;
  wechatProxy.checkResult = null;
  wechatProxy.selectedMenuIndex = wechatProxy.menu.length ? 0 : -1;
  wechatProxy.selectedSubMenuIndex = -1;
}

function normalizeWechatMenu(items) {
  return items.slice(0, 3).map(item => ({
    name: item.name || '',
    type: item.type || 'view',
    url: item.url || '',
    key: item.key || '',
    appid: item.appid || '',
    pagepath: item.pagepath || '',
    children: Array.isArray(item.children) ? item.children.slice(0, 5).map(child => ({
      name: child.name || '',
      type: child.type || 'view',
      url: child.url || '',
      key: child.key || '',
      appid: child.appid || '',
      pagepath: child.pagepath || '',
    })) : [],
  }));
}

function wechatMenuPayload(items) {
  return items.map((item) => {
    const payload = {
      name: item.name,
      type: item.type,
    };
    if (item.children?.length) {
      payload.children = wechatMenuPayload(item.children);
      delete payload.type;
      return payload;
    }
    if (item.type === 'click') {
      payload.key = item.key;
    } else if (item.type === 'miniprogram') {
      payload.appid = item.appid;
      payload.pagepath = item.pagepath;
    } else {
      payload.url = item.url;
    }
    return payload;
  });
}

function validateWechatMenus(items, allowChildren = true) {
  if (items.length > (allowChildren ? 3 : 5)) {
    return allowChildren ? '企业微信一级菜单最多 3 个' : '企业微信子菜单最多 5 个';
  }

  for (const item of items) {
    const name = String(item.name || '').trim();
    if (!name) {
      return '企业微信菜单名称不能为空';
    }
    const maxNameBytes = allowChildren ? 16 : 40;
    if (new TextEncoder().encode(name).length > maxNameBytes) {
      return `企业微信菜单名称不能超过 ${maxNameBytes} 字节`;
    }
    if (item.children?.length) {
      if (!allowChildren) {
        return '企业微信菜单只支持两级';
      }
      const childError = validateWechatMenus(item.children, false);
      if (childError) {
        return childError;
      }
      continue;
    }
    if (item.type === 'click' && !String(item.key || '').trim()) {
      return '点击菜单 Key 不能为空';
    }
    if (item.type === 'click' && new TextEncoder().encode(String(item.key || '').trim()).length > 128) {
      return '点击菜单 Key 不能超过 128 字节';
    }
    if (item.type === 'view' && !String(item.url || '').trim()) {
      return '跳转菜单 URL 不能为空';
    }
    if (item.type === 'view' && new TextEncoder().encode(String(item.url || '').trim()).length > 1024) {
      return '跳转菜单 URL 不能超过 1024 字节';
    }
    if (item.type === 'miniprogram' && (!String(item.appid || '').trim() || !String(item.pagepath || '').trim())) {
      return '小程序菜单 AppID 和路径不能为空';
    }
  }

  return '';
}

function selectWechatMenu(index, subIndex = -1) {
  wechatProxy.selectedMenuIndex = index;
  wechatProxy.selectedSubMenuIndex = subIndex;
}

function emptyWechatMenu() {
  return {
    name: '',
    type: 'view',
    url: '',
    key: '',
    appid: '',
    pagepath: '',
    children: [],
  };
}

function addWechatMenu(parentIndex = null) {
  if (parentIndex === null || parentIndex === undefined || parentIndex < 0) {
    if (wechatProxy.menu.length >= 3) {
      return;
    }
    wechatProxy.menu.push(emptyWechatMenu());
    selectWechatMenu(wechatProxy.menu.length - 1);
    return;
  }

  const parent = wechatProxy.menu[parentIndex];
  if (!parent || (parent.children || []).length >= 5) {
    return;
  }
  parent.children = parent.children || [];
  parent.children.push(emptyWechatMenu());
  selectWechatMenu(parentIndex, parent.children.length - 1);
}

function removeSelectedWechatMenu() {
  if (wechatProxy.selectedMenuIndex < 0) {
    return;
  }
  if (wechatProxy.selectedSubMenuIndex >= 0) {
    const children = wechatProxy.menu[wechatProxy.selectedMenuIndex]?.children || [];
    children.splice(wechatProxy.selectedSubMenuIndex, 1);
    wechatProxy.selectedSubMenuIndex = children.length ? Math.min(wechatProxy.selectedSubMenuIndex, children.length - 1) : -1;
    return;
  }
  wechatProxy.menu.splice(wechatProxy.selectedMenuIndex, 1);
  wechatProxy.selectedMenuIndex = wechatProxy.menu.length ? Math.min(wechatProxy.selectedMenuIndex, wechatProxy.menu.length - 1) : -1;
  wechatProxy.selectedSubMenuIndex = -1;
}

function wechatConfigPayload() {
  return {
    app_id: wechatProxy.app_id,
    corp_id: wechatProxy.corp_id,
    agent_id: wechatProxy.agent_id,
    secret: wechatProxy.secret,
    token: wechatProxy.token,
    encoding_aes_key: wechatProxy.encoding_aes_key,
    clear_secret: wechatProxy.clear_secret,
    clear_token: wechatProxy.clear_token,
    clear_encoding_aes_key: wechatProxy.clear_encoding_aes_key,
    proxy_url: wechatProxy.proxy_url,
    proxy_enabled: wechatProxy.proxy_enabled,
    allow_unbound_login: wechatProxy.allow_unbound_login,
    auto_bind_by_number: wechatProxy.auto_bind_by_number,
    menu: wechatMenuPayload(wechatProxy.menu),
  };
}

function wechatConfigChanges() {
  const payload = wechatConfigPayload();
  if (!savedWechatConfig) return payload;
  const corpChanged = payload.corp_id !== savedWechatConfig.corp_id;
  for (const key of Object.keys(payload)) {
    if (key === 'auto_bind_by_number' && corpChanged) continue;
    if (key === 'menu' ? JSON.stringify(payload.menu) === JSON.stringify(savedWechatConfig.menu) : payload[key] === savedWechatConfig[key]) {
      delete payload[key];
    }
  }
  return payload;
}

async function saveProxy() {
  if (!wechatConfigReady.value || wechatProxy.loading || wechatProxy.syncing || wechatProxy.checking || !hasPermission('wechat:proxy:save')) {
    return;
  }
  const changes = wechatConfigChanges();
  if (!Object.keys(changes).length) {
    wechatProxy.message = '配置未修改';
    return;
  }
  const menuError = changes.menu && validateWechatMenus(wechatProxy.menu);
  if (menuError) {
    wechatProxy.message = menuError;
    return;
  }

  const scope = workspaceContextKey.value;
  wechatProxy.loading = true;
  wechatProxy.message = '';
  try {
    const data = await saveWechatConfig(changes);
    if (scope !== workspaceContextKey.value) return;
    applyWechatConfig(data);
    wechatProxy.message = '已保存';
  } catch (error) {
    if (scope === workspaceContextKey.value) wechatProxy.message = error.message;
  } finally {
    if (scope === workspaceContextKey.value) wechatProxy.loading = false;
  }
}

async function syncProxyMenu() {
  if (!wechatConfigReady.value || wechatProxy.loading || wechatProxy.syncing || wechatProxy.checking || !hasPermission('wechat:proxy:save')) {
    return;
  }
  const menuError = wechatProxy.menu.length ? validateWechatMenus(wechatProxy.menu) : '请至少配置一个一级菜单';
  if (menuError) {
    wechatProxy.message = menuError;
    return;
  }

  wechatProxy.syncing = true;
  wechatProxy.message = '';
  let saved = false;
  try {
    const data = await saveWechatConfig({ ...wechatConfigChanges(), menu: wechatMenuPayload(wechatProxy.menu) });
    saved = true;
    applyWechatConfig(data);
    const result = await syncWechatMenu();
    wechatProxy.message = `菜单已同步至企业微信（AgentId ${result.agent_id}），同步时间 ${result.synced_at}。可重新进入应用查看。`;
  } catch (error) {
    wechatProxy.message = saved ? `配置已保存，但菜单同步失败：${error.message}` : `配置保存失败：${error.message}`;
  } finally {
    wechatProxy.syncing = false;
  }
}

async function checkProxyConfig() {
  if (!wechatConfigReady.value || wechatProxy.loading || wechatProxy.syncing || wechatProxy.checking || !hasPermission('wechat:proxy:test')) {
    return;
  }
  wechatProxy.checking = true;
  wechatProxy.message = '';
  wechatProxy.checkResult = null;
  try {
    wechatProxy.checkResult = await checkWechatConfig({
      corp_id: wechatProxy.corp_id,
      agent_id: wechatProxy.agent_id,
      secret: wechatProxy.secret,
      clear_secret: wechatProxy.clear_secret,
      proxy_url: wechatProxy.proxy_url,
      proxy_enabled: wechatProxy.proxy_enabled,
    });
    wechatProxy.message = '企业微信配置检测成功';
  } catch (error) {
    wechatProxy.message = error.message;
  } finally {
    wechatProxy.checking = false;
  }
}

async function loadWindowPanel(win) {
  const { panel, module } = win;
  const current = () => openWindows.includes(win) && !win.minimized && win.panel === panel && isLoggedIn.value && !wechatBlocked.value;
  if (isUserManageWindow(win)) {
    return Promise.all([loadUserAccounts(), loadUserFilterRoles()]);
  }
  if (isArchiveManageWindow(win)) {
    const type = archiveTypeForWindow(win);
    const list = loadArchiveItems(type);
    return archiveUsesOrganizationOptions(type) ? Promise.all([list, loadAdminFoundation()]) : list;
  }
  if (module.id === 'config' && ['menuManage', 'roleMenus', 'organizationScope'].includes(panel)) {
    await loadAdminFoundation();
    if (!current()) return;
    if (panel === 'roleMenus') return loadRolePermissions();
    if (panel === 'organizationScope') return loadOrganizationScopeConfig();
    return;
  }
  if (module.id === 'dataManage' || (module.id === 'config' && panel === 'dataManage')) return loadDataEnvironment();
  if (module.id === 'config' && panel === 'operationGuides') return loadGuideAdminItems();
  if (module.id === 'config' && panel === 'wechatProxy' && wechatProxy.loadedFor !== workspaceContextKey.value) return loadProxy();
  if (module.id === 'file' && panel === 'fileManage') return loadFiles(fileState.pagination.page);
  if (module.id === 'message') return loadMessages();
  if (module.id === 'log') return loadLogs(logState.pagination.page);
  if (module.id === 'stat') {
    const report = visibleStatReports.value.find(item => item.key === panel)?.key || visibleStatReports.value[0]?.key;
    if (!report) return;
    if (permissionState.context.module_access && isPracticeScoreSheetReport() !== (report === 'practice_score_sheet')) {
      statState.filters = createStatState().filters;
    }
    const page = report === statState.report ? statState.pagination.page : 1;
    statState.report = report;
    return loadStats(page);
  }
  if (['internship', 'companyManage'].includes(module.id)) return loadInternshipPanel(panel);
  if (isPracticeModule(module.id)) return loadPracticePanel(module.id, panel);
}

watch(() => openWindows.filter(win => !win.minimized).map(win => JSON.stringify([win.id, win.module.id, win.panel])), (keys, previous = []) => {
  if (!isLoggedIn.value || wechatBlocked.value) return;
  const loaded = new Set(previous);
  keys.filter(key => !loaded.has(key)).forEach(key => {
    const [id] = JSON.parse(key);
    const win = openWindows.find(item => item.id === id);
    if (win) loadWindowPanel(win);
  });
});

watch(() => practiceState.practice.module_type, () => {
  if (workspaceFrozen.value || !openWindows.some(win => !win.minimized && isPracticeModule(win.module.id) && win.panel === 'overview')) return;
  practiceState.practice.overview = emptyPracticeOverview();
  loadPracticePanel('practice', 'overview');
});

watch(() => [workspaceContextKey.value, wechatBlocked.value], ([, blocked]) => {
  desktopShortcutsVersion++;
  desktopRevision = '';
  desktopLoadedAt = 0;
  desktopLauncher.reset();
  desktopLauncherState.loading = false;
  resetFavoriteState();
  const accountId = permissionState.context.account_id;
  if (workspaceFrozen.value) return;
  if (accountId && !blocked) {
    if (startupState.loading) return;
    loadMessageSummary();
    if (hasPermission('config:user')) loadSwitchableAccounts();
    loadDesktopShortcuts();
  } else {
    resetMessageState();
    switchAccountState.items = [];
    switchAccountState.roles = [];
    desktopLauncherState.items = [];
    resetFavoriteState();
  }
}, { flush: 'sync' });

watch(allLaunchableModules, () => {
  if (!workspaceFrozen.value && isLoggedIn.value && !wechatBlocked.value) {
    syncOpenWindowModules();
    handleHashNavigation();
  }
});

function handleAuthExpired(event) {
  closeFilePreview();
  loginCaptcha.clear();
  loginForm.password = ''; registerForm.password = '';
  invalidateSessionRequests();
  workspaceSourceEpoch.value++;
  resetAdminState();
  const message = event?.detail?.message || '登录已过期，请重新登录';
  permissionState.context = {};
  permissionState.permissions = [];
  permissionState.menus = [];
  permissionState.dataScope = null;
  permissionState.error = message;
  loginState.message = message;
  loadRegisterOptions();
  loadIamOptions();
  openWindows.splice(0, openWindows.length);
  focusedWindowId.value = null;
  switchAccountState.items = [];
  switchAccountState.roles = [];
  switchAccountState.singleRole = false;
  switchAccountState.message = '';
  desktopLauncherState.items = [];
  desktopLauncherState.message = '';
  resetFavoriteState();
  resetMessageState();
  resetInternshipState();
  window.location.hash = '';
}

function closeDesktopTransient() {
  nativeProfileMenu.value?.close();
  webProfileMenu.value?.close();
  switchAccountState.open = false;
  closeDesktopContextMenu();
  closeDesktopLauncher(false);
  currentExternalItem.value = null;
}

function handleCurrentExternal(event) { currentExternalItem.value = event.detail; }

function openPasswordRecovery() {
  passwordVisible.value = false;
  loginForm.password = '';
  registerForm.password = '';
  passwordRecoveryVisible.value = true;
}

function passwordRecovered(account) {
  passwordRecoveryVisible.value = false;
  handleAuthExpired({ detail: { message: '密码已重置，请重新登录' } });
  loginForm.login_name = account.login_name || '';
  selectLoginMethod('password');
}

async function lockClient() {
  if (!desktopLock.supported || desktopIsLocked.value || workspaceFrozen.value || !isLoggedIn.value) return;
  closeDesktopTransient();
  try { await desktopLock.lockNow(); }
  catch (error) { ElMessage.error(error.message); }
}

watch(() => [desktopLock.locked, desktopLock.initialized], async ([locked, initialized], previous = []) => {
  if (!initialized) return;
  const [wasLocked, wasInitialized] = previous;
  if (locked) {
    if (wasLocked && wasInitialized) return;
    unlockVersion++;
    lockRefreshing.value = false;
    workspaceFrozen.value = true;
    closeFilePreview();
    invalidatePermissionLoad();
    invalidateSessionRequests();
    guideReadVersion++;
    guideAdminVersion++;
    guideState.loading = false;
    guideAdminState.loading = false;
    internshipState.loading = false;
    closeDesktopTransient();
    return;
  }
  if (!wasLocked || !wasInitialized) return;
  const version = ++unlockVersion;
  const identity = JSON.stringify([workspaceIdentityKey.value, permissionState.permissions, permissionState.dataScope, permissionState.context.organization_scopes, permissionState.context.module_access, permissionState.context.module_scopes]);
  lockRefreshing.value = true;
  try {
    await load();
    if (version !== unlockVersion || desktopLock.locked) return;
    if (permissionState.error) throw new Error(permissionState.error);
    if (JSON.stringify([workspaceIdentityKey.value, permissionState.permissions, permissionState.dataScope, permissionState.context.organization_scopes, permissionState.context.module_access, permissionState.context.module_scopes]) !== identity) resetAuthenticatedWorkspace();
    await wechatBinding.refresh();
  } catch (error) {
    if (version === unlockVersion) handleAuthExpired({ detail: { message: error.message || '读取解锁会话失败，请重新登录' } });
  } finally {
    if (version === unlockVersion && !desktopLock.locked) {
      workspaceFrozen.value = false;
      lockRefreshing.value = false;
    }
  }
}, { immediate: true, flush: 'sync' });


async function loadFinalMessageTargets() {
  const version = ++messagePreviewVersion;
  messagePreview.loading = true; messagePreview.error = ''; messagePreview.count = null;
  const form = messageState.sendDialog.form;
  try {
    const result = await request('/message/preview-targets', { method: 'POST', body: JSON.stringify({ send_scope: form.send_scope, role_type: form.role_type, account_ids: form.account_ids, include_sender: form.include_sender }) });
    if (version === messagePreviewVersion) { messagePreview.count = result.target_count; messagePreview.items = result.items || []; }
  } catch (error) { if (version === messagePreviewVersion) messagePreview.error = error.message; }
  finally { if (version === messagePreviewVersion) messagePreview.loading = false; }
}
watch(() => [messageState.sendDialog.visible, messageState.sendDialog.form.send_scope, messageState.sendDialog.form.role_type, messageState.sendDialog.form.include_sender, JSON.stringify(messageState.sendDialog.form.account_ids)], () => { messagePreviewVersion++; messagePreview.count = null; messagePreview.items = []; messagePreview.error = ''; messagePreview.loading = false; });
watch(hasMaximizedWindow, closeDesktopTransient);
watch(dockShouldAutoHide, hidden => {
  nativeDockHovered.value = false;
  closeDesktopTransient();
  if (hidden) {
    keyword.value = '';
    if (document.activeElement?.closest('#desktop-taskbar')) document.activeElement.blur();
  }
});
watch(() => nativeWindowState.fullscreen, () => { nativeDockHovered.value = false; closeDesktopTransient(); });
watch(() => permissionState.context.account_id, closeDesktopTransient);
watch([() => permissionState.context.school_database_id, () => permissionState.context.account_id], () => {
  Object.assign(profileState.form, readWallpaperCache());
}, { flush: 'sync' });
watch([localTheme.look.personalRevision, localTheme.look.personalAllowed, localTheme.look.schoolWallpaper], () => {
  if (!localTheme.look.allowsSelection(profileState.form.personal_appearance_revision)) {
    Object.assign(profileState.form, schoolWallpaperSelection());
  } else if (profileState.form.wallpaper_mode === 'school') {
    profileState.form.wallpaper_url = localTheme.look.schoolWallpaper.value;
  } else return;
  cacheWallpaper();
}, { flush: 'sync' });

let desktopRefreshTimer;
function refreshVisibleDesktop() {
  if (document.hidden) passwordVisible.value = false;
  if (workspaceFrozen.value || document.hidden || startupState.loading || !isLoggedIn.value || wechatBlocked.value) return;
  if (!desktopLauncherState.loading && Date.now() - desktopLoadedAt >= 55000) loadDesktopShortcuts();
  loadFavorites();
}

async function initializeSession() {
  if (startupState.loading && startupState.started) return;
  startupState.started = true; startupState.loading = true; startupState.error = '';
  try {
    if (!pendingSsoResume.value) await consumeUrlPasskey();
    const branding = loadLoginPageSettings();
    await load();
    if (permissionState.error) throw new Error(permissionState.error);
    if (pendingSsoResume.value || !isLoggedIn.value) {
      loadRegisterOptions();
      await Promise.all([branding, loadIamOptions()]);
      if (!nativeLoginMethod && !pendingSsoResume.value && loginMethod.value !== 'iam') loginMethod.value = loginPageState.default_login_method;
      return;
    }
    await wechatBinding.refresh();
    if (wechatBlocked.value) return;
    loadDesktopData();
    await nextTick();
    handleHashNavigation();
  } catch (error) { startupState.error = error.message || '学校连接失败，请重试'; }
  finally { startupState.loading = false; }
}

onMounted(() => {
  if (iamEntryRequested) clearNavigationHash();
  if (isDesktopShell) {
    window.addEventListener('practical-client-show-login', resumeLoginPanel);
    window.addEventListener('focus', refreshLoginUpdate);
    window.addEventListener('online', refreshLoginUpdate);
  }
  window.addEventListener('hashchange', handleHashNavigation);
  window.addEventListener('practical:workflow-inbox-changed', loadPendingReviewCount);
  window.addEventListener('practical-auth-expired', handleAuthExpired);
  window.addEventListener('practical-open-current-link', handleCurrentExternal);
  document.addEventListener('keydown', handleDesktopSearchShortcut);
  document.addEventListener('visibilitychange', refreshVisibleDesktop);
  if (typeof BroadcastChannel !== 'undefined') {
    desktopChanges = new BroadcastChannel('practical:desktop');
    desktopChanges.onmessage = ({ data }) => {
      desktopLoadedAt = 0;
      if (data === 'favorites') resetFavoriteState();
      refreshVisibleDesktop();
    };
  }
  desktopRefreshTimer = setInterval(refreshVisibleDesktop, 60000);
  renderClock(); clockTimer = setInterval(renderClock, 30000);
  if (window.location.hash === '#password-recovery') {
    openPasswordRecovery();
    clearNavigationHash();
  }
  initializeSession();
});

onBeforeUnmount(() => {
  workspaceFrozen.value = true;
  userFilterRolesRequest++;
  userAccountsRequest++;
  userAccountsController?.abort();
  invalidateSessionRequests();
  workspaceSourceEpoch.value++;
  window.removeEventListener('hashchange', handleHashNavigation);
  window.removeEventListener('practical:workflow-inbox-changed', loadPendingReviewCount);
  window.removeEventListener('focus', resumeLoginPanel);
  window.removeEventListener('focus', refreshLoginUpdate);
  window.removeEventListener('online', refreshLoginUpdate);
  window.removeEventListener('practical-client-show-login', resumeLoginPanel);
  unlockVersion++;
  window.removeEventListener('practical-auth-expired', handleAuthExpired);
  window.removeEventListener('practical-open-current-link', handleCurrentExternal);
  document.removeEventListener('keydown', handleDesktopSearchShortcut);
  document.removeEventListener('visibilitychange', refreshVisibleDesktop);
  clearInterval(desktopRefreshTimer);
  desktopChanges?.close();
  desktopShortcutsVersion++;
  favoritesVersion++;
  clearInterval(clockTimer);
});
</script>
