import type { Metadata } from 'next';
import Script from 'next/script';
import { Bell, BookOpen, ClipboardList, Monitor, Radio, ScanLine } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import './workbench.css';

export const metadata: Metadata = { title: 'Toolbox Vision · 机务工具视觉检测工作台' };

export default function InspectionPage() {
  return (
    <>
      <header className="app-bar">
        <div className="brand">
          <div className="brand-mark">T</div>
          <div>
            <div className="brand-title">Toolbox Vision · 机务工具视觉检测工作台</div>

          </div>
        </div>
        <div className="top-meta">
          <span className="top-chip"><i id="serviceDot" className="state-dot"></i><span id="topServiceState">检测服务连接中…</span></span>
          <span id="topDeviceChip" className="top-chip">设备：检测中</span>
          <span id="topModelChip" className="top-chip">模型：YOLO11n</span>
          <span id="topInspectorChip" className="top-chip">人员：值班机务员</span>
          <span id="topClock" className="top-chip">--:--:--</span>
        </div>
      </header>

      <div className="app-shell">
        <aside aria-label="功能菜单" className="sidebar">

          <button data-view="inspect" aria-current="page" className="nav-item active"><span className="nav-left"><ScanLine aria-hidden="true" size={16} /><span>现场检测</span></span></button>
          <button data-view="alerts" className="nav-item"><span className="nav-left"><Bell aria-hidden="true" size={16} /><span>告警中心</span></span><span id="navAlertBadge" className="nav-badge">0</span></button>
          <button data-view="history" className="nav-item"><span className="nav-left"><ClipboardList aria-hidden="true" size={16} /><span>检测历史</span></span></button>
          <button data-view="rfid" className="nav-item"><span className="nav-left"><Radio aria-hidden="true" size={16} /><span>RFID 模拟</span></span></button>
          <button data-view="system" className="nav-item"><span className="nav-left"><Monitor aria-hidden="true" size={16} /><span>系统状态</span></span></button>
          <button data-view="guide" className="nav-item"><span className="nav-left"><BookOpen aria-hidden="true" size={16} /><span>使用说明</span></span></button>


        </aside>

        <main className="main-content">
          <section id="view-inspect" className="view-pane active">
            <div className="page-head">
              <div>
                <h1>现场工具检测工作台</h1>
              </div>
              <div style={{"display": "flex", "gap": "8px", "alignItems": "center"}}>
                <span id="currentCheckIdBadge" className="badge ready">待创建检测</span>
                <Button id="newTaskBtn" variant="outline" size="sm">新建检测任务</Button>
              </div>
            </div>

            <div className="workbench-grid">
              <div className="col-stack">
                <Card>
                  <div className="card-head">
                    <div><div className="card-title">人员与检测任务</div><div className="card-sub">每次检测自动生成编号与时间戳</div></div>
                  </div>
                  <div className="card-body">
                    <div className="field-row">
                      <div className="field">
                        <label htmlFor="inspectorName">检测人员</label>
                        <Input id="inspectorName" placeholder="输入姓名" defaultValue="张工" />
                      </div>
                      <div className="field">
                        <label htmlFor="inspectorId">工号</label>
                        <Input id="inspectorId" placeholder="工号" defaultValue="MF-1024" />
                      </div>
                    </div>
                    <div className="field-row">
                      <div className="field">
                        <label htmlFor="inspectorShift">班次</label>
                        <select id="inspectorShift" className="select">
                          <option value="白班">白班</option>
                          <option value="晚班">晚班</option>
                          <option value="夜班">夜班</option>
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="taskCode">任务编号</label>
                        <Input id="taskCode" placeholder="自动生成" />
                      </div>
                    </div>
                  </div>
                </Card>

                <Card>
                  <div className="card-head">
                    <div><div className="card-title">图像质量检查</div></div>
                    <span id="qualityBadge" className="badge ready">待检查</span>
                  </div>
                  <div className="card-body">
                    <div id="qualityDetailBox" style={{"fontSize": "12px", "color": "var(--muted)", "lineHeight": "1.6", "background": "var(--bg-soft)", "padding": "10px", "borderRadius": "9px", "border": "1px solid var(--line)"}}>
                      上传图片后将先执行质量检查（清晰度、亮度、曝光、完整度、遮挡、主体偏离）。
                    </div>
                  </div>
                </Card>

              </div>
              <Card>
                <div className="card-head">
                  <div>
                    <div className="card-title">检测画布与流程进度</div>
                    <div id="canvasSub" className="card-sub">尚未选择图片 · 点击红框可联动高亮右侧对应告警</div>
                  </div>
                  <span id="canvasStatusBadge" className="badge ready">等待上传</span>
                </div>

                <div id="workflowStepper" className="stepper">
                  <div data-step="1" className="step-item"><b>1</b><span>上传完成</span></div>
                  <div data-step="2" className="step-item"><b>2</b><span>质量检查</span></div>
                  <div data-step="3" className="step-item"><b>3</b><span>YOLO检测</span></div>
                  <div data-step="4" className="step-item"><b>4</b><span>结果确认</span></div>
                </div>

                <div className="upload-bar">
                  <div id="uploadZone" className="upload-drop">
                    <div style={{"minWidth": "0", "flex": "1"}}>
                      <div style={{"fontWeight": "800", "fontSize": "12.5px", "whiteSpace": "nowrap", "overflow": "hidden", "textOverflow": "ellipsis"}} id="fileNameLabel">拖入或点击上传照片（≤ 7 MB）</div>
                      <div style={{"fontSize": "11px", "color": "var(--muted)", "marginTop": "2px"}} id="fileDimLabel">支持 JPG / PNG / WEBP，建议工具箱完整入镜</div>
                    </div>
                    <input id="fileInput" type="file" accept="image/jpeg,image/png,image/webp" hidden />
                  </div>
                  <div className="upload-actions">
                    <Button style={{"minHeight": "38px", "padding": "0 14px"}} id="uploadBtn" variant="primary" size="sm">选择照片</Button>
                    <Button style={{"minHeight": "38px", "padding": "0 12px"}} id="retryBtn" disabled variant="outline" size="sm">重新检测</Button>
                  </div>
                </div>
                <div id="uploadProgress" className="progress-bar"><div className="progress-fill"></div></div>

                <div id="retakeBanner" className="retake-banner">
                  <h3>图像质量未通过检查，建议重拍</h3>
                  <div id="retakeReasonText" style={{"fontSize": "12px"}}></div>
                  <ul id="retakeSuggestions"></ul>
                  <div style={{"display": "flex", "gap": "8px", "flexWrap": "wrap"}}>
                    <Button id="reuploadBtn" variant="danger" size="sm">重新上传图片</Button>
                  </div>
                </div>

                <div className="canvas-area">
                  <div id="photoWrap" className="photo-wrap">
                    <img id="mainImage" alt="待检测的工具盒图片" style={{"display": "none"}} />
                    <div id="overlay" className="overlay"></div>
                    <Button id="openPhotoPreview" className="photo-zoom" variant="outline" size="sm" aria-haspopup="dialog" hidden>放大查看</Button>
                    <div id="emptyState" className="empty-canvas">
                      <strong>请上传工具盒照片</strong>
                      <span>系统将依次执行：图像质量检查 → YOLO 空槽检测 → 汇总 RFID 模拟告警</span>
                    </div>
                  </div>
                </div>

                <div style={{"borderTop": "1px solid var(--line)", "borderBottom": "0", "fontSize": "12px", "color": "var(--muted)"}} className="card-head">
                  <span id="timingFooter">耗时：—</span>
                  <span id="providerFooter">推理引擎：ONNX Runtime</span>
                </div>
              </Card>
              <div className="col-stack col-right">
                <Card>
                  <div className="card-head">
                    <div><div className="card-title">综合告警与人工确认</div><div className="card-sub">视觉空槽 + RFID 大工具联动</div></div>
                    <span id="overallBadge" className="badge ready">待检测</span>
                  </div>
                  <div className="card-body">
                    <div id="summaryBox" className="summary-box">
                      <div style={{"fontSize": "11px", "fontWeight": "800", "color": "var(--muted)"}} id="summaryLabel">READY · 等待检测</div>
                      <div id="summaryNum" className="summary-num">—</div>
                      <div style={{"fontSize": "12px", "color": "var(--muted)", "marginTop": "4px"}} id="summaryDesc">上传图片后将在此汇总小工具视觉空槽告警与大工具 RFID 状态。</div>
                    </div>

                    <div style={{"display": "flex", "justifyContent": "space-between", "alignItems": "center", "marginBottom": "8px"}}>
                      <strong style={{"fontSize": "13px"}}>告警列表 (<span id="alertCountText">0</span>)</strong>
                      <Button id="confirmAllBtn" disabled variant="ok" size="sm">一键确认全部</Button>
                    </div>
                    <div style={{"marginBottom": "10px"}} className="field">
                      <Input id="confirmNoteInput" placeholder="处理备注（可选，如：借出未还 / 误报）" />
                    </div>
                    <div id="workbenchAlertList" className="alert-list">
                      <div style={{"padding": "18px", "textAlign": "center", "color": "var(--muted)", "background": "var(--bg-soft)", "borderRadius": "10px", "fontSize": "12px"}}>
                        暂无告警记录
                      </div>
                    </div>
                  </div>
                </Card>

                <Card>
                  <div className="card-head">
                    <div><div className="card-title">RFID 大工具实时状态（模拟）</div><div id="rfidMiniLabel" className="card-sub">加载中…</div></div>
                    <Button data-jump="rfid" variant="outline" size="sm">切换场景</Button>
                  </div>
                  <div id="rfidMiniList" style={{"fontSize": "12px", "color": "var(--muted)"}} className="card-body">
                    正在读取模拟 RFID 状态…
                  </div>
                </Card>
              </div>
            </div>
          </section>
          <section id="view-alerts" className="view-pane">
            <div className="page-head">
              <div>
                <h1>告警中心</h1>
                <p>汇总所有检测任务中的视觉空槽告警与 RFID 模拟告警，支持集中确认与误报标记</p>
              </div>
              <div style={{"display": "flex", "gap": "8px"}}>
                <select id="alertFilterStatus" style={{"width": "140px"}} className="select">
                  <option value="all">全部状态</option>
                  <option value="pending">仅看待确认</option>
                  <option value="confirmed">已确认</option>
                  <option value="false_positive">已标误报</option>
                </select>
                <Button id="refreshAlertsBtn" variant="outline">刷新告警</Button>
              </div>
            </div>
            <Card>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>检测编号</th>
                      <th>来源</th>
                      <th>告警内容 / 工具</th>
                      <th>级别</th>
                      <th>检测人员</th>
                      <th>时间</th>
                      <th>状态 / 处理人</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody id="alertCenterBody">
                    <tr><td colSpan={8} style={{"textAlign": "center", "color": "var(--muted)", "padding": "24px"}}>暂无告警数据</td></tr>
                  </tbody>
                </table>
              </div>
            </Card>
          </section>
          <section id="view-history" className="view-pane">
            <div className="page-head">
              <div>
                <h1>检测历史记录</h1>
                <p>支持按人员、状态、关键字查询历史检测记录，并点击回看图像质量、YOLO 检测框与确认信息</p>
              </div>
              <div style={{"display": "flex", "gap": "8px", "flexWrap": "wrap"}}>
                <Input id="historySearch" placeholder="搜索编号/人员/工具箱…" style={{"width": "200px"}} />
                <select id="historyStatusFilter" style={{"width": "150px"}} className="select">
                  <option value="all">全部结果</option>
                  <option value="alert_pending">有待确认告警</option>
                  <option value="confirmed">已人工确认</option>
                  <option value="normal">全部正常</option>
                  <option value="needs_retake">质量待重拍</option>
                </select>
                <Button id="refreshHistoryBtn" variant="primary">查询</Button>
              </div>
            </div>

            <div className="history-grid">
              <Card>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>检测编号</th>
                        <th>时间</th>
                        <th>人员 / 工具箱</th>
                        <th>质量</th>
                        <th>空槽 / RFID</th>
                        <th>状态</th>
                      </tr>
                    </thead>
                    <tbody id="historyTableBody">
                      <tr><td colSpan={6} style={{"textAlign": "center", "color": "var(--muted)", "padding": "24px"}}>暂无历史记录，请先在“现场检测”上传图片</td></tr>
                    </tbody>
                  </table>
                </div>
              </Card>

              <Card id="historyDetailCard">
                <div className="card-head">
                  <div><div className="card-title">记录详情回看</div><div className="card-sub">点击左侧列表查看完整快照</div></div>
                </div>
                <div id="historyDetailBody" style={{"color": "var(--muted)", "fontSize": "13px"}} className="card-body">
                  请选择一条历史检测记录。
                </div>
              </Card>
            </div>
          </section>
          <section id="view-rfid" className="view-pane">
            <div className="page-head">
              <div>
                <h1>RFID 大工具模拟控制台</h1>
                <p>切换大工具在位、离位与读取异常场景，实时联动现场检测工作台告警列表</p>
              </div>
              <Button id="refreshRfidBtn" variant="outline">同步状态</Button>
            </div>

            <div className="grid-2">
              <Card>
                <div className="card-head">
                  <div><div className="card-title">预设演示场景切换</div><div className="card-sub">覆盖在位、离位、读取异常与多状态变化</div></div>
                </div>
                <div id="rfidScenarioButtons" style={{"display": "flex", "flexDirection": "column", "gap": "10px"}} className="card-body"></div>
              </Card>

              <Card>
                <div className="card-head">
                  <div><div className="card-title">大工具标签实时列表</div><div id="rfidReaderInfo" className="card-sub">读写器：—</div></div>
                  <span id="rfidReaderBadge" className="badge ok">在线</span>
                </div>
                <div id="rfidFullTagList" className="card-body"></div>
              </Card>
            </div>
          </section>
          <section id="view-system" className="view-pane">
            <div className="page-head">
              <div>
                <h1>系统与 Jetson Xavier NX 运行状态</h1>
                <p>实时展示运行环境、模型版本、ONNX / TensorRT 推理后端与单次检测耗时</p>
              </div>
              <Button id="refreshSystemBtn" variant="primary">刷新设备状态</Button>
            </div>
            <div id="systemKpiGrid" className="grid-3"></div>
            <Card style={{"marginTop": "16px"}}>
              <div className="card-head"><div className="card-title">运行环境与部署参数详情</div></div>
              <div id="systemDetailBody" style={{"fontSize": "13px", "lineHeight": "1.8"}} className="card-body"></div>
            </Card>
          </section>
          <section id="view-guide" className="view-pane">
            <div className="page-head">
              <div>
                <h1>机务工具视觉检测使用说明</h1>
                <p>现场演示操作指引、图像质量接口说明与 Jetson Xavier NX 部署摘要</p>
              </div>
            </div>
            <div className="grid-2">
              <Card>
                <div className="card-head"><div className="card-title">现场演示标准流程</div></div>
                <div style={{"fontSize": "13px", "lineHeight": "1.8"}} className="card-body">
                  <ol style={{"margin": "0", "paddingLeft": "18px"}}>
                    <li><strong>人员与任务登记</strong>：在“现场检测”左栏填写机务员姓名、工号与班次，选择工具箱类型。</li>
                    <li><strong>图像上传与质量检查</strong>：上传照片，系统先调用质量检查门禁，合格后进入 YOLO11n 检测；不合格时展示具体原因与重拍建议。</li>
                    <li><strong>视觉 + RFID 综合告警</strong>：中栏叠加红色空槽框，右栏汇总视觉空槽告警与“RFID 模拟”中的大工具离位/异常告警。</li>
                    <li><strong>联动确认与归档</strong>：点击画布红框可同步高亮右侧告警卡片；完成“确认缺漏”或“标记误报”后自动记录处理人与时间戳。</li>
                    <li><strong>历史回看</strong>：在“检测历史”按时间/人员/状态查询，点击即可回看完整检测快照。</li>
                  </ol>
                </div>
              </Card>
              <Card>
                <div className="card-head"><div className="card-title">第三部分质量检查 &amp; Jetson NX 接入说明</div></div>
                <div style={{"fontSize": "13px", "lineHeight": "1.8"}} className="card-body">
                  <p style={{"marginTop": "0"}}><strong>图像质量检查接口预留（第三部分）</strong>：</p>
                  <p>后端 <code>lib/quality-hook.ts</code> 已预留标准调用入口。将同门编写的 <code>scripts/quality_check.py</code> 放入 <code>project/scripts/</code>（标准输入接收 <code>&#123;"imageHex": "..."&#125;</code>，标准输出返回 <code>&#123;"status": "passed"|"needs_retake", "score": 0-100, "issues": [...], "suggestions": [...]&#125;</code>），系统即可自动切换为真实质量算法。</p>
                  <p><strong>Jetson Xavier NX 部署</strong>：</p>
                  <p style={{"marginBottom": "0"}}>推理脚本 <code>scripts/yolo_worker.py</code> 已支持 <code>TensorRTExecutionProvider</code>、<code>CUDAExecutionProvider</code> 与 <code>CPUExecutionProvider</code>。在 NX 上可直接运行 <code>deployment/start-jetson.sh</code> 启动服务。</p>
                </div>
              </Card>
            </div>
          </section>
        </main>
      </div>

      <div id="toast" className="toast"></div>
      <dialog id="photoPreviewDialog" className="photo-preview-dialog" aria-labelledby="photoPreviewTitle">
        <div className="photo-preview-head">
          <h2 id="photoPreviewTitle">检测图片</h2>
          <form method="dialog"><Button variant="outline" size="sm" type="submit">关闭预览</Button></form>
        </div>
        <div className="photo-preview-stage">
          <div className="photo-preview-frame">
            <img id="photoPreviewImage" alt="放大的工具盒检测图片" />
            <div id="photoPreviewOverlay" className="overlay" aria-hidden="true"></div>
          </div>
        </div>
      </dialog>
      <Script src="/inspection-workbench.js" strategy="afterInteractive" />
    </>
  );
}
