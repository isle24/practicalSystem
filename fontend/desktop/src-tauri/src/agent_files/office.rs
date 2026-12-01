use super::attachments::{decode_text, text_page};
use quick_xml::{
    escape::resolve_xml_entity,
    events::{BytesStart, Event},
    name::{Namespace, NamespaceResolver, ResolveResult},
    NsReader, XmlVersion,
};
use serde_json::Value;
use std::{
    collections::HashMap,
    io::{Cursor, Read},
};

const MAX_ENTRIES: usize = 1024;
const EXPANDED_BYTES: u64 = 32 * 1024 * 1024;
const BAD_XML: &str = "Office 文件的 XML 内容损坏";
const BAD_RELATION: &str = "Office 文件的部件关系无效";
const TOO_LARGE: &str = "Office 文件展开后超过 32 MiB";
const REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const STRICT_REL: &str = "http://purl.oclc.org/ooxml/officeDocument/relationships";

fn schema(namespace: ResolveResult<'_>) -> &'static str {
    let ResolveResult::Bound(Namespace(uri)) = namespace else {
        return "";
    };
    match uri {
        "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
        | "http://purl.oclc.org/ooxml/wordprocessingml/main" => "w",
        "http://schemas.openxmlformats.org/presentationml/2006/main"
        | "http://purl.oclc.org/ooxml/presentationml/main" => "p",
        "http://schemas.openxmlformats.org/drawingml/2006/main"
        | "http://purl.oclc.org/ooxml/drawingml/main" => "a",
        "http://schemas.openxmlformats.org/package/2006/relationships"
        | "http://purl.oclc.org/ooxml/package/relationships" => "package",
        "http://schemas.openxmlformats.org/markup-compatibility/2006" => "mc",
        REL | STRICT_REL => "r",
        _ => "",
    }
}

struct Element<'a> {
    schema: &'static str,
    start: BytesStart<'a>,
    used_alternative: bool,
}

impl Element<'_> {
    fn tag(&self) -> (&str, &str) {
        (self.schema, self.start.local_name().into_inner())
    }
}

fn walk<'a>(
    xml: &'a str,
    root: (&str, &str),
    mut visit: impl FnMut(&NamespaceResolver, &[Element<'a>], &Event<'a>) -> Result<(), String>,
) -> Result<(), String> {
    let mut reader = NsReader::from_str(xml);
    reader.config_mut().expand_empty_elements = true;
    let mut path: Vec<Element<'_>> = Vec::new();
    let mut found_root = false;
    loop {
        let event = reader.read_event().map_err(|_| BAD_XML)?;
        match &event {
            Event::Start(start) => {
                let ns = schema(reader.resolver().resolve_element(start.name()).0);
                let tag = (ns, start.local_name().into_inner());
                if path.is_empty() {
                    if found_root || tag != root {
                        return Err("Office 文件的正文或部件类型无效".into());
                    }
                    found_root = true;
                }
                if let Some(parent) = path.last_mut() {
                    if parent.tag() == ("mc", "AlternateContent")
                        && matches!(tag, ("mc", "Choice" | "Fallback"))
                    {
                        if parent.used_alternative {
                            reader.read_to_end(start.name()).map_err(|_| BAD_XML)?;
                            continue;
                        }
                        parent.used_alternative = true;
                    }
                }
                if matches!(tag, ("w", "del" | "moveFrom") | ("p" | "a", "extLst")) {
                    reader.read_to_end(start.name()).map_err(|_| BAD_XML)?;
                    continue;
                }
                path.push(Element {
                    schema: ns,
                    start: start.clone(),
                    used_alternative: false,
                });
            }
            Event::DocType(_) => return Err("Office XML 不支持文档类型声明".into()),
            Event::Eof if found_root && path.is_empty() => return Ok(()),
            Event::Eof => return Err(BAD_XML.into()),
            _ => (),
        }
        visit(reader.resolver(), &path, &event)?;
        if matches!(event, Event::End(_)) {
            path.pop();
        }
    }
}

fn part_path(directory: &str, target: &str) -> Result<String, String> {
    if target.is_empty() || target.contains([':', '\\', '?', '#']) || target.starts_with("//") {
        return Err(BAD_RELATION.into());
    }
    let mut parts: Vec<_> = if target.starts_with('/') {
        Vec::new()
    } else {
        directory.split('/').filter(|s| !s.is_empty()).collect()
    };
    for part in target.split('/') {
        match part {
            "" | "." => (),
            ".." => {
                parts.pop().ok_or(BAD_RELATION)?;
            }
            _ => parts.push(part),
        }
    }
    Ok(parts.join("/"))
}

fn relationships(
    xml: &str,
    directory: &str,
    kind: &str,
) -> Result<HashMap<String, String>, String> {
    let mut parts = HashMap::new();
    walk(xml, ("package", "Relationships"), |_, path, event| {
        let [_, relation] = path else { return Ok(()) };
        if !matches!(event, Event::Start(_)) || relation.tag() != ("package", "Relationship") {
            return Ok(());
        }
        let (mut id, mut link, mut target) = (String::new(), String::new(), String::new());
        let mut external = false;
        for attribute in relation.start.attributes() {
            let attribute = attribute.map_err(|_| BAD_RELATION)?;
            let value = attribute
                .normalized_value(XmlVersion::Implicit1_0)
                .map_err(|_| BAD_RELATION)?;
            match attribute.key.as_ref() {
                "Id" => id = value.into_owned(),
                "Type" => link = value.into_owned(),
                "Target" => target = value.into_owned(),
                "TargetMode" => external = value.eq_ignore_ascii_case("External"),
                _ => (),
            }
        }
        if !external
            && matches!(link.rsplit_once('/'), Some((REL | STRICT_REL, name)) if name == kind)
        {
            if id.is_empty()
                || parts.len() >= MAX_ENTRIES
                || parts.insert(id, part_path(directory, &target)?).is_some()
            {
                return Err(BAD_RELATION.into());
            }
        }
        Ok(())
    })?;
    Ok(parts)
}

fn slide_order(xml: &str) -> Result<Vec<String>, String> {
    let mut order = Vec::new();
    walk(xml, ("p", "presentation"), |resolver, path, event| {
        let [_, list, slide] = path else {
            return Ok(());
        };
        if !matches!(event, Event::Start(_))
            || list.tag() != ("p", "sldIdLst")
            || slide.tag() != ("p", "sldId")
        {
            return Ok(());
        }
        for attribute in slide.start.attributes() {
            let attribute = attribute.map_err(|_| BAD_RELATION)?;
            let (ns, name) = resolver.resolve_attribute(attribute.key);
            if schema(ns) == "r" && name.as_ref() == "id" {
                if order.len() >= MAX_ENTRIES {
                    return Err("演示文稿的幻灯片数量超过 1024".into());
                }
                order.push(
                    attribute
                        .normalized_value(XmlVersion::Implicit1_0)
                        .map_err(|_| BAD_RELATION)?
                        .into_owned(),
                );
                return Ok(());
            }
        }
        Err("幻灯片缺少部件关系".into())
    })?;
    Ok(order)
}

fn append_body(xml: &str, slide: bool, output: &mut String) -> Result<(), String> {
    let root = if slide {
        ("p", "sld")
    } else {
        ("w", "document")
    };
    walk(xml, root, |_, path, event| {
        let [.., parent, element] = path else {
            return Ok(());
        };
        let body = path[1].tag();
        if body != ("w", "body")
            && !(body == ("p", "cSld") && path.get(2).is_some_and(|e| e.tag() == ("p", "spTree")))
        {
            return Ok(());
        }
        let (ns, name) = element.tag();
        if !matches!(ns, "w" | "a") {
            return Ok(());
        }
        let run = parent.tag() == (ns, "r") || parent.tag() == ("a", "fld");
        match (event, name) {
            (Event::Text(text), "t") if run => output.push_str(&text.xml10_content()),
            (Event::CData(text), "t") if run => output.push_str(&text.xml10_content()),
            (Event::GeneralRef(reference), "t") if run => {
                if let Some(ch) = reference.resolve_char_ref().map_err(|_| BAD_XML)? {
                    output.push(ch);
                } else {
                    output.push_str(
                        resolve_xml_entity(reference).ok_or("Office 正文包含未知 XML 实体")?,
                    );
                }
            }
            (Event::Start(_), "tab" | "ptab") if run => output.push('\t'),
            (Event::Start(_), "cr" | "br") if run || parent.tag() == ("a", "p") => {
                output.push('\n')
            }
            (Event::Start(_), "noBreakHyphen") if run => output.push('\u{2011}'),
            (Event::Start(_), "softHyphen") if run => output.push('\u{ad}'),
            (Event::End(_), "p") => output.push('\n'),
            (Event::End(_), "tc" | "tr") => {
                let (last, next) = if name == "tc" {
                    ('\n', '\t')
                } else {
                    ('\t', '\n')
                };
                if output.ends_with(last) {
                    output.pop();
                }
                output.push(next);
            }
            _ => (),
        }
        Ok(())
    })
}

pub(super) fn read(name: &str, ext: &str, bytes: &[u8], offset: usize) -> Result<Value, String> {
    let mut package =
        zip::ZipArchive::new(Cursor::new(bytes)).map_err(|_| "Office 文件格式无效或已加密")?;
    if package.len() > MAX_ENTRIES {
        return Err("Office 文件条目超过 1024 个".into());
    }
    let mut total = 0u64;
    for index in 0..package.len() {
        let entry = package
            .by_index_raw(index)
            .map_err(|_| "Office 文件目录损坏")?;
        total = total.saturating_add(entry.size());
        if total > EXPANDED_BYTES {
            return Err(TOO_LARGE.into());
        }
    }
    let mut remaining = EXPANDED_BYTES;
    let mut xml_part = |path: &str| -> Result<String, String> {
        let entry = package
            .by_name(path)
            .map_err(|_| "Office 文件缺少所需部件或已加密")?;
        let size = entry.size();
        remaining = remaining.checked_sub(size).ok_or(TOO_LARGE)?;
        let mut buf = Vec::with_capacity(size as usize);
        entry
            .take(size + 1)
            .read_to_end(&mut buf)
            .map_err(|_| "Office 部件读取失败")?;
        if buf.len() as u64 != size {
            return Err("Office 部件解压大小无效".into());
        }
        Ok(decode_text(&buf)
            .map_err(|_| "Office XML 编码无效")?
            .into_owned())
    };
    let main = relationships(&xml_part("_rels/.rels")?, "", "officeDocument")?;
    if main.len() != 1 {
        return Err("Office 文件缺少唯一的主文档".into());
    }
    let main = main.into_values().next().ok_or(BAD_RELATION)?;
    let xml = xml_part(&main)?;
    let mut text = String::new();
    match ext {
        "docx" => append_body(&xml, false, &mut text)?,
        "pptx" => {
            let order = slide_order(&xml)?;
            if !order.is_empty() {
                let (directory, filename) = main.split_at(main.rfind('/').map_or(0, |pos| pos + 1));
                let rels = xml_part(&format!("{directory}_rels/{filename}.rels"))?;
                let targets = relationships(&rels, directory, "slide")?;
                for (index, id) in order.iter().enumerate() {
                    let target = targets.get(id).ok_or("幻灯片缺少包内的正文部件")?;
                    if index > 0 {
                        text.push('\n');
                    }
                    text.push_str(&format!("幻灯片 {}\n", index + 1));
                    append_body(&xml_part(target)?, true, &mut text)?;
                }
            }
        }
        _ => return Err("不支持此 Office 文件格式".into()),
    }
    text_page(name, &text, offset, super::TEXT_BYTES)
}
