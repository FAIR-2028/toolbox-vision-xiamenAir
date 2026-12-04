"""Generate a synthetic + augmented YOLO dataset for toolbox bounding-box integrity detection.

Uses the 7 real source images in ../../datasets/ to build:
1. Clean full-box cutouts pasted onto diverse real-patch & procedural backgrounds.
2. Artificial occlusions (glove/hand-like polygons, bars/tools, textured patches, glare/shadows).
3. Off-center and edge-truncated cases (toolbox partially outside frame).
4. Pure background negative samples (empty label files) to prevent false positives.
5. Source-separated train/val splits so validation evaluates unseen source variants & backgrounds.
"""

from __future__ import annotations

import json
import random
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
DATASETS_DIR = ROOT.parent / 'datasets'
OUT_DIR = ROOT / 'data' / 'toolbox_bbox'

SEED = 20261129
TRAIN_COUNT = 450
VAL_COUNT = 100

# Strictly split source images between train and val to avoid data leakage.
TRAIN_FULL_NAMES = {
    'b06684cfe3185463ab4da41337ae7a29.jpg',
    'c397cb373f32ebf260ff56f2213ca19f.jpg',
}
VAL_FULL_NAMES = {
    'dd3e425f690ce2b8111576de82cc4714.jpg',
}
TRAIN_CLOSEUP_NAMES = {
    '39cce17f3eee795a8e660626f2c2a295.jpg',
    '54bcfe508f4a2d5342fd30a553bcb3c6.jpg',
    'bf7f5fe3a22c97bc4cea45df02022768.jpg',
}
VAL_CLOSEUP_NAMES = {
    'ccb88c915ee44f24dee8462bd27552cb.jpg',
}


def extract_toolbox_mask(image: np.ndarray, is_full: bool) -> tuple[np.ndarray, tuple[int, int, int, int]]:
    """Extract binary mask (0/255) and tight bbox (x1, y1, x2, y2) for the yellow-rimmed toolbox."""
    h, w = image.shape[:2]
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    yellow = cv2.inRange(hsv, np.array([12, 85, 85]), np.array([35, 255, 255]))

    num, labels, stats, _ = cv2.connectedComponentsWithStats(yellow)
    clean_yellow = np.zeros_like(yellow)
    min_area = h * w * 0.004
    for lbl in range(1, num):
        if stats[lbl, cv2.CC_STAT_AREA] >= min_area:
            clean_yellow[labels == lbl] = 255

    if is_full:
        closed = cv2.morphologyEx(
            clean_yellow,
            cv2.MORPH_CLOSE,
            cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (21, 21)),
        )
        contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        best_c = max(contours, key=cv2.contourArea)
        mask = np.zeros((h, w), dtype=np.uint8)
        cv2.drawContours(mask, [best_c], -1, 255, thickness=-1)
        # Slightly feather edge for natural blending
        mask = cv2.GaussianBlur(mask, (5, 5), 0)
        _, bin_mask = cv2.threshold(mask, 127, 255, cv2.THRESH_BINARY)
    else:
        pts = cv2.findNonZero(clean_yellow)
        hull = cv2.convexHull(pts)
        mask = np.zeros((h, w), dtype=np.uint8)
        cv2.fillConvexPoly(mask, hull, 255)
        bin_mask = mask

    ys, xs = np.where(bin_mask > 0)
    bbox = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    return mask, bbox


def collect_real_bg_patches(sources: dict[str, tuple[np.ndarray, np.ndarray, tuple[int, int, int, int]]]) -> list[np.ndarray]:
    """Harvest real background strips (wood grain, desk edge, keyboard) from source images."""
    patches: list[np.ndarray] = []
    for name, (img, _mask, bbox) in sources.items():
        h, w = img.shape[:2]
        x1, y1, x2, y2 = bbox
        # Top strip (keyboard or wood desk)
        if y1 > 50:
            patches.append(img[: y1 - 8, :])
        # Left / right wood strips
        if x1 > 60:
            patches.append(img[:, : x1 - 6])
        if w - x2 > 60:
            patches.append(img[:, x2 + 6 :])
    return [p for p in patches if p.shape[0] >= 32 and p.shape[1] >= 32]


def make_background(
    width: int,
    height: int,
    real_patches: list[np.ndarray],
    rng: random.Random,
    np_rng: np.random.Generator,
) -> np.ndarray:
    """Create a varied realistic background (wood desk, metallic bench, epoxy floor, or cluttered desk)."""
    kind = rng.choices(['wood_tile', 'metal', 'epoxy', 'cluttered'], weights=[0.3, 0.25, 0.25, 0.2])[0]

    if kind == 'wood_tile' and real_patches:
        patch = rng.choice(real_patches)
        ph, pw = patch.shape[:2]
        # Random crop or tile
        scale = rng.uniform(1.0, 2.5)
        resized = cv2.resize(patch, (max(64, int(pw * scale)), max(64, int(ph * scale))))
        if rng.random() < 0.5:
            resized = cv2.rotate(resized, rng.choice([cv2.ROTATE_90_CLOCKWISE, cv2.ROTATE_180, cv2.ROTATE_90_COUNTERCLOCKWISE]))
        bg = cv2.resize(resized, (width, height), interpolation=cv2.INTER_LINEAR)
        # Color/brightness shift so it doesn't memorize exact desk hue
        bg = cv2.convertScaleAbs(bg, alpha=rng.uniform(0.7, 1.25), beta=rng.uniform(-25, 25))
    elif kind == 'metal':
        base = rng.randint(95, 175)
        bg = np.full((height, width, 3), base, dtype=np.float32)
        # Brushed metal streaks
        streak = np_rng.normal(0, rng.uniform(6, 14), (1, width, 1)) if rng.random() < 0.5 else np_rng.normal(0, rng.uniform(6, 14), (height, 1, 1))
        bg += streak
        bg += np_rng.normal(0, 4, (height, width, 3))
        # Optional workbench seam line
        if rng.random() < 0.6:
            pos = rng.randint(int(0.2 * height), int(0.8 * height))
            cv2.line(bg, (0, pos), (width, pos + rng.randint(-15, 15)), (base - 45, base - 45, base - 45), rng.randint(2, 5))
        bg = np.clip(bg, 0, 255).astype(np.uint8)
    elif kind == 'epoxy':
        palette = [
            (110, 125, 105),  # workshop green-gray
            (125, 125, 125),  # concrete gray
            (135, 118, 105),  # blue-gray epoxy
            (95, 90, 85),     # dark rubber mat
        ]
        c = np.array(rng.choice(palette), dtype=np.float32)
        bg = np.tile(c, (height, width, 1))
        noise = np_rng.normal(0, rng.uniform(5, 12), (height, width, 3))
        bg += noise
        # Occasional safety line or dark scuff
        if rng.random() < 0.4:
            y = rng.randint(30, height - 30)
            cv2.line(bg, (0, y), (width, y + rng.randint(-40, 40)), (40, 195, 225), rng.randint(8, 20))
        bg = np.clip(bg, 0, 255).astype(np.uint8)
    else:
        base_c = [rng.randint(60, 200) for _ in range(3)]
        bg = np.full((height, width, 3), base_c, dtype=np.uint8)
        for _ in range(rng.randint(4, 10)):
            x1 = rng.randint(0, width - 40)
            y1 = rng.randint(0, height - 40)
            x2 = min(width, x1 + rng.randint(40, width // 2))
            y2 = min(height, y1 + rng.randint(40, height // 2))
            col = [rng.randint(30, 225) for _ in range(3)]
            if real_patches and rng.random() < 0.5:
                p = cv2.resize(rng.choice(real_patches), (x2 - x1, y2 - y1))
                bg[y1:y2, x1:x2] = p
            else:
                cv2.rectangle(bg, (x1, y1), (x2, y2), col, -1)
        bg = cv2.GaussianBlur(bg, (5, 5), 0)

    # Smooth illumination gradient across background
    gx = np.linspace(rng.uniform(0.82, 1.05), rng.uniform(0.82, 1.05), width, dtype=np.float32)
    gy = np.linspace(rng.uniform(0.85, 1.05), rng.uniform(0.85, 1.05), height, dtype=np.float32)
    grad = np.outer(gy, gx)[:, :, None]
    return np.clip(bg.astype(np.float32) * grad, 0, 255).astype(np.uint8)


def apply_realistic_occlusion(
    canvas: np.ndarray,
    box: tuple[int, int, int, int],
    real_patches: list[np.ndarray],
    rng: random.Random,
    np_rng: np.random.Generator,
) -> tuple[np.ndarray, list[tuple[int, int, int, int]]]:
    """Overlay realistic occlusions over the toolbox and return their tight bounding boxes."""
    x1, y1, x2, y2 = box
    bw, bh = max(1, x2 - x1), max(1, y2 - y1)
    h, w = canvas.shape[:2]
    occ_mask = np.zeros((h, w), dtype=np.uint8)
    occ_boxes: list[tuple[int, int, int, int]] = []
    out = canvas.copy()

    occ_type = rng.choice(['glove_hand', 'tool_bar', 'textured_object', 'solid_cover'])
    n_occs = 1 if occ_type == 'solid_cover' and rng.random() < 0.7 else rng.randint(1, 2)

    for _ in range(n_occs):
        item_mask = np.zeros((h, w), dtype=np.uint8)
        if occ_type == 'glove_hand':
            side = rng.choice(['left', 'right', 'top', 'bottom'])
            col = rng.choice([(195, 130, 70), (45, 45, 50), (140, 165, 205), (210, 210, 215)])
            cx = rng.randint(x1 + int(0.15 * bw), max(x1 + int(0.15 * bw) + 1, x2 - int(0.15 * bw)))
            cy = rng.randint(y1 + int(0.15 * bh), max(y1 + int(0.15 * bh) + 1, y2 - int(0.15 * bh)))
            rw = int(bw * rng.uniform(0.24, 0.48))
            rh = int(bh * rng.uniform(0.20, 0.40))
            if side == 'left':
                pts = np.array([[max(0, x1 - 30), cy - rh // 2], [cx, cy - rh // 3], [cx + rw // 3, cy], [cx, cy + rh // 3], [max(0, x1 - 30), cy + rh // 2]])
            elif side == 'right':
                pts = np.array([[min(w, x2 + 30), cy - rh // 2], [cx, cy - rh // 3], [cx - rw // 3, cy], [cx, cy + rh // 3], [min(w, x2 + 30), cy + rh // 2]])
            elif side == 'top':
                pts = np.array([[cx - rw // 2, max(0, y1 - 30)], [cx - rw // 3, cy], [cx, cy + rh // 3], [cx + rw // 3, cy], [cx + rw // 2, max(0, y1 - 30)]])
            else:
                pts = np.array([[cx - rw // 2, min(h, y2 + 30)], [cx - rw // 3, cy], [cx, cy - rh // 3], [cx + rw // 3, cy], [cx + rw // 2, min(h, y2 + 30)]])
            shadow = np.zeros((h, w), dtype=np.uint8)
            cv2.fillPoly(shadow, [pts + np.array([6, 8])], 255)
            shadow = cv2.GaussianBlur(shadow, (15, 15), 0)[:, :, None] / 255.0
            out = np.clip(out.astype(np.float32) * (1.0 - 0.35 * shadow), 0, 255).astype(np.uint8)
            cv2.fillPoly(out, [pts], col)
            cv2.fillPoly(item_mask, [pts], 255)
        elif occ_type == 'tool_bar':
            p1 = (rng.randint(max(0, x1 - 15), min(w, x2 + 15)), rng.randint(y1, y2))
            p2 = (rng.randint(max(0, x1 - 15), min(w, x2 + 15)), rng.randint(y1, y2))
            thickness = max(20, int(min(bw, bh) * rng.uniform(0.12, 0.24)))
            col = rng.choice([(170, 175, 180), (45, 50, 55), (50, 120, 195), (210, 210, 200)])
            cv2.line(out, (p1[0] + 5, p1[1] + 5), (p2[0] + 5, p2[1] + 5), (35, 35, 35), thickness + 4)
            cv2.line(out, p1, p2, col, thickness)
            cv2.line(item_mask, p1, p2, 255, thickness)
        elif occ_type == 'textured_object' and real_patches:
            ow = max(36, int(bw * rng.uniform(0.32, 0.65)))
            oh = max(36, int(bh * rng.uniform(0.28, 0.55)))
            ox = rng.randint(x1, max(x1, x2 - ow))
            oy = rng.randint(y1, max(y1, y2 - oh))
            patch = cv2.resize(rng.choice(real_patches), (ow, oh))
            patch = cv2.convertScaleAbs(patch, alpha=rng.uniform(0.55, 1.15), beta=rng.uniform(-25, 15))
            out[oy : oy + oh, ox : ox + ow] = patch
            item_mask[oy : oy + oh, ox : ox + ow] = 255
        else:
            # Larger cover block (top/bottom/side/mid) in varied colors (red, white, black, blue, cardboard)
            if rng.random() < 0.5:
                ow = max(48, int(bw * rng.uniform(0.65, 1.02)))
                oh = max(48, int(bh * rng.uniform(0.28, 0.55)))
                ox = max(0, min(w - ow, x1 + rng.randint(-12, max(0, bw - ow + 12))))
                oy = y1 if rng.random() < 0.5 else max(0, y2 - oh)
            else:
                ow = max(40, int(bw * rng.uniform(0.32, 0.65)))
                oh = max(40, int(bh * rng.uniform(0.28, 0.55)))
                ox = rng.randint(x1, max(x1, x2 - ow))
                oy = rng.randint(y1, max(y1, y2 - oh))
            cover_col = rng.choice([
                (40, 45, 220),    # red block
                (35, 35, 38),     # dark cover
                (230, 230, 225),  # white paper/card
                (185, 125, 65),   # blue sheet
                (110, 140, 175),  # cardboard
            ])
            block = np.full((oh, ow, 3), cover_col, dtype=np.float32)
            block += np_rng.normal(0, rng.uniform(2, 6), block.shape)
            out[oy : oy + oh, ox : ox + ow] = np.clip(block, 0, 255).astype(np.uint8)
            item_mask[oy : oy + oh, ox : ox + ow] = 255

        ys, xs = np.where(item_mask > 0)
        if len(xs) > 0:
            obx1, oby1, obx2, oby2 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
            if obx2 - obx1 >= 16 and oby2 - oby1 >= 16:
                occ_boxes.append((obx1, oby1, obx2, oby2))
                occ_mask = cv2.bitwise_or(occ_mask, item_mask)

    box_occ_ratio = float((occ_mask[y1:y2, x1:x2] > 0).mean())
    if not occ_boxes or box_occ_ratio < 0.08 or box_occ_ratio > 0.65:
        return apply_realistic_occlusion(canvas, box, real_patches, rng, np_rng)
    return out, occ_boxes


def place_cutout(
    bg: np.ndarray,
    fg_img: np.ndarray,
    fg_mask: np.ndarray,
    fg_bbox: tuple[int, int, int, int],
    mode: str,
    rng: random.Random,
) -> tuple[np.ndarray, tuple[int, int, int, int] | None]:
    """Warp cutout and composite onto background according to scenario mode."""
    bh, bw = bg.shape[:2]
    fx1, fy1, fx2, fy2 = fg_bbox
    crop_img = fg_img[fy1:fy2, fx1:fx2]
    crop_mask = fg_mask[fy1:fy2, fx1:fx2]
    ch, cw = crop_img.shape[:2]

    # Target size relative to canvas
    if mode == 'normal':
        target_ratio = rng.uniform(0.45, 0.85)
        angle = rng.uniform(-22, 22)
    elif mode == 'occluded':
        target_ratio = rng.uniform(0.45, 0.85)
        angle = rng.uniform(-20, 20)
    else:  # truncated_offcenter
        target_ratio = rng.uniform(0.55, 0.95)
        angle = rng.uniform(-18, 18)

    scale = min((bw * target_ratio) / cw, (bh * target_ratio) / ch)
    nw, nh = max(32, int(cw * scale)), max(32, int(ch * scale))
    resized_img = cv2.resize(crop_img, (nw, nh), interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_LINEAR)
    resized_mask = cv2.resize(crop_mask, (nw, nh), interpolation=cv2.INTER_LINEAR)

    # Rotate around center expanding canvas so corners aren't clipped prematurely
    diag = int(np.hypot(nw, nh)) + 8
    rot_m = cv2.getRotationMatrix2D((nw / 2, nh / 2), angle, 1.0)
    rot_m[0, 2] += (diag - nw) / 2
    rot_m[1, 2] += (diag - nh) / 2
    warped_img = cv2.warpAffine(resized_img, rot_m, (diag, diag), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    warped_mask = cv2.warpAffine(resized_mask, rot_m, (diag, diag), flags=cv2.INTER_LINEAR, borderValue=0)

    ys, xs = np.where(warped_mask > 20)
    if len(xs) == 0:
        return bg, None
    ux1, uy1, ux2, uy2 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    obj_img = warped_img[uy1:uy2, ux1:ux2]
    obj_mask = warped_mask[uy1:uy2, ux1:ux2]
    oh, ow = obj_img.shape[:2]

    if mode in {'normal', 'occluded'}:
        max_x = max(0, bw - ow)
        max_y = max(0, bh - oh)
        px = rng.randint(0, max_x)
        py = rng.randint(0, max_y)
    else:
        # Intentionally shift partially off-screen (retain at least ~45% visible area)
        edge = rng.choice(['left', 'right', 'top', 'bottom', 'corner'])
        shift_x = int(ow * rng.uniform(0.18, 0.42))
        shift_y = int(oh * rng.uniform(0.18, 0.42))
        px = rng.randint(0, max(0, bw - ow))
        py = rng.randint(0, max(0, bh - oh))
        if edge in {'left', 'corner'}:
            px = -shift_x
        elif edge == 'right':
            px = bw - ow + shift_x
        if edge in {'top', 'corner'}:
            py = -shift_y
        elif edge == 'bottom':
            py = bh - oh + shift_y

    # Intersection with canvas
    cx1, cy1 = max(0, px), max(0, py)
    cx2, cy2 = min(bw, px + ow), min(bh, py + oh)
    if cx2 - cx1 < 30 or cy2 - cy1 < 30:
        return bg, None

    ox1, oy1 = cx1 - px, cy1 - py
    ox2, oy2 = ox1 + (cx2 - cx1), oy1 + (cy2 - cy1)

    alpha = (obj_mask[oy1:oy2, ox1:ox2].astype(np.float32) / 255.0)[:, :, None]
    out = bg.copy()

    # Subtle contact shadow under the toolbox
    shadow_region = out[cy1:cy2, cx1:cx2].astype(np.float32)
    fg_region = obj_img[oy1:oy2, ox1:ox2].astype(np.float32)
    blended = fg_region * alpha + shadow_region * (1.0 - alpha)
    out[cy1:cy2, cx1:cx2] = np.clip(blended, 0, 255).astype(np.uint8)

    vis_mask = obj_mask[oy1:oy2, ox1:ox2]
    vys, vxs = np.where(vis_mask > 127)
    if len(vxs) == 0:
        return bg, None
    bx1 = cx1 + int(vxs.min())
    by1 = cy1 + int(vys.min())
    bx2 = cx1 + int(vxs.max()) + 1
    by2 = cy1 + int(vys.max()) + 1
    if (bx2 - bx1) * (by2 - by1) < 0.25 * ow * oh:
        return bg, None
    return out, (bx1, by1, bx2, by2)


def transform_closeup_photo(
    img: np.ndarray,
    bbox: tuple[int, int, int, int],
    real_patches: list[np.ndarray],
    occlude: bool,
    rng: random.Random,
    np_rng: np.random.Generator,
) -> tuple[np.ndarray, tuple[int, int, int, int], list[tuple[int, int, int, int]]]:
    """Augment real close-up scene photos via clean sub-cropping (no edge reflection) + optional occlusion."""
    h, w = img.shape[:2]
    bx1, by1, bx2, by2 = bbox

    if occlude:
        # Keep most of the frame and apply realistic occlusion
        crop_scale = rng.uniform(0.88, 1.0)
        cw = int(w * crop_scale)
        ch = int(h * crop_scale)
        cx1 = rng.randint(0, w - cw)
        cy1 = rng.randint(0, h - ch)
    else:
        # Sub-crop intentionally shifting/truncating part of the close-up toolbox
        cw = int(w * rng.uniform(0.68, 0.92))
        ch = int(h * rng.uniform(0.68, 0.92))
        cx1 = rng.randint(0, w - cw)
        cy1 = rng.randint(0, h - ch)

    cx2, cy2 = cx1 + cw, cy1 + ch
    cropped = img[cy1:cy2, cx1:cx2]

    # Intersect bbox with crop window
    nx1 = max(0, bx1 - cx1)
    ny1 = max(0, by1 - cy1)
    nx2 = min(cw, bx2 - cx1)
    ny2 = min(ch, by2 - cy1)

    target_w = rng.choice([576, 640, 720])
    target_h = int(ch * (target_w / cw))
    resized = cv2.resize(cropped, (target_w, target_h), interpolation=cv2.INTER_AREA)
    sx, sy = target_w / cw, target_h / ch
    fx1, fy1, fx2, fy2 = int(nx1 * sx), int(ny1 * sy), int(nx2 * sx), int(ny2 * sy)

    occ_boxes: list[tuple[int, int, int, int]] = []
    if occlude:
        resized, occ_boxes = apply_realistic_occlusion(resized, (fx1, fy1, fx2, fy2), real_patches, rng, np_rng)
    return resized, (fx1, fy1, fx2, fy2), occ_boxes


def apply_photometric_jitter(image: np.ndarray, rng: random.Random, np_rng: np.random.Generator) -> np.ndarray:
    """Apply mild realistic lighting / saturation / sensor noise variations."""
    out = image.copy()
    if rng.random() < 0.75:
        out = cv2.convertScaleAbs(out, alpha=rng.uniform(0.75, 1.25), beta=rng.uniform(-22, 22))
    if rng.random() < 0.5:
        hsv = cv2.cvtColor(out, cv2.COLOR_BGR2HSV).astype(np.float32)
        hsv[:, :, 1] *= rng.uniform(0.8, 1.2)
        out = cv2.cvtColor(np.clip(hsv, 0, 255).astype(np.uint8), cv2.COLOR_HSV2BGR)
    if rng.random() < 0.35:
        noise = np_rng.normal(0, rng.uniform(1.5, 5.0), out.shape).astype(np.int16)
        out = np.clip(out.astype(np.int16) + noise, 0, 255).astype(np.uint8)
    return out


def generate_split(
    split: str,
    count: int,
    full_sources: list[tuple[str, np.ndarray, np.ndarray, tuple[int, int, int, int]]],
    closeup_sources: list[tuple[str, np.ndarray, tuple[int, int, int, int]]],
    real_patches: list[np.ndarray],
    rng: random.Random,
    np_rng: np.random.Generator,
) -> dict:
    img_dir = OUT_DIR / 'images' / split
    lbl_dir = OUT_DIR / 'labels' / split
    prev_dir = OUT_DIR / 'preview' / split
    for d in (img_dir, lbl_dir, prev_dir):
        d.mkdir(parents=True, exist_ok=True)

    # Category counts: 28% normal, 35% occluded, 22% truncated_offcenter, 15% negative
    n_normal = round(count * 0.28)
    n_occluded = round(count * 0.35)
    n_truncated = round(count * 0.22)
    n_negative = count - n_normal - n_occluded - n_truncated
    modes = (
        ['normal'] * n_normal
        + ['occluded'] * n_occluded
        + ['truncated'] * n_truncated
        + ['negative'] * n_negative
    )
    rng.shuffle(modes)

    canvas_sizes = [(640, 640), (640, 800), (800, 640), (720, 960)]
    stats = {'total': 0, 'normal': 0, 'occluded': 0, 'truncated': 0, 'negative': 0, 'closeup_used': 0, 'occlusion_boxes': 0}
    manifest = []

    for idx, mode in enumerate(modes, 1):
        cw, ch = rng.choice(canvas_sizes)
        stem = f'{split}_{idx:04d}_{mode}'
        occ_boxes: list[tuple[int, int, int, int]] = []

        if mode == 'negative':
            canvas = make_background(cw, ch, real_patches, rng, np_rng)
            canvas = apply_photometric_jitter(canvas, rng, np_rng)
            bbox = None
            src_name = 'synthetic_bg'
        elif mode in {'occluded', 'truncated'} and closeup_sources and rng.random() < 0.25:
            src_name, c_img, c_box = rng.choice(closeup_sources)
            canvas, bbox, occ_boxes = transform_closeup_photo(c_img, c_box, real_patches, occlude=(mode == 'occluded'), rng=rng, np_rng=np_rng)
            canvas = apply_photometric_jitter(canvas, rng, np_rng)
            stats['closeup_used'] += 1
        else:
            bbox = None
            src_name = ''
            for _ in range(10):
                src_name, f_img, f_mask, f_box = rng.choice(full_sources)
                bg = make_background(cw, ch, real_patches, rng, np_rng)
                canvas, bbox = place_cutout(bg, f_img, f_mask, f_box, mode, rng)
                if bbox is not None:
                    break
            if bbox is None:
                raise RuntimeError(f'Failed to place cutout for {stem}')
            if mode == 'occluded':
                canvas, occ_boxes = apply_realistic_occlusion(canvas, bbox, real_patches, rng, np_rng)
            canvas = apply_photometric_jitter(canvas, rng, np_rng)

        ih, iw = canvas.shape[:2]
        cv2.imwrite(str(img_dir / f'{stem}.jpg'), canvas, [cv2.IMWRITE_JPEG_QUALITY, 94])

        if bbox is None:
            (lbl_dir / f'{stem}.txt').write_text('', encoding='utf-8')
            norm_box = None
        else:
            label_lines = []
            bx1, by1, bx2, by2 = bbox
            cx = (bx1 + bx2) / 2.0 / iw
            cy = (by1 + by2) / 2.0 / ih
            bw_n = (bx2 - bx1) / iw
            bh_n = (by2 - by1) / ih
            label_lines.append(f'0 {cx:.6f} {cy:.6f} {bw_n:.6f} {bh_n:.6f}')
            for ox1, oy1, ox2, oy2 in occ_boxes:
                ocx = (ox1 + ox2) / 2.0 / iw
                ocy = (oy1 + oy2) / 2.0 / ih
                obw = (ox2 - ox1) / iw
                obh = (oy2 - oy1) / ih
                label_lines.append(f'1 {ocx:.6f} {ocy:.6f} {obw:.6f} {obh:.6f}')
                stats['occlusion_boxes'] += 1
            (lbl_dir / f'{stem}.txt').write_text('\n'.join(label_lines) + '\n', encoding='utf-8')
            norm_box = [round(cx, 4), round(cy, 4), round(bw_n, 4), round(bh_n, 4)]

        # Save first 16 samples of each split with drawn boxes for visual QA
        if idx <= 16:
            vis = canvas.copy()
            if bbox is not None:
                cv2.rectangle(vis, (bbox[0], bbox[1]), (bbox[2], bbox[3]), (0, 255, 0), 3)
                cv2.putText(vis, f'toolbox [{mode}]', (bbox[0], max(24, bbox[1] - 8)), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 0), 2)
                for ox1, oy1, ox2, oy2 in occ_boxes:
                    cv2.rectangle(vis, (ox1, oy1), (ox2, oy2), (0, 0, 255), 3)
                    cv2.putText(vis, 'occlusion', (ox1, max(24, oy1 + 22)), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (0, 0, 255), 2)
            else:
                cv2.putText(vis, 'NEGATIVE (no toolbox)', (20, 40), cv2.FONT_HERSHEY_SIMPLEX, 0.85, (0, 80, 255), 2)
            cv2.imwrite(str(prev_dir / f'{stem}.jpg'), vis, [cv2.IMWRITE_JPEG_QUALITY, 90])

        stats[mode] += 1
        stats['total'] += 1
        manifest.append({'file': f'images/{split}/{stem}.jpg', 'mode': mode, 'source': src_name, 'width': iw, 'height': ih, 'bbox_norm': norm_box, 'occlusion_count': len(occ_boxes)})

    return {'stats': stats, 'manifest': manifest}


def main():
    rng = random.Random(SEED)
    np_rng = np.random.default_rng(SEED)

    all_sources = {}
    for p in sorted(DATASETS_DIR.glob('*.jpg')):
        img = cv2.imread(str(p))
        if img is None:
            raise ValueError(f'Cannot read {p}')
        is_full = p.name in (TRAIN_FULL_NAMES | VAL_FULL_NAMES)
        mask, bbox = extract_toolbox_mask(img, is_full=is_full)
        all_sources[p.name] = (img, mask, bbox)

    real_patches = collect_real_bg_patches(all_sources)

    train_full = [(n, *all_sources[n]) for n in sorted(TRAIN_FULL_NAMES)]
    val_full = [(n, *all_sources[n]) for n in sorted(VAL_FULL_NAMES)]
    train_closeup = [(n, all_sources[n][0], all_sources[n][2]) for n in sorted(TRAIN_CLOSEUP_NAMES)]
    val_closeup = [(n, all_sources[n][0], all_sources[n][2]) for n in sorted(VAL_CLOSEUP_NAMES)]

    train_res = generate_split('train', TRAIN_COUNT, train_full, train_closeup, real_patches, rng, np_rng)
    val_res = generate_split('val', VAL_COUNT, val_full, val_closeup, real_patches, rng, np_rng)

    dataset_yaml = (
        f"path: {OUT_DIR.as_posix()}\n"
        "train: images/train\n"
        "val: images/val\n"
        "names:\n"
        "  0: toolbox\n"
        "  1: occlusion\n"
    )
    (OUT_DIR / 'dataset.yaml').write_text(dataset_yaml, encoding='utf-8')
    (OUT_DIR / 'manifest.json').write_text(
        json.dumps({'train': train_res['stats'], 'val': val_res['stats'], 'samples': train_res['manifest'][:10] + val_res['manifest'][:10]}, ensure_ascii=False, indent=2),
        encoding='utf-8',
    )
    print('Generated dataset at:', OUT_DIR)
    print('Train stats:', train_res['stats'])
    print('Val stats:', val_res['stats'])


if __name__ == '__main__':
    main()
