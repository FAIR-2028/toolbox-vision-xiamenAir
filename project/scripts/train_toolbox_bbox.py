"""Train an independent YOLO11n model to detect the toolbox outer bounding box."""

from pathlib import Path
import os

from ultralytics import YOLO

ROOT = Path(__file__).resolve().parents[1]


def main():
    base_weights = os.environ.get('TOOLBOX_BASE_WEIGHTS', 'yolo11n.pt')
    device = os.environ.get('YOLO_TRAIN_DEVICE', '0')
    model = YOLO(base_weights)
    results = model.train(
        data=str(ROOT / 'data' / 'toolbox_bbox' / 'dataset.yaml'),
        epochs=80,
        imgsz=640,
        batch=8,
        device=device,
        workers=0,
        seed=42,
        deterministic=True,
        optimizer='AdamW',
        lr0=0.001,
        patience=25,
        project=str(ROOT / 'data' / 'toolbox_bbox' / 'runs'),
        name='toolbox-bbox-yolo11n',
        exist_ok=True,
        degrees=20.0,
        translate=0.2,
        scale=0.5,
        fliplr=0.5,
        mosaic=0.8,
        erasing=0.0,
    )
    best_pt = Path(results.save_dir) / 'weights' / 'best.pt'
    exported = YOLO(str(best_pt)).export(format='onnx', imgsz=640, opset=17, simplify=True)
    print('Trained best weights:', best_pt)
    print('Exported ONNX model:', exported)


if __name__ == '__main__':
    main()
