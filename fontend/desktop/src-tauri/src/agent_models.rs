use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Value};
use std::{error::Error, io::ErrorKind, sync::OnceLock, time::Duration};
use tokio_util::sync::CancellationToken;
use url::Url;
use zeroize::Zeroize;

mod stream;

pub enum Progress<'a> {
    Heartbeat,
    Buffered,
    Preview(&'a str),
    Usage(&'a Value),
    Text(&'a str, bool),
    Thinking(&'a str, bool, bool),
}

pub(super) use stream::public_text as public_progress;

pub fn qwen38(model: &str, profile: &str) -> bool {
    profile == "qwen3.8"
        || (profile.is_empty()
            && model.to_ascii_lowercase().split('/').any(|name| {
                ["qwen3-8", "qwen3.8"].iter().any(|prefix| {
                    name.strip_prefix(prefix).is_some_and(|suffix| {
                        suffix.is_empty() || suffix.starts_with(['.', '_', ':', '-'])
                    })
                })
            }))
}

pub fn profile_levels(profile: &Value, model: &str) -> &'static [&'static str] {
    let protocol = if profile["model"] == model {
        profile["reasoning_profile"].as_str().unwrap_or("")
    } else {
        ""
    };
    reasoning_levels(profile["endpoint"].as_str().unwrap_or(""), model, protocol)
}

pub fn reasoning_levels(endpoint: &str, model: &str, profile: &str) -> &'static [&'static str] {
    if qwen38(model, profile) {
        return &["none", "low", "medium", "xhigh"];
    }
    match profile {
        "openai" => return &["low", "medium", "high"],
        "deepseek" if model == "deepseek-v4-pro" => return &["high", "max"],
        "deepseek" => return &["low", "high", "max"],
        _ => (),
    }
    let Ok(target) = self::endpoint(endpoint) else {
        return &[];
    };
    let matches = |name: &str| {
        model == name
            || model
                .strip_prefix(name)
                .is_some_and(|suffix| suffix.starts_with("-20") && suffix.len() == 11)
    };
    match target.host_str() {
        Some("api.deepseek.com") if model == "deepseek-v4-pro" => &["high", "max"],
        Some("api.deepseek.com") if matches!(model, "deepseek-flash" | "deepseek-v4-flash") => {
            &["low", "high", "max"]
        }
        Some("api.openai.com")
            if ["gpt-5.2", "gpt-5.4", "gpt-5.4-mini", "gpt-5.4-nano"]
                .into_iter()
                .any(matches) =>
        {
            &["none", "low", "medium", "high", "xhigh"]
        }
        Some("api.openai.com") if matches("gpt-5.1") => &["none", "low", "medium", "high"],
        Some("api.openai.com")
            if ["gpt-5", "gpt-5-mini", "gpt-5-nano"]
                .into_iter()
                .any(matches) =>
        {
            &["minimal", "low", "medium", "high"]
        }
        Some("api.openai.com") if ["o3", "o3-mini", "o4-mini"].into_iter().any(matches) => {
            &["low", "medium", "high"]
        }
        _ => &[],
    }
}

pub fn deepseek_reasoning(endpoint: &str, model: &str, profile: &str) -> bool {
    profile == "deepseek"
        || (profile.is_empty()
            && matches!(
                model,
                "deepseek-flash"
                    | "deepseek-v4-flash"
                    | "deepseek-v4-pro"
                    | "deepseek-reasoner"
                    | "deepseek-chat"
            )
            && self::endpoint(endpoint).is_ok_and(|url| url.host_str() == Some("api.deepseek.com")))
}

pub fn endpoint(value: &str) -> Result<Url, String> {
    if value.len() > 500 || value.chars().any(char::is_control) || value.contains('\\') {
        return Err("模型接口地址无效".into());
    }
    let mut url = Url::parse(value.trim()).map_err(|_| "请输入完整 HTTP 或 HTTPS 模型地址")?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("模型地址仅支持 HTTP/HTTPS，不能包含账号、查询参数或片段".into());
    }
    let path = url.path().trim_end_matches('/');
    let base = path
        .strip_suffix("/chat/completions")
        .or_else(|| path.strip_suffix("/models"))
        .unwrap_or(path)
        .to_owned();
    url.set_path(&format!("{base}/chat/completions"));
    Ok(url)
}

#[derive(Debug)]
pub struct Failure {
    code: &'static str,
    status: Option<u16>,
}

impl Failure {
    fn new(code: &'static str) -> Self {
        Self { code, status: None }
    }

    pub fn reply(&self) -> Value {
        json!({"type":"rpc_result","error":true,"error_code":self.code,"http_status":self.status})
    }

    pub fn unsupported_stream(&self) -> bool {
        self.code == "stream_unsupported"
    }

    fn message(&self) -> String {
        static MESSAGES: OnceLock<Value> = OnceLock::new();
        let messages = MESSAGES.get_or_init(|| {
            serde_json::from_str(include_str!("../../agent/model-errors.json"))
                .expect("embedded model errors")
        });
        let message = messages[self.code].as_str().unwrap_or("模型请求失败");
        match self.status {
            Some(status) => format!("{message}（HTTP {status}）"),
            None => message.to_owned(),
        }
    }
}

fn connection_failure(reason: &reqwest::Error, https: bool) -> Failure {
    if reason.is_timeout() {
        return Failure::new("timeout");
    }
    let mut source: Option<&(dyn Error + 'static)> = Some(reason);
    for _ in 0..16 {
        let Some(error) = source else { break };
        if let Some(error) = error.downcast_ref::<std::io::Error>() {
            match error.kind() {
                ErrorKind::ConnectionRefused => return Failure::new("refused"),
                ErrorKind::PermissionDenied => return Failure::new("denied"),
                ErrorKind::NetworkUnreachable | ErrorKind::HostUnreachable => {
                    return Failure::new("unreachable")
                }
                _ => (),
            }
        }
        let message = error.to_string().to_ascii_lowercase();
        if message.contains("dns error")
            || message.contains("failed to lookup address")
            || message.contains("name or service not known")
            || message.contains("nodename nor servname provided")
        {
            return Failure::new("dns");
        }
        if https && (message.contains("certificate") || message.contains("certvalid")) {
            return Failure::new("tls");
        }
        source = error.source();
    }
    Failure::new(if reason.is_connect() {
        if https {
            "https_connection"
        } else {
            "http_connection"
        }
    } else {
        "connection"
    })
}

fn client(seconds: u64) -> Result<reqwest::Client, Failure> {
    reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(seconds))
        .build()
        .map_err(|_| Failure::new("configuration"))
}

fn http_failure(status: u16, value: &Value, models: bool) -> Failure {
    let code = match status {
        401 => "authentication",
        403 => "forbidden",
        300..=399 => "redirect",
        408 | 504 => "timeout",
        413 => "payload_too_large",
        429 => "rate_limit",
        500..=599 => "server_error",
        _ => {
            let kind = value["error"]["code"]
                .as_str()
                .or_else(|| value["error"]["type"].as_str())
                .unwrap_or("");
            match (status, kind) {
                (_, "stream_interrupted") => "stream_interrupted",
                (_, "model_timeout") => "model_timeout",
                (_, "model_rate_limited") => "rate_limit",
                (_, "response_size") => "response_size",
                (_, "output_tokens_rejected") => "output_tokens_rejected",
                (_, "response_protocol") => "response_protocol",
                (_, "invalid_tool_response") => "invalid_tool_response",
                (400 | 404 | 422, "model_not_found" | "invalid_model" | "model_not_supported") => {
                    "model_not_found"
                }
                (400 | 422, "context_length_exceeded" | "context_window_exceeded") => {
                    "context_limit"
                }
                (404, _) if models => "models_unavailable",
                (404 | 405, _) => "endpoint_not_found",
                (400 | 422, _) => match value["error"]["param"].as_str().unwrap_or("") {
                    "tools" | "functions" => "tools_rejected",
                    "tool_choice" | "function_call" => "tool_choice_rejected",
                    "max_tokens" | "max_completion_tokens" => "output_tokens_rejected",
                    "stream_options"
                    | "stream_options.continuous_usage_stats"
                    | "stream_options.include_usage"
                    | "continuous_usage_stats" => "stream_options_unsupported",
                    "stream" => "stream_unsupported",
                    "messages" => "messages_rejected",
                    _ => "request_invalid",
                },
                _ => "request_invalid",
            }
        }
    };
    Failure {
        code,
        status: Some(status),
    }
}

async fn response_json(
    mut response: reqwest::Response,
    limit: usize,
    models: bool,
) -> Result<Value, Failure> {
    let status = response.status();
    let bound = if status.is_success() {
        limit
    } else {
        64 * 1024
    };
    let mut bytes = Vec::new();
    loop {
        match response.chunk().await {
            Ok(Some(chunk)) if bytes.len() + chunk.len() <= bound => {
                bytes.extend_from_slice(&chunk)
            }
            Ok(None) => break,
            Ok(Some(_)) if status.is_success() => return Err(Failure::new("response_size")),
            Err(_) if status.is_success() => return Err(Failure::new("connection")),
            _ => break,
        }
    }
    if !status.is_success() {
        let value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
        return Err(http_failure(status.as_u16(), &value, models));
    }
    serde_json::from_slice(&bytes).map_err(|_| Failure {
        code: "response_json",
        status: Some(status.as_u16()),
    })
}

pub fn redact(value: &mut Value, key: &str) -> bool {
    if key.is_empty() {
        return false;
    }
    match value {
        Value::String(text) if text.contains(key) => {
            let redacted = text.replace(key, "[已隐藏]");
            text.zeroize();
            *text = redacted;
            true
        }
        Value::Array(items) => items
            .iter_mut()
            .fold(false, |changed, item| redact(item, key) | changed),
        Value::Object(items) => items
            .values_mut()
            .fold(false, |changed, item| redact(item, key) | changed),
        _ => false,
    }
}

pub fn redact_messages(messages: &mut Value, key: &str) {
    if let Some(items) = messages.as_array_mut() {
        for message in items {
            for field in ["reasoning_content", "reasoningContent"] {
                if let Some(text) = message.get_mut(field) {
                    redact(text, key);
                }
            }
            if let Some(content) = message.get_mut("content") {
                if let Some(parts) = content.as_array_mut() {
                    for part in parts {
                        let field = match part["type"].as_str() {
                            Some("text") => Some("text"),
                            Some("toolCall") => Some("arguments"),
                            _ => None,
                        };
                        if let Some(value) = field.and_then(|field| part.get_mut(field)) {
                            redact(value, key);
                        }
                    }
                } else {
                    redact(content, key);
                }
            }
            if let Some(calls) = message.get_mut("tool_calls").and_then(Value::as_array_mut) {
                for call in calls {
                    if let Some(arguments) = call
                        .get_mut("function")
                        .and_then(|function| function.get_mut("arguments"))
                    {
                        redact(arguments, key);
                    }
                }
            }
        }
    }
}

pub async fn complete(
    config: &Value,
    body: &Value,
    cancel: &CancellationToken,
    mut progress: impl FnMut(Progress<'_>),
) -> Result<Value, Failure> {
    let target = endpoint(config["endpoint"].as_str().unwrap_or(""))
        .map_err(|_| Failure::new("configuration"))?;
    let https = target.scheme() == "https";
    let key = config["api_key"].as_str().unwrap_or("");
    let model = config["model"].as_str().unwrap_or("");
    if key.is_empty()
        || key.len() > 2048
        || key.chars().any(char::is_control)
        || model.is_empty()
        || model.len() > 160
        || model.chars().any(char::is_control)
    {
        return Err(Failure::new("configuration"));
    }
    let input = body
        .as_object()
        .ok_or_else(|| Failure::new("request_invalid"))?;
    if input.keys().any(|key| {
        ![
            "messages",
            "tools",
            "tool_choice",
            "max_tokens",
            "reasoning_effort",
        ]
        .contains(&key.as_str())
    }) || body["messages"]
        .as_array()
        .is_none_or(|items| items.is_empty() || items.len() > 64)
        || body
            .get("tools")
            .is_some_and(|tools| tools.as_array().is_none_or(|items| items.len() > 32))
        || body
            .get("tool_choice")
            .is_some_and(|choice| !matches!(choice.as_str(), Some("none" | "auto" | "required")))
        || body.get("max_tokens").is_some_and(|tokens| {
            tokens
                .as_u64()
                .is_none_or(|count| !(1..=8192).contains(&count))
        })
    {
        return Err(Failure::new("request_invalid"));
    }
    if serde_json::to_vec(body)
        .map_err(|_| Failure::new("request_invalid"))?
        .len()
        > 512 * 1024
    {
        return Err(Failure::new("payload_too_large"));
    }
    let mut request = body.clone();
    let profile = config["reasoning_profile"].as_str().unwrap_or("");
    let levels = reasoning_levels(target.as_str(), model, profile);
    if let Some(effort) = body.get("reasoning_effort") {
        if effort.as_str().is_none_or(|value| !levels.contains(&value)) {
            return Err(Failure::new("request_invalid"));
        }
        if deepseek_reasoning(target.as_str(), model, profile) {
            request["thinking"] = json!({"type":"enabled"});
        }
    }
    if target.host_str() == Some("api.openai.com") && !levels.is_empty() {
        if let Some(tokens) = request.as_object_mut().unwrap().remove("max_tokens") {
            request["max_completion_tokens"] = tokens;
        }
    }
    redact_messages(&mut request["messages"], key);
    if let Some(tools) = request.get_mut("tools").and_then(Value::as_array_mut) {
        for tool in tools {
            if let Some(function) = tool.get_mut("function").and_then(Value::as_object_mut) {
                if let Some(description) = function.get_mut("description") {
                    redact(description, key);
                }
                if function
                    .get("name")
                    .and_then(Value::as_str)
                    .is_some_and(|name| name.starts_with("mcp_"))
                {
                    if let Some(parameters) = function.get_mut("parameters") {
                        redact(parameters, key);
                    }
                }
            }
        }
    }
    request["model"] = json!(model);
    request["stream"] = json!(true);
    let qwen = qwen38(model, profile);
    if qwen {
        request["stream_options"] = json!({"include_usage":true,"continuous_usage_stats":true});
    } else if matches!(
        target.host_str(),
        Some("api.openai.com" | "api.deepseek.com")
    ) {
        request["stream_options"] = json!({"include_usage":true});
    }
    let operation = async {
        let client = client(180)?;
        loop {
            let response = client
                .post(target.clone())
                .bearer_auth(key)
                .header(
                    reqwest::header::ACCEPT,
                    "text/event-stream, application/json",
                )
                .json(&request)
                .send()
                .await
                .map_err(|reason| connection_failure(&reason, https))?;
            let format = ReplyFormat {
                qwen,
                thinking: request["reasoning_effort"] != "none",
            };
            match receive(response, key, format, &mut progress).await {
                Err(failure)
                    if failure.code == "stream_options_unsupported"
                        && request["stream_options"].is_object() =>
                {
                    request.as_object_mut().unwrap().remove("stream_options");
                }
                Err(failure)
                    if failure.code == "stream_unsupported" && request["stream"] == true =>
                {
                    request["stream"] = json!(false);
                    request.as_object_mut().unwrap().remove("stream_options");
                }
                result => return result,
            }
        }
    };
    tokio::select! { biased;
        _ = cancel.cancelled() => Err(Failure::new("cancelled")),
        result = operation => result,
    }
}

#[derive(Clone, Copy, Default)]
pub struct ReplyFormat {
    pub qwen: bool,
    pub thinking: bool,
}

pub async fn receive(
    response: reqwest::Response,
    key: &str,
    format: ReplyFormat,
    mut progress: impl FnMut(Progress<'_>),
) -> Result<Value, Failure> {
    let streaming = response.status().is_success()
        && response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .is_some_and(|value| {
                value
                    .split(';')
                    .next()
                    .is_some_and(|mime| mime.trim().eq_ignore_ascii_case("text/event-stream"))
            });
    let response = if streaming {
        progress(Progress::Heartbeat);
        stream::read(response, key, format, &mut progress).await?
    } else {
        if response.status().is_success() {
            progress(Progress::Buffered);
        }
        response_json(response, 4 * 1024 * 1024, false).await?
    };
    finish_reply(&response, key, format, progress)
}

pub fn finish_reply(
    response: &Value,
    key: &str,
    format: ReplyFormat,
    mut progress: impl FnMut(Progress<'_>),
) -> Result<Value, Failure> {
    let value = normalize_completion(response, key, format)?;
    let answer = &value["choices"][0]["message"];
    for (field, summary) in [("reasoning_content", false), ("reasoning_summary", true)] {
        if let Some(text) = answer[field]
            .as_str()
            .map(|text| stream::display_part(text, true))
            .filter(|text| !text.is_empty())
        {
            progress(Progress::Thinking(text, summary, true));
        }
    }
    if let Some(text) = answer["content"]
        .as_str()
        .map(|text| stream::display_part(text, true))
        .filter(|text| !text.is_empty())
    {
        progress(Progress::Text(text, true));
    }
    Ok(value)
}

fn usage_counts(usage: &Value) -> Value {
    let mut counts = json!({});
    for (field, source) in [
        ("prompt_tokens", "input_tokens"),
        ("completion_tokens", "output_tokens"),
        ("total_tokens", "total_tokens"),
        ("prompt_cache_hit_tokens", "prompt_cache_hit_tokens"),
        ("prompt_cache_miss_tokens", "prompt_cache_miss_tokens"),
    ] {
        if let Some(count) = usage[field].as_u64().or_else(|| usage[source].as_u64()) {
            counts[field] = json!(count);
        }
    }
    if let Some(cached) = usage["prompt_tokens_details"]["cached_tokens"]
        .as_u64()
        .or_else(|| usage["input_tokens_details"]["cached_tokens"].as_u64())
    {
        counts["prompt_tokens_details"] = json!({"cached_tokens":cached});
    }
    if let Some(reasoning) = usage["completion_tokens_details"]["reasoning_tokens"]
        .as_u64()
        .or_else(|| usage["output_tokens_details"]["reasoning_tokens"].as_u64())
        .or_else(|| usage["reasoning_tokens"].as_u64())
    {
        counts["reasoning_tokens"] = json!(reasoning);
    }
    counts
}

fn normalize_completion(
    response: &Value,
    key: &str,
    format: ReplyFormat,
) -> Result<Value, Failure> {
    let choice = response["choices"]
        .as_array()
        .and_then(|items| items.first())
        .ok_or_else(|| Failure::new("response_protocol"))?;
    let message = &choice["message"];
    if !message.is_object() || (!message["role"].is_null() && message["role"] != "assistant") {
        return Err(Failure::new("response_protocol"));
    }
    let mut parts = stream::Parts::default();
    parts.append(message);
    let (content, reasoning) = parts.split(
        format,
        Some(choice["finish_reason"].as_str().unwrap_or("stop")),
    );
    let mut calls = message["tool_calls"].clone();
    if calls.is_null() && message["function_call"].is_object() {
        calls = json!([{"type":"function","function":message["function_call"]}]);
    }
    let mut value = json!({"choices":[{"message":{"role":"assistant","content":content,"tool_calls":calls,"reasoning_content":reasoning,"reasoning_summary":parts.summary},"finish_reason":choice["finish_reason"]}]});
    if response["usage"].is_object() {
        value["usage"] = usage_counts(&response["usage"]);
    }
    redact(&mut value["choices"][0]["message"]["content"], key);
    redact(
        &mut value["choices"][0]["message"]["reasoning_content"],
        key,
    );
    redact(
        &mut value["choices"][0]["message"]["reasoning_summary"],
        key,
    );
    if let Some(calls) = value["choices"][0]["message"]["tool_calls"].as_array_mut() {
        if !calls.is_empty()
            && !matches!(
                choice["finish_reason"].as_str(),
                Some("stop" | "tool_calls" | "function_call")
            )
        {
            return Err(Failure::new("stream_interrupted"));
        }
        for call in calls {
            if call.is_object() && call["type"].is_null() {
                call["type"] = json!("function");
            }
            if let Some(id) = call.get_mut("id") {
                redact(id, key);
            }
            let function = call
                .get_mut("function")
                .and_then(Value::as_object_mut)
                .ok_or_else(|| Failure::new("response_protocol"))?;
            let arguments = function
                .get_mut("arguments")
                .ok_or_else(|| Failure::new("response_protocol"))?;
            if arguments.is_object() {
                *arguments = Value::String(arguments.to_string());
            }
            if !arguments.is_string() {
                return Err(Failure::new("response_protocol"));
            }
            redact(arguments, key);
        }
    }
    if serde_json::to_vec(&value)
        .map_err(|_| Failure::new("response_protocol"))?
        .len()
        > 4 * 1024 * 1024 - 1024
    {
        return Err(Failure::new("response_size"));
    }
    Ok(value)
}

pub fn audio(input: &Value) -> Result<(&str, Vec<u8>, &'static str), String> {
    let mime = input["mime"].as_str().unwrap_or("");
    let bytes = STANDARD
        .decode(input["audio"].as_str().unwrap_or(""))
        .map_err(|_| "录音格式无效")?;
    let extension = match mime {
        "audio/webm" if bytes.starts_with(b"\x1a\x45\xdf\xa3") => "webm",
        "audio/mp4" if bytes.get(4..8) == Some(b"ftyp") => "m4a",
        "audio/ogg" if bytes.starts_with(b"OggS") => "ogg",
        "audio/wav" if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WAVE") => "wav",
        _ => return Err("录音格式无效".into()),
    };
    if bytes.len() > 1024 * 1024 {
        return Err("录音超过 1 MiB，请缩短后重试".into());
    }
    Ok((mime, bytes, extension))
}

pub async fn transcribe(
    config: &Value,
    mime: &str,
    bytes: Vec<u8>,
    extension: &str,
) -> Result<Value, String> {
    let mut target = endpoint(config["endpoint"].as_str().unwrap_or(""))?;
    let base = target
        .path()
        .strip_suffix("/chat/completions")
        .unwrap_or("");
    target.set_path(&format!("{base}/audio/transcriptions"));
    let model = config["transcription_model"]
        .as_str()
        .filter(|name| !name.is_empty())
        .ok_or("当前提供方未配置转写模型")?;
    let key = config["api_key"].as_str().unwrap_or("");
    let file = reqwest::multipart::Part::bytes(bytes)
        .file_name(format!("recording.{extension}"))
        .mime_str(mime)
        .map_err(|_| "录音格式不受支持")?;
    let form = reqwest::multipart::Form::new()
        .text("model", model.to_owned())
        .part("file", file);
    let response = client(45)
        .map_err(|failure| failure.message())?
        .post(target.clone())
        .bearer_auth(key)
        .multipart(form)
        .send()
        .await
        .map_err(|reason| connection_failure(&reason, target.scheme() == "https").message())?;
    let value = response_json(response, 256 * 1024, false)
        .await
        .map_err(|failure| failure.message())?;
    let text = value["text"]
        .as_str()
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .ok_or("转写服务没有返回文字")?;
    Ok(json!({"text":stream::public_text(text, key, true)}))
}

pub async fn inspect(
    config: &Value,
    action: &str,
    cancel: &CancellationToken,
) -> Result<Value, String> {
    let mut target = endpoint(config["endpoint"].as_str().unwrap_or(""))?;
    let https = target.scheme() == "https";
    let key = config["api_key"].as_str().unwrap_or("");
    if key.is_empty() || key.len() > 2048 || key.chars().any(char::is_control) {
        return Err("请填写有效的 API Key".into());
    }
    let client = client(25).map_err(|failure| failure.message())?;
    let request = if action == "models" {
        let base = target
            .path()
            .strip_suffix("/chat/completions")
            .unwrap_or("")
            .to_owned();
        target.set_path(&format!("{base}/models"));
        client.get(target).bearer_auth(key)
    } else {
        let model = config["model"].as_str().unwrap_or("").trim();
        if model.is_empty() || model.len() > 160 || model.chars().any(char::is_control) {
            return Err("请选择或填写要检查的模型".into());
        }
        client.post(target).bearer_auth(key).json(&json!({"model":model,"messages":[{"role":"user","content":"请回复 OK"}],"max_tokens":16,"stream":false}))
    };
    let operation = async {
        let response = request
            .send()
            .await
            .map_err(|reason| connection_failure(&reason, https).message())?;
        let value = response_json(response, 2 * 1024 * 1024, action == "models")
            .await
            .map_err(|failure| failure.message())?;
        if action != "models" {
            if value["choices"]
                .as_array()
                .is_none_or(|items| items.is_empty())
            {
                return Err(Failure::new("response_protocol").message());
            }
            return Ok(json!({"ok":true,"message":"本机已成功调用所选模型"}));
        }
        let items = value["data"]
            .as_array()
            .ok_or("模型列表需使用 OpenAI 兼容的 data 数组格式")?;
        if items.len() > 2000 {
            return Err("模型列表超过 2000 项，请缩小服务暴露范围".into());
        }
        let mut models = items
            .iter()
            .filter_map(|item| item["id"].as_str())
            .filter(|id| {
                !id.is_empty() && *id != key && id.len() <= 160 && !id.chars().any(char::is_control)
            })
            .map(str::to_owned)
            .collect::<Vec<_>>();
        models.sort();
        models.dedup();
        Ok(
            json!({"models":models.into_iter().map(|id| json!({"id":id,"reasoning_levels":profile_levels(config, &id)})).collect::<Vec<_>>(),"message":"模型列表来自本机直接请求"}),
        )
    };
    tokio::select! { biased;
        _ = cancel.cancelled() => Err("模型连接已取消".into()),
        result = operation => result,
    }
}
