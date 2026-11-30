"""Single-image gate: BlurDetection2 sharpness + CleanVision exposure + YOLO11n toolbox framing.

Blur scoring is adapted from WillBrennan/BlurDetection2 (MIT).
See ../licenses/ for both third-party licenses. No training or disk uploads needed.
"""

import io
import json
import os
import sys
import time
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort
import pandas as pd
from PIL import Image, ImageOps
from cleanvision.issue_managers.image_property import BrightnessProperty


ROOT = Path(__file__).resolve().parents[1]
TOOLBOX_MODEL_PATH = Path(
    os.environ.get('TOOLBOX_BBOX_MODEL_PATH', ROOT / 'models' / 'toolbox-bbox-yolo11n.onnx')
)
TOOLBOX_INPUT_SIZE = 640

BLUR_THRESHOLD = 20.0
DARK_THRESHOLD = 0.7
LIGHT_THRESHOLD = 0.7
TOOLBOX_CONF_THRESHOLD = 0.50
TOOLBOX_FRAMING_THRESHOLD = 0.70
TOOLBOX_OCCLUSION_THRESHOLD = 0.70
OCCLUSION_DET_CONF_THRESHOLD = 0.40

_TOOLBOX_SESSION = None
_TOOLBOX_INPUT_NAME = None


def _get_toolbox_session():
    global _TOOLBOX_SESSION, _TOOLBOX_INPUT_NAME
    if _TOOLBOX_SESSION is None:
        if not TOOLBOX_MODEL_PATH.is_file():
            raise FileNotFoundError(f'Missing toolbox bbox model: {TOOLBOX_MODEL_PATH}')
        _TOOLBOX_SESSION = ort.InferenceSession(
            str(TOOLBOX_MODEL_PATH), providers=['CPUExecutionProvider']
        )
        _TOOLBOX_INPUT_NAME = _TOOLBOX_SESSION.get_inputs()[0].name
    return _TOOLBOX_SESSION, _TOOLBOX_INPUT_NAME


def _check_toolbox_integrity(image_bgr):
    session, input_name = _get_toolbox_session()
    h, w = image_bgr.shape[:2]
    scale = min(TOOLBOX_INPUT_SIZE / w, TOOLBOX_INPUT_SIZE / h)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    canvas = np.full((TOOLBOX_INPUT_SIZE, TOOLBOX_INPUT_SIZE, 3), 114, dtype=np.uint8)
    left = (TOOLBOX_INPUT_SIZE - nw) // 2
    top = (TOOLBOX_INPUT_SIZE - nh) // 2
    canvas[top:top + nh, left:left + nw] = cv2.resize(
        image_bgr, (nw, nh), interpolation=cv2.INTER_LINEAR
    )
    tensor = (
        cv2.cvtColor(canvas, cv2.COLOR_BGR2RGB).transpose(2, 0, 1)[None].astype(np.float32)
        / 255.0
    )
    preds = session.run(None, {input_name: tensor})[0][0].T  # (8400, 4+nc): cx, cy, bw, bh, c0[, c1]
    best_idx = int(np.argmax(preds[:, 4]))
    conf = float(preds[best_idx, 4])
    present_passed = conf >= TOOLBOX_CONF_THRESHOLD

    if not present_passed:
        return conf, False, 0.0, False, 0.0, False

    cx, cy, bw, bh = preds[best_idx, :4]
    px1 = max(0, min(w, int(((cx - bw / 2) - left) / scale)))
    py1 = max(0, min(h, int(((cy - bh / 2) - top) / scale)))
    px2 = max(0, min(w, int(((cx + bw / 2) - left) / scale)))
    py2 = max(0, min(h, int(((cy + bh / 2) - top) / scale)))
    x1, y1, x2, y2 = px1 / w, py1 / h, px2 / w, py2 / h

    # Check class 1 (occlusion) predictions overlapping the detected toolbox box.
    max_occ_conf = 0.0
    if preds.shape[1] >= 6:
        tb_area = max(1e-6, (x2 - x1) * (y2 - y1))
        for row in preds[preds[:, 5] >= OCCLUSION_DET_CONF_THRESHOLD]:
            ocx, ocy, obw, obh, _, oc = row[:6]
            ox1 = max(0.0, min(1.0, ((ocx - obw / 2) - left) / scale / w))
            oy1 = max(0.0, min(1.0, ((ocy - obh / 2) - top) / scale / h))
            ox2 = max(0.0, min(1.0, ((ocx + obw / 2) - left) / scale / w))
            oy2 = max(0.0, min(1.0, ((ocy + obh / 2) - top) / scale / h))
            ix1, iy1 = max(x1, ox1), max(y1, oy1)
            ix2, iy2 = min(x2, ox2), min(y2, oy2)
            if ix2 > ix1 and iy2 > iy1:
                overlap_ratio = ((ix2 - ix1) * (iy2 - iy1)) / tb_area
                if overlap_ratio >= 0.05 and float(oc) > max_occ_conf:
                    max_occ_conf = float(oc)

    box_w_px = max(1.0, float(px2 - px1))
    box_h_px = max(1.0, float(py2 - py1))
    aspect = max(box_w_px, box_h_px) / min(box_w_px, box_h_px)
    area = (x2 - x1) * (y2 - y1)
    offset = max(abs((x1 + x2) / 2.0 - 0.5), abs((y1 + y2) / 2.0 - 0.5))
    clipped_edges = sum([x1 <= 0.008, y1 <= 0.008, x2 >= 0.992, y2 >= 0.992])

    bad_aspect = aspect < 1.35 or aspect > 1.80
    bad_clip = clipped_edges >= 1 and (offset > 0.14 or area < 0.45 or bad_aspect)
    bad_tiny_or_far = area < 0.15 or offset > 0.28
    framing_passed = not (bad_clip or bad_tiny_or_far)

    if framing_passed:
        framing_score = 0.95 if clipped_edges == 0 else 0.82
    else:
        framing_score = 0.35

    # Check interior occlusion & outer rim continuity inside the detected toolbox box.
    roi = image_bgr[py1:py2, px1:px2]
    if roi.size == 0:
        return conf, True, framing_score, framing_passed, 0.0, False

    rh, rw = roi.shape[:2]
    hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
    yellow = (
        (hsv[:, :, 0] >= 12) & (hsv[:, :, 0] <= 36)
        & (hsv[:, :, 1] >= 75) & (hsv[:, :, 2] >= 75)
    ).astype(np.uint8) * 255
    pts = cv2.findNonZero(yellow)
    if pts is None or len(pts) < 20:
        return conf, True, framing_score, framing_passed, 0.15, False

    (_, _), (rw_r, rh_r), angle = cv2.minAreaRect(pts)
    if rw_r > rh_r:
        angle -= 90.0
    if 4.0 < abs(angle) < 40.0:
        rot_m = cv2.getRotationMatrix2D((rw / 2.0, rh / 2.0), angle, 1.0)
        upright = cv2.warpAffine(roi, rot_m, (rw, rh), borderMode=cv2.BORDER_REPLICATE)
        uhsv = cv2.cvtColor(upright, cv2.COLOR_BGR2HSV)
        uy = (
            (uhsv[:, :, 0] >= 12) & (uhsv[:, :, 0] <= 36)
            & (uhsv[:, :, 1] >= 75) & (uhsv[:, :, 2] >= 75)
        ).astype(np.uint8) * 255
        upts = cv2.findNonZero(uy)
        if upts is not None:
            ux, uy0, uw, uh = cv2.boundingRect(upts)
            work = upright[uy0:uy0 + uh, ux:ux + uw]
            whsv = uhsv[uy0:uy0 + uh, ux:ux + uw]
            wy = uy[uy0:uy0 + uh, ux:ux + uw] > 0
        else:
            work, whsv, wy, uw, uh = roi, hsv, (yellow > 0), rw, rh
    else:
        work, whsv, wy, uw, uh = roi, hsv, (yellow > 0), rw, rh

    deskewed_aspect = max(uw, uh) / max(1, min(uw, uh))
    bx, by = max(4, int(uw * 0.10)), max(4, int(uh * 0.10))
    min_rim = min(
        float(wy[:by, :].mean()),
        float(wy[-by:, :].mean()),
        float(wy[:, :bx].mean()),
        float(wy[:, -bx:].mean()),
    )
    valid_palette = (whsv[:, :, 1] < 78) | ((whsv[:, :, 0] >= 10) & (whsv[:, :, 0] <= 38))
    foreign_ratio = float((~valid_palette).mean())
    gray_small = cv2.resize(cv2.cvtColor(work, cv2.COLOR_BGR2GRAY), (240, 360))
    grad = np.abs(cv2.Laplacian(gray_small, cv2.CV_32F))
    flat_cells = sum(
        1 for r in range(4) for c in range(3)
        if float(grad[r * 90:(r + 1) * 90, c * 80:(c + 1) * 80].mean()) < 5.0
        or float(gray_small[r * 90:(r + 1) * 90, c * 80:(c + 1) * 80].std()) < 15.0
    )

    occ_model_hit = max_occ_conf >= OCCLUSION_DET_CONF_THRESHOLD
    occ_visual_hit = (
        (deskewed_aspect < 1.32 or deskewed_aspect > 1.85)
        or (min_rim < 0.10)
        or (foreign_ratio > 0.15)
        or (flat_cells >= 1)
    )
    if occ_model_hit or occ_visual_hit:
        visual_penalty = max(
            foreign_ratio * 2.0,
            flat_cells / 6.0,
            0.55 if (deskewed_aspect < 1.32 or deskewed_aspect > 1.85 or min_rim < 0.10) else 0.0,
        )
        occ_score = round(max(0.04, min(0.55, 1.0 - max(max_occ_conf, visual_penalty))), 3)
        occ_passed = False
    else:
        occ_score = round(max(0.75, min(0.99, 1.0 - max(foreign_ratio, max_occ_conf))), 3)
        occ_passed = True

    return conf, True, framing_score, framing_passed, occ_score, occ_passed


def check_quality(encoded):
    started = time.perf_counter()
    image = cv2.imdecode(np.frombuffer(encoded, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError('Cannot decode quality-check image')

    # Match the standalone BlurDetection2 runner, before web JPEG compression.
    ratio = np.sqrt(2_000_000 / (image.shape[0] * image.shape[1]))
    normalized = cv2.resize(image, (0, 0), fx=ratio, fy=ratio)
    gray = cv2.cvtColor(normalized, cv2.COLOR_BGR2GRAY)
    blur_score = float(np.var(cv2.Laplacian(gray, cv2.CV_64F)))

    # Use CleanVision's actual scoring code without temporary folders/Imagelab pools.
    with Image.open(io.BytesIO(encoded)) as source:
        rgb = ImageOps.exif_transpose(source).convert('RGB')
        dark = BrightnessProperty('dark')
        light = BrightnessProperty('light')
        raw = pd.DataFrame([dark.calculate(rgb)])
        dark_score = float(dark.get_scores(raw, 'dark').iloc[0]['dark_score'])
        light_score = float(light.get_scores(raw, 'light').iloc[0]['light_score'])

    tb_conf, tb_present_passed, tb_framing_score, tb_framing_passed, tb_occ_score, tb_occ_passed = _check_toolbox_integrity(image)

    checks = [
        {'code': 'blurry', 'label': '清晰度', 'score': blur_score,
         'threshold': BLUR_THRESHOLD, 'passed': blur_score >= BLUR_THRESHOLD,
         'suggestion': '画面模糊，请对准工具盒重新对焦，保持相机稳定后重拍。'},
        {'code': 'dark', 'label': '暗图', 'score': dark_score,
         'threshold': DARK_THRESHOLD, 'passed': dark_score >= DARK_THRESHOLD,
         'suggestion': '画面过暗，请增加均匀照明后重拍。'},
        {'code': 'light', 'label': '亮图', 'score': light_score,
         'threshold': LIGHT_THRESHOLD, 'passed': light_score >= LIGHT_THRESHOLD,
         'suggestion': '画面过亮，请降低曝光或避开强光后重拍。'},
        {'code': 'toolbox_present', 'label': '工具箱主体', 'score': tb_conf,
         'threshold': TOOLBOX_CONF_THRESHOLD, 'passed': tb_present_passed,
         'suggestion': '未检测到工具箱主体，请将工具箱完整放入画面后重拍。'},
        {'code': 'toolbox_framing', 'label': '画面居中与完整', 'score': tb_framing_score,
         'threshold': TOOLBOX_FRAMING_THRESHOLD, 'passed': tb_framing_passed,
         'suggestion': '工具箱严重偏离画面或边缘被截断，请将工具箱居中并完整拍入画面后重拍。'},
        {'code': 'toolbox_occlusion', 'label': '工具箱无遮挡', 'score': tb_occ_score,
         'threshold': TOOLBOX_OCCLUSION_THRESHOLD, 'passed': tb_occ_passed,
         'suggestion': '工具箱关键区域疑似被遮挡，请移开遮挡物并露出完整工具盒后重拍。'},
    ]
    # Decide with full precision; format only in the UI.
    issues = [
        {'code': item['code'], 'message': item['suggestion']}
        for item in checks
        if not item['passed']
        and not (item['code'] in {'toolbox_framing', 'toolbox_occlusion'} and not tb_present_passed)
    ]
    return {
        'status': 'retake' if issues else 'pass',
        'algorithm': 'BlurDetection2 + CleanVision 0.3.8 + YOLO11n 2-Class Toolbox Gate',
        'checks': checks,
        'issues': issues,
        'durationMs': round((time.perf_counter() - started) * 1000),
    }


if __name__ == '__main__':
    request = json.load(sys.stdin)
    result = check_quality(bytes.fromhex(request['imageHex']))
    print(json.dumps(result, ensure_ascii=True, allow_nan=False), flush=True)
