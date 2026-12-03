use std::net::{Ipv4Addr, Ipv6Addr};
use tauri::webview::{NewWindowFeatures, NewWindowResponse};
use tauri::{AppHandle, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_opener::OpenerExt;
use url::Url;

/// 外部网页不得访问本机客户端通道或特权协议。
pub fn allowed(url: &Url) -> bool {
    let host = url
        .host_str()
        .unwrap_or("")
        .trim_end_matches('.')
        .to_ascii_lowercase();
    let restricted_ip = match url.host() {
        Some(url::Host::Ipv4(ip)) => restricted_ipv4(ip),
        Some(url::Host::Ipv6(ip)) => restricted_ipv6(ip),
        _ => false,
    };
    matches!(url.scheme(), "http" | "https")
        && !host.is_empty()
        && !restricted_ip
        && url.username().is_empty()
        && url.password().is_none()
        && host != "localhost"
        && !host.ends_with(".localhost")
        && !host.starts_with("127.")
        && host != "[::1]"
        && host != "0.0.0.0"
        && (host.contains('.') || host.contains(':'))
        && !host.ends_with(".local")
        && !host.ends_with(".internal")
        && !host.ends_with(".lan")
        && !host.ends_with(".home.arpa")
}

fn restricted_ipv4(ip: Ipv4Addr) -> bool {
    let [first, second, third, ..] = ip.octets();
    first == 0
        || first == 10
        || first == 127
        || first >= 224
        || (first == 100 && (64..=127).contains(&second))
        || (first == 169 && second == 254)
        || (first == 172 && (16..=31).contains(&second))
        || (first == 192 && second == 0 && (third == 0 || third == 2))
        || (first == 192 && second == 88 && third == 99)
        || (first == 192 && second == 168)
        || (first == 198 && ((second == 18 || second == 19) || (second == 51 && third == 100)))
        || (first == 203 && second == 0 && third == 113)
}

fn restricted_ipv6(ip: Ipv6Addr) -> bool {
    if let Some(mapped) = ip.to_ipv4_mapped() {
        return restricted_ipv4(mapped);
    }
    let [first, second, third, fourth, ..] = ip.octets();
    let word0 = u16::from_be_bytes([first, second]);
    let word1 = u16::from_be_bytes([third, fourth]);
    let global_unicast = (first & 0xe0) == 0x20;
    !global_unicast
        || ip.is_loopback()
        || ip.is_unspecified()
        || (word0 == 0x2001 && (word1 <= 0x01ff || word1 == 0x0db8))
        || word0 == 0x2002
        || (word0 == 0x3fff && word1 <= 0x000f)
        || (word0 == 0x0064 && word1 == 0xff9b)
}

/// 认证窗口使用非持久独立上下文，禁止携带凭据跳转其他来源。
pub fn open_authenticated(
    app: &AppHandle,
    url: Url,
    cookies: Vec<tauri::webview::Cookie<'static>>,
    owner: &str,
    cancel: &tokio_util::sync::CancellationToken,
) -> Result<(), String> {
    if cancel.is_cancelled() || crate::current_school_locked(app) {
        return Err("学校连接已关闭，请重新连接".into());
    }
    let origin = url.origin();
    let builder = WebviewWindowBuilder::new(
        app,
        crate::windows::school_window_label(
            "authenticated",
            owner,
            &uuid::Uuid::new_v4().simple().to_string(),
        ),
        WebviewUrl::External(Url::parse("about:blank").map_err(|_| "无法创建认证窗口")?),
    )
    .title(format!("{} - 外部网页", url.host_str().unwrap_or("网页")))
    .devtools(false)
    .inner_size(1180.0, 820.0)
    .incognito(true)
    .on_navigation(move |target| {
        target.as_str() == "about:blank" || (allowed(target) && target.origin() == origin)
    })
    .on_new_window(|_, _| NewWindowResponse::Deny);
    #[cfg(target_os = "windows")]
    let directory = tempfile::tempdir().map_err(|_| "无法创建独立网页会话")?;
    #[cfg(target_os = "windows")]
    let builder = builder.data_directory(directory.path().to_path_buf());
    let window = builder.build().map_err(|_| "无法创建认证窗口")?;
    crate::input_activity::install(&window);
    #[cfg(target_os = "windows")]
    {
        let directory = std::sync::Mutex::new(Some(directory));
        window.on_window_event(move |event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                if let Ok(mut directory) = directory.lock() {
                    directory.take();
                }
            }
        });
    }
    for cookie in cookies {
        if window.set_cookie(cookie).is_err() {
            let _ = window.destroy();
            return Err("当前平台无法设置认证 Cookie".into());
        }
    }
    if window.navigate(url).is_err() {
        let _ = window.destroy();
        return Err("无法打开认证页面".into());
    }
    if cancel.is_cancelled() || crate::current_school_locked(app) {
        let _ = window.destroy();
        return Err("学校账号已变更，请重新打开".into());
    }
    Ok(())
}

/// 单点登录窗口使用独立会话，只允许学校发行方和注册目标来源。
pub fn open_sso(
    app: &AppHandle,
    target: Url,
    issuer: url::Origin,
    owner: &str,
    cancel: &tokio_util::sync::CancellationToken,
) -> Result<(), String> {
    if cancel.is_cancelled() || crate::current_school_locked(app) {
        return Err("学校连接已关闭，请重新连接".into());
    }
    let target_origin = target.origin();
    if target.scheme() != "https"
        || !allowed(&target)
        || !issuer.ascii_serialization().starts_with("https://")
    {
        return Err("授权窗口来源无效".into());
    }
    let builder = WebviewWindowBuilder::new(
        app,
        crate::windows::school_window_label(
            "sso",
            owner,
            &uuid::Uuid::new_v4().simple().to_string(),
        ),
        WebviewUrl::External(Url::parse("about:blank").map_err(|_| "无法创建授权窗口")?),
    )
    .title("应用授权")
    .devtools(false)
    .inner_size(1180.0, 820.0)
    .incognito(true)
    .on_navigation(move |url| sso_navigation_allowed(url, &issuer, &target_origin))
    .on_new_window(|_, _| NewWindowResponse::Deny);
    #[cfg(target_os = "windows")]
    let directory = tempfile::tempdir().map_err(|_| "无法创建独立授权会话")?;
    #[cfg(target_os = "windows")]
    let builder = builder.data_directory(directory.path().to_path_buf());
    let window = builder.build().map_err(|_| "无法创建授权窗口")?;
    crate::input_activity::install(&window);
    #[cfg(target_os = "windows")]
    {
        let directory = std::sync::Mutex::new(Some(directory));
        window.on_window_event(move |event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                if let Ok(mut directory) = directory.lock() {
                    directory.take();
                }
            }
        });
    }
    if window.navigate(target).is_err() {
        let _ = window.destroy();
        return Err("无法打开授权页面".into());
    }
    if cancel.is_cancelled() || crate::current_school_locked(app) {
        let _ = window.destroy();
        return Err("学校账号已变更，请重新打开".into());
    }
    Ok(())
}

fn sso_navigation_allowed(url: &Url, issuer: &url::Origin, target: &url::Origin) -> bool {
    url.as_str() == "about:blank"
        || (url.scheme() == "https" && (url.origin() == *issuer || url.origin() == *target))
}

#[cfg(test)]
mod sso_window_tests {
    use super::sso_navigation_allowed;
    use url::Url;

    #[test]
    fn permits_only_two_https_origins_and_blank_initial_page() {
        let issuer = Url::parse("https://school.example.edu/").unwrap().origin();
        let target = Url::parse("https://paper.example.edu/sso/launch")
            .unwrap()
            .origin();
        for address in [
            "about:blank",
            "https://school.example.edu/api/oidc/authorize",
            "https://paper.example.edu/sso/launch#claim_token=x",
        ] {
            assert!(
                sso_navigation_allowed(&Url::parse(address).unwrap(), &issuer, &target),
                "{address}"
            );
        }
        for address in [
            "https://other.example.edu/",
            "http://school.example.edu/",
            "file:///etc/passwd",
            "data:text/html,hello",
            "http://127.0.0.1:1234/",
        ] {
            assert!(
                !sso_navigation_allowed(&Url::parse(address).unwrap(), &issuer, &target),
                "{address}"
            );
        }
    }
}

/// 统一打开收藏的客户端窗口或系统浏览器。
pub fn open(app: &AppHandle, address: &str, mode: &str) -> Result<(), String> {
    if crate::current_school_locked(app) {
        return Err("客户端已锁定，请先验证当前账号".into());
    }
    let url = Url::parse(address).map_err(|_| "网址格式不正确")?;
    if !allowed(&url) {
        return Err("仅允许普通 HTTP/HTTPS 外部网页".into());
    }
    if mode == "browser" {
        return app
            .opener()
            .open_url(url.as_str(), None::<&str>)
            .map_err(|_| "无法打开系统浏览器".into());
    }
    if mode != "client" {
        return Err("打开方式无效".into());
    }
    build(app, url, None)
        .map(|_| ())
        .map_err(|_| "无法打开外部网页窗口".into())
}

/// 独立网页窗口不注入学校上下文，不赋予原生命令权限。
fn build(
    app: &AppHandle,
    url: Url,
    features: Option<NewWindowFeatures>,
) -> tauri::Result<WebviewWindow> {
    let title = format!("{} - 外部网页", url.host_str().unwrap_or("网页"));
    let popup_app = app.clone();
    let mut builder = WebviewWindowBuilder::new(
        app,
        format!("external-{}", uuid::Uuid::new_v4().simple()),
        WebviewUrl::External(url),
    )
    .title(title)
    .devtools(false)
    .inner_size(1180.0, 820.0)
    .min_inner_size(600.0, 420.0)
    .resizable(true)
    .center()
    .on_navigation(allowed)
    .on_page_load(|window, page| {
        let _ = window.set_title(&format!(
            "{} - 外部网页",
            page.url().host_str().unwrap_or("网页")
        ));
    })
    .on_new_window(move |url, features| {
        if crate::current_school_locked(&popup_app) || !allowed(&url) {
            return NewWindowResponse::Deny;
        }
        match build(&popup_app, url, Some(features)) {
            Ok(window) => NewWindowResponse::Create { window },
            Err(_) => NewWindowResponse::Deny,
        }
    });
    if let Some(features) = features {
        builder = builder.window_features(features);
    }
    let window = builder.build()?;
    crate::input_activity::install(&window);
    Ok(window)
}

/// 原生菜单仅读取外部网页的当前地址。
pub fn menu(app: &AppHandle, window: &WebviewWindow, command: &str) {
    if !window.label().starts_with("external-") && !window.label().starts_with("authenticated-") {
        return;
    }
    let Ok(url) = window.url() else {
        return;
    };
    if !allowed(&url) {
        return;
    }
    if command == "copy-address" {
        let _ = app.clipboard().write_text(url.as_str());
    } else {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}
