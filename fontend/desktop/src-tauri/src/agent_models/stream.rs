use super::{http_failure, usage_counts, Failure, Progress, ReplyFormat};
use serde_json::{json, Value};
use std::collections::BTreeMap;

const LIMIT: usize = 32 * 1024 * 1024;

// 普通文本的工具参数不进入进度和断点。含 Markdown 代码的内容由渲染层区分。
pub(super) fn display_part(text: &str, complete: bool) -> &str {
    let tag = "<tool_call>";
    if let Some((prefix, _)) = text.split_once(tag) {
        if !prefix.contains('`') && !prefix.contains("~~~") {
            return prefix;
        }
    }
    if let Some(index) = text.rfind('<') {
        let tail = &text[index..];
        if (!complete || tail.starts_with("<tool_")) && tail != tag && tag.starts_with(tail) {
            return &text[..index];
        }
    }
    text
}

fn pending_thought(text: &str) -> &str {
    let text = display_part(text.trim_start(), false);
    if "<think>".starts_with(text)
        || "<tool_call>".starts_with(text)
        || text.starts_with("<tool_call>")
    {
        return "";
    }
    let raw = text.strip_prefix("<think>").unwrap_or(text);
    for i in (1.."</think>".len()).rev() {
        if let Some(prefix) = raw.strip_suffix(&"</think>"[..i]) {
            return prefix;
        }
    }
    raw
}

#[derive(Default)]
struct ToolCall {
    id: String,
    name: String,
    arguments: String,
}

#[derive(Default)]
pub(super) struct Parts {
    text: String,
    reasoning: String,
    pub summary: String,
}

impl Parts {
    pub fn append(&mut self, delta: &Value) {
        if let Some(value) = ["reasoning_content", "reasoning", "thinking"]
            .iter()
            .filter_map(|field| delta[*field].as_str())
            .find(|value| !value.is_empty())
        {
            self.reasoning.push_str(value);
        }
        if let Some(value) = delta["reasoning_summary"].as_str() {
            self.summary.push_str(value);
        }
        let before = self.text.len();
        if let Some(value) = delta["content"].as_str() {
            self.text.push_str(value);
        }
        for part in delta["content"].as_array().into_iter().flatten() {
            let Some(text) = part["text"].as_str().or_else(|| part["thinking"].as_str()) else {
                continue;
            };
            match part["type"].as_str() {
                Some("text" | "output_text") => self.text.push_str(text),
                Some("thinking" | "reasoning" | "reasoning_content") => {
                    self.reasoning.push_str(text)
                }
                Some("reasoning_summary") => self.summary.push_str(text),
                _ => (),
            }
        }
        if before == self.text.len() {
            if let Some(value) = delta["refusal"].as_str() {
                self.text.push_str(value);
            }
        }
    }

    pub fn split(&self, format: ReplyFormat, finish: Option<&str>) -> (&str, String) {
        let text = self.text.trim_start();
        let mut reasoning = self.reasoning.clone();
        let implicit = format.qwen && format.thinking && reasoning.is_empty();
        if text.starts_with("<think>") || implicit {
            let raw = text.strip_prefix("<think>").unwrap_or(text);
            if let Some((thought, answer)) = raw.split_once("</think>") {
                reasoning.push_str(thought.trim());
                return (answer.trim_start_matches(['\r', '\n']), reasoning);
            }
            if !implicit || text.starts_with("<think>") || finish == Some("length") {
                reasoning.push_str(if finish.is_none() {
                    pending_thought(text)
                } else {
                    raw
                });
                return ("", reasoning);
            }
            if finish.is_none() {
                return ("", reasoning);
            }
        }
        if finish.is_none()
            && ("<think>".starts_with(text) || (format.qwen && "<tool_call>".starts_with(text)))
        {
            return ("", reasoning);
        }
        let content = if format.qwen {
            self.text.trim_start_matches(['\r', '\n'])
        } else {
            &self.text
        };
        (content, reasoning)
    }
}

#[derive(Default)]
struct Completion {
    parts: Parts,
    preview: String,
    format: ReplyFormat,
    calls: BTreeMap<usize, ToolCall>,
    usage: Value,
    finish_reason: Option<String>,
    buffered: Option<Value>,
}

pub(crate) fn public_text(text: &str, key: &str, complete: bool) -> String {
    if key.is_empty() {
        return text.to_owned();
    }
    let text = text.replace(key, "[已隐藏]");
    if !complete {
        for end in (1..=text.len().min(key.len() - 1)).rev() {
            if let Some(prefix) = key.get(..end) {
                if let Some(safe) = text.strip_suffix(prefix) {
                    return safe.to_owned();
                }
            }
        }
    }
    text
}

impl Completion {
    fn frame(
        &mut self,
        data: &[u8],
        key: &str,
        progress: &mut impl FnMut(Progress<'_>),
    ) -> Result<bool, Failure> {
        if data == b"[DONE]" {
            if self.finish_reason.is_none()
                && self.calls.is_empty()
                && !self.parts.text.contains("<tool_call>")
            {
                self.finish_reason = Some("stop".into());
            }
            return Ok(true);
        }
        let frame: Value =
            serde_json::from_slice(data).map_err(|_| Failure::new("response_protocol"))?;
        if frame["error"].is_object() {
            let mut failure = http_failure(400, &frame, false);
            failure.status = None;
            return Err(
                if (!self.preview.is_empty()
                    || self.usage.is_object()
                    || self.buffered.is_some()
                    || !self.parts.text.is_empty()
                    || !self.parts.reasoning.is_empty()
                    || !self.parts.summary.is_empty()
                    || !self.calls.is_empty())
                    && (failure.unsupported_stream()
                        || matches!(
                            failure.code,
                            "stream_options_unsupported"
                                | "context_limit"
                                | "output_tokens_rejected"
                        ))
                {
                    Failure::new("response_protocol")
                } else {
                    failure
                },
            );
        }
        if frame["agent_buffered"] == true {
            progress(Progress::Buffered);
            return Ok(false);
        }
        if let Some(prefix) = frame["agent_prefix"]
            .as_str()
            .filter(|_| key.is_empty() && self.format.qwen)
        {
            self.preview.push_str(prefix);
            progress(Progress::Preview(pending_thought(&self.preview)));
        }
        if frame["usage"].is_object() {
            let counts = usage_counts(&frame["usage"]);
            if let Value::Object(fields) = counts {
                for (key, count) in fields {
                    self.usage[key] = count;
                }
            }
            if self.usage.is_object() {
                progress(Progress::Usage(&self.usage));
            }
        }
        let choice = &frame["choices"][0];
        if choice["message"].is_object() {
            self.buffered = Some(frame);
            return Ok(false);
        }
        let delta = &choice["delta"];
        let before = (
            self.parts.text.len(),
            self.parts.reasoning.len(),
            self.parts.summary.len(),
        );
        self.parts.append(delta);
        if self.parts.text.len() != before.0 || self.parts.reasoning.len() != before.1 {
            let (text, reasoning) = self.parts.split(self.format, None);
            let close = self.parts.text.find("</think>");
            if self.format.qwen
                && self.format.thinking
                && text.is_empty()
                && reasoning.is_empty()
                && close.is_none()
            {
                let pending = pending_thought(&self.parts.text);
                progress(Progress::Preview(&public_text(pending, key, false)));
            }
            if !reasoning.is_empty()
                && (text.is_empty()
                    || self.parts.reasoning.len() != before.1
                    || close.is_some_and(|offset| offset + "</think>".len() > before.0))
            {
                progress(Progress::Thinking(
                    &public_text(display_part(&reasoning, false), key, false),
                    false,
                    false,
                ));
            }
            let text = display_part(text, false);
            if !text.is_empty() {
                progress(Progress::Text(&public_text(text, key, false), false));
            }
        }
        if self.parts.summary.len() != before.2 {
            progress(Progress::Thinking(
                &public_text(display_part(&self.parts.summary, false), key, false),
                true,
                false,
            ));
        }
        let legacy;
        let calls = if delta["function_call"].is_object() {
            legacy = [json!({"index":0,"function":delta["function_call"]})];
            &legacy[..]
        } else {
            delta["tool_calls"]
                .as_array()
                .map(Vec::as_slice)
                .unwrap_or_default()
        };
        for (position, call) in calls.iter().enumerate() {
            let index = match call.get("index") {
                None => position,
                Some(value) => value
                    .as_u64()
                    .filter(|index| *index < 32)
                    .ok_or_else(|| Failure::new("response_protocol"))?
                    as usize,
            };
            if index >= 32 || (!call["type"].is_null() && call["type"] != "function") {
                return Err(Failure::new("response_protocol"));
            }
            let entry = self.calls.entry(index).or_default();
            if let Some(id) = call["id"].as_str().filter(|id| *id != entry.id) {
                entry.id.push_str(id);
            }
            if let Some(name) = call["function"]["name"].as_str() {
                entry.name.push_str(name);
            }
            if let Some(arguments) = call["function"]["arguments"].as_str() {
                entry.arguments.push_str(arguments);
            } else if call["function"]["arguments"].is_object() {
                entry
                    .arguments
                    .push_str(&call["function"]["arguments"].to_string());
            }
        }
        if let Some(reason) = choice["finish_reason"].as_str() {
            self.finish_reason = Some(reason.to_owned());
        }
        Ok(false)
    }

    // 仅向学校模型的上层续写逻辑返回已确认的正文。
    fn interrupted(&self, key: &str, error: Failure) -> Result<Value, Failure> {
        if !key.is_empty()
            || !matches!(error.code, "stream_interrupted" | "model_timeout")
            || self.finish_reason.is_some()
            || self.buffered.is_some()
            || !self.calls.is_empty()
        {
            return Err(error);
        }
        let (text, _) = self.parts.split(self.format, None);
        if text.trim().is_empty() || text.contains("<tool_call") {
            return Err(error);
        }
        Ok(
            json!({"choices":[{"message":{"role":"assistant","content":text},
            "finish_reason":"interrupted"}],"usage":self.usage}),
        )
    }

    fn finish(self) -> Result<Value, Failure> {
        if let Some(mut buffered) = self.buffered {
            if self.usage.is_object() {
                buffered["usage"] = self.usage;
            }
            return Ok(buffered);
        }
        let mut reason = self
            .finish_reason
            .ok_or_else(|| Failure::new("stream_interrupted"))?;
        if !self.calls.is_empty() && matches!(reason.as_str(), "stop" | "function_call") {
            reason = "tool_calls".into();
        }
        if !self.calls.is_empty() && reason == "length" {
            return Err(Failure::new("stream_interrupted"));
        }
        if !matches!(
            reason.as_str(),
            "stop" | "length" | "tool_calls" | "function_call"
        ) || (!self.calls.is_empty() && reason != "tool_calls")
        {
            return Err(Failure::new("response_protocol"));
        }
        let calls: Vec<_> = self.calls.into_values().map(|call| json!({
            "id":call.id,"type":"function","function":{"name":call.name,"arguments":call.arguments}
        })).collect();
        Ok(
            json!({"choices":[{"message":{"role":"assistant","content":self.parts.text,
            "reasoning_content":self.parts.reasoning,"reasoning_summary":self.parts.summary,"tool_calls":calls},
            "finish_reason":reason}],"usage":self.usage}),
        )
    }
}

pub(super) async fn read(
    mut response: reqwest::Response,
    key: &str,
    format: ReplyFormat,
    progress: &mut impl FnMut(Progress<'_>),
) -> Result<Value, Failure> {
    let mut completion = Completion {
        format,
        ..Default::default()
    };
    let mut bytes = Vec::new();
    let mut data = Vec::new();
    let mut read_bytes = 0;
    loop {
        let next = if key.is_empty() {
            match tokio::time::timeout(std::time::Duration::from_secs(135), response.chunk()).await
            {
                Ok(chunk) => chunk,
                Err(_) => return completion.interrupted(key, Failure::new("model_timeout")),
            }
        } else {
            response.chunk().await
        };
        let chunk = match next {
            Ok(Some(chunk)) => chunk,
            Ok(None) => break,
            Err(_) => return completion.interrupted(key, Failure::new("stream_interrupted")),
        };
        read_bytes += chunk.len();
        if read_bytes > LIMIT {
            return Err(Failure::new("response_size"));
        }
        bytes.extend_from_slice(&chunk);
        let mut consumed = 0;
        for line in bytes.split_inclusive(|byte| *byte == b'\n') {
            let Some(line) = line.strip_suffix(b"\n") else {
                break;
            };
            consumed += line.len() + 1;
            let line = line.strip_suffix(b"\r").unwrap_or(line);
            if line == b": agent-alive" && key.is_empty() {
                progress(Progress::Heartbeat);
            } else if line.is_empty() && !data.is_empty() {
                match completion.frame(&data, key, progress) {
                    Ok(true) => return completion.finish(),
                    Ok(false) => data.clear(),
                    Err(error) => return completion.interrupted(key, error),
                }
            } else if let Some(field) = line.strip_prefix(b"data:") {
                if !data.is_empty() {
                    data.push(b'\n');
                }
                data.extend_from_slice(field.strip_prefix(b" ").unwrap_or(field));
            }
        }
        bytes.drain(..consumed);
    }
    if let Some(field) = bytes.strip_prefix(b"data:") {
        if !data.is_empty() {
            data.push(b'\n');
        }
        data.extend_from_slice(field.trim_ascii());
    } else if !bytes.trim_ascii().is_empty() && !bytes.starts_with(b":") {
        return completion.interrupted(key, Failure::new("stream_interrupted"));
    }
    if !data.is_empty() {
        if let Err(error) = completion.frame(&data, key, progress) {
            return completion.interrupted(key, error);
        }
    }
    if completion.finish_reason.is_none() && completion.buffered.is_none() {
        return completion.interrupted(key, Failure::new("stream_interrupted"));
    }
    completion.finish()
}
