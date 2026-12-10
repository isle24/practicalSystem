use super::{http_failure, Failure, Progress};
use serde_json::{json, Value};
use std::collections::BTreeMap;

const LIMIT: usize = 4 * 1024 * 1024;

#[derive(Default)]
struct ToolCall {
    id: String,
    name: String,
    arguments: String,
}

#[derive(Default)]
struct Completion {
    text: String,
    reasoning: String,
    summary: String,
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
            return Ok(true);
        }
        let frame: Value =
            serde_json::from_slice(data).map_err(|_| Failure::new("response_protocol"))?;
        if frame["error"].is_object() {
            let failure = http_failure(400, &frame, false);
            return Err(
                if (!self.text.is_empty()
                    || !self.reasoning.is_empty()
                    || !self.summary.is_empty()
                    || !self.calls.is_empty())
                    && failure.unsupported_stream()
                {
                    Failure::new("stream_interrupted")
                } else {
                    failure
                },
            );
        }
        if frame["agent_buffered"] == true {
            progress(Progress::Buffered);
            return Ok(false);
        }
        if frame["usage"].is_object() {
            self.usage = frame["usage"].clone();
        }
        let choice = &frame["choices"][0];
        if choice["message"].is_object() {
            self.buffered = Some(frame);
            return Ok(false);
        }
        let delta = &choice["delta"];
        if let Some(fragment) = delta["reasoning_content"]
            .as_str()
            .filter(|text| !text.is_empty())
        {
            self.reasoning.push_str(fragment);
            progress(Progress::Thinking(
                &public_text(&self.reasoning, key, false),
                false,
                false,
            ));
        }
        if let Some(fragment) = delta["reasoning_summary"]
            .as_str()
            .filter(|text| !text.is_empty())
        {
            self.summary.push_str(fragment);
            progress(Progress::Thinking(
                &public_text(&self.summary, key, false),
                true,
                false,
            ));
        }
        if let Some(fragment) = delta["content"].as_str().filter(|text| !text.is_empty()) {
            self.text.push_str(fragment);
            progress(Progress::Text(&public_text(&self.text, key, false), false));
        }
        for call in delta["tool_calls"].as_array().into_iter().flatten() {
            let index = call["index"]
                .as_u64()
                .filter(|index| *index < 32)
                .ok_or_else(|| Failure::new("response_protocol"))? as usize;
            let entry = self.calls.entry(index).or_default();
            if let Some(id) = call["id"].as_str() {
                entry.id.push_str(id);
            }
            if let Some(name) = call["function"]["name"].as_str() {
                entry.name.push_str(name);
            }
            if let Some(arguments) = call["function"]["arguments"].as_str() {
                entry.arguments.push_str(arguments);
            }
        }
        if let Some(reason) = choice["finish_reason"].as_str() {
            self.finish_reason = Some(reason.to_owned());
        }
        Ok(false)
    }

    fn finish(self) -> Result<Value, Failure> {
        if let Some(buffered) = self.buffered {
            return Ok(buffered);
        }
        let reason = self
            .finish_reason
            .ok_or_else(|| Failure::new("stream_interrupted"))?;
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
            json!({"choices":[{"message":{"role":"assistant","content":self.text,
            "reasoning_content":self.reasoning,"reasoning_summary":self.summary,"tool_calls":calls},
            "finish_reason":reason}],"usage":self.usage}),
        )
    }
}

pub(super) async fn read(
    mut response: reqwest::Response,
    key: &str,
    progress: &mut impl FnMut(Progress<'_>),
) -> Result<Value, Failure> {
    let mut completion = Completion::default();
    let mut bytes = Vec::new();
    let mut data = Vec::new();
    let mut read_bytes = 0;
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| Failure::new("stream_interrupted"))?
    {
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
            if line.is_empty() && !data.is_empty() {
                if completion.frame(&data, key, progress)? {
                    return completion.finish();
                }
                data.clear();
            } else if let Some(field) = line.strip_prefix(b"data:") {
                if !data.is_empty() {
                    data.push(b'\n');
                }
                data.extend_from_slice(field.strip_prefix(b" ").unwrap_or(field));
            }
        }
        bytes.drain(..consumed);
    }
    if !bytes.is_empty() || !data.is_empty() {
        return Err(Failure::new("stream_interrupted"));
    }
    completion.finish()
}
