use crate::{connection::Connection, external, school_api, system_credentials, windows};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::Duration;
use tauri::{
    webview::{NewWindowResponse, PageLoadEvent},
    AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};
use tokio_util::sync::CancellationToken;
use url::Url;
use zeroize::{Zeroize, Zeroizing};

const SCRIPT: &str = include_str!("../../../shared/favorite-login.js");
const SERVICE: &str = "com.2iwm.practical.desktop.favorite-login";

#[derive(Serialize)]
struct FormValues<'a> {
    username: &'a str,
    password: &'a str,
}

#[derive(Serialize, Deserialize)]
struct Login {
    target: String,
    partition: String,
    username: String,
    password: String,
}

impl Drop for Login {
    fn drop(&mut self) {
        self.username.zeroize();
        self.password.zeroize();
    }
}

struct Site {
    key: String,
    target: String,
    path: String,
    origin: url::Origin,
    script_config: String,
}

impl Site {
    fn from(connection: &Connection, favorite: &Value, address: &Url) -> Option<Self> {
        let account = favorite["login_owner"].as_str()?;
        let config = &favorite["request_config"];
        if account.len() != 64
            || !account.bytes().all(|c| c.is_ascii_hexdigit())
            || favorite["can_open"] != true
            || favorite["auth_mode"] != "none"
            || address.scheme() != "https"
            || !external::allowed(address)
            || address.origin() == connection.origin.origin()
            || config["method"] == "POST"
            || config["form"]
                .as_array()
                .is_some_and(|rows| !rows.is_empty())
        {
            return None;
        }
        let rule = &config["login_form"];
        let path = if rule.is_null() {
            address.path()
        } else {
            rule["path"].as_str()?
        };
        if !path.starts_with('/')
            || path.starts_with("//")
            || path.len() > 1024
            || path.contains(['?', '#', '\\'])
        {
            return None;
        }
        let key = school_api::digest(&format!("{}:{account}", connection.origin));
        let target =
            school_api::digest(&json!([favorite["uuid"], favorite["url"], config]).to_string());
        let script_config =
            json!({"origin":address.origin().ascii_serialization(),"path":path,"rule":rule})
                .to_string();
        Some(Self {
            key,
            target,
            origin: address.origin(),
            path: path.into(),
            script_config,
        })
    }

    fn entry(&self) -> Result<system_credentials::Entry, String> {
        system_credentials::Entry::new(SERVICE, &self.key).map_err(|_| "系统凭据库不可用".into())
    }

    fn read(&self) -> Result<Option<Login>, String> {
        match self.entry()?.get_password() {
            Ok(raw) => serde_json::from_str(&Zeroizing::new(raw))
                .map(Some)
                .map_err(|_| "请重新设置此收藏的账号密码".into()),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(_) => Err("系统凭据库读取失败，请解锁后重试".into()),
        }
    }

    fn label(&self, owner: &str) -> String {
        windows::school_window_label("authenticated", owner, &self.key)
    }

    fn matches(&self, url: &Url) -> bool {
        self.origin == url.origin() && self.path == url.path() && external::allowed(url)
    }
}

pub async fn configure(
    app: &AppHandle,
    owner: &str,
    connection: &Connection,
    favorite: &Value,
    input: &Value,
) -> Result<Value, String> {
    let address = Url::parse(favorite["url"].as_str().unwrap_or("")).map_err(|_| "收藏地址无效")?;
    let site = Site::from(connection, favorite, &address)
        .ok_or("请使用本人账号和新版学校服务配置 HTTPS 普通收藏")?;
    let profile = &input["profile"];
    if !crate::school_owner_current(app, owner)
        || crate::current_school_locked(app)
        || profile["login_owner"] != favorite["login_owner"]
        || profile["revision"].as_u64().is_none()
        || profile["revision"] != favorite["revision"]
    {
        return Err("账号或收藏已变更，请关闭后重新核对网址".into());
    }
    let previous = site.read()?;
    if input["action"] == "login-status" {
        return Ok(json!({
            "stored":previous.as_ref().is_some_and(|l| l.target == site.target),
            "changed":previous.as_ref().is_some_and(|l| l.target != site.target)
        }));
    }
    let partition = previous.and_then(|login| uuid::Uuid::parse_str(&login.partition).ok());
    let stored = match input["action"].as_str() {
        Some("login-save") => {
            let username = profile["username"].as_str().unwrap_or("").trim();
            let password = profile["password"].as_str().unwrap_or("");
            if username.is_empty()
                || password.is_empty()
                || username.chars().count() > 128
                || password.chars().count() > 256
                || username.chars().any(char::is_control)
                || password.contains(['\0', '\r', '\n'])
            {
                return Err(
                    "请填写有效的网站账号和密码，账号最多 128 个字符，密码最多 256 个字符".into(),
                );
            }
            let login = Login {
                username: username.into(),
                password: password.into(),
                partition: uuid::Uuid::new_v4().to_string(),
                target: site.target.clone(),
            };
            let raw =
                Zeroizing::new(serde_json::to_string(&login).map_err(|_| "无法保存登录信息")?);
            site.entry()?
                .set_password(&raw)
                .map_err(|_| "系统凭据库保存失败，请解锁后重试")?;
            true
        }
        Some("login-clear") => {
            match site.entry()?.delete_credential() {
                Ok(()) | Err(keyring::Error::NoEntry) => {}
                Err(_) => return Err("系统凭据库删除失败".into()),
            }
            false
        }
        _ => return Err("登录设置操作无效".into()),
    };
    if let Some(window) = app.get_webview_window(&site.label(owner)) {
        let _ = window.clear_all_browsing_data();
        let _ = window.destroy();
    }
    let cleared = match partition {
        Some(id) => remove_partition(app, id).await,
        None => true,
    };
    Ok(json!({"stored":stored, "cleared":cleared}))
}

#[cfg(target_os = "macos")]
async fn remove_partition(app: &AppHandle, id: uuid::Uuid) -> bool {
    if !objc2::available!(macos = 14.0) {
        return true;
    }
    match app.fetch_data_store_identifiers().await {
        Ok(ids) if !ids.contains(id.as_bytes()) => true,
        _ => app.remove_data_store(*id.as_bytes()).await.is_ok(),
    }
}

#[cfg(not(target_os = "macos"))]
fn partition_path(app: &AppHandle, id: uuid::Uuid) -> Result<std::path::PathBuf, String> {
    Ok(app
        .path()
        .app_cache_dir()
        .map_err(|_| "收藏缓存目录不可用")?
        .join("favorite-logins")
        .join(id.to_string()))
}

#[cfg(not(target_os = "macos"))]
async fn remove_partition(app: &AppHandle, id: uuid::Uuid) -> bool {
    let Ok(path) = partition_path(app, id) else {
        return false;
    };
    match tokio::fs::remove_dir_all(path).await {
        Ok(()) => true,
        Err(e) => e.kind() == std::io::ErrorKind::NotFound,
    }
}

async fn fill(window: WebviewWindow, site: Site, owner: String, cancel: CancellationToken) {
    let current = || {
        !cancel.is_cancelled()
            && crate::school_owner_current(window.app_handle(), &owner)
            && !crate::current_school_locked(window.app_handle())
            && window.url().is_ok_and(|url| site.matches(&url))
    };
    for delay in [0, 180, 250, 400, 700, 1000, 1500, 2000] {
        tokio::time::sleep(Duration::from_millis(delay)).await;
        if !current() {
            return;
        }
        let (sender, mut receiver) = tokio::sync::mpsc::channel(1);
        let probe = format!("{SCRIPT}({})", site.script_config);
        if window
            .eval_with_callback(probe, move |result| {
                let _ = sender.try_send(result);
            })
            .is_err()
        {
            return;
        }
        let Ok(Some(reply)) = tokio::time::timeout(Duration::from_secs(2), receiver.recv()).await
        else {
            return;
        };
        match serde_json::from_str::<String>(&reply).as_deref() {
            Ok("wait") => continue,
            Ok("ready") => {}
            _ => return,
        }
        if !current() {
            return;
        }
        let Ok(Some(login)) = site.read() else { return };
        if login.target != site.target || !current() {
            return;
        }
        let Ok(values) = serde_json::to_string(&FormValues {
            username: &login.username,
            password: &login.password,
        }) else {
            return;
        };
        let values = Zeroizing::new(values);
        let _ = window.eval(format!(
            "{SCRIPT}({},{})",
            site.script_config,
            values.as_str()
        ));
        return;
    }
}

pub fn open(
    app: &AppHandle,
    connection: &Connection,
    favorite: &Value,
    url: &Url,
    owner: &str,
    cancel: &CancellationToken,
) -> Result<bool, String> {
    let Some(site) = Site::from(connection, favorite, url) else {
        return Ok(false);
    };
    let Some(login) = site.read()? else {
        return Ok(false);
    };
    if login.target != site.target {
        return Err("收藏网址或登录表单已更改，请在「设置账号密码」中重新确认".into());
    }
    let partition = uuid::Uuid::parse_str(&login.partition).map_err(|_| "请重新设置账号密码")?;
    drop(login);
    if cancel.is_cancelled()
        || crate::current_school_locked(app)
        || !crate::school_owner_current(app, owner)
    {
        return Err("当前学校已锁定或账号已变更".into());
    }
    let label = site.label(owner);
    if let Some(window) = app.get_webview_window(&label) {
        let _ = window.show();
        let _ = window.unminimize();
        window.set_focus().map_err(|_| "请重新打开收藏")?;
        if window.url().is_ok_and(|url| site.matches(&url)) {
            tauri::async_runtime::spawn(fill(window, site, owner.to_owned(), cancel.clone()));
        }
        return Ok(true);
    }
    let origin = site.origin.clone();
    let cancel_fill = cancel.clone();
    let owner_fill = owner.to_owned();
    let site = std::sync::Mutex::new(Some(site));
    let builder = WebviewWindowBuilder::new(app, label, WebviewUrl::External(url.clone()))
        .title(format!("{} - 收藏", url.host_str().unwrap_or("网站")))
        .devtools(false)
        .inner_size(1180.0, 820.0)
        .on_navigation(move |target| external::allowed(target) && target.origin() == origin)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_page_load(move |window, page| {
            if page.event() != PageLoadEvent::Finished {
                return;
            }
            let Ok(mut pending) = site.lock() else { return };
            if !pending
                .as_ref()
                .is_some_and(|site| site.matches(page.url()))
            {
                return;
            }
            if let Some(site) = pending.take() {
                tauri::async_runtime::spawn(fill(
                    window,
                    site,
                    owner_fill.clone(),
                    cancel_fill.clone(),
                ));
            }
        });
    #[cfg(target_os = "macos")]
    let builder = if objc2::available!(macos = 14.0) {
        builder.data_store_identifier(*partition.as_bytes())
    } else {
        builder.incognito(true)
    };
    #[cfg(not(target_os = "macos"))]
    let builder = builder.data_directory(partition_path(app, partition)?);
    let window = builder.build().map_err(|_| "无法打开收藏登录窗口")?;
    crate::input_activity::install(&window);
    if cancel.is_cancelled()
        || crate::current_school_locked(app)
        || !crate::school_owner_current(app, owner)
    {
        let _ = window.destroy();
        return Err("学校账号已变更，请重新打开收藏".into());
    }
    Ok(true)
}
