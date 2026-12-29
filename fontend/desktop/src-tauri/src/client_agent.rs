use crate::{
    agent_computer::{self, Frame, Target},
    agent_confirmation::View,
    agent_files, agent_models,
    agent_process::{bounded_line, plugin_configs, probe_mcp, send, spawn_runtime},
    agent_profile_sync, agent_profiles,
    agent_queue::Queue,
    agent_store, agent_workspace,
    business_tools::{self, Tools},
    connection::Connection,
    school_api,
};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    sync::{Arc, Mutex, OnceLock},
    time::Duration,
};
use tauri::{
    webview::{NewWindowResponse, PageLoadEvent},
    AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use tokio::io::BufReader;
use tokio_util::sync::CancellationToken;
use zeroize::Zeroize;

const RESULT_LIMIT: usize = 256 * 1024;
const REPLY_LIMIT: usize = 256 * 1024;

#[derive(Default)]
struct OwnerState {
    run: Option<Arc<Run>>,
    view: Option<Arc<View>>,
    tools: Arc<tokio::sync::Mutex<Tools>>,
    scope: Value,
    schedule_recovered: bool,
}

struct Run {
    id: String,
    scope: Value,
    view: Option<Arc<View>>,
    cancel: CancellationToken,
    state: Mutex<Value>,
    options: Value,
    computer: Option<Target>,
    office_files: Vec<agent_files::OfficeFile>,
    file_write: Arc<tokio::sync::Mutex<()>>,
    steering_changed: tokio::sync::Notify,
}

struct ModelConfig(Value);

impl std::ops::Deref for ModelConfig {
    type Target = Value;
    fn deref(&self) -> &Value {
        &self.0
    }
}

impl std::ops::DerefMut for ModelConfig {
    fn deref_mut(&mut self) -> &mut Value {
        &mut self.0
    }
}

impl Drop for ModelConfig {
    fn drop(&mut self) {
        wipe_key(&mut self.0);
    }
}

fn owners() -> &'static Mutex<HashMap<String, OwnerState>> {
    static OWNERS: OnceLock<Mutex<HashMap<String, OwnerState>>> = OnceLock::new();
    OWNERS.get_or_init(|| Mutex::new(HashMap::new()))
}

pub fn cancel_owner(owner: &str) {
    if let Ok(mut owners) = owners().lock() {
        if let Some(state) = owners.remove(owner) {
            if let Some(view) = state.view {
                view.closed.cancel();
            }
            if let Some(run) = state.run {
                run.cancel.cancel();
            }
        }
    }
}

pub fn lock_owner(app: &AppHandle, owner: &str) {
    close_view(owner);
    if let Some(run) = running(owner) {
        run.cancel.cancel();
    }
    let label = crate::windows::school_window_label("agent", owner, "main");
    if let Some(window) = app.get_webview_window(&label) {
        let _ = window.destroy();
    }
}

pub(crate) fn view(owner: &str, window: &WebviewWindow) -> Result<Arc<View>, String> {
    let mut owners = owners().lock().map_err(|_| "Agent 状态不可用")?;
    Ok(owners
        .entry(owner.to_owned())
        .or_default()
        .view
        .get_or_insert_with(|| Arc::new(View::new(window.clone())))
        .clone())
}

fn close_view(owner: &str) {
    if let Ok(mut owners) = owners().lock() {
        if let Some(view) = owners.get_mut(owner).and_then(|state| state.view.take()) {
            view.closed.cancel();
        }
    }
}

pub(crate) fn bundled_page(url: &url::Url) -> bool {
    let local = url.scheme() == "tauri" && url.host_str() == Some("localhost")
        || matches!(url.scheme(), "http" | "https") && url.host_str() == Some("tauri.localhost");
    local && url.port().is_none() && url.path() == "/agent.html"
}

fn update(run: &Run, values: Value) {
    if let (Ok(mut state), Some(values)) = (run.state.lock(), values.as_object()) {
        for (key, value) in values {
            state[key] = value.clone();
        }
    }
}

fn take_steering(run: &Run, key: &str, closing: bool, accept: bool) -> Result<Vec<Value>, String> {
    let mut state = run.state.lock().map_err(|_| "Agent 状态不可用")?;
    let mut messages = Vec::new();
    let steering = state["steering"].as_array_mut().ok_or("转向消息状态无效")?;
    if accept {
        for item in steering.iter_mut() {
            if item["status"] == "pending" {
                item["status"] = json!("delivering");
                let mut prompt = item["prompt"].clone();
                agent_models::redact(&mut prompt, key);
                messages.push(json!({"id":item["id"],"text":prompt}));
            }
        }
    }
    if !accept || (closing && !steering.iter().any(|item| item["status"] == "delivering")) {
        state["steer_open"] = json!(false);
    }
    Ok(messages)
}

pub(crate) fn page_session(connection: &Connection) -> Result<String, String> {
    require_account_session(connection)?;
    let context = connection
        .operation_context
        .as_ref()
        .ok_or("学校会话不可用")?;
    Ok(school_api::digest(&format!(
        "{}:{}:{}:{}",
        connection.origin.origin().ascii_serialization(),
        context["school_database_id"],
        context["account_id"],
        context["device_jti"]
    )))
}

pub fn open(app: &AppHandle, connection: &Connection, owner: &str) -> Result<Value, String> {
    let session = page_session(connection)?;
    let label = crate::windows::school_window_label("agent", owner, "main");
    if let Some(window) = app.get_webview_window(&label) {
        if window
            .url()
            .is_ok_and(|url| bundled_page(&url) && url.query() == Some(session.as_str()))
        {
            window.show().map_err(|_| "无法显示 Agent 窗口")?;
            window.unminimize().map_err(|_| "无法恢复 Agent 窗口")?;
            window.set_focus().ok();
            return Ok(json!({"ok":true}));
        }
        window
            .destroy()
            .map_err(|_| "无法关闭原账号的 Agent 窗口")?;
    }
    let page_owner = owner.to_owned();
    let window_owner = owner.to_owned();
    let context = json!({"serverOrigin":connection.origin.origin().ascii_serialization(),"windowLabel":label,"platform":std::env::consts::OS});
    let page = WebviewUrl::App(format!("agent.html?{session}").into());
    let window = WebviewWindowBuilder::new(app, &label, page)
            .title("客户端 Agent - 实践系统")
            .devtools(false)
            .inner_size(1360.0, 900.0)
            .min_inner_size(880.0, 580.0)
            .resizable(true)
            .disable_drag_drop_handler()
            .center()
            .initialization_script(format!("Object.defineProperty(window,'__PRACTICAL_DESKTOP__',{{value:Object.freeze({context})}})"))
            .on_navigation(move |url| bundled_page(url) && url.query() == Some(session.as_str()))
            .on_new_window(|_, _| NewWindowResponse::Deny)
            .on_page_load(move |webview, page| {
                match page.event() {
                    PageLoadEvent::Started => close_view(&page_owner),
                    PageLoadEvent::Finished => crate::windows::request_agent_appearance(webview.app_handle()),
                }
            })
            .build().map_err(|_| "无法创建 Agent 窗口")?;
    crate::input_activity::install(&window);
    window.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed) {
            close_view(&window_owner);
        }
    });
    crate::windows::finish_window_frame(&window).map_err(|_| "无法设置 Agent 窗口外观")?;
    Ok(json!({"ok":true}))
}

fn snapshot(data: &Value) -> Result<Value, String> {
    let workspace = agent_workspace::view(data);
    let active = agent_workspace::active(&workspace)?;
    let mut value =
        json!({"workspace":workspace,"history":active["history"],"conversation_id":active["id"]});
    if let Some(message) = data["migration_notice"].as_str() {
        value["memory_error"] = json!(message);
    }
    Ok(value)
}

fn running(owner: &str) -> Option<Arc<Run>> {
    owners()
        .lock()
        .ok()?
        .get(owner)?
        .run
        .as_ref()
        .filter(|run| {
            run.state
                .lock()
                .is_ok_and(|state| state["status"] == "running")
        })
        .cloned()
}

async fn bootstrap(app: &AppHandle, connection: &Connection, owner: &str) -> Result<Value, String> {
    let scope = account_scope(connection)?;
    let cloud = tokio::time::timeout(
        Duration::from_secs(6),
        school_api::read(connection, "api/client-agent/bootstrap"),
    )
    .await
    .unwrap_or_else(|_| Err("学校配置读取超时".into()));
    let mut value = match cloud {
        Ok(value) => {
            check_scope(connection, &value["scope"])?;
            value
        }
        Err(message) => {
            json!({"scope":scope,"cloud_error":format!("云端配置暂不可用：{message}。本机模型仍可保存和使用。")})
        }
    };
    value["profiles"] = match agent_profiles::Store::open(app, &scope) {
        Ok(store) => store.snapshots(),
        Err(message) if message == agent_store::LEGACY_KEY_REQUIRED => {
            value["legacy_storage_pending"] = json!(true);
            value["memory_error"] = json!(message);
            Value::Null
        }
        Err(message) => return Err(message),
    };
    value["personal"] = json!({});
    value["queued_turns"] = json!(Queue::list(app, &scope)?);
    value["busy"] = json!(false);
    let active_run = running(owner).filter(|run| run.scope == value["scope"]);
    if let Some(run) = active_run {
        let state = run.visible_state()?;
        for field in ["workspace", "history", "conversation_id"] {
            value[field] = state[field].clone();
        }
        value["busy"] = json!(true);
        value["run_id"] = json!(run.id);
        value["run"] = state;
    } else {
        match agent_store::acquire(app, &value["scope"]).and_then(|_guard| {
            let previous = agent_store::read_locked(app, &value["scope"])?;
            let data = agent_workspace::normalize(&value["scope"], previous.clone());
            let mut visible = snapshot(&data)?;
            if data != previous {
                if let Err(message) = agent_store::write_locked(app, &value["scope"], &data) {
                    visible["memory_error"] = json!(message);
                }
            }
            Ok(visible)
        }) {
            Ok(workspace) => {
                for field in ["workspace", "history", "conversation_id", "memory_error"] {
                    if let Some(item) = workspace.get(field) {
                        value[field] = item.clone();
                    }
                }
            }
            Err(message) => {
                value["history"] = json!([]);
                value["memory_error"] = json!(message);
            }
        }
    }
    if value["memory_error"] == agent_store::LEGACY_KEY_REQUIRED {
        value["legacy_storage_pending"] = json!(true);
    }
    let tools = {
        let mut state = owners().lock().map_err(|_| "Agent 状态不可用")?;
        let entry = state.entry(owner.to_owned()).or_default();
        entry.scope = value["scope"].clone();
        entry.tools.clone()
    };
    if value["busy"] == true {
        value["tool_connection"] = value["run"]["tool_connection"].clone();
    } else if let Ok(mut state) = tools.try_lock() {
        state.bind(&scope, connection);
        state.connection["can_manage_cli"] = json!(business_tools::can_manage_cli(connection));
        state.apply_policy(&value["tool_policy"]);
        let enabled = agent_workspace::school_skill_enabled(&value["workspace"]);
        if !enabled && !state.blocked {
            state.connection = json!({"state":"disabled","stage":"capabilities","error":"builtin_disabled","message":"本项目内置 Skill 已停用，请在插件中启用","action":"enable_plugin"});
        } else if enabled {
            if !state.blocked && state.connection["error"] == "builtin_disabled" {
                state.resume(false);
            }
            {
                let client = connection.client.clone();
                if tokio::time::timeout(
                    Duration::from_secs(6),
                    business_tools::connect(connection, &scope, &mut state, &client, false, false),
                )
                .await
                .is_err()
                {
                    state.timeout();
                }
            }
        }
        value["tool_connection"] = state.status();
    } else {
        value["tool_connection"] = json!({"state":"connecting","message":"正在连接当前账号的业务工具","capability_count":0,"action":"none"});
    }
    Ok(value)
}

fn check_scope(connection: &Connection, scope: &Value) -> Result<(), String> {
    require_account_session(connection)?;
    agent_store::scope_key(scope)?;
    let account = connection
        .operation_context
        .as_ref()
        .and_then(|v| v["account_id"].as_u64())
        .unwrap_or(0);
    if scope["origin"].as_str() != Some(connection.origin.origin().ascii_serialization().as_str())
        || scope["account_id"].as_u64() != Some(account)
        || scope["school_id"].as_u64()
            != connection
                .operation_context
                .as_ref()
                .and_then(|value| value["school_database_id"].as_u64())
        || account == 0
    {
        return Err("Agent 配置与当前学校账号不匹配".into());
    }
    Ok(())
}

pub(crate) fn require_account_session(connection: &Connection) -> Result<(), String> {
    let context = connection
        .operation_context
        .as_ref()
        .ok_or("学校登录会话不可用，请重新登录后打开 Agent")?;
    if context["device_jti"].as_str().is_none_or(str::is_empty)
        || context["account_id"].as_u64().unwrap_or(0) == 0
    {
        return Err("学校登录会话已失效，请重新登录当前账号后打开 Agent".into());
    }
    if context["school_database_id"].as_u64().unwrap_or(0) == 0 {
        return Err("学校会话缺少学校范围，请更新服务端后重新读取登录状态".into());
    }
    Ok(())
}

fn account_scope(connection: &Connection) -> Result<Value, String> {
    let context = connection
        .operation_context
        .as_ref()
        .ok_or("本机学校身份不可用")?;
    let scope = json!({"origin":connection.origin.origin().ascii_serialization(),"school_id":context["school_database_id"],"account_id":context["account_id"]});
    check_scope(connection, &scope)?;
    Ok(scope)
}

pub async fn action(
    app: &AppHandle,
    connection: &Connection,
    owner: &str,
    cancel: CancellationToken,
    view: Arc<View>,
    input: &Value,
) -> Result<Value, String> {
    if connection.cancel.is_cancelled() || cancel.is_cancelled() {
        return Err("Agent 学校会话已结束".into());
    }
    require_account_session(connection)?;
    let action = input["action"].as_str().unwrap_or("");
    if matches!(action, "computer-windows" | "computer-permissions") {
        account_scope(connection)?;
        if view.closed.is_cancelled() || running(owner).is_some() {
            return Err("请结束当前运行后再选择窗口。".into());
        }
        let request = action == "computer-permissions";
        return tokio::task::spawn_blocking(move || agent_computer::choices(request))
            .await
            .map_err(|_| "无法读取可用窗口。")?;
    }
    if matches!(action, "transcribe" | "cancel-transcription") {
        let id = input["dictation_id"]
            .as_u64()
            .filter(|id| *id > 0)
            .ok_or("录音编号无效")?;
        let cancelling = action == "cancel-transcription";
        let voice = view.closed.child_token();
        {
            let mut dictation = view.dictation.lock().map_err(|_| "语音状态不可用")?;
            if dictation
                .as_ref()
                .is_some_and(|(active, _)| *active > id || (!cancelling && *active == id))
            {
                return if cancelling {
                    Ok(json!({"ok":true}))
                } else {
                    Err("语音转写已取消".into())
                };
            }
            if let Some((_, previous)) = dictation.replace((id, voice.clone())) {
                previous.cancel();
            }
            if cancelling {
                voice.cancel();
                return Ok(json!({"ok":true}));
            }
        }
        let _finished = voice.clone().drop_guard();
        let scope = account_scope(connection)?;
        let (mime, bytes, extension) = agent_models::audio(input)?;
        let transcription = async {
            match input["mode"].as_str() {
                Some("personal") => {
                    let profile = ModelConfig(agent_profiles::Store::open(app, &scope)?.resolve(
                        input["profile_id"].as_str().ok_or("请选择转写提供方")?,
                        true,
                    )?);
                    if input["revision"] != profile["revision"] {
                        return Err("转写配置已更改，请重新录音".into());
                    }
                    agent_models::transcribe(&profile, mime, bytes, extension).await
                }
                Some("school") => {
                    school_api::client_agent_post(
                        connection,
                        "api/client-agent/transcribe",
                        &json!({
                            "revision":input["revision"],"mime":mime,"audio":input["audio"]
                        }),
                    )
                    .await
                }
                _ => Err("请选择有效的转写通道".into()),
            }
        };
        return tokio::select! { biased;
            _ = cancel.cancelled() => Err("语音转写已取消".into()),
            _ = connection.cancel.cancelled() => Err("学校会话已结束".into()),
            _ = voice.cancelled() => Err("语音转写已取消".into()),
            result = transcription => result,
        };
    }
    if matches!(action, "pending-confirmation" | "decide-confirmation") {
        let scope = account_scope(connection)?;
        if action == "pending-confirmation" {
            return view.pending(&scope);
        }
        view.decide(
            &scope,
            input["id"].as_str().ok_or("确认编号无效")?,
            input["allowed"].as_bool().ok_or("请选择允许本次或拒绝")?,
        )?;
        return Ok(json!({"ok":true}));
    }
    if action == "open-external" {
        crate::external::open(app, input["url"].as_str().ok_or("链接无效")?, "browser")?;
        return Ok(json!({"ok":true}));
    }
    if action == "copy-reply" {
        let text = input["text"]
            .as_str()
            .filter(|value| !value.is_empty() && value.len() <= REPLY_LIMIT)
            .ok_or("没有可复制的回复")?;
        app.clipboard()
            .write_text(text)
            .map_err(|_| "无法复制回复，请选中正文手动复制")?;
        return Ok(json!({"ok":true}));
    }
    if action == "remove-queued" {
        let scope = account_scope(connection)?;
        let mut queue = Queue::open(app, &scope)?;
        let position = queue.position(&input["conversation_id"], &input["id"])?;
        if let Some(run) = running(owner).filter(|run| run.scope == scope) {
            let state = run.state.lock().map_err(|_| "Agent 状态不可用")?;
            if state["steering"]
                .as_array()
                .is_some_and(|items| items.iter().any(|item| item["id"] == input["id"]))
            {
                return Err("这条转向消息已提交给当前运行".into());
            }
        }
        queue.turns.remove(position);
        queue.save(app)?;
        return Ok(json!({"queued_turns":queue.turns}));
    }
    if matches!(action, "poll" | "cancel" | "queue-message" | "steer") {
        let run = owners()
            .lock()
            .map_err(|_| "Agent 状态不可用")?
            .get(owner)
            .and_then(|state| state.run.clone())
            .ok_or("Agent 运行已结束，请重新读取")?;
        if run.id != input["run_id"].as_str().unwrap_or("")
            || run.scope != account_scope(connection)?
        {
            return Err("Agent 运行不属于当前账号".into());
        }
        if matches!(action, "queue-message" | "steer") {
            if input["conversation_id"] != run.options["conversation_id"] {
                return Err("消息不属于当前运行的会话".into());
            }
            let mut queue = Queue::open(app, &run.scope)?;
            if action == "queue-message" {
                let prompt = input["prompt"].as_str().unwrap_or("").trim();
                if prompt.is_empty() || prompt.chars().count() > 12000 {
                    return Err("请输入不超过 12000 字的后续要求".into());
                }
                uuid::Uuid::parse_str(input["id"].as_str().unwrap_or(""))
                    .map_err(|_| "排队消息标识无效")?;
                if !queue.turns.iter().any(|turn| turn["id"] == input["id"]) {
                    let resource_ids: Vec<_> = {
                        let state = run.state.lock().map_err(|_| "Agent 状态不可用")?;
                        selected_resources(
                            &state["workspace"],
                            input.get("resource_ids"),
                            run.read_only(),
                        )?
                        .into_iter()
                        .map(|mut item| item["id"].take())
                        .collect()
                    };
                    let mut entry =
                        json!({"id":input["id"],"prompt":prompt,"resource_ids":resource_ids});
                    for key in [
                        "conversation_id",
                        "mode",
                        "model",
                        "reasoning_effort",
                        "profile_id",
                        "work_mode",
                        "access_mode",
                        "project_root",
                        "context_revision",
                    ] {
                        entry[key] = run.options[key].clone();
                    }
                    if run.options["scheduled"] == true {
                        entry["access_mode"] = json!("read");
                    }
                    queue.turns.push(entry);
                    queue.save(app)?;
                }
            } else {
                let index = queue.position(&input["conversation_id"], &input["id"])?;
                let entry = &queue.turns[index];
                let mut state = run.state.lock().map_err(|_| "Agent 状态不可用")?;
                if state["status"] != "running"
                    || state["steer_open"] != true
                    || run.interaction_ended()
                {
                    return Err("本轮已开始收尾，消息已保留在队列中".into());
                }
                if entry["resource_ids"]
                    .as_array()
                    .is_some_and(|ids| !ids.is_empty())
                    || [
                        "mode",
                        "model",
                        "profile_id",
                        "work_mode",
                        "access_mode",
                        "project_root",
                        "context_revision",
                    ]
                    .iter()
                    .any(|key| entry[key] != run.options[key])
                    || entry["reasoning_effort"].as_str().unwrap_or("")
                        != run.options["reasoning_effort"].as_str().unwrap_or("")
                {
                    return Err("这条消息使用独立的运行配置，请按队列发送".into());
                }
                let steering = state["steering"].as_array_mut().unwrap();
                if !steering.iter().any(|item| item["id"] == entry["id"]) {
                    steering.push(
                        json!({"id":entry["id"],"prompt":entry["prompt"],"status":"pending"}),
                    );
                    run.steering_changed.notify_one();
                }
            }
            return Ok(json!({"queued_turns":queue.turns}));
        }
        if action == "cancel" {
            run.cancel.cancel();
        }
        if action == "poll" && input["model_round"].is_u64() {
            let state = run.state.lock().map_err(|_| "Agent 状态不可用")?;
            if state["status"] == "running" && state["model_round"] == input["model_round"] {
                if input["stream_revision"] == state["stream_revision"] {
                    return Ok(json!({"stream_only":true,"unchanged":true}));
                }
                return Ok(
                    json!({"stream_only":true,"stream_revision":state["stream_revision"],
                    "activity":state["activity"],"text":state["text"],"tool_status":state["tool_status"],
                    "thought_preview":state["thought_preview"],"stream_usage":state["stream_usage"],
                    "generation":state["generation"]}),
                );
            }
        }
        return run.visible_state();
    }
    #[cfg(target_os = "macos")]
    if action == "migrate-legacy-storage" {
        let scope = account_scope(connection)?;
        let handle = app.clone();
        let migration = cancel.child_token();
        let _cancel_on_close = migration.clone().drop_guard();
        let restored = tauri::async_runtime::spawn_blocking(move || {
            {
                let _guard = agent_store::acquire(&handle, &scope)?;
                agent_store::read_with_keys(&handle, &scope, Some(&migration))?;
            }
            agent_profiles::Store::open_with_keys(&handle, &scope, Some(&migration))?;
            Ok::<_, String>(())
        })
        .await
        .map_err(|_| "旧版 Agent 资料迁移未完成")?;
        let mut value = bootstrap(app, connection, owner).await?;
        if let Err(message) = restored {
            value["memory_error"] = json!(message);
        }
        return Ok(value);
    }
    if action == "bootstrap" {
        return bootstrap(app, connection, owner).await;
    }
    if action == "sync" {
        if running(owner).is_some() {
            return Err("请先停止当前运行，再同步模型配置".into());
        }
        let scope = account_scope(connection)?;
        return agent_profile_sync::sync(app, connection, &scope, input, &cancel).await;
    }
    if matches!(action, "save" | "delete-profile") {
        if running(owner).is_some() {
            return Err("请先停止当前运行，再修改模型配置".into());
        }
        let scope = account_scope(connection)?;
        let mut store = agent_profiles::Store::open(app, &scope)?;
        let id = if action == "save" {
            Some(store.save(app, input)?)
        } else {
            store.delete(app, input)?;
            None
        };
        return Ok(json!({"profiles":store.snapshots(),"saved_profile_id":id}));
    }
    if matches!(action, "reconnect" | "restart-business-task") {
        if running(owner).is_some() {
            return Err("请先停止当前运行再处理业务连接".into());
        }
        let scope = account_scope(connection)?;
        let tools = owners()
            .lock()
            .map_err(|_| "Agent 状态不可用")?
            .entry(owner.to_owned())
            .or_default()
            .tools
            .clone();
        let mut state = tools.lock().await;
        state.bind(&scope, connection);
        state.connection["can_manage_cli"] = json!(business_tools::can_manage_cli(connection));
        let fresh_task = action == "restart-business-task";
        if fresh_task && state.blocked {
            return Err("请先通过回执核对已发送操作，再重新连接业务工具".into());
        }
        if fresh_task
            && !["task_expired", "task_budget_exhausted"]
                .contains(&state.connection["state"].as_str().unwrap_or(""))
        {
            return Err("当前业务任务无需新建，请先读取连接状态".into());
        }
        if fresh_task || state.blocked {
            let message = if fresh_task {
                "原业务任务已过期或预算已用尽。请确认继续当前工作并新建业务任务；这不会重放已提交操作。"
            } else {
                "请先在回执或原业务页面核对已发送操作的结果。确认已核对后继续连接；不会自动重发原操作。"
            };
            if !view
                .ask(&scope, None, "继续业务调用", message.into(), &cancel)
                .await?
            {
                return Err("已拒绝继续业务调用".into());
            }
        }
        if !fresh_task
            && ["task_expired", "task_budget_exhausted"]
                .contains(&state.connection["state"].as_str().unwrap_or(""))
        {
            return Ok(json!({"tool_connection":state.status()}));
        }
        state.resume(fresh_task);
        let client = connection.client.clone();
        let result = tokio::time::timeout(
            Duration::from_secs(20),
            business_tools::connect(connection, &scope, &mut state, &client, fresh_task, true),
        )
        .await;
        let ok = matches!(result, Ok(Ok(_)));
        if result.is_err() {
            state.timeout();
        }
        return Ok(json!({"ok":ok,"tool_connection":state.status()}));
    }
    if matches!(action, "open-cli-authorization" | "open-binding") {
        let mut url = connection
            .origin
            .join("pc/index.html")
            .map_err(|_| "学校入口无效")?;
        if action == "open-cli-authorization" {
            let config = school_api::read(connection, "api/client-agent/bootstrap").await?;
            let allowed = config["tool_policy"]["can_manage_cli"]
                .as_bool()
                .unwrap_or_else(|| business_tools::can_manage_cli(connection));
            if !allowed {
                return Err("当前账号不能管理本校 CLI 授权，请联系学校管理员开放对应功能".into());
            }
            url.set_fragment(Some("panel=config:cliAuthorization"));
        } else {
            url.set_fragment(Some("module=profile"));
        }
        if cancel.is_cancelled() || connection.cancel.is_cancelled() {
            return Err("学校会话已结束".into());
        }
        app.opener()
            .open_url(url.as_str(), None::<&str>)
            .map_err(|_| "无法打开学校页面，请从客户端进入对应设置")?;
        return Ok(json!({"ok":true}));
    }
    let scope = account_scope(connection)?;
    if action == "preview-file" {
        let id = input["conversation_id"].as_str().ok_or("请选择会话")?;
        let path = input["path"].as_str().ok_or("请选择已编辑的文件")?;
        let preview_root = |workspace: &Value| -> Result<String, String> {
            let item = agent_workspace::active(workspace)?;
            if item["id"] != id
                || !item["edited_files"]
                    .as_array()
                    .is_some_and(|files| files.iter().any(|file| file["path"] == path))
            {
                return Err("此文件没有当前会话工作区的写入记录".into());
            }
            item["project_root"]
                .as_str()
                .map(str::to_owned)
                .ok_or_else(|| "当前会话尚未绑定工作区".into())
        };
        let root = if let Some(run) = running(owner).filter(|run| run.scope == scope) {
            let state = run.state.lock().map_err(|_| "Agent 状态不可用")?;
            preview_root(&state["workspace"])?
        } else {
            let _guard = agent_store::acquire(app, &scope)?;
            let data = agent_workspace::normalize(&scope, agent_store::read_locked(app, &scope)?);
            preview_root(&agent_workspace::view(&data))?
        };
        let params = input.clone();
        return tokio::task::spawn_blocking(move || agent_files::preview(&root, &params))
            .await
            .map_err(|_| "无法预览工作区文件")?;
    }
    if matches!(action, "pick-folder" | "clear-folder" | "pick-attachments") {
        if running(owner).is_some() {
            return Err("请在当前运行结束后选择工作区或附件".into());
        }
        let handle = app.clone();
        if action == "pick-attachments" {
            let (previews, files) =
                tokio::task::spawn_blocking(move || agent_files::pick_attachments(&handle))
                    .await
                    .map_err(|_| "无法读取所选附件")??;
            if !files.is_empty() {
                let id = input["conversation_id"].as_str().ok_or("请选择会话")?;
                let _guard = agent_store::acquire(app, &scope)?;
                let data =
                    agent_workspace::normalize(&scope, agent_store::read_locked(app, &scope)?);
                if cancel.is_cancelled()
                    || view.closed.is_cancelled()
                    || data["active_conversation_id"] != id
                {
                    return Err("会话已变化，请重新添加附件".into());
                }
                for file in &files {
                    require_office_plugin(&data, &file.name)?;
                }
                let mut all = view.office_files.lock().map_err(|_| "附件状态不可用")?;
                let kept = input["retained_ids"]
                    .as_array()
                    .map(Vec::as_slice)
                    .unwrap_or_default();
                all.entry(id.to_owned()).or_default().add(kept, files)?;
            }
            return Ok(json!({"attachments":previews}));
        }
        let root = if action == "pick-folder" {
            tokio::task::spawn_blocking(move || agent_files::pick_folder(&handle))
                .await
                .map_err(|_| "无法选择工作区目录")??
        } else {
            None
        };
        let _guard = agent_store::acquire(app, &scope)?;
        let mut data = agent_workspace::normalize(&scope, agent_store::read_locked(app, &scope)?);
        if action == "clear-folder" || root.is_some() {
            let id = input["conversation_id"].as_str().ok_or("请选择会话")?;
            if data["active_conversation_id"] != id
                || cancel.is_cancelled()
                || view.closed.is_cancelled()
            {
                return Err("会话已变化，请重新选择目录".into());
            }
            let conversation = agent_workspace::conversation_mut(&mut data, id)?;
            conversation["project_scope"] = scope.clone();
            conversation["project_root"] = json!(root);
            agent_store::write_locked(app, &scope, &data)?;
        }
        return snapshot(&data);
    }
    if action == "model-capabilities" {
        let profile = ModelConfig(
            agent_profiles::Store::open(app, &scope)?
                .resolve(input["profile_id"].as_str().unwrap_or(""), true)?,
        );
        let endpoint = profile["endpoint"].as_str().unwrap_or("");
        let model = input["model"].as_str().unwrap_or("");
        let protocol = if profile["model"] == model {
            profile["reasoning_profile"].as_str().unwrap_or("")
        } else {
            ""
        };
        return Ok(
            json!({"reasoning_levels":agent_models::reasoning_levels(endpoint, model, protocol)}),
        );
    }
    if matches!(action, "models" | "probe") {
        let supplied_key = input["api_key"].as_str().unwrap_or("");
        let mut model = ModelConfig(if supplied_key.is_empty() {
            let mut saved = agent_profiles::Store::open(app, &scope)?
                .resolve(input["profile_id"].as_str().unwrap_or(""), false)?;
            if let Some(endpoint) = input["endpoint"].as_str().filter(|value| !value.is_empty()) {
                if agent_models::endpoint(endpoint)?
                    != agent_models::endpoint(saved["endpoint"].as_str().unwrap_or(""))?
                {
                    wipe_key(&mut saved);
                    return Err("更换接口地址后请重新填写 API Key".into());
                }
            }
            saved
        } else {
            json!({"endpoint":input["endpoint"],"api_key":supplied_key,"model":input["model"]})
        });
        if let Some(name) = input["model"].as_str().filter(|value| !value.is_empty()) {
            model["model"] = json!(name);
        }
        return agent_models::inspect(&model, action, &cancel).await;
    }
    let config = bootstrap(app, connection, owner).await?;
    if matches!(action, "open-operation" | "copy-operation") {
        let id = input["operation_id"].as_str().ok_or("操作编号无效")?;
        uuid::Uuid::parse_str(id).map_err(|_| "操作编号无效")?;
        let operation = config["workspace"]["conversations"]
            .as_array()
            .into_iter()
            .flatten()
            .flat_map(|item| item["operations"].as_array().into_iter().flatten())
            .find(|item| item["operation_id"] == id)
            .ok_or("本机会话中没有此操作")?;
        if operation["origin"] != scope["origin"]
            || operation["school_id"] != scope["school_id"]
            || operation["account_id"] != scope["account_id"]
        {
            return Err("请切换到此操作所属的学校账号后查阅回执".into());
        }
        let mut url = connection
            .origin
            .join("pc/index.html")
            .map_err(|_| "回执地址无效")?;
        url.query_pairs_mut().append_pair("cli_operation", id);
        if cancel.is_cancelled() || connection.cancel.is_cancelled() {
            return Err("学校会话已结束".into());
        }
        if action == "copy-operation" {
            app.clipboard()
                .write_text(url.as_str())
                .map_err(|_| "无法复制回执地址")?;
        } else {
            app.opener()
                .open_url(url.as_str(), None::<&str>)
                .map_err(|_| "无法打开回执，请复制地址到浏览器")?;
        }
        return Ok(json!({"ok":true}));
    }
    if action == "workspace" {
        return Ok(
            json!({"workspace":config["workspace"],"history":config["history"],"conversation_id":config["conversation_id"]}),
        );
    }
    if running(owner).is_some() {
        return Err("请先等待或停止当前运行，再修改本机工作区".into());
    }
    if matches!(
        action,
        "workspace-edit" | "import-skill" | "probe-mcp" | "clear"
    ) {
        let imported = if action == "import-skill" {
            let app = app.clone();
            Some(
                tokio::select! {biased;_=cancel.cancelled()=>return Err("Skill 导入已取消".into()),result=tokio::task::spawn_blocking(move||agent_workspace::import_skill(&app))=>result.map_err(|_|"无法选择 Skill 文件")??},
            )
        } else {
            None
        };
        let guard = agent_store::acquire(app, &scope)?;
        let mut data = agent_workspace::normalize(&scope, agent_store::read_locked(app, &scope)?);
        if action == "probe-mcp" {
            let plugin = data["plugins"]
                .as_array()
                .and_then(|items| {
                    items
                        .iter()
                        .find(|item| item["id"] == input["id"] && item["type"] == "mcp")
                })
                .cloned()
                .ok_or("MCP 插件不存在")?;
            drop(guard);
            approve_plugin(
                &view,
                &scope,
                &plugin,
                "连接 MCP 服务并读取工具列表",
                &cancel,
            )
            .await?;
            return probe_mcp(app, &plugin, &cancel).await;
        }
        let edit_input = if let Some(plugin) = imported {
            json!({"section":"plugins","operation":"save","item":plugin})
        } else {
            input.clone()
        };
        if action == "clear" {
            let id = data["active_conversation_id"].clone();
            if let Some(items) = data["conversations"].as_array_mut() {
                if let Some(item) = items.iter_mut().find(|item| item["id"] == id) {
                    item["history"] = json!([]);
                    item["messages"] = json!([]);
                    item["goal"] = Value::Null;
                    item["goal_file_writes"] = json!([]);
                    item["edited_files"] = json!([]);
                    item["last_usage"] = Value::Null;
                    item["usage_total"] = Value::Null;
                }
            }
        } else {
            let mut candidate = data.clone();
            let result = agent_workspace::edit(&mut candidate, &edit_input)?;
            if edit_input["section"] == "plugins" && edit_input["operation"] == "save" {
                if let Some(plugin) = candidate["plugins"]
                    .as_array()
                    .and_then(|items| items.iter().find(|item| item["id"] == result["id"]))
                    .filter(|item| item["type"] == "mcp" && item["enabled"] == true)
                {
                    approve_plugin(&view, &scope, plugin, "保存并启用 MCP 服务", &cancel).await?;
                }
            }
            data = candidate;
            if edit_input["operation"] == "run" && edit_input["section"] == "tasks" {
                let task = result["item"].clone();
                agent_store::write_locked(app, &scope, &data)?;
                drop(guard);
                return start_task(app, connection, owner, cancel, &task).await;
            }
            if edit_input["operation"] == "run" && edit_input["section"] == "reminders" {
                show_reminder(app, &result["item"]);
                agent_workspace::finish(
                    &mut data,
                    "reminder",
                    result["id"].as_str().unwrap_or(""),
                    "completed",
                    now(),
                )?;
            }
        }
        if cancel.is_cancelled() || connection.cancel.is_cancelled() {
            return Err("学校会话已结束，未保存本机配置".into());
        }
        agent_store::write_locked(app, &scope, &data)?;
        if action == "clear"
            || (edit_input["section"] == "conversations" && edit_input["operation"] == "delete")
        {
            let id = if action == "clear" {
                &data["active_conversation_id"]
            } else {
                &edit_input["id"]
            };
            if let Some(id) = id.as_str() {
                view.office_files
                    .lock()
                    .map_err(|_| "附件状态不可用")?
                    .remove(id);
                let mut queue = Queue::open(app, &scope)?;
                let previous = queue.turns.len();
                queue.turns.retain(|turn| turn["conversation_id"] != id);
                if queue.turns.len() != previous {
                    queue.save(app)?;
                }
            }
        }
        return snapshot(&data);
    }
    if action == "start-queued" {
        let mut queue = Queue::open(app, &scope)?;
        let index = queue.position(&input["conversation_id"], &input["id"])?;
        if config["conversation_id"] != input["conversation_id"] {
            return Err("请先打开这条消息所属的会话".into());
        }
        let mut entry = queue.turns.remove(index);
        let conversation = agent_workspace::active(&config["workspace"])?;
        if entry["project_root"] != conversation["project_root"] {
            return Err("会话工作区已更换，请取回消息并重新发送".into());
        }
        entry["resume_goal"] = json!(
            entry["work_mode"] == "goal"
                && matches!(
                    conversation["goal"]["status"].as_str(),
                    Some("active" | "paused" | "blocked")
                )
        );
        queue.save(app)?;
        return match start_run(app, connection, owner, cancel, Some(view), &entry, config).await {
            Ok(mut result) => {
                result["queued_turns"] = json!(queue.turns);
                Ok(result)
            }
            Err(message) => {
                queue.turns.insert(index, entry);
                queue.save(app)?;
                Err(message)
            }
        };
    }
    if action != "start" {
        return Err("Agent 操作无效".into());
    }
    start_run(app, connection, owner, cancel, Some(view), input, config).await
}

fn require_office_plugin(data: &Value, name: &str) -> Result<(), String> {
    let Some(id) = agent_workspace::office_skill_id(&agent_files::extension(name)) else {
        return Ok(());
    };
    let plugin = data["plugins"]
        .as_array()
        .and_then(|items| items.iter().find(|item| item["id"] == id))
        .ok_or("本条消息缺少读取此格式所需的办公技能，请在输入框中选择后重试")?;
    if plugin["enabled"] == true {
        return Ok(());
    }
    Err(format!(
        "请在插件中启用 {} 后再读取「{name}」",
        plugin["name"].as_str().unwrap_or("办公插件")
    ))
}

fn selected_resources(
    data: &Value,
    requested: Option<&Value>,
    read_only: bool,
) -> Result<Vec<Value>, String> {
    let ids = match requested {
        None | Some(Value::Null) => return Ok(Vec::new()),
        Some(value) => value.as_array().ok_or("技能和插件必须以列表提交")?,
    };
    let plugins = data["plugins"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default();
    let mut selected = Vec::new();
    for resource in ids {
        let id = resource.as_str().ok_or("技能或插件标识无效")?;
        let item = plugins
            .iter()
            .find(|item| {
                item["id"] == id
                    && item["enabled"] == true
                    && matches!(item["type"].as_str(), Some("skill" | "mcp"))
            })
            .ok_or("所选技能或插件已停用或移除，请重新选择")?;
        if read_only && item["type"] == "mcp" {
            return Err("计划模式和仅可查看权限无法调用 MCP 插件".into());
        }
        if selected.iter().any(|item: &Value| item["id"] == id) {
            return Err("请移除重复选择的技能或插件".into());
        }
        selected.push(json!({"id":id, "type":item["type"], "name":item["name"]}));
    }
    Ok(selected)
}

fn turn_resources(
    data: &Value,
    selected: &[Value],
    attachments: &[Value],
) -> Result<Value, String> {
    let mut included: HashSet<_> = selected
        .iter()
        .filter_map(|item| item["id"].as_str())
        .collect();
    for file in attachments {
        let name = file["name"].as_str().unwrap_or("");
        require_office_plugin(data, name)?;
        if let Some(id) = agent_workspace::office_skill_id(&agent_files::extension(name)) {
            included.insert(id);
        }
    }
    let available: Vec<_> = data["plugins"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|item| {
            selected.is_empty() || item["id"].as_str().is_some_and(|id| included.contains(id))
        })
        .collect();
    Ok(json!({"plugins":available, "memories":data["memories"], "selected_resources":selected}))
}

async fn start_run(
    app: &AppHandle,
    connection: &Connection,
    owner: &str,
    cancel: CancellationToken,
    view: Option<Arc<View>>,
    input: &Value,
    config: Value,
) -> Result<Value, String> {
    let scope = config["scope"].clone();
    let mode = input["mode"].as_str().unwrap_or("");
    if !matches!(mode, "personal" | "school") {
        return Err("请选择模型来源".into());
    }
    let profile_id = input["profile_id"].as_str().unwrap_or("");
    let selected = if mode == "personal" {
        config["profiles"]
            .as_array()
            .and_then(|items| {
                if profile_id.is_empty() {
                    items.first()
                } else {
                    items.iter().find(|item| item["id"] == profile_id)
                }
            })
            .unwrap_or(&config["personal"])
    } else {
        &config["school"]
    };
    if selected["enabled"] != true {
        return Err("所选模型尚未启用，请检查配置".into());
    }
    if mode == "personal" && !profile_id.is_empty() && selected["id"] != profile_id {
        return Err("所选个人模型配置不存在".into());
    }
    let model = input["model"]
        .as_str()
        .filter(|name| !name.is_empty())
        .or_else(|| selected["model"].as_str())
        .unwrap_or("");
    if model.is_empty() || model.len() > 160 || model.chars().any(char::is_control) {
        return Err("请选择有效模型".into());
    }
    if mode == "school" && selected["model"] != model {
        return Err("学校统一模型由管理员配置".into());
    }
    let work_mode = input["work_mode"].as_str().unwrap_or("chat");
    if !matches!(work_mode, "chat" | "plan" | "goal") {
        return Err("请选择有效的 Agent 模式".into());
    }
    let access_mode = match input.get("access_mode") {
        None => "confirm",
        Some(Value::String(mode)) if matches!(mode.as_str(), "read" | "confirm" | "full") => {
            mode.as_str()
        }
        _ => return Err("请选择有效的运行权限".into()),
    };
    agent_files::validate_attachments(&input["attachments"])?;
    let attachments = input["attachments"].as_array().cloned().unwrap_or_default();
    let computer = if let Some(target) = input.get("computer_window") {
        if view.is_none()
            || input["action"] != "start"
            || input["scheduled"] == true
            || work_mode != "chat"
            || access_mode == "read"
            || !attachments.is_empty()
            || input["resource_ids"]
                .as_array()
                .is_some_and(|resources| !resources.is_empty())
        {
            return Err(
                "电脑操作仅用于当前对话，不能与附件、技能、插件或排队任务同时使用。".into(),
            );
        }
        Some(serde_json::from_value::<Target>(target.clone()).map_err(|_| "请选择有效的窗口。")?)
    } else {
        None
    };
    let resume = input["resume_goal"] == true && work_mode == "goal";
    let prompt = match input["prompt"].as_str().unwrap_or("").trim() {
        "" if resume => "继续当前目标，核对已完成步骤后推进剩余事项。",
        "" if !attachments.is_empty() => "请分析所附文件。",
        value => value,
    };
    if prompt.is_empty() || prompt.chars().count() > 12000 {
        return Err("请输入不超过 12000 字的问题".into());
    }
    let mut model_config = ModelConfig(if mode == "personal" {
        agent_profiles::Store::open(app, &scope)?.resolve(profile_id, true)?
    } else {
        selected.clone()
    });
    if mode == "personal" && model_config["model"] != model {
        model_config["reasoning_profile"] = json!("");
    }
    model_config["model"] = json!(model);
    if mode == "personal" {
        model_config["endpoint"] = json!(agent_models::endpoint(
            model_config["endpoint"].as_str().unwrap_or("")
        )?
        .as_str());
    }
    let effort = input["reasoning_effort"].as_str().unwrap_or("");
    if !effort.is_empty() {
        let allowed = if mode == "personal" {
            agent_models::reasoning_levels(
                model_config["endpoint"].as_str().unwrap_or(""),
                model,
                model_config["reasoning_profile"].as_str().unwrap_or(""),
            )
            .contains(&effort)
        } else {
            model_config["reasoning_levels"]
                .as_array()
                .is_some_and(|levels| levels.iter().any(|level| level == effort))
        };
        if !allowed {
            return Err("所选模型不支持此思考等级".into());
        }
    }
    let actual_profile = model_config["profile_id"].as_str().unwrap_or(profile_id);
    let revision = if mode == "personal" {
        agent_profiles::context_revision(&model_config)
    } else {
        model_config["revision"].as_str().unwrap_or("")
    };
    if input
        .get("context_revision")
        .is_some_and(|queued| queued != revision)
    {
        return Err("排队期间模型配置已更换，请取回消息后重新发送".into());
    }
    let mut user_input = json!({"role":"pending_user","prompt":prompt,"attachments":attachments,"timestamp":now()*1000});
    if let Some(key) = model_config["api_key"]
        .as_str()
        .filter(|key| !key.is_empty())
    {
        agent_models::redact(&mut user_input["prompt"], key);
        for file in user_input["attachments"]
            .as_array_mut()
            .into_iter()
            .flatten()
        {
            agent_models::redact(&mut file["name"], key);
            if let Some(text) = file.get_mut("text") {
                agent_models::redact(text, key);
            }
        }
    }
    let filenames: Vec<_> = user_input["attachments"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|file| file["name"].as_str())
        .collect();
    let guard = agent_store::acquire(app, &scope)?;
    let mut stored = agent_workspace::normalize(&scope, agent_store::read_locked(app, &scope)?);
    let read_only = access_mode == "read" || work_mode == "plan" || input["scheduled"] == true;
    let chosen = selected_resources(&stored, input.get("resource_ids"), read_only)?;
    let resources = turn_resources(&stored, &chosen, &attachments)?;
    let mut display_input = json!({"role":"user","text":user_input["prompt"],"attachments":filenames,"resources":resources["selected_resources"],"work_mode":work_mode});
    if computer.is_some() {
        display_input["computer"] = json!(true);
    }
    if let Some(id) = input["conversation_id"]
        .as_str()
        .filter(|id| !id.is_empty())
    {
        agent_workspace::edit(
            &mut stored,
            &json!({"section":"conversations","operation":"select","id":id}),
        )?;
    }
    let conversation_id = agent_workspace::active(&stored)?["id"]
        .as_str()
        .ok_or("会话标识无效")?
        .to_owned();
    let item = agent_workspace::conversation_mut(&mut stored, &conversation_id)?;
    let project_root =
        if item["project_scope"] == scope && view.is_some() && input["scheduled"] != true {
            item["project_root"].clone()
        } else {
            Value::Null
        };
    if resume
        && (item["execution_scope"] != scope
            || !matches!(
                item["goal"]["status"].as_str(),
                Some("active" | "paused" | "blocked")
            ))
    {
        return Err("当前账号在此会话没有可继续的目标".into());
    }
    if item["execution_scope"] != scope {
        item["goal"] = Value::Null;
    }
    let same_channel = item["mode"] == mode
        && item["profile_id"] == actual_profile
        && item["execution_scope"] == scope
        && item["revision"] == revision;
    if !same_channel || item["model"] != model {
        item["goal_file_writes"] = json!([]);
    }
    if !same_channel {
        item["messages"] = json!(item["history"].as_array().into_iter().flatten().filter_map(|entry| {
            let text = entry["text"].as_str()?;
            match entry["role"].as_str()? {
                "user" => Some(json!({"role":"user","content":text,"timestamp":now()*1000})),
                "assistant" if entry["run_status"].is_null() => Some(json!({"role":"assistant","content":[{"type":"text","text":text}],"timestamp":now()*1000})),
                _ => None,
            }
        }).collect::<Vec<_>>());
    } else if item["model"] != model {
        for message in item["messages"].as_array_mut().into_iter().flatten() {
            if let Some(fields) = message.as_object_mut() {
                fields.remove("reasoningContent");
            }
        }
    }
    if same_channel {
        // 旧版中断时仅保存了界面记录。
        if let Some(previous) = item["history"]
            .as_array()
            .and_then(|entries| entries.iter().rev().find(|entry| entry["role"] == "user"))
            .filter(|entry| matches!(entry["run_status"].as_str(), Some("failed" | "cancelled")))
        {
            let last = item["messages"].as_array().and_then(|entries| {
                entries
                    .iter()
                    .rev()
                    .find(|entry| matches!(entry["role"].as_str(), Some("user" | "pending_user")))
            });
            if last.is_none_or(|message| {
                message["content"] != previous["text"]
                    && message["prompt"] != previous["text"]
                    && message["content"][0]["text"] != previous["text"]
            }) {
                let recovered =
                    json!({"role":"user","content":previous["text"],"timestamp":now()*1000});
                item["messages"]
                    .as_array_mut()
                    .ok_or("会话消息格式无效")?
                    .push(recovered);
            }
        }
    }
    if work_mode == "goal" {
        if !resume {
            item["goal_file_writes"] = json!([]);
            item["goal"] =
                json!({"objective":user_input["prompt"],"status":"active","steps":[],"note":""});
        } else {
            item["goal"]["status"] = json!("active");
        }
    }
    item["messages"]
        .as_array_mut()
        .ok_or("会话消息格式无效")?
        .push(user_input.clone());
    let history = item["history"].as_array_mut().ok_or("会话记录格式无效")?;
    history.push(display_input);
    limit_activity_history(history);
    let history = json!(history);
    agent_workspace::update_title(item);
    item["work_mode"] = json!(work_mode);
    item["access_mode"] = json!(access_mode);
    item["revision"] = json!(revision);
    item["execution_scope"] = scope.clone();
    item["mode"] = json!(mode);
    item["profile_id"] = json!(actual_profile);
    item["model"] = json!(model);
    item["reasoning_effort"] = json!(effort);
    let options = json!({"mode":mode,"profile_id":actual_profile,"model":model,"reasoning_effort":effort,"context_revision":revision,"conversation_id":conversation_id,"work_mode":work_mode,"access_mode":access_mode,"read_only":read_only,"project_root":project_root,"user_input":user_input,"scheduled":input["scheduled"]==true,"task_id":input["task_id"]});
    let office_files = if let Some(view) = view.as_ref().filter(|_| input["scheduled"] != true) {
        let mut all = view.office_files.lock().map_err(|_| "附件状态不可用")?;
        all.entry(conversation_id.clone())
            .or_default()
            .for_turn(&attachments)?
            .into_iter()
            .filter(|file| {
                agent_workspace::office_skill_enabled(
                    &resources,
                    &agent_files::extension(&file.name),
                )
            })
            .collect()
    } else {
        Vec::new()
    };
    agent_store::write_locked(app, &scope, &stored)?;
    let initial = snapshot(&stored)?;
    let visible_history = agent_workspace::history_for_scope(&history, &scope);
    let interactive = view.is_some() && input["scheduled"] != true && computer.is_none();
    let run = Arc::new(Run {
        id: uuid::Uuid::new_v4().to_string(),
        scope: scope.clone(),
        view,
        cancel: cancel.child_token(),
        state: Mutex::new(
            json!({"status":"running","generation":{"started_at":now()},"text":"","activity":[],"history":history,"workspace":initial["workspace"],"conversation_id":conversation_id,"steer_open":interactive,"steering":[],"computer_active":computer.is_some(),"tool_status":"正在准备模型与工具","tool_connection":config["tool_connection"]}),
        ),
        options,
        computer,
        office_files,
        file_write: Default::default(),
        steering_changed: Default::default(),
    });
    update(&run, json!({"run_id":run.id}));
    let tools = {
        let mut owners = owners().lock().map_err(|_| "Agent 状态不可用")?;
        let state = owners.entry(owner.to_owned()).or_default();
        if state.run.as_ref().is_some_and(|run| {
            run.state
                .lock()
                .is_ok_and(|state| state["status"] == "running")
        }) {
            return Err("当前账号已有 Agent 正在运行".into());
        }
        if let Some(view) = &run.view {
            if attachments
                .iter()
                .any(|item| item.get("attachment_id").is_some())
            {
                view.office_files
                    .lock()
                    .map_err(|_| "附件状态不可用")?
                    .entry(conversation_id.clone())
                    .or_default()
                    .remember(&run.office_files);
            }
        }
        state.run = Some(run.clone());
        state.tools.clone()
    };
    let app = app.clone();
    let connection = connection.clone();
    let running = run.clone();
    tauri::async_runtime::spawn(async move {
        let _guard = guard;
        let seconds = if running.computer.is_some() {
            600
        } else if running.options["mode"] == "school" {
            1800
        } else {
            180
        };
        let closed = running
            .view
            .as_ref()
            .filter(|_| running.computer.is_some())
            .map(|view| view.closed.clone())
            .unwrap_or_default();
        let result = tokio::select! {biased;
            _=running.cancel.cancelled()=>Err("运行已停止；已发送的写请求请先核对结果".to_owned()),
            _=connection.cancel.cancelled()=>Err("学校连接已关闭".to_owned()),
            _=closed.cancelled()=>Err("Agent 窗口已关闭，电脑操作已停止。".to_owned()),
            _=tokio::time::sleep(Duration::from_secs(seconds))=>Err(format!("运行达到 {seconds} 秒上限，已停止；请先核对已执行的操作")),
            result=execute(&app,&connection,&running,model_config,stored,resources,tools.clone())=>result,
        };
        // 文件写入和回执完成后再释放工作区锁。
        let _write = running.file_write.lock().await;
        if result.is_err() {
            cancel_pending_operation(&app, &connection, &running, &tools).await;
            let pending = running
                .state
                .lock()
                .is_ok_and(|value| value["business_write_pending"] == true);
            if pending {
                let mut state = tools.lock().await;
                state.paused();
                update(&running, json!({"tool_connection":state.status()}));
            }
        }
        let status = if result.is_ok() {
            "completed"
        } else if running.cancel.is_cancelled() || connection.cancel.is_cancelled() {
            "cancelled"
        } else {
            "failed"
        };
        let interrupted_history = result.as_ref().err().and_then(|message| {
            let mut state = running.state.lock().ok()?;
            let mut history = state["history"].as_array().cloned().unwrap_or_default();
            if let Some(last) = history.last_mut().filter(|item| item["role"] == "user") {
                last["run_status"] = json!(status);
            }
            let text = state["text"].as_str().unwrap_or("");
            if !text.is_empty()
                || state["activity"]
                    .as_array()
                    .is_some_and(|items| !items.is_empty())
            {
                history.push(running.assistant_record(&state, text, Some(status)));
            }
            let interrupted = text.to_owned();
            if let Some(tasks) = state["subtasks"].as_array_mut() {
                if let Some(task) = tasks.last_mut().filter(|task| task["status"] == "running") {
                    task["status"] = json!(status);
                    task["result"] = json!(message);
                }
                history.push(json!({"role":"subtasks","text":message,"subtasks":tasks}));
            }
            limit_activity_history(&mut history);
            Some((json!(history), interrupted))
        });
        if let Ok(mut data) = agent_store::read_locked(&app, &running.scope)
            .map(|data| agent_workspace::normalize(&running.scope, data))
        {
            if let Ok(item) = agent_workspace::conversation_mut(
                &mut data,
                running.options["conversation_id"].as_str().unwrap_or(""),
            ) {
                if let Some((history, interrupted)) = &interrupted_history {
                    item["history"] = history.clone();
                    running.remember_partial(item, interrupted);
                }
                if let Ok(state) = running.state.lock() {
                    if state["usage"].is_object() {
                        agent_workspace::record_usage(item, &state["usage"]);
                    } else {
                        item["last_usage"] = Value::Null;
                    }
                }
                if running.options["work_mode"] == "goal"
                    && result.is_err()
                    && item["goal"]["status"] == "active"
                {
                    item["goal"]["status"] = json!("paused");
                    item["goal"]["note"] = json!(result.as_ref().err());
                }
            }
            if let Some(id) = running.options["task_id"].as_str() {
                let _ = agent_workspace::finish(&mut data, "task", id, status, now());
            }
            if let Err(message) = agent_store::write_locked(&app, &running.scope, &data) {
                update(&running, json!({"progress_error":message}));
            }
            update(&running, json!({"workspace": agent_workspace::view(&data)}));
        }
        match result {
            Ok(value) => update(
                &running,
                json!({"status":"done","text":value["answer"],"history":value["history"],"tool_status":"运行结束"}),
            ),
            Err(message) => {
                if let Some((history, _)) = interrupted_history {
                    update(&running, json!({"history":history}));
                }
                update(
                    &running,
                    json!({"status":if status=="cancelled"{"cancelled"}else{"error"},"error":message,"tool_status":"已停止"}),
                );
            }
        };
    });
    Ok(
        json!({"run_id":run.id,"workspace":initial["workspace"],"history":visible_history,"steer_open":interactive,"computer_active":computer.is_some(),"conversation_id":conversation_id}),
    )
}

fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.as_secs() as i64)
        .unwrap_or(0)
}

// 续段开头与上一段末尾逐字重合时，只保留一次。
fn continuation_tail<'a>(previous: &str, next: &'a str, complete: bool) -> &'a str {
    if previous.is_empty() || next.is_empty() {
        return next;
    }
    if previous.chars().nth(7).is_some() {
        if let Some(extra) = next.strip_prefix(previous) {
            return extra;
        }
        if !complete && previous.starts_with(next) {
            return "";
        }
    }
    let tail = &previous[previous.ceil_char_boundary(previous.len().saturating_sub(4096))..];
    let probe = &next[..next.char_indices().nth(8).map_or(next.len(), |(i, _)| i)];
    for (i, _) in tail.match_indices(probe) {
        let suffix = &tail[i..];
        if suffix.chars().nth(7).is_none() {
            continue;
        }
        if !complete && suffix.starts_with(next) {
            return "";
        }
        if let Some(extra) = next.strip_prefix(suffix) {
            return extra;
        }
    }
    next
}

fn limit_activity_history(history: &mut Vec<Value>) {
    history.drain(..history.len().saturating_sub(60));
    let mut quota = 256 * 1024;
    for message in history.iter_mut().rev() {
        let Some(fields) = message.as_object_mut() else {
            continue;
        };
        if let Some(activity) = fields.remove("activity") {
            let bytes = activity.to_string().len();
            if bytes <= quota {
                quota -= bytes;
                fields.insert("activity".into(), activity);
            } else {
                fields.remove("activity_contains_reply");
            }
        }
    }
}

impl Run {
    fn visible_state(&self) -> Result<Value, String> {
        let mut state = self.state.lock().map_err(|_| "Agent 状态不可用")?.clone();
        state["history"] = agent_workspace::history_for_scope(&state["history"], &self.scope);
        Ok(state)
    }

    fn assistant_record(&self, state: &Value, text: &str, status: Option<&str>) -> Value {
        let mut activity = state["activity"].as_array().cloned().unwrap_or_default();
        if let Some(index) = activity
            .iter()
            .rposition(|item| item["kind"] == "text" && item["text"] == text)
        {
            activity.remove(index);
        }
        for item in &mut activity {
            if let Some(fields) = item.as_object_mut() {
                fields.remove("stream");
            }
            if let Some(part) = item["text"].as_str().filter(|part| part.len() > 16000) {
                item["text"] = json!(format!("{}…", &part[..part.floor_char_boundary(16000)]));
            }
            if item["kind"] == "tool"
                && matches!(
                    item["status"].as_str(),
                    Some("running" | "waiting" | "preparing")
                )
            {
                item["status"] = json!(if item["operation_id"].is_string() {
                    "unknown"
                } else {
                    "cancelled"
                });
            }
        }
        let mut message = json!({"role":"assistant","text":text,"activity":activity,"activity_scope":self.scope,"activity_run_id":self.id});
        if status != Some("steered") && state["usage"].is_object() {
            message["usage"] = state["usage"].clone();
        }
        if let Some(status) = status {
            message["run_status"] = json!(status);
        }
        message
    }

    fn remember_partial(&self, item: &mut Value, text: &str) {
        if let Some(messages) = item["messages"].as_array_mut() {
            let note =
                format!("{text}\n（上轮回复已中断。按用户最新要求继续，涉及写入先核对结果。）");
            let partial = json!({"role":"assistant","content":[{"type":"text","text":note}],"timestamp":now()*1000,"partial_run":self.id});
            if let Some(last) = messages
                .last_mut()
                .filter(|last| last["partial_run"] == self.id)
            {
                *last = partial;
            } else {
                messages.push(partial);
            }
        }
    }

    fn checkpoint(&self, app: &AppHandle) -> Result<String, String> {
        let (previous, history) = {
            let state = self.state.lock().map_err(|_| "Agent 状态不可用")?;
            let previous = state["text"]
                .as_str()
                .filter(|text| !text.is_empty())
                .ok_or("缺少续写正文")?;
            let mut history = state["history"].as_array().cloned().unwrap_or_default();
            history.push(self.assistant_record(&state, previous, Some("failed")));
            limit_activity_history(&mut history);
            (previous.to_owned(), history)
        };
        let mut data =
            agent_workspace::normalize(&self.scope, agent_store::read_locked(app, &self.scope)?);
        let item = agent_workspace::conversation_mut(
            &mut data,
            self.options["conversation_id"].as_str().unwrap_or(""),
        )?;
        item["history"] = json!(history);
        self.remember_partial(item, &previous);
        agent_store::write_locked(app, &self.scope, &data)?;
        Ok(previous)
    }

    fn model_progress(
        &self,
        round: usize,
        previous: &str,
        part: agent_models::Progress<'_>,
        secrets: &[&str],
    ) {
        let mut state = self.state.lock().unwrap();
        state["stream_revision"] = json!(state["stream_revision"].as_u64().unwrap_or(0) + 1);
        let timestamp = now();
        state["generation"]["relay_at"] = json!(timestamp);
        let (kind, text, summary, complete) = match part {
            agent_models::Progress::Heartbeat => return,
            agent_models::Progress::Buffered => {
                state["tool_status"] = json!("等待完整回复");
                return;
            }
            agent_models::Progress::Usage(usage) => {
                state["generation"]["model_updated_at"] = json!(timestamp);
                state["stream_usage"] = usage.clone();
                return;
            }
            agent_models::Progress::Preview(text) => ("preview", text, false, false),
            agent_models::Progress::Text(text, complete) => ("text", text, false, complete),
            agent_models::Progress::Thinking(text, summary, complete) => {
                ("thinking", text, summary, complete)
            }
        };
        if text.is_empty() {
            return;
        }
        state["generation"]["model_updated_at"] = json!(timestamp);
        let text = secrets.iter().fold(text.to_owned(), |text, key| {
            agent_models::public_progress(&text, key, complete)
        });
        if text.is_empty() {
            return;
        }
        let text = if kind == "text" && !previous.is_empty() {
            let extra = continuation_tail(previous, &text, complete);
            if extra.is_empty() {
                return;
            }
            format!("{previous}{extra}")
        } else {
            text
        };
        let limit = if kind == "text" { REPLY_LIMIT } else { 16000 };
        let text = &text[..text.floor_char_boundary(limit.min(text.len()))];
        if kind == "preview" {
            state["thought_preview"] = json!(text);
            state["tool_status"] = json!("正在思考");
            return;
        }
        state["thought_preview"] = Value::Null;
        let stream = if kind == "text" && !previous.is_empty() {
            state["reply_stream"]
                .as_str()
                .unwrap_or_default()
                .to_owned()
        } else {
            format!("model-{round}-{kind}-{summary}")
        };
        if kind == "text" {
            state["reply_stream"] = json!(stream);
            state["text"] = json!(text);
            if state["tool_status"] != "等待完整回复" {
                state["tool_status"] = json!("正在生成回复");
            }
        } else if !complete && state["text"].as_str().is_none_or(str::is_empty) {
            state["tool_status"] = json!("正在思考");
        }
        let items = state["activity"].as_array_mut().unwrap();
        if let Some(item) = items.iter_mut().find(|item| item["stream"] == stream) {
            item["text"] = json!(text);
        } else {
            let id = format!("{stream}-{}", items.len());
            items.push(json!({"id":id,"stream":stream,"kind":kind,"text":text,"summary":summary}));
        }
    }

    fn tool_activity(&self, event: &Value) {
        let mut state = self.state.lock().unwrap();
        let items = state["activity"].as_array_mut().unwrap();
        if let Some(item) = items.iter_mut().find(|item| item["id"] == event["id"]) {
            if item["status"] != "denied" && !item["operation_id"].is_string() {
                item["status"] = event["status"].clone();
            }
            for field in ["duration_ms", "operation_id", "note"] {
                if event.get(field).is_some() {
                    item[field] = event[field].clone();
                }
            }
        } else if event["status"] == "preparing" {
            items.push(
                json!({"id":event["id"],"kind":"tool","label":event["label"],"status":"preparing"}),
            );
        }
    }

    fn tool_phase(&self, status: &str) {
        let mut state = self.state.lock().unwrap();
        if let Some(tool) = state["activity"]
            .as_array_mut()
            .unwrap()
            .iter_mut()
            .rev()
            .find(|item| {
                item["kind"] == "tool"
                    && matches!(
                        item["status"].as_str(),
                        Some("preparing" | "waiting" | "running")
                    )
            })
        {
            tool["status"] = json!(status);
        }
    }

    fn read_only(&self) -> bool {
        self.options["read_only"] == true
    }

    fn full_access(&self) -> bool {
        self.options["access_mode"] == "full" && !self.read_only() && self.view.is_some()
    }

    async fn confirm(&self, title: &str, description: String) -> Result<bool, String> {
        self.confirm_preview(title, description, None).await
    }

    async fn confirm_preview(
        &self,
        title: &str,
        description: String,
        preview: Option<Value>,
    ) -> Result<bool, String> {
        let view = self
            .view
            .as_ref()
            .ok_or("请在 Agent 窗口内发起需要确认的操作")?;
        self.tool_phase("waiting");
        let decision = view
            .ask_with_preview(
                &self.scope,
                Some(&self.id),
                title,
                description,
                preview,
                &self.cancel,
            )
            .await;
        self.tool_phase(match decision {
            Ok(true) => "running",
            Ok(false) => "denied",
            Err(_) => "cancelled",
        });
        decision
    }

    fn interaction_ended(&self) -> bool {
        self.cancel.is_cancelled()
            || self
                .view
                .as_ref()
                .is_some_and(|view| view.closed.is_cancelled())
    }

    async fn computer_frame(&self, previous: Option<(Frame, &Value)>) -> Result<Frame, String> {
        let target = self.computer.ok_or("本轮未授权操作电脑。")?;
        let cancel = self.cancel.child_token();
        let _guard = cancel.clone().drop_guard();
        let mut acted = false;
        let mut number = 1;
        if let Some((frame, params)) = previous {
            number = frame.number + 1;
            let proposal = frame.proposal(params)?;
            if !proposal.refresh() {
                let preview = frame.preview(&proposal.points, false);
                if !self
                    .confirm_preview(
                        "允许操作此窗口？",
                        proposal.description.clone(),
                        Some(preview),
                    )
                    .await?
                    || self.interaction_ended()
                {
                    return Err("已拒绝电脑操作，本次未执行。".into());
                }
                let token = cancel.clone();
                tokio::task::spawn_blocking(move || proposal.perform(&frame, &token))
                    .await
                    .map_err(|_| "系统输入中断，请先核对窗口。")??;
                self.tool_phase("completed");
                acted = true;
            }
        }
        if self.interaction_ended() {
            return Err("电脑操作已停止。".into());
        }
        update(self, json!({"tool_status":"正在获取窗口预览"}));
        let image = tokio::task::spawn_blocking(move || Frame::capture(target, number, &cancel))
            .await
            .map_err(|_| "无法生成窗口截图。")?;
        let image = image.map_err(|message| {
            if acted {
                format!("上一步已发送，请先核对操作结果。{message}")
            } else {
                message
            }
        })?;
        let source = if self.options["mode"] == "school" {
            "学校服务"
        } else {
            "个人服务"
        };
        let description = format!(
            "{}将这张截图发送给{}的 {}。请先检查有无密码、个人信息等敏感内容。",
            if acted { "已执行上一步。" } else { "" },
            source,
            self.options["model"].as_str().unwrap_or_default()
        );
        if !self
            .confirm_preview(
                "发送窗口截图？",
                description,
                Some(image.preview(&[], true)),
            )
            .await?
            || self.interaction_ended()
        {
            return Err(if acted {
                "上一步已执行。新截图未发送，已停止，请核对窗口。"
            } else {
                "截图未发送，电脑操作已停止。"
            }
            .into());
        }
        Ok(image)
    }
}

async fn project_file(
    app: &AppHandle,
    run: &Arc<Run>,
    params: &Value,
    stored: &Value,
) -> Result<Value, String> {
    if params["action"] == "read" {
        require_office_plugin(stored, params["path"].as_str().unwrap_or(""))?;
    }
    let root = run.options["project_root"]
        .as_str()
        .ok_or("请先选择本机工作区")?
        .to_owned();
    if run.view.is_none() {
        return Err("请在 Agent 窗口内操作工作区文件".into());
    }
    if run.interaction_ended() {
        return Err("本次工作区授权已结束".into());
    }
    let params = params.clone();
    if params["action"] != "write" {
        return tokio::task::spawn_blocking(move || agent_files::read(&root, &params))
            .await
            .map_err(|_| "无法读取工作区文件")?;
    }
    if run.read_only() {
        return Err("当前模式仅允许读取工作区".into());
    }
    let path = params["path"].clone();
    let proposal = tokio::task::spawn_blocking(move || agent_files::prepare_write(&root, &params))
        .await
        .map_err(|_| "无法准备工作区文件写入")??;
    if !run.full_access() {
        update(run, json!({"tool_status":"等待确认写入工作区文件"}));
        if !run.confirm("写入工作区文件", proposal.preview()).await? || run.interaction_ended()
        {
            run.cancel.cancel();
            return Err("本次文件写入未获确认".into());
        }
    }
    update(run, json!({"tool_status":"正在写入工作区文件"}));
    let run = run.clone();
    let app = app.clone();
    let write = run.file_write.clone().lock_owned().await;
    tokio::task::spawn_blocking(move || {
        let _write = write;
        if run.interaction_ended() {
            return Err("本次工作区授权已结束".into());
        }
        let mut stored = agent_store::read_locked(&app, &run.scope)?;
        let id = run.options["conversation_id"].as_str().unwrap_or("");
        let result = agent_workspace::write_project_file(
            &mut stored,
            id,
            &run.options["project_root"],
            &path,
            run.options["work_mode"] == "goal",
            |data| agent_store::write_locked(&app, &run.scope, data),
            || proposal.apply(|| run.interaction_ended()),
        )?;
        update(&run, json!({"workspace":agent_workspace::view(&stored)}));
        Ok(result)
    })
    .await
    .map_err(|_| "无法保存工作区文件")?
}

async fn approve_plugin(
    view: &View,
    scope: &Value,
    plugin: &Value,
    title: &str,
    cancel: &CancellationToken,
) -> Result<(), String> {
    let name = plugin["name"].as_str().unwrap_or("MCP");
    let (mut details, effect) = if plugin["transport"] == "stdio" {
        (
            json!({"插件":name,"命令":plugin["command"],"参数":plugin["args"]}),
            "该程序将以当前用户的系统权限在本机运行。",
        )
    } else {
        (
            json!({"插件":name,"服务":plugin["url"]}),
            "客户端将直接连接此 MCP 服务。",
        )
    };
    for secret in plugin["env"]
        .as_object()
        .into_iter()
        .flat_map(|env| env.values())
        .chain([&plugin["token"]])
        .filter_map(Value::as_str)
    {
        agent_models::redact(&mut details, secret);
    }
    let description = format!(
        "{}\n\n{effect}",
        crate::agent_confirmation::preview(&details)
    );
    if description.len() > 16000 {
        return Err("插件配置过长，无法完整确认".into());
    }
    if !view.ask(scope, None, title, description, cancel).await? {
        return Err("已拒绝本次 MCP 服务操作".into());
    }
    Ok(())
}

fn show_reminder(app: &AppHandle, item: &Value) {
    app.dialog()
        .message(item["content"].as_str().unwrap_or("本机提醒已到期"))
        .title(item["name"].as_str().unwrap_or("Agent 提醒"))
        .show(|_| {});
}

async fn approve_mcp_call(run: &Run, plugins: &Value, params: &Value) -> Result<Value, String> {
    if run.options["scheduled"] == true {
        return Err("计划任务不允许调用 MCP 工具".into());
    }
    let plugin = plugins
        .as_array()
        .and_then(|items| {
            items.iter().find(|item| {
                item["id"] == params["plugin_id"]
                    && item["type"] == "mcp"
                    && item["enabled"] == true
            })
        })
        .ok_or("MCP 插件未启用")?;
    let tool = params["tool"]
        .as_str()
        .filter(|value| {
            !value.is_empty() && value.len() <= 128 && !value.chars().any(char::is_control)
        })
        .ok_or("MCP 工具名无效")?;
    if !params["arguments"].is_object() || format!("{:#}", params["arguments"]).len() > 16000 {
        return Err("MCP 参数过长或格式无效，无法确认".into());
    }
    if !run.full_access() {
        let preview = crate::agent_confirmation::preview(&params["arguments"]);
        let name = plugin["name"].as_str().unwrap_or("MCP");
        let description = format!(
            "插件：{name}\n工具：{tool}\n\n参数：\n{preview}\n\n插件可能读取或修改本机及外部服务数据。"
        );
        update(run, json!({"tool_status":format!("等待确认 MCP：{tool}")}));
        if !matches!(run.confirm("调用 MCP 工具", description).await, Ok(true)) {
            run.cancel.cancel();
            return Err("本次 MCP 工具调用未获批准".into());
        }
    }
    if run.interaction_ended() {
        run.cancel.cancel();
        return Err("本次 MCP 工具调用已结束".into());
    }
    update(run, json!({"tool_status":format!("正在调用 MCP：{tool}")}));
    Ok(json!({"approved":true}))
}

async fn start_task(
    app: &AppHandle,
    connection: &Connection,
    owner: &str,
    cancel: CancellationToken,
    task: &Value,
) -> Result<Value, String> {
    let scope = owners()
        .lock()
        .map_err(|_| "Agent 状态不可用")?
        .get(owner)
        .map(|state| state.scope.clone())
        .ok_or("Agent 尚未初始化")?;
    let result=async {
        let config=bootstrap(app,connection,owner).await?;
        if task["mode"] == "personal" && config["profiles"].is_null() && config["legacy_storage_pending"] == true {
            return Err(agent_store::LEGACY_KEY_REQUIRED.into());
        }
        let guard=agent_store::acquire(app,&scope)?;
        let mut data=agent_workspace::normalize(&scope,agent_store::read_locked(app,&scope)?);
        agent_workspace::edit(&mut data,&json!({"section":"conversations","operation":"save","item":{"title":format!("定时任务：{}",task["name"].as_str().unwrap_or("任务"))}}))?;
        let id=data["active_conversation_id"].clone();
        agent_store::write_locked(app,&scope,&data)?;drop(guard);
        let input=json!({"mode":task["mode"],"profile_id":task["profile_id"],"model":if task["mode"]=="school"{config["school"]["model"].clone()}else{task["model"].clone()},"conversation_id":id,"prompt":task["prompt"],"scheduled":true,"task_id":task["id"]});
        start_run(app,connection,owner,cancel,None,&input,config).await
    }.await;
    if let Err(message) = &result {
        if let Ok(_guard) = agent_store::acquire(app, &scope) {
            if let Ok(mut data) = agent_store::read_locked(app, &scope)
                .map(|data| agent_workspace::normalize(&scope, data))
            {
                let _ = agent_workspace::finish(
                    &mut data,
                    "task",
                    task["id"].as_str().unwrap_or(""),
                    if message == agent_store::LEGACY_KEY_REQUIRED {
                        "missed"
                    } else {
                        "failed"
                    },
                    now(),
                );
                let _ = agent_store::write_locked(app, &scope, &data);
            }
        }
    }
    result
}

pub async fn scheduler_tick(
    app: &AppHandle,
    connection: &Connection,
    owner: &str,
    cancel: CancellationToken,
    interrupted: bool,
) -> Result<(), String> {
    if running(owner).is_some() {
        return Ok(());
    }
    let context = connection
        .operation_context
        .as_ref()
        .ok_or("本机学校身份不可用")?;
    let scope = json!({"origin":connection.origin.origin().ascii_serialization(),"school_id":context["school_database_id"],"account_id":context["account_id"]});
    check_scope(connection, &scope)?;
    #[cfg(target_os = "macos")]
    if !agent_store::has_local_workspace(app)? {
        return Ok(());
    }
    let recovered = {
        let mut owners = owners().lock().map_err(|_| "Agent 状态不可用")?;
        let state = owners.entry(owner.to_owned()).or_default();
        state.scope = scope.clone();
        state.schedule_recovered
    };
    let guard = match agent_store::acquire(app, &scope) {
        Ok(guard) => guard,
        Err(_) => return Ok(()),
    };
    let mut data = agent_workspace::normalize(&scope, agent_store::read_locked(app, &scope)?);
    let before = data.clone();
    let ready = agent_workspace::due(&mut data, now(), interrupted || !recovered);
    let mut task = None;
    for item in ready {
        let id = item["id"].as_str().unwrap_or("");
        if item["kind"] == "reminder" {
            show_reminder(app, &item);
            agent_workspace::finish(&mut data, "reminder", id, "completed", now())?;
        } else if task.is_none() {
            task = Some(item);
        } else {
            agent_workspace::finish(&mut data, "task", id, "missed", now())?;
        }
    }
    if data != before {
        agent_store::write_locked(app, &scope, &data)?;
    }
    drop(guard);
    if let Ok(mut owners) = owners().lock() {
        if let Some(state) = owners.get_mut(owner) {
            state.schedule_recovered = true;
        }
    }
    if let Some(task) = task {
        start_task(app, connection, owner, cancel, &task).await?;
    }
    Ok(())
}

async fn agent_post(
    connection: &Connection,
    run: &Run,
    path: &str,
    body: &Value,
) -> Result<Value, String> {
    let _session = tokio::select! {
        biased;
        _ = run.cancel.cancelled() => return Err("Agent 运行已停止".into()),
        guard = connection.session_lock.read() => guard,
    };
    if run.cancel.is_cancelled() || connection.cancel.is_cancelled() {
        return Err("Agent 学校会话已结束".into());
    }
    school_api::client_agent_post(connection, path, body).await
}

fn wipe_key(value: &mut Value) {
    if let Some(Value::String(key)) = value.get_mut("api_key") {
        key.zeroize();
    }
}

async fn decode(mut response: reqwest::Response, limit: usize) -> Result<Value, String> {
    let success = response.status().is_success();
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "读取学校工具响应失败")? {
        if bytes.len() + chunk.len() > limit {
            return Err("工具返回数据过多，请缩小查询范围".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    let value: Value = serde_json::from_slice(&bytes).map_err(|_| "学校工具未返回 JSON 数据")?;
    if !success || value["code"].as_i64() != Some(0) {
        return Err(value["message"]
            .as_str()
            .unwrap_or("业务权限校验或调用失败")
            .chars()
            .take(400)
            .collect());
    }
    Ok(value["data"].clone())
}

async fn cli(
    client: &reqwest::Client,
    connection: &Connection,
    token: &str,
    method: &str,
    path: &str,
    body: &Value,
    task: &str,
    write: bool,
) -> Result<Value, String> {
    cli_request(
        client,
        connection,
        token,
        method,
        path,
        body,
        task,
        write,
        None,
        RESULT_LIMIT,
    )
    .await
}

async fn cli_request(
    client: &reqwest::Client,
    connection: &Connection,
    token: &str,
    method: &str,
    path: &str,
    body: &Value,
    task: &str,
    write: bool,
    operation_id: Option<&str>,
    limit: usize,
) -> Result<Value, String> {
    let mut url = connection
        .origin
        .join(path)
        .map_err(|_| "工具接口地址无效")?;
    if url.origin() != connection.origin.origin()
        || !url.path().starts_with("/api/")
        || url.query().is_some()
    {
        return Err("工具接口来源无效".into());
    }
    let method = reqwest::Method::from_bytes(method.as_bytes()).map_err(|_| "工具请求方法无效")?;
    if method == reqwest::Method::GET {
        if let Some(args) = body.as_object() {
            let mut query = url.query_pairs_mut();
            for (k, v) in args {
                query.append_pair(
                    k,
                    &v.as_str()
                        .map(str::to_owned)
                        .unwrap_or_else(|| v.to_string()),
                );
            }
        }
    }
    let mut request = client
        .request(method.clone(), url)
        .bearer_auth(token)
        .header("x-cli-operation-version", "1")
        .timeout(Duration::from_secs(45));
    if path.starts_with("api/cli/operations/") && method == reqwest::Method::POST {
        request = request.timeout(Duration::from_secs(
            if path == "api/cli/operations/cancel" {
                5
            } else {
                180
            },
        ));
    }
    if !task.is_empty() {
        request = request.header("x-cli-task", task);
    }
    if write {
        request = request.header(
            "x-idempotency-key",
            operation_id
                .map(str::to_owned)
                .unwrap_or_else(|| uuid::Uuid::new_v4().to_string()),
        );
    }
    if method != reqwest::Method::GET {
        request = request.json(body);
    }
    let response = request.send().await.map_err(|_| {
        if write {
            "写请求连接中断，结果未知，请先查询核对，不要直接重试"
        } else {
            "学校工具连接失败"
        }
    })?;
    decode(response, limit).await
}

async fn operation_request(
    client: &reqwest::Client,
    connection: &Connection,
    session: &Tools,
    method: &str,
    path: &str,
    body: &Value,
    operation_id: &str,
) -> Result<Value, String> {
    let task = if matches!(
        path,
        "api/cli/operations/prepare" | "api/cli/operations/execute"
    ) {
        session.task.as_str()
    } else {
        ""
    };
    cli_request(
        client,
        connection,
        &session.access,
        method,
        path,
        body,
        task,
        method == "POST",
        Some(operation_id),
        school_api::CLI_OPERATION_LIMIT,
    )
    .await
}

fn remember_operation(app: &AppHandle, run: &Run, operation: Value) -> Result<(), String> {
    if let Ok(mut state) = run.state.lock() {
        let starting = operation["state"] == "preparing";
        if let Some(item) = state["activity"]
            .as_array_mut()
            .unwrap()
            .iter_mut()
            .rev()
            .find(|item| {
                item["kind"] == "tool"
                    && (item["operation_id"] == operation["operation_id"]
                        || (starting && item["status"] == "running"))
            })
        {
            item["operation_id"] = operation["operation_id"].clone();
            item["status"] = json!(match operation["state"].as_str() {
                Some("pending") => "waiting",
                Some("approved" | "executing" | "preparing") => "running",
                Some(status @ ("completed" | "denied" | "expired" | "failed" | "cancelled")) =>
                    status,
                _ => "unknown",
            });
        }
        state["operation"] = operation.clone();
    }
    let saved = (|| {
        let mut data =
            agent_workspace::normalize(&run.scope, agent_store::read_locked(app, &run.scope)?);
        let conversation = data["conversations"]
            .as_array_mut()
            .ok_or("本机会话无效")?
            .iter_mut()
            .find(|item| item["id"] == run.options["conversation_id"])
            .ok_or("本机会话不存在")?;
        let mut operations = conversation["operations"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        operations.retain(|item| item["operation_id"] != operation["operation_id"]);
        operations.push(operation);
        if operations.len() > 50 {
            operations.drain(..operations.len() - 50);
        }
        conversation["operations"] = json!(operations);
        agent_store::write_locked(app, &run.scope, &data)?;
        update(run, json!({"workspace":agent_workspace::view(&data)}));
        Ok::<(), String>(())
    })();
    update(
        run,
        json!({"operation_storage_error":saved.as_ref().err().map(|message| format!("操作查阅记录未保存：{message}。请复制本次回执地址。"))}),
    );
    saved
}

fn remember_operation_state(app: &AppHandle, run: &Run, state: &Value) {
    let Some(mut operation) = run
        .state
        .lock()
        .ok()
        .and_then(|value| value.get("operation").cloned())
    else {
        return;
    };
    operation["state"] = json!(match state.as_str() {
        Some(
            value @ ("pending" | "approved" | "executing" | "completed" | "failed" | "unknown"
            | "denied" | "cancelled" | "expired"),
        ) => value,
        _ => "unknown",
    });
    operation["updated_at"] = json!(now());
    let _ = remember_operation(app, run, operation);
}

async fn cancel_pending_operation(
    app: &AppHandle,
    connection: &Connection,
    run: &Run,
    tools: &Arc<tokio::sync::Mutex<Tools>>,
) {
    let operation_id = run.state.lock().ok().and_then(|state| {
        if state["operation_pending"] == true {
            state["operation_id"].as_str().map(str::to_owned)
        } else {
            None
        }
    });
    let Some(id) = operation_id else {
        return;
    };
    let client = connection.client.clone();
    let mut session = tools.lock().await;
    session.paused();
    update(run, json!({"tool_connection":session.status()}));
    if let Ok(value) = operation_request(
        &client,
        connection,
        &session,
        "POST",
        "api/cli/operations/cancel",
        &json!({"operation_id":id}),
        &id,
    )
    .await
    {
        update(
            run,
            json!({"operation_pending":false,"operation_state":value["state"]}),
        );
        remember_operation_state(app, run, &value["state"]);
    } else {
        remember_operation_state(app, run, &json!("unknown"));
    }
}

fn operation_result(mut value: Value, receipt_url: &str) -> Result<Value, String> {
    value["complete_receipt_url"] = json!(receipt_url);
    value.as_object_mut().map(|object| object.remove("preview"));
    if serde_json::to_vec(&value)
        .map_err(|_| "业务回执格式无效")?
        .len()
        <= RESULT_LIMIT - 1024
    {
        return Ok(value);
    }
    let mut result = json!({"operation_id":value["operation_id"],"capability_id":value["capability_id"],"state":value["state"],"error":value["error"],"truncated":true,"complete_receipt_url":receipt_url,"message":"完整回执超过模型输入上限，请打开完整回执地址查看逐项结果；不得据此宣称所有条目成功。"});
    for key in ["total", "created", "updated", "skipped", "failed"] {
        if value["result"][key].is_number() {
            result[key] = value["result"][key].clone();
        }
    }
    Ok(result)
}

async fn call_confirmed_tool(
    app: &AppHandle,
    connection: &Connection,
    run: &Run,
    client: &reqwest::Client,
    session: &mut Tools,
    cap: &Value,
    params: &Value,
) -> Result<Value, String> {
    let id = uuid::Uuid::new_v4().to_string();
    let mut receipt_url = connection
        .origin
        .join("pc/index.html")
        .map_err(|_| "确认地址无效")?;
    receipt_url
        .query_pairs_mut()
        .append_pair("cli_operation", &id);
    update(
        run,
        json!({"operation_id":id,"operation_pending":true,"operation_url":receipt_url.as_str(),"tool_status":"正在生成服务器操作预览"}),
    );
    remember_operation(
        app,
        run,
        json!({"operation_id":id,"receipt_url":receipt_url.as_str(),"origin":run.scope["origin"],"school_id":run.scope["school_id"],"account_id":run.scope["account_id"],"capability_id":params["capability_id"],"label":cap["label"],"state":"preparing","created_at":now(),"updated_at":now()}),
    )?;
    let prepared = match operation_request(
        client,
        connection,
        session,
        "POST",
        "api/cli/operations/prepare",
        &json!({"capability_id":params["capability_id"],"arguments":params["arguments"]}),
        &id,
    )
    .await
    {
        Ok(value) => value,
        Err(message) => {
            session.paused();
            remember_operation_state(app, run, &json!("unknown"));
            return Ok(
                json!({"operation_id":id,"state":"unknown","complete_receipt_url":receipt_url.as_str(),"message":format!("预览请求未取得确定结果：{message}。请查询此操作，不能换操作编号自动重试。") }),
            );
        }
    };
    if prepared["operation_id"] != id
        || prepared["state"] != "pending"
        || !prepared["preview"].is_object()
        || prepared["preview_hash"]
            .as_str()
            .is_none_or(|hash| hash.len() != 64)
    {
        session.paused();
        remember_operation_state(app, run, &json!("unknown"));
        return Err("服务器操作预览不完整，请查询该操作状态".into());
    }
    remember_operation_state(app, run, &prepared["state"]);
    let preview = crate::agent_confirmation::preview(&prepared["preview"]);
    let label = cap["label"].as_str().unwrap_or("业务操作");
    let description = format!("操作编号：{id}\n\n服务器预览：\n{preview}");
    update(run, json!({"tool_status":format!("等待人工确认：{label}")}));
    let decision = match run.confirm(label, description).await {
        Ok(allowed) => {
            let _guard = connection.session_lock.read().await;
            if run.interaction_ended() || connection.cancel.is_cancelled() {
                Err("运行已停止，未提交确认结果".into())
            } else {
                let path = if allowed {
                    "api/cli/operations/approve"
                } else {
                    "api/cli/operations/deny"
                };
                school_api::cli_operation_post(
                    connection,
                    path,
                    &json!({"operation_id":id,"preview_hash":prepared["preview_hash"]}),
                )
                .await
                .and_then(|value| {
                    if value["operation_id"] != id
                        || value["preview_hash"] != prepared["preview_hash"]
                        || value["state"] != if allowed { "approved" } else { "denied" }
                    {
                        Err("服务器确认结果与本次操作不一致".into())
                    } else {
                        Ok(value)
                    }
                })
            }
        }
        Err(message) => Err(message),
    };
    let decision = match decision {
        Ok(value) => value,
        Err(message) => {
            session.paused();
            let cancelled = operation_request(
                client,
                connection,
                session,
                "POST",
                "api/cli/operations/cancel",
                &json!({"operation_id":id}),
                &id,
            )
            .await;
            update(
                run,
                json!({"operation_pending":cancelled.is_err(),"tool_status":message}),
            );
            remember_operation_state(
                app,
                run,
                &cancelled
                    .as_ref()
                    .map(|value| value["state"].clone())
                    .unwrap_or(json!("unknown")),
            );
            return operation_result(
                cancelled.unwrap_or_else(
                    |_| json!({"operation_id":id,"state":"unknown","message":message}),
                ),
                receipt_url.as_str(),
            );
        }
    };
    remember_operation_state(app, run, &decision["state"]);
    if decision["state"] != "approved" {
        session.paused();
        update(
            run,
            json!({"operation_pending":false,"operation_state":decision["state"]}),
        );
        return operation_result(decision, receipt_url.as_str());
    }
    if run.interaction_ended() || connection.cancel.is_cancelled() {
        return Err("运行已停止，未执行本次操作".into());
    }
    update(
        run,
        json!({"tool_status":format!("正在执行已确认操作：{label}")}),
    );
    remember_operation_state(app, run, &json!("executing"));
    if run.interaction_ended() || connection.cancel.is_cancelled() {
        return Err("运行已停止，未执行本次操作".into());
    }
    let result = match operation_request(
        client,
        connection,
        session,
        "POST",
        "api/cli/operations/execute",
        &json!({"operation_id":id}),
        &id,
    )
    .await
    {
        Ok(value) => value,
        Err(message) => {
            session.paused();
            operation_request(client, connection, session, "GET", "api/cli/operations/status", &json!({"operation_id":id}), &id).await.unwrap_or_else(|_| json!({"operation_id":id,"state":"unknown","message":format!("{message}；请先核对回执，不能重新执行。") }))
        }
    };
    let terminal = matches!(
        result["state"].as_str(),
        Some("completed" | "failed" | "unknown" | "denied" | "cancelled" | "expired")
    );
    if result["state"] != "completed" {
        session.paused();
    }
    update(
        run,
        json!({"operation_pending":!terminal,"operation_state":result["state"]}),
    );
    remember_operation_state(app, run, &result["state"]);
    operation_result(result, receipt_url.as_str())
}

async fn tools(
    connection: &Connection,
    run: &Run,
    state: &mut Tools,
    client: &reqwest::Client,
    need_task: bool,
) -> Result<Value, String> {
    update(
        run,
        json!({"tool_connection":{"state":"connecting","message":if need_task {"正在准备学校业务任务"} else {"正在读取当前账号的学校工具目录"},"capability_count":0,"action":"none"}}),
    );
    let _guard = connection.session_lock.read().await;
    if run.cancel.is_cancelled() || connection.cancel.is_cancelled() {
        return Err("当前学校会话已结束".into());
    }
    let result =
        business_tools::connect(connection, &run.scope, state, client, need_task, false).await;
    update(run, json!({"tool_connection":state.status()}));
    result
}

async fn execute(
    app: &AppHandle,
    connection: &Connection,
    run: &Arc<Run>,
    model: ModelConfig,
    mut stored: Value,
    resources: Value,
    tools_state: Arc<tokio::sync::Mutex<Tools>>,
) -> Result<Value, String> {
    let conversation = agent_workspace::active(&stored)?.clone();
    let mode = run.options["mode"].as_str().unwrap();
    let revision = model["revision"].as_str().unwrap_or("").to_owned();
    let actual_profile = run.options["profile_id"].as_str().unwrap_or("");
    let selected_model = model["model"].as_str().unwrap_or("").to_owned();
    let mut messages = conversation["messages"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    let file_receipts: Vec<_> = conversation["goal_file_writes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|entry| {
            run.options["work_mode"] == "goal"
                && entry["project_root"] == run.options["project_root"]
        })
        .map(|entry| &entry["receipt"])
        .collect();
    // 本轮输入使用独立的 prompt。
    messages.pop();
    let computer = run.computer.is_some();
    let (plugins, omitted): (Vec<_>, Vec<_>) = if run.read_only() {
        (Vec::new(), Vec::new())
    } else if computer {
        (Vec::new(), plugin_configs(&stored))
    } else {
        let selected = resources["selected_resources"].as_array().unwrap();
        plugin_configs(&stored).into_iter().partition(|plugin| {
            selected.is_empty() || selected.iter().any(|item| item["id"] == plugin["id"])
        })
    };
    let client = connection.client.clone();
    let mut session = tools_state.lock().await;
    session.bind(&run.scope, connection);
    if run.view.is_some() && run.options["scheduled"] != true {
        session.begin_turn();
    }
    let mut task_catalog = None;
    let builtin_enabled = !computer && agent_workspace::school_skill_enabled(&resources);
    let school_enabled = agent_workspace::school_skill_enabled(&stored);
    let mut catalog = if !school_enabled {
        if !session.blocked {
            session.connection = json!({"state":"disabled","error":"builtin_disabled","message":"本项目内置 Skill 已停用，请在插件中启用","action":"enable_plugin"});
        }
        update(run, json!({"tool_connection":session.status()}));
        json!([])
    } else if !builtin_enabled {
        json!([])
    } else {
        match tools(connection, run, &mut session, &client, false).await {
            Ok(value) => value,
            Err(message) => {
                update(
                    run,
                    json!({"tool_status":format!("学校工具暂不可用：{message}")}),
                );
                json!([])
            }
        }
    };
    if run.read_only() {
        catalog = json!(catalog
            .as_array()
            .into_iter()
            .flatten()
            .filter(|cap| cap["kind"] == "read"
                && (run.options["work_mode"] != "plan" || cap["phase"] == "B"))
            .cloned()
            .collect::<Vec<_>>());
    }
    let mut frame = if computer {
        Some(run.computer_frame(None).await?)
    } else {
        None
    };
    let mut child = spawn_runtime(app)?;
    let mut stdin = child.stdin.take().ok_or("Agent 输入通道不可用")?;
    let stdout = child.stdout.take().ok_or("Agent 输出通道不可用")?;
    let mut office_attachments = json!(run
        .office_files
        .iter()
        .map(|file| json!({"id":file.id,"name":file.name}))
        .collect::<Vec<_>>());
    if let Some(key) = model["api_key"].as_str() {
        agent_models::redact(&mut office_attachments, key);
    }
    let qwen = model["qwen38"].as_bool().unwrap_or_else(|| {
        agent_models::qwen38(
            &selected_model,
            model["reasoning_profile"].as_str().unwrap_or(""),
        )
    });
    let school_format = agent_models::ReplyFormat {
        qwen,
        thinking: model["qwen38"].is_null() && run.options["reasoning_effort"] != "none",
    };
    let mut packet = json!({
        "type":"start","run_id":run.id,"mode":mode,"work_mode":run.options["work_mode"],"read_only":run.read_only(),"full_access":run.full_access(),
        "computer":computer,
        "interactive":run.view.is_some() && run.options["scheduled"] != true,
        "config":{"model":model["model"],"qwen38":qwen,
        "context_window":model["context_window"],"max_output_tokens":model["max_output_tokens"],
        "reasoning_effort":run.options["reasoning_effort"],"reasoning_replay":if mode == "personal" {
            agent_models::deepseek_reasoning(model["endpoint"].as_str().unwrap_or(""), &selected_model, model["reasoning_profile"].as_str().unwrap_or(""))
        } else { model["reasoning_replay"] == true }},"prompt":run.options["user_input"]["prompt"],"attachments":run.options["user_input"]["attachments"],
        "office_attachments":office_attachments,
        "goal":conversation["goal"],"file_receipts":file_receipts,"project_available":run.options["project_root"].is_string(),
        "messages":messages,"capabilities":catalog,"plugins":plugins,
        "workspace_context":if computer {json!({})} else {agent_workspace::context(&resources)},
        "tool_connection":if school_enabled && !builtin_enabled { json!({"message":"本条消息未选择实习实践系统技能。"}) } else { session.status() }
    });
    let redactions: Vec<_> = omitted
        .iter()
        .filter(|item| {
            item["token"].as_str().is_some_and(|s| !s.is_empty())
                || item["env"].as_object().is_some_and(|env| !env.is_empty())
        })
        .collect();
    if !redactions.is_empty() {
        packet["plugin_redactions"] = json!(redactions
            .iter()
            .map(|item| json!({"token":item["token"], "env":item["env"]}))
            .collect::<Vec<_>>());
    }
    let sent = send(&mut stdin, &packet).await;
    sent?;
    drop(packet);
    let mut reader = BufReader::new(stdout);
    let mut rpc_count = 0usize;
    let mut subtasks: Vec<Value> = Vec::new();
    let mut plugin_secrets = Vec::new();
    loop {
        if run.cancel.is_cancelled() || connection.cancel.is_cancelled() {
            return Err("运行已停止；已发送的写请求请先核对结果".into());
        }
        let line = bounded_line(&mut reader)
            .await?
            .ok_or("Agent 进程意外结束，请检查完整安装包")?;
        let mut value: Value = serde_json::from_slice(&line).map_err(|_| "Agent 通道格式无效")?;
        let key = model["api_key"].as_str().unwrap_or("");
        let protected = if mode == "personal" {
            match value["type"].as_str() {
                Some("rpc") if matches!(value["method"].as_str(), Some("tool" | "confirm_mcp")) => {
                    value
                        .get_mut("params")
                        .and_then(|params| params.get_mut("arguments"))
                        .is_some_and(|arguments| agent_models::redact(arguments, key))
                }
                Some("tool_activity") => agent_models::redact(&mut value["label"], key),
                Some("goal") => agent_models::redact(&mut value["goal"], key),
                Some("subtasks") => {
                    for task in value["subtasks"].as_array_mut().into_iter().flatten() {
                        agent_models::redact(&mut task["task"], key);
                        if let Some(result) = task.get_mut("result") {
                            agent_models::redact(result, key);
                        }
                    }
                    false
                }
                Some("steered" | "checkpoint") => {
                    if value["type"] == "steered" {
                        agent_models::redact(&mut value["text"], key);
                    }
                    agent_models::redact_messages(&mut value["messages"], key);
                    false
                }
                Some("rpc")
                    if matches!(
                        value["method"].as_str(),
                        Some("project_file" | "office_read_attachment" | "computer_use")
                    ) =>
                {
                    agent_models::redact(&mut value["params"], key)
                }
                Some("done") => {
                    agent_models::redact(&mut value["answer"], key);
                    agent_models::redact_messages(&mut value["messages"], key);
                    false
                }
                Some("error") => agent_models::redact(&mut value["message"], key),
                _ => false,
            }
        } else {
            false
        };
        let in_subtask = subtasks
            .last()
            .is_some_and(|task| task["status"] == "running");
        match value["type"].as_str().unwrap_or("") {
            "ready" => (),
            "protected_env" => {
                let fields = value["fields"]
                    .as_array()
                    .filter(|fields| fields.len() == plugins.len() + redactions.len())
                    .ok_or("Agent 脱敏配置无效")?;
                plugin_secrets = plugins
                    .iter()
                    .chain(redactions.iter().copied())
                    .zip(fields)
                    .flat_map(|(plugin, fields)| {
                        plugin["token"].as_str().into_iter().chain(
                            fields
                                .as_array()
                                .into_iter()
                                .flatten()
                                .filter_map(|name| plugin["env"].get(name.as_str()?)?.as_str()),
                        )
                    })
                    .filter(|value| !value.is_empty())
                    .collect();
                plugin_secrets.sort_unstable_by_key(|key| std::cmp::Reverse(key.len()));
                plugin_secrets.dedup();
            }
            "steered" => {
                let id = &value["id"];
                let conversation_id = &run.options["conversation_id"];
                let mut queue = Queue::open(app, &run.scope)?;
                let position = queue.position(conversation_id, id)?;
                let mut history = {
                    let state = run.state.lock().map_err(|_| "Agent 状态不可用")?;
                    if !state["steering"].as_array().is_some_and(|items| {
                        items
                            .iter()
                            .any(|item| &item["id"] == id && item["status"] == "delivering")
                    }) {
                        return Err("转向消息与当前运行不匹配".into());
                    }
                    let mut history = state["history"].as_array().cloned().unwrap_or_default();
                    let text = state["text"].as_str().unwrap_or("");
                    if !text.is_empty()
                        || state["activity"]
                            .as_array()
                            .is_some_and(|items| !items.is_empty())
                    {
                        history.push(run.assistant_record(&state, text, Some("steered")));
                    }
                    history
                };
                history.push(json!({"role":"user","text":value["text"],"work_mode":run.options["work_mode"]}));
                limit_activity_history(&mut history);
                stored = agent_store::read_locked(app, &run.scope)?;
                let item = agent_workspace::conversation_mut(
                    &mut stored,
                    conversation_id.as_str().unwrap_or(""),
                )?;
                item["history"] = json!(history);
                item["messages"] = value["messages"].take();
                agent_store::write_locked(app, &run.scope, &stored)?;
                queue.turns.remove(position);
                queue.save(app)?;
                let mut state = run.state.lock().map_err(|_| "Agent 状态不可用")?;
                if let Some(item) = state["steering"]
                    .as_array_mut()
                    .and_then(|items| items.iter_mut().find(|item| item["id"] == value["id"]))
                {
                    item["status"] = json!("applied");
                    item.as_object_mut().unwrap().remove("prompt");
                }
                state["history"] = json!(history);
                state["text"] = json!("");
                state["activity"] = json!([]);
            }
            "usage" => update(run, json!({"usage":value["usage"],"stream_usage":null})),
            "subtasks" => {
                let tasks = value["subtasks"]
                    .as_array_mut()
                    .filter(|items| !items.is_empty() && items.len() <= 32)
                    .ok_or("子任务记录格式无效")?;
                subtasks = std::mem::take(tasks);
                update(run, json!({"subtasks":subtasks}));
            }
            "goal" | "checkpoint"
                if value["type"] == "checkpoint" || run.options["work_mode"] == "goal" =>
            {
                stored = agent_workspace::normalize(
                    &run.scope,
                    agent_store::read_locked(app, &run.scope)?,
                );
                let item = agent_workspace::conversation_mut(
                    &mut stored,
                    run.options["conversation_id"].as_str().unwrap_or(""),
                )?;
                if value["type"] == "checkpoint" {
                    item["messages"] = value["messages"].take();
                    update(run, json!({"text":""}));
                } else {
                    for field in ["status", "steps", "note"] {
                        item["goal"][field] = value["goal"][field].clone();
                    }
                    update(run, json!({"goal":item["goal"]}));
                }
                agent_store::write_locked(app, &run.scope, &stored)?;
            }
            "tools" => update(
                run,
                json!({"tool_registration":{"school_capability":value["school_capability"],"capability_count":value["capability_count"],"tool_names":value["tool_names"]}}),
            ),
            "tool_dispatch" => update(
                run,
                json!({"tool_dispatch":{"school_capability":value["school_capability"],"tool_count":value["tool_count"]}}),
            ),
            "tool_activity" => run.tool_activity(&value),
            "rpc" => {
                if value["id"]
                    .as_str()
                    .is_none_or(|id| uuid::Uuid::parse_str(id).is_err())
                {
                    return Err("Agent 请求标识无效".into());
                }
                if protected
                    && matches!(
                        value["method"].as_str(),
                        Some(
                            "tool"
                                | "confirm_mcp"
                                | "project_file"
                                | "office_read_attachment"
                                | "computer_use"
                        )
                    )
                {
                    return Err("工具参数包含受保护凭据，未执行，请移除凭据后重试".into());
                }
                if value["method"] == "take_steering" {
                    let messages = take_steering(
                        run,
                        key,
                        value["params"]["closing"] == true,
                        value["params"]["accept"] == true,
                    )?;
                    send(
                        &mut stdin,
                        &json!({"type":"rpc_result","id":value["id"],"result":messages}),
                    )
                    .await?;
                    continue;
                }
                rpc_count += 1;
                if rpc_count > 44 {
                    return Err("Agent 调用次数达到上限".into());
                }
                if (value["method"] == "personal_model" && mode == "personal")
                    || (value["method"] == "model" && mode == "school")
                {
                    if let Some(current) = &frame {
                        if in_subtask || run.interaction_ended() {
                            return Err("电脑操作已停止。".into());
                        }
                        current.attach(&mut value["params"]["body"])?;
                    }
                    let streaming = mode == "personal" || model["streaming"] == true;
                    let segment = value["params"]["segment"].as_u64().unwrap_or(1);
                    let previous = if segment > 1 {
                        if mode != "school"
                            || computer
                            || in_subtask
                            || segment > 4
                            || value["params"]["body"]["tools"].is_array()
                        {
                            return Err("仅允许续写学校模型的纯文本回复".into());
                        }
                        run.checkpoint(app)?
                    } else {
                        String::new()
                    };
                    let mut generation =
                        run.state.lock().map_err(|_| "Agent 状态不可用")?["generation"].clone();
                    generation["segment"] = json!(segment);
                    generation["compacted"] = json!(
                        generation["compacted"] == true || value["params"]["compacted"] == true
                    );
                    generation["model_started_at"] = json!(now());
                    generation["relay_at"] = Value::Null;
                    generation["model_updated_at"] = Value::Null;
                    update(
                        run,
                        json!({"tool_status":if streaming {"等待模型响应"}else{"等待完整回复"},
                            "generation":generation,
                            "model_round":(streaming && !in_subtask).then_some(rpc_count),
                            "stream_revision":0,"thought_preview":null,"stream_usage":null}),
                    );
                    let progress = |part: agent_models::Progress<'_>| {
                        if !in_subtask {
                            run.model_progress(rpc_count, &previous, part, &plugin_secrets);
                        }
                    };
                    let inference = async {
                        let body = &value["params"]["body"];
                        if mode == "personal" {
                            match agent_models::complete(&model, body, &run.cancel, progress).await
                            {
                                Ok(result) => json!({"type":"rpc_result","result":result}),
                                Err(failure) => failure.reply(),
                            }
                        } else {
                            let input = json!({"revision":revision,"body":body});
                            if streaming {
                                let stream = async {
                                    let _session = connection.session_lock.read().await;
                                    let response =
                                        school_api::client_agent_stream(connection, &input).await?;
                                    Ok::<_, String>(
                                        agent_models::receive(
                                            response,
                                            "",
                                            school_format,
                                            progress,
                                        )
                                        .await,
                                    )
                                };
                                let result = tokio::select! { biased;
                                    _ = run.cancel.cancelled() => return json!({"type":"rpc_result","error":true}),
                                    _ = connection.cancel.cancelled() => return json!({"type":"rpc_result","error":true}),
                                    result = stream => result,
                                };
                                match result {
                                    Ok(Ok(result)) => {
                                        return json!({"type":"rpc_result","result":result})
                                    }
                                    Ok(Err(failure)) if failure.unsupported_stream() => {
                                        progress(agent_models::Progress::Buffered);
                                    }
                                    Ok(Err(failure)) => return failure.reply(),
                                    Err(message) => {
                                        return json!({"type":"rpc_result","error":message})
                                    }
                                }
                            }
                            match agent_post(connection, run, "api/client-agent/model", &input)
                                .await
                            {
                                Ok(result) => {
                                    match agent_models::finish_reply(
                                        &result,
                                        "",
                                        school_format,
                                        progress,
                                    ) {
                                        Ok(result) => json!({"type":"rpc_result","result":result}),
                                        Err(failure) => failure.reply(),
                                    }
                                }
                                Err(message) => json!({"type":"rpc_result","error":message}),
                            }
                        }
                    };
                    let mut reply = if value["params"]["steerable"] == true {
                        tokio::pin!(inference);
                        loop {
                            let notified = run.steering_changed.notified();
                            let messages = take_steering(run, key, false, true)?;
                            if !messages.is_empty() {
                                break json!({"type":"rpc_result","steering":messages});
                            }
                            tokio::select! { biased;
                                _ = notified => continue,
                                reply = &mut inference => break reply,
                            }
                        }
                    } else {
                        inference.await
                    };
                    update(
                        run,
                        json!({"model_round":null,"thought_preview":null,"stream_usage":null}),
                    );
                    if !previous.is_empty() {
                        if let Some(content) =
                            reply.pointer_mut("/result/choices/0/message/content")
                        {
                            if let Some(text) = content.as_str() {
                                let extra = continuation_tail(&previous, text, true);
                                if previous.len() + extra.len() > REPLY_LIMIT {
                                    return Err(
                                        "回复已达到本机单条容量上限，可发送“继续”接着回答。".into(),
                                    );
                                }
                                *content = json!(extra);
                            }
                        }
                    }
                    reply["id"] = value["id"].clone();
                    send(&mut stdin, &reply).await?;
                    continue;
                }
                run.tool_phase("running");
                if computer {
                    if value["method"] != "computer_use"
                        || in_subtask
                        || run.read_only()
                        || run.interaction_ended()
                    {
                        return Err("电脑操作仅允许对当前授权窗口执行单步操作。".into());
                    }
                    let current = frame.take().ok_or("本轮没有获准的窗口截图。")?;
                    let next = run
                        .computer_frame(Some((current, &value["params"])))
                        .await?;
                    send(&mut stdin,&json!({"type":"rpc_result","id":value["id"],"result":{"frame":next.number}})).await?;
                    frame = Some(next);
                    continue;
                }
                let result = match value["method"].as_str().unwrap_or("") {
                    "project_guide" if builtin_enabled => {
                        crate::project_guides::query(&value["params"], &catalog, in_subtask)
                    }
                    "confirm_mcp" if !in_subtask && !run.read_only() => {
                        approve_mcp_call(run, &resources["plugins"], &value["params"]).await
                    }
                    "project_file"
                        if !in_subtask
                            || matches!(
                                value["params"]["action"].as_str(),
                                Some("list" | "read")
                            ) =>
                    {
                        project_file(app, run, &value["params"], &resources).await
                    }
                    "office_read_attachment" if !run.interaction_ended() => {
                        let params = &value["params"];
                        match run
                            .office_files
                            .iter()
                            .find(|file| params["attachment_id"] == file.id)
                            .cloned()
                        {
                            Some(file) => {
                                let params = params.clone();
                                let mut page =
                                    tokio::task::spawn_blocking(move || file.read(&params))
                                        .await
                                        .map_err(|_| "无法读取办公附件")?;
                                if let Ok(value) = &mut page {
                                    if mode == "personal" {
                                        agent_models::redact(value, key);
                                    }
                                }
                                page
                            }
                            None => Err("本轮没有授权读取这个附件，请在当前会话中重新添加".into()),
                        }
                    }
                    "tool" => {
                        let outcome = call_tool(
                            app,
                            connection,
                            run,
                            &client,
                            &mut session,
                            &catalog,
                            &mut task_catalog,
                            &value["params"],
                            in_subtask,
                        )
                        .await;
                        update(run, json!({"tool_connection":session.status()}));
                        outcome
                    }
                    _ => Err("Agent 请求了未开放的本机功能".into()),
                };
                let reply = match result {
                    Ok(value) => json!({"type":"rpc_result","result":value}),
                    Err(message) => json!({"type":"rpc_result","error":message}),
                };
                let mut reply = reply;
                reply["id"] = value["id"].clone();
                send(&mut stdin, &reply).await?;
            }
            "done" => {
                if run.cancel.is_cancelled() || connection.cancel.is_cancelled() {
                    return Err("Agent 已停止".into());
                }
                let answer = value["answer"].as_str().unwrap_or("");
                if answer.len() > REPLY_LIMIT || !value["messages"].is_array() {
                    return Err("Agent 会话响应无效".into());
                }
                let (mut history, mut reply) = {
                    let state = run.state.lock().map_err(|_| "Agent 状态不可用")?;
                    (
                        state["history"].as_array().cloned().unwrap_or_default(),
                        run.assistant_record(&state, answer, None),
                    )
                };
                if !subtasks.is_empty() {
                    reply["subtasks"] = json!(subtasks);
                }
                history.push(reply);
                limit_activity_history(&mut history);
                if mode == "personal" {
                    for item in &mut history {
                        agent_models::redact(&mut item["text"], key);
                    }
                }
                stored = agent_workspace::normalize(
                    &run.scope,
                    agent_store::read_locked(app, &run.scope)?,
                );
                agent_workspace::complete(
                    &mut stored,
                    run.options["conversation_id"].as_str().unwrap_or(""),
                    mode,
                    actual_profile,
                    &selected_model,
                    run.options["context_revision"].as_str().unwrap_or(""),
                    value["messages"].clone(),
                    json!(history),
                )?;
                agent_store::write_locked(app, &run.scope, &stored)?;
                let _ = tokio::time::timeout(Duration::from_secs(3), child.wait()).await;
                return Ok(json!({"answer":answer,"history":history}));
            }
            "error" => {
                return Err(value["message"]
                    .as_str()
                    .unwrap_or("Agent 运行失败")
                    .chars()
                    .take(400)
                    .collect())
            }
            _ => return Err("Agent 通道事件未支持".into()),
        }
    }
}

async fn call_tool(
    app: &AppHandle,
    connection: &Connection,
    run: &Run,
    client: &reqwest::Client,
    session: &mut Tools,
    catalog: &Value,
    task_catalog: &mut Option<Value>,
    params: &Value,
    in_subtask: bool,
) -> Result<Value, String> {
    let id = params["capability_id"].as_str().ok_or("工具标识无效")?;
    let cap = catalog
        .as_array()
        .and_then(|items| items.iter().find(|c| c["id"] == id))
        .ok_or("当前账号未开放该工具")?;
    if in_subtask
        && (cap["kind"] != "read" || cap["phase"] != "B" || cap["confirmation_required"] == true)
    {
        return Err("子智能体仅可使用已授权且无需确认的只读查询".into());
    }
    if !matches!(cap["phase"].as_str(), Some("B" | "C"))
        || cap["available"] != true
        || (cap["phase"] == "C" && cap["confirmation_required"] != true)
    {
        return Err("该工具尚未开放".into());
    }
    let args = params["arguments"].as_object().ok_or("工具参数无效")?;
    let allowed: Vec<&str> = cap["parameters"]
        .as_array()
        .map(|p| p.iter().filter_map(|v| v["name"].as_str()).collect())
        .unwrap_or_default();
    if args.keys().any(|key| !allowed.contains(&key.as_str())) {
        return Err("工具包含未开放的参数".into());
    }
    if session.blocked {
        return Err("业务工具连接已失效，请重新连接".into());
    }
    let write = cap["kind"] == "write";
    if write && run.read_only() {
        return Err("当前模式只允许读取学校业务数据".into());
    }
    if task_catalog.is_none() {
        *task_catalog = Some(tools(connection, run, session, client, true).await?);
    }
    if !task_catalog
        .as_ref()
        .and_then(Value::as_array)
        .is_some_and(|items| items.contains(cap))
    {
        return Err("学校工具权限或参数已变化，请重新发送任务以读取最新目录".into());
    }
    if cap["phase"] == "C" {
        return call_confirmed_tool(app, connection, run, client, session, cap, params).await;
    }
    let label = cap["label"].as_str().unwrap_or(id);
    update(
        run,
        json!({"tool_status":format!("{}：{label}",if write {"等待确认"} else {"正在查询"})}),
    );
    if write {
        if format!("{:#}", params["arguments"]).len() > 16000 {
            return Err("写操作参数过长，无法完整确认，请拆分后处理".into());
        }
        let preview = crate::agent_confirmation::preview(&params["arguments"]);
        let description =
            format!("功能：{id}\n\n参数：\n{preview}\n\n允许后会立即向学校提交本次写入。");
        if !run.confirm(label, description).await? {
            run.cancel.cancel();
            return Err("已拒绝本次写操作".into());
        }
    }
    if run.cancel.is_cancelled()
        || connection.cancel.is_cancelled()
        || write && run.interaction_ended()
    {
        return Err("运行已停止，未提交本次请求".into());
    }
    update(run, json!({"tool_status":format!("正在执行：{label}")}));
    if write {
        update(run, json!({"business_write_pending":true}));
    }
    let result = cli(
        client,
        connection,
        &session.access,
        cap["method"].as_str().ok_or("工具方法无效")?,
        cap["path"].as_str().ok_or("工具路径无效")?,
        &params["arguments"],
        &session.task,
        write,
    )
    .await;
    update(run, json!({"business_write_pending":false}));
    if result.is_err() {
        if write {
            session.paused();
            run.cancel.cancel();
        } else {
            session.connection = json!({"state":"idle","stage":"call","error":"business_read_failed","message":"上次查询未完成，将自动核对连接。","action":"retry","can_manage_cli":session.connection["can_manage_cli"]});
        }
        update(run, json!({"tool_connection":session.status()}));
    }
    result
}
