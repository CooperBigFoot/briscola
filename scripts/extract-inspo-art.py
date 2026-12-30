from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

SRC = Path(
    "/Users/nicolaslazaro/.gemini/antigravity-cli/brain/94fa8db7-a6f9-4d11-86c3-c371934d1d0b/.user_uploaded/uploaded_media_1_1798668894643.jpg"
)
ROOT = Path(__file__).resolve().parent.parent
ART_DIR = ROOT / "public" / "art"
SCRATCH = Path(
    "/Users/nicolaslazaro/.gemini/antigravity-cli/brain/94fa8db7-a6f9-4d11-86c3-c371934d1d0b/scratch"
)

BG_RGB = np.array([248.0, 222.0, 147.0], dtype=np.float32)
IVORY = np.array([255.0, 249.0, 236.0], dtype=np.float32)
INK = np.array([25.0, 25.0, 21.0], dtype=np.float32)
TERRACOTTA = np.array([217.0, 117.0, 80.0], dtype=np.float32)


def remove_poster_bg(rgb_arr: np.ndarray, hard_thresh: float = 20.0, soft_thresh: float = 44.0) -> np.ndarray:
    arr = rgb_arr.astype(np.float32)
    dist = np.linalg.norm(arr - BG_RGB[None, None, :], axis=2)
    r_minus_b = arr[:, :, 0] - arr[:, :, 2]
    is_yellow_bg = (dist < soft_thresh) & (r_minus_b > 66.0)
    ramp = np.clip((dist - hard_thresh) / max(1.0, soft_thresh - hard_thresh), 0.0, 1.0)
    alpha = np.where(is_yellow_bg, ramp, 1.0)
    is_core_bg = dist < hard_thresh
    alpha = np.where(is_core_bg, 0.0, alpha)

    unmixed = arr.copy()
    edge = (alpha > 0.02) & (alpha < 0.99)
    safe_a = np.maximum(alpha, 0.15)[:, :, None]
    unmixed_edge = (arr - (1.0 - alpha[:, :, None]) * BG_RGB[None, None, :]) / safe_a
    unmixed = np.where(edge[:, :, None], np.clip(unmixed_edge, 0, 255), unmixed)

    lum = 0.299 * unmixed[:, :, 0] + 0.587 * unmixed[:, :, 1] + 0.114 * unmixed[:, :, 2]
    dark_w = np.clip((68.0 - lum) / 48.0, 0.0, 1.0)[:, :, None]
    unmixed = unmixed * (1.0 - dark_w) + INK[None, None, :] * dark_w

    rgba = np.dstack([
        np.clip(unmixed, 0, 255).astype(np.uint8),
        np.clip(alpha * 255.0, 0, 255).astype(np.uint8),
    ])
    return rgba


def trim_and_filter(rgba: np.ndarray, min_area: int = 80, pad: int = 12) -> Image.Image:
    mask = rgba[:, :, 3] > 28
    labeled, count = ndimage.label(mask)
    if count > 0:
        sizes = ndimage.sum(mask, labeled, range(1, count + 1))
        keep = np.zeros_like(mask)
        for idx, sz in enumerate(sizes, start=1):
            if sz >= min_area:
                keep |= labeled == idx
        keep_soft = ndimage.binary_dilation(keep, iterations=2)
        rgba = rgba.copy()
        rgba[:, :, 3] = np.where(keep_soft, rgba[:, :, 3], 0)
    ys, xs = np.where(rgba[:, :, 3] > 20)
    h, w, _ = rgba.shape
    x0 = max(0, int(xs.min()) - pad)
    y0 = max(0, int(ys.min()) - pad)
    x1 = min(w, int(xs.max()) + pad + 1)
    y1 = min(h, int(ys.max()) + pad + 1)
    return Image.fromarray(rgba[y0:y1, x0:x1], mode="RGBA")


def extract_logo_and_mascot(full_rgb: np.ndarray) -> tuple[Image.Image, Image.Image, Image.Image]:
    logo_y0, logo_y1, logo_x0, logo_x1 = 255, 750, 45, 935
    logo_crop = full_rgb[logo_y0:logo_y1, logo_x0:logo_x1].copy()
    logo_rgba = remove_poster_bg(logo_crop, hard_thresh=22.0, soft_thresh=54.0)
    mask = logo_rgba[:, :, 3] > 40
    labeled, count = ndimage.label(mask)
    logo_keep = np.zeros_like(mask)
    for idx in range(1, count + 1):
        ys, xs = np.where(labeled == idx)
        if len(xs) < 150:
            continue
        x_min, y_min, y_max = xs.min(), ys.min(), ys.max()
        cx = xs.mean()
        if y_max < 120 and x_min > 700:
            continue
        if x_min > 790 and y_max > 350 and (y_max - y_min) > 120:
            continue
        if cx < 820:
            logo_keep |= labeled == idx

    keep_soft = ndimage.binary_dilation(logo_keep, iterations=3)
    logo_rgba[:, :, 3] = np.where(keep_soft, logo_rgba[:, :, 3], 0)
    dark_logo = trim_and_filter(logo_rgba, min_area=150, pad=12)

    d_arr = np.array(dark_logo).astype(np.float32)
    alpha = d_arr[:, :, 3] / 255.0
    is_swash = (d_arr[:, :, 0] - d_arr[:, :, 1]) > 55.0
    is_letter = (~is_swash) & (alpha > 0.05)

    letter_mask = alpha > 0.25
    outline_mask = ndimage.binary_dilation(letter_mask, iterations=5).astype(np.float32)
    shadow_mask = ndimage.shift(outline_mask, shift=(5, 4), order=1)

    h, w, _ = d_arr.shape
    c_arr = np.zeros((h + 16, w + 16, 4), dtype=np.float32)
    base_a = np.maximum(outline_mask, np.clip(shadow_mask, 0.0, 1.0))
    c_arr[8 : 8 + h, 8 : 8 + w, :3] = INK[None, None, :]
    c_arr[8 : 8 + h, 8 : 8 + w, 3] = base_a * 255.0

    fg = np.zeros((h + 16, w + 16, 4), dtype=np.float32)
    fg_rgb = np.where(is_swash[:, :, None], TERRACOTTA[None, None, :], IVORY[None, None, :])
    fg_a = np.where(is_swash | is_letter, alpha, 0.0)
    fg[8 : 8 + h, 8 : 8 + w, :3] = fg_rgb
    fg[8 : 8 + h, 8 : 8 + w, 3] = fg_a * 255.0

    light_logo = Image.fromarray(np.clip(c_arr, 0, 255).astype(np.uint8), mode="RGBA")
    light_logo.alpha_composite(Image.fromarray(np.clip(fg, 0, 255).astype(np.uint8), mode="RGBA"))

    mascot_rgb = full_rgb.copy()
    erase_logo = ndimage.binary_dilation(logo_keep, iterations=8)
    logo_region = mascot_rgb[logo_y0:logo_y1, logo_x0:logo_x1]
    logo_region[erase_logo] = BG_RGB.astype(np.uint8)
    mascot_crop = mascot_rgb[36:1220, 750:1952].copy()
    mc_h, mc_w, _ = mascot_crop.shape
    mascot_crop[0:155, mc_w - 165 : mc_w] = BG_RGB.astype(np.uint8)
    mascot_crop[mc_h - 80 : mc_h, mc_w - 80 : mc_w] = BG_RGB.astype(np.uint8)
    mascot_crop[240:600, 0:210] = np.where(
        (np.arange(360)[:, None, None] > 140) & (np.arange(210)[None, :, None] < 185),
        BG_RGB.astype(np.uint8),
        mascot_crop[240:600, 0:210],
    )
    mascot_rgba = remove_poster_bg(mascot_crop, hard_thresh=20.0, soft_thresh=42.0)
    is_stipple_or_bg = (mascot_rgba[:, :, 3] > 0) & (
        np.linalg.norm(mascot_rgba[:, :, :3].astype(np.float32) - BG_RGB[None, None, :], axis=2) < 32.0
    )
    mascot_rgba[:, :, 3] = np.where(is_stipple_or_bg, 0, mascot_rgba[:, :, 3])
    mascot = trim_and_filter(mascot_rgba, min_area=18, pad=10)
    if mascot.height > 920:
        ratio = 920 / mascot.height
        mascot = mascot.resize((int(round(mascot.width * ratio)), 920), Image.Resampling.LANCZOS)

    return dark_logo, light_logo, mascot


def main() -> None:
    ART_DIR.mkdir(parents=True, exist_ok=True)
    SCRATCH.mkdir(parents=True, exist_ok=True)
    full_rgb = np.array(Image.open(SRC).convert("RGB"))

    dark_logo, light_logo, mascot = extract_logo_and_mascot(full_rgb)

    mascot.save(ART_DIR / "moka-mascot.webp", format="WEBP", quality=92, method=6)
    dark_logo.save(ART_DIR / "logo-briscola.webp", format="WEBP", quality=92, method=6)
    light_logo.save(ART_DIR / "logo-briscola-light.webp", format="WEBP", quality=92, method=6)

    print(
        f"moka-mascot.webp: {mascot.size}, {(ART_DIR / 'moka-mascot.webp').stat().st_size / 1024:.1f} KB"
    )
    print(
        f"logo-briscola.webp: {dark_logo.size}, {(ART_DIR / 'logo-briscola.webp').stat().st_size / 1024:.1f} KB"
    )
    print(
        f"logo-briscola-light.webp: {light_logo.size}, {(ART_DIR / 'logo-briscola-light.webp').stat().st_size / 1024:.1f} KB"
    )

    preview = Image.new("RGB", (1400, 760), (250, 240, 200))
    teal_box = Image.new("RGB", (680, 320), (24, 86, 83))
    preview.paste(teal_box, (20, 410))
    m_sm = mascot.resize((int(mascot.width * 0.72), int(mascot.height * 0.72)), Image.Resampling.LANCZOS)
    preview.paste(m_sm, (710, 40), m_sm)
    dl = dark_logo.resize((640, int(dark_logo.height * 640 / dark_logo.width)), Image.Resampling.LANCZOS)
    preview.paste(dl, (30, 50), dl)
    ll = light_logo.resize((640, int(light_logo.height * 640 / light_logo.width)), Image.Resampling.LANCZOS)
    preview.paste(ll, (38, 430), ll)
    preview.save(SCRATCH / "inspo_cutout_check.png")


if __name__ == "__main__":
    main()
