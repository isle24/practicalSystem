use crate::agent_store;
use fs2::FileExt;
use serde_json::{json, Value};
use std::fs::File;
use tauri::AppHandle;

pub(crate) struct Queue {
    scope: Value,
    pub turns: Vec<Value>,
    _guard: File,
}

impl Queue {
    fn scope(account: &Value) -> Value {
        let mut scope = account.clone();
        scope["storage"] = json!("conversation-queue:v1");
        scope
    }

    pub fn list(app: &AppHandle, account: &Value) -> Result<Vec<Value>, String> {
        let mut data = agent_store::read_locked(app, &Self::scope(account))?;
        Ok(data["turns"]
            .as_array_mut()
            .map(std::mem::take)
            .unwrap_or_default())
    }

    pub fn open(app: &AppHandle, account: &Value) -> Result<Self, String> {
        let scope = Self::scope(account);
        let guard = agent_store::lock_file(app, &scope)?;
        guard.lock_exclusive().map_err(|_| "无法锁定会话消息队列")?;
        let turns = Self::list(app, account)?;
        Ok(Self {
            scope,
            turns,
            _guard: guard,
        })
    }

    pub fn position(&self, conversation: &Value, id: &Value) -> Result<usize, String> {
        self.turns
            .iter()
            .position(|turn| &turn["conversation_id"] == conversation && &turn["id"] == id)
            .ok_or_else(|| "这条消息已离开当前会话的队列".into())
    }

    pub fn save(&self, app: &AppHandle) -> Result<(), String> {
        agent_store::write_locked(
            app,
            &self.scope,
            &json!({"scope":self.scope,"turns":self.turns}),
        )
    }
}
