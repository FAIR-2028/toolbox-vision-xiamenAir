import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

export type QualityCheckStatus = 'passed' | 'needs_retake';

export type RawQualityCheckItem = {
  code: string;
  label: string;
  score: number;
  threshold: number;
  passed: boolean;
  suggestion: string;
};

export type RawQualityPayload = {
  status: 'pass' | 'retake';
  algorithm: string;
  checks: RawQualityCheckItem[];
  issues: { code: string; message: string }[];
  durationMs: number;
};

export type QualityCheckResult = {
  status: QualityCheckStatus;
  score: number;
  issues: string[];
  suggestions: string[];
  source: 'algorithm' | 'stub' | 'demo_preset';
  algorithm?: string;
  durationMs?: number;
  checks?: RawQualityCheckItem[];
  raw?: RawQualityPayload;
};

const DEMO_QUALITY_PRESETS: Record<string, QualityCheckResult> = {
  blur: {
    status: 'needs_retake',
    score: 42,
    issues: ['清晰度偏低', '疑似手持运动模糊'],
    suggestions: ['请稳固手持设备或使用支架拍摄', '对准工具盒内托重新对焦后上传'],
    source: 'demo_preset',
  },
  low_light: {
    status: 'needs_retake',
    score: 48,
    issues: ['画面亮度偏低', '暗部槽位细节不足'],
    suggestions: ['请开启工具间补光灯或提高环境照明', '避免机身遮挡光源'],
    source: 'demo_preset',
  },
  overexposed: {
    status: 'needs_retake',
    score: 51,
    issues: ['局部过曝反光'],
    suggestions: ['请调整拍摄角度避开金属工具强反光', '关闭直射闪光灯后重拍'],
    source: 'demo_preset',
  },
  incomplete: {
    status: 'needs_retake',
    score: 36,
    issues: ['工具箱区域缺失', '工具箱主体偏离画面'],
    suggestions: ['请退后半步保持工具箱四边完整入镜', '将工具箱居中放置于取景框内'],
    source: 'demo_preset',
  },
  occluded: {
    status: 'needs_retake',
    score: 45,
    issues: ['关键区域遮挡'],
    suggestions: ['请移开盒盖、手臂或杂物遮挡', '确保所有工具槽位清晰可见后重拍'],
    source: 'demo_preset',
  },
};

function projectRoot() {
  const cwd = process.cwd();
  return process.env.YOLO_PROJECT_ROOT || (/[\\/]\.next[\\/]standalone$/i.test(cwd) ? cwd.replace(/[\\/]\.next[\\/]standalone$/i, '') : cwd);
}

function normalizeAlgorithmPayload(raw: RawQualityPayload): QualityCheckResult {
  const checks = Array.isArray(raw.checks) ? raw.checks : [];
  const rawIssues = Array.isArray(raw.issues) ? raw.issues : [];
  const passedCount = checks.filter((c) => c.passed).length;
  const totalCount = checks.length || 6;
  const passedAll = raw.status === 'pass' && rawIssues.length === 0;
  const score = passedAll
    ? 95
    : Math.max(25, Math.round((passedCount / totalCount) * 78));

  const issueLabels = checks
    .filter((c) => !c.passed)
    .map((c) => c.label);

  const suggestions = rawIssues.length
    ? rawIssues.map((i) => i.message)
    : ['6 项图像质量指标全部通过（清晰度、亮度、过曝、主体、居中、遮挡）'];

  return {
    status: passedAll ? 'passed' : 'needs_retake',
    score,
    issues: issueLabels,
    suggestions,
    source: 'algorithm',
    algorithm: raw.algorithm,
    durationMs: raw.durationMs,
    checks,
    raw,
  };
}

function runPythonQualityScript(scriptPath: string, image: Buffer, timeoutMs = 30000): Promise<QualityCheckResult> {
  return new Promise((resolve, reject) => {
    const root = projectRoot();
    const python = process.env.YOLO_PYTHON || path.join(root, process.platform === 'win32' ? '.venv-yolo/Scripts/python.exe' : '.venv-yolo/bin/python');
    const child = spawn(/*turbopackIgnore: true*/ python, [scriptPath], { cwd: root, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('QUALITY_CHECK_TIMEOUT'));
    }, timeoutMs);
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.stdin.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(`QUALITY_CHECK_FAILED: ${stderr.slice(-500) || `exit ${code}`}`));
      try {
        const parsed = JSON.parse(stdout.trim()) as RawQualityPayload;
        resolve(normalizeAlgorithmPayload(parsed));
      } catch {
        reject(new Error('QUALITY_CHECK_INVALID_JSON'));
      }
    });
    child.stdin.end(JSON.stringify({ imageHex: image.toString('hex') }));
  });
}

/**
 * Invokes Part 3 image quality gate (`scripts/image_quality.py` by default).
 */
export async function runQualityCheckHook(
  image: Buffer,
  options?: { preset?: string | null; skipHook?: boolean },
): Promise<QualityCheckResult> {
  if (options?.preset && DEMO_QUALITY_PRESETS[options.preset]) {
    const presetResult = DEMO_QUALITY_PRESETS[options.preset];
    return {
      ...presetResult,
      raw: {
        status: 'retake',
        algorithm: 'Demo Quality Preset',
        checks: [],
        issues: presetResult.suggestions.map((message, idx) => ({
          code: options.preset || `preset_${idx}`,
          message,
        })),
        durationMs: 0,
      },
    };
  }

  if (!options?.skipHook) {
    const root = projectRoot();
    const candidates = [
      process.env.QUALITY_CHECK_SCRIPT,
      path.join(root, 'scripts', 'image_quality.py'),
      path.join(root, 'scripts', 'quality_check.py'),
    ].filter((p): p is string => Boolean(p));

    for (const scriptPath of candidates) {
      if (existsSync(/*turbopackIgnore: true*/ scriptPath)) {
        return await runPythonQualityScript(scriptPath, image);
      }
    }
  }

  return {
    status: 'passed',
    score: 94,
    issues: [],
    suggestions: ['未检测到质量脚本，默认放行。'],
    source: 'stub',
  };
}
