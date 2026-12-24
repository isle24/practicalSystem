use super::{Point, Target, Window, BLOCKED, GONE};
use std::{thread, time::Duration};
use x11rb::{
    connection::Connection,
    protocol::xproto::{
        AtomEnum, ClientMessageEvent, ConnectionExt, EventMask, ImageFormat, ImageOrder, MapState,
    },
    rust_connection::RustConnection,
    CURRENT_TIME,
};

const DISPLAY: &str = "无法连接 X11 桌面。当前仅支持 X11 会话，请切换到 Xorg 后重试。";

struct Desktop {
    conn: RustConnection,
    root: u32,
}

impl Desktop {
    fn open() -> Result<Self, String> {
        if std::env::var("XDG_SESSION_TYPE").is_ok_and(|v| v == "wayland")
            || std::env::var_os("WAYLAND_DISPLAY").is_some()
        {
            return Err(DISPLAY.into());
        }
        let (conn, index) = x11rb::connect(None).map_err(|_| DISPLAY)?;
        let root = conn.setup().roots[index].root;
        Ok(Self { conn, root })
    }

    fn atom(&self, name: &str) -> Option<u32> {
        Some(
            self.conn
                .intern_atom(false, name.as_bytes())
                .ok()?
                .reply()
                .ok()?
                .atom,
        )
    }

    fn numbers(&self, id: u32, name: &str) -> Option<Vec<u32>> {
        let reply = self
            .conn
            .get_property(false, id, self.atom(name)?, AtomEnum::ANY, 0, 4096)
            .ok()?
            .reply()
            .ok()?;
        let values = reply.value32()?.collect();
        Some(values)
    }

    fn text(&self, id: u32, name: &str) -> Option<String> {
        let reply = self
            .conn
            .get_property(false, id, self.atom(name)?, AtomEnum::ANY, 0, 512)
            .ok()?
            .reply()
            .ok()?;
        if reply.value.is_empty() {
            return None;
        }
        Some(
            String::from_utf8_lossy(&reply.value)
                .split('\0')
                .next()?
                .chars()
                .take(180)
                .collect(),
        )
    }

    fn target(&self, id: u32) -> Option<Target> {
        let pid = *self.numbers(id, "_NET_WM_PID")?.first()?;
        Some(Target { id, pid })
    }

    fn window(&self, id: u32) -> Option<Window> {
        let target = self.target(id)?;
        if self
            .conn
            .get_window_attributes(id)
            .ok()?
            .reply()
            .ok()?
            .map_state
            != MapState::VIEWABLE
        {
            return None;
        }
        let size = self.conn.get_geometry(id).ok()?.reply().ok()?;
        let at = self
            .conn
            .translate_coordinates(id, self.root, 0, 0)
            .ok()?
            .reply()
            .ok()?;
        Some(Window {
            target,
            app: self.text(id, "WM_CLASS").unwrap_or_default(),
            title: self
                .text(id, "_NET_WM_NAME")
                .or_else(|| self.text(id, "WM_NAME"))?,
            x: i32::from(at.dst_x),
            y: i32::from(at.dst_y),
            width: u32::from(size.width),
            height: u32::from(size.height),
        })
    }

    fn active(&self, target: Target) -> bool {
        self.numbers(self.root, "_NET_ACTIVE_WINDOW")
            .and_then(|ids| ids.first().copied())
            == Some(target.id)
            && self.target(target.id) == Some(target)
    }

    fn hit(&self, target: Target, (x, y): Point) -> Option<bool> {
        let hit = self
            .conn
            .translate_coordinates(self.root, self.root, x.try_into().ok()?, y.try_into().ok()?)
            .ok()?
            .reply()
            .ok()?
            .child;
        let mut child = target.id;
        loop {
            if child == hit {
                return Some(true);
            }
            let parent = self.conn.query_tree(child).ok()?.reply().ok()?.parent;
            if parent == self.root || parent == 0 {
                return Some(false);
            }
            child = parent;
        }
    }
}

pub(super) fn permissions(_: bool) -> Result<(bool, bool), String> {
    Desktop::open()?;
    Ok((true, true))
}

pub(super) fn windows() -> Result<Vec<Window>, String> {
    let desktop = Desktop::open()?;
    let ids = desktop
        .numbers(desktop.root, "_NET_CLIENT_LIST_STACKING")
        .or_else(|| desktop.numbers(desktop.root, "_NET_CLIENT_LIST"))
        .ok_or(DISPLAY)?;
    Ok(ids
        .into_iter()
        .rev()
        .filter_map(|id| desktop.window(id))
        .collect())
}

pub(super) fn focused(target: Target) -> bool {
    Desktop::open().is_ok_and(|desktop| desktop.active(target))
}

pub(super) fn owns_point(target: Target, point: Point) -> bool {
    Desktop::open().is_ok_and(|desktop| desktop.hit(target, point) == Some(true))
}

pub(super) fn activate(target: Target) -> Result<(), String> {
    let desktop = Desktop::open()?;
    if desktop.active(target) {
        return Ok(());
    }
    if desktop.target(target.id) != Some(target) {
        return Err(GONE.into());
    }
    let kind = desktop.atom("_NET_ACTIVE_WINDOW").ok_or(DISPLAY)?;
    let event = ClientMessageEvent::new(32, target.id, kind, [2, CURRENT_TIME, 0, 0, 0]);
    desktop
        .conn
        .send_event(
            false,
            desktop.root,
            EventMask::SUBSTRUCTURE_NOTIFY | EventMask::SUBSTRUCTURE_REDIRECT,
            event,
        )
        .map_err(|_| BLOCKED)?
        .check()
        .map_err(|_| BLOCKED)?;
    for _ in 0..12 {
        thread::sleep(Duration::from_millis(40));
        if desktop.active(target) {
            return Ok(());
        }
    }
    Err(BLOCKED.into())
}

pub(super) fn capture(window: &Window) -> Result<image::RgbaImage, String> {
    activate(window.target)?;
    let desktop = Desktop::open()?;
    let conn = &desktop.conn;
    let frame = conn
        .get_image(
            ImageFormat::Z_PIXMAP,
            window.target.id,
            0,
            0,
            window.width as u16,
            window.height as u16,
            u32::MAX,
        )
        .map_err(|_| GONE)?
        .reply()
        .map_err(|_| GONE)?;
    if !desktop.active(window.target) {
        return Err(BLOCKED.into());
    }
    if !matches!(frame.depth, 24 | 32)
        || conn.setup().image_byte_order != ImageOrder::LSB_FIRST
        || frame.data.len() != window.width as usize * window.height as usize * 4
    {
        return Err("当前 X11 桌面不支持这个窗口的像素格式。".into());
    }
    let mut pixels = frame.data;
    for pixel in pixels.chunks_exact_mut(4) {
        pixel.swap(0, 2);
        pixel[3] = 255;
    }
    image::RgbaImage::from_raw(window.width, window.height, pixels).ok_or_else(|| GONE.into())
}
