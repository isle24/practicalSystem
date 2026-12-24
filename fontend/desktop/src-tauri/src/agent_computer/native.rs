use super::{Point, Target, Window, BLOCKED, GONE};
use std::{thread, time::Duration};
use xcap::Window as Native;

#[cfg(target_os = "macos")]
pub(super) fn permissions(request: bool) -> Result<(bool, bool), String> {
    use objc2_core_graphics::{
        CGPreflightPostEventAccess, CGPreflightScreenCaptureAccess, CGRequestPostEventAccess,
        CGRequestScreenCaptureAccess,
    };
    let screen = CGPreflightScreenCaptureAccess() || (request && CGRequestScreenCaptureAccess());
    let input = CGPreflightPostEventAccess() || (screen && request && CGRequestPostEventAccess());
    Ok((screen, input))
}

#[cfg(target_os = "windows")]
pub(super) fn permissions(_: bool) -> Result<(bool, bool), String> {
    Ok((true, true))
}

fn native_windows() -> Result<Vec<Native>, String> {
    Native::all().map_err(|_| "无法读取窗口，请检查系统的屏幕录制权限。".into())
}

fn matches(item: &Native, target: Target) -> bool {
    item.id().ok() == Some(target.id) && item.pid().ok() == Some(target.pid)
}

pub(super) fn windows() -> Result<Vec<Window>, String> {
    Ok(native_windows()?
        .into_iter()
        .filter_map(|item| {
            let pid = item.pid().ok()?;
            if pid == std::process::id() || item.is_minimized().ok()? {
                return None;
            }
            Some(Window {
                target: Target {
                    id: item.id().ok()?,
                    pid,
                },
                title: item.title().ok()?.chars().take(180).collect(),
                app: item
                    .app_name()
                    .unwrap_or_default()
                    .chars()
                    .take(80)
                    .collect(),
                x: item.x().ok()?,
                y: item.y().ok()?,
                width: item.width().ok()?,
                height: item.height().ok()?,
            })
        })
        .collect())
}

pub(super) fn capture(window: &Window) -> Result<image::RgbaImage, String> {
    if !permissions(false)?.0 {
        return Err("请在系统设置中为实践系统允许屏幕录制，重新打开客户端后再试。".into());
    }
    let item = native_windows()?
        .into_iter()
        .find(|w| matches(w, window.target))
        .ok_or(GONE)?;
    item.capture_image()
        .map_err(|_| "该窗口不支持截图或未获得屏幕录制权限。".into())
}

#[cfg(target_os = "macos")]
#[allow(deprecated)]
fn raise(target: Target) -> Result<(), String> {
    use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication};
    let app = NSRunningApplication::runningApplicationWithProcessIdentifier(target.pid as i32)
        .ok_or(GONE)?;
    app.activateWithOptions(NSApplicationActivationOptions::ActivateIgnoringOtherApps);
    Ok(())
}

#[cfg(target_os = "windows")]
fn raise(target: Target) -> Result<(), String> {
    use windows_sys::Win32::UI::WindowsAndMessaging::SetForegroundWindow;
    unsafe {
        SetForegroundWindow(target.id as usize as _);
    }
    Ok(())
}

pub(super) fn activate(target: Target) -> Result<(), String> {
    if !native_windows()?.iter().any(|w| matches(w, target)) {
        return Err(GONE.into());
    }
    raise(target)?;
    for _ in 0..10 {
        thread::sleep(Duration::from_millis(45));
        if focused(target) {
            return Ok(());
        }
    }
    Err(BLOCKED.into())
}

#[cfg(target_os = "macos")]
pub(super) fn focused(target: Target) -> bool {
    // macOS 的应用焦点不能区分同一进程的多个窗口。
    native_windows()
        .ok()
        .and_then(|items| {
            items.into_iter().find(|w| {
                w.pid().ok() == Some(target.pid)
                    && w.width().unwrap_or_default() >= 80
                    && w.height().unwrap_or_default() >= 60
                    && w.title().is_ok_and(|s| !s.trim().is_empty())
            })
        })
        .is_some_and(|w| matches(&w, target) && w.is_focused().unwrap_or(false))
}

#[cfg(target_os = "macos")]
pub(super) fn owns_point(target: Target, (x, y): Point) -> bool {
    let Ok(windows) = native_windows() else {
        return false;
    };
    for w in windows {
        let (Ok(left), Ok(top), Ok(width), Ok(height)) = (w.x(), w.y(), w.width(), w.height())
        else {
            continue;
        };
        if x >= left && y >= top && x.abs_diff(left) < width && y.abs_diff(top) < height {
            return matches(&w, target);
        }
    }
    false
}

#[cfg(target_os = "windows")]
pub(super) fn focused(target: Target) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowThreadProcessId,
    };
    let mut pid = 0;
    unsafe {
        let hwnd = GetForegroundWindow();
        GetWindowThreadProcessId(hwnd, &mut pid);
        hwnd as u32 == target.id && pid == target.pid
    }
}

#[cfg(target_os = "windows")]
pub(super) fn owns_point(target: Target, (x, y): Point) -> bool {
    use windows_sys::Win32::{
        Foundation::POINT,
        UI::WindowsAndMessaging::{GetAncestor, WindowFromPoint, GA_ROOT},
    };
    unsafe { GetAncestor(WindowFromPoint(POINT { x, y }), GA_ROOT) as u32 == target.id }
}
