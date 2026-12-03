use super::{active_recording, record, request_group};
use serde_json::{json, Value};
use std::{cell::RefCell, collections::HashMap, rc::Rc, time::Instant};
use tauri::{webview::PlatformWebview, AppHandle, Manager, WebviewWindow};
use url::Url;
use webview2_com::{
    take_pwstr, CallDevToolsProtocolMethodCompletedHandler,
    DevToolsProtocolEventReceivedEventHandler,
    Microsoft::Web::WebView2::Win32::{
        ICoreWebView2, ICoreWebView2DevToolsProtocolEventReceivedEventArgs2,
        ICoreWebView2DevToolsProtocolEventReceiver, ICoreWebView2_11,
    },
};
use windows_core::{Interface, HSTRING, PWSTR};
use windows_sys::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{
        EnumWindows, GetWindowTextLengthW, GetWindowThreadProcessId, PostMessageW, WM_CLOSE,
    },
};

const AUTO_ATTACH: &str = r#"{"autoAttach":true,"waitForDebuggerOnStart":false,"flatten":true,"filter":[{"type":"iframe"},{"exclude":true}]}"#;
const AUTO_DETACH: &str = r#"{"autoAttach":false,"waitForDebuggerOnStart":false,"flatten":true}"#;
const NETWORK_ENABLE: &str = r#"{"maxPostDataSize":0}"#;

thread_local! {
    static PROBES: RefCell<HashMap<&'static str, Probe>> = RefCell::new(HashMap::new());
    static INSPECTED: RefCell<HashMap<String, ICoreWebView2>> = RefCell::new(HashMap::new());
}

struct Probe {
    id: u64,
    view: ICoreWebView2,
    listeners: Vec<(ICoreWebView2DevToolsProtocolEventReceiver, i64)>,
}

impl Drop for Probe {
    fn drop(&mut self) {
        for (receiver, token) in self.listeners.drain(..) {
            let _ = unsafe { receiver.remove_DevToolsProtocolEventReceived(token) };
        }
        let _ = call(&self.view, None, "Target.setAutoAttach", AUTO_DETACH, None);
        let _ = call(&self.view, None, "Network.disable", "{}", None);
    }
}

struct Request {
    group: &'static str,
    port: Option<u16>,
    started: Instant,
    status: Option<u16>,
}

pub(super) fn open_tools(
    window: &WebviewWindow,
    view: &PlatformWebview,
) -> Result<(), &'static str> {
    if crate::current_school_locked(window.app_handle()) {
        return Err("请在客户端解锁后打开开发者工具");
    }
    let error = "无法打开 WebView2 开发者工具";
    let core = unsafe { view.controller().CoreWebView2() }.map_err(|_| error)?;
    unsafe { core.OpenDevToolsWindow() }.map_err(|_| error)?;
    INSPECTED.with(|views| {
        views.borrow_mut().insert(window.label().to_owned(), core);
    });
    Ok(())
}

pub(super) fn close_tools(label: &str) {
    let view = INSPECTED.with(|views| views.borrow_mut().remove(label));
    if let Some(view) = view {
        let mut browser_pid = 0;
        unsafe {
            if view.BrowserProcessId(&mut browser_pid).is_ok() && browser_pid != 0 {
                EnumWindows(Some(close_browser_window), browser_pid as isize);
            }
        }
    }
}

unsafe extern "system" fn close_browser_window(window: HWND, browser_pid: isize) -> i32 {
    let mut pid = 0;
    GetWindowThreadProcessId(window, &mut pid);
    // 调试窗口由 WebView2 浏览器进程拥有，主窗口由实践系统进程拥有。
    if pid as isize == browser_pid && GetWindowTextLengthW(window) > 0 {
        PostMessageW(window, WM_CLOSE, 0, 0);
    }
    1
}

pub fn forget(label: &str) {
    close_tools(label);
    PROBES.with(|probes| {
        probes.borrow_mut().remove(label);
    });
}

pub(super) fn stop(id: u64) {
    PROBES.with(|probes| probes.borrow_mut().retain(|_, probe| probe.id != id));
}

pub(super) fn start(app: AppHandle, source: &'static str, id: u64, view: &PlatformWebview) {
    if PROBES.with(|probes| {
        probes
            .borrow()
            .get(source)
            .is_some_and(|probe| probe.id == id)
    }) {
        return;
    }
    PROBES.with(|probes| {
        probes.borrow_mut().remove(source);
    });
    let mut runtime = PWSTR::null();
    if unsafe { view.environment().BrowserVersionString(&mut runtime) }.is_ok() {
        let version = take_pwstr(runtime);
        if version.len() <= 32 && version.bytes().all(|c| c.is_ascii_digit() || c == b'.') {
            record(
                &app,
                source,
                json!({"kind": "webview2_runtime", "version": version}),
            );
        }
    }
    match subscribe(&app, source, id, view) {
        Ok(probe) => PROBES.with(|probes| {
            probes.borrow_mut().insert(source, probe);
        }),
        Err(_) => record(
            &app,
            source,
            json!({"kind": "webview2_capture_unavailable"}),
        ),
    }
}

fn subscribe(
    app: &AppHandle,
    source: &'static str,
    id: u64,
    view: &PlatformWebview,
) -> windows_core::Result<Probe> {
    let view = unsafe { view.controller().CoreWebView2()? };
    let mut probe = Probe {
        id,
        view,
        listeners: Vec::new(),
    };
    let requests = Rc::new(RefCell::new(HashMap::<(String, String), Request>::new()));
    for event in [
        "Target.attachedToTarget",
        "Network.requestWillBeSent",
        "Network.responseReceived",
        "Network.loadingFinished",
        "Network.loadingFailed",
    ] {
        let receiver = unsafe {
            probe
                .view
                .GetDevToolsProtocolEventReceiver(&HSTRING::from(event))?
        };
        let app = app.clone();
        let requests = requests.clone();
        let handler = DevToolsProtocolEventReceivedEventHandler::create(Box::new(
            move |sender, args| {
                if active_recording(&app) != Some(id) {
                    return Ok(());
                }
                let Some(args) = args else { return Ok(()) };
                let mut payload = PWSTR::null();
                unsafe {
                    args.ParameterObjectAsJson(&mut payload)?;
                }
                let Ok(params) = serde_json::from_str::<Value>(&take_pwstr(payload)) else {
                    return Ok(());
                };
                if event == "Target.attachedToTarget" {
                    if let (Some(sender), Some(session)) = (sender, params["sessionId"].as_str()) {
                        let capture = Some((&app, source, id));
                        let enabled = call(
                            &sender,
                            Some(session),
                            "Network.enable",
                            NETWORK_ENABLE,
                            capture,
                        );
                        let attached = call(
                            &sender,
                            Some(session),
                            "Target.setAutoAttach",
                            AUTO_ATTACH,
                            capture,
                        );
                        if enabled.is_err() || attached.is_err() {
                            record(
                                &app,
                                source,
                                json!({"kind": "webview2_frame_capture_unavailable"}),
                            );
                        }
                    }
                    return Ok(());
                }
                let Some(request_id) = params["requestId"].as_str() else {
                    return Ok(());
                };
                let mut session = PWSTR::null();
                if let Ok(frame_args) =
                    args.cast::<ICoreWebView2DevToolsProtocolEventReceivedEventArgs2>()
                {
                    unsafe {
                        frame_args.SessionId(&mut session)?;
                    }
                }
                let key = (take_pwstr(session), request_id.to_owned());
                let mut requests = requests.borrow_mut();
                match event {
                    "Network.requestWillBeSent" => {
                        let Some(address) = params["request"]["url"].as_str() else {
                            return Ok(());
                        };
                        if let Some(request) = request(address) {
                            if requests.len() >= 4096 {
                                requests.clear();
                            }
                            requests.insert(key, request);
                        }
                    }
                    "Network.responseReceived" => {
                        let response = &params["response"];
                        if !requests.contains_key(&key) {
                            if let Some(request) = response["url"].as_str().and_then(request) {
                                requests.insert(key.clone(), request);
                            }
                        }
                        if let Some(request) = requests.get_mut(&key) {
                            request.status = response["status"]
                                .as_u64()
                                .filter(|code| (100..600).contains(code))
                                .map(|code| code as u16);
                        }
                    }
                    _ => {
                        if let Some(request) = requests.remove(&key) {
                            let error = params["errorText"].as_str().filter(|code| {
                                code.strip_prefix("net::ERR_").is_some_and(|suffix| {
                                    !suffix.is_empty()
                                        && suffix.len() <= 72
                                        && suffix.bytes().all(|c| {
                                            c.is_ascii_uppercase()
                                                || c.is_ascii_digit()
                                                || c == b'_'
                                        })
                                })
                            });
                            let blocked = params["blockedReason"]
                                .as_str()
                                .filter(|name| protocol_name(name));
                            let cors = params["corsErrorStatus"]["corsError"]
                                .as_str()
                                .filter(|name| protocol_name(name));
                            if event == "Network.loadingFailed"
                                || request.group != "web_resource"
                                || request.status.is_some_and(|code| code >= 400)
                            {
                                record(
                                    &app,
                                    source,
                                    json!({
                                        "kind": "webview2_request", "group": request.group, "port": request.port,
                                        "status": request.status, "failed": event == "Network.loadingFailed",
                                        "error": error, "blocked": blocked, "cors_error": cors,
                                        "duration_ms": request.started.elapsed().as_millis() as u64,
                                    }),
                                );
                            }
                        }
                    }
                }
                Ok(())
            },
        ));
        let mut token = 0;
        unsafe {
            receiver.add_DevToolsProtocolEventReceived(&handler, &mut token)?;
        }
        probe.listeners.push((receiver, token));
    }
    let capture = Some((app, source, id));
    call(&probe.view, None, "Network.enable", NETWORK_ENABLE, capture)?;
    call(
        &probe.view,
        None,
        "Target.setAutoAttach",
        AUTO_ATTACH,
        capture,
    )?;
    Ok(probe)
}

fn call(
    view: &ICoreWebView2,
    session: Option<&str>,
    method: &'static str,
    params: &str,
    capture: Option<(&AppHandle, &'static str, u64)>,
) -> windows_core::Result<()> {
    let capture = capture.map(|(app, source, id)| (app.clone(), source, id));
    let child_frame = session.is_some();
    let completed = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(
        move |result, _| {
            if result.is_err() {
                if let Some((app, source, id)) = &capture {
                    if active_recording(app) == Some(*id) {
                        record(
                            app,
                            source,
                            json!({"kind": "webview2_capture_command_failed", "command": method, "child_frame": child_frame}),
                        );
                    }
                }
            }
            Ok(())
        },
    ));
    let method = HSTRING::from(method);
    let params = HSTRING::from(params);
    unsafe {
        if let Some(session) = session {
            view.cast::<ICoreWebView2_11>()?
                .CallDevToolsProtocolMethodForSession(
                    &HSTRING::from(session),
                    &method,
                    &params,
                    &completed,
                )
        } else {
            view.CallDevToolsProtocolMethod(&method, &params, &completed)
        }
    }
}

fn protocol_name(name: &str) -> bool {
    name.len() <= 80
        && name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-'))
}

fn request(address: &str) -> Option<Request> {
    let url = Url::parse(address).ok()?;
    if !matches!(url.scheme(), "https" | "http") {
        return None;
    }
    let port = url.port();
    let (group, port) = match url.host_str() {
        Some("localhost.work.weixin.qq.com" | "127.0.0.1")
            if matches!(port, Some(50000..=50002 | 50010..=50012)) =>
        {
            let group = if url.path().eq_ignore_ascii_case("/checkLoginState") {
                "wecom_check_login_state"
            } else {
                "wecom_loopback"
            };
            (group, port)
        }
        Some("login.work.weixin.qq.com") => ("wecom_login_frame", None),
        _ => (request_group(url.path()), None),
    };
    Some(Request {
        group,
        port,
        started: Instant::now(),
        status: None,
    })
}
