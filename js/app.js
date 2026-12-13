// 치앙마이 여행 일정 앱 (빌드 없는 정적 사이트)
(function () {
  "use strict";

  const $app = document.getElementById("app");
  const $title = document.getElementById("title");
  const $back = document.getElementById("back");
  const $sync = document.getElementById("sync");
  const S = window.Store;

  let TRIP = null;
  let placeById = {};
  let stayById = {};

  // ---------- 유틸 ----------
  const esc = (s) =>
    String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const mapUrl = (q) => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
  const mapLink = (q, label) =>
    q ? `<a class="maplink" href="${esc(mapUrl(q))}" target="_blank" rel="noopener">📍 ${esc(label || "지도")}</a>` : "";
  const need = (text) => `<span class="need">${esc(text || "확인 필요")}</span>`;
  const or = (v, fallback) => (v ? esc(v) : need(fallback));
  const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

  function params() {
    return new URLSearchParams(location.search);
  }

  // 현재 치앙마이 날짜·시간 (테스트용: ?now=2026-12-10T15:00)
  function nowInfo() {
    const p = params().get("now");
    if (p) {
      const [d, t] = p.split("T");
      return { date: d, time: (t || "09:00").slice(0, 5) };
    }
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: (TRIP && TRIP.meta.timezone) || "Asia/Bangkok",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false
    });
    const parts = Object.fromEntries(fmt.formatToParts(new Date()).map((x) => [x.type, x.value]));
    const hh = parts.hour === "24" ? "00" : parts.hour;
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${hh}:${parts.minute}` };
  }
  function dayDiff(a, b) {
    return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
  }
  function weekday(dateStr) {
    return new Date(dateStr + "T00:00:00Z").getUTCDay();
  }
  function shortLabel(dateStr) {
    const [, m, d] = dateStr.split("-").map(Number);
    return `${m}/${d}(${WEEK[weekday(dateStr)]})`;
  }

  let toastTimer = null;
  function toast(msg) {
    let el = document.querySelector(".toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "toast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.remove(), 1800);
  }

  // ---------- 공유 상태 헬퍼 ----------
  const isVisited = (id) => !!S.get("visited/" + id);
  const planChoice = () => S.get("plan1210", "");

  function checkRow({ key, checked, label, sub, del }) {
    return `<label class="check ${checked ? "is-done" : ""}">
      <input type="checkbox" data-check="${esc(key)}" ${checked ? "checked" : ""}>
      <span class="box"></span>
      <span class="grow"><span class="label">${label}</span>${sub ? `<div class="tiny muted">${sub}</div>` : ""}</span>
      ${del ? `<button class="del" data-del="${esc(del)}" aria-label="삭제">×</button>` : ""}
    </label>`;
  }

  // ---------- 일정 렌더 ----------
  function getDay(date) {
    return TRIP.days.find((d) => d.date === date);
  }
  function getPlan(day, planId) {
    if (day.plans.length === 1) return day.plans[0];
    return day.plans.find((p) => p.id === planId) || day.plans[0];
  }

  function timelineHtml(items, highlightNext, nowTime) {
    let nextIdx = -1;
    if (highlightNext) {
      nextIdx = items.findIndex((it) => /^\d{2}:\d{2}$/.test(it.time || "") && it.time >= nowTime);
    }
    return `<ul class="timeline">${items
      .map((it, i) => {
        const timed = /^\d{1,2}:\d{2}$/.test(it.time || "");
        return `<li class="${i === nextIdx ? "next" : ""}">
          <div class="t ${timed ? "" : "soft"}">${esc(it.time || "·")}</div>
          <div class="what">${esc(it.text)}${recHtml(it)}${i === nextIdx ? ' <span class="badge sun">다음</span>' : ""}${it.info ? `<div class="info">${esc(it.info)}</div>` : ""}${it.alt ? `<div class="alt">후보: ${esc(it.alt)}</div>` : ""}${it.shop ? `<button type="button" class="btn small shopbtn" data-shoplist="${esc(JSON.stringify(it.shop))}">🛍 살 것 보기 (${it.shop.reduce((n, x) => n + (x.ids ? x.ids.length : 1), 0)})</button>` : ""}
            ${it.q ? `<div class="links">${mapLink(it.q)}</div>` : ""}
          </div>
        </li>`;
      })
      .join("")}</ul>`;
  }

  function routeHtml(route) {
    if (!route || !route.length) return "";
    return `<ol class="route">${route
      .map((r) => {
        const ps = (r.places || []).map((id) => placeById[id]).filter(Boolean);
        const allDone = ps.length > 0 && ps.every((p) => isVisited(p.id));
        const links = [];
        if (r.q) links.push(mapLink(r.q));
        ps.forEach((p) => {
          const v = isVisited(p.id);
          const maps = (p.maps || (p.q ? [{ q: p.q }] : [])).map((m) => mapLink(m.q, m.label || shortName(p.name))).join("");
          links.push(
            `<span class="pgroup">${maps || `<span class="pname">${esc(shortName(p.name))}</span>`}<button class="vchk ${v ? "on" : ""}" data-visit="${esc(p.id)}" aria-label="${esc(shortName(p.name))} 방문 체크">${v ? "✓ 다녀옴" : "체크"}</button></span>`
          );
        });
        return `<li class="${allDone ? "done" : ""}"><span class="rtext">${esc(r.text)}${recHtml(r)}</span>${
          links.length ? `<div class="links">${links.join("")}</div>` : ""
        }</li>`;
      })
      .join("")}</ol>`;
  }
  function shortName(name) {
    // "Roast8ry Lab (로스트리 랩)" → "로스트리 랩"
    const m = /\(([^)]+)\)\s*$/.exec(name);
    // 앞부분이 영어 이름일 때만 괄호 속 한국어 이름을 씀 ("아누산 시장 (나이트바자 근처)" → "아누산 시장")
    if (m && /[가-힣]/.test(m[1]) && !/[가-힣]/.test(name.slice(0, m.index))) return m[1];
    return name.replace(/\s*\(.*?\)\s*/g, " ").trim();
  }

  function planSeg(day, current, ctx) {
    if (day.plans.length < 2) return "";
    const chosen = planChoice();
    return `<div class="seg" role="tablist">${day.plans
      .map(
        (p) =>
          `<button role="tab" data-plan="${esc(p.id)}" data-ctx="${ctx}" class="${p.id === current ? "on" : ""}">${esc(p.id)}안${
            chosen === p.id ? " ✓" : ""
          }</button>`
      )
      .join("")}</div>`;
  }

  function dayBody(day, planId, opts) {
    const plan = getPlan(day, planId);
    const chosen = planChoice();
    let html = "";
    if (day.plans.length > 1) {
      html += planSeg(day, plan.id, opts.ctx);
      html += `<div class="card"><div class="row wrap"><h2 class="grow" style="margin:0">${esc(plan.name)}</h2>
        ${chosen === plan.id ? '<span class="badge">확정</span>' : `<button class="btn small" data-choose="${esc(plan.id)}">이 안으로 정하기</button>`}
        </div>${chosen && chosen !== plan.id ? `<p class="tiny muted" style="margin:6px 0 0">현재 ${esc(chosen)}안으로 정해져 있어요.</p>` : ""}
        ${!chosen ? '<p class="tiny muted" style="margin:6px 0 0">아직 미정. 정하면 두 사람 화면에 함께 표시돼요.</p>' : ""}
      </div>`;
    }
    html += `<div class="card"><h2>시간표</h2>${timelineHtml(plan.items, opts.highlight, opts.nowTime)}</div>`;
    if (plan.route && plan.route.length) {
      html += `<div class="card"><h2>가게 배치 <small class="muted tiny">누르면 방문 체크</small></h2>${routeHtml(plan.route)}</div>`;
    }
    if (day.notes && day.notes.length) {
      html += `<div class="card"><ul class="plain small">${day.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>`;
    }
    const stay = stayById[day.stay];
    if (stay) {
      html += `<div class="card"><div class="row"><div class="grow"><div class="tiny muted">오늘 밤 숙소</div>
        <b>${esc(stay.name)}</b> ${stay.booked ? '<span class="badge">예약 완료</span>' : '<span class="badge red">미예약</span>'}</div>
        <a class="btn small" href="#more/grab">주소 카드</a></div></div>`;
    }
    return html;
  }


  // ---------- 치앙마이 꾸밈 (도이수텝 산, 열대 잎, 콤로이 등불) ----------
  const LEAF = (x, y, r, s, fill, op) =>
    `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})" opacity="${op}">
      <path d="M0 0C26-22 78-26 120-4C80 22 30 24 0 0Z" fill="${fill}"/>
      <path d="M2 0C40-4 80-5 118-4" stroke="#ffffff" stroke-opacity=".55" stroke-width="2" fill="none"/>
      ${[24, 44, 64, 84].map((v) => `<path d="M${v} -3L${v + 14} -16M${v} -3L${v + 12} 11" stroke="#ffffff" stroke-opacity=".35" stroke-width="1.4"/>`).join("")}
    </g>`;
  const LANTERN = (x, y, s, op) =>
    `<g transform="translate(${x} ${y}) scale(${s})" opacity="${op}">
      <ellipse cx="0" cy="6" rx="16" ry="18" fill="#ffe7a3" opacity=".45"/>
      <path d="M-8 -6h16l3 20h-22z" fill="#ffd36e"/>
      <path d="M-8 -6h16" stroke="#f2a93b" stroke-width="2"/>
      <ellipse cx="0" cy="15" rx="5" ry="2.2" fill="#f7952f"/>
    </g>`;
  function decoHero() {
    return `<svg class="deco" viewBox="0 0 400 200" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      <circle cx="318" cy="96" r="30" fill="#fff3bf" opacity=".9"/>
      ${LANTERN(276, 70, 0.8, 0.95)}${LANTERN(300, 36, 0.6, 0.85)}${LANTERN(252, 30, 0.5, 0.75)}
      ${LEAF(318, 6, 40, 1.0, "#8fcf6e", 0.85)}${LEAF(362, 30, 80, 0.9, "#6dbb57", 0.8)}${LEAF(300, -6, 8, 0.75, "#b5e08f", 0.85)}
      <path d="M0 178C40 150 80 140 120 152S190 118 240 132 320 104 400 128V200H0Z" fill="#c9eaa6" opacity=".75"/>
      <path d="M0 190C60 168 110 166 160 176S260 150 310 160 370 154 400 162V200H0Z" fill="#9fd57e" opacity=".8"/>
    </svg>`;
  }
  function decoFoot() {
    return `<svg class="deco-foot" viewBox="0 0 400 70" aria-hidden="true">
      <path d="M0 58C50 40 90 36 140 44S230 22 280 32 360 26 400 36V70H0Z" fill="#d6efbd"/>
      <path d="M0 66C70 52 130 52 190 58S310 46 400 52V70H0Z" fill="#b5e08f"/>
      ${LANTERN(170, 16, 0.55, 0.8)}${LANTERN(200, 8, 0.75, 0.9)}${LANTERN(232, 18, 0.5, 0.75)}
      ${LEAF(10, 64, -50, 0.42, "#8fcf6e", 0.9)}${LEAF(392, 62, -130, 0.42, "#6dbb57", 0.9)}
    </svg><div class="deco-foot-text">Chiang Mai · December 2026</div>`;
  }

  // ---------- 탭: 오늘 ----------
  function viewToday() {
    const { date, time } = nowInfo();
    const { start, end } = TRIP.meta;
    let html = "";
    let showDate = date;
    if (date < start) {
      const n = dayDiff(date, start);
      showDate = start;
      html += `<section class="hero">${decoHero()}
        <div class="date">${esc(shortLabel(date))} · 치앙마이 시간 ${esc(time)}</div>
        <div class="big"><span class="dday">D-${n}</span>출국까지</div>
        <div class="sub">${esc(TRIP.meta.subtitle)} · 12/9 ~ 12/15</div>
      </section>`;
      html += prepSummaryCard();
    } else if (date > end) {
      html += `<section class="hero">${decoHero()}<div class="date">${esc(shortLabel(date))}</div>
        <div class="big">여행 끝! 수고했어요</div><div class="sub">사진 정리하면서 앨범 다시 듣기 🎧</div></section>
        <a class="btn" href="#schedule">지난 일정 보기</a>`;
      return html;
    } else {
      const dayNo = dayDiff(start, date) + 1;
      const day = getDay(date);
      html += `<section class="hero">${decoHero()}
        <div class="date">Day ${dayNo} · ${esc(day ? day.label : shortLabel(date))} · ${esc(time)}</div>
        <div class="big">${esc(day ? day.title : "")}</div>
        <div class="sub">${day && stayById[day.stay] ? "숙소: " + esc(stayById[day.stay].name) : ""}</div>
      </section>`;
    }

    html += weatherMini();

    const day = getDay(showDate);
    if (day) {
      if (showDate !== date) html += `<h3 class="section-title">첫날 일정 <small>${esc(day.label)}</small></h3>`;
      else html += `<h3 class="section-title">오늘 일정</h3>`;
      const pid = ui.todayPlan || planChoice() || "A";
      html += dayBody(day, pid, { highlight: showDate === date, nowTime: time, ctx: "today" });
    }

    html += `<h3 class="section-title">바로가기</h3>
      <div class="menu">
        <a href="#more/grab"><span class="ic">🚕</span><b>그랩 주소 카드</b></a>
        <a href="#more/fx"><span class="ic">💱</span><b>환율 계산</b></a>
        <a href="#more/thai"><span class="ic">🗣️</span><b>간단 태국어</b></a>
        <a href="#more/emergency"><span class="ic">🆘</span><b>긴급 연락처</b></a>
      </div>`;
    return html;
  }

  function prepSummaryCard() {
    const total = TRIP.prep.length;
    const done = TRIP.prep.filter((p) => prepDone(p)).length;
    const left = TRIP.prep.filter((p) => !prepDone(p)).slice(0, 4);
    return `<a class="card" href="#more/prep" style="display:block;text-decoration:none;color:inherit">
      <div class="row"><h2 class="grow" style="margin:0">여행 준비</h2><b>${done}/${total}</b></div>
      <div class="progress"><span style="width:${Math.round((done / total) * 100)}%"></span></div>
      ${left.length ? `<ul class="plain small" style="margin-top:10px">${left.map((p) => `<li>${esc(p.text)}</li>`).join("")}</ul>` : '<p class="small">모두 준비 완료!</p>'}
    </a>`;
  }

  // ---------- 탭: 일정 ----------
  function viewSchedule(arg) {
    const { date, time } = nowInfo();
    let sel = arg && getDay(arg) ? arg : ui.scheduleDay || (getDay(date) ? date : TRIP.days[0].date);
    ui.scheduleDay = sel;
    const chips = TRIP.days
      .map(
        (d) =>
          `<button class="chip ${d.date === sel ? "on" : ""} ${d.date === date ? "today" : ""}" data-day="${d.date}">${esc(d.label)}</button>`
      )
      .join("");
    const day = getDay(sel);
    const pid = ui.schedulePlan || planChoice() || "A";
    return `<div class="chips" id="daychips">${chips}</div>
      <div class="row" style="margin:4px 2px 10px"><h2 class="grow" style="margin:0;font-size:22px">${esc(day.title)}</h2>
      ${sel === date ? '<span class="badge warm">오늘</span>' : ""}</div>
      ${dayBody(day, pid, { highlight: sel === date, nowTime: time, ctx: "schedule" })}
      <div class="card"><h2>여행 원칙</h2><ul class="plain small">${TRIP.meta.principles.map((p) => `<li>${esc(p)}</li>`).join("")}</ul></div>`;
  }

  // ---------- 탭: 장소 ----------
  function viewPlaces() {
    const f = ui.placeFilter;
    const { date } = nowInfo();
    const cats = [{ id: "all", name: "전체" }];
    TRIP.categories.forEach((c) => {
      cats.push(c);
      if (c.id === "food") cats.push({ id: "michelin", name: "⭐ 미쉐린" });
    });
    const tripDays = TRIP.days.filter((d) => TRIP.places.some((p) => (p.days || []).includes(d.date)));
    const q = f.q || "";
    const list = TRIP.places.filter((p) => {
      if (f.cat === "michelin") { if (!p.michelin) return false; }
      else if (f.cat !== "all" && p.cat !== f.cat) return false;
      if (f.area !== "all" && !(p.areas || []).includes(f.area)) return false;
      if (f.day === "none" && (p.days || []).length) return false;
      if (f.day !== "all" && f.day !== "none" && !(p.days || []).includes(f.day)) return false;
      if (f.hideVisited && isVisited(p.id)) return false;
      if (f.onlyVisited && !isVisited(p.id)) return false;
      return true;
    });
    const shown = list.filter((p) => !q || placeMatch(placeText(p), q)).length;
    const usedAreas = TRIP.areaOrder.filter((a) => TRIP.places.some((p) => (p.areas || []).includes(a)));
    const visitedCount = TRIP.places.filter((p) => isVisited(p.id)).length;
    const catName = Object.fromEntries(TRIP.categories.map((c) => [c.id, c.name]));
    const checkDay = f.day !== "all" && f.day !== "none" ? f.day : date;

    let html = `<div class="searchbox"><input type="search" id="fq" enterkeyhint="search" autocomplete="off"
        placeholder="🔍 이름·메뉴·지역 검색 (예: 카오소이, 님만)" value="${esc(q)}" aria-label="검색"></div>
      <div class="chips">${cats
      .map((c) => `<button class="chip ${f.cat === c.id ? "on" : ""}" data-fcat="${c.id}">${esc(c.name)}</button>`)
      .join("")}</div>
      <div class="chips"><button class="chip ${f.day === "all" ? "on" : ""}" data-fday="all">모든 날짜</button>${tripDays
        .map((d) => `<button class="chip ${f.day === d.date ? "on" : ""} ${d.date === date ? "today" : ""}" data-fday="${d.date}">${esc(d.label)}</button>`)
        .join("")}<button class="chip ${f.day === "none" ? "on" : ""}" data-fday="none">대안·선택</button></div>
      <div class="row" style="margin-bottom:12px">
        <select class="select grow" id="farea" aria-label="지역">
          <option value="all">모든 지역</option>
          ${usedAreas.map((a) => `<option value="${esc(a)}" ${f.area === a ? "selected" : ""}>${esc(a)}</option>`).join("")}
        </select>
        <button class="chip" id="fnear" style="min-height:44px">📍 내 근처</button>
      </div>
      <div class="chips">
        <button class="chip ${f.onlyVisited ? "on" : ""}" id="fonly">✓ 간 곳만</button>
        <button class="chip ${f.hideVisited ? "on" : ""}" id="fhide">간 곳 숨기기</button>
      </div>
      <p class="small muted" style="margin:0 2px 10px"><span id="fnum">${shown}</span>곳 · 방문 ${visitedCount}/${TRIP.places.length}${
        f.cat === "michelin" ? " · 미쉐린 가이드 태국 2027 (빕구르망 = 가성비 맛집)" : f.cat !== "all" && TRIP.categoryNotes[f.cat] ? " · " + esc(TRIP.categoryNotes[f.cat]) : ""
      }</p>`;

    if (f.area !== "all" && list.length > 1) {
      const qs = list.filter((p) => p.q && (!q || placeMatch(placeText(p), q))).slice(0, 10).map((p) => p.q);
      if (qs.length > 1) {
        const dest = qs[qs.length - 1];
        const wps = qs.slice(0, -1);
        const origin = AREA_ORIGIN[f.area] ? "&origin=" + encodeURIComponent(AREA_ORIGIN[f.area]) : "";
        const url = "https://www.google.com/maps/dir/?api=1&travelmode=walking" + origin + "&destination=" +
          encodeURIComponent(dest) + "&waypoints=" + encodeURIComponent(wps.join("|"));
        html += `<a class="mapall" href="${url}" target="_blank" rel="noopener">🗺 ‘${esc(f.area)}’ ${qs.length}곳 지도에 찍어 보기</a>`;
      }
    }
    ui.geoList = list.filter((p) => p.lat && (!q || placeMatch(placeText(p), q)));
    const geo = list.filter((p) => p.lat && (!q || placeMatch(placeText(p), q)));
    if (geo.length) html += `<button class="mapall inapp" id="fmap">📍 지도로 한눈에 보기 (${geo.length}곳)</button>`;
    html += `<p class="empty" id="fempty" ${shown ? "hidden" : ""}>조건에 맞는 곳이 없어요.</p>`;
    html += list
      .map((p) => {
        const v = isVisited(p.id);
        const closedToday = (p.closed || []).includes(weekday(checkDay));
        const maps = p.maps || (p.q ? [{ q: p.q }] : []);
        const hide = q && !placeMatch(placeText(p), q);
        const line = p.menu ? p.menu : p.desc || "";
        return `<details class="card place ${v ? "visited" : ""}" data-pid="${esc(p.id)}" data-s="${esc(placeText(p))}" ${hide ? "hidden" : ""} ${openPlaces.has(p.id) ? "open" : ""}>
          <summary>
            <div class="ptop"><span class="name">${v ? "✓ " : ""}${esc(p.name)}</span><span class="chev" aria-hidden="true">›</span></div>
            <div class="meta">
              ${p.michelin ? `<span class="badge mich">⭐ ${esc(p.michelin)}</span>` : ""}
              ${p.rec ? '<span class="badge warm">추천·미예약</span>' : ""}
              ${f.cat === "all" || f.cat === "michelin" ? `<span class="badge gray">${esc(catName[p.cat] || "")}</span>` : ""}
              ${p.area ? `<span class="badge">${esc(p.area)}</span>` : '<span class="badge red">위치 확인 필요</span>'}
              ${p.dayText ? `<span class="badge sun">${esc(p.dayText)}</span>` : ""}
              ${closedToday ? `<span class="badge red">${esc(shortLabel(checkDay))} 휴무</span>` : ""}
            </div>
            ${line ? `<div class="pline">${p.menu ? "🍴 " : ""}${esc(line)}</div>` : ""}
            ${p.hours || p.walk ? `<div class="phours">${p.hours ? "🕒 " + esc(p.hours) : ""}${p.hours && p.walk ? " · " : ""}${p.walk ? "🚶 " + esc(p.walk) : ""}</div>` : ""}
          </summary>
          <div class="pbody">
            ${p.desc && p.menu ? `<div class="desc">${esc(p.desc)}</div>` : ""}
            ${"menu" in p && !p.menu ? '<div class="menu-line"><b>추천 메뉴</b> <span class="muted">확인 필요</span></div>' : ""}
            ${p.menu ? `<div class="menu-line"><b>추천 메뉴</b> ${esc(p.menu)}</div>` : ""}
            ${p.tip ? `<div class="tiny muted" style="margin-top:4px">💡 ${esc(p.tip)}</div>` : ""}
            <div class="tiny" style="margin-top:6px">🕒 ${p.hours ? esc(p.hours) : '<span class="muted">영업시간 확인 필요</span>'}</div>
            <div class="foot">
              ${maps.map((m) => mapLink(m.q, m.label)).join("")}
              <button class="visit ${v ? "on" : ""}" data-visit="${esc(p.id)}">${v ? "✓ 다녀옴" : "방문 체크"}</button>
            </div>
          </div>
        </details>`;
      })
      .join("");
    return html;
  }

  const openPlaces = new Set();
  document.addEventListener(
    "toggle",
    (e) => {
      const el = e.target;
      if (el.matches && el.matches("details.place")) {
        if (el.open) openPlaces.add(el.dataset.pid);
        else openPlaces.delete(el.dataset.pid);
      }
    },
    true
  );
  function recHtml(o) {
    if (o.booked) return ' <span class="badge">예약 완료</span>';
    return o.rec ? ` <span class="badge warm">추천·미예약</span>${o.price ? ` <span class="price">${esc(o.price)}</span>` : ""}` : "";
  }


  // ---- 앱 안 지도 (Leaflet + OpenStreetMap) ----
  function loadLeaflet() {
    if (window.L) return Promise.resolve();
    return new Promise((res, rej) => {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "vendor/leaflet/leaflet.css";
      document.head.appendChild(css);
      const s = document.createElement("script");
      s.src = "vendor/leaflet/leaflet.js";
      s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    });
  }
  const CAT_ICON = { food: "🍽", cafe: "☕", newcafe: "☕", dessert: "🍰", juice: "🥤", shop: "🛍", clothes: "👕", scent: "🌿", massage: "💆", jazz: "🎷" };
  async function openPlaceMap(places) {
    const wrap = document.createElement("div");
    wrap.className = "mapsheet";
    wrap.innerHTML = `<div class="maphead"><b>지도 (${places.length}곳)</b><button id="mapme">📍 내 위치</button><button id="mapclose">닫기</button></div><div id="pmap"></div>`;
    document.body.appendChild(wrap);
    wrap.querySelector("#mapclose").onclick = () => wrap.remove();
    try { await loadLeaflet(); } catch (e) { toast("지도를 불러오지 못했어요"); wrap.remove(); return; }
    const map = L.map(wrap.querySelector("#pmap"), { zoomControl: true });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
    const pts = [];
    const pin = (txt, cls) => L.divIcon({ className: "pin " + (cls || ""), html: `<span>${txt}</span>`, iconSize: null });
    places.forEach((p) => {
      const ll = [p.lat, p.lng]; pts.push(ll);
      const label = (CAT_ICON[p.cat] || "📍") + " " + esc(shortName(p.name));
      const gm = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(p.q || p.name);
      L.marker(ll, { icon: pin(label) }).addTo(map).bindPopup(
        `<b>${esc(p.name)}</b>${p.michelin ? " ⭐" + esc(p.michelin) : ""}<br>${p.hours ? "🕒 " + esc(p.hours) + "<br>" : ""}${p.walk ? "🚶 " + esc(p.walk) + "<br>" : ""}<a href="${gm}" target="_blank" rel="noopener">구글지도에서 열기</a>`
      );
    });
    (TRIP.mapAnchors || []).forEach((a) => {
      const ll = [a.lat, a.lng];
      if (pts.length && pts.some((p) => Math.abs(p[0] - a.lat) < 0.03 && Math.abs(p[1] - a.lng) < 0.03)) {
        L.marker(ll, { icon: pin(esc(a.name), "anchor"), zIndexOffset: 1000 }).addTo(map); pts.push(ll);
      }
    });
    if (pts.length > 1) map.fitBounds(pts, { padding: [40, 40] }); else map.setView(pts[0] || [18.787, 99.0], 16);
    let me = null;
    wrap.querySelector("#mapme").onclick = () => {
      if (!navigator.geolocation) return toast("위치를 쓸 수 없어요");
      navigator.geolocation.getCurrentPosition((pos) => {
        const ll = [pos.coords.latitude, pos.coords.longitude];
        if (me) me.setLatLng(ll); else me = L.circleMarker(ll, { radius: 8, color: "#fff", weight: 3, fillColor: "#1a73e8", fillOpacity: 1 }).addTo(map);
        map.setView(ll, 16);
      }, () => toast("위치 권한을 허용해 주세요"), { enableHighAccuracy: true, timeout: 10000 });
    };
  }

  // 지역 지도 보기 출발점 (내 위치 대신)
  const AREA_ORIGIN = {
    "나이트바자": "McDonald's Night Bazaar Chiang Mai Changklan Road",
    "님만해민": "One Nimman Chiang Mai",
    "올드시티": "Tha Phae Gate Chiang Mai",
    "강변": "McDonald's Night Bazaar Chiang Mai Changklan Road",
    "탄타라 주변": "Thantara Resort Chiang Mai"
  };
  // 지역 중심 좌표(대략). 가게별 좌표가 없어서 "가장 가까운 지역"으로 걸러줌
  const AREA_CENTER = {
    "님만해민": [18.7996, 98.9676],
    "올드시티": [18.788, 98.9867],
    "강변": [18.785, 99.001],
    "나이트바자": [18.7867, 98.9989],
    "탄타라 주변": [18.79, 99.05],
    "반캉왓·치앙마이대": [18.7766, 98.9486],
    "공항": [18.7668, 98.9626]
  };
  function kmBetween(a, b) {
    const R = 6371, r = Math.PI / 180;
    const dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function findNearArea() {
    if (!navigator.geolocation) return toast("이 기기에서는 위치를 쓸 수 없어요");
    toast("내 위치 확인 중…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const me = [pos.coords.latitude, pos.coords.longitude];
        let best = null, bestKm = Infinity;
        Object.entries(AREA_CENTER).forEach(([a, c]) => {
          const km = kmBetween(me, c);
          if (km < bestKm) { best = a; bestKm = km; }
        });
        if (!best || bestKm > 10) return toast("근처에 등록된 지역이 없어요");
        ui.placeFilter.area = best;
        saveFilter();
        toast(`지금 ‘${best}’ 근처예요 (약 ${bestKm.toFixed(1)}km)`);
      },
      () => toast("위치 권한을 허용해 주세요"),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  }

  function placeText(p) {
    const catName = (TRIP.categories.find((c) => c.id === p.cat) || {}).name || "";
    return [p.name, p.area, (p.areas || []).join(" "), catName, p.desc, p.menu, p.tip, p.dayText, p.michelin ? "미쉐린 michelin " + p.michelin : "", p.rec ? "추천 미예약" : ""]
      .filter(Boolean).join(" ").toLowerCase();
  }
  function placeMatch(text, q) {
    const flat = text.replace(/\s+/g, "");
    return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => text.includes(w) || flat.includes(w));
  }

  // ---------- 탭: 쇼핑 ----------
  function shopItems(g) {
    const base = g.items.map((it) => ({ id: g.id + "-" + it.id, text: it.text, ic: it.ic, img: it.img, photo: it.photo, custom: false }));
    const custom = S.get("shop/custom", {});
    const extra = Object.entries(custom)
      .filter(([, v]) => v && v.group === g.id)
      .sort((a, b) => (a[1].t || 0) - (b[1].t || 0))
      .map(([id, v]) => ({ id, text: v.text, custom: true }));
    return base.concat(extra);
  }
  function shopPhotoHtml(it) {
    const src = S.get("shop/img/" + it.id) || it.photo;
    return src ? `<img class="shopimg" src="${esc(src)}" alt="" data-bigimg="${esc(it.id)}">` : "";
  }
  // 사진을 작게 줄여서(가로 240px JPEG) 공유 저장소에 저장
  function saveShopImage(id, file) {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 240;
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        S.set("shop/img/" + id, c.toDataURL("image/jpeg", 0.7));
        toast("사진을 넣었어요");
        render();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function viewShopping() {
    const groups = TRIP.shopping.groups;
    let all = 0, done = 0;
    groups.forEach((g) => shopItems(g).forEach((it) => { all++; if (S.get("shop/done/" + it.id)) done++; }));
    let html = `<div class="card"><div class="row"><h2 class="grow" style="margin:0">선물 쇼핑</h2><b>${done}/${all}</b></div>
      <div class="progress"><span style="width:${all ? Math.round((done / all) * 100) : 0}%"></span></div>
      <p class="tiny muted" style="margin:8px 0 0">체크와 추가는 두 사람 휴대폰에 같이 반영돼요${S.status().status === "local" ? " (공유 설정 후)" : ""}.</p></div>`;
    html += groups
      .map((g) => {
        const items = shopItems(g);
        return `<section class="card">
          <h2>${esc(g.name)} ${g.qty ? `<span class="badge gray">${esc(g.qty)}</span>` : ""}</h2>
          <div class="tiny muted">${g.budget ? "예산 " + esc(g.budget) + "<br>" : ""}${g.where ? "살 곳: " + esc(g.where) : ""}${g.note ? "<br>" + esc(g.note) : ""}</div>
          <div style="margin-top:6px">${items
            .map((it) =>
              checkRow({
                key: "shop/done/" + it.id,
                checked: !!S.get("shop/done/" + it.id),
                label: `${shopPhotoHtml(it)}${it.ic ? `<span class="sic">${it.ic}</span>` : ""}${esc(it.text)}${
                  it.img ? ` <a class="photo" href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(it.img)}" target="_blank" rel="noopener">📷 사진</a>` : ""
                } <button type="button" class="photo add" data-pickimg="${esc(it.id)}">${S.get("shop/img/" + it.id) ? "사진 바꾸기" : "＋ 사진 넣기"}</button>`,
                del: it.custom ? it.id : ""
              })
            )
            .join("")}</div>
          <form class="addrow" data-addshop="${esc(g.id)}">
            <input name="text" placeholder="${esc(g.name)} 선물 추가" autocomplete="off" enterkeyhint="done">
            <button class="btn primary" type="submit">추가</button>
          </form>
        </section>`;
      })
      .join("");
    html += `<div class="card"><h2>쇼핑 메모</h2><ul class="plain small">${TRIP.shopping.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>
      <a class="btn" href="#places" data-gocat="scent" style="width:100%">향기 쇼핑 리스트 보기 →</a>`;
    return html;
  }

  // ---------- 더보기 ----------
  const MORE = [
    { id: "booking", ic: "🧳", name: "예약 정보" },
    { id: "grab", ic: "🚕", name: "그랩 주소 카드" },
    { id: "tours", ic: "🐘", name: "투어 정보" },
    { id: "weather", ic: "☀️", name: "날씨" },
    { id: "fx", ic: "💱", name: "환율 계산기" },
    { id: "emergency", ic: "🆘", name: "긴급 연락처" },
    { id: "prep", ic: "✅", name: "여행 준비" },
    { id: "tips", ic: "💡", name: "여행 팁" },
    { id: "thai", ic: "🗣️", name: "간단 태국어" },
    { id: "music", ic: "🎧", name: "여행 앨범" },
    { id: "sync", ic: "🔗", name: "공유 설정" }
  ];
  function viewMore() {
    return `<div class="banner">${decoHero()}<b>치앙마이 여행 도구함</b><div class="small muted">12월의 치앙마이 · 12/9 ~ 12/15</div></div><div class="menu">${MORE.map((m) => `<a href="#more/${m.id}"><span class="ic">${m.ic}</span><b>${esc(m.name)}</b></a>`).join("")}</div>`;
  }

  function editField(key, label, placeholder, opts) {
    const v = S.get(key, "");
    const tag = opts && opts.multiline ? "textarea" : "input";
    const extra = opts && opts.lang ? ` lang="${opts.lang}"` : "";
    const type = opts && opts.type ? ` type="${opts.type}"` : "";
    return `<div class="field"><label>${esc(label)}</label>${
      tag === "textarea"
        ? `<textarea data-field="${esc(key)}" placeholder="${esc(placeholder || "")}"${extra}>${esc(v)}</textarea>`
        : `<input data-field="${esc(key)}" value="${esc(v)}" placeholder="${esc(placeholder || "")}"${extra}${type} autocomplete="off">`
    }</div>`;
  }

  function viewBooking() {
    let html = `<h3 class="section-title" style="margin-top:4px">항공편</h3>`;
    html += TRIP.flights
      .map(
        (f) => `<div class="card"><div class="row wrap"><b class="grow">${esc(f.route)}</b><span class="badge">${esc(f.dateLabel)}</span></div>
        <div style="font-size:26px;font-weight:800;margin:4px 0">${esc(f.dep)} → ${esc(f.arr)}</div>
        <div class="small">${esc(f.airline)} · 편명 ${f.flightNo ? esc(f.flightNo) : need("확인 필요")}</div>
        ${f.note ? `<div class="small muted">${esc(f.note)}</div>` : ""}
        ${!f.flightNo ? editField("flightNo/" + f.id, "편명 메모 (직접 입력)", "예: 7C…") : ""}
      </div>`
      )
      .join("");
    html += `<div class="card"><ul class="plain small">${TRIP.flightInfo.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>`;
    html += `<h3 class="section-title">숙소 <small>2박 / 3박 / 1박</small></h3>`;
    html += TRIP.stays.map(stayCard).join("");
    html += `<div class="card"><ul class="plain small">${TRIP.stayNotes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>`;
    return html;
  }
  function copyBtn(text, label) {
    return text ? `<button type="button" class="copybtn" data-copy="${esc(text)}">📋 ${label || "복사"}</button>` : "";
  }
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    toast("복사했어요");
  }
  function stayAddress(st) {
    return st.address || S.get(`addr/${st.id}/en`, "");
  }
  function stayCard(st) {
    const addr = stayAddress(st);
    return `<div class="card">
      <div class="tiny muted">${esc(st.period)}</div>
      <div class="row wrap"><h2 class="grow" style="margin:0">${esc(st.name)}</h2>
        ${st.booked ? '<span class="badge">예약 완료</span>' : '<span class="badge red">미예약</span>'}</div>
      ${st.nameEn ? `<div class="small muted">${esc(st.nameEn)}</div>` : ""}
      <div class="small" style="margin-top:8px">
        <div>상태: ${esc(st.status)}</div>
        <div>지역: ${esc(st.area)}</div>
        <div>체크인: ${or(st.checkIn)}</div>
        <div>체크아웃: ${or(st.checkOut)}</div>
        <div>주소: ${addr ? esc(addr) + " " + copyBtn(addr) : need(st.booked ? "확인 필요" : "예약 후 입력")}</div>
        <div>전화: ${st.phone || S.get("contacts/" + st.id + "-phone") ? esc(st.phone || S.get("contacts/" + st.id + "-phone")) : need("확인 필요")}</div>
        ${st.booking ? `<div>예약 확인 정보: ${esc(st.booking)}</div>` : ""}
      </div>
      ${st.notes.length ? `<ul class="plain small" style="margin-top:8px">${st.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
      <div class="row wrap" style="margin-top:10px">
        ${st.mapQuery ? mapLink(st.mapQuery, "숙소 지도") : ""}
        ${(st.candidates || []).map((c) => mapLink(c.mapQuery, shortCand(c.name))).join("")}
      </div>
      ${(st.candidates || []).length ? `<ul class="plain tiny muted" style="margin-top:8px">${st.candidates.map((c) => `<li>${esc(c.name)}</li>`).join("")}</ul>` : ""}
    </div>`;
  }
  function shortCand(name) {
    return name.replace(/\s*\(.*\)\s*/, "").replace(/^(1순위|2순위|가성비)\s*/, "");
  }

  function viewGrab() {
    let html = `<p class="small muted" style="margin:0 2px 12px">그랩·볼트 기사에게 보여주세요. ‘크게 보기’를 누르면 화면 가득 표시돼요.</p>`;
    html += TRIP.stays
      .map((st) => {
        const en = stayAddress(st);
        const th = st.addressTh || S.get(`addr/${st.id}/th`, "");
        return `<div class="card grab">
          <div class="row"><div class="grow tiny muted">${esc(st.period)}</div>${st.booked ? "" : '<span class="badge red">미예약</span>'}</div>
          <div style="font-size:20px;font-weight:800">${esc(st.nameEn || st.name)} ${copyBtn(st.nameEn || st.name, "이름 복사")}</div>
          <div class="label">태국어 주소 ${copyBtn(th)}</div>
          <div class="th" lang="th">${th ? esc(th) : need("입력 필요")}</div>
          <div class="label">영어 주소 ${copyBtn(en)}</div>
          <div class="en">${en ? esc(en) : need(st.booked ? "확인 필요" : "예약 후 입력")}</div>
          <div class="row wrap" style="margin-top:12px">
            <button class="btn primary" data-big="${esc(st.id)}">크게 보기</button>
            ${st.mapQuery ? mapLink(st.mapQuery, "지도") : ""}
          </div>
          ${!st.addressTh ? editField(`addr/${st.id}/th`, "태국어 주소 입력 (숙소 예약 확인서·구글맵에서 복사)", "ที่อยู่ภาษาไทย", { lang: "th" }) : ""}
          ${!st.address ? editField(`addr/${st.id}/en`, "영어 주소 입력", "Address in English") : ""}
        </div>`;
      })
      .join("");
    return html;
  }
  function showBig(id) {
    const st = stayById[id];
    if (!st) return;
    const en = stayAddress(st);
    const th = st.addressTh || S.get(`addr/${st.id}/th`, "");
    const el = document.createElement("div");
    el.className = "fullscreen grab";
    el.innerHTML = `<button class="btn close" aria-label="닫기">닫기 ✕</button>
      <div style="font-size:26px;font-weight:800;margin-bottom:16px">${esc(st.nameEn || st.name)}</div>
      ${th ? `<div class="th" lang="th">${esc(th)}</div>` : `<div class="label">태국어 주소 ${need("입력 필요")}</div>`}
      ${en ? `<div class="en" style="margin-top:18px">${esc(en)}</div>` : ""}
      <div class="label" style="margin-top:22px">Please take us here. ขอบคุณค่ะ/ครับ</div>`;
    el.addEventListener("click", () => el.remove());
    document.body.appendChild(el);
  }

  function viewTours() {
    return (
      TRIP.tours
        .map(
          (t) => `<div class="card">
        <div class="tiny muted">${esc(t.type)}</div>
        <h2 style="margin:2px 0 6px">${esc(t.name)}</h2>
        ${t.desc ? `<p class="small" style="margin:0 0 6px">${esc(t.desc)}</p>` : ""}
        ${t.deadline ? `<div class="small">⏰ ${esc(t.deadline)}</div>` : ""}
        ${t.pickup ? `<div class="small">🚐 ${esc(t.pickup)}</div>` : ""}
        <div class="small">🔗 예약 링크: ${t.bookingUrl ? `<a href="${esc(t.bookingUrl)}" target="_blank" rel="noopener">열기</a>` : need("확인 필요")}</div>
        ${t.q ? `<div class="row wrap" style="margin-top:8px">${mapLink(t.q)}</div>` : ""}
      </div>`
        )
        .join("") +
      `<div class="card"><h2>메모</h2><ul class="plain small">${TRIP.tourNotes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>`
    );
  }

  // ---------- 날씨 (Open-Meteo) ----------
  const WMO = {
    0: ["☀️", "맑음"], 1: ["🌤️", "대체로 맑음"], 2: ["⛅", "구름 조금"], 3: ["☁️", "흐림"],
    45: ["🌫️", "안개"], 48: ["🌫️", "짙은 안개"],
    51: ["🌦️", "약한 이슬비"], 53: ["🌦️", "이슬비"], 55: ["🌧️", "강한 이슬비"],
    61: ["🌦️", "약한 비"], 63: ["🌧️", "비"], 65: ["🌧️", "강한 비"],
    66: ["🌧️", "어는 비"], 67: ["🌧️", "어는 비"],
    71: ["🌨️", "약한 눈"], 73: ["🌨️", "눈"], 75: ["❄️", "강한 눈"], 77: ["🌨️", "싸락눈"],
    80: ["🌦️", "소나기"], 81: ["🌧️", "소나기"], 82: ["⛈️", "강한 소나기"],
    85: ["🌨️", "눈 소나기"], 86: ["🌨️", "눈 소나기"],
    95: ["⛈️", "뇌우"], 96: ["⛈️", "뇌우"], 99: ["⛈️", "강한 뇌우"]
  };
  const wmo = (c) => WMO[c] || ["🌡️", "알 수 없음"];
  let weather = S.local.get("weather", null);
  let weatherLoading = false;
  let weatherError = "";
  function loadWeather(force) {
    if (weatherLoading) return;
    if (!force && weather && Date.now() - weather.fetchedAt < 30 * 60 * 1000) return;
    weatherLoading = true;
    const { lat, lon, timezone } = TRIP.meta;
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max` +
      `&timezone=${encodeURIComponent(timezone)}&forecast_days=10`;
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then((data) => {
        weather = { data, fetchedAt: Date.now() };
        weatherError = "";
        S.local.set("weather", weather);
      })
      .catch((e) => {
        weatherError = "날씨를 불러오지 못했어요 (" + (e.message || e) + ")";
      })
      .finally(() => {
        weatherLoading = false;
        render();
      });
  }
  function fetchedLabel() {
    if (!weather) return "";
    const d = new Date(weather.fetchedAt);
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} 기준`;
  }
  function weatherMini() {
    loadWeather();
    if (!weather) {
      return `<a class="card" href="#more/weather" style="display:block;text-decoration:none;color:inherit">
        <div class="small muted">${weatherError ? esc(weatherError) : "치앙마이 날씨 불러오는 중…"}</div></a>`;
    }
    const c = weather.data.current || {};
    const d = weather.data.daily || {};
    const [ic, txt] = wmo(c.weather_code);
    return `<a class="card" href="#more/weather" style="display:block;text-decoration:none;color:inherit">
      <div class="wnow"><div class="ico">${ic}</div>
        <div class="grow"><div class="tiny muted">지금 치앙마이</div>
          <div><span style="font-size:28px;font-weight:800">${Math.round(c.temperature_2m)}°</span> <span class="small">${esc(txt)}</span></div>
          ${d.temperature_2m_max ? `<div class="tiny muted">오늘 최고 ${Math.round(d.temperature_2m_max[0])}° · 최저 ${Math.round(d.temperature_2m_min[0])}°</div>` : ""}
        </div><span class="muted">›</span></div></a>`;
  }
  function viewWeather() {
    loadWeather();
    let html = "";
    if (!weather) {
      html += `<div class="card"><p class="small">${weatherError ? esc(weatherError) : "불러오는 중…"}</p></div>`;
    } else {
      const c = weather.data.current || {};
      const d = weather.data.daily || {};
      const [ic, txt] = wmo(c.weather_code);
      html += `<div class="card"><div class="wnow"><div class="ico">${ic}</div><div>
          <div class="temp">${Math.round(c.temperature_2m)}°C</div>
          <div class="small">${esc(txt)} · 체감 ${Math.round(c.apparent_temperature)}°</div>
          <div class="tiny muted">습도 ${c.relative_humidity_2m}% · 바람 ${Math.round(c.wind_speed_10m)}km/h</div>
        </div></div></div>`;
      if (d.time) {
        html += `<div class="card"><h2>예보</h2><ul class="wdays">${d.time
          .map((t, i) => {
            const [di, dt] = wmo(d.weather_code[i]);
            const inTrip = t >= TRIP.meta.start && t <= TRIP.meta.end;
            return `<li class="${inTrip ? "trip" : ""}"><span class="d">${esc(shortLabel(t))}</span><span style="font-size:22px">${di}</span>
              <span class="small">${esc(dt)}${d.precipitation_probability_max && d.precipitation_probability_max[i] != null ? ` · 비 ${d.precipitation_probability_max[i]}%` : ""}</span>
              <span><span class="hi">${Math.round(d.temperature_2m_max[i])}°</span> <span class="lo">${Math.round(d.temperature_2m_min[i])}°</span></span></li>`;
          })
          .join("")}</ul><p class="tiny muted" style="margin:8px 0 0">초록 날짜는 여행 기간</p></div>`;
      }
      html += `<p class="tiny muted" style="margin:0 2px 8px">${esc(fetchedLabel())} · 데이터 Open-Meteo${weatherError ? " · " + esc(weatherError) : ""}</p>`;
    }
    html += `<button class="btn" id="wrefresh" style="width:100%">새로고침</button>`;
    const w = TRIP.tips.find((t) => t.title.startsWith("날씨"));
    if (w) html += `<div class="card" style="margin-top:12px"><h2>12월 평년 날씨</h2><ul class="plain small">${w.items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`;
    return html;
  }

  // ---------- 환율 ----------
  function viewFx() {
    const rate = Number(S.local.get("rate", TRIP.money.defaultRate)) || TRIP.money.defaultRate;
    const presets = [100, 200, 300, 500, 1000, 1600, 5000, 10000];
    return `<div class="card fx">
        <label class="unit" for="fxthb">바트 (฿)</label>
        <input id="fxthb" inputmode="decimal" placeholder="0" value="${esc(ui.fxThb || "")}">
        <div style="height:12px"></div>
        <label class="unit" for="fxkrw">원 (₩)</label>
        <input id="fxkrw" inputmode="numeric" placeholder="0" value="">
      </div>
      <div class="card"><div class="row"><label class="grow small" for="fxrate"><b>1바트 =</b></label>
        <input id="fxrate" inputmode="decimal" value="${rate}" style="width:90px;min-height:44px;border-radius:12px;border:1px solid var(--line);padding:6px 10px;text-align:right;font-weight:700">
        <span class="small">원</span></div>
        <p class="tiny muted" style="margin:6px 0 0">기본 40원. 바꾼 값은 이 휴대폰에만 저장돼요.</p></div>
      <div class="card"><h2>빠른 표</h2><ul class="wdays">${presets
        .map((b) => `<li style="grid-template-columns:1fr auto"><span>${b.toLocaleString("ko-KR")} 바트</span><b>${Math.round(b * rate).toLocaleString("ko-KR")} 원</b></li>`)
        .join("")}</ul></div>
      <div class="card"><h2>돈 메모</h2><ul class="plain small">${TRIP.money.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>`;
  }
  function bindFx() {
    const thb = document.getElementById("fxthb");
    const krw = document.getElementById("fxkrw");
    const rateEl = document.getElementById("fxrate");
    if (!thb) return;
    const rate = () => Number(String(rateEl.value).replace(/,/g, "")) || TRIP.money.defaultRate;
    const num = (v) => Number(String(v).replace(/[^\d.]/g, ""));
    const fromThb = () => {
      const v = num(thb.value);
      ui.fxThb = thb.value;
      krw.value = thb.value === "" ? "" : Math.round(v * rate()).toLocaleString("ko-KR");
    };
    thb.addEventListener("input", fromThb);
    krw.addEventListener("input", () => {
      const v = num(krw.value);
      thb.value = krw.value === "" ? "" : String(Math.round((v / rate()) * 100) / 100);
      ui.fxThb = thb.value;
    });
    rateEl.addEventListener("change", () => {
      const r = Number(String(rateEl.value).replace(/,/g, ""));
      if (r > 0) S.local.set("rate", r);
      render();
    });
    if (thb.value) fromThb();
  }

  // ---------- 긴급 연락처 ----------
  function viewEmergency() {
    return (
      TRIP.emergency
        .map((c) => {
          const phone = c.phone || S.get("contacts/" + c.id, "");
          return `<div class="card"><div class="row"><div class="grow"><b>${esc(c.name)}</b>
            <div style="font-size:24px;font-weight:800">${phone ? esc(phone) : need("확인 필요")}</div>
            ${c.note ? `<div class="tiny muted">${esc(c.note)}</div>` : ""}</div>
            ${phone ? `<a class="btn primary" href="tel:${esc(phone.replace(/[^\d+]/g, ""))}">전화</a>` : ""}</div>
            ${!c.phone ? editField("contacts/" + c.id, "번호 직접 입력 (공유됨)", "번호") : ""}
          </div>`;
        })
        .join("") +
      `<p class="tiny muted" style="margin:0 2px">trip-plan.md에 없는 번호는 지어내지 않고 ‘확인 필요’로 두었어요. 확인한 번호를 입력하면 두 사람에게 같이 보여요.</p>`
    );
  }

  // ---------- 여행 준비 ----------
  function prepDone(p) {
    const v = S.get("prep/" + p.id);
    return v === undefined ? !!p.default : !!v;
  }
  function viewPrep() {
    const { date } = nowInfo();
    const n = dayDiff(date, TRIP.meta.start);
    const total = TRIP.prep.length;
    const done = TRIP.prep.filter(prepDone).length;
    let html = `<div class="card"><div class="row"><h2 class="grow" style="margin:0">${n > 0 ? `<span class="dday">D-${n}</span>` : ""}출국 전 할 일</h2><b>${done}/${total}</b></div>
      <div class="progress"><span style="width:${Math.round((done / total) * 100)}%"></span></div>
      <div style="margin-top:8px">${TRIP.prep
        .map((p) => checkRow({ key: "prep/" + p.id, checked: prepDone(p), label: esc(p.text), sub: p.note ? esc(p.note) : "" }))
        .join("")}</div></div>`;
    html += `<div class="card"><h2>TDAC QR 코드</h2>
      <p class="small" style="margin:0">입국심사 때 이메일로 받은 QR코드를 보여주세요. 링크를 붙여넣어 두면 바로 열 수 있어요.</p>
      ${[1, 2]
        .map((i) => {
          const link = S.get("tdac/link" + i, "");
          const ok = /^https?:\/\//i.test(link);
          return `${editField("tdac/link" + i, "여행자 " + i + " QR 링크", "https://…", { type: "url" })}
            ${ok ? `<a class="btn primary small" style="margin-top:6px" href="${esc(link)}" target="_blank" rel="noopener">여행자 ${i} QR 열기</a>` : ""}`;
        })
        .join("")}
      <p class="tiny muted" style="margin:8px 0 0">공유 설정이 켜져 있으면 두 사람 모두에게 보여요. 이메일 캡처 사진을 휴대폰에 따로 저장해 두면 더 안전해요.</p></div>`;
    html += `<div class="card"><h2>짐 요약 (1인)</h2><ul class="plain small">${TRIP.packing.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      <p class="tiny muted" style="margin:8px 0 0">${esc(TRIP.prepNote)}</p></div>`;
    return html;
  }

  function viewTips() {
    return TRIP.tips
      .map((t) => `<div class="card"><h2>${esc(t.title)}</h2><ul class="plain small">${t.items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`)
      .join("");
  }
  function viewThai() {
    return `<div class="card">${TRIP.phrases
      .map(
        (p) => `<div class="phrase"><div class="small muted">${esc(p.ko)}</div><div class="say">${esc(p.say)}</div>
        <div class="th" lang="th">${esc(p.th)}</div>${p.note ? `<div class="tiny muted">${esc(p.note)}</div>` : ""}</div>`
      )
      .join("")}</div>`;
  }
  function viewMusic() {
    return (
      TRIP.albums
        .map((a) => {
          const q = encodeURIComponent(`${a.artist} ${a.title}`);
          return `<div class="card"><div class="badge ${a.when === "밤" ? "gray" : "sun"}">${esc(a.when)}</div>
          <h2 style="margin:8px 0 0">《${esc(a.title)}》</h2><div class="small">${esc(a.artist)} · ${esc(a.year)}</div>
          ${a.alt ? `<div class="small muted">${esc(a.alt)}</div>` : ""}
          <div class="row wrap" style="margin-top:10px">
            <a class="maplink" target="_blank" rel="noopener" href="https://music.youtube.com/search?q=${q}">YouTube Music</a>
            <a class="maplink" target="_blank" rel="noopener" href="https://open.spotify.com/search/${q}">Spotify</a>
            <a class="maplink" target="_blank" rel="noopener" href="https://music.apple.com/kr/search?term=${q}">Apple Music</a>
          </div></div>`;
        })
        .join("") + `<p class="small muted" style="margin:0 2px">${esc(TRIP.albumNote)}</p>`
    );
  }
  function viewSync() {
    const st = S.status();
    const cfg = window.APP_CONFIG || {};
    const label = { local: "이 기기에만 저장 중", connecting: "연결 중…", online: "공유 연결됨", offline: "오프라인 (다시 연결되면 자동 반영)", error: "연결 오류" }[st.status];
    return `<div class="card"><h2>${esc(label)}</h2>
      ${st.message ? `<p class="small need">${esc(st.message)}</p>` : ""}
      <p class="small">${
        st.status === "local"
          ? "지금은 방문 체크·쇼핑 리스트·준비 체크가 이 휴대폰에만 저장돼요. 두 사람이 같이 보려면 Firebase 설정값을 config.js 에 넣어 주세요. (README.md의 ‘Firebase 설정’ 참고)"
          : "방문 체크, 쇼핑 리스트, 준비 체크, 입력한 주소·번호가 두 사람 휴대폰에 실시간으로 공유돼요."
      }</p>
      <div class="small muted">공유 방 이름: ${esc(cfg.roomId || "chiangmai2026")}</div></div>
      <div class="card"><h2>이 기기 데이터</h2>
      <p class="small">공유 연결 전 이 휴대폰에서 체크한 내용은, 처음 연결할 때 서버가 비어 있으면 자동으로 올라가요.</p>
      <button class="btn" id="reload">앱 새로고침</button></div>`;
  }

  // ---------- 라우팅 ----------
  const ui = Object.assign(
    { placeFilter: { cat: "all", area: "all", day: "all", hideVisited: false }, scheduleDay: "", schedulePlan: "", todayPlan: "", fxThb: "" },
    { placeFilter: Object.assign({ cat: "all", area: "all", day: "all", hideVisited: false }, S.local.get("placeFilter", {})) }
  );

  function route() {
    const h = (location.hash || "#today").slice(1);
    const [tab, sub] = h.split("/");
    return { tab: tab || "today", sub: sub || "" };
  }

  function render() {
    if (!TRIP) return;
    const active = document.activeElement;
    if (active && $app.contains(active) && (active.matches("input[data-field], textarea[data-field]") || active.closest(".addrow"))) {
      pendingRender = true; // 입력 중에는 다시 그리지 않음
      return;
    }
    pendingRender = false;
    const { tab, sub } = route();
    let html = "";
    let title = TRIP.meta.title;
    $back.hidden = true;
    if (tab === "today") html = viewToday();
    else if (tab === "schedule") { html = viewSchedule(sub); title = "날짜별 일정"; }
    else if (tab === "places") { html = viewPlaces(); title = "카페·맛집·쇼핑"; }
    else if (tab === "shopping") { html = viewShopping(); title = "쇼핑 리스트"; }
    else if (tab === "more") {
      const m = MORE.find((x) => x.id === sub);
      if (m) {
        title = m.name;
        $back.hidden = false;
        html = {
          booking: viewBooking, grab: viewGrab, tours: viewTours, weather: viewWeather, fx: viewFx,
          emergency: viewEmergency, prep: viewPrep, tips: viewTips, thai: viewThai, music: viewMusic, sync: viewSync
        }[sub]();
      } else {
        html = viewMore();
        title = "더보기";
      }
    } else html = viewToday();

    const y = window.scrollY;
    const sameView = render.lastKey === tab + "/" + sub;
    const chipScroll = [...document.querySelectorAll(".chips")].map((c) => c.scrollLeft);
    $app.innerHTML = html + decoFoot();
    $title.textContent = title;
    document.title = title === TRIP.meta.title ? title : `${title} · ${TRIP.meta.title}`;
    document.querySelectorAll(".tabbar a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
    if (sameView) {
      window.scrollTo(0, y);
      document.querySelectorAll(".chips").forEach((c, i) => (c.scrollLeft = chipScroll[i] || 0));
    } else {
      window.scrollTo(0, 0);
      const on = document.querySelector("#daychips .chip.on");
      if (on) on.scrollIntoView({ inline: "center", block: "nearest" });
    }
    render.lastKey = tab + "/" + sub;
    if (tab === "more" && sub === "fx") bindFx();
    renderSync();
  }
  let pendingRender = false;

  function renderSync() {
    const st = S.status().status;
    $sync.className = "sync " + st;
    $sync.textContent = { local: "이 기기에 저장", connecting: "연결 중", online: "공유 중", offline: "오프라인", error: "공유 오류" }[st];
  }

  // ---------- 이벤트 ----------
  document.addEventListener("click", (e) => {
    const cp = e.target.closest("[data-copy]");
    if (cp) {
      e.preventDefault();
      e.stopPropagation();
      copyText(cp.dataset.copy);
      return;
    }
    const pick = e.target.closest("[data-pickimg]");
    if (pick) {
      e.preventDefault();
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = "image/*";
      inp.onchange = () => inp.files && inp.files[0] && saveShopImage(pick.dataset.pickimg, inp.files[0]);
      inp.click();
      return;
    }
    const sl = e.target.closest("[data-shoplist]");
    if (sl) {
      e.preventDefault();
      let secs = JSON.parse(sl.dataset.shoplist);
      if (typeof secs[0] === "string") secs = [{ t: "", ids: secs }];
      const byId = {};
      TRIP.shopping.groups.forEach((g) => (g.items || []).forEach((it) => (byId[it.id] = Object.assign({ key: g.id + "-" + it.id, gname: g.name }, it))));
      const el = document.createElement("div");
      el.className = "fullscreen shoplist";
      el.innerHTML = `<button class="btn close" aria-label="닫기">닫기 ✕</button><h2 style="margin:44px 0 8px">살 것</h2>` +
        secs.map((sec) => `<h3 class="slsec">${esc(sec.t)}</h3>` +
          sec.ids.map((id) => byId[id]).filter(Boolean).map((it) => {
            const src = S.get("shop/img/" + it.key) || it.photo;
            const done = S.get("shop/done/" + it.key);
            return `<div class="slrow ${done ? "done" : ""}">${src ? `<img src="${esc(src)}" alt="">` : '<span class="noimg"></span>'}<span>${done ? "✓ " : ""}${esc(it.text)}<br><small class="muted">${esc(it.gname)}</small></span></div>`;
          }).join("")).join("");
      el.addEventListener("click", (ev) => { if (ev.target.closest(".close") || ev.target === el) el.remove(); });
      document.body.appendChild(el);
      return;
    }
    const big = e.target.closest("[data-bigimg]");
    if (big) {
      e.preventDefault();
      const el = document.createElement("div");
      el.className = "fullscreen";
      el.innerHTML = `<button class="btn close" aria-label="닫기">닫기 ✕</button><img src="${big.getAttribute("src")}" alt="" style="width:100%;border-radius:12px;margin-top:40px">`;
      el.addEventListener("click", () => el.remove());
      document.body.appendChild(el);
      return;
    }
    const t = e.target.closest("[data-visit],[data-day],[data-plan],[data-choose],[data-fcat],[data-fday],#fhide,#fonly,#fnear,[data-del],[data-big],#wrefresh,#reload,[data-gocat],#fmap");
    if (!t) return;
    if (t.dataset.visit) {
      e.preventDefault();
      const id = t.dataset.visit;
      const v = !isVisited(id);
      S.set("visited/" + id, v ? Date.now() : null);
      if (v) toast("✓ " + shortName(placeById[id].name) + " 다녀옴");
    } else if (t.dataset.day) {
      location.hash = "#schedule/" + t.dataset.day;
    } else if (t.dataset.plan) {
      if (t.dataset.ctx === "today") ui.todayPlan = t.dataset.plan;
      else ui.schedulePlan = t.dataset.plan;
      render();
    } else if (t.dataset.choose) {
      S.set("plan1210", t.dataset.choose);
      toast("12/10은 " + t.dataset.choose + "안으로!");
    } else if (t.dataset.fcat) {
      ui.placeFilter.cat = t.dataset.fcat;
      saveFilter();
    } else if (t.dataset.fday) {
      ui.placeFilter.day = t.dataset.fday;
      saveFilter();
    } else if (t.id === "fhide") {
      ui.placeFilter.hideVisited = !ui.placeFilter.hideVisited;
      if (ui.placeFilter.hideVisited) ui.placeFilter.onlyVisited = false;
      saveFilter();
    } else if (t.id === "fonly") {
      ui.placeFilter.onlyVisited = !ui.placeFilter.onlyVisited;
      if (ui.placeFilter.onlyVisited) ui.placeFilter.hideVisited = false;
      saveFilter();
    } else if (t.id === "fnear") {
      findNearArea();
    } else if (t.id === "fmap") {
      openPlaceMap(ui.geoList || []);
    } else if (t.dataset.del) {
      e.preventDefault();
      const id = t.dataset.del;
      const item = S.get("shop/custom/" + id);
      if (item && confirm(`‘${item.text}’ 삭제할까요?`)) {
        S.set("shop/custom/" + id, null);
        S.set("shop/done/" + id, null);
      }
    } else if (t.dataset.big) {
      showBig(t.dataset.big);
    } else if (t.id === "wrefresh") {
      loadWeather(true);
      toast("날씨 새로고침 중…");
    } else if (t.id === "reload") {
      location.reload();
    } else if (t.dataset.gocat) {
      ui.placeFilter = { cat: t.dataset.gocat, area: "all", day: "all", hideVisited: false };
      S.local.set("placeFilter", ui.placeFilter);
    }
  });
  function saveFilter() {
    S.local.set("placeFilter", ui.placeFilter);
    render();
  }

  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id !== "fq") return;
    ui.placeFilter.q = t.value.trim();
    S.local.set("placeFilter", ui.placeFilter);
    // 다시 그리지 않고 카드만 숨겨서 입력 중 키보드가 닫히지 않게 함
    const f = ui.placeFilter;
    let n = 0;
    document.querySelectorAll(".place[data-s]").forEach((a) => {
      const ok = !f.q || placeMatch(a.dataset.s || "", f.q);
      a.hidden = !ok;
      if (ok) n++;
    });
    const num = document.getElementById("fnum");
    if (num) num.textContent = n;
    const empty = document.getElementById("fempty");
    if (empty) empty.hidden = n > 0;
  });

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.matches("input[data-check]")) {
      S.set(t.dataset.check, t.checked ? true : false);
    } else if (t.matches("[data-field]")) {
      const v = t.value.trim();
      S.set(t.dataset.field, v || null);
      toast("저장했어요");
    } else if (t.id === "farea") {
      ui.placeFilter.area = t.value;
      saveFilter();
    }
  });
  document.addEventListener("focusout", () => {
    setTimeout(() => {
      if (pendingRender) render();
    }, 50);
  });
  document.addEventListener("submit", (e) => {
    const f = e.target.closest("[data-addshop]");
    if (!f) return;
    e.preventDefault();
    const input = f.querySelector("input");
    const text = input.value.trim();
    if (!text) return;
    const id = "x" + S.newId();
    input.value = "";
    input.blur();
    S.set("shop/custom/" + id, { group: f.dataset.addshop, text, t: Date.now() });
    toast("추가했어요");
  });

  $back.addEventListener("click", () => {
    if (history.length > 1) history.back();
    else location.hash = "#more";
  });
  $sync.addEventListener("click", () => (location.hash = "#more/sync"));
  window.addEventListener("hashchange", render);
  S.subscribe(render);

  // ---------- 시작 ----------
  function boot(data) {
    TRIP = data;
    placeById = Object.fromEntries(TRIP.places.map((p) => [p.id, p]));
    stayById = Object.fromEntries(TRIP.stays.map((s) => [s.id, s]));
    render();
    S.init();
  }

  fetch("data/trip.json", { cache: "no-cache" })
    .then((r) => {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then(boot)
    .catch((e) => {
      $app.innerHTML = `<div class="card"><h2>여행 데이터를 불러오지 못했어요</h2><p class="small">${esc(e.message)}</p>
        <p class="small muted">인터넷 연결을 확인하거나, 파일을 직접 열었다면 로컬 서버(python3 -m http.server)로 열어 주세요.</p></div>`;
    });

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").then((r) => r.update()).catch(() => {}));
    // 새 버전이 설치되면 한 번 새로고침해서 바로 반영
    let reloaded = false;
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || reloaded) return;
      reloaded = true;
      location.reload();
    });
    // 앱을 다시 열 때(백그라운드에서 돌아올 때)도 새 버전 확인
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") navigator.serviceWorker.getRegistration().then((r) => r && r.update());
    });
  }
})();
