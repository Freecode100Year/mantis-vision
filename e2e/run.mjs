// End-to-end check in headless Chromium with a fake camera (a still image as
// video). Starts the camera, visits every mode and sub-option, takes a photo,
// records a short video, and saves screenshots for inspection.
//   node e2e/run.mjs <url> <fake-camera.y4m> <out-dir>
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const [url = "http://127.0.0.1:4173/", cam, out = "/tmp/mantis-e2e"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const port = 9361, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("chromium", ["--headless=new", "--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", `--remote-debugging-port=${port}`,
  "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${cam}`,
  `--user-data-dir=${out}/profile`, "about:blank"], { stdio: "ignore" });
let ws, id = 0; const pend = new Map(); const problems = [];
try {
  let wsUrl; for (let i = 0; i < 50 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === "page")?.webSocketDebuggerUrl; } catch {} await sleep(200); }
  ws = new WebSocket(wsUrl); await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result ?? { error: m.error }); pend.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") problems.push("exception: " + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 300));
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") problems.push("console.error: " + m.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 300));
    if (m.method === "Log.entryAdded" && m.params.entry.level === "error") problems.push("log: " + m.params.entry.text.slice(0, 200)); };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (x) => (await send("Runtime.evaluate", { expression: x, returnByValue: true, awaitPromise: true })).result?.value;
  const click = (text) => ev(`(() => { const b = [...document.querySelectorAll("button")].find(b => b.textContent.replace(/\\s+/g, " ").includes(${JSON.stringify(text)}) && !b.disabled); if (b) b.click(); return !!b; })()`);
  const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); if (r.data) writeFileSync(`${out}/${name}.png`, Buffer.from(r.data, "base64")); };
  await send("Page.enable"); await send("Runtime.enable"); await send("Log.enable");
  const desktop = process.env.MOBILE ? { width: 412, height: 915, deviceScaleFactor: 2, mobile: true } : { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
  await send("Emulation.setDeviceMetricsOverride", desktop);
  await send("Page.navigate", { url }); await sleep(2500);
  await shot("00-start");
  console.log("start button:", await click("START"));
  await sleep(4000);
  console.log("status:", await ev(`document.body.innerText.match(/LIVE|FAULT|INIT|STANDBY/)?.[0]`));
  const mobile = !!process.env.MOBILE;
  const mode = (zh) => ev(`(() => { const b = [...document.querySelectorAll('nav[aria-label="视觉模式"] button')].find(b => b.textContent.includes(${JSON.stringify(zh)})); if (b) b.click(); return !!b; })()`);
  const steps = [
    ["A1-false", "多光谱", ["多光谱伪彩"]],
    ["A2-ir", "多光谱", ["红外风格"]],
    ["A3-uv", "多光谱", ["紫外风格"]],
    ["B1-filter0", "偏振", ["偏振片视图", "0°"]],
    ["B2-filter90", "偏振", ["90°"]],
    ["B3-aop", "偏振", ["AoP / DoLP 伪彩"]],
    ["C1-honeycomb", "复眼", ["蜂窝"]],
    ["C2-windows", "复眼", ["多视窗"]],
    ["C3-radial", "复眼", ["径向"]],
    ["D1-hyper", "超视觉", []],
  ];
  for (const [name, m, clicks] of steps) {
    if (!(await mode(m))) problems.push(`mode not found: ${m}`);
    await sleep(300);
    if (clicks.length) {
      if (mobile) { await click("调节"); await sleep(400); }
      for (const c of clicks) if (!(await click(c))) problems.push(`button not found: ${c}`);
      if (mobile) { await click("完成"); await sleep(300); }
    }
    await sleep(1500);
    await shot(name);
  }
  if (mobile) { await click("调节"); await sleep(500); await shot("S1-console-sheet"); await click("完成"); await click("数据"); await sleep(1200); await shot("S2-data-sheet"); await click("完成"); }
  console.log("fps/scale:", await ev(`[...document.querySelectorAll("span")].map(s => s.textContent).filter(t => /FPS/.test(t)).join(" ")`));
  console.log("stats panel:", await ev(`/平均亮度/.test(document.body.innerText) ? "present" : "missing"`));
  // compare split
  const compare = async () => { if (mobile) await click("调节"); await sleep(300); await click("分屏对比"); if (mobile) await click("完成"); };
  await compare(); await sleep(1200); await shot("E1-compare"); await compare();
  // photo
  await mode("复眼"); await sleep(800);
  const shutter = `(() => { const b = document.querySelector('button[aria-label="拍照"]'); b && b.click(); return !!b; })()`;
  console.log("photo shutter:", await ev(shutter));
  for (let i = 0; i < 40 && !(await ev(`!!document.querySelector('[role=dialog]')`)); i++) await sleep(250);
  console.log("review:", await ev(`document.querySelector('[role=dialog]') ? "open" : "none"`));
  await shot("F1-review-effect");
  await click("并排比较");
  for (let i = 0; i < 40 && !(await ev(`(() => { const i = document.querySelector('[role=dialog] img'); return !!(i && i.naturalWidth > 2000); })()`)); i++) await sleep(250);
  await shot("F2-review-compare");
  console.log("photo size:", await ev(`(() => { const i = document.querySelector('[role=dialog] img'); return i ? i.naturalWidth + "x" + i.naturalHeight : "none"; })()`));
  await click("CLOSE"); await sleep(500);
  // video
  if (!(await click("VIDEO"))) await click("视频"); await sleep(300);
  await ev(`document.querySelector('button[aria-label="开始录像"]').click()`); await sleep(2600);
  await shot("G1-recording");
  await ev(`document.querySelector('button[aria-label="停止录像"]').click()`); await sleep(2500);
  console.log("video:", await ev(`(() => { const v = document.querySelector('[role=dialog] video'); const b = [...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent.includes('保存视频')); return v ? (b ? b.textContent : "no save button") : "none"; })()`));
  await shot("G2-video-review");
} finally {
  console.log(problems.length ? "PROBLEMS:\n  " + problems.join("\n  ") : "no console errors");
  chrome.kill();
  process.exit(problems.length ? 1 : 0);
}
