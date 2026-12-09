use reqwest::{
    cookie::{CookieStore, Jar},
    header::HeaderValue,
    redirect::Policy,
    Client,
};
use serde::{Deserialize, Serialize};
use std::{fs, io::Write, sync::Arc, time::Duration};
use tauri::{AppHandle, Manager};
use url::Url;
use zeroize::Zeroizing;

pub const MAX_PASSWORD_BYTES: usize = 4096;

#[derive(Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SavedPasswordSource {
    Local,
    Legacy,
}

#[derive(Clone, Default, Deserialize, Serialize)]
pub struct Settings {
    #[serde(default)]
    pub last_origin: String,
    #[serde(default)]
    pub last_username: String,
    #[serde(default)]
    pub schools: Vec<School>,
}

impl Settings {
    pub fn school(&self, origin: &str, username: &str) -> Option<&School> {
        self.schools
            .iter()
            .find(|school| school.origin == origin && school.username == username)
    }
}

#[derive(Clone, Deserialize, Serialize)]
pub struct School {
    pub origin: String,
    pub name: String,
    #[serde(default)]
    pub default_ui_style: String,
    #[serde(default)]
    pub default_login_method: String,
    #[serde(default)]
    pub port: u16,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub login_method: String,
    #[serde(default)]
    pub auto_login: bool,
    #[serde(default)]
    pub remark: String,
}

#[derive(Clone)]
pub struct Connection {
    pub school: School,
    pub origin: Url,
    pub client: Client,
    cookies: Arc<SchoolCookies>,
    pub session_lock: Arc<tokio::sync::RwLock<()>>,
    pub cancel: tokio_util::sync::CancellationToken,
    pub(crate) operation_context: Option<serde_json::Value>,
}

struct SchoolCookies(std::sync::RwLock<Option<Jar>>);

impl CookieStore for SchoolCookies {
    fn set_cookies(&self, headers: &mut dyn Iterator<Item = &HeaderValue>, url: &Url) {
        if let Ok(cookies) = self.0.read() {
            if let Some(jar) = cookies.as_ref() {
                jar.set_cookies(headers, url);
            }
        }
    }

    fn cookies(&self, url: &Url) -> Option<HeaderValue> {
        self.0.read().ok()?.as_ref()?.cookies(url)
    }
}

impl Connection {
    pub fn clear_cookies(&self) {
        *self
            .cookies
            .0
            .write()
            .unwrap_or_else(|err| err.into_inner()) = None;
    }
}

/// 规范化学校域名，只允许 HTTPS 和本机开发 HTTP。
pub fn school_origin(input: &str) -> Result<Url, String> {
    let input = input.trim();
    if input.is_empty() || input.chars().any(char::is_whitespace) {
        return Err("请输入正确的学校域名".into());
    }
    let value = if input.contains("://") {
        input.to_owned()
    } else {
        format!("https://{input}")
    };
    let mut url = Url::parse(&value).map_err(|_| "学校域名格式不正确")?;
    let loopback = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if !input.contains("://") && loopback {
        url.set_scheme("http").map_err(|_| "学校地址格式不正确")?;
    }
    if url.scheme() != "https" && !(url.scheme() == "http" && loopback) {
        return Err("学校服务器请使用 HTTPS；HTTP 仅支持 localhost、127.0.0.1 或 [::1]".into());
    }
    if url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || !matches!(url.path(), "/" | "" | "/pc/" | "/pc/index.html")
    {
        return Err("请填写学校域名和可选端口，不包含账号、参数或其他页面路径".into());
    }
    url.set_path("/");
    Ok(url)
}

/// 读取本机学校列表，不读取或保存登录令牌。
pub fn load(app: &AppHandle) -> Result<Settings, String> {
    let path = app
        .path()
        .app_config_dir()
        .map_err(|_| "无法定位客户端配置目录")?
        .join("schools.json");
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map_err(|_| "学校连接配置无法读取，请检查配置文件".into()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Settings::default()),
        Err(_) => Err("无法读取学校连接配置".into()),
    }
}

/// 原子保存学校连接参数。
pub fn save(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|_| "无法定位客户端配置目录")?;
    fs::create_dir_all(&directory).map_err(|_| "无法创建客户端配置目录")?;
    let mut file = tempfile::NamedTempFile::new_in(&directory).map_err(|_| "无法写入客户端配置")?;
    let bytes = serde_json::to_vec_pretty(settings).map_err(|_| "无法生成学校连接配置")?;
    file.write_all(&bytes).map_err(|_| "保存学校连接配置失败")?;
    file.as_file()
        .sync_all()
        .map_err(|_| "保存学校连接配置失败")?;
    file.persist(directory.join("schools.json"))
        .map_err(|_| "保存学校连接配置失败")?;
    Ok(())
}

pub fn system_password_account(origin: &str, username: &str) -> String {
    format!("{}:{}", origin.trim().to_ascii_lowercase(), username.trim())
}

fn system_password_entry(
    origin: &str,
    username: &str,
) -> Result<crate::system_credentials::Entry, String> {
    crate::system_credentials::Entry::new(
        "com.2iwm.practical.desktop.school",
        &system_password_account(origin, username),
    )
    .map_err(|_| "无法初始化系统凭据库".into())
}

fn system_password(origin: &str, username: &str) -> Result<Option<String>, String> {
    match system_password_entry(origin, username)?.get_password() {
        Ok(password) => Ok(Some(password)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(_) => Err("无法读取已保存的学校账号密码，请手工输入密码".into()),
    }
}

pub fn password_status(
    app: &AppHandle,
    origin: &str,
    username: &str,
) -> Result<serde_json::Value, String> {
    #[cfg(target_os = "macos")]
    {
        let status =
            crate::school_password::SchoolPassword::new(app, origin, username)?.status()?;
        Ok(serde_json::json!({"stored": status == Some(true), "legacy": status.is_none()}))
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        Ok(serde_json::json!({"password": system_password(origin, username)?}))
    }
}

pub fn password_for_login(
    app: &AppHandle,
    origin: &str,
    username: &str,
    source: SavedPasswordSource,
) -> Result<Zeroizing<String>, String> {
    #[cfg(target_os = "macos")]
    {
        let local = crate::school_password::SchoolPassword::new(app, origin, username)?;
        match source {
            SavedPasswordSource::Local => local.load(),
            SavedPasswordSource::Legacy if local.status()?.is_none() => {
                system_password(origin, username)?
                    .map(Zeroizing::new)
                    .filter(|value| !value.is_empty() && value.len() <= MAX_PASSWORD_BYTES)
                    .ok_or_else(|| "旧版钥匙串没有该账号的有效密码，请手工输入密码".into())
            }
            _ => Err("该账号的本机密码设置已变更，请重新选择账号".into()),
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, origin, username, source);
        Err("该平台请从连接页提交学校密码".into())
    }
}

pub fn update_password(
    app: &AppHandle,
    origin: &str,
    username: &str,
    password: Option<&str>,
) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        crate::school_password::SchoolPassword::new(app, origin, username)?.save(password)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        let entry = system_password_entry(origin, username)?;
        if let Some(password) = password {
            return entry
                .set_password(password)
                .map_err(|_| "无法保存学校账号密码".into());
        }
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err("无法删除已保存的学校账号密码".into()),
        }
    }
}

/// 通过学校公开配置接口确认服务器，并创建独立会话容器。
pub async fn connect(origin: Url, port: u16) -> Result<Connection, String> {
    connect_with_cancel(origin, port, tokio_util::sync::CancellationToken::new()).await
}

pub fn school_client() -> Result<Client, String> {
    client_with_cookies(Arc::new(Jar::default()))
}

fn client_with_cookies(cookies: Arc<impl CookieStore + 'static>) -> Result<Client, String> {
    Client::builder()
        .cookie_provider(cookies)
        .redirect(Policy::none())
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(300))
        .user_agent(format!(
            "PracticalDesktop/{} ({})",
            env!("CARGO_PKG_VERSION"),
            std::env::consts::OS
        ))
        .build()
        .map_err(|_| "无法初始化学校连接".into())
}

pub async fn connect_with_cancel(
    origin: Url,
    port: u16,
    cancel: tokio_util::sync::CancellationToken,
) -> Result<Connection, String> {
    let cookies = Arc::new(SchoolCookies(std::sync::RwLock::new(Some(Jar::default()))));
    let client = client_with_cookies(cookies.clone())?;
    let endpoint = origin
        .join("api/config/login-page")
        .map_err(|_| "学校地址格式不正确")?;
    let request = client.get(endpoint).timeout(Duration::from_secs(15));
    let mut response = tokio::select! {
        _ = cancel.cancelled() => return Err("登录连接已取消，请重新连接".into()),
        response = request.send() => response
            .map_err(|_| "连接失败，请检查学校域名、网络和服务器 HTTPS 证书")?,
    };
    if !response.status().is_success() {
        return Err(format!(
            "学校接口返回 {}，请检查域名或服务器状态",
            response.status().as_u16()
        ));
    }
    let mut bytes = Vec::new();
    loop {
        let chunk = tokio::select! {
            _ = cancel.cancelled() => return Err("登录连接已取消，请重新连接".into()),
            chunk = response.chunk() => chunk.map_err(|_| "读取学校信息失败")?,
        };
        let Some(chunk) = chunk else { break };
        if bytes.len() + chunk.len() > 65536 {
            return Err("学校配置响应过大，请检查所填域名".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    let payload: serde_json::Value =
        serde_json::from_slice(&bytes).map_err(|_| "该地址未返回实践系统的接口数据")?;
    let name = payload
        .get("data")
        .and_then(|data| data.get("school_name"))
        .and_then(|name| name.as_str());
    if payload.get("code").and_then(|code| code.as_i64()) != Some(0)
        || name.is_none_or(|name| name.trim().is_empty())
    {
        return Err("未找到该域名对应的学校，请联系管理员检查学校域名配置".into());
    }
    Ok(Connection {
        school: School {
            origin: origin.origin().ascii_serialization(),
            name: name.unwrap_or_default().to_owned(),
            default_ui_style: payload["data"]["default_ui_style"]
                .as_str()
                .unwrap_or_default()
                .to_owned(),
            default_login_method: payload["data"]["default_login_method"]
                .as_str()
                .unwrap_or("wechat")
                .to_owned(),
            port,
            username: String::new(),
            login_method: String::new(),
            auto_login: false,
            remark: String::new(),
        },
        origin,
        client,
        cookies,
        session_lock: Arc::new(tokio::sync::RwLock::new(())),
        cancel,
        operation_context: None,
    })
}
