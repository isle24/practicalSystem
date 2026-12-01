use super::{
    attachments::{decode_text, prefix},
    TEXT_BYTES,
};
use calamine::{Data, DataRef, Reader, SheetType, Xlsx};
use serde_json::{json, Value};
use std::io::{self, BufReader, Cursor, Read};

const SHEETS: usize = 6;
const ROWS: usize = 40;
const COLUMNS: usize = 16;
const CELL_BYTES: usize = 240;
const FOOTER_BYTES: usize = 200;
const EXPANDED_BYTES: u64 = 32 * 1024 * 1024;
const LIMITS: &str = "每张表每页最多读取 40 行、16 列，每个单元格最多 240 字节。";

#[derive(Clone, Copy)]
pub(super) enum Columns {
    Window(usize),
    Preview(usize),
    Summary(usize),
}

impl Columns {
    pub(super) fn from_params(params: &Value) -> Result<Self, String> {
        match (params.get("column_offset"), params.get("summarize_column")) {
            (None, None) => Ok(Self::Window(0)),
            (Some(_), Some(_)) => Err("column_offset 和 summarize_column 只能指定一项".into()),
            (Some(value), None) => value
                .as_u64()
                .and_then(|n| usize::try_from(n).ok())
                .map(Self::Window)
                .ok_or_else(|| "列偏移量须为非负整数".into()),
            (None, Some(value)) => {
                let invalid = "汇总列须为 A 到 XFD 之间的 Excel 列字母";
                let label = value
                    .as_str()
                    .filter(|s| {
                        (1..=3).contains(&s.len()) && s.bytes().all(|c| c.is_ascii_alphabetic())
                    })
                    .ok_or(invalid)?;
                let number = label.bytes().fold(0usize, |n, c| {
                    n * 26 + usize::from(c.to_ascii_uppercase() - b'A' + 1)
                });
                if number > 16384 {
                    return Err(invalid.into());
                }
                Ok(Self::Summary(number - 1))
            }
        }
    }
}

fn column_name(mut index: usize) -> String {
    let mut letters = Vec::new();
    loop {
        letters.push(char::from(b'A' + (index % 26) as u8));
        if index < 26 {
            break;
        }
        index = index / 26 - 1;
    }
    letters.into_iter().rev().collect()
}

#[derive(Default)]
struct Summary {
    count: usize,
    skipped: usize,
    sum: f64,
    min: Option<f64>,
    max: Option<f64>,
}

impl Summary {
    fn add(&mut self, value: Option<f64>) {
        let Some(value) = value.filter(|v| v.is_finite()) else {
            self.skipped += 1;
            return;
        };
        self.count += 1;
        self.sum += value;
        self.min = Some(self.min.map_or(value, |n| n.min(value)));
        self.max = Some(self.max.map_or(value, |n| n.max(value)));
    }

    fn result(
        &self,
        name: &str,
        sheet: Option<&str>,
        offset: usize,
        column: usize,
    ) -> Result<Value, String> {
        if !self.sum.is_finite() {
            return Err("该列数值的合计超出可表示范围".into());
        }
        let label = column_name(column);
        let average = (self.count > 0).then(|| self.sum / self.count as f64);
        let display = |n: Option<f64>| n.map_or_else(|| "无".into(), |v| v.to_string());
        let text = format!(
            "{label} 列从第 {} 行至末行，共 {} 个数值，跳过 {} 个非空非数值单元格。\n合计 {}，平均值 {}，最小值 {}，最大值 {}。",
            offset.saturating_add(1), self.count, self.skipped, self.sum, display(average), display(self.min), display(self.max)
        );
        Ok(json!({
            "name": name, "kind": "table", "text": text, "truncated": false, "next_offset": null, "next_column_offset": null,
            "summary": {"sheet": sheet, "column": label, "offset": offset, "count": self.count, "sum": self.sum, "average": average,
                "min": self.min, "max": self.max, "skipped_non_numeric": self.skipped}
        }))
    }
}

struct Page {
    text: String,
    rows: Option<Vec<(usize, Vec<String>)>>,
    offset: usize,
    column_offset: usize,
    bytes: usize,
    last_row: Option<usize>,
    row_start: usize,
    next: Option<usize>,
    next_column: Option<usize>,
    truncated: bool,
}

impl Page {
    fn new(offset: usize, column_offset: usize, bytes: usize, preview: bool) -> Self {
        Self {
            text: String::new(),
            rows: preview.then(Vec::new),
            offset,
            column_offset,
            bytes,
            last_row: None,
            row_start: 0,
            next: None,
            next_column: None,
            truncated: false,
        }
    }

    fn cell(&mut self, row: usize, column: usize, value: &str) -> bool {
        if row < self.offset {
            return true;
        }
        if row >= self.offset.saturating_add(ROWS) {
            self.truncated = true;
            self.next = Some(row);
            return false;
        }
        if value.is_empty() || column < self.column_offset {
            return true;
        }
        if column - self.column_offset >= COLUMNS {
            self.truncated = true;
            self.next_column = Some(self.column_offset + COLUMNS);
            return true;
        }
        let clipped = prefix(value, CELL_BYTES);
        let suffix = if clipped.len() < value.len() {
            self.truncated = true;
            "…"
        } else {
            ""
        };
        let label = column_name(column);
        let cell = format!("{label}{}={}{}", row + 1, json!(clipped), suffix);
        let same_row = self.last_row == Some(row);
        if self.text.len() + cell.len() + 2 > self.bytes {
            self.truncated = true;
            if same_row && self.row_start > 0 {
                self.text.truncate(self.row_start);
                if let Some(rows) = &mut self.rows {
                    rows.pop();
                }
            }
            self.next = Some(row);
            return false;
        }
        if same_row {
            self.text.push_str("  ");
        } else {
            self.row_start = self.text.len();
            self.text.push('\n');
        }
        self.text.push_str(&cell);
        if let Some(rows) = &mut self.rows {
            if !same_row {
                rows.push((row + 1, Vec::new()));
            }
            let cells = &mut rows.last_mut().unwrap().1;
            let index = column - self.column_offset;
            cells.resize(cells.len().max(index + 1), String::new());
            cells[index] = format!("{clipped}{suffix}");
        }
        self.last_row = Some(row);
        true
    }

    fn preview(&mut self, name: &str) -> Option<Value> {
        let rows = self.rows.take()?;
        let width = rows.iter().map(|(_, cells)| cells.len()).max().unwrap_or(0);
        let columns: Vec<_> = (0..width)
            .map(|i| column_name(self.column_offset + i))
            .collect();
        Some(
            json!({"name":name,"kind":"grid","rows":rows,"columns":columns,"truncated":self.truncated,
            "next_offset":self.next,"next_column_offset":self.next_column}),
        )
    }

    fn render(self, output: &mut String, multiple_sheets: bool) {
        if self.text.is_empty() {
            output.push_str("\n当前范围内没有非空单元格。");
        } else {
            output.push_str(&self.text);
        }
        if self.truncated {
            output.push_str("\n这张表的预览已截断。");
        }
        if multiple_sheets && (self.next.is_some() || self.next_column.is_some()) {
            output.push_str(" 续读时请指定此工作表 sheet。");
        }
        if let Some(next) = self.next {
            output.push_str(&format!(" 下一页行偏移 offset={next}。"));
        }
        if let Some(next) = self.next_column {
            output.push_str(&format!(" 右侧列偏移 column_offset={next}。"));
        }
        output.push('\n');
    }
}

pub(super) fn csv(
    name: &str,
    bytes: &[u8],
    delimiter: u8,
    offset: usize,
    columns: Columns,
) -> Result<Value, String> {
    let decoded = decode_text(bytes)?;
    let mut reader = csv::ReaderBuilder::new()
        .delimiter(delimiter)
        .has_headers(false)
        .flexible(true)
        .from_reader(decoded.as_bytes());
    let column_offset = match columns {
        Columns::Window(start) | Columns::Preview(start) => start,
        Columns::Summary(column) => {
            let mut summary = Summary::default();
            for record in reader.records().skip(offset) {
                let record = record.map_err(|_| "CSV / TSV 表格格式无效")?;
                if let Some(value) = record.get(column).map(str::trim).filter(|s| !s.is_empty()) {
                    summary.add(value.parse().ok());
                }
            }
            return summary.result(name, None, offset, column);
        }
    };
    let mut text = format!(
        "表格：{}\n{LIMITS}\n从第 {} 行、{} 列读取。",
        json!(name),
        offset.saturating_add(1),
        column_name(column_offset)
    );
    let mut page = Page::new(
        offset,
        column_offset,
        TEXT_BYTES - text.len() - FOOTER_BYTES,
        matches!(columns, Columns::Preview(_)),
    );
    'records: for (row, record) in reader.records().enumerate() {
        let record = record.map_err(|_| "CSV / TSV 表格格式无效")?;
        if row < offset {
            continue;
        }
        for (column, value) in record.iter().enumerate() {
            if !page.cell(row, column, value) {
                break 'records;
            }
        }
    }
    if let Some(grid) = page.preview(name) {
        return Ok(grid);
    }
    let (truncated, next, next_column) = (page.truncated, page.next, page.next_column);
    page.render(&mut text, false);
    Ok(
        json!({"name":name,"kind":"table","text":text,"truncated":truncated,"next_offset":next,"next_column_offset":next_column}),
    )
}

fn check_workbook(bytes: &[u8]) -> Result<(), String> {
    let mut zip = xlsx_zip::ZipArchive::new(Cursor::new(bytes)).map_err(|_| "XLSX 文件格式无效")?;
    if zip.len() > 1024 {
        return Err("XLSX 文件条目超过 1024 个".into());
    }
    let mut size = 0u64;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|_| "XLSX 无法解压或需要密码")?;
        size = size.saturating_add(entry.size());
        if size > EXPANDED_BYTES {
            return Err("XLSX 展开后超过 32 MiB".into());
        }
        let name = entry
            .name()
            .map_err(|_| "XLSX 条目名称无效")?
            .to_ascii_lowercase();
        if name.ends_with(".xml") || name.ends_with(".rels") {
            let declared = entry.size();
            let mut bounded = (&mut entry).take(declared + 1);
            if name.ends_with("sharedstrings.xml") {
                // 工作簿解析器会按声明的唯一字符串数量预分配内存。
                let mut xml = quick_xml::Reader::from_reader(BufReader::new(&mut bounded));
                let mut buffer = Vec::new();
                loop {
                    use quick_xml::events::Event;
                    match xml
                        .read_event_into(&mut buffer)
                        .map_err(|_| "共享字符串表损坏")?
                    {
                        Event::Start(root) | Event::Empty(root)
                            if root.local_name().as_ref() == "sst" =>
                        {
                            if let Some(attr) = root
                                .try_get_attribute("uniqueCount")
                                .map_err(|_| "共享字符串数量无效")?
                            {
                                let count = attr
                                    .value
                                    .parse::<u64>()
                                    .map_err(|_| "共享字符串数量无效")?;
                                if count > (declared / 4).min(1_000_000) {
                                    return Err("XLSX 共享字符串数量超出可读范围".into());
                                }
                            }
                            break;
                        }
                        Event::Eof => break,
                        _ => buffer.clear(),
                    }
                }
            }
            io::copy(&mut bounded, &mut io::sink()).map_err(|_| "XLSX 内容损坏")?;
            let actual = declared + 1 - bounded.limit();
            if actual != declared {
                return Err("XLSX 条目大小无效".into());
            }
        }
    }
    Ok(())
}

fn cell_text(value: DataRef<'_>, formula: Option<String>) -> String {
    match value {
        DataRef::Empty => formula.map(|text| format!("={text}")).unwrap_or_default(),
        DataRef::DateTime(date) if date.is_datetime() => {
            let (year, month, day, hour, min, sec, ms) = date.to_ymd_hms_milli();
            if (hour, min, sec, ms) == (0, 0, 0, 0) {
                format!("{year:04}-{month:02}-{day:02}")
            } else {
                format!("{year:04}-{month:02}-{day:02} {hour:02}:{min:02}:{sec:02}.{ms:03}")
            }
        }
        value => Data::from(value).to_string(),
    }
}

pub(super) fn xlsx(
    name: &str,
    bytes: &[u8],
    offset: usize,
    selected: Option<&str>,
    columns: Columns,
) -> Result<Value, String> {
    check_workbook(bytes)?;
    let mut workbook = Xlsx::new(Cursor::new(bytes)).map_err(|_| "无法读取 XLSX 工作簿")?;
    let names: Vec<_> = workbook
        .sheets_metadata()
        .iter()
        .filter(|sheet| sheet.typ == SheetType::WorkSheet)
        .map(|sheet| sheet.name.clone())
        .collect();
    let preview = matches!(columns, Columns::Preview(_));
    let shown: Vec<_> = match selected {
        Some(sheet) => vec![names
            .iter()
            .find(|name| name.as_str() == sheet)
            .ok_or("工作表名称不存在")?],
        None => names
            .iter()
            .take(if preview { 1 } else { SHEETS })
            .collect(),
    };
    let column_offset = match columns {
        Columns::Window(start) | Columns::Preview(start) => start,
        Columns::Summary(column) => {
            let [sheet] = shown.as_slice() else {
                return Err("整列汇总需要唯一工作表，请先读取表名并指定 sheet".into());
            };
            let mut cells = workbook
                .worksheet_cells_reader(sheet)
                .map_err(|_| "无法读取工作表")?;
            let mut summary = Summary::default();
            while let Some(cell) = cells
                .next_cell_with_formula_metadata()
                .map_err(|_| "无法解析工作表单元格")?
            {
                if (cell.pos.0 as usize) < offset || cell.pos.1 as usize != column {
                    continue;
                }
                let number = match cell.value {
                    DataRef::Int(n) => Some(n as f64),
                    DataRef::Float(n) => Some(n),
                    DataRef::Empty if cell.formula.is_none() => continue,
                    DataRef::String(s) if s.trim().is_empty() => continue,
                    DataRef::SharedString(s) if s.trim().is_empty() => continue,
                    _ => None,
                };
                summary.add(number);
            }
            return summary.result(name, Some(sheet), offset, column);
        }
    };
    let mut text = format!(
        "工作簿包含 {} 张工作表。\n{LIMITS}\n从第 {} 行、{} 列读取。\n",
        names.len(),
        offset.saturating_add(1),
        column_name(column_offset)
    );
    if shown.len() != 1 {
        let mut index = String::new();
        let mut count = 0;
        for name in names.iter().take(32) {
            let label = json!(prefix(name, 128)).to_string();
            if index.len() + label.len() + 3 > 4096 {
                break;
            }
            if count > 0 {
                index.push('、');
            }
            index.push_str(&label);
            count += 1;
        }
        let label = if count < names.len() {
            format!("前 {count} 个表名")
        } else {
            "表名".to_owned()
        };
        text.push_str(&format!("{label}：{index}\n"));
    }
    let mut truncated = selected.is_none() && shown.len() < names.len();
    if truncated {
        text.push_str("已截断工作表范围，仅展示前 6 张。可以指定 sheet 读取其他工作表。\n");
    }
    let per_sheet = (TEXT_BYTES - text.len() - 16) / shown.len().max(1);
    let mut next = None;
    let mut next_column = None;
    for sheet in &shown {
        let heading = format!("\n工作表：{}", json!(prefix(sheet, 128)));
        let mut page = Page::new(
            offset,
            column_offset,
            per_sheet.saturating_sub(heading.len() + FOOTER_BYTES),
            preview,
        );
        text.push_str(&heading);
        let mut cells = workbook
            .worksheet_cells_reader(sheet)
            .map_err(|_| "无法读取工作表")?;
        while let Some(cell) = cells
            .next_cell_with_formula()
            .map_err(|_| "无法解析工作表单元格")?
        {
            let (row, column) = cell.pos;
            if !page.cell(
                row as usize,
                column as usize,
                &cell_text(cell.value, cell.formula),
            ) {
                break;
            }
        }
        if let Some(mut grid) = page.preview(name) {
            grid["sheet"] = json!(sheet);
            grid["sheets"] = json!(names);
            return Ok(grid);
        }
        truncated |= page.truncated;
        if shown.len() == 1 {
            next = page.next;
        }
        next_column = next_column.or(page.next_column);
        page.render(&mut text, shown.len() > 1);
    }
    Ok(
        json!({"name":name,"kind":"table","text":text,"truncated":truncated,"next_offset":next,"next_column_offset":next_column}),
    )
}
