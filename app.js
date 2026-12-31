/* =========================================================
   分类（与 Excel 记账页一致）
   一级分类 → 二级项，改这里就能全站跟着变
   ========================================================= */
const CATS = {
  "衣": ["上衣","外套","裤子","内衣","袜子","鞋"],
  "食": ["饮用水","馆子","食材","饮料","奶茶","外卖","聚餐"],
  "住": ["房租","水电","酒店"],
  "行": ["加油","地铁公交","滴滴","顺风车","火车","飞机","停车费","过路费","维修保养"],
  "其他": ["话费","乖乖","罚款","杂项"]
};
const INCOME_CATS = ["工资","报销","红包","理财收益","其他收入"];

const LS_KEY = "gmc_ledger_v1";
const LS_CFG = "gmc_ledger_cfg_v1";

/* ---------- 存储 ---------- */
function defaultDB(){ return { ver:1, opening:0, records:[] }; }
function loadDB(){
  try{
    const raw = localStorage.getItem(LS_KEY);
    if(!raw) return defaultDB();
    const d = JSON.parse(raw);
    if(!d || !Array.isArray(d.records)) return defaultDB();
    d.opening = Number(d.opening) || 0;
    return d;
  }catch(e){ return defaultDB(); }
}
function saveDB(){
  try{ localStorage.setItem(LS_KEY, JSON.stringify(db)); }
  catch(e){ toast("本地存储写入失败，可能空间已满"); }
}
let db = loadDB();

function loadCfg(){
  try{ return JSON.parse(localStorage.getItem(LS_CFG) || "{}"); }catch(e){ return {}; }
}
function saveCfg(c){ try{ localStorage.setItem(LS_CFG, JSON.stringify(c)); }catch(e){} }
let cfg = loadCfg();

/* ---------- 小工具 ---------- */
const $ = id => document.getElementById(id);
const money = n => "¥" + (Number(n)||0).toFixed(2);
const todayStr = () => {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
};
const ymOf = s => (s || "").slice(0,7);
function toast(msg){
  const t = $("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(()=>t.classList.remove("show"), 1900);
}

/* ---------- 汇总 ---------- */
function sumBy(rs, type){ return rs.filter(r=>r.type===type).reduce((a,r)=>a+(Number(r.amount)||0),0); }
function balance(){ return (Number(db.opening)||0) + sumBy(db.records,"收入") - sumBy(db.records,"支出"); }

function renderHeader(){
  $("hdBalance").textContent = money(balance());
  const ym = todayStr().slice(0,7);
  const cur = db.records.filter(r=>ymOf(r.date)===ym);
  $("hdOut").textContent = money(sumBy(cur,"支出"));
  $("hdIn").textContent = money(sumBy(cur,"收入"));
  $("hdDate").textContent = todayStr().replace(/-/g,"/");
  if ($("hdSync")) $("hdSync").textContent = window.cloudLedgerReady ? "云端已同步" : "未登录 · 本地暂存";
}

/* ---------- 记一笔 ---------- */
let curType = "支出";

function fillC1(){
  const list = curType === "收入" ? ["收入"] : Object.keys(CATS);
  const sel = $("inC1");
  sel.innerHTML = list.map(c=>`<option value="${c}">${c}</option>`).join("");
  fillC2();
}
function fillC2(){
  const c1 = $("inC1").value;
  const items = (c1 === "收入") ? INCOME_CATS : (CATS[c1] || []);
  $("inC2").innerHTML = items.map(c=>`<option value="${c}">${c}</option>`).join("");
}

$("segType").addEventListener("click", e=>{
  const b = e.target.closest("button"); if(!b) return;
  curType = b.dataset.t;
  [...$("segType").children].forEach(x=>x.classList.toggle("on", x === b));
  $("btnSave").classList.toggle("out", curType === "收入");
  fillC1();
});
$("inC1").addEventListener("change", fillC2);

$("btnSave").addEventListener("click", ()=>{
  const amt = parseFloat($("inAmount").value);
  if(!(amt > 0)){ toast("请填写大于 0 的金额"); $("inAmount").focus(); return; }
  const rec = {
    id: "r" + Date.now() + Math.random().toString(36).slice(2,6),
    date: pickDate(),
    type: curType,
    c1: $("inC1").value,
    c2: $("inC2").value,
    amount: Math.round(amt*100)/100,
    note: $("inNote").value.trim(),
    ts: Date.now()
  };
  db.records.push(rec);
  saveDB();
  schedulePush();          // ← 新增：保存后自动同步
  $("inAmount").value = ""; $("inNote").value = "";
  renderAll();
  toast((rec.type === "收入" ? "已记收入 " : "已记支出 ") + money(rec.amount));
});

/* ---------- 明细 ---------- */
let curMonth = "all";

function renderMonths(){
  const ms = [...new Set(db.records.map(r=>ymOf(r.date)))].sort().reverse();
  const bar = $("monthBar");
  if(!ms.length){ bar.innerHTML = ""; return; }
  bar.innerHTML = `<button class="chip ${curMonth==="all"?"on":""}" data-m="all">全部</button>` +
    ms.map(m=>`<button class="chip ${curMonth===m?"on":""}" data-m="${m}">${m.replace("-","年")}月</button>`).join("");
}
$("monthBar").addEventListener("click", e=>{
  const b = e.target.closest(".chip"); if(!b) return;
  curMonth = b.dataset.m; renderMonths(); renderList();
});

function renderList(){
  const rs = (curMonth === "all" ? db.records : db.records.filter(r=>ymOf(r.date)===curMonth))
    .slice().sort((a,b)=> b.date === a.date ? b.ts - a.ts : (b.date > a.date ? 1 : -1));
  const box = $("listBox");
  if(!rs.length){
    box.innerHTML = `<div class="empty"><span>🧾</span>还没有记录，去「记一笔」写第一条吧</div>`;
    return;
  }
  box.innerHTML = rs.map(r=>{
    const isOut = r.type === "支出";
    const tag = (r.c1 === "收入") ? r.c2 : r.c1 + " · " + r.c2;
    return `<div class="item" data-id="${r.id}">
      <div class="ico ${isOut?"out":"in"}">${isOut?"支":"收"}</div>
      <div class="mid">
        <div class="t1">${esc(tag)}</div>
        <div class="t2">${r.date}${r.note ? " · " + esc(r.note) : ""}</div>
      </div>
      <div class="amt ${isOut?"out":"in"}">${isOut?"-":"+"}${(Number(r.amount)||0).toFixed(2)}</div>
      <button class="del" data-del="${r.id}">×</button>
    </div>`;
  }).join("");
}
$("listBox").addEventListener("click", e=>{
  const b = e.target.closest("[data-del]"); if(!b) return;
  const id = b.dataset.del;
  if(!confirm("删除这条记录？")) return;
  db.records = db.records.filter(r=>r.id !== id);
  saveDB(); renderAll(); toast("已删除");
  schedulePush();          // ← 新增：删除后自动同步
});
function esc(s){
  return String(s||"").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}

/* ---------- 统计 ---------- */
let statSelectedMonth = todayStr().slice(0,7);
const statPalette = ["#48c8ff","#35d6a0","#f4bd55","#a78bfa","#ff7eb6","#56d5c7","#ff986b","#7896ff"];
function renderStat(){
  const months = [...new Set([todayStr().slice(0,7),...db.records.map(r=>ymOf(r.date))])].filter(Boolean).sort().reverse();
  const select = $("statMonth");
  if(select){
    if(!months.includes(statSelectedMonth)) statSelectedMonth=months[0];
    select.innerHTML=months.map(m=>'<option value="'+m+'">'+m.replace("-"," 年 ")+' 月</option>').join("");
    select.value=statSelectedMonth;
  }
  const cur=db.records.filter(r=>ymOf(r.date)===statSelectedMonth);
  const out=sumBy(cur,"支出"), inn=sumBy(cur,"收入"), net=inn-out;
  const saving=inn>0?net/inn*100:0;
  $("stOut").textContent=money(out);$("stIn").textContent=money(inn);
  $("stBalance").textContent=money(balance());$("stSaving").textContent=(inn?Math.max(-999,Math.min(100,saving)).toFixed(1):"0.0")+"%";
  $("stSavingHint").textContent=inn?(net>=0?"本月结余 "+money(net):"本月超支 "+money(-net)):"本月暂无收入";
  $("donutTotal").textContent=money(out).replace(".00","");
  $("expenseTotalLabel").textContent=statSelectedMonth+" 支出结构";
  const cats={};cur.filter(r=>r.type==="支出").forEach(r=>{const k=r.c1||"未分类";cats[k]=(cats[k]||0)+(Number(r.amount)||0)});
  const arr=Object.entries(cats).sort((a,b)=>b[1]-a[1]);
  const total=arr.reduce((n,x)=>n+x[1],0);
  let angle=0;const stops=arr.map(([k,v],i)=>{const start=angle;angle+=total?v/total*360:0;return statPalette[i%statPalette.length]+" "+start+"deg "+angle+"deg"}).join(",");
  $("expenseDonut").style.background=total?"conic-gradient("+stops+")":"conic-gradient(#26344b 0deg 360deg)";
  $("expenseLegend").innerHTML=arr.length?arr.slice(0,7).map(([k,v],i)=>'<div class="legend-row"><i style="--legend:'+statPalette[i%statPalette.length]+'"></i><span>'+esc(k)+'</span><b>'+money(v)+'</b><small>'+((v/total)*100).toFixed(1)+'%</small></div>').join(""):'<div class="empty">暂无支出分类数据</div>';
  $("catRank").innerHTML=rankHTML(cur,"支出",r=>r.c1);
  const recent=db.records.slice().sort((a,b)=>(b.ts||0)-(a.ts||0)).slice(0,5);
  $("statRecent").innerHTML=recent.length?recent.map(r=>'<div class="stat-tx"><span class="tx-icon '+(r.type==="收入"?"tx-in":"tx-out")+'">'+(r.type==="收入"?"↗":"↘")+'</span><div class="tx-main"><b>'+esc(r.c2||r.c1||"未分类")+'</b><small>'+esc(r.date)+(r.note?" · "+esc(r.note):"")+'</small></div><strong class="'+(r.type==="收入"?"positive":"negative")+'">'+(r.type==="收入"?"+":"−")+money(r.amount)+'</strong></div>').join(""):'<div class="empty">暂无交易记录</div>';
  const trendMonths=[];const now=new Date(statSelectedMonth+"-01T00:00:00");
  for(let i=11;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1);trendMonths.push(d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"))}
  let running=Number(db.opening)||0;
  const firstTrend=trendMonths[0];
  const allSorted=db.records.slice().sort((a,b)=>(a.date||"").localeCompare(b.date||"")||(a.ts||0)-(b.ts||0));
  allSorted.filter(r=>ymOf(r.date)<firstTrend).forEach(r=>running+=(r.type==="收入"?1:-1)*(Number(r.amount)||0));
  const values=trendMonths.map(m=>{allSorted.filter(r=>ymOf(r.date)===m).forEach(r=>running+=(r.type==="收入"?1:-1)*(Number(r.amount)||0));return running});
  const w=700,h=230,pad=28,min=Math.min(0,...values),max=Math.max(1,...values),range=max-min||1;
  const pts=values.map((v,i)=>[pad+i*(w-pad*2)/Math.max(1,values.length-1),h-pad-(v-min)/range*(h-pad*2)]);
  const line=pts.map(p=>p.join(",")).join(" ");
  const area="M "+pts[0][0]+" "+(h-pad)+" L "+line.replace(/ /g," L ")+" L "+pts[pts.length-1][0]+" "+(h-pad)+" Z";
  const labels=trendMonths.map(m=>m.slice(5)+"月");
  $("assetTrend").innerHTML='<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="净资产趋势图"><defs><linearGradient id="trendFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#50cfff" stop-opacity=".34"/><stop offset="1" stop-color="#50cfff" stop-opacity="0"/></linearGradient><filter id="trendGlow"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>'+[.25,.5,.75].map(y=>'<line x1="'+pad+'" y1="'+(pad+(h-pad*2)*y)+'" x2="'+(w-pad)+'" y2="'+(pad+(h-pad*2)*y)+'" stroke="rgba(135,165,210,.13)" stroke-dasharray="4 6"/>').join("")+'<path d="'+area+'" fill="url(#trendFill)"/><polyline points="'+line+'" fill="none" stroke="#55d5ff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" filter="url(#trendGlow)"/>'+pts.map((p,i)=>i===pts.length-1?'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="5" fill="#a9f8ff" stroke="#55d5ff" stroke-width="2"/>':'').join("")+labels.map((l,i)=>'<text x="'+pts[i][0]+'" y="'+(h-5)+'" text-anchor="middle" fill="#7187aa" font-size="10">'+l+'</text>').join("")+'</svg><div class="trend-foot"><span>12 个月资产轨迹</span><b>当前余额 '+money(balance())+'</b></div>';
  const day=new Date().getDate();
  $("statInsight").textContent=inn?(net>=0?"本月收入覆盖支出，当前结余 "+money(net)+"，日均支出 "+money(out/Math.max(day,1))+"。继续保持记录，及时掌握现金流。":"本月支出高于收入 "+money(-net)+"，建议留意支出分类变化。"):"本月还没有收入记录。添加收支后，这里会自动生成财务动态。";
  const mkSpark=(id,vals,color)=>{const el=$(id);if(!el)return;const a=vals.length?vals:[0,0,0,0,0,0];const mx=Math.max(1,...a),mn=Math.min(0,...a),rg=mx-mn||1;el.innerHTML='<svg viewBox="0 0 150 34" preserveAspectRatio="none"><polyline points="'+a.map((v,i)=>(i*150/(a.length-1))+','+(30-(v-mn)/rg*25)).join(" ")+'" fill="none" stroke="'+color+'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'};
  const daily=(type)=>Array.from({length:7},(_,i)=>sumBy(cur.filter(r=>Number((r.date||"").slice(8,10))<=Math.ceil((i+1)*day/7)),type));
  mkSpark("spBalance",values,"#69cfff");mkSpark("spIncome",daily("收入"),"#48ddb0");mkSpark("spExpense",daily("支出"),"#ffad79");mkSpark("spSaving",daily("收入").map((v,i)=>v-daily("支出")[i]),"#b69aff");
}
if($("statMonth")) $("statMonth").addEventListener("change",e=>{statSelectedMonth=e.target.value;renderStat()});
function rankHTML(rs, type, keyFn){
  const m = {};
  rs.filter(r=>r.type===type).forEach(r=>{
    const k = keyFn(r) || "未分类";
    m[k] = (m[k]||0) + (Number(r.amount)||0);
  });
  const arr = Object.entries(m).sort((a,b)=>b[1]-a[1]);
  if(!arr.length) return `<div class="empty"><span>—</span>暂无数据</div>`;
  const max = arr[0][1] || 1;
  return arr.map(([k,v])=>`
    <div class="bar-row">
      <div class="bar-top"><span class="n">${esc(k)}</span><span class="a">${money(v)}</span></div>
      <div class="bar-bg"><div class="bar-fill" style="width:${(v/max*100).toFixed(1)}%"></div></div>
    </div>`).join("");
}

/* ---------- 设置 ---------- */
function renderSettings(){
  $("inOpening").value = Number(db.opening)||0;
  const total = db.records.reduce((a,r)=>a+(Number(r.amount)||0),0);
  $("dataInfo").innerHTML = `共 <b>${db.records.length}</b> 条记录，合计金额 ${money(total)}；<br>
    本地保留临时缓存；登录云端账户后，账本会自动同步到 Neon。`;
}
$("btnSaveOpening").addEventListener("click", ()=>{
  const v = parseFloat($("inOpening").value);
  db.opening = isNaN(v) ? 0 : Math.round(v*100)/100;
  saveDB(); renderAll(); toast("期初余额已保存");
  schedulePush();          // ← 新增：改期初余额后自动同步
});

/* =========================================================
   导出 Excel（纯前端生成 xlsx：公式 + 配色 + 冻结 + 汇总）
   不依赖任何 CDN，离线可用
   ========================================================= */
/*==XLSX-BEGIN==*/
const CRC_T = (function(){
  const t = new Uint32Array(256);
  for(let i=0;i<256;i++){ let c=i; for(let k=0;k<8;k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[i] = c >>> 0; }
  return t;
})();
function crc32(bytes){
  let c = 0xFFFFFFFF;
  for(let i=0;i<bytes.length;i++) c = CRC_T[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function zipStore(entries){
  const enc = new TextEncoder();
  const chunks = [], central = [];
  let offset = 0;
  const dosTime = (12 << 11), dosDate = ((2026 - 1980) << 9) | (11 << 5) | 30;
  for(const e of entries){
    const nameB = enc.encode(e.name);
    const data = e.data;
    const crc = crc32(data);
    const lh = new Uint8Array(30 + nameB.length);
    const dv = new DataView(lh.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true);
    dv.setUint16(8, 0, true);
    dv.setUint16(10, dosTime, true);
    dv.setUint16(12, dosDate, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, data.length, true);
    dv.setUint32(22, data.length, true);
    dv.setUint16(26, nameB.length, true);
    dv.setUint16(28, 0, true);
    lh.set(nameB, 30);
    chunks.push(lh, data);

    const cd = new Uint8Array(46 + nameB.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameB.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cd.set(nameB, 46);
    central.push(cd);
    offset += lh.length + data.length;
  }
  const cdStart = offset;
  let cdSize = 0;
  for(const c of central){ chunks.push(c); cdSize += c.length; }
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdStart, true);
  ev.setUint16(20, 0, true);
  chunks.push(eocd);
  return new Blob(chunks, {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}

/* 共享字符串表：兼容性最好，Excel / WPS / 各种预览器都认 */
let SST = [], SST_MAP = {}, SST_COUNT = 0;
function sstReset(){ SST = []; SST_MAP = {}; SST_COUNT = 0; }
function sstIdx(txt){
  const s = String(txt == null ? "" : txt);
  SST_COUNT++;
  if(SST_MAP[s] === undefined){ SST_MAP[s] = SST.length; SST.push(s); }
  return SST_MAP[s];
}
const X = s => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const cellS = (ref, st, txt) => `<c r="${ref}" s="${st}" t="s"><v>${sstIdx(txt)}</v></c>`;
const cellN = (ref, st, num) => `<c r="${ref}" s="${st}"><v>${Number(num)}</v></c>`;
const cellF = (ref, st, f) => `<c r="${ref}" s="${st}"><f>${X(f)}</f></c>`;
const cellE = (ref, st) => `<c r="${ref}" s="${st}"/>`;

function buildXlsxStyles(){
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;¥&quot;#,##0.00"/><numFmt numFmtId="165" formatCode="0&quot; 笔&quot;"/></numFmts>
<fonts count="5">
<font><sz val="11"/><color rgb="FF1F2937"/><name val="微软雅黑"/></font>
<font><b/><sz val="16"/><color rgb="FFFFFFFF"/><name val="微软雅黑"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="微软雅黑"/></font>
<font><b/><sz val="11"/><color rgb="FF374151"/><name val="微软雅黑"/></font>
<font><sz val="10"/><color rgb="FF939DAB"/><name val="微软雅黑"/></font>
</fonts>
<fills count="17">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF17323F"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFFF7D6"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF4F6F9"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF2F6FA6"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF3E8E6E"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFC06A2B"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF6A5AA8"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFB03A48"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF3F5A6B"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE9F1F8"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE8F4EF"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFBEEDF"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFEFECF8"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFBEAEC"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFEDF1F4"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFD9E1EA"/></left><right style="thin"><color rgb="FFD9E1EA"/></right><top style="thin"><color rgb="FFD9E1EA"/></top><bottom style="thin"><color rgb="FFD9E1EA"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="24">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf numFmtId="164" fontId="3" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf numFmtId="164" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="10" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="11" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="12" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="13" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="14" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="164" fontId="0" fillId="15" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="16" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="164" fontId="3" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf numFmtId="165" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="常规" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
}

function buildXlsxSheet(opening, records){
  sstReset();
  const rs = records.slice().sort((a,b)=> a.date === b.date ? a.ts - b.ts : (a.date > b.date ? 1 : -1));
  const last = Math.max(120, 5 + rs.length + 10);
  const tr = last + 1;
  const R = {};                       // 行号 → { 列号: 单元格XML }，最后按列号升序输出
  const COLN = {A:1,B:2,C:3,D:4,E:5,F:6,G:7,H:8,I:9};
  const put = (r, col, xml) => { (R[r] || (R[r] = {}))[COLN[col]] = xml; };
  const S = (r,col,st,txt) => put(r,col,cellS(col+r,st,txt));
  const N = (r,col,st,num) => put(r,col,cellN(col+r,st,num));
  const F = (r,col,st,f) => put(r,col,cellF(col+r,st,f));
  const E = (r,col,st) => put(r,col,cellE(col+r,st));
  const C1S = ["衣","食","住","行","通讯","娱乐","医疗","其他"];

  /* 第 1 行：标题 */
  S(1,"A",1,"记账流水");

  /* 第 2 行：期初余额 / 收入合计 / 支出合计 */
  S(2,"A",2,"期初余额"); N(2,"B",3,Number(opening)||0);
  S(2,"C",2,"收入合计"); F(2,"D",4,`SUMIF($B$6:$B$${last},"收入",$E$6:$E$${last})`);
  S(2,"E",2,"支出合计"); F(2,"F",4,`SUMIF($B$6:$B$${last},"支出",$E$6:$E$${last})`);

  /* 第 3 行：当前余额 / 笔数 / 最大一笔 */
  S(3,"A",2,"当前余额"); F(3,"B",4,"B2+D2-F2");
  S(3,"C",2,"笔数");     F(3,"D",23,`COUNTA($A$6:$A$${last})`);
  S(3,"E",2,"最大一笔支出"); F(3,"F",4,`IFERROR(_xlfn.MAXIFS($E$6:$E$${last},$B$6:$B$${last},"支出"),0)`);

  /* 第 4 行：填写说明 */
  S(4,"A",5,"填写顺序：A 日期 → B 选支出/收入 → C 一级分类 → D 二级分类 → E 金额 → F 备注。B2 期初余额可直接改，公式自动重算。");

  /* 第 5 行：表头（六列六色） */
  ["日期","类型","一级分类","二级分类","金额","备注"].forEach((h,i)=>{
    S(5, String.fromCharCode(65+i), 6+i, h);
  });

  /* 右侧支出汇总：H4 起 */
  S(4,"H",18,"支出汇总（按一级分类）");
  S(5,"H",18,"一级分类"); S(5,"I",18,"金额");
  C1S.forEach((name,i)=>{
    const r = 6 + i;
    S(r,"H",19,name);
    F(r,"I",20,`SUMIF($C$6:$C$${last},$H${r},$E$6:$E$${last})`);
  });
  const rInc = 6 + C1S.length;
  S(rInc,"H",19,"收入");
  F(rInc,"I",20,`SUMIF($B$6:$B$${last},"收入",$E$6:$E$${last})`);

  /* 数据行 */
  for(let r=6; r<=last; r++){
    const rec = rs[r-6];
    if(rec){
      S(r,"A",12,rec.date); S(r,"B",13,rec.type); S(r,"C",14,rec.c1);
      S(r,"D",15,rec.c2); N(r,"E",16,Number(rec.amount)||0); S(r,"F",17,rec.note||"");
    }else{
      E(r,"A",12); E(r,"B",13); E(r,"C",14); E(r,"D",15); E(r,"E",16); E(r,"F",17);
    }
  }

  /* 合计行 */
  S(tr,"A",21,"合计"); E(tr,"B",21); E(tr,"C",21); E(tr,"D",21);
  F(tr,"E",22,`SUM($E$6:$E$${last})`); E(tr,"F",21);

  const heights = {1:30, 2:26, 3:26, 4:28, 5:26};
  const rowXml = Object.keys(R).map(Number).sort((a,b)=>a-b).map(r=>{
    const ht = heights[r] ? ` ht="${heights[r]}" customHeight="1"` : ` ht="22" customHeight="1"`;
    const cols = Object.keys(R[r]).map(Number).sort((a,b)=>a-b);
    return `<row r="${r}"${ht}>` + cols.map(c => R[r][c]).join("") + `</row>`;
  }).join("");

  const colXml = `<cols>
<col min="1" max="1" width="13.5" customWidth="1"/>
<col min="2" max="2" width="10" customWidth="1"/>
<col min="3" max="3" width="13" customWidth="1"/>
<col min="4" max="4" width="16" customWidth="1"/>
<col min="5" max="5" width="13.5" customWidth="1"/>
<col min="6" max="6" width="30" customWidth="1"/>
<col min="7" max="7" width="3" customWidth="1"/>
<col min="8" max="8" width="12" customWidth="1"/>
<col min="9" max="9" width="14" customWidth="1"/>
</cols>`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<dimension ref="A1:I${tr}"/>
<sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="18"/>
${colXml}
<sheetData>${rowXml}</sheetData>
<mergeCells count="3"><mergeCell ref="A1:F1"/><mergeCell ref="A4:F4"/><mergeCell ref="H4:I4"/></mergeCells>
</worksheet>`;
}

function buildXlsx(opening, records){
  const enc = new TextEncoder();
  const sheet = buildXlsxSheet(opening, records);
  const styles = buildXlsxStyles();
  const sstXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${SST_COUNT}" uniqueCount="${SST.length}">` +
    SST.map(s => `<si><t xml:space="preserve">${X(s)}</t></si>`).join("") + `</sst>`;
  const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;
  const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="记账流水" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;
  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`;
  return zipStore([
    {name:"[Content_Types].xml", data:enc.encode(ct)},
    {name:"_rels/.rels", data:enc.encode(rels)},
    {name:"xl/workbook.xml", data:enc.encode(wb)},
    {name:"xl/_rels/workbook.xml.rels", data:enc.encode(wbRels)},
    {name:"xl/styles.xml", data:enc.encode(styles)},
    {name:"xl/sharedStrings.xml", data:enc.encode(sstXml)},
    {name:"xl/worksheets/sheet1.xml", data:enc.encode(sheet)}
  ]);
}
/*==XLSX-END==*/

$("btnExportXlsx").addEventListener("click", ()=>{
  if(!db.records.length){ toast("还没有记录可导出"); return; }
  try{
    const blob = buildXlsx(db.opening, db.records);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "记账流水_" + todayStr().replace(/-/g,"") + ".xlsx";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href), 3000);
    toast("已导出 Excel，公式会自己算");
  }catch(e){ toast("导出失败：" + e.message); }
});

/* ---------- 日期选择 ---------- */
function pickDate(){
  const y = new Date().getFullYear();
  const m = String($("inMonth").value || 1).padStart(2,"0");
  const d = String($("inDay").value || 1).padStart(2,"0");
  return `${y}-${m}-${d}`;
}
function fillDateSelects(){
  const now = new Date();
  const mm = $("inMonth"), dd = $("inDay");
  mm.innerHTML = Array.from({length:12}, (_,i)=>i+1)
    .map(m=>`<option value="${m}">${m} 月</option>`).join("");
  mm.value = now.getMonth() + 1;
  fillDays();
  dd.value = now.getDate();
}
function fillDays(){
  const y = new Date().getFullYear();
  const m = Number($("inMonth").value) || 1;
  const n = new Date(y, m, 0).getDate();
  const dd = $("inDay");
  const keep = Math.min(Number(dd.value) || 1, n);
  dd.innerHTML = Array.from({length:n}, (_,i)=>i+1)
    .map(d=>`<option value="${d}">${d} 日</option>`).join("");
  dd.value = keep;
}

/* ---------- 云端同步基础 ---------- */
function setStatus(el, type, msg){
  if(!el) return;
  el.className = "status " + type;
  el.textContent = msg;
}
let pushTimer = null;
function schedulePush(){
  if(!window.cloudLedgerReady) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(()=>window.cloudLedgerPush?.(), 900);
}

/* ---------- 清空 ---------- */
$("btnClear").addEventListener("click", ()=>{
  if(!confirm("确定清空所有记录？（期初余额保留）")) return;
  if(!confirm("再确认一次：清空后只能用备份恢复。")) return;
  db.records = []; saveDB(); renderAll(); toast("已清空");
  schedulePush();
});

/* ---------- 渲染总入口 ---------- */
function renderAll(){
  renderHeader(); renderMonths(); renderList(); renderStat(); renderSettings();
}

/* ---------- 页签 ---------- */
document.getElementById("page-stat").addEventListener("click", e=>{const b=e.target.closest("[data-jump]");if(!b)return;const target=document.querySelector('nav button[data-p="'+b.dataset.jump+'"]');if(target)target.click();});

document.querySelector("nav").addEventListener("click", e=>{
  const b = e.target.closest("button"); if(!b) return;
  // 每次进入“记一笔”页面时，日期自动重置为今天
  if(b.dataset.p === "page-add") fillDateSelects();
  document.querySelectorAll("nav button").forEach(x=>x.classList.toggle("on", x === b));
  document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active", p.id === b.dataset.p));
  document.body.classList.toggle("stat-view", b.dataset.p === "page-stat");
  window.scrollTo({top:0, behavior:"smooth"});
});

/* ---------- 启动 ---------- */
(function init(){
  fillDateSelects();
  $("inMonth").addEventListener("change", fillDays);
  fillC1();
  renderAll();
  document.body.classList.toggle("stat-view", document.getElementById("page-stat").classList.contains("active"));
})();

/* ---------- Neon Auth + Data API ---------- */
const NEON_DATABASE_URL = "https://ep-hidden-glitter-bk9r9rbs.c-2.ap-southeast-2.aws.neon.tech/neondb";
let neon = null;
let neonUser = null;
window.cloudLedgerReady = false;

function usernameEmail(username){
  return username.trim().toLowerCase() + "@users.cloudledger.invalid";
}
function cloudStatus(type, message){
  setStatus($("cloudStatus"), type, message);
}
function validateCloudCredentials(){
  const username = $("cloudUsername").value.trim();
  const password = $("cloudPassword").value;
  if(!/^[a-zA-Z0-9_]{3,24}$/.test(username)){
    cloudStatus("err","用户名需为 3-24 位字母、数字或下划线。");
    return null;
  }
  if(password.length < 8){
    cloudStatus("err","密码至少 8 位。");
    return null;
  }
  return {username,password,email:usernameEmail(username)};
}
async function ensureNeonClient(){
  if(neon) return neon;
  cloudStatus("info","正在连接 Neon…");
  const sdk = await import("https://esm.sh/@neondatabase/neon-js");
  neon = sdk.createClient(NEON_DATABASE_URL);
  return neon;
}
async function loadCloudLedger(){
  const {data,error} = await neon.from("cloudledger_ledger")
    .select("user_id,ledger,updated_at")
    .eq("user_id",neonUser.id)
    .limit(1);
  if(error) throw error;
  return data && data.length ? data[0] : null;
}
async function saveCloudLedger(){
  if(!window.cloudLedgerReady || !neonUser) return;
  const current = await loadCloudLedger();
  const payload = {
    ledger:{ver:1,opening:Number(db.opening)||0,records:db.records},
    updated_at:new Date().toISOString()
  };
  let result;
  if(current){
    result = await neon.from("cloudledger_ledger").update(payload).eq("user_id",neonUser.id);
  }else{
    result = await neon.from("cloudledger_ledger").insert({user_id:neonUser.id,...payload});
  }
  if(result.error) throw result.error;
  $("hdSync").textContent = "云端已同步";
  cloudStatus("ok","云端同步正常 · "+neonUser.name);
}
window.cloudLedgerPush = async function(){
  try{ await saveCloudLedger(); }
  catch(error){
    $("hdSync").textContent = "同步失败";
    cloudStatus("err","自动同步失败："+(error.message||"请稍后重试"));
  }
};
async function finishCloudLogin(user){
  neonUser = user;
  window.cloudLedgerReady = true;
  const remote = await loadCloudLedger();
  if(remote && remote.ledger && Array.isArray(remote.ledger.records)){
    db = {
      ver:1,
      opening:Number(remote.ledger.opening)||0,
      records:remote.ledger.records
    };
    saveDB();
    renderAll();
    cloudStatus("ok","已登录："+(user.name||user.email)+" · 已载入云端账本");
  }else{
    await saveCloudLedger();
    cloudStatus("ok","已登录："+(user.name||user.email)+" · 已将本机账本首次上传");
  }
  window.cloudLedgerReady = true;
  $("hdSync").textContent = "云端已同步";
}
async function cloudAuth(mode){
  const input = validateCloudCredentials();
  if(!input) return;
  try{
    await ensureNeonClient();
    cloudStatus("info",mode==="register"?"正在创建账户…":"正在登录…");
    let authResult;
    if(mode==="register"){
      authResult = await neon.auth.signUp.email({
        email:input.email,
        password:input.password,
        name:input.username
      });
    }else{
      authResult = await neon.auth.signIn.email({
        email:input.email,
        password:input.password,
        rememberMe:true
      });
    }
    if(!authResult || !authResult.data || !authResult.data.user){
      throw new Error("认证服务未返回用户信息，请检查 Neon Auth 配置。");
    }
    await finishCloudLogin(authResult.data.user);
    $("cloudPassword").value = "";
  }catch(error){
    window.cloudLedgerReady = false;
    const message = error.message || "未知错误";
    cloudStatus("err",(mode==="register"?"注册":"登录")+"失败："+message);
  }
}
$("cloudLogin").addEventListener("click",()=>cloudAuth("login"));
$("cloudRegister").addEventListener("click",()=>cloudAuth("register"));
$("cloudLogout").addEventListener("click",async()=>{
  try{ if(neon) await neon.auth.signOut(); }catch(error){}
  neonUser = null;
  window.cloudLedgerReady = false;
  $("hdSync").textContent = "未登录 · 本地暂存";
  cloudStatus("info","已退出云端账户。");
});
(async function restoreNeonSession(){
  try{
    await ensureNeonClient();
    const {data} = await neon.auth.getSession();
    if(data && data.session && data.user){
      await finishCloudLogin(data.user);
    }else{
      $("hdSync").textContent = "未登录 · 本地暂存";
    }
  }catch(error){
    window.cloudLedgerReady = false;
    $("hdSync").textContent = "云端未连接";
    cloudStatus("err","Neon 连接失败："+(error.message||"请检查网络和 Neon 配置"));
  }
})();
