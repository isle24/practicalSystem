#[cfg(target_os = "windows")]
#[path = "diagnostics/windows.rs"]
mod windows;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::VecDeque,
    path::PathBuf,
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

const MAX_EVENTS: usize = 4096;

#[derive(Default)]
pub struct Diagnostics {
    recording: Mutex<Option<Recording>>,
}

#[derive(Serialize)]
struct Recording {
    started_at_ms: u64,
    stopped_at_ms: Option<u64>,
    dropped: usize,
    events: VecDeque<Entry>,
}

#[derive(Serialize)]
struct Entry {
    time_ms: u64,
    source: &'static str,
    #[serde(flatten)]
    detail: Value,
}

#[derive(Serialize)]
pub struct Status {
    recording: bool,
    events: usize,
    dropped: usize,
    can_export: bool,
    saved: bool,
}

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum Action {
    Status,
    OpenTools,
    Start,
    Stop,
    Export,
    Event { event: BrowserEvent },
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum BrowserEvent {
    Exception {
        name: ExceptionName,
        file: Option<String>,
        line: Option<u32>,
        column: Option<u32>,
        unhandled_promise: bool,
    },
    ResourceError {
        resource: ResourceType,
    },
    Wecom {
        state: WecomState,
    },
    SchoolConnection {
        result: ConnectionResult,
    },
}

#[derive(Deserialize, Serialize)]
pub enum ExceptionName {
    Error,
    TypeError,
    ReferenceError,
    SyntaxError,
    RangeError,
    DOMException,
    Unknown,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ResourceType {
    Script,
    Style,
    Image,
    Frame,
    Other,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum WecomState {
    Ready,
    DesktopAvailable,
    DesktopOffline,
    Unavailable,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ConnectionResult {
    Started,
    Opened,
    Failed,
}

pub fn record(app: &AppHandle, source: &'static str, detail: Value) {
    let state = app.state::<Diagnostics>();
    let Ok(mut guard) = state.recording.lock() else {
        return;
    };
    let Some(recording) = guard
        .as_mut()
        .filter(|capture| capture.stopped_at_ms.is_none())
    else {
        return;
    };
    if recording.events.len() == MAX_EVENTS {
        recording.events.pop_front();
        recording.dropped += 1;
    }
    recording.events.push_back(Entry {
        time_ms: now_ms(),
        source,
        detail,
    });
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn status(app: &AppHandle, saved: bool) -> Result<Status, String> {
    let state = app.state::<Diagnostics>();
    let guard = state.recording.lock().map_err(|_| "诊断状态不可用")?;
    let mut value = Status {
        recording: false,
        events: 0,
        dropped: 0,
        can_export: false,
        saved,
    };
    if let Some(capture) = guard.as_ref() {
        value.recording = capture.stopped_at_ms.is_none();
        value.events = capture.events.len();
        value.dropped = capture.dropped;
        value.can_export = !value.recording;
    }
    Ok(value)
}

pub fn active_recording(app: &AppHandle) -> Option<u64> {
    app.state::<Diagnostics>()
        .recording
        .lock()
        .ok()?
        .as_ref()
        .filter(|recording| recording.stopped_at_ms.is_none())
        .map(|recording| recording.started_at_ms)
}

fn sync_status(app: &AppHandle) {
    if let Ok(payload) = status(app, false)
        .and_then(|value| serde_json::to_string(&value).map_err(|_| "诊断状态不可用".into()))
    {
        for label in ["connection", "school"] {
            if let Some(window) = app.get_webview_window(label) {
                let _ = window.eval(format!("window.dispatchEvent(new CustomEvent('practical-diagnostics-change', {{detail:{payload}}}));"));
            }
        }
    }
}

pub fn request_group(path: &str) -> &'static str {
    match path {
        crate::gateway::WECHAT_PANEL_PATH => "wecom_panel",
        "/api/auth/wechat-login/create" => "wecom_create",
        "/api/auth/wechat-login/status" => "wecom_status",
        "/api/auth/wechat-login/consume" => "wecom_consume",
        p if p.starts_with("/api/auth/iam/") => "iam",
        p if p.starts_with("/api/auth/") => "school_auth",
        p if p.starts_with("/api/") => "school_api",
        p if p.starts_with("/files/") => "school_files",
        _ => "web_resource",
    }
}

fn safe_asset(file: &str) -> bool {
    file.len() <= 140
        && file.rsplit_once('.').is_some_and(|(name, extension)| {
            !name.is_empty()
                && matches!(extension, "js" | "mjs" | "css")
                && name
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
        })
}

#[tauri::command]
pub async fn connection_diagnostics(
    window: WebviewWindow,
    input: Action,
) -> Result<Status, String> {
    crate::require_connection(&window)?;
    action(window, input).await
}

pub async fn action(window: WebviewWindow, input: Action) -> Result<Status, String> {
    let app = window.app_handle();
    let source = if window.label() == "school" {
        "school"
    } else {
        "connection"
    };
    let state = app.state::<Diagnostics>();
    let mut saved = false;
    match input {
        Action::Status => {}
        Action::OpenTools => open_tools(window.clone()).await?,
        Action::Start => {
            let mut guard = state.recording.lock().map_err(|_| "诊断状态不可用")?;
            if guard
                .as_ref()
                .is_none_or(|capture| capture.stopped_at_ms.is_some())
            {
                *guard = Some(Recording {
                    started_at_ms: now_ms(),
                    stopped_at_ms: None,
                    dropped: 0,
                    events: VecDeque::new(),
                });
                drop(guard);
                record(app, source, json!({"kind": "recording_started"}));
                #[cfg(target_os = "windows")]
                for label in ["connection", "school"] {
                    if let Some(window) = app.get_webview_window(label) {
                        attach(&window);
                    }
                }
                sync_status(app);
            }
        }
        Action::Stop => {
            let mut guard = state.recording.lock().map_err(|_| "诊断状态不可用")?;
            if let Some(capture) = guard
                .as_mut()
                .filter(|capture| capture.stopped_at_ms.is_none())
            {
                capture.stopped_at_ms = Some(now_ms());
                #[cfg(target_os = "windows")]
                let id = capture.started_at_ms;
                drop(guard);
                #[cfg(target_os = "windows")]
                let _ = app.run_on_main_thread(move || windows::stop(id));
                sync_status(app);
            }
        }
        Action::Export => {
            let (filename, contents) = {
                let guard = state.recording.lock().map_err(|_| "诊断状态不可用")?;
                let capture = guard
                    .as_ref()
                    .filter(|capture| capture.stopped_at_ms.is_some())
                    .ok_or("结束记录后才能保存日志包")?;
                let contents = serde_json::to_vec_pretty(&json!({
                    "schema_version": 1, "client_version": env!("CARGO_PKG_VERSION"),
                    "platform": std::env::consts::OS, "architecture": std::env::consts::ARCH,
                    "recording": capture,
                }))
                .map_err(|_| "无法生成诊断日志")?;
                (
                    format!("practical-diagnostics-{}.zip", capture.started_at_ms),
                    contents,
                )
            };
            let mut picker = app
                .dialog()
                .file()
                .set_parent(&window)
                .set_title("保存客户端诊断日志")
                .add_filter("ZIP", &["zip"])
                .set_file_name(&filename);
            if let Ok(dir) = app.path().download_dir() {
                picker = picker.set_directory(dir);
            }
            let (send, receive) = tokio::sync::oneshot::channel();
            picker.save_file(move |file| {
                let _ = send.send(file);
            });
            if let Some(file) = receive.await.map_err(|_| "无法选择日志保存位置")? {
                let path = file.into_path().map_err(|_| "日志包须保存到本机文件夹")?;
                tokio::task::spawn_blocking(move || write_archive(path, &contents))
                    .await
                    .map_err(|_| "无法写入日志包")??;
                saved = true;
            }
        }
        Action::Event { event } => {
            let detail = match event {
                BrowserEvent::Exception {
                    name,
                    file,
                    line,
                    column,
                    unhandled_promise,
                } => json!({
                    "kind": "page_exception", "name": name, "file": file.filter(|file| safe_asset(file)),
                    "line": line, "column": column, "unhandled_promise": unhandled_promise,
                }),
                BrowserEvent::ResourceError { resource } => {
                    json!({"kind": "resource_error", "resource": resource})
                }
                BrowserEvent::Wecom { state } => json!({"kind": "wecom_panel", "state": state}),
                BrowserEvent::SchoolConnection { result } => {
                    json!({"kind": "school_connection", "result": result})
                }
            };
            record(app, source, detail);
        }
    }
    status(app, saved)
}

fn write_archive(path: PathBuf, contents: &[u8]) -> Result<(), String> {
    use std::io::Write;
    let error = "无法写入诊断日志包，请选择可写的文件夹";
    let parent = path.parent().ok_or(error)?;
    let mut temp = tempfile::NamedTempFile::new_in(parent).map_err(|_| error)?;
    let mut zip = zip::ZipWriter::new(temp.as_file_mut());
    zip.start_file(
        "diagnostics.json",
        zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated),
    )
    .map_err(|_| error)?;
    zip.write_all(contents).map_err(|_| error)?;
    zip.finish()
        .map_err(|_| error)?
        .sync_all()
        .map_err(|_| error)?;
    temp.persist(path).map_err(|_| error)?;
    Ok(())
}

async fn open_tools(window: WebviewWindow) -> Result<(), String> {
    let app = window.app_handle().clone();
    let target = window.clone();
    let (send, receive) = tokio::sync::oneshot::channel();
    window
        .with_webview(move |view| {
            let result =
                if crate::current_school_locked(&app) || !target.is_focused().unwrap_or(false) {
                    Err("请在当前未锁定的客户端窗口打开开发者工具")
                } else {
                    #[cfg(target_os = "windows")]
                    let result = windows::open_tools(&target, &view);
                    #[cfg(target_os = "linux")]
                    let result = linux_tools(&view, true);
                    #[cfg(target_os = "macos")]
                    let result = {
                        macos_developer_extras(&view, true);
                        target.open_devtools();
                        Ok(())
                    };
                    result
                };
            let _ = send.send(result);
        })
        .map_err(|_| "无法打开开发者工具")?;
    receive
        .await
        .map_err(|_| "无法打开开发者工具")?
        .map_err(str::to_owned)
}

#[cfg(target_os = "macos")]
fn macos_developer_extras(view: &tauri::webview::PlatformWebview, enabled: bool) {
    use objc2::{msg_send, rc::Retained, runtime::AnyObject};
    use objc2_foundation::{ns_string, NSNumber};
    unsafe {
        let webview = &*view.inner().cast::<AnyObject>();
        let configuration: Retained<AnyObject> = msg_send![webview, configuration];
        let preferences: Retained<AnyObject> = msg_send![&configuration, preferences];
        let value = NSNumber::numberWithBool(enabled);
        let _: () = msg_send![&preferences, setValue: &*value, forKey: ns_string!("developerExtrasEnabled")];
    }
}

#[cfg(target_os = "linux")]
fn linux_tools(view: &tauri::webview::PlatformWebview, open: bool) -> Result<(), &'static str> {
    use webkit2gtk::{SettingsExt, WebInspectorExt, WebViewExt};
    let webview = view.inner();
    let settings = webview.settings().ok_or("无法读取网页引擎设置")?;
    let inspector = webview.inspector().ok_or("网页引擎未提供开发者工具")?;
    if open {
        settings.set_enable_developer_extras(true);
        inspector.show();
    } else {
        inspector.close();
        settings.set_enable_developer_extras(false);
    }
    Ok(())
}

pub fn close_tools(app: &AppHandle, label: &'static str) {
    #[cfg(target_os = "windows")]
    let _ = app.run_on_main_thread(move || windows::close_tools(label));
    #[cfg(not(target_os = "windows"))]
    if let Some(window) = app.get_webview_window(label) {
        #[cfg(target_os = "macos")]
        window.close_devtools();
        let _ = window.with_webview(|view| {
            #[cfg(target_os = "macos")]
            macos_developer_extras(&view, false);
            #[cfg(target_os = "linux")]
            let _ = linux_tools(&view, false);
        });
    }
}

#[cfg(target_os = "windows")]
pub fn attach(window: &WebviewWindow) {
    let app = window.app_handle().clone();
    let source = if window.label() == "school" {
        "school"
    } else {
        "connection"
    };
    if let Some(id) = active_recording(&app) {
        let _ = window.with_webview(move |view| {
            if active_recording(&app) == Some(id) {
                windows::start(app, source, id, &view);
            }
        });
    }
}

#[cfg(target_os = "windows")]
pub use windows::forget;
