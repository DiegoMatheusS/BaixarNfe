// Estilos do painel (injetados dentro do Shadow DOM para não conflitar com o portal).
window.__NFSE_LOTE_CSS__ = `
:host { all: initial; }
* { box-sizing: border-box; font-family: Inter, "Segoe UI", Roboto, system-ui, -apple-system, sans-serif; }
svg { width: 18px; height: 18px; flex: none; }
button { font: inherit; cursor: pointer; }
[hidden] { display: none !important; }

.fab {
  position: fixed; right: 24px; bottom: 24px; z-index: 2147483646;
  display: flex; align-items: center; gap: 10px;
  padding: 14px 20px; border: 0; border-radius: 999px;
  background: linear-gradient(135deg, #0f766e, #0d9488); color: #fff;
  font-size: 15px; font-weight: 600; letter-spacing: .2px;
  box-shadow: 0 10px 30px rgba(13, 148, 136, .35), 0 2px 6px rgba(0,0,0,.15);
  transition: transform .15s ease, box-shadow .15s ease;
}
.fab:hover { transform: translateY(-2px); box-shadow: 0 14px 34px rgba(13, 148, 136, .45), 0 2px 6px rgba(0,0,0,.15); }
.fab svg { width: 20px; height: 20px; }

.overlay { position: fixed; inset: 0; background: rgba(15, 23, 42, .35); z-index: 2147483646; backdrop-filter: blur(1px); }

.panel {
  position: fixed; top: 0; right: 0; height: 100vh; width: 440px; max-width: 100vw;
  z-index: 2147483647; background: #fff; color: #0f172a;
  display: flex; flex-direction: column;
  box-shadow: -20px 0 50px rgba(15, 23, 42, .25);
  transform: translateX(100%); transition: transform .22s ease;
  font-size: 14px; line-height: 1.45;
}
.panel.open { transform: translateX(0); }

header { display: flex; align-items: center; justify-content: space-between; padding: 18px 20px; border-bottom: 1px solid #e2e8f0; background: #0f172a; color: #fff; }
.brand { display: flex; align-items: center; gap: 12px; }
.brand strong { display: block; font-size: 16px; }
.brand small { color: #94a3b8; font-size: 12px; }
.logo { width: 38px; height: 38px; border-radius: 10px; display: grid; place-items: center; background: linear-gradient(135deg, #14b8a6, #0f766e); }
.logo svg { width: 20px; height: 20px; color: #fff; }
.icon-btn { background: transparent; border: 0; color: #cbd5e1; padding: 6px; border-radius: 8px; display: grid; place-items: center; }
.icon-btn:hover { background: rgba(255,255,255,.1); color: #fff; }

.body { flex: 1; overflow-y: auto; padding: 20px; display: flex; flex-direction: column; gap: 18px; }

.stepper { list-style: none; margin: 0; padding: 0; display: flex; gap: 6px; }
.stepper li { flex: 1; display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; color: #94a3b8; padding: 8px 10px; border-radius: 10px; background: #f8fafc; }
.stepper li span { width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: #e2e8f0; color: #64748b; font-size: 12px; }
.stepper li span svg { width: 12px; height: 12px; }
.stepper li.active { color: #0f766e; background: #f0fdfa; }
.stepper li.active span { background: #0f766e; color: #fff; }
.stepper li.done { color: #0f172a; }
.stepper li.done span { background: #14b8a6; color: #fff; }

section { display: flex; flex-direction: column; gap: 10px; }
.lbl { font-size: 13px; font-weight: 700; color: #334155; text-transform: uppercase; letter-spacing: .5px; }
.hint { margin: 0; font-size: 12px; color: #64748b; }
.muted { color: #64748b; margin: 0; }
.center { text-align: center; }

.seg { display: flex; background: #f1f5f9; border-radius: 12px; padding: 4px; }
.seg button { flex: 1; border: 0; background: transparent; padding: 10px; border-radius: 9px; font-weight: 600; color: #475569; }
.seg button.on { background: #fff; color: #0f766e; box-shadow: 0 1px 3px rgba(0,0,0,.1); }

.chips { display: flex; flex-wrap: wrap; gap: 8px; }
.chip { border: 1px solid #e2e8f0; background: #fff; color: #334155; padding: 7px 12px; border-radius: 999px; font-size: 13px; font-weight: 500; }
.chip:hover { border-color: #99f6e4; }
.chip.on { background: #0f766e; border-color: #0f766e; color: #fff; }

.dates { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.dates div { display: flex; flex-direction: column; gap: 4px; }
.dates span { font-size: 12px; color: #64748b; font-weight: 600; }
.dates input { padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font: inherit; color: #0f172a; background: #fff; }
.dates input:focus { outline: 2px solid #5eead4; border-color: #14b8a6; }

.check { display: flex; gap: 12px; align-items: flex-start; padding: 12px; border: 1px solid #e2e8f0; border-radius: 12px; cursor: pointer; }
.check:hover { border-color: #99f6e4; background: #f8fffe; }
.check input { position: absolute; opacity: 0; pointer-events: none; }
.check .box { width: 20px; height: 20px; border-radius: 6px; border: 2px solid #cbd5e1; display: grid; place-items: center; color: transparent; margin-top: 1px; }
.check .box svg { width: 13px; height: 13px; }
.check input:checked + .box { background: #0f766e; border-color: #0f766e; color: #fff; }
.check b { display: block; font-size: 14px; }
.check small { color: #64748b; font-size: 12px; }

.alert { display: flex; gap: 10px; align-items: flex-start; padding: 12px; border-radius: 12px; background: #fffbeb; border: 1px solid #fde68a; color: #92400e; font-size: 13px; text-align: left; }

footer { margin-top: auto; display: flex; gap: 10px; padding-top: 4px; position: sticky; bottom: -20px; background: #fff; padding-bottom: 20px; }
footer.two .btn { flex: 1; }
footer:not(.two) .btn { width: 100%; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 13px 18px; border-radius: 12px; font-weight: 600; font-size: 15px; border: 1px solid transparent; }
.btn.primary { background: #0f766e; color: #fff; }
.btn.primary:hover { background: #115e59; }
.btn.primary:disabled { background: #94a3b8; cursor: not-allowed; }
.btn.ghost { background: #fff; color: #334155; border-color: #cbd5e1; }
.btn.ghost:hover { background: #f8fafc; }

.summary { display: grid; grid-template-columns: 1fr 1.4fr; gap: 10px; }
.summary div { padding: 14px; border-radius: 14px; background: #f0fdfa; border: 1px solid #ccfbf1; }
.summary small { display: block; color: #0f766e; font-weight: 600; font-size: 12px; }
.summary strong { font-size: 22px; color: #0f172a; }

.table-wrap { border: 1px solid #e2e8f0; border-radius: 12px; overflow: auto; max-height: 46vh; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th { position: sticky; top: 0; background: #f8fafc; text-align: left; padding: 10px; font-size: 11px; text-transform: uppercase; letter-spacing: .4px; color: #64748b; border-bottom: 1px solid #e2e8f0; }
td { padding: 9px 10px; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
tr:last-child td { border-bottom: 0; }
td small { color: #94a3b8; font-size: 11px; }
.nome { max-width: 190px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 500; }
.r { text-align: right; }
.nowrap { white-space: nowrap; }
input[type=checkbox] { accent-color: #0f766e; width: 15px; height: 15px; }

.empty, .progress-card { text-align: center; padding: 30px 10px; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.empty h3, .progress-card h3 { margin: 6px 0 0; font-size: 18px; }
.empty p { margin: 0; color: #475569; }
.empty-icon { width: 60px; height: 60px; border-radius: 50%; display: grid; place-items: center; background: #f1f5f9; color: #64748b; }
.empty-icon svg { width: 28px; height: 28px; }
.empty-icon.ok { background: #dcfce7; color: #16a34a; }
.empty-icon.warn { background: #fef3c7; color: #d97706; }

.spinner { width: 46px; height: 46px; border-radius: 50%; border: 4px solid #ccfbf1; border-top-color: #0f766e; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.bar { width: 100%; height: 10px; background: #f1f5f9; border-radius: 999px; overflow: hidden; margin-top: 8px; }
.bar div { height: 100%; background: linear-gradient(90deg, #14b8a6, #0f766e); border-radius: 999px; transition: width .25s ease; }
.pct { font-weight: 700; color: #0f766e; }

.formatos { gap: 8px; }
.fmt-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.fmt { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 12px 6px; border: 2px solid #e2e8f0; border-radius: 12px; background: #fff; color: #334155; text-align: center; }
.fmt:hover { border-color: #99f6e4; }
.fmt b { font-size: 14px; }
.fmt small { font-size: 11px; color: #64748b; line-height: 1.3; }
.fmt-ico { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; background: #f1f5f9; color: #475569; }
.fmt.on { border-color: #0f766e; background: #f0fdfa; color: #0f172a; }
.fmt.on .fmt-ico { background: #0f766e; color: #fff; }
.check.mini { padding: 8px 12px; }
.table-wrap { max-height: 32vh; overflow-x: hidden; overflow-y: auto; }

.passos { margin: 0; padding: 14px 14px 14px 32px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; display: grid; gap: 6px; color: #334155; font-size: 13px; }
footer.col { flex-direction: column; }
footer.col .btn { width: 100%; }
.btn.link { background: transparent; color: #64748b; font-size: 13px; padding: 6px; text-decoration: underline; }
.motivos { margin: 6px 0; padding-left: 18px; }
.alert > div { flex: 1; }

.portal-modal { position: fixed; inset: 0; z-index: 2147483647; background: rgba(15,23,42,.55); display: flex; align-items: center; justify-content: center; padding: 24px; }
.portal-box { width: min(1100px, 100%); height: min(760px, 100%); background: #fff; border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; box-shadow: 0 20px 60px rgba(0,0,0,.35); }
.portal-bar { display: flex; align-items: center; gap: 10px; padding: 10px 14px; background: #0f172a; color: #fff; font-size: 13px; }
.portal-bar span { flex: 1; }
.portal-bar .icon-btn { color: #fff; }
.btn.sm { padding: 6px 12px; font-size: 12px; width: auto; }
.portal-box iframe { flex: 1; width: 100%; border: 0; background: #fff; }
@media (max-width: 480px) { .panel { width: 100vw; } .fab span { display: none; } }
`;
