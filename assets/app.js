/* [Muse Code] 競技看板重寫第一階段：由 arena_index.html 內嵌渲染腳本原樣拆出，
   僅三處改動：(1) DATA 改為 fetch data/arena.json；(2) localStorage 覆寫移入 boot；
   (3) 底三行改為 async boot()；另增 showBootError / showAlertBanner。*/
(function(){
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const fmt = (v, d=1) => (v == null || isNaN(v)) ? '—' : Number(v).toLocaleString('en-US', {minimumFractionDigits:d, maximumFractionDigits:d});
  const pct = (v, d=2) => (v == null || isNaN(v)) ? '—' : `${v > 0 ? '+' : ''}${Number(v).toFixed(d)}%`;
  const pts = (v, d=1) => (v == null || isNaN(v)) ? '—' : `${v > 0 ? '+' : ''}${fmt(v, d)} 點`;
  const cls = v => (v == null || isNaN(v)) ? '' : (v > 0 ? 'up' : (v < 0 ? 'down' : ''));

  let DATA = null;
  let META = null;
  // [Antigravity] 目前價位：後端 arena_sync.py 寫入 currentPrice/priceDate；以代號彙整，缺值顯示 —
  let PRICE_MAP = new Map();
  function buildPriceMap() {
    PRICE_MAP = new Map();
    (DATA.models || []).forEach(m => {
      [...(m.top3Today || []), ...(m.stockHistory || [])].forEach(p => {
        if (p && p.code != null && p.currentPrice != null && !isNaN(p.currentPrice)) PRICE_MAP.set(String(p.code), {price: p.currentPrice, date: p.priceDate});
      });
    });
  }
  const pxCell = (code, item) => {
    const v = (item && item.currentPrice != null && !isNaN(item.currentPrice)) ? {price: item.currentPrice, date: item.priceDate} : PRICE_MAP.get(String(code));
    return v ? `<td class="num px" title="資料日 ${esc(v.date || '')}">${fmt(v.price, 1)}</td>` : '<td class="num px">—</td>';
  };
  function showBootError(err) {
    const box = $('bootError');
    if (box) { box.style.display = 'block'; box.textContent = '資料載入失敗：' + (err && err.message ? err.message : err) + '（請確認 data/arena.json 與 data/meta.json 是否存在）'; }
  }
  function showAlertBanner() {
    const bar = $('alertBar');
    if (!bar) return;
    if (!META || !META.alert) { bar.innerHTML = ''; return; }
    bar.innerHTML = '<div class="card alert-card"><b>⚠ ' + esc(META.alert) + '</b></div>';
  }
  function updateHdrMeta(){ const c=(DATA.marketChg!=null&&!isNaN(DATA.marketChg))?'（'+pts(DATA.marketChg,2)+'）':''; const cl=(DATA.marketClose!=null&&!isNaN(DATA.marketClose))?fmt(DATA.marketClose,2)+' 點':'—'; const ns=(DATA.models||[]).map(m=>esc(m.name)).join('・'); $('hdrMeta').innerHTML='大盤基準：'+esc(DATA.asof||'—')+' 收盤 '+cl+c+' ｜ 涵蓋模型：'+ns; }

  let curTab = 'overview'; // 'overview', 'trend', 'diagnosis', or model id
  let trendMode = 'index'; // 'index' | 'chg'
  let trendRange = '30';   // '15' | '30' | 'all'
  let trendVisible = null; // Set<string> ('actual' + model ids)
  let trendChart = null;
  let trendYMin = null;
  let trendYMax = null;
  let trendYMinInput = '';
  let trendYMaxInput = '';
  let trendYErr = '';

  function resetTrendYAxis() {
    trendYMin = null;
    trendYMax = null;
    trendYMinInput = '';
    trendYMaxInput = '';
    trendYErr = '';
  }
  let diagQuery = '';
  let diagHorizon = 'all';
  let modelStockQuery = '';
  let modelStockPick = '';
  let modelHorizon = 'all';

  const THEME_KEY = 'tw_stock_arena_theme';
  function applyTheme(theme, persist) {
    const next = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    const btn = $('btnTheme');
    if (btn) btn.textContent = next === 'dark' ? '☀️ 切換淺色模式' : '🌙 切換深色模式';
    if (persist) {
      try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
    }
  }
  let initTheme = 'dark';
  try {
    const savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === 'light' || savedTheme === 'dark') initTheme = savedTheme;
  } catch (e) {}
  applyTheme(initTheme, false);
  $('btnTheme').onclick = () => {
    const cur = document.documentElement.getAttribute('data-theme');
    applyTheme(cur === 'dark' ? 'light' : 'dark', true);
    if (curTab === 'trend' && DATA) renderMain();
  };
  $('btnFont').onclick = () => document.documentElement.classList.toggle('font-lg');
  $('btnOpenImport').onclick = () => $('importModal').classList.add('open');
  $('btnCloseImport').onclick = () => $('importModal').classList.remove('open');
  $('btnApplyImport').onclick = () => {
    try {
      const obj = JSON.parse($('importTextarea').value.trim());
      if (!obj.id) throw new Error('JSON 缺少 "id" 欄位（例如 "gpt", "grok"）');
      const idx = DATA.models.findIndex(m => m.id === obj.id.toLowerCase());
      if (idx === -1) throw new Error('未知的模型 ID: ' + obj.id);
      DATA.models[idx] = Object.assign({}, DATA.models[idx], obj, {status:'active'});
      const ov = JSON.parse(localStorage.getItem('tw_stock_arena_overrides') || '{}');
      ov[DATA.models[idx].id] = obj;
      localStorage.setItem('tw_stock_arena_overrides', JSON.stringify(ov));
      $('importModal').classList.remove('open');
      $('importTextarea').value = '';
      renderNav();
      renderMain();
      alert('成功匯入 ' + DATA.models[idx].name + ' 資料！');
    } catch (err) {
      alert('JSON 解析失敗：' + err.message);
    }
  };

  function calcStats(vals) {
    const valid = vals.filter(v => v != null && !isNaN(v));
    if (!valid.length) return {avg: null, win: null, cnt: 0};
    return {
      avg: valid.reduce((a,b) => a+b, 0) / valid.length,
      win: valid.filter(v => v > 0).length / valid.length * 100,
      cnt: valid.length
    };
  }

  function calcModelScore(m) {
    if (m.status !== 'active') return -1;
    const sh = m.stockHistory || [];
    const sDay = calcStats(sh.map(r => r.retDay));
    const sNext = calcStats(sh.map(r => r.retNext));
    const s5 = calcStats(sh.map(r => r.ret5));
    const s20 = calcStats(sh.map(r => r.ret20));
    const mktHit = m.mktStats?.hitRateDay ?? 50;
    const stockWin = s5.win ?? sNext.win ?? sDay.win ?? 50;
    const avgRet = s5.avg ?? sNext.avg ?? sDay.avg ?? 0;
    return Math.round((mktHit * 0.4 + stockWin * 0.4 + Math.max(-10, Math.min(10, avgRet)) * 2 + 10) * 10) / 10;
  }

  function renderNav() {
    const tabs = [
      {id: 'overview', label: `🏆 ${DATA.models.length}大模型總覽 ＆ 排行榜`, active: true},
      {id: 'trend', label: '📈 大盤預測趨勢圖', active: true},
      {id: 'diagnosis', label: '🔍 個股短中長期診斷（當沖／隔日沖／週／月）', active: true},
      ...DATA.models.map(m => ({id: m.id, label: `${m.icon} ${m.name}`, status: m.status}))
    ];
    $('navBar').innerHTML = tabs.map(t => `
      <button class="tab-btn ${curTab === t.id ? 'active' : ''}" data-id="${t.id}">
        ${t.status ? `<span class="dot ${t.status === 'active' ? 'dot-on' : 'dot-off'}"></span>` : ''}
        ${esc(t.label)}
      </button>
    `).join('');
    $('navBar').querySelectorAll('.tab-btn').forEach(btn => {
      btn.onclick = () => { curTab = btn.dataset.id; modelStockQuery = ''; modelStockPick = ''; modelHorizon = 'all'; renderNav(); renderMain(); };
    });
  }

  function renderOverview() {
    const activeModels = DATA.models.filter(m => m.status === 'active');
    const ranked = [...DATA.models].sort((a, b) => calcModelScore(b) - calcModelScore(a));

    // Consensus picks across active models
    const pickMap = new Map();
    activeModels.forEach(m => {
      (m.top3Today || []).forEach(p => {
        if (!pickMap.has(p.code)) pickMap.set(p.code, {code: p.code, name: p.name, models: [], tags: []});
        pickMap.get(p.code).models.push(m.icon + ' ' + m.name);
        if (p.horizonTag) pickMap.get(p.code).tags.push(p.horizonTag);
      });
    });
    const consensus = [...pickMap.values()].sort((a,b) => b.models.length - a.models.length);

    return `
      <div class="kpi-grid">
        <div class="kpi-box">
          <div class="kpi-lbl">已上線參與競技模型</div>
          <div class="kpi-val">${activeModels.length} / ${DATA.models.length} 位</div>
          <div class="kpi-sub">待匯入模型可點右上角「匯入 JSON」立即上榜</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-lbl">目前綜合排名第 1 名</div>
          <div class="kpi-val">${ranked[0].status === 'active' ? ranked[0].icon + ' ' + ranked[0].name : '尚無數據'}</div>
          <div class="kpi-sub">綜合評分 ${calcModelScore(ranked[0]) > 0 ? calcModelScore(ranked[0]) + ' 分' : '—'}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-lbl">大盤最新收盤基準</div>
          <div class="kpi-val">${fmt(DATA.marketClose, 2)} 點</div>
          <div class="kpi-sub ${cls(DATA.marketChg)}">漲跌 ${pts(DATA.marketChg, 2)}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-lbl">多模型共振精選標的數</div>
          <div class="kpi-val">${consensus.length} 檔</div>
          <div class="kpi-sub">跨模型重複推薦自動標註共識度</div>
        </div>
      </div>

      <div class="card">
        <h2>一、${DATA.models.length} 大模型實戰綜合排行榜（大盤準度 × 個股四週期報酬）</h2>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>排名</th>
                <th>AI 模型</th>
                <th>狀態</th>
                <th class="num">綜合評分</th>
                <th class="num r1">榜首累積天數</th>
                <th class="num r1" title="近 10 個已結算交易日內居綜合排名第 1 名之累積日數">近10交易日榜首</th>
                <th class="num">大盤當日/隔日勝率</th>
                <th class="num">大盤 MAE 誤差</th>
                <th class="num">個股當沖均報</th>
                <th class="num">個股隔日沖均報</th>
                <th class="num">個股 5日均報</th>
                <th class="num">個股 20日均報</th>
              </tr>
            </thead>
            <tbody>
              ${ranked.map((m, i) => {
                const sc = calcModelScore(m);
                const sh = m.stockHistory || [];
                const sD = calcStats(sh.map(r => r.retDay));
                const sN = calcStats(sh.map(r => r.retNext));
                const s5 = calcStats(sh.map(r => r.ret5));
                const s20 = calcStats(sh.map(r => r.ret20));
                const r1Days = Number.isFinite(m.rank1Days) ? m.rank1Days : 0;
                const r1Dates = Array.isArray(m.rank1Dates) ? m.rank1Dates : [];
                const r1Start = DATA.rank1Range?.start || '—';
                const r1End = DATA.rank1Range?.end || '—';
                const r1Total = DATA.rank1SettledDays ?? 0;
                const r1Tip = r1Days > 0
                  ? `統計區間：${r1Start} ～ ${r1End}（共 ${r1Total} 個已結算交易日）\n曾居榜首（${r1Days} 天）：${r1Dates.join('、')}`
                  : `統計區間：${r1Start} ～ ${r1End}（共 ${r1Total} 個已結算交易日）\n尚未曾居綜合排名第 1 名`;
                const r10Days = Number.isFinite(m.rank1Days10) ? m.rank1Days10 : 0;
                const r10Dates = Array.isArray(m.rank1Dates10) ? m.rank1Dates10 : [];
                const r10Start = DATA.rank1Recent10Range?.start || '—';
                const r10End = DATA.rank1Recent10Range?.end || '—';
                const r10Total = DATA.rank1Recent10SettledDays ?? 0;
                const r10Tip = r10Days > 0
                  ? `近 10 交易日區間：${r10Start} ～ ${r10End}（共 ${r10Total} 個已結算交易日）\n曾居榜首（${r10Days} 天）：${r10Dates.join('、')}`
                  : `近 10 交易日區間：${r10Start} ～ ${r10End}（共 ${r10Total} 個已結算交易日）\n尚未曾居綜合排名第 1 名`;
                return `
                  <tr>
                    <td><b>${sc >= 0 ? '#' + (i+1) : '—'}</b></td>
                    <td><b>${m.icon} ${esc(m.name)}</b></td>
                    <td><span class="badge ${m.status === 'active' ? 'b-info' : ''}">${m.status === 'active' ? '已上線' : '待匯入'}</span></td>
                    <td class="num"><b>${sc >= 0 ? fmt(sc, 1) + ' 分' : '—'}</b></td>
                    <td class="num r1" title="${esc(r1Tip)}">${r1Days > 0 ? `<span class="r1-val">${r1Days} 天</span>` : `<span class="r1-zero">${m.status === 'active' ? '0' : '—'}</span>`}</td>
                    <td class="num r1" title="${esc(r10Tip)}">${r10Days > 0 ? `<span class="r1-val">${r10Days} 天</span>` : `<span class="r1-zero">${m.status === 'active' ? '0' : '—'}</span>`}</td>
                    <td class="num">${m.mktStats ? fmt(m.mktStats.hitRateDay, 1) + '%' : '—'}</td>
                    <td class="num">${m.mktStats ? fmt(m.mktStats.maeDay, 1) + ' 點' : '—'}</td>
                    <td class="num ${cls(sD.avg)}"><b>${pct(sD.avg)}</b></td>
                    <td class="num ${cls(sN.avg)}"><b>${pct(sN.avg)}</b></td>
                    <td class="num ${cls(s5.avg)}"><b>${pct(s5.avg)}</b></td>
                    <td class="num ${cls(s20.avg)}"><b>${pct(s20.avg)}</b></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h2>二、${DATA.models.length} 大模型大盤四週期最新預測對照（當日／隔日／週 5日／月 20日）</h2>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>AI 模型</th>
                <th>目標基準日</th>
                <th class="num">當日預測</th>
                <th class="num">隔日預測</th>
                <th class="num">週預測 (5日)</th>
                <th class="num">月預測 (20日)</th>
                <th>核心盤勢判讀</th>
              </tr>
            </thead>
            <tbody>
              ${DATA.models.map(m => {
                const f = m.mktForecast;
                return `
                  <tr>
                    <td><b>${m.icon} ${esc(m.name)}</b></td>
                    <td>${f ? esc(f.targetDate) : '—'}</td>
                    <td class="num ${f ? cls(f.dayPts) : ''}"><b>${f ? pts(f.dayPts, 0) : '—'}</b></td>
                    <td class="num ${f ? cls(f.nextPts) : ''}"><b>${f ? pts(f.nextPts, 0) : '—'}</b></td>
                    <td class="num ${f ? cls(f.weekPts) : ''}"><b>${f ? pts(f.weekPts, 0) : '—'}</b></td>
                    <td class="num ${f ? cls(f.monthPts) : ''}"><b>${f ? pts(f.monthPts, 0) : '—'}</b></td>
                    <td style="white-space:normal;min-width:260px;font-size:0.82rem;color:var(--muted)">${f ? esc(f.note) : '尚未匯入預測 JSON'}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h2>三、最新個股推薦共振池（Top 3 Picks Consensus）</h2>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>代號與名稱</th>
                <th class="num">目前價位</th>
                <th>共識推薦模型</th>
                <th>推薦數</th>
                <th>短中長期診斷屬性</th>
              </tr>
            </thead>
            <tbody>
              ${consensus.length ? consensus.map(c => `
                <tr>
                  <td><b>${esc(c.code)} ${esc(c.name)}</b></td>
                  ${pxCell(c.code)}
                  <td>${c.models.map(x => `<span class="badge b-info" style="margin-right:4px">${esc(x)}</span>`).join('')}</td>
                  <td><b>${c.models.length} / ${activeModels.length}</b></td>
                  <td><span class="badge b-gold">${esc(c.tags[0] || '—')}</span></td>
                </tr>
              `).join('') : '<tr><td colspan="5" style="text-align:center;color:var(--muted)">尚無推薦資料</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderDiagnosis() {
    // Collect all stock history across all active models
    const allRows = [];
    DATA.models.filter(m => m.status === 'active').forEach(m => {
      (m.stockHistory || []).forEach(r => {
        allRows.push(Object.assign({}, r, {modelName: m.name, modelIcon: m.icon}));
      });
    });
    allRows.sort((a, b) => b.date.localeCompare(a.date));

    const q = diagQuery.toLowerCase();
    const filtered = allRows.filter(r => {
      if (q && !(r.code + ' ' + r.name + ' ' + r.modelName).toLowerCase().includes(q)) return false;
      if (diagHorizon === 'short' && !((r.retDay != null && r.retDay >= 1.5) || (r.retNext != null && r.retNext >= 1.5))) return false;
      if (diagHorizon === 'mid' && !(r.ret5 != null && r.ret5 >= 2.0)) return false;
      if (diagHorizon === 'long' && !(r.ret20 != null && r.ret20 >= 2.0)) return false;
      return true;
    });

    const sD = calcStats(filtered.map(r => r.retDay));
    const sN = calcStats(filtered.map(r => r.retNext));
    const s5 = calcStats(filtered.map(r => r.ret5));
    const s20 = calcStats(filtered.map(r => r.ret20));

    return `
      <div class="card">
        <h2>🔍 個股短／中／長期投資週期診斷中心（跨模型實證追蹤）</h2>
        <p style="font-size:0.86rem;color:var(--muted);margin-top:0">
          彙整各模型選出的個股於 <b>當沖（T日）</b>、<b>隔日沖（T+1）</b>、<b>中期（週／5日）</b> 與 <b>長期（月／20日）</b> 四個時段的真實報酬表現，協助判斷該股最適合的操作週期。
        </p>
        <div class="filter-bar">
          <label style="font-size:0.84rem;font-weight:600">個股／模型搜尋：</label>
          <input type="text" id="diagInput" value="${esc(diagQuery)}" placeholder="輸入代號、股名或模型（如 2603、長榮、聚陽）" style="min-width:240px">
          <select id="diagSel">
            <option value="all" ${diagHorizon==='all'?'selected':''}>顯示全部週期</option>
            <option value="short" ${diagHorizon==='short'?'selected':''}>⚡ 僅看短期強勢（當沖／隔日沖 >= 1.5%）</option>
            <option value="mid" ${diagHorizon==='mid'?'selected':''}>📈 僅看中期強勢（5日 >= 2.0%）</option>
            <option value="long" ${diagHorizon==='long'?'selected':''}>🏦 僅看長期強勢（20日 >= 2.0%）</option>
          </select>
          <button class="btn" id="diagClear">清除篩選</button>
        </div>
        <div class="kpi-grid">
          <div class="kpi-box"><div class="kpi-lbl">⚡ 當沖平均 (T日)</div><div class="kpi-val ${cls(sD.avg)}">${pct(sD.avg)}</div><div class="kpi-sub">勝率 ${sD.win!=null?fmt(sD.win,1)+'%':'—'} (${sD.cnt}筆)</div></div>
          <div class="kpi-box"><div class="kpi-lbl">🚀 隔日沖平均 (T+1)</div><div class="kpi-val ${cls(sN.avg)}">${pct(sN.avg)}</div><div class="kpi-sub">勝率 ${sN.win!=null?fmt(sN.win,1)+'%':'—'} (${sN.cnt}筆)</div></div>
          <div class="kpi-box"><div class="kpi-lbl">📈 中期週平均 (5日)</div><div class="kpi-val ${cls(s5.avg)}">${pct(s5.avg)}</div><div class="kpi-sub">勝率 ${s5.win!=null?fmt(s5.win,1)+'%':'—'} (${s5.cnt}筆)</div></div>
          <div class="kpi-box"><div class="kpi-lbl">🏦 長期月平均 (20日)</div><div class="kpi-val ${cls(s20.avg)}">${pct(s20.avg)}</div><div class="kpi-sub">勝率 ${s20.win!=null?fmt(s20.win,1)+'%':'—'} (${s20.cnt}筆)</div></div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>進榜日期</th>
                <th>推薦模型</th>
                <th>個股代號與名稱</th>
                <th class="num">目前價位</th>
                <th class="num">當沖</th>
                <th class="num">隔日沖</th>
                <th class="num">週 (5日)</th>
                <th class="num">月 (20日)</th>
                <th>投資週期診斷判定</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length ? filtered.map(r => `
                <tr>
                  <td><b>${esc(r.date)}</b></td>
                  <td><span class="badge">${r.modelIcon} ${esc(r.modelName)}</span></td>
                  <td><b>${esc(r.code)} ${esc(r.name)}</b></td>
                  ${pxCell(r.code, r)}
                  <td class="num ${cls(r.retDay)}"><b>${pct(r.retDay)}</b></td>
                  <td class="num ${cls(r.retNext)}"><b>${pct(r.retNext)}</b></td>
                  <td class="num ${cls(r.ret5)}"><b>${pct(r.ret5)}</b></td>
                  <td class="num ${cls(r.ret20)}"><b>${pct(r.ret20)}</b></td>
                  <td><span class="badge ${r.tag && (r.tag.includes('雙強')||r.tag.includes('中期')) ? 'b-bull' : (r.tag && r.tag.includes('拉回') ? 'b-bear' : 'b-gold')}">${esc(r.tag || '—')}</span></td>
                </tr>
              `).join('') : '<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:18px">查無符合條件之個股診斷資料</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderModelDetail(m) {
    if (m.status !== 'active') {
      return `
        <div class="card" style="text-align:center;padding:42px 20px">
          <div style="font-size:2.4rem;margin-bottom:8px">${m.icon}</div>
          <h2>${esc(m.name)} 模型 — 等待接入數據中</h2>
          <p style="color:var(--muted);max-width:520px;margin:8px auto 18px">
            請將「統一 JSON 規格書」提供給 ${esc(m.name)}，讓它產出當日大盤 4 週期預測與 Top 3 個股後，點擊上方「📥 貼上 / 匯入模型 JSON」即可立即點亮本頁並加入排行榜！
          </p>
          <button class="btn primary" onclick="document.getElementById('btnOpenImport').click()">立即匯入 ${esc(m.name)} JSON</button>
        </div>
      `;
    }
    const f = m.mktForecast || {};
    return `
      <div class="card">
        <h2>${m.icon} ${esc(m.name)} — 最新大盤四週期預測（目標日：${esc(f.targetDate)}）</h2>
        <div class="kpi-grid">
          <div class="kpi-box"><div class="kpi-lbl">當日預測</div><div class="kpi-val ${cls(f.dayPts)}">${pts(f.dayPts, 0)}</div></div>
          <div class="kpi-box"><div class="kpi-lbl">隔日預測</div><div class="kpi-val ${cls(f.nextPts)}">${pts(f.nextPts, 0)}</div></div>
          <div class="kpi-box"><div class="kpi-lbl">週預測 (5日)</div><div class="kpi-val ${cls(f.weekPts)}">${pts(f.weekPts, 0)}</div></div>
          <div class="kpi-box"><div class="kpi-lbl">月預測 (20日)</div><div class="kpi-val ${cls(f.monthPts)}">${pts(f.monthPts, 0)}</div></div>
        </div>
        <div style="padding:10px 14px;background:var(--panel-alt);border-radius:8px;font-size:0.86rem;color:var(--muted)">
          <b>盤勢核心診斷：</b>${esc(f.note)}
        </div>
      </div>

      <div class="card">
        <h2>${m.icon} ${esc(m.name)} — 今日精選 Top 3 個股 ＆ 短中長期操作建議</h2>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>順位</th><th>代號與名稱</th><th class="num">目前價位</th><th>低接區間</th><th>目標價</th><th>停損價</th><th>週期屬性診斷</th><th>入選理由</th></tr>
            </thead>
            <tbody>
              ${(m.top3Today || []).map(p => `
                <tr>
                  <td><b>#${p.rank}</b></td>
                  <td><b>${esc(p.code)} ${esc(p.name)}</b></td>
                  ${pxCell(p.code, p)}
                  <td>${esc(p.entry)}</td>
                  <td class="up"><b>${esc(p.target)}</b></td>
                  <td class="down">${esc(p.stop)}</td>
                  <td><span class="badge b-gold">${esc(p.horizonTag)}</span></td>
                  <td style="white-space:normal;min-width:220px;font-size:0.82rem;color:var(--muted)">${esc(p.reason)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      ${(() => {
        const sh = m.stockHistory || [];
        const stockCountMap = new Map();
        sh.forEach(r => {
          const k = r.code;
          if (!stockCountMap.has(k)) stockCountMap.set(k, {code: r.code, name: r.name, cnt: 0});
          stockCountMap.get(k).cnt += 1;
        });
        const stockOptions = [...stockCountMap.values()].sort((a, b) => b.cnt - a.cnt || a.code.localeCompare(b.code));
        const mq = modelStockQuery.trim().toLowerCase();
        const mFiltered = sh.filter(r => {
          if (modelStockPick && r.code !== modelStockPick) return false;
          if (mq && !(r.code + ' ' + r.name).toLowerCase().includes(mq)) return false;
          if (modelHorizon === 'short' && !((r.retDay != null && r.retDay >= 1.5) || (r.retNext != null && r.retNext >= 1.5))) return false;
          if (modelHorizon === 'mid' && !(r.ret5 != null && r.ret5 >= 2.0)) return false;
          if (modelHorizon === 'long' && !(r.ret20 != null && r.ret20 >= 2.0)) return false;
          return true;
        });
        const mD = calcStats(mFiltered.map(r => r.retDay));
        const mN = calcStats(mFiltered.map(r => r.retNext));
        const m5 = calcStats(mFiltered.map(r => r.ret5));
        const m20 = calcStats(mFiltered.map(r => r.ret20));
        return `
          <div class="card">
            <h2>歷史個股四時段實戰復盤（最新日期置頂）</h2>
            <div class="filter-bar">
              <label style="font-size:0.84rem;font-weight:600">個股篩選：</label>
              <input type="text" id="modelStockInput" value="${esc(modelStockQuery)}" placeholder="輸入代號或股名（如 1477、聚陽）" style="min-width:210px">
              <select id="modelStockSelect">
                <option value="">全部個股（共 ${sh.length} 筆）</option>
                ${stockOptions.map(o => `<option value="${esc(o.code)}" ${modelStockPick===o.code?'selected':''}>${esc(o.code)} ${esc(o.name !== o.code ? o.name : '')}（${o.cnt}次）</option>`).join('')}
              </select>
              <select id="modelHorizonSel">
                <option value="all" ${modelHorizon==='all'?'selected':''}>全部週期</option>
                <option value="short" ${modelHorizon==='short'?'selected':''}>⚡ 短期強勢（當沖／隔日沖 &gt;= 1.5%）</option>
                <option value="mid" ${modelHorizon==='mid'?'selected':''}>📈 中期強勢（5日 &gt;= 2.0%）</option>
                <option value="long" ${modelHorizon==='long'?'selected':''}>🏦 長期強勢（20日 &gt;= 2.0%）</option>
              </select>
              <button class="btn" id="modelFilterClear">清除篩選</button>
            </div>
            <div class="kpi-grid">
              <div class="kpi-box"><div class="kpi-lbl">⚡ 當沖平均 (T日)</div><div class="kpi-val ${cls(mD.avg)}">${pct(mD.avg)}</div><div class="kpi-sub">勝率 ${mD.win!=null?fmt(mD.win,1)+'%':'—'} (${mD.cnt}筆)</div></div>
              <div class="kpi-box"><div class="kpi-lbl">🚀 隔日沖平均 (T+1)</div><div class="kpi-val ${cls(mN.avg)}">${pct(mN.avg)}</div><div class="kpi-sub">勝率 ${mN.win!=null?fmt(mN.win,1)+'%':'—'} (${mN.cnt}筆)</div></div>
              <div class="kpi-box"><div class="kpi-lbl">📈 中期週平均 (5日)</div><div class="kpi-val ${cls(m5.avg)}">${pct(m5.avg)}</div><div class="kpi-sub">勝率 ${m5.win!=null?fmt(m5.win,1)+'%':'—'} (${m5.cnt}筆)</div></div>
              <div class="kpi-box"><div class="kpi-lbl">🏦 長期月平均 (20日)</div><div class="kpi-val ${cls(m20.avg)}">${pct(m20.avg)}</div><div class="kpi-sub">勝率 ${m20.win!=null?fmt(m20.win,1)+'%':'—'} (${m20.cnt}筆)</div></div>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr><th>進榜日期</th><th>順位</th><th>個股</th><th class="num">目前價位</th><th class="num">當沖</th><th class="num">隔日沖</th><th class="num">週 (5日)</th><th class="num">月 (20日)</th><th>診斷</th></tr>
                </thead>
                <tbody>
                  ${mFiltered.length ? mFiltered.map(r => `
                    <tr>
                      <td><b>${esc(r.date)}</b></td>
                      <td>#${r.rank}</td>
                      <td><b>${esc(r.code)} ${esc(r.name)}</b></td>
                      ${pxCell(r.code, r)}
                      <td class="num ${cls(r.retDay)}"><b>${pct(r.retDay)}</b></td>
                      <td class="num ${cls(r.retNext)}"><b>${pct(r.retNext)}</b></td>
                      <td class="num ${cls(r.ret5)}"><b>${pct(r.ret5)}</b></td>
                      <td class="num ${cls(r.ret20)}"><b>${pct(r.ret20)}</b></td>
                      <td><span class="badge">${esc(r.tag)}</span></td>
                    </tr>
                  `).join('') : '<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:18px">查無符合篩選條件之個股紀錄</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        `;
      })()}
    `;
  }

  function destroyTrendChart() {
    if (trendChart) {
      trendChart.destroy();
      trendChart = null;
    }
  }

  function parseMktTarget(h) {
    const raw = String((h && h.date) || '');
    const parts = raw.split('➔');
    const base = (parts[0] || '').trim();
    if (parts.length < 2) return {target: base, base: null};
    const nums = parts[1].trim().split('/');
    const mth = parseInt(nums[0], 10);
    const dd = parseInt(nums[1], 10);
    const by = parseInt(base.slice(0, 4), 10);
    const bm = parseInt(base.slice(5, 7), 10);
    const y = by + (mth < bm ? 1 : 0);
    return {target: `${y}-${String(mth).padStart(2, '0')}-${String(dd).padStart(2, '0')}`, base};
  }

  function getTrendColor(id, fallback, isDark) {
    const paletteDark = {
      actual:   '#f8fafc',
      gemini:   '#60a5fa',
      claude:   '#fb923c',
      muse:     '#c084fc',
      gpt:      '#4ade80',
      grok:     '#cbd5e1',
      deepseek: '#38bdf8',
      qwen:     '#a78bfa',
      mistral:  '#f97316',
      kimi:     '#22d3ee',
      glm:      '#34d399'
    };
    const paletteLight = {
      actual:   '#0f172a',
      gemini:   '#1d4ed8',
      claude:   '#c2410c',
      muse:     '#7e22ce',
      gpt:      '#15803d',
      grok:     '#475569',
      deepseek: '#0284c7',
      qwen:     '#6d28d9',
      mistral:  '#ea580c',
      kimi:     '#0891b2',
      glm:      '#059669'
    };
    const map = isDark ? paletteDark : paletteLight;
    return map[id] || fallback || (isDark ? '#e2e8f0' : '#334155');
  }

  function buildTrendData() {
    const seriesArr = Array.isArray(DATA.marketSeries) ? DATA.marketSeries : [];
    const closeByDate = new Map();
    const chgByDate = new Map();
    const prevCloseByDate = new Map();
    seriesArr.forEach((pt, idx) => {
      if (!pt || !pt.date) return;
      if (pt.close != null && !isNaN(pt.close)) closeByDate.set(pt.date, Number(pt.close));
      if (pt.chg != null && !isNaN(pt.chg)) chgByDate.set(pt.date, Number(pt.chg));
      if (idx > 0 && seriesArr[idx - 1].close != null) prevCloseByDate.set(pt.date, Number(seriesArr[idx - 1].close));
    });

    const settledSet = new Set();
    const forecastSet = new Set();
    const modelRecs = new Map();

    (DATA.models || []).forEach(m => {
      const mp = new Map();
      (m.mktHistory || []).forEach(h => {
        if (h.actualDay == null || h.predDay == null) return;
        const {target, base} = parseMktTarget(h);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(target)) return;
        settledSet.add(target);
        const bc = (base && closeByDate.has(base)) ? closeByDate.get(base) : (prevCloseByDate.has(target) ? prevCloseByDate.get(target) : null);
        const predChg = Number(h.predDay);
        mp.set(target, {
          predChg,
          predIndex: bc != null ? Math.round((bc + predChg) * 10) / 10 : null,
          baseClose: bc,
          actualDay: Number(h.actualDay),
          isForecast: false
        });
      });
      modelRecs.set(m.id, mp);
    });

    const settledDates = [...settledSet].sort();
    const latestSettled = settledDates.length ? settledDates[settledDates.length - 1] : null;
    const latestActualClose = (latestSettled && closeByDate.has(latestSettled))
      ? closeByDate.get(latestSettled)
      : (DATA.marketClose != null && !isNaN(DATA.marketClose) ? Number(DATA.marketClose) : null);

    (DATA.models || []).forEach(m => {
      const f = m.mktForecast;
      if (!f || !f.targetDate || f.dayPts == null || isNaN(f.dayPts)) return;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.targetDate)) return;
      if (!latestSettled || f.targetDate > latestSettled) {
        forecastSet.add(f.targetDate);
        const mp = modelRecs.get(m.id);
        const predChg = Number(f.dayPts);
        mp.set(f.targetDate, {
          predChg,
          predIndex: latestActualClose != null ? Math.round((latestActualClose + predChg) * 10) / 10 : null,
          baseClose: latestActualClose,
          actualDay: null,
          isForecast: true
        });
      }
    });

    const allDates = [...new Set([...settledDates, ...forecastSet])].sort();
    const visibleDates = trendRange === 'all'
      ? allDates
      : allDates.slice(-parseInt(trendRange, 10));

    const actualClose = visibleDates.map(d => closeByDate.has(d) ? closeByDate.get(d) : null);
    const actualChg = visibleDates.map(d => {
      if (chgByDate.has(d)) return chgByDate.get(d);
      for (const m of (DATA.models || [])) {
        const rec = modelRecs.get(m.id)?.get(d);
        if (rec && rec.actualDay != null) return rec.actualDay;
      }
      return null;
    });

    const modelCounts = {};
    (DATA.models || []).forEach(m => {
      const mp = modelRecs.get(m.id);
      let sCnt = 0, fCnt = 0;
      mp.forEach(r => { if (r.isForecast) fCnt += 1; else sCnt += 1; });
      modelCounts[m.id] = {settled: sCnt, forecast: fCnt};
    });

    return {
      allDates,
      settledDates,
      forecastSet,
      visibleDates,
      actualClose,
      actualChg,
      actualSettledCount: settledDates.filter(d => closeByDate.has(d)).length,
      modelRecs,
      modelCounts
    };
  }

  function ensureTrendVisible() {
    if (trendVisible) return;
    trendVisible = new Set(['actual', ...(DATA.models || []).map(m => m.id)]);
  }

  function renderTrend() {
    ensureTrendVisible();
    const td = buildTrendData();
    const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
    const models = DATA.models || [];
    const totalSeries = 1 + models.length;
    const allRangeStart = td.settledDates.length ? td.settledDates[0] : '—';
    const allRangeEnd = td.settledDates.length ? td.settledDates[td.settledDates.length - 1] : '—';
    const hasForecast = td.forecastSet.size > 0;
    const latestFc = hasForecast ? [...td.forecastSet].sort().slice(-1)[0] : null;
    const visStart = td.visibleDates.length ? td.visibleDates[0] : '—';
    const visEnd = td.visibleDates.length ? td.visibleDates[td.visibleDates.length - 1] : '—';

    const actualColor = getTrendColor('actual', null, isDark);
    const actualOn = trendVisible.has('actual');
    const chips = [
      `<button type="button" class="legend-chip is-actual ${actualOn ? '' : 'off'}" data-key="actual">
        <span class="legend-swatch thick" style="background:${actualColor}"></span>
        <span>📊 大盤實際走勢</span>
        <span class="legend-cnt">(${td.actualSettledCount}日)</span>
      </button>`,
      ...models.map(m => {
        const c = getTrendColor(m.id, m.color, isDark);
        const on = trendVisible.has(m.id);
        const cnt = td.modelCounts[m.id] || {settled: 0, forecast: 0};
        const dashStyle = m.id === 'grok' ? `border-top:2px dashed ${c};height:0;background:transparent` : `background:${c}`;
        return `<button type="button" class="legend-chip ${on ? '' : 'off'}" data-key="${esc(m.id)}" title="${esc(m.name)}：已結算 ${cnt.settled} 日${cnt.forecast ? ' ＋ 展望 ' + cnt.forecast + ' 日' : ''}">
          <span class="legend-swatch" style="${dashStyle}"></span>
          <span>${m.icon} ${esc(m.name)}</span>
          <span class="legend-cnt">(${cnt.settled}日)</span>
        </button>`;
      })
    ].join('');

    const hasChartLib = typeof window.Chart !== 'undefined';

    return `
      <div class="card">
        <h2>📈 大盤預測趨勢圖（${models.length} 家 AI 模型 ＋ 大盤實際走勢 ＝ 共 ${totalSeries} 條曲線）</h2>
        <div class="trend-toolbar">
          <div class="trend-group">
            <span class="trend-lbl">檢視模式</span>
            <button type="button" class="seg-btn ${trendMode === 'index' ? 'active' : ''}" data-mode="index">預測指數 vs 實際收盤</button>
            <button type="button" class="seg-btn ${trendMode === 'chg' ? 'active' : ''}" data-mode="chg">單日漲跌點數對照</button>
          </div>
          <div class="trend-group">
            <span class="trend-lbl">時間區間</span>
            <button type="button" class="seg-btn ${trendRange === '15' ? 'active' : ''}" data-range="15">近 15 日</button>
            <button type="button" class="seg-btn ${trendRange === '30' ? 'active' : ''}" data-range="30">近 30 日</button>
            <button type="button" class="seg-btn ${trendRange === 'all' ? 'active' : ''}" data-range="all">全部歷史</button>
          </div>
          <div class="trend-group">
            <span class="trend-lbl">快速篩選</span>
            <button type="button" class="seg-btn" data-preset="all">全選（${totalSeries} 條）</button>
            <button type="button" class="seg-btn" data-preset="actual">僅看大盤</button>
            <button type="button" class="seg-btn" data-preset="top3">只看前 3 名</button>
            <button type="button" class="seg-btn ${trendVisible.size === 0 ? 'active' : ''}" data-preset="none">全數取消</button>
          </div>
        </div>
        <div class="trend-ybar">
          <span class="trend-lbl">Y 軸範圍</span>
          <input type="number" step="any" id="trendYMin" class="y-inp" value="${esc(trendYMinInput)}" placeholder="自動" aria-label="Y 軸最小值">
          <span class="y-sep">～</span>
          <input type="number" step="any" id="trendYMax" class="y-inp" value="${esc(trendYMaxInput)}" placeholder="自動" aria-label="Y 軸最大值">
          <button type="button" class="seg-btn" id="btnTrendYApply">套用</button>
          <button type="button" class="seg-btn" id="btnTrendYFit">貼合目前曲線</button>
          <button type="button" class="seg-btn" id="btnTrendYReset">自動重設</button>
          ${(trendYMin != null || trendYMax != null) ? `<span class="y-tag">已鎖定：${trendYMin != null ? fmt(trendYMin, 0) : '自動'} ～ ${trendYMax != null ? fmt(trendYMax, 0) : '自動'}</span>` : ''}
          ${trendYErr ? `<span class="y-err">${esc(trendYErr)}</span>` : ''}
        </div>
        <div class="legend-bar" id="trendLegend">${chips}</div>
        <div class="chart-box">
          ${!hasChartLib
            ? '<div class="trend-empty">無法載入圖表元件 Chart.js（請檢查網路或 CDN 連線後重新整理頁面）。</div>'
            : trendVisible.size === 0
              ? '<div class="trend-empty">目前未選取任何曲線，請點選上方圖例加入要比較的曲線（例如「大盤實際走勢」搭配任意 AI 模型）。</div>'
              : '<canvas id="trendCanvas"></canvas>'}
        </div>
        <p class="trend-note">
          <b>對齊口徑與顯示區間：</b>目前圖表顯示 <b>${esc(visStart)} ～ ${esc(visEnd)}</b>（完整已結算區間 ${esc(allRangeStart)} ～ ${esc(allRangeEnd)}${latestFc ? '；含待結算展望日 ' + esc(latestFc) : ''}）。
          「預測指數 vs 實際收盤」模式以 <b>前一日真實收盤指數 ＋ 該 AI 預測 dayPts</b> 還原各模型目標收盤點位；
          「單日漲跌點數對照」模式直接對照 <b>AI 預測 dayPts</b> 與 <b>大盤實際漲跌點數</b>（含 0 軸虛線）。
          較晚加入或當日無預測之模型一律維持缺值斷開（不補 0、不偽造連線）。
        </p>
      </div>
    `;
  }

  function mountTrendChart() {
    destroyTrendChart();
    const canvas = $('trendCanvas');
    ensureTrendVisible();
    if (!canvas || typeof window.Chart === 'undefined' || trendVisible.size === 0) return;
    const td = buildTrendData();
    const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
    const gridColor = isDark ? 'rgba(148,163,184,0.16)' : 'rgba(100,116,139,0.18)';
    const tickColor = isDark ? '#cbd5e1' : '#475569';
    const zeroColor = isDark ? 'rgba(248,250,252,0.45)' : 'rgba(15,23,42,0.45)';

    const labels = td.visibleDates.map(d => {
      const mmdd = `${d.slice(5, 7)}/${d.slice(8, 10)}`;
      return td.forecastSet.has(d) ? `${mmdd}*` : mmdd;
    });

    const datasets = [];
    const actualArr = trendMode === 'index' ? td.actualClose : td.actualChg;
    if (trendVisible.has('actual')) {
      const c = getTrendColor('actual', null, isDark);
      datasets.push({
        label: '📊 大盤實際走勢',
        key: 'actual',
        data: actualArr,
        borderColor: c,
        backgroundColor: c,
        borderWidth: 3.2,
        pointRadius: 3.2,
        pointHoverRadius: 5.5,
        tension: 0.12,
        spanGaps: false,
        order: 0
      });
    }

    (DATA.models || []).forEach((m, idx) => {
      if (!trendVisible.has(m.id)) return;
      const c = getTrendColor(m.id, m.color, isDark);
      const mp = td.modelRecs.get(m.id);
      const ptsArr = td.visibleDates.map(d => {
        const rec = mp ? mp.get(d) : null;
        if (!rec) return null;
        return trendMode === 'index' ? rec.predIndex : rec.predChg;
      });
      datasets.push({
        label: `${m.icon} ${m.name}`,
        key: m.id,
        data: ptsArr,
        borderColor: c,
        backgroundColor: c,
        borderWidth: 1.8,
        borderDash: m.id === 'grok' ? [5, 3] : [],
        pointRadius: 2.5,
        pointHoverRadius: 5,
        tension: 0.12,
        spanGaps: false,
        order: idx + 1
      });
    });

    const zeroLinePlugin = {
      id: 'twArenaZeroLine',
      beforeDraw(chart) {
        if (trendMode !== 'chg') return;
        const yScale = chart.scales.y;
        if (!yScale || yScale.min > 0 || yScale.max < 0) return;
        const y = yScale.getPixelForValue(0);
        const {left, right} = chart.chartArea;
        const ctx = chart.ctx;
        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = zeroColor;
        ctx.lineWidth = 1.4;
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        ctx.restore();
      }
    };

    trendChart = new window.Chart(canvas.getContext('2d'), {
      type: 'line',
      data: {labels, datasets},
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: {duration: 220},
        interaction: {mode: 'index', intersect: false},
        plugins: {
          legend: {display: false},
          tooltip: {
            backgroundColor: isDark ? 'rgba(15,23,42,0.95)' : 'rgba(255,255,255,0.97)',
            titleColor: isDark ? '#f8fafc' : '#0f172a',
            bodyColor: isDark ? '#e2e8f0' : '#1e293b',
            borderColor: isDark ? '#334155' : '#cbd5e1',
            borderWidth: 1,
            padding: 10,
            boxPadding: 5,
            itemSort: (a, b) => (a.dataset.key === 'actual' ? -1 : b.dataset.key === 'actual' ? 1 : a.datasetIndex - b.datasetIndex),
            callbacks: {
              title: items => {
                if (!items.length) return '';
                const d = td.visibleDates[items[0].dataIndex];
                return d + (td.forecastSet.has(d) ? '（待結算展望）' : '');
              },
              label: item => {
                const v = item.parsed.y;
                if (v == null || isNaN(v)) return null;
                const dIdx = item.dataIndex;
                const d = td.visibleDates[dIdx];
                const act = actualArr[dIdx];
                if (item.dataset.key === 'actual') {
                  return trendMode === 'index'
                    ? ` ${item.dataset.label}: ${fmt(v, 2)} 點`
                    : ` ${item.dataset.label}: ${pts(v, 1)}`;
                }
                const valStr = trendMode === 'index' ? `${fmt(v, 1)} 點` : pts(v, 0);
                if (act == null || isNaN(act) || td.forecastSet.has(d)) {
                  return ` ${item.dataset.label}: ${valStr}（待結算）`;
                }
                const diff = v - act;
                return ` ${item.dataset.label}: ${valStr}（誤差 ${diff > 0 ? '+' : ''}${fmt(diff, 1)} 點）`;
              }
            }
          }
        },
        scales: {
          x: {
            ticks: {color: tickColor, maxRotation: 45, minRotation: 0, font: {size: 11}},
            grid: {color: gridColor}
          },
          y: Object.assign(
            {
              ticks: {
                color: tickColor,
                font: {size: 11},
                callback: v => trendMode === 'index' ? Number(v).toLocaleString('en-US') : `${v > 0 ? '+' : ''}${Number(v).toLocaleString('en-US')}`
              },
              grid: {color: gridColor}
            },
            trendYMin != null ? {min: trendYMin} : {},
            trendYMax != null ? {max: trendYMax} : {}
          )
        }
      },
      plugins: [zeroLinePlugin]
    });
  }

  function bindTrendEvents() {
    document.querySelectorAll('[data-mode]').forEach(btn => {
      btn.onclick = () => {
        if (btn.dataset.mode !== trendMode) {
          resetTrendYAxis();
          trendMode = btn.dataset.mode;
        }
        renderMain();
      };
    });
    document.querySelectorAll('[data-range]').forEach(btn => {
      btn.onclick = () => { trendRange = btn.dataset.range; renderMain(); };
    });
    const applyYAxis = () => {
      const rawMin = ($('trendYMin')?.value ?? '').trim();
      const rawMax = ($('trendYMax')?.value ?? '').trim();
      trendYMinInput = rawMin;
      trendYMaxInput = rawMax;
      const vMin = rawMin === '' ? null : Number(rawMin);
      const vMax = rawMax === '' ? null : Number(rawMax);
      if ((vMin !== null && !Number.isFinite(vMin)) || (vMax !== null && !Number.isFinite(vMax))) {
        trendYErr = '請輸入有效數字（或留空維持自動）';
        renderMain();
        return;
      }
      if (vMin !== null && vMax !== null && vMin >= vMax) {
        trendYErr = '最小值須小於最大值（已維持先前範圍）';
        renderMain();
        return;
      }
      trendYMin = vMin;
      trendYMax = vMax;
      trendYErr = '';
      renderMain();
    };
    const btnYApply = $('btnTrendYApply');
    if (btnYApply) btnYApply.onclick = applyYAxis;
    ['trendYMin', 'trendYMax'].forEach(id => {
      const el = $(id);
      if (el) {
        el.onkeydown = e => {
          if (e.key === 'Enter') { e.preventDefault(); applyYAxis(); }
        };
      }
    });
    const btnYFit = $('btnTrendYFit');
    if (btnYFit) {
      btnYFit.onclick = () => {
        ensureTrendVisible();
        const td = buildTrendData();
        const vals = [];
        if (trendVisible.has('actual')) {
          const arr = trendMode === 'index' ? td.actualClose : td.actualChg;
          arr.forEach(v => { if (v != null && Number.isFinite(v)) vals.push(v); });
        }
        (DATA.models || []).forEach(m => {
          if (!trendVisible.has(m.id)) return;
          const mp = td.modelRecs.get(m.id);
          td.visibleDates.forEach(d => {
            const rec = mp ? mp.get(d) : null;
            const v = rec ? (trendMode === 'index' ? rec.predIndex : rec.predChg) : null;
            if (v != null && Number.isFinite(v)) vals.push(v);
          });
        });
        if (!vals.length) {
          trendYErr = '目前無有效曲線資料可貼合';
          renderMain();
          return;
        }
        const lo = Math.min(...vals);
        const hi = Math.max(...vals);
        const pad = (hi - lo) > 0 ? (hi - lo) * 0.05 : Math.max(Math.abs(lo) * 0.05, trendMode === 'index' ? 100 : 50);
        const fitMin = Math.floor(lo - pad);
        const fitMax = Math.ceil(hi + pad);
        trendYMin = fitMin;
        trendYMax = fitMax > fitMin ? fitMax : fitMin + 1;
        trendYMinInput = String(trendYMin);
        trendYMaxInput = String(trendYMax);
        trendYErr = '';
        renderMain();
      };
    }
    const btnYReset = $('btnTrendYReset');
    if (btnYReset) {
      btnYReset.onclick = () => {
        resetTrendYAxis();
        renderMain();
      };
    }
    document.querySelectorAll('[data-preset]').forEach(btn => {
      btn.onclick = () => {
        const p = btn.dataset.preset;
        if (p === 'all') {
          trendVisible = new Set(['actual', ...(DATA.models || []).map(m => m.id)]);
        } else if (p === 'actual') {
          trendVisible = new Set(['actual']);
        } else if (p === 'top3') {
          const top3 = [...(DATA.models || [])]
            .filter(m => m.status === 'active')
            .sort((a, b) => calcModelScore(b) - calcModelScore(a))
            .slice(0, 3)
            .map(m => m.id);
          trendVisible = new Set(['actual', ...top3]);
        } else if (p === 'none') {
          trendVisible = new Set();
        }
        renderMain();
      };
    });
    document.querySelectorAll('#trendLegend .legend-chip').forEach(btn => {
      btn.onclick = () => {
        ensureTrendVisible();
        const k = btn.dataset.key;
        if (trendVisible.has(k)) trendVisible.delete(k);
        else trendVisible.add(k);
        renderMain();
      };
    });
  }

  function renderMain() {
    if (curTab !== 'trend') destroyTrendChart();
    if (curTab === 'overview') {
      $('mainBox').innerHTML = renderOverview();
    } else if (curTab === 'trend') {
      $('mainBox').innerHTML = renderTrend();
      bindTrendEvents();
      mountTrendChart();
    } else if (curTab === 'diagnosis') {
      $('mainBox').innerHTML = renderDiagnosis();
      $('diagInput').oninput = e => { diagQuery = e.target.value; renderMain(); $('diagInput').focus(); };
      $('diagSel').onchange = e => { diagHorizon = e.target.value; renderMain(); };
      $('diagClear').onclick = () => { diagQuery = ''; diagHorizon = 'all'; renderMain(); };
    } else {
      const m = DATA.models.find(x => x.id === curTab);
      $('mainBox').innerHTML = renderModelDetail(m);
      const inp = $('modelStockInput');
      if (inp) {
        inp.oninput = e => {
          const pos = e.target.selectionStart;
          modelStockQuery = e.target.value;
          renderMain();
          const el = $('modelStockInput');
          if (el) { el.focus(); el.setSelectionRange(pos, pos); }
        };
      }
      const sel = $('modelStockSelect');
      if (sel) sel.onchange = e => { modelStockPick = e.target.value; renderMain(); };
      const hSel = $('modelHorizonSel');
      if (hSel) hSel.onchange = e => { modelHorizon = e.target.value; renderMain(); };
      const clr = $('modelFilterClear');
      if (clr) clr.onclick = () => { modelStockQuery = ''; modelStockPick = ''; modelHorizon = 'all'; renderMain(); };
    }
  }

  async function boot() {
    try {
      const aRes = await fetch('data/arena.json', {cache: 'no-store'});
      if (!aRes.ok) throw new Error('arena.json HTTP ' + aRes.status);
      DATA = await aRes.json();
      const mRes = await fetch('data/meta.json', {cache: 'no-store'});
      META = mRes.ok ? await mRes.json() : null;
    } catch (err) { showBootError(err); return; }
    try {
      const saved = localStorage.getItem('tw_stock_arena_overrides');
      if (saved) {
        const ov = JSON.parse(saved);
        DATA.models = DATA.models.map(m => ov[m.id] ? Object.assign({}, m, ov[m.id], {status:'active'}) : m);
      }
    } catch (e) {}
    buildPriceMap();
    showAlertBanner();
    updateHdrMeta();
    renderNav();
    renderMain();
  }
  boot();
})();
