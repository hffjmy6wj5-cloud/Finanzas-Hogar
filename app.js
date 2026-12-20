const API_URL = "https://script.google.com/macros/s/AKfycbyWs8XKSF5zvk_eDqnriI_rSuaIA6sWPqi8utTwskLABeFuVwsefwSrk17nBymEQ_4IoA/exec";

let state = {
  movimientos: [],
  presupuesto: [],
  pagosProgramados: [],
  objetivos: []
};

let partnerName = localStorage.getItem("partnerName") || "Vane 🤍";
let activeUser = localStorage.getItem("activeUser") || "Josué";
let wrappedMode = "mensual";
let recentTab = "Gasto";
let isActionBusy = false;

function fmtUSD(num) {
  return "$" + (Number(num) || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initUserSwitch();
  initNavigation();
  initModalBackdropClose();
  initSwipeRecent();
  initForms();
  setDefaultDates();
  loadData();
});

// 2. Cerrar modales al tocar fuera del cuadro
function initModalBackdropClose() {
  document.querySelectorAll(".modal").forEach(modal => {
    modal.addEventListener("click", e => {
      if (e.target === modal) {
        closeModal(modal.id);
      }
    });
  });
}

// 4. Swipe horizontal en Últimos Movimientos (Gastos <-> Ingresos)
function initSwipeRecent() {
  const card = document.getElementById("recentCard");
  let startX = 0;
  let startY = 0;

  card.addEventListener("touchstart", e => {
    startX = e.changedTouches[0].clientX;
    startY = e.changedTouches[0].clientY;
  }, { passive: true });

  card.addEventListener("touchend", e => {
    const endX = e.changedTouches[0].clientX;
    const endY = e.changedTouches[0].clientY;
    const diffX = endX - startX;
    const diffY = endY - startY;

    if (Math.abs(diffX) > 45 && Math.abs(diffX) > Math.abs(diffY)) {
      if (diffX < 0) {
        setRecentTab("Ingreso"); // Swipe derecha a izquierda -> Ingresos
      } else {
        setRecentTab("Gasto");   // Swipe izquierda a derecha -> Gastos
      }
    }
  }, { passive: true });
}

function setRecentTab(tab) {
  recentTab = tab;
  document.querySelectorAll(".swipe-tab").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === tab);
  });
  renderMovements();
}

function initUserSwitch() {
  const btn1 = document.getElementById("btnUser1");
  const btn2 = document.getElementById("btnUser2");
  btn2.textContent = partnerName;
  btn2.dataset.user = partnerName;

  if (activeUser !== "Josué") {
    activeUser = partnerName;
  }

  const updatePills = () => {
    btn1.classList.toggle("active", activeUser === "Josué");
    btn2.classList.toggle("active", activeUser === partnerName);
  };

  btn1.addEventListener("click", () => {
    activeUser = "Josué";
    localStorage.setItem("activeUser", activeUser);
    updatePills();
    checkInAppNotifications();
  });

  btn2.addEventListener("click", () => {
    activeUser = partnerName;
    localStorage.setItem("activeUser", activeUser);
    updatePills();
    checkInAppNotifications();
  });

  document.getElementById("btnEditPartner").addEventListener("click", () => {
    const nuevo = prompt("Nombre del segundo usuario:", partnerName);
    if (nuevo && nuevo.trim()) {
      const wasPartner = activeUser === partnerName;
      partnerName = nuevo.trim();
      localStorage.setItem("partnerName", partnerName);
      btn2.textContent = partnerName;
      btn2.dataset.user = partnerName;
      if (wasPartner) {
        activeUser = partnerName;
        localStorage.setItem("activeUser", activeUser);
      }
      updatePills();
      renderWrapped();
    }
  });

  updatePills();
  document.getElementById("btnRefresh").addEventListener("click", loadData);
}

function initNavigation() {
  document.querySelectorAll(".nav-item").forEach(btn => {
    btn.addEventListener("click", () => switchView(btn.dataset.target));
  });
}

function switchView(viewId) {
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  document.getElementById(viewId).classList.add("active");
  document.querySelectorAll(".nav-item").forEach(b => {
    b.classList.toggle("active", b.dataset.target === viewId);
  });
}

function setDefaultDates() {
  const next13 = new Date();
  next13.setDate(next13.getDate() + 13);
  const casheaInput = document.getElementById("casheaPrimeraFecha");
  if (casheaInput) casheaInput.value = next13.toISOString().split("T")[0];
}

async function loadData() {
  const loader = document.getElementById("loader");
  loader.classList.remove("hidden");
  try {
    const res = await fetch(API_URL);
    const json = await res.json();
    if (json.status === "ok") {
      state.movimientos = json.movimientos || [];
      state.presupuesto = json.presupuesto || [];
      state.pagosProgramados = json.pagosProgramados || [];
      state.objetivos = json.objetivos || [];
      renderAll();
      checkInAppNotifications();
    }
  } catch (err) {
    console.error("Error cargando datos:", err);
    alert("No se pudo conectar con Google Sheets. Verifica tu conexión.");
  } finally {
    loader.classList.add("hidden");
  }
}

async function postAction(payload) {
  const loader = document.getElementById("loader");
  loader.classList.remove("hidden");
  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (json.status === "ok") {
      await loadData();
      return true;
    }
  } catch (err) {
    console.error("Error enviando datos:", err);
    alert("Error al guardar en Google Sheets.");
  } finally {
    loader.classList.add("hidden");
  }
  return false;
}

// 5, 6 y 7. Notificaciones dentro de la app (movimientos de la pareja y vencimientos de mañana)
function checkInAppNotifications() {
  const banner = document.getElementById("notifBanner");
  const list = document.getElementById("notifList");
  const alerts = [];

  // A. Revisar pagos que vencen mañana
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().split("T")[0];

  state.pagosProgramados.forEach(p => {
    if (p.Estado === "Activo" && String(p.Proxima_Fecha) === tomorrowStr) {
      alerts.push(`⏰ <strong>Mañana vence:</strong> ${p.Nombre} (${fmtUSD(p.Monto_Cuota)})`);
    }
  });

  // B. Revisar movimientos recientes hechos por el OTRO usuario
  const seenKey = "seenMovs_" + activeUser;
  const seenList = JSON.parse(localStorage.getItem(seenKey) || "[]");

  state.movimientos.slice(0, 10).forEach(m => {
    const sig = `${m.Fecha}|${m.Usuario}|${m.Monto}|${m.Descripcion}`;
    if (m.Usuario !== activeUser && !seenList.includes(sig) && (m.Tipo === "Gasto" || m.Tipo === "Ingreso")) {
      const esJosue = String(m.Usuario).toLowerCase().includes("josu");
      const rol = esJosue ? "Tu esposo" : "Tu esposa";
      if (m.Tipo === "Ingreso") {
        alerts.push(`🎉 <strong>${rol} coronó ${fmtUSD(m.Monto)}</strong>`);
      } else {
        alerts.push(`💸 <strong>${rol} gastó ${fmtUSD(m.Monto)}</strong> en ${m.Descripcion || m.Categoria}`);
      }
    }
  });

  if (alerts.length > 0) {
    list.innerHTML = alerts.map(a => `<div>${a}</div>`).join("");
    banner.classList.remove("hidden");
  } else {
    banner.classList.add("hidden");
  }
}

function dismissNotifBanner() {
  const seenKey = "seenMovs_" + activeUser;
  const allSigs = state.movimientos.slice(0, 20).map(
    m => `${m.Fecha}|${m.Usuario}|${m.Monto}|${m.Descripcion}`
  );
  localStorage.setItem(seenKey, JSON.stringify(allSigs));
  document.getElementById("notifBanner").classList.add("hidden");
}

function renderAll() {
  renderSummaryAndBudget();
  renderDuePayments();
  renderMovements();
  renderGoalsAndBudgetEditor();
  populateGoalSelects();
  populateWrappedPeriods();
  renderWrapped();
}

function renderSummaryAndBudget() {
  const now = new Date();
  const currentMonth = now.toISOString().slice(0, 7);

  let totalIngresos = 0;
  let totalGastos = 0;
  let totalAhorro = 0;

  let mesIngresos = 0;
  let mesGastos = 0;
  let mesAhorro = 0;

  const gastoPorRubroMes = {
    Necesidad: 0,
    Deseo: 0,
    Objetivo: 0,
    Reserva: 0
  };

  state.movimientos.forEach(m => {
    const monto = Number(m.Monto) || 0;
    const fechaStr = String(m.Fecha || "");
    const esMesActual = fechaStr.startsWith(currentMonth);

    if (m.Tipo === "Ingreso") {
      totalIngresos += monto;
      if (esMesActual) mesIngresos += monto;
    } else if (m.Tipo === "Ahorro") {
      totalAhorro += monto;
      if (esMesActual) {
        mesAhorro += monto;
        if (String(m.Objetivo).toLowerCase().includes("emergencia")) {
          gastoPorRubroMes.Reserva += monto;
        } else {
          gastoPorRubroMes.Objetivo += monto;
        }
      }
    } else if (m.Tipo === "Gasto") {
      if (!m.Objetivo) {
        totalGastos += monto;
      }
      if (esMesActual) {
        mesGastos += monto;
        if (gastoPorRubroMes[m.Clasificacion] !== undefined) {
          gastoPorRubroMes[m.Clasificacion] += monto;
        }
      }
    }
  });

  const balanceDisponible = totalIngresos - totalGastos - totalAhorro;
  document.getElementById("totalBalance").textContent = fmtUSD(balanceDisponible);
  document.getElementById("monthIncome").textContent = fmtUSD(mesIngresos);
  document.getElementById("monthExpense").textContent = fmtUSD(mesGastos);
  document.getElementById("monthSaved").textContent = fmtUSD(mesAhorro);

  const budgetContainer = document.getElementById("budgetBars");
  budgetContainer.innerHTML = "";

  const rubros = state.presupuesto.length
    ? state.presupuesto
    : [
        { Rubro: "Necesidad", Porcentaje: 50 },
        { Rubro: "Deseo", Porcentaje: 25 },
        { Rubro: "Objetivo", Porcentaje: 15 },
        { Rubro: "Reserva", Porcentaje: 10 }
      ];

  rubros.forEach(r => {
    const pct = Number(r.Porcentaje) || 0;
    const asignado = (mesIngresos * pct) / 100;
    const usado = gastoPorRubroMes[r.Rubro] || 0;
    const ratio = asignado > 0 ? Math.min(100, Math.round((usado / asignado) * 100)) : 0;
    const isOver = asignado > 0 && usado > asignado;
    const isGoal = r.Rubro === "Objetivo" || r.Rubro === "Reserva";

    const item = document.createElement("div");
    item.innerHTML = `
      <div class="budget-item-head">
        <span><strong>${r.Rubro}</strong> (${pct}%)</span>
        <span>${fmtUSD(usado)} / ${fmtUSD(asignado)}</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill ${isOver ? "over" : isGoal ? "good" : ""}" style="width: ${ratio}%"></div>
      </div>
    `;
    budgetContainer.appendChild(item);
  });
}

function renderDuePayments() {
  const section = document.getElementById("duePaymentsSection");
  const list = document.getElementById("duePaymentsList");
  list.innerHTML = "";

  const limitDate = new Date();
  limitDate.setDate(limitDate.getDate() + 5);
  const limitStr = limitDate.toISOString().split("T")[0];

  const due = state.pagosProgramados.filter(
    p => p.Estado === "Activo" && String(p.Proxima_Fecha) <= limitStr
  );

  if (due.length === 0) {
    section.classList.add("hidden");
    return;
  }

  section.classList.remove("hidden");
  due.forEach(p => {
    const cuotasTxt = p.Cuotas_Restantes !== "" && p.Cuotas_Restantes != null
      ? ` • Quedan ${p.Cuotas_Restantes} cuotas`
      : " • Pago mensual";
    const row = document.createElement("div");
    row.className = "list-row";
    row.innerHTML = `
      <div class="row-main">
        <span class="row-title">${p.Nombre}</span>
        <span class="row-sub">Vence: ${p.Proxima_Fecha}${cuotasTxt}</span>
      </div>
      <div class="row-right">
        <strong>${fmtUSD(p.Monto_Cuota)}</strong>
        <button class="confirm-pay-btn" onclick="confirmScheduledPayment(this, '${p.ID}')">Confirmar pago</button>
      </div>
    `;
    list.appendChild(row);
  });
}

async function confirmScheduledPayment(btn, id) {
  if (isActionBusy) return;
  if (!confirm(`¿Confirmar este pago como realizado por ${activeUser}?`)) return;
  isActionBusy = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Pagando...";
  }
  try {
    await postAction({
      action: "confirm_payment",
      ID: id,
      Usuario: activeUser
    });
  } finally {
    isActionBusy = false;
  }
}

async function deleteMovement(btn, row, desc, monto) {
  if (isActionBusy) return;
  if (!confirm(`¿Eliminar "${desc}" (${fmtUSD(monto)})?`)) return;
  isActionBusy = true;
  if (btn) btn.disabled = true;
  try {
    await postAction({
      action: "delete_movement",
      row: row
    });
  } finally {
    isActionBusy = false;
  }
}

function renderMovementRow(m) {
  const isIncome = m.Tipo === "Ingreso";
  const isSave = m.Tipo === "Ahorro";
  const sign = isIncome ? "+" : isSave ? "🎯 " : "-";
  const cls = isIncome ? "pos" : isSave ? "info" : "neg";
  const metaTag = m.Objetivo ? ` • ${m.Objetivo}` : "";
  const catTag = m.Categoria ? ` (${m.Categoria})` : "";
  const titulo = m.Descripcion || m.Categoria || "Movimiento";
  const safeDesc = titulo.replace(/'/g, "\\'").replace(/"/g, "&quot;");

  return `
    <div class="list-row">
      <div class="row-main">
        <span class="row-title">${titulo}</span>
        <span class="row-sub">${m.Usuario} • ${m.Clasificacion}${catTag}${metaTag} • ${m.Fecha}</span>
      </div>
      <div class="mov-right-group">
        <strong class="${cls}">${sign}${fmtUSD(m.Monto)}</strong>
        <button class="delete-row-btn" title="Borrar movimiento" onclick="deleteMovement(this, ${m._row}, '${safeDesc}', ${Number(m.Monto) || 0})">🗑️</button>
      </div>
    </div>
  `;
}

function renderMovements() {
  const recentEl = document.getElementById("recentMovements");
  const fullEl = document.getElementById("fullMovementsList");
  const schedEl = document.getElementById("allScheduledList");

  recentEl.innerHTML = "";
  fullEl.innerHTML = "";
  schedEl.innerHTML = "";

  // Filtrado por pestaña deslizable (Gastos vs Ingresos) en Inicio
  const filteredRecent = state.movimientos.filter(m => m.Tipo === recentTab).slice(0, 6);
  if (filteredRecent.length === 0) {
    recentEl.innerHTML = `<p class="helper-text" style="margin:4px 0;">Aún no hay ${recentTab === "Gasto" ? "gastos" : "ingresos"} registrados.</p>`;
  } else {
    filteredRecent.forEach(m => recentEl.insertAdjacentHTML("beforeend", renderMovementRow(m)));
  }

  // Historial completo
  state.movimientos.forEach(m => {
    fullEl.insertAdjacentHTML("beforeend", renderMovementRow(m));
  });

  // Pagos programados activos
  const activos = state.pagosProgramados.filter(p => p.Estado === "Activo");
  if (activos.length === 0) {
    schedEl.innerHTML = `<p class="helper-text">No tienes pagos fijos ni cuotas Cashea activas.</p>`;
  } else {
    activos.forEach(p => {
      const freqLabel = p.Frecuencia === "Mensual"
        ? `Día ${p.Valor_Frecuencia} de cada mes`
        : `Cada ${p.Valor_Frecuencia} días (${p.Cuotas_Restantes} cuotas rest.)`;
      schedEl.insertAdjacentHTML("beforeend", `
        <div class="list-row">
          <div class="row-main">
            <span class="row-title">${p.Nombre}</span>
            <span class="row-sub">Próximo: ${p.Proxima_Fecha} • ${freqLabel}</span>
          </div>
          <div class="row-right">
            <strong>${fmtUSD(p.Monto_Cuota)}</strong>
            <button class="confirm-pay-btn" onclick="confirmScheduledPayment(this, '${p.ID}')">Pagar</button>
          </div>
        </div>
      `);
    });
  }
}

function renderGoalsAndBudgetEditor() {
  const goalsEl = document.getElementById("goalsList");
  goalsEl.innerHTML = "";

  state.objetivos.forEach(g => {
    const ahorrado = Number(g.Ahorrado_USD) || 0;
    const meta = Number(g.Meta_USD) || 0;
    const pct = Number(g.Porcentaje_Logrado) || 0;
    const metaText = meta > 0 ? `de ${fmtUSD(meta)} (${pct}%)` : "Alcancía abierta";

    goalsEl.insertAdjacentHTML("beforeend", `
      <div class="goal-card-item">
        <div class="goal-top">
          <strong>${g.Objetivo}</strong>
          <span class="pos"><strong>${fmtUSD(ahorrado)}</strong> <small class="row-sub">${metaText}</small></span>
        </div>
        ${meta > 0 ? `
          <div class="progress-track">
            <div class="progress-fill good" style="width: ${Math.min(100, pct)}%"></div>
          </div>
        ` : ""}
        <div class="row-sub" style="margin-top:6px;">Sugerido al recibir ingreso: ${g.Porcentaje_Auto}%</div>
      </div>
    `);
  });

  const inputsEl = document.getElementById("budgetInputs");
  inputsEl.innerHTML = "";
  state.presupuesto.forEach(r => {
    inputsEl.insertAdjacentHTML("beforeend", `
      <div class="budget-edit-row">
        <label style="color:var(--text);font-size:14px;">${r.Rubro}</label>
        <input type="number" class="pct-input" data-rubro="${r.Rubro}" min="0" max="100" value="${r.Porcentaje}" required />
      </div>
    `);
  });
}

function populateGoalSelects() {
  const movSelect = document.getElementById("movGoalSelect");
  const depSelect = document.getElementById("depositGoalSelect");
  movSelect.innerHTML = `<option value="">No por ahora</option>`;
  depSelect.innerHTML = "";

  state.objetivos.forEach(g => {
    if (g.Estado !== "Completado") {
      movSelect.insertAdjacentHTML("beforeend", `<option value="${g.Objetivo}" data-pct="${g.Porcentaje_Auto}">${g.Objetivo} (${g.Porcentaje_Auto}% sugerido)</option>`);
      depSelect.insertAdjacentHTML("beforeend", `<option value="${g.Objetivo}">${g.Objetivo} (Actual: ${fmtUSD(g.Ahorrado_USD)})</option>`);
    }
  });
}

// --- WRAPPED MENSUAL Y ANUAL ---
function setWrappedMode(mode) {
  wrappedMode = mode;
  document.querySelectorAll(".wrap-mode-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.mode === mode);
  });
  document.getElementById("wrappedSelectLabel").textContent =
    mode === "mensual" ? "Selecciona el mes:" : "Selecciona el año:";
  populateWrappedPeriods();
  renderWrapped();
}

function formatMonthLabel(ym) {
  const meses = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
  const [y, m] = ym.split("-");
  const idx = parseInt(m, 10) - 1;
  return `${meses[idx] || m} ${y}`;
}

function populateWrappedPeriods() {
  const sel = document.getElementById("wrappedPeriodSelect");
  const prevVal = sel.value;
  const now = new Date();
  const currentYM = now.toISOString().slice(0, 7);
  const currentY = now.toISOString().slice(0, 4);

  const set = new Set();
  set.add(wrappedMode === "mensual" ? currentYM : currentY);

  state.movimientos.forEach(m => {
    const f = String(m.Fecha || "");
    if (wrappedMode === "mensual" && f.length >= 7) {
      set.add(f.slice(0, 7));
    } else if (wrappedMode === "anual" && f.length >= 4) {
      set.add(f.slice(0, 4));
    }
  });

  const sorted = Array.from(set).sort().reverse();
  sel.innerHTML = "";
  sorted.forEach(val => {
    const label = wrappedMode === "mensual" ? formatMonthLabel(val) : `Año ${val}`;
    sel.insertAdjacentHTML("beforeend", `<option value="${val}">${label}</option>`);
  });

  if (sorted.includes(prevVal)) {
    sel.value = prevVal;
  }
}

function renderWrapped() {
  const container = document.getElementById("wrappedContent");
  const period = document.getElementById("wrappedPeriodSelect").value;
  if (!period) return;

  const movs = state.movimientos.filter(m => String(m.Fecha || "").startsWith(period));
  const titleLabel = wrappedMode === "mensual" ? formatMonthLabel(period) : `Año ${period}`;

  if (movs.length === 0) {
    container.innerHTML = `
      <section class="card">
        <p class="helper-text" style="margin:0;">Aún no hay movimientos registrados en <strong>${titleLabel}</strong> para generar el cierre.</p>
      </section>
    `;
    return;
  }

  let ingresos = 0;
  let gastos = 0;
  let ahorrado = 0;
  let gastoMasAlto = null;

  const porCategoria = {};
  const porRubro = { Necesidad: 0, Deseo: 0, Objetivo: 0, Reserva: 0 };
  const porPersona = {};

  movs.forEach(m => {
    const monto = Number(m.Monto) || 0;
    const user = m.Usuario || "Josué";
    if (!porPersona[user]) porPersona[user] = { ing: 0, gas: 0, aho: 0 };

    if (m.Tipo === "Ingreso") {
      ingresos += monto;
      porPersona[user].ing += monto;
    } else if (m.Tipo === "Ahorro") {
      ahorrado += monto;
      porPersona[user].aho += monto;
      if (String(m.Objetivo).toLowerCase().includes("emergencia")) {
        porRubro.Reserva += monto;
      } else {
        porRubro.Objetivo += monto;
      }
    } else if (m.Tipo === "Gasto") {
      gastos += monto;
      porPersona[user].gas += monto;

      const cat = m.Categoria || "General";
      porCategoria[cat] = (porCategoria[cat] || 0) + monto;

      if (porRubro[m.Clasificacion] !== undefined) {
        porRubro[m.Clasificacion] += monto;
      }

      if (!gastoMasAlto || monto > Number(gastoMasAlto.Monto)) {
        gastoMasAlto = m;
      }
    }
  });

  const balanceNeto = ingresos - gastos - ahorrado;
  const tasaAhorro = ingresos > 0 ? Math.round((ahorrado / ingresos) * 100) : 0;

  const topCats = Object.entries(porCategoria).sort((a, b) => b[1] - a[1]);
  const catsHtml = topCats.length
    ? topCats.map(([cat, val]) => {
        const pct = gastos > 0 ? Math.round((val / gastos) * 100) : 0;
        return `
          <div style="margin-bottom:10px;">
            <div class="budget-item-head">
              <span><strong>${cat}</strong> (${pct}%)</span>
              <span>${fmtUSD(val)}</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      }).join("")
    : `<p class="helper-text">No hubo gastos en este período.</p>`;

  const rubrosHtml = Object.entries(porRubro).map(([rubro, val]) => {
    const pctReal = ingresos > 0 ? Math.round((val / ingresos) * 100) : 0;
    return `
      <div class="list-row">
        <span class="row-title">${rubro}</span>
        <span><strong>${fmtUSD(val)}</strong> <small class="row-sub">(${pctReal}% de ingresos)</small></span>
      </div>
    `;
  }).join("");

  const personasHtml = Object.entries(porPersona).map(([nombre, d]) => `
    <div class="goal-card-item">
      <div class="goal-top">
        <strong>${nombre}</strong>
        <span class="row-sub">Ahorró: <strong class="pos">${fmtUSD(d.aho)}</strong></span>
      </div>
      <div class="row-sub">Ingresos: <span class="pos">${fmtUSD(d.ing)}</span> • Gastos: <span class="neg">${fmtUSD(d.gas)}</span></div>
    </div>
  `).join("");

  const maxExpenseText = gastoMasAlto
    ? `${gastoMasAlto.Descripcion || gastoMasAlto.Categoria} (${fmtUSD(gastoMasAlto.Monto)} • ${gastoMasAlto.Usuario})`
    : "Sin gastos";

  container.innerHTML = `
    <section class="card">
      <div class="section-title">
        <h3>Resumen de ${titleLabel}</h3>
        <span class="badge">${movs.length} mov.</span>
      </div>
      <div class="wrap-kpi-grid">
        <div class="wrap-kpi">
          <span>Ingresos totales</span>
          <strong class="pos">${fmtUSD(ingresos)}</strong>
        </div>
        <div class="wrap-kpi">
          <span>Gastos totales</span>
          <strong class="neg">${fmtUSD(gastos)}</strong>
        </div>
        <div class="wrap-kpi">
          <span>Total ahorrado</span>
          <strong class="info">${fmtUSD(ahorrado)} (${tasaAhorro}%)</strong>
        </div>
        <div class="wrap-kpi">
          <span>Sobrante neto</span>
          <strong class="${balanceNeto >= 0 ? "pos" : "neg"}">${fmtUSD(balanceNeto)}</strong>
        </div>
      </div>
      <div class="highlight-box">
        <span class="row-sub">🔥 Mayor gasto del período</span>
        <div style="font-weight:700;margin-top:4px;">${maxExpenseText}</div>
      </div>
    </section>

    <section class="card">
      <div class="section-title">
        <h3>🏆 En qué gastaron más</h3>
      </div>
      ${catsHtml}
    </section>

    <section class="card">
      <div class="section-title">
        <h3>📊 Distribución real del dinero</h3>
      </div>
      <div class="stack-list">${rubrosHtml}</div>
    </section>

    <section class="card">
      <div class="section-title">
        <h3>👥 Balance por persona</h3>
      </div>
      <div class="stack-list">${personasHtml}</div>
    </section>
  `;
}

// --- MODALES, CASHEA EN GASTO Y BLOQUEO ANTI-DUPLICADOS ---
function openModal(id) {
  document.getElementById(id).classList.remove("hidden");
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}

function setMovementType(tipo) {
  document.getElementById("movTipo").value = tipo;
  document.querySelectorAll(".mov-type-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.tipo === tipo);
  });

  const expFields = document.getElementById("expenseFields");
  const incBox = document.getElementById("incomeGoalBox");

  if (tipo === "Ingreso") {
    expFields.classList.add("hidden");
    incBox.classList.remove("hidden");
    updateSuggestedGoalAmount();
  } else {
    expFields.classList.remove("hidden");
    incBox.classList.add("hidden");
  }
}

function setPaymentMode(mode) {
  document.getElementById("movFormaPago").value = mode;
  document.querySelectorAll(".pay-mode-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.pay === mode);
  });
  const casheaBox = document.getElementById("casheaSubBox");
  if (mode === "Cashea") {
    casheaBox.classList.remove("hidden");
    updateCasheaPreview();
  } else {
    casheaBox.classList.add("hidden");
  }
}

function toggleCasheaInitial() {
  const hasInit = document.getElementById("casheaHasInitial").value === "si";
  const wrap = document.getElementById("casheaInitialWrapper");
  const initInput = document.getElementById("casheaInicialMonto");
  if (hasInit) {
    wrap.classList.remove("hidden");
  } else {
    wrap.classList.add("hidden");
    initInput.value = 0;
  }
  updateCasheaPreview();
}

function updateCasheaPreview() {
  const total = Number(document.getElementById("movMonto").value) || 0;
  const hasInit = document.getElementById("casheaHasInitial").value === "si";
  const inicial = hasInit ? (Number(document.getElementById("casheaInicialMonto").value) || 0) : 0;
  const cuotas = Math.max(1, Number(document.getElementById("casheaCuotas").value) || 1);
  const restante = Math.max(0, total - inicial);
  const porCuota = restante / cuotas;

  const preview = document.getElementById("casheaCalcPreview");
  if (inicial > 0) {
    preview.textContent = `Inicial hoy: ${fmtUSD(inicial)} • ${cuotas} cuotas de ${fmtUSD(porCuota)} c/13 días`;
  } else {
    preview.textContent = `Sin inicial • ${cuotas} cuotas de ${fmtUSD(porCuota)} c/13 días`;
  }
}

function updateSuggestedGoalAmount() {
  const sel = document.getElementById("movGoalSelect");
  const wrapper = document.getElementById("goalAmountWrapper");
  const abonoInput = document.getElementById("movAbonoObjetivo");
  const monto = Number(document.getElementById("movMonto").value) || 0;

  if (!sel.value) {
    wrapper.classList.add("hidden");
    abonoInput.value = "";
    return;
  }

  wrapper.classList.remove("hidden");
  const opt = sel.options[sel.selectedIndex];
  const pct = Number(opt.dataset.pct) || 0;
  if (monto > 0 && pct > 0) {
    abonoInput.value = ((monto * pct) / 100).toFixed(2);
  }
}

// Helper que bloquea el botón de enviar hasta que termine de guardar
async function runFormWithLock(form, asyncWork) {
  if (isActionBusy) return;
  const btn = form.querySelector('button[type="submit"]');
  const origText = btn ? btn.textContent : "";
  isActionBusy = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Guardando...";
  }
  try {
    await asyncWork();
  } finally {
    isActionBusy = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }
}

function initForms() {
  document.getElementById("movMonto").addEventListener("input", () => {
    if (document.getElementById("movTipo").value === "Ingreso") {
      updateSuggestedGoalAmount();
    } else if (document.getElementById("movFormaPago").value === "Cashea") {
      updateCasheaPreview();
    }
  });

  document.getElementById("casheaInicialMonto").addEventListener("input", updateCasheaPreview);
  document.getElementById("casheaCuotas").addEventListener("input", updateCasheaPreview);

  // 1. Movimiento (Gasto Contado, Gasto Cashea o Ingreso)
  document.getElementById("formMovement").addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.target;
    await runFormWithLock(form, async () => {
      const tipo = document.getElementById("movTipo").value;
      const monto = Number(document.getElementById("movMonto").value);
      const desc = document.getElementById("movDescripcion").value.trim();

      if (tipo === "Gasto") {
        const formaPago = document.getElementById("movFormaPago").value;
        const clasif = document.getElementById("movClasificacion").value;
        const cat = document.getElementById("movCategoria").value;

        if (formaPago === "Cashea") {
          const hasInit = document.getElementById("casheaHasInitial").value === "si";
          const inicial = hasInit ? (Number(document.getElementById("casheaInicialMonto").value) || 0) : 0;
          const cuotas = Math.max(1, Number(document.getElementById("casheaCuotas").value) || 1);
          const primeraFecha = document.getElementById("casheaPrimeraFecha").value;

          if (inicial >= monto) {
            alert("La inicial no puede ser mayor o igual al monto total.");
            return;
          }
          if (!primeraFecha) {
            alert("Selecciona la fecha de la primera cuota.");
            return;
          }

          const ok = await postAction({
            action: "add_cashea_expense",
            Usuario: activeUser,
            Clasificacion: clasif,
            Categoria: cat,
            Descripcion: desc,
            Monto_Total: monto,
            Inicial: inicial,
            Cuotas: cuotas,
            Primera_Fecha: primeraFecha
          });

          if (ok) {
            form.reset();
            setMovementType("Gasto");
            setPaymentMode("Contado");
            toggleCasheaInitial();
            setDefaultDates();
            closeModal("modalMovement");
          }
          return;
        }

        // Gasto de Contado
        const ok = await postAction({
          action: "add_movement",
          Usuario: activeUser,
          Tipo: "Gasto",
          Clasificacion: clasif,
          Categoria: cat,
          Descripcion: desc,
          Monto: monto,
          Objetivo: clasif === "Reserva" ? "Fondo de Emergencia" : ""
        });
        if (ok) {
          form.reset();
          setMovementType("Gasto");
          closeModal("modalMovement");
        }
      } else {
        // Ingreso
        const goal = document.getElementById("movGoalSelect").value;
        const abono = Number(document.getElementById("movAbonoObjetivo").value) || 0;
        const ok = await postAction({
          action: "add_movement",
          Usuario: activeUser,
          Tipo: "Ingreso",
          Clasificacion: "Ingreso",
          Categoria: "Ingreso",
          Descripcion: desc,
          Monto: monto,
          Objetivo: goal,
          Abono_Objetivo: goal ? abono : 0
        });
        if (ok) {
          form.reset();
          setMovementType("Gasto");
          closeModal("modalMovement");
        }
      }
    });
  });

  // 2. Pago fijo mensual
  document.getElementById("formFixed").addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.target;
    await runFormWithLock(form, async () => {
      const dia = Number(document.getElementById("fixedDia").value);
      const now = new Date();
      let next = new Date(now.getFullYear(), now.getMonth(), dia);
      if (next < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
        next.setMonth(next.getMonth() + 1);
      }
      const nextStr = next.toISOString().split("T")[0];

      const ok = await postAction({
        action: "add_scheduled",
        Nombre: document.getElementById("fixedNombre").value.trim(),
        Clasificacion: document.getElementById("fixedClasificacion").value,
        Categoria: "Servicios",
        Monto_Cuota: Number(document.getElementById("fixedMonto").value),
        Frecuencia: "Mensual",
        Valor_Frecuencia: dia,
        Proxima_Fecha: nextStr,
        Cuotas_Restantes: ""
      });
      if (ok) {
        form.reset();
        closeModal("modalFixed");
      }
    });
  });

  // 3. Abonar directo a objetivo
  document.getElementById("formDepositGoal").addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.target;
    await runFormWithLock(form, async () => {
      const goal = document.getElementById("depositGoalSelect").value;
      const monto = Number(document.getElementById("depositGoalMonto").value);
      const nota = document.getElementById("depositGoalNota").value.trim();

      const ok = await postAction({
        action: "add_movement",
        Usuario: activeUser,
        Tipo: "Ahorro",
        Clasificacion: "Objetivo",
        Categoria: "Meta",
        Descripcion: nota || `Abono a ${goal}`,
        Monto: monto,
        Objetivo: goal
      });
      if (ok) {
        form.reset();
        closeModal("modalDepositGoal");
      }
    });
  });

  // 4. Crear nuevo objetivo
  document.getElementById("formNewGoal").addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.target;
    await runFormWithLock(form, async () => {
      const ok = await postAction({
        action: "add_goal",
        Objetivo: document.getElementById("newGoalNombre").value.trim(),
        Meta_USD: Number(document.getElementById("newGoalMeta").value),
        Ahorrado_USD: Number(document.getElementById("newGoalInicial").value),
        Porcentaje_Auto: Number(document.getElementById("newGoalPct").value)
      });
      if (ok) {
        form.reset();
        closeModal("modalNewGoal");
      }
    });
  });

  // 5. Guardar porcentajes de presupuesto
  document.getElementById("budgetForm").addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.target;
    await runFormWithLock(form, async () => {
      const items = [];
      let suma = 0;
      document.querySelectorAll(".pct-input").forEach(inp => {
        const val = Number(inp.value) || 0;
        suma += val;
        items.push({ Rubro: inp.dataset.rubro, Porcentaje: val });
      });

      if (suma !== 100) {
        alert(`Los porcentajes suman ${suma}%. Deben sumar exactamente 100%.`);
        return;
      }

      await postAction({
        action: "update_budget",
        items
      });
    });
  });
}