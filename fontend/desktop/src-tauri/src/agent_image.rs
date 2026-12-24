use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use image::{codecs::jpeg::JpegEncoder, imageops, DynamicImage, ImageFormat};
use serde_json::{json, Value};
use std::io::Cursor;

pub const IMAGE_BYTES: usize = 88 * 1024;
pub const IMAGE_EDGE: u32 = 1280;

pub fn encode(
    name: &str,
    mut picture: DynamicImage,
    prefer_png: bool,
    budget: usize,
) -> Result<Value, String> {
    if picture.width().max(picture.height()) > IMAGE_EDGE {
        picture = picture.thumbnail(IMAGE_EDGE, IMAGE_EDGE);
    }
    let mut encoded = Vec::new();
    let mut mime_type = "image/jpeg";
    if prefer_png {
        picture
            .write_to(&mut Cursor::new(&mut encoded), ImageFormat::Png)
            .map_err(|_| "无法编码图片")?;
        if encoded.len() <= budget {
            mime_type = "image/png";
        }
    }
    if mime_type == "image/jpeg" {
        if picture.color().has_alpha() {
            let mut white = image::RgbaImage::from_pixel(
                picture.width(),
                picture.height(),
                image::Rgba([255; 4]),
            );
            imageops::overlay(&mut white, &picture.to_rgba8(), 0, 0);
            picture = DynamicImage::ImageRgba8(white);
        }
        picture = DynamicImage::ImageRgb8(picture.into_rgb8());
        loop {
            encoded.clear();
            JpegEncoder::new_with_quality(&mut encoded, 80)
                .encode_image(&picture)
                .map_err(|_| "无法编码图片")?;
            if encoded.len() <= budget {
                break;
            }
            let edge = (picture.width().max(picture.height()) * 3 / 4).max(1);
            picture = picture.thumbnail(edge, edge);
        }
    }
    Ok(
        json!({"name":name,"kind":"image","mime_type":mime_type,"data":BASE64.encode(encoded),"width":picture.width(),"height":picture.height()}),
    )
}
