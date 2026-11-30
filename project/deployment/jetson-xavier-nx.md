# Jetson Xavier NX 部署指南

本指南用于在现有 **NVIDIA Jetson Xavier NX**（JetPack / L4T Linux ARM64）环境中部署本系统的网页服务、ONNX/TensorRT 推理适配器与模型权重。

## 1. 环境准备

1. **Node.js 20/22 (ARM64)**：确认 `node -v` 与 `npm -v` 可用。
2. **Python 环境与 ONNX Runtime GPU**：
   - 使用 JetPack 对应版本的 `onnxruntime-gpu`（ARM64 wheel）以及 `opencv-python`、`numpy`。
   - 建议创建 `.venv-yolo` 虚拟环境，或通过 `YOLO_PYTHON` 指定系统 Python 路径。
3. **可选：导出 TensorRT 引擎（如需纯 TensorRT 加速）**：
   ```bash
   /usr/src/tensorrt/bin/trtexec \
     --onnx=models/empty-slot-yolo11n.onnx \
     --saveEngine=models/empty-slot-yolo11n.engine \
     --fp16
   ```
   也可以直接使用 `scripts/yolo_worker.py` 内置的 ONNX Runtime `CUDAExecutionProvider` 或 `TensorRTExecutionProvider`（设置 `YOLO_BACKEND=tensorrt` 或 `YOLO_ENABLE_TRT=1`）。

## 2. 构建与启动

在 `project/` 目录执行：

```bash
npm ci
npm run build
chmod +x deployment/start-jetson.sh
./deployment/start-jetson.sh
```

服务默认监听 `3002` 端口，打开 `http://<Jetson-IP>:3002/inspection.html`。

## 3. 端到端验证清单

1. 访问 `/api/system` 与 `/api/health`，确认页面顶部和“系统状态”菜单显示 `Jetson Xavier NX`、模型版本与执行后端（`CUDAExecutionProvider` / `TensorRTExecutionProvider` / `CPUExecutionProvider`）。
2. 在“现场检测”工作台登记人员信息并上传固定测试图片，确认完成“质量检查 → YOLO 检测 → 告警列表 → 人工确认 → 历史查询”全链路。
3. 记录“系统状态”页展示的单次推理耗时（ms）与服务运行状态。
