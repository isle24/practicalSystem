use tauri::{AppHandle, Manager, WebviewWindow};

#[cfg(target_os = "macos")]
fn recent_input() -> bool {
    use objc2_core_graphics::{CGEventSource, CGEventSourceStateID, CGEventType};
    let seconds = CGEventSource::seconds_since_last_event_type(
        CGEventSourceStateID::CombinedSessionState,
        CGEventType(u32::MAX),
    );
    seconds.is_finite() && (0.0..=2.0).contains(&seconds)
}

#[cfg(target_os = "windows")]
fn recent_input() -> bool {
    use windows_sys::Win32::{
        System::SystemInformation::GetTickCount64,
        UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO},
    };
    let mut input = LASTINPUTINFO {
        cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
        dwTime: 0,
    };
    unsafe {
        GetLastInputInfo(&mut input) != 0
            && (GetTickCount64() as u32).wrapping_sub(input.dwTime) <= 2000
    }
}

pub fn poll(app: &AppHandle, owner: &str, lock: &crate::client_lock::ClientLock) {
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    if !lock.is_locked() && recent_input() {
        if app.webview_windows().values().any(|window| {
            (window.label() == "school"
                || crate::windows::belongs_to_school(window.label(), owner)
                || window.label().starts_with("external-"))
                && window.is_visible().unwrap_or(false)
                && window.is_focused().unwrap_or(false)
        }) {
            lock.activity();
        }
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let _ = (app, owner, lock);
}

pub fn install(window: &WebviewWindow) {
    #[cfg(target_os = "windows")]
    {
        use webview2_com::{
            AcceleratorKeyPressedEventHandler,
            Microsoft::Web::WebView2::Win32::COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN,
        };
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
            GetKeyState, VK_CONTROL, VK_L, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT,
        };
        let app = window.app_handle().clone();
        let _ = window.with_webview(move |webview| unsafe {
            let handler = AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut key = 0;
                args.VirtualKey(&mut key)?;
                if key != u32::from(VK_L) {
                    return Ok(());
                }
                let mut kind = Default::default();
                args.KeyEventKind(&mut kind)?;
                let pressed = |key: u16| GetKeyState(i32::from(key)) < 0;
                if kind == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN
                    && pressed(VK_CONTROL)
                    && pressed(VK_SHIFT)
                    && !pressed(VK_MENU)
                    && !pressed(VK_LWIN)
                    && !pressed(VK_RWIN)
                {
                    args.SetHandled(true)?;
                    let mut status = Default::default();
                    args.PhysicalKeyStatus(&mut status)?;
                    if !status.WasKeyDown.as_bool() {
                        crate::gateway::lock_from_shortcut(&app);
                    }
                }
                Ok(())
            }));
            let mut token = 0;
            let _ = webview
                .controller()
                .add_AcceleratorKeyPressed(&handler, &mut token);
        });
    }
    #[cfg(target_os = "linux")]
    {
        use gtk::prelude::*;
        let app = window.app_handle().clone();
        let label = window.label().to_owned();
        let _ = window.with_webview(move |webview| {
            webview.inner().connect_event(move |_, event| {
                use gtk::gdk::{keys, EventKey, EventType, ModifierType};
                if event.event_type() == EventType::KeyPress
                    && event.downcast_ref::<EventKey>().is_some_and(|key| {
                        key.keyval().to_lower() == keys::constants::l
                            && key.state() & gtk::accelerator_get_default_mod_mask()
                                == ModifierType::CONTROL_MASK | ModifierType::SHIFT_MASK
                    })
                {
                    crate::gateway::lock_from_shortcut(&app);
                    return gtk::glib::Propagation::Stop;
                }
                if matches!(
                    event.event_type(),
                    EventType::KeyPress
                        | EventType::KeyRelease
                        | EventType::ButtonPress
                        | EventType::ButtonRelease
                        | EventType::MotionNotify
                        | EventType::Scroll
                        | EventType::TouchBegin
                        | EventType::TouchUpdate
                ) {
                    if let Some(window) = app.get_webview_window(&label) {
                        if window.is_visible().unwrap_or(false)
                            && window.is_focused().unwrap_or(false)
                        {
                            let state = app.state::<crate::AppState>();
                            if let Ok(active) = state.gateway.lock() {
                                if let Some(gateway) = active.as_ref() {
                                    if label == "school"
                                        || crate::windows::belongs_to_school(&label, &gateway.owner)
                                        || label.starts_with("external-")
                                    {
                                        gateway.lock.activity();
                                    }
                                }
                            };
                        }
                    }
                }
                gtk::glib::Propagation::Proceed
            });
        });
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    let _ = window;
}
