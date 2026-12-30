from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

DOWNLOADS = Path("/Users/nicolaslazaro/Downloads")
ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "cards"
SCRATCH = Path(
    "/Users/nicolaslazaro/.gemini/antigravity-cli/brain/94fa8db7-a6f9-4d11-86c3-c371934d1d0b/scratch"
)

CARD_W = 360
CARD_H = 580
CORNER_RADIUS = 24
BORDER_WIDTH = 4
IVORY = (255, 249, 236)
INK = (25, 25, 21)

SHEETS = {
    "denari": DOWNLOADS / "Ten vintage Neapolitan denari cards.png",
    "coppe": DOWNLOADS / "Ten Vintage Neapolitan Coppe Cards.png",
    "bastoni": DOWNLOADS / "Vintage Neapolitan Bastoni card sheet.png",
    "spade": DOWNLOADS / "Ten vintage Neapolitan spade cards.png",
}
DENARI_9_PATH = DOWNLOADS / "Cartoon horse card with four visible hooves.png"


def extract_sheet_cards(path: Path) -> list[Image.Image]:
    arr = np.array(Image.open(path).convert("RGB"))
    r = arr[:, :, 0].astype(int)
    g = arr[:, :, 1].astype(int)
    b = arr[:, :, 2].astype(int)
    bg_seed = (r < 75) & (g > r + 10) & (b > r + 10)
    h, _w = bg_seed.shape
    border = np.zeros_like(bg_seed)
    border[0, :] = border[-1, :] = border[:, 0] = border[:, -1] = True
    labeled_bg, _ = ndimage.label(bg_seed)
    outer_bg = np.isin(labeled_bg, np.unique(labeled_bg[border & bg_seed]))
    cards_mask = ndimage.binary_opening(~outer_bg, iterations=2)
    labeled, count = ndimage.label(cards_mask)
    boxes = []
    for idx in range(1, count + 1):
        ys, xs = np.where(labeled == idx)
        if (ys.max() - ys.min()) > 300 and (xs.max() - xs.min()) > 180:
            boxes.append((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    boxes.sort(key=lambda box: (0 if (box[1] + box[3]) / 2 < h / 2 else 1, box[0]))
    if len(boxes) != 10:
        raise ValueError(f"Expected 10 cards in {path.name}, found {len(boxes)}")
    return [Image.fromarray(arr[y0:y1, x0:x1]) for x0, y0, x1, y1 in boxes]


def extract_single_card(path: Path) -> Image.Image:
    arr = np.array(Image.open(path).convert("RGB"))
    r = arr[:, :, 0].astype(int)
    g = arr[:, :, 1].astype(int)
    b = arr[:, :, 2].astype(int)
    bg_seed = (r < 75) & (g > r + 10) & (b > r + 10)
    border = np.zeros_like(bg_seed)
    border[0, :] = border[-1, :] = border[:, 0] = border[:, -1] = True
    labeled_bg, _ = ndimage.label(bg_seed)
    outer_bg = np.isin(labeled_bg, np.unique(labeled_bg[border & bg_seed]))
    card_mask = ~outer_bg
    ys, xs = np.where(card_mask)
    return Image.fromarray(arr[int(ys.min()) : int(ys.max()) + 1, int(xs.min()) : int(xs.max()) + 1])


def estimate_paper_rgb(arr: np.ndarray) -> np.ndarray:
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    sat = arr.max(axis=2).astype(float) - arr.min(axis=2).astype(float)
    mask = (lum > 195) & (sat < 65)
    if mask.sum() < 50:
        return np.array([250.0, 240.0, 210.0])
    return np.median(arr[mask], axis=0)


def card_to_artwork_rgba(card: Image.Image, inset: int = 8) -> Image.Image:
    arr = np.array(card.convert("RGB"))
    h, w, _ = arr.shape
    paper = estimate_paper_rgb(arr)
    crop = arr[inset : h - inset, inset : w - inset].copy()
    ch, cw, _ = crop.shape
    diff = np.linalg.norm(crop.astype(float) - paper[None, None, :], axis=2)
    r = crop[:, :, 0].astype(int)
    g = crop[:, :, 1].astype(int)
    b = crop[:, :, 2].astype(int)
    is_corner_bg = (r < 90) & (g > r + 8) & (b > r + 8)
    is_outer_rim = (diff < 52) | is_corner_bg
    is_dark_edge_line = (r < 55) & (g < 55) & (b < 55)
    border = np.zeros((ch, cw), dtype=bool)
    border[:2, :] = border[-2:, :] = border[:, :2] = border[:, -2:] = True
    seed_mask = is_outer_rim | (is_dark_edge_line & border)
    labeled, _ = ndimage.label(seed_mask)
    outer_labels = np.unique(labeled[border & seed_mask])
    bg = np.isin(labeled, outer_labels)
    alpha = (~bg).astype(np.float32)
    edge_band = ndimage.binary_dilation(bg, iterations=2) & (~bg)
    soft_alpha = np.clip((diff - 22.0) / 42.0, 0.0, 1.0)
    alpha = np.where(edge_band, soft_alpha, alpha)
    rgb = crop.astype(np.float32)
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    dark_weight = np.clip((75.0 - lum) / 55.0, 0.0, 1.0)[:, :, None]
    ink_arr = np.array(INK, dtype=np.float32)[None, None, :]
    rgb = rgb * (1.0 - dark_weight) + ink_arr * dark_weight
    paper_blend = np.clip((diff - 28.0) / 38.0, 0.0, 1.0)
    is_white_ish = (lum > 205) & ((rgb.max(axis=2) - rgb.min(axis=2)) < 48)
    ivory_arr = np.array(IVORY, dtype=np.float32)[None, None, :]
    rgb = np.where(is_white_ish[:, :, None] & (~edge_band[:, :, None]), rgb * 0.5 + ivory_arr * 0.5, rgb)
    out = np.dstack([
        np.clip(rgb, 0, 255).astype(np.uint8),
        np.clip(alpha * 255.0, 0, 255).astype(np.uint8),
    ])
    out_im = Image.fromarray(out, mode="RGBA")
    out_arr = np.array(out_im)
    solid = (out_arr[:, :, 3] > 80) & (paper_blend > 0)
    ys, xs = np.where(solid)
    if len(xs) == 0:
        return out_im
    cropped = out_im.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    c_arr = np.array(cropped)
    c_mask = c_arr[:, :, 3] > 60
    labeled_c, c_count = ndimage.label(c_mask)
    sizes = ndimage.sum(c_mask, labeled_c, range(1, c_count + 1))
    keep = np.zeros_like(c_mask)
    for idx, sz in enumerate(sizes, start=1):
        if sz >= 120:
            keep |= labeled_c == idx
    c_arr[:, :, 3] = np.where(keep, c_arr[:, :, 3], 0)
    ys2, xs2 = np.where(c_arr[:, :, 3] > 60)
    if len(xs2) == 0:
        return cropped
    return Image.fromarray(c_arr[int(ys2.min()) : int(ys2.max()) + 1, int(xs2.min()) : int(xs2.max()) + 1], mode="RGBA")


def smooth_closed_curve(points: list[tuple[float, float]], samples_per_seg: int = 18) -> list[tuple[float, float]]:
    n = len(points)
    out = []
    for i in range(n):
        p0 = points[(i - 1) % n]
        p1 = points[i]
        p2 = points[(i + 1) % n]
        p3 = points[(i + 2) % n]
        for s in range(samples_per_seg):
            t = s / samples_per_seg
            t2 = t * t
            t3 = t2 * t
            x = 0.5 * (
                (2 * p1[0])
                + (-p0[0] + p2[0]) * t
                + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
                + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
            )
            y = 0.5 * (
                (2 * p1[1])
                + (-p0[1] + p2[1]) * t
                + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
                + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
            )
            out.append((x, y))
    return out


def clean_bastoni_9_horse(card: Image.Image) -> Image.Image:
    w, h = card.size
    scale = 4
    base = card.convert("RGBA")
    arr = np.array(base)
    yy, xx = np.mgrid[0:h, 0:w]
    paper = estimate_paper_rgb(arr[:, :, :3])
    puff_clear = (yy >= 404) & (yy <= 438) & (xx >= 106) & (xx <= 178)
    arr[puff_clear, 0] = int(round(paper[0]))
    arr[puff_clear, 1] = int(round(paper[1]))
    arr[puff_clear, 2] = int(round(paper[2]))
    base = Image.fromarray(arr, mode="RGBA")
    layer = Image.new("RGBA", (w * scale, h * scale), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    ink_rgba = (*INK, 255)
    coat_fill = (242, 182, 74, 255)
    hoof_fill = (134, 80, 27, 255)
    leg_ctrl = [
        (162, 344), (179, 361), (195, 381), (194, 401),
        (181, 422), (170, 444), (168, 462), (153, 468),
        (138, 462), (138, 443), (152, 419), (162, 396),
        (157, 377), (144, 355),
    ]
    leg_pts = [(int(round(x * scale)), int(round(y * scale))) for x, y in smooth_closed_curve(leg_ctrl)]
    draw.polygon(leg_pts, fill=coat_fill)
    draw.line(leg_pts + [leg_pts[0]], fill=ink_rgba, width=6 * scale, joint="curve")
    hoof_ctrl = [
        (136, 446), (154, 442), (170, 448), (170, 466),
        (153, 474), (136, 468), (132, 456),
    ]
    hoof_pts = [(int(round(x * scale)), int(round(y * scale))) for x, y in smooth_closed_curve(hoof_ctrl)]
    draw.polygon(hoof_pts, fill=hoof_fill)
    draw.line(hoof_pts + [hoof_pts[0]], fill=ink_rgba, width=6 * scale, joint="curve")
    layer_sm = layer.resize((w, h), Image.Resampling.LANCZOS)
    arr2 = np.array(base)
    r, g, b = arr2[:, :, 0].astype(int), arr2[:, :, 1].astype(int), arr2[:, :, 2].astype(int)
    is_paper = (r > 195) & (g > 180) & (b > 135)
    is_shading_gap = (yy >= 340) & (yy <= 380) & (xx >= 150) & (xx <= 198)
    leg_arr = np.array(layer_sm)
    mask = (leg_arr[:, :, 3] > 0) & (is_paper | is_shading_gap)
    alpha_f = (leg_arr[:, :, 3:4].astype(np.float32) / 255.0) * mask[:, :, None]
    blended = arr2[:, :, :3].astype(np.float32) * (1.0 - alpha_f) + leg_arr[:, :, :3].astype(np.float32) * alpha_f
    arr2[:, :, :3] = np.clip(blended, 0, 255).astype(np.uint8)
    return Image.fromarray(arr2).convert("RGB")


def split_components(rgba: Image.Image, min_area: int = 800) -> list[tuple[tuple[int, int, int, int], Image.Image]]:
    arr = np.array(rgba)
    mask = arr[:, :, 3] > 40
    mask = ndimage.binary_closing(mask, iterations=2)
    labeled, count = ndimage.label(mask)
    comps = []
    for idx in range(1, count + 1):
        ys, xs = np.where(labeled == idx)
        if len(xs) < min_area:
            continue
        x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
        sub_mask = (labeled[y0:y1, x0:x1] == idx)
        sub_arr = arr[y0:y1, x0:x1].copy()
        sub_arr[:, :, 3] = np.where(sub_mask, sub_arr[:, :, 3], 0)
        comps.append(((x0, y0, x1, y1), Image.fromarray(sub_arr, mode="RGBA")))
    return comps


def make_card_canvas() -> Image.Image:
    ss = 2
    img = Image.new("RGBA", (CARD_W * ss, CARD_H * ss), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    pad = 2 * ss
    draw.rounded_rectangle(
        [pad, pad, CARD_W * ss - pad - 1, CARD_H * ss - pad - 1],
        radius=CORNER_RADIUS * ss,
        fill=(*IVORY, 255),
        outline=(*INK, 255),
        width=BORDER_WIDTH * ss,
    )
    return img.resize((CARD_W, CARD_H), Image.Resampling.LANCZOS)


def apply_card_clip(img: Image.Image) -> Image.Image:
    ss = 2
    mask = Image.new("L", (CARD_W * ss, CARD_H * ss), 0)
    md = ImageDraw.Draw(mask)
    pad = (2 + BORDER_WIDTH) * ss
    md.rounded_rectangle(
        [pad, pad, CARD_W * ss - pad - 1, CARD_H * ss - pad - 1],
        radius=(CORNER_RADIUS - BORDER_WIDTH) * ss,
        fill=255,
    )
    return mask.resize((CARD_W, CARD_H), Image.Resampling.LANCZOS)


def paste_centered(
    canvas: Image.Image,
    art: Image.Image,
    cx: float,
    cy: float,
    max_w: float,
    max_h: float,
    angle: float = 0.0,
    anchor_bottom: bool = False,
) -> None:
    src = art.rotate(angle, expand=True, resample=Image.Resampling.BICUBIC) if angle != 0.0 else art
    sw, sh = src.size
    ratio = min(max_w / sw, max_h / sh)
    nw = max(1, int(round(sw * ratio)))
    nh = max(1, int(round(sh * ratio)))
    resized = src.resize((nw, nh), Image.Resampling.LANCZOS)
    tx = int(round(cx - nw / 2))
    ty = int(round(cy - nh)) if anchor_bottom else int(round(cy - nh / 2))
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    layer.paste(resized, (tx, ty), resized)
    clip = apply_card_clip(canvas)
    layer_arr = np.array(layer)
    clip_arr = np.array(clip, dtype=np.float32) / 255.0
    layer_arr[:, :, 3] = np.clip(layer_arr[:, :, 3].astype(np.float32) * clip_arr, 0, 255).astype(np.uint8)
    canvas.alpha_composite(Image.fromarray(layer_arr, mode="RGBA"))


def finish_card(art_painter) -> Image.Image:
    card = make_card_canvas()
    art_painter(card)
    ss = 2
    ring = Image.new("RGBA", (CARD_W * ss, CARD_H * ss), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring)
    pad = 2 * ss
    rd.rounded_rectangle(
        [pad, pad, CARD_W * ss - pad - 1, CARD_H * ss - pad - 1],
        radius=CORNER_RADIUS * ss,
        fill=None,
        outline=(*INK, 255),
        width=BORDER_WIDTH * ss,
    )
    card.alpha_composite(ring.resize((CARD_W, CARD_H), Image.Resampling.LANCZOS))
    return card


def compose_full_card(art: Image.Image, margin_x: int = 20, margin_y: int = 24, anchor_bottom: bool = False) -> Image.Image:
    def paint(canvas: Image.Image) -> None:
        max_w = CARD_W - margin_x * 2
        max_h = CARD_H - margin_y * 2
        cy = CARD_H - margin_y if anchor_bottom else CARD_H / 2
        paste_centered(canvas, art, CARD_W / 2, cy, max_w, max_h, anchor_bottom=anchor_bottom)
    return finish_card(paint)


def compose_pips(placements: list[tuple[Image.Image, float, float, float, float, float]]) -> Image.Image:
    def paint(canvas: Image.Image) -> None:
        for pip, fx, fy, mw, mh, angle in placements:
            paste_centered(canvas, pip, fx * CARD_W, fy * CARD_H, mw, mh, angle=angle)
    return finish_card(paint)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    SCRATCH.mkdir(parents=True, exist_ok=True)

    raw: dict[str, list[Image.Image]] = {
        suit: extract_sheet_cards(path) for suit, path in SHEETS.items()
    }
    raw["denari"][8] = extract_single_card(DENARI_9_PATH)
    raw["bastoni"][8] = clean_bastoni_9_horse(raw["bastoni"][8])
    raw["bastoni"][8].save(SCRATCH / "bastoni9_patched.png")

    final_cards: dict[tuple[str, int], Image.Image] = {}

    denari_2_art = card_to_artwork_rgba(raw["denari"][1])
    denari_2_comps = sorted(split_components(denari_2_art, 4000), key=lambda c: c[0][1])
    denari_pip = denari_2_comps[0][1]

    denari_4_art = card_to_artwork_rgba(raw["denari"][3])
    denari_4_comps = sorted(split_components(denari_4_art, 2500), key=lambda c: (c[0][1] + c[0][3]) / 2)
    denari_crest = sorted(denari_4_comps, key=lambda c: abs((c[0][1] + c[0][3]) / 2 - denari_4_art.height / 2))[0][1]

    final_cards[("denari", 1)] = compose_full_card(card_to_artwork_rgba(raw["denari"][0]), 16, 26)
    final_cards[("denari", 2)] = compose_pips([
        (denari_pip, 0.50, 0.29, 200, 200, 0),
        (denari_pip, 0.50, 0.71, 200, 200, 0),
    ])
    final_cards[("denari", 3)] = compose_pips([
        (denari_pip, 0.62, 0.24, 152, 152, 0),
        (denari_pip, 0.34, 0.51, 152, 152, 0),
        (denari_pip, 0.64, 0.77, 152, 152, 0),
    ])
    final_cards[("denari", 4)] = compose_pips([
        (denari_pip, 0.29, 0.19, 134, 134, 0),
        (denari_pip, 0.71, 0.19, 134, 134, 0),
        (denari_crest, 0.50, 0.50, 290, 175, 0),
        (denari_pip, 0.29, 0.81, 134, 134, 0),
        (denari_pip, 0.71, 0.81, 134, 134, 0),
    ])
    final_cards[("denari", 5)] = compose_pips([
        (denari_pip, 0.28, 0.19, 128, 128, 0),
        (denari_pip, 0.72, 0.19, 128, 128, 0),
        (denari_pip, 0.50, 0.50, 210, 210, 0),
        (denari_pip, 0.28, 0.81, 128, 128, 0),
        (denari_pip, 0.72, 0.81, 128, 128, 0),
    ])
    final_cards[("denari", 6)] = compose_pips([
        (denari_pip, 0.28, 0.20, 132, 132, 0),
        (denari_pip, 0.72, 0.20, 132, 132, 0),
        (denari_pip, 0.28, 0.50, 132, 132, 0),
        (denari_pip, 0.72, 0.50, 132, 132, 0),
        (denari_pip, 0.28, 0.80, 132, 132, 0),
        (denari_pip, 0.72, 0.80, 132, 132, 0),
    ])
    final_cards[("denari", 7)] = compose_pips([
        (denari_pip, 0.27, 0.19, 120, 120, 0),
        (denari_pip, 0.73, 0.19, 120, 120, 0),
        (denari_pip, 0.50, 0.37, 110, 110, 0),
        (denari_pip, 0.27, 0.55, 120, 120, 0),
        (denari_pip, 0.73, 0.55, 120, 120, 0),
        (denari_pip, 0.27, 0.82, 120, 120, 0),
        (denari_pip, 0.73, 0.82, 120, 120, 0),
    ])

    coppe_2_art = card_to_artwork_rgba(raw["coppe"][1])
    coppe_2_comps = sorted(split_components(coppe_2_art, 4000), key=lambda c: c[0][1])
    coppe_pip = coppe_2_comps[0][1]

    final_cards[("coppe", 1)] = compose_full_card(card_to_artwork_rgba(raw["coppe"][0]), 16, 26)
    final_cards[("coppe", 2)] = compose_pips([
        (coppe_pip, 0.50, 0.29, 220, 210, 0),
        (coppe_pip, 0.50, 0.72, 220, 210, 0),
    ])
    final_cards[("coppe", 3)] = compose_pips([
        (coppe_pip, 0.31, 0.26, 152, 152, 0),
        (coppe_pip, 0.69, 0.50, 152, 152, 0),
        (coppe_pip, 0.31, 0.74, 152, 152, 0),
    ])
    final_cards[("coppe", 4)] = compose_pips([
        (coppe_pip, 0.28, 0.26, 146, 154, 0),
        (coppe_pip, 0.72, 0.26, 146, 154, 0),
        (coppe_pip, 0.28, 0.74, 146, 154, 0),
        (coppe_pip, 0.72, 0.74, 146, 154, 0),
    ])
    final_cards[("coppe", 5)] = compose_pips([
        (coppe_pip, 0.28, 0.20, 134, 142, 0),
        (coppe_pip, 0.72, 0.20, 134, 142, 0),
        (coppe_pip, 0.50, 0.50, 144, 152, 0),
        (coppe_pip, 0.28, 0.80, 134, 142, 0),
        (coppe_pip, 0.72, 0.80, 134, 142, 0),
    ])
    final_cards[("coppe", 6)] = compose_pips([
        (coppe_pip, 0.28, 0.20, 138, 144, 0),
        (coppe_pip, 0.72, 0.20, 138, 144, 0),
        (coppe_pip, 0.28, 0.50, 138, 144, 0),
        (coppe_pip, 0.72, 0.50, 138, 144, 0),
        (coppe_pip, 0.28, 0.80, 138, 144, 0),
        (coppe_pip, 0.72, 0.80, 138, 144, 0),
    ])
    final_cards[("coppe", 7)] = compose_pips([
        (coppe_pip, 0.26, 0.19, 130, 138, 0),
        (coppe_pip, 0.74, 0.19, 130, 138, 0),
        (coppe_pip, 0.50, 0.36, 122, 130, 0),
        (coppe_pip, 0.26, 0.54, 130, 138, 0),
        (coppe_pip, 0.74, 0.54, 130, 138, 0),
        (coppe_pip, 0.26, 0.82, 130, 138, 0),
        (coppe_pip, 0.74, 0.82, 130, 138, 0),
    ])

    bastoni_2_art = card_to_artwork_rgba(raw["bastoni"][1])
    bastoni_2_comps = sorted(split_components(bastoni_2_art, 4000), key=lambda c: c[0][0])
    bastoni_pip = bastoni_2_comps[0][1]

    final_cards[("bastoni", 1)] = compose_full_card(card_to_artwork_rgba(raw["bastoni"][0]), 16, 26)
    final_cards[("bastoni", 2)] = compose_pips([
        (bastoni_pip, 0.30, 0.50, 145, 440, 0),
        (bastoni_pip, 0.70, 0.50, 145, 440, 0),
    ])
    final_cards[("bastoni", 3)] = compose_full_card(card_to_artwork_rgba(raw["bastoni"][2]), 18, 26)
    final_cards[("bastoni", 4)] = compose_pips([
        (bastoni_pip, 0.28, 0.27, 156, 250, 20),
        (bastoni_pip, 0.72, 0.27, 156, 250, -20),
        (bastoni_pip, 0.28, 0.73, 156, 250, 160),
        (bastoni_pip, 0.72, 0.73, 156, 250, -160),
    ])
    final_cards[("bastoni", 5)] = compose_pips([
        (bastoni_pip, 0.27, 0.21, 142, 224, 24),
        (bastoni_pip, 0.73, 0.21, 142, 224, -24),
        (bastoni_pip, 0.50, 0.50, 252, 114, 90),
        (bastoni_pip, 0.27, 0.79, 142, 224, 156),
        (bastoni_pip, 0.73, 0.79, 142, 224, -156),
    ])
    final_cards[("bastoni", 6)] = compose_pips([
        (bastoni_pip, 0.21, 0.26, 108, 260, 0),
        (bastoni_pip, 0.50, 0.26, 108, 260, 0),
        (bastoni_pip, 0.79, 0.26, 108, 260, 0),
        (bastoni_pip, 0.21, 0.74, 108, 260, 180),
        (bastoni_pip, 0.50, 0.74, 108, 260, 180),
        (bastoni_pip, 0.79, 0.74, 108, 260, 180),
    ])
    final_cards[("bastoni", 7)] = compose_pips([
        (bastoni_pip, 0.21, 0.22, 102, 218, 0),
        (bastoni_pip, 0.50, 0.22, 102, 218, 0),
        (bastoni_pip, 0.79, 0.22, 102, 218, 0),
        (bastoni_pip, 0.50, 0.50, 252, 104, 90),
        (bastoni_pip, 0.21, 0.78, 102, 218, 180),
        (bastoni_pip, 0.50, 0.78, 102, 218, 180),
        (bastoni_pip, 0.79, 0.78, 102, 218, 180),
    ])

    spade_6_art = card_to_artwork_rgba(raw["spade"][5])
    spade_6_comps = sorted(
        split_components(spade_6_art, 1500),
        key=lambda c: (0 if (c[0][1] + c[0][3]) / 2 < spade_6_art.height / 2 else 1, c[0][0]),
    )
    spade_pip = spade_6_comps[1][1]

    for r_idx in range(5):
        final_cards[("spade", r_idx + 1)] = compose_full_card(card_to_artwork_rgba(raw["spade"][r_idx]), 16, 24)
    final_cards[("spade", 6)] = compose_pips([
        (spade_pip, 0.21, 0.26, 110, 262, 0),
        (spade_pip, 0.50, 0.26, 110, 262, 0),
        (spade_pip, 0.79, 0.26, 110, 262, 0),
        (spade_pip, 0.21, 0.74, 110, 262, 0),
        (spade_pip, 0.50, 0.74, 110, 262, 0),
        (spade_pip, 0.79, 0.74, 110, 262, 0),
    ])
    final_cards[("spade", 7)] = compose_pips([
        (spade_pip, 0.21, 0.22, 102, 218, 0),
        (spade_pip, 0.50, 0.22, 102, 218, 0),
        (spade_pip, 0.79, 0.22, 102, 218, 0),
        (spade_pip, 0.50, 0.50, 262, 104, 90),
        (spade_pip, 0.21, 0.78, 102, 218, 0),
        (spade_pip, 0.50, 0.78, 102, 218, 0),
        (spade_pip, 0.79, 0.78, 102, 218, 0),
    ])

    for suit in ("denari", "coppe", "bastoni", "spade"):
        for rank in (8, 9, 10):
            inset = 12 if (suit == "denari" and rank == 9) else 8
            art = card_to_artwork_rgba(raw[suit][rank - 1], inset=inset)
            final_cards[(suit, rank)] = compose_full_card(art, margin_x=16, margin_y=22, anchor_bottom=True)

    total_bytes = 0
    for suit in ("denari", "coppe", "bastoni", "spade"):
        for rank in range(1, 11):
            out_path = OUT_DIR / f"{suit}-{rank}.webp"
            final_cards[(suit, rank)].save(out_path, format="WEBP", quality=86, method=6)
            total_bytes += out_path.stat().st_size

    print(f"Wrote 40 cards to {OUT_DIR}, total={total_bytes / 1024:.1f} KB")

    suits = ("denari", "coppe", "bastoni", "spade")
    tw, th, gap = 180, 290, 12
    sheet = Image.new("RGB", (10 * tw + 11 * gap, 4 * th + 5 * gap), (24, 86, 83))
    for si, suit in enumerate(suits):
        for ri, rank in enumerate(range(1, 11)):
            card = final_cards[(suit, rank)].resize((tw, th), Image.Resampling.LANCZOS)
            sheet.paste(card, (gap + ri * (tw + gap), gap + si * (th + gap)), card)
    sheet.save(SCRATCH / "deck_contact_sheet.png")

    cw, ch = 260, 419
    courts = Image.new("RGB", (3 * cw + 4 * gap, 4 * ch + 5 * gap), (24, 86, 83))
    for si, suit in enumerate(suits):
        for ci, rank in enumerate((8, 9, 10)):
            card = final_cards[(suit, rank)].resize((cw, ch), Image.Resampling.LANCZOS)
            courts.paste(card, (gap + ci * (cw + gap), gap + si * (ch + gap)), card)
    courts.save(SCRATCH / "courts_harmonized.png")


if __name__ == "__main__":
    main()
