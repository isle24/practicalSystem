use crate::connection::Connection;
use serde_json::Value;
use sha2::{Digest, Sha256};

/// 从当前学校会话读取小型鉴权响应。
pub async fn read(connection: &Connection, path: &str) -> Result<Value, String> {
    if connection.cancel.is_cancelled() {
        return Err("学校连接已关闭，请重新连接".into());
    }
    let target = connection
        .origin
        .join(path)
        .map_err(|_| "学校接口地址无效")?;
    let context = target.path() == "/api/auth/context";
    if context {
        if let Some(value) = &connection.operation_context {
            return Ok(value.clone());
        }
    }
    let _session = if context {
        Some(connection.session_lock.write().await)
    } else {
        None
    };
    read_target(connection, target).await
}

/// 调用方已持有学校会话写锁。
pub async fn read_context_guarded(
    connection: &Connection,
    session: &tokio::sync::RwLockWriteGuard<'_, ()>,
) -> Result<Value, String> {
    read_context_guarded_checked(connection, session)
        .await?
        .ok_or_else(|| "学校登录会话已失效，请重新登录".into())
}

pub async fn read_context_guarded_checked(
    connection: &Connection,
    _session: &tokio::sync::RwLockWriteGuard<'_, ()>,
) -> Result<Option<Value>, String> {
    let target = connection
        .origin
        .join("api/auth/context")
        .map_err(|_| "学校接口地址无效")?;
    let response = get(connection, target).await?;
    let status = response.status();
    if status == reqwest::StatusCode::UNAUTHORIZED {
        return Ok(None);
    }
    let value = read_json(response, 1024 * 1024).await?;
    if value["code"].as_i64() == Some(40100) {
        return Ok(None);
    }
    if !status.is_success() || value["code"].as_i64() != Some(0) {
        return Err(value["message"]
            .as_str()
            .unwrap_or("学校身份读取失败")
            .to_owned());
    }
    if value["data"]["account_id"].as_u64().unwrap_or(0) == 0 {
        return Ok(None);
    }
    Ok(Some(value["data"].clone()))
}

async fn read_target(connection: &Connection, target: url::Url) -> Result<Value, String> {
    decode(get(connection, target).await?, 1024 * 1024).await
}

async fn get(connection: &Connection, target: url::Url) -> Result<reqwest::Response, String> {
    if connection.cancel.is_cancelled() {
        return Err("学校连接已关闭，请重新连接".into());
    }
    let context = target.path() == "/api/auth/context";
    let send = || {
        let request = connection.client.get(target.clone());
        let request = if context {
            request.header(reqwest::header::CONNECTION, "close")
        } else {
            request
        };
        request.timeout(std::time::Duration::from_secs(15)).send()
    };
    let mut response = send().await;
    if context
        && response
            .as_ref()
            .is_err_and(|error| error.is_request() && !error.is_connect() && !error.is_timeout())
        && !connection.cancel.is_cancelled()
    {
        response = send().await;
    }
    response.map_err(|_| "学校接口连接失败，请检查网络".into())
}

/// 通过学校 HTTPS 会话发送凭据库操作。
pub async fn post(connection: &Connection, path: &str, input: &Value) -> Result<Value, String> {
    if connection.origin.scheme() != "https" {
        return Err("云同步密码需要学校 HTTPS 连接".into());
    }
    auth_post(connection, path, input).await
}

pub async fn auth_post(
    connection: &Connection,
    path: &str,
    input: &Value,
) -> Result<Value, String> {
    decode(
        auth_response(connection, path, Some(input), false).await?,
        16 * 1024 * 1024,
    )
    .await
}

pub async fn lock_request(
    connection: &Connection,
    path: &str,
    input: Option<&Value>,
    session: Option<(&tokio::sync::RwLockWriteGuard<'_, ()>, &Value)>,
) -> Result<Value, String> {
    let send = || auth_response(connection, path, input, true);
    let mut response = send().await?;
    if let Some((guard, expected)) =
        session.filter(|_| response.status() == reqwest::StatusCode::UNAUTHORIZED)
    {
        let _ = read_json(response, 1024 * 1024).await;
        let context = read_context_guarded(connection, guard).await?;
        if !crate::client_lock::same_session(expected, &context) {
            return Err("学校登录身份已变更，请退出原会话后重新登录".into());
        }
        response = send().await?;
    }
    decode(response, 1024 * 1024).await
}

async fn auth_response(
    connection: &Connection,
    path: &str,
    input: Option<&Value>,
    locked: bool,
) -> Result<reqwest::Response, String> {
    if connection.cancel.is_cancelled() {
        return Err("学校连接已关闭，请重新连接".into());
    }
    let target = connection
        .origin
        .join(path)
        .map_err(|_| "学校接口地址无效")?;
    if target.origin() != connection.origin.origin() {
        return Err("学校接口来源无效".into());
    }
    let request = match input {
        Some(body) => connection
            .client
            .post(target)
            .header(
                reqwest::header::ORIGIN,
                connection.origin.origin().ascii_serialization(),
            )
            .json(body),
        None => connection.client.get(target),
    };
    let request = if locked {
        request.header(reqwest::header::CONNECTION, "close")
    } else {
        request
    };
    let seconds = if locked { 15 } else { 45 };
    tokio::select! {
        _ = connection.cancel.cancelled() => Err("学校连接已关闭，请重新连接".into()),
        response = request.header(reqwest::header::ACCEPT_ENCODING, "identity")
            .timeout(std::time::Duration::from_secs(seconds)).send() =>
            response.map_err(|error| if error.is_timeout() {
                "学校接口响应超时，请检查网络后重试".into()
            } else { "学校接口连接失败，请检查网络后重试".into() })
    }
}

/// 授权写入必须携带学校签发的 CSRF 值和单次请求标识。
pub async fn sso_post(connection: &Connection, path: &str, input: &Value) -> Result<Value, String> {
    protected_post(connection, path, input, "api/sso/security", 1024 * 1024).await
}

/// Agent 使用独立 CSRF 来源，不依赖单点登录配置。
pub async fn client_agent_post(
    connection: &Connection,
    path: &str,
    input: &Value,
) -> Result<Value, String> {
    protected_post(
        connection,
        path,
        input,
        "api/client-agent/bootstrap",
        1024 * 1024,
    )
    .await
}

pub async fn client_agent_stream(
    connection: &Connection,
    input: &Value,
) -> Result<reqwest::Response, String> {
    let response = protected_post_response(
        connection,
        "api/client-agent/model-stream",
        input,
        "api/client-agent/bootstrap",
        true,
    )
    .await?;
    if !response.status().is_success() {
        decode(response, 64 * 1024).await?;
        return Err("学校模型代理无法开始流式回复".into());
    }
    Ok(response)
}

pub(crate) const CLI_OPERATION_LIMIT: usize = 8 * 1024 * 1024;

pub async fn cli_operation_post(
    connection: &Connection,
    path: &str,
    input: &Value,
) -> Result<Value, String> {
    if !matches!(
        path,
        "api/cli/operations/approve" | "api/cli/operations/deny"
    ) {
        return Err("业务确认接口无效".into());
    }
    protected_post(
        connection,
        path,
        input,
        "api/cli/operations/security",
        CLI_OPERATION_LIMIT,
    )
    .await
}

async fn protected_post(
    connection: &Connection,
    path: &str,
    input: &Value,
    security_path: &str,
    response_limit: usize,
) -> Result<Value, String> {
    let response = protected_post_response(connection, path, input, security_path, false).await?;
    decode(response, response_limit).await
}

async fn protected_post_response(
    connection: &Connection,
    path: &str,
    input: &Value,
    security_path: &str,
    stream: bool,
) -> Result<reqwest::Response, String> {
    let security = read(connection, security_path).await?;
    let csrf = security["csrf_token"]
        .as_str()
        .ok_or("授权操作校验不可用")?;
    let target = connection
        .origin
        .join(path)
        .map_err(|_| "学校接口地址无效")?;
    if target.origin() != connection.origin.origin() || connection.origin.scheme() != "https" {
        return Err("授权请求需要同源 HTTPS 学校连接".into());
    }
    let request = connection
        .client
        .post(target)
        .header(
            reqwest::header::ORIGIN,
            connection.origin.origin().ascii_serialization(),
        )
        .header("x-csrf-token", csrf)
        .header("x-request-token", uuid::Uuid::new_v4().to_string())
        .timeout(std::time::Duration::from_secs(
            if stream || path == "api/client-agent/model" {
                165
            } else if path == "api/client-agent/transcribe" {
                55
            } else {
                45
            },
        ))
        .json(input);
    let request = if stream {
        request
            .header(reqwest::header::ACCEPT, "text/event-stream")
            .header(reqwest::header::ACCEPT_ENCODING, "identity")
    } else {
        request
    };
    request
        .send()
        .await
        .map_err(|_| "学校授权接口连接失败".into())
}

async fn decode(response: reqwest::Response, limit: usize) -> Result<Value, String> {
    let status = response.status();
    let value = read_json(response, limit).await?;
    if !status.is_success() || value["code"].as_i64() != Some(0) {
        return Err(value["message"]
            .as_str()
            .unwrap_or("学校权限校验失败")
            .to_owned());
    }
    Ok(value["data"].clone())
}

async fn read_json(mut response: reqwest::Response, limit: usize) -> Result<Value, String> {
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "读取学校信息失败")? {
        if bytes.len() + chunk.len() > limit {
            return Err("学校响应过大".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).map_err(|_| "学校接口格式不正确".into())
}

/// 获取服务器确认的当前账号，禁止使用前端自报账号。
pub async fn account(connection: &Connection) -> Result<u64, String> {
    let context = read(connection, "api/auth/context").await?;
    let id = context["account_id"].as_u64().unwrap_or(0);
    if id == 0 {
        return Err("请先登录学校账号".into());
    }
    Ok(id)
}

/// 生成本机资源命名键，不在文件名暴露学校和账号。
pub fn digest(value: &str) -> String {
    digest_bytes(value.as_bytes())
}

pub fn digest_bytes(value: &[u8]) -> String {
    format!("{:x}", Sha256::digest(value))
}

#[derive(Debug, Clone)]
pub struct ApiFailure {
    pub status: u16,
    pub code: String,
    pub message: String,
    pub retry_after: u64,
}

impl ApiFailure {
    pub fn new(status: u16, code: &str, message: &str) -> Self {
        Self {
            status,
            code: code.into(),
            message: message.chars().take(400).collect(),
            retry_after: 0,
        }
    }
}

pub async fn decode_api(
    mut response: reqwest::Response,
    limit: usize,
) -> Result<Value, ApiFailure> {
    let status = response.status().as_u16();
    let retry = response
        .headers()
        .get("retry-after")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(0);
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| ApiFailure::new(status, "response_read_failed", "读取学校业务响应失败"))?
    {
        if bytes.len() + chunk.len() > limit {
            return Err(ApiFailure::new(
                status,
                "response_too_large",
                "学校能力目录响应过大，请管理员检查服务版本",
            ));
        }
        bytes.extend_from_slice(&chunk);
    }
    let value: Value = serde_json::from_slice(&bytes).map_err(|_| {
        ApiFailure::new(
            status,
            "invalid_response",
            "学校接口没有返回有效 JSON，请检查服务或反向代理",
        )
    })?;
    if !(200..300).contains(&status) || value["code"].as_i64() != Some(0) {
        let code = value["data"]["error"]
            .as_str()
            .filter(|s| {
                s.len() <= 80
                    && s.bytes()
                        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
            })
            .unwrap_or("api_error");
        let mut failure = ApiFailure::new(
            status,
            code,
            value["message"].as_str().unwrap_or("学校业务接口拒绝请求"),
        );
        failure.retry_after = retry.max(value["data"]["retry_after"].as_u64().unwrap_or(0));
        return Err(failure);
    }
    if !value.get("data").is_some_and(Value::is_object) {
        return Err(ApiFailure::new(
            status,
            "invalid_response",
            "学校业务接口返回结构不正确",
        ));
    }
    Ok(value["data"].clone())
}

pub async fn client_agent_session(
    connection: &Connection,
    device_id: &str,
) -> Result<Value, ApiFailure> {
    if connection.cancel.is_cancelled() {
        return Err(ApiFailure::new(0, "connection_closed", "学校会话已关闭"));
    }
    if connection.origin.scheme() != "https" {
        return Err(ApiFailure::new(
            403,
            "https_required",
            "业务工具授权需要学校 HTTPS 地址",
        ));
    }
    let target = connection
        .origin
        .join("api/client-agent/bootstrap")
        .map_err(|_| ApiFailure::new(400, "invalid_origin", "学校地址无效"))?;
    let response = connection
        .client
        .get(target)
        .timeout(std::time::Duration::from_secs(15))
        .send()
        .await
        .map_err(|_| ApiFailure::new(0, "network_error", "无法读取学校授权校验信息，请检查网络"))?;
    let bootstrap = decode_api(response, 1024 * 1024).await?;
    let csrf = bootstrap["csrf_token"]
        .as_str()
        .ok_or_else(|| ApiFailure::new(0, "invalid_response", "学校未返回业务工具授权校验信息"))?;
    let target = connection
        .origin
        .join("api/client-agent/session")
        .map_err(|_| ApiFailure::new(400, "invalid_origin", "学校地址无效"))?;
    let response = connection
        .client
        .post(target)
        .header(
            reqwest::header::ORIGIN,
            connection.origin.origin().ascii_serialization(),
        )
        .header("x-csrf-token", csrf)
        .header("x-request-token", uuid::Uuid::new_v4().to_string())
        .timeout(std::time::Duration::from_secs(20))
        .json(&serde_json::json!({"device_id":device_id}))
        .send()
        .await
        .map_err(|_| {
            ApiFailure::new(
                0,
                "network_error",
                "学校业务授权请求未完成，请点击重新连接，不要重复登录",
            )
        })?;
    decode_api(response, 1024 * 1024).await
}
