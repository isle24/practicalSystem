use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use tauri::{Manager, WebviewWindow};
use webview2_com::{
    take_pwstr, LaunchingExternalUriSchemeEventHandler,
    Microsoft::Web::WebView2::Win32::ICoreWebView2_18,
};
use windows_core::{Interface, PCWSTR};
use windows_sys::Win32::System::RemoteDesktop::{
    ProcessIdToSessionId, WTSEnumerateProcessesExW, WTSFreeMemoryExW, WTSTypeProcessInfoLevel0,
    WTS_CURRENT_SERVER_HANDLE, WTS_PROCESS_INFOW,
};

pub(crate) fn is_running() -> Option<bool> {
    unsafe {
        let (mut session, mut level, mut count) = (0, 0, 0);
        let mut buffer = std::ptr::null_mut();
        if ProcessIdToSessionId(std::process::id(), &mut session) == 0
            || WTSEnumerateProcessesExW(
                WTS_CURRENT_SERVER_HANDLE,
                &mut level,
                session,
                &mut buffer,
                &mut count,
            ) == 0
            || buffer.is_null()
        {
            return None;
        }
        let entries =
            std::slice::from_raw_parts(buffer.cast::<WTS_PROCESS_INFOW>(), count as usize);
        let running = entries.iter().any(|entry| {
            !entry.pProcessName.is_null()
                && PCWSTR(entry.pProcessName)
                    .to_string()
                    .is_ok_and(|name| name.eq_ignore_ascii_case("WXWork.exe"))
        });
        WTSFreeMemoryExW(WTSTypeProcessInfoLevel0, buffer.cast(), count);
        Some(running)
    }
}

pub(super) fn install_launch_guard(
    window: &WebviewWindow,
    owner: String,
    installed: Arc<AtomicBool>,
) {
    let app = window.app_handle().clone();
    let _ = window.with_webview(move |view| unsafe {
        let Ok(core) = view
            .controller()
            .CoreWebView2()
            .and_then(|core| core.cast::<ICoreWebView2_18>())
        else {
            return;
        };
        let handler = LaunchingExternalUriSchemeEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()) };
            let mut uri = Default::default();
            args.Uri(&mut uri)?;
            if !take_pwstr(uri)
                .split_once(':')
                .is_some_and(|(scheme, _)| scheme.eq_ignore_ascii_case("wxwork"))
            {
                return Ok(());
            }
            // 仅接受腾讯登录页上由用户发起的唤起，保留 WebView2 的系统确认。
            let mut cancelled = Default::default();
            args.Cancel(&mut cancelled)?;
            if cancelled.as_bool() {
                return Ok(());
            }
            args.SetCancel(true)?;
            let mut origin = Default::default();
            args.InitiatingOrigin(&mut origin)?;
            let trusted =
                take_pwstr(origin).trim_end_matches('/') == "https://login.work.weixin.qq.com";
            let mut clicked = Default::default();
            args.IsUserInitiated(&mut clicked)?;
            if trusted {
                let allowed = clicked.as_bool()
                    && !crate::current_school_locked(&app)
                    && super::current_wechat_panel(&app, &owner).is_some();
                crate::diagnostics::record(
                    &app,
                    "native",
                    serde_json::json!({
                        "kind": "wecom_handoff", "route": "desktop", "allowed": allowed,
                    }),
                );
                if allowed {
                    args.SetCancel(false)?;
                }
            }
            Ok(())
        }));
        if core
            .add_LaunchingExternalUriScheme(&handler, &mut 0)
            .is_ok()
        {
            installed.store(true, Ordering::Release);
        }
    });
}
