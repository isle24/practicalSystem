use serde_json::{json, Value};
use std::sync::LazyLock;

const MENU_GUIDES: &str =
    include_str!("../../agent/skills/practical-system/references/menu-guides.json");
pub const WORKFLOWS: &str =
    include_str!("../../agent/skills/practical-system/references/workflows.md");
static GUIDES: LazyLock<Result<Vec<Value>, serde_json::Error>> =
    LazyLock::new(|| serde_json::from_str(MENU_GUIDES));

fn workflows() -> impl Iterator<Item = (&'static str, &'static str)> {
    WORKFLOWS.split("\n## ").skip(1).filter_map(|section| {
        let (title, text) = section.split_once('\n')?;
        Some((title.trim(), text.trim()))
    })
}

pub fn instructions() -> String {
    let mut sections = workflows();
    let common = sections.next().map(|(_, text)| text).unwrap_or("");
    let titles = sections
        .map(|(title, _)| title)
        .collect::<Vec<_>>()
        .join("、");
    format!("{common}\n\n可按章节读取的业务流程：{titles}")
}

fn keywords(value: &str) -> Vec<String> {
    let mut text = value
        .trim()
        .to_lowercase()
        .replace("走访核验", "走访检查")
        .replace("走访情况", "走访记录");
    for filler in [
        "请问",
        "帮我",
        "我想",
        "查看",
        "查询",
        "如何",
        "怎么",
        "在哪里",
        "在哪",
        "为什么",
        "找不到",
        "能不能",
    ] {
        text = text.replace(filler, " ");
    }
    let terms: Vec<_> = text
        .split(|c: char| c.is_whitespace() || "，,、/？?「」：".contains(c))
        .filter(|part| !part.is_empty() && !matches!(*part, "的" | "了" | "呢" | "吗"))
        .map(str::to_owned)
        .collect();
    if terms.is_empty() && !value.trim().is_empty() {
        return vec![value.trim().to_lowercase()];
    }
    terms
}

fn matches_guide<'a>(guide: &'a Value, terms: &[String]) -> Option<(usize, &'a str)> {
    if terms.is_empty() {
        return Some((0, ""));
    }
    let mut fields = vec![
        (&guide["title"], 12),
        (&guide["key"], 10),
        (&guide["purpose"], 6),
        (&guide["module"], 3),
    ];
    fields.extend(
        guide["aliases"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|alias| (alias, 10)),
    );
    for step in guide["steps"].as_array().into_iter().flatten() {
        fields.extend([
            (&step["action"], 5),
            (&step["expected"], 4),
            (&step["next"], 4),
        ]);
    }
    for key in ["prerequisites", "issues", "next", "capabilities"] {
        fields.extend(
            guide[key]
                .as_array()
                .into_iter()
                .flatten()
                .map(|text| (text, 4)),
        );
    }
    let mut scores = vec![0; terms.len()];
    let mut best = (0, "");
    for (field, weight) in fields {
        let Some(original) = field.as_str() else {
            continue;
        };
        let normalized = original.to_lowercase().replace(char::is_whitespace, "");
        let mut hits = 0;
        for (i, term) in terms.iter().enumerate() {
            if normalized.contains(term) {
                scores[i] = scores[i].max(weight + if normalized == *term { 18 } else { 0 });
                hits += 1;
            }
        }
        if (4..=5).contains(&weight) && hits > best.0 {
            best = (hits, original);
        }
    }
    if scores.contains(&0) {
        return None;
    }
    Some((scores.iter().sum::<usize>() + best.0, best.1))
}

pub fn query(input: &Value, catalog: &Value, subtask: bool) -> Result<Value, String> {
    let object = input.as_object().ok_or("操作说明参数无效")?;
    if object
        .keys()
        .any(|key| !["action", "key", "keyword", "module", "offset"].contains(&key.as_str()))
    {
        return Err("操作说明包含未支持的参数".into());
    }
    for field in ["action", "key", "keyword", "module"] {
        if object
            .get(field)
            .is_some_and(|value| value.as_str().is_none_or(|text| text.len() > 240))
        {
            return Err("操作说明参数须为有限长度的文本".into());
        }
    }
    let entries = GUIDES.as_ref().map_err(|_| "内置菜单说明格式无效")?;
    let keyword = input["keyword"].as_str().unwrap_or("").trim();
    let key = input["key"].as_str().unwrap_or("").trim();
    let available = |guide: &Value| {
        catalog
            .as_array()
            .into_iter()
            .flatten()
            .filter(|cap| {
                cap["available"] == true
                    && (!subtask
                        || (cap["kind"] == "read"
                            && cap["phase"] == "B"
                            && cap["confirmation_required"] != true))
                    && guide["capabilities"]
                        .as_array()
                        .is_some_and(|ids| ids.contains(&cap["id"]))
            })
            .map(|cap| json!({"id":cap["id"], "label":cap["label"], "kind":cap["kind"]}))
            .collect::<Vec<_>>()
    };
    match input["action"].as_str().unwrap_or("list") {
        "workflow" => {
            let name = if key.is_empty() { keyword } else { key };
            if !name.is_empty() {
                if let Some((title, text)) = workflows().find(|(title, _)| *title == name) {
                    return Ok(json!({"title":title,"instructions":text,"source":"builtin"}));
                }
            }
            let titles: Vec<_> = workflows().map(|(title, _)| title).collect();
            Ok(json!({"sections":titles,"notice":"用章节原名作为 key 再读取。","source":"builtin"}))
        }
        "read" => {
            let guide = entries
                .iter()
                .find(|item| item["key"] == key)
                .ok_or("菜单说明不存在，请先查询索引")?;
            Ok(
                json!({"guide":guide,"available_capabilities":available(guide),"source":"builtin",
                "notice":"仅 available_capabilities 列出本轮匹配的工具，实际执行还需核对学校权限和数据范围。"}),
            )
        }
        "list" => {
            let terms = keywords(keyword);
            let module = input["module"].as_str().unwrap_or("").trim();
            let offset = match input.get("offset") {
                None => 0,
                Some(value) => value
                    .as_u64()
                    .filter(|v| *v <= 10000)
                    .ok_or("索引偏移无效")? as usize,
            };
            let mut filtered: Vec<_> = entries
                .iter()
                .filter(|guide| module.is_empty() || guide["module"] == module)
                .filter_map(|guide| {
                    matches_guide(guide, &terms).map(|(score, snippet)| (score, guide, snippet))
                })
                .collect();
            filtered.sort_by_key(|(score, _, _)| std::cmp::Reverse(*score));
            let items: Vec<_> = filtered.iter().skip(offset).take(20).map(|(_,guide,snippet)| {
                let mut result = json!({"key":guide["key"],"module":guide["module"],"title":guide["title"],"purpose":guide["purpose"]});
                if !snippet.is_empty() { result["matched_text"] = json!(snippet); }
                let capabilities = available(guide);
                if !capabilities.is_empty() { result["available_capabilities"] = json!(capabilities); }
                result
            }).collect();
            let next = (offset + items.len() < filtered.len()).then_some(offset + items.len());
            Ok(json!({"items":items,"total":filtered.len(),"next_offset":next,"source":"builtin"}))
        }
        _ => Err("操作说明只支持 list、read 和 workflow".into()),
    }
}
