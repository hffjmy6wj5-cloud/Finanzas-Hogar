const API_URL = "https://script.google.com/macros/s/AKfycbyWs8XKSF5zvk_eDqnriI_rSuaIA6sWPqi8utTwskLABeFuVwsefwSrk17nBymEQ_4IoA/exec";

let state = {
  movimientos: [],
  presupuesto: [],
  pagosProgramados: [],
  objetivos: []
};

let activeUser = localStorage.getItem("deviceUser") || "";
let wrappedMode = "mensual";
let recentTab = "Gasto";
let dueTab = "vencidos";
let schedTab = "cashea";
let selectedSchedItem = null;
let isActionBusy = false;

function parseDecimal(val) {
  if (typeof val === "number") return isNaN(val) ? 0 : val;
  const cleaned = String(val || "")
    .trim()
    .replace(/\s+/g, "")
    .replace(/,/g, ".");
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

function fmtUSD(num) {
  return "$" + (Number(num) || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function getTodayYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDaysToYMD(ymdStr, daysToAdd) {
  const clean = String(ymdStr || "").slice(0, 10);
  if (!clean) return "";
  const d = new Date(clean + "T12:00:00");
  d.setDate(d.getDate() + daysToAdd);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

document.addEventListener("DOMContentLoaded", () => {
  initDeviceUser();
  initDecimalInputs();
  initNavigation();
  initModalBackdropClose();
  initSwipeGestures();
  initForms();
  setDefaultDates();
  loadData();
});

function initDeviceUser() {
  if (!activeUser) {
    openModal("modalUserSetup");
  } else {
    updateDeviceUserBadge();
  }
}

function openUserSetupModal() {
  openModal("modalUserSetup");
}

function selectDeviceUser(user) {
  activeUser = user;
  localStorage.setItem("deviceUser", user);
  updateDeviceUserBadge();
  closeModal("modalUserSetup");
  checkInAppNotifications();
}

function updateDeviceUserBadge() {
  const lbl = document.getElementById("currentDeviceUserLabel");
  if (lbl) lbl.textContent = "👤 " + (activeUser || "Josué");
}

function initDecimalInputs() {
  document.querySelectorAll('input[inputmode="decimal"]').forEach(inp => {
    inp.addEventListener("input", () => {
      inp.value = inp.value.replace(/[^0-9.,]/g, "");
    });
  });
}

function initModalBackdropClose() {
  document.querySelectorAll(".modal").forEach(modal => {
    modal.addEventListener("click", e => {
      if (e.target === modal) {
        if (modal.id === "modalUserSetup" && !activeUser) return;
        closeModal(modal.id);
      }
    });
  });
}

// Helper reutilizable para tarjetas con swipe horizontal entre 2 pestañas
function attachHorizontalCardSwipe(elementId, onSwipeLeft, onSwipeRight) {
  const el = document.getElementById(elementId);
  if (!el) return;
  let startX = 0;
  let startY = 0;

  el.addEventListener("touchstart", e => {
    startX = e.changedTouches[0].clientX;
    startY = e.changedTouches[0].clientY;
  }, { passive: true });

  el.addEventListener("touchend", e => {
    const endX = e.changedTouches[0].clientX;
    const endY = e.changedTouches[0].clientY;
    const diffX = endX - startX;
    const diffY = endY - startY;

    if (Math.abs(diffX) > 45 && Math.abs(diffX) > Math.abs(diffY)) {
      if (diffX < 0) {
        onSwipeLeft();
      } else {
        onSwipeRight();
      }
    }
  }, { passive: true });
}

function initSwipeGestures() {
  // 1. Últimos movimientos (Gastos <-> Ingresos)
  attachHorizontalCardSwipe(
    "recentCard",
    () => setRecentTab("Ingreso"),
    () => setRecentTab("Gasto")
  );
  // 2. Pagos vencidos (izq) <-> Pagos próximos 2d (der)
  attachHorizontalCardSwipe(
    "duePaymentsSection",
    () => setDueTab("proximos"),
    () => setDueTab("vencidos")
  );
  // 3. Historial Pagos Programados: Cashea (izq) <-> Pagos Fijos (der)
  attachHorizontalCardSwipe(
    "scheduledHistoryCard",
    () => setSchedTab("fijos"),
    () => setSchedTab("cashea")
  );
}

function setRecentTab(tab) {
  recentTab = tab;
  document.querySelectorAll(".recent-tab").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === tab);
  });
  const mainBtnLbl = document.getElementById("btnMainMovLabel");
  if (mainBtnLbl) {
    mainBtnLbl.textContent = tab === "Ingreso" ? "Registrar Ingreso" : "Registrar Gasto";
  }
  renderMovements();
}

function setDueTab(tab) {
  dueTab = tab;
  document.querySelectorAll(".due-tab").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === tab);
  });
  renderDuePayments();
}

function setSchedTab(tab) {
  schedTab = tab;
  document.querySelectorAll(".sched-tab").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === tab);
  });
  renderMovements();
}

function openMovementModal() {
  setDefaultDates();
  setMovementType(recentTab);
  openModal("modalMovement");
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
  const todayStr = getTodayYMD();
  const movFechaInput = document.getElementById("movFecha");
  if (movFechaInput) movFechaInput.value = todayStr;

  const casheaInput = document.getElementById("casheaPrimeraFecha");
  if (casheaInput) casheaInput.value = addDaysToYMD(todayStr, 14);
}

async function loadData() {
  const loader = document.getElementById("loader");
  loader.classList.remove("hidden");
  try {
    const res = await fetch(API_URL + "?t=" + Date.now());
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

async function sendTestPush() {
  const ok = await postAction({
    action: "test_notification",
    Usuario: activeUser || "Josué"
  });
  if (ok) {
    const expectedTopic = String(activeUser).toLowerCase().includes("josu")
      ? "finanzas_hogar_josue_2026"
      : "finanzas_hogar_vane_2026";
    alert(`Prueba enviada a tu canal personal (${expectedTopic}). Asegúrate de estar suscrito únicamente a ese tema en tu app ntfy.`);
  }
}

function checkInAppNotifications() {
  if (!activeUser) return;
  const banner = document.getElementById("notifBanner");
  const list = document.getElementById("notifList");
  const alerts = [];

  const inTwoDaysStr = addDaysToYMD(getTodayYMD(), 2);

  state.pagosProgramados.forEach(p => {
    if (p.Estado === "Activo" && String(p.Proxima_Fecha).slice(0, 10) === inTwoDaysStr) {
      alerts.push(`⏰ <strong>En 2 días vence:</strong> ${p.Nombre} (${fmtUSD(p.Monto_Cuota)})`);
    }
  });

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
  const currentMonth = getTodayYMD().slice(0, 7);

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

  let totalEnCredito = 0;
  state.pagosProgramados.forEach(p => {
    const esCashea = p.Categoria === "Cashea" || (p.Cuotas_Restantes !== "" && p.Cuotas_Restantes != null);
    if (p.Estado === "Activo" && esCashea) {
      const cuotas = Number(p.Cuotas_Restantes) || 0;
      const montoCuota = Number(p.Monto_Cuota) || 0;
      totalEnCredito += cuotas * montoCuota;
    }
  });

  const balanceDisponible = totalIngresos - totalGastos - totalAhorro;
  document.getElementById("totalBalance").textContent = fmtUSD(balanceDisponible);
  document.getElementById("monthIncome").textContent = fmtUSD(mesIngresos);
  document.getElementById("monthExpense").textContent = fmtUSD(mesGastos);
  document.getElementById("monthSaved").textContent = fmtUSD(mesAhorro);
  document.getElementById("totalCredit").textContent = fmtUSD(totalEnCredito);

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

// 4 y 5. Pagos Vencidos (< hoy) y Próximos (hoy hasta +2 días)
function renderDuePayments() {
  const section = document.getElementById("duePaymentsSection");
  const list = document.getElementById("duePaymentsList");
  list.innerHTML = "";

  const todayStr = getTodayYMD();
  const limit2DaysStr = addDaysToYMD(todayStr, 2);

  const activos = state.pagosProgramados.filter(p => p.Estado === "Activo");
  const vencidos = activos.filter(p => String(p.Proxima_Fecha).slice(0, 10) < todayStr);
  const proximos = activos.filter(p => {
    const f = String(p.Proxima_Fecha).slice(0, 10);
    return f >= todayStr && f <= limit2DaysStr;
  });

  if (vencidos.length === 0 && proximos.length === 0) {
    section.classList.add("hidden");
    return;
  }

  section.classList.remove("hidden");

  // Si la pestaña activa está vacía pero la otra tiene ítems, cambia automáticamente a la que tiene ítems
  if (dueTab === "vencidos" && vencidos.length === 0 && proximos.length > 0) {
    dueTab = "proximos";
    document.querySelectorAll(".due-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === "proximos"));
  } else if (dueTab === "proximos" && proximos.length === 0 && vencidos.length > 0) {
    dueTab = "vencidos";
    document.querySelectorAll(".due-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === "vencidos"));
  }

  document.getElementById("badgeOverdueCount").textContent = vencidos.length ? `(${vencidos.length})` : "";
  document.getElementById("badgeUpcomingCount").textContent = proximos.length ? `(${proximos.length})` : "";

  const itemsToShow = dueTab === "vencidos" ? vencidos : proximos;

  if (itemsToShow.length === 0) {
    list.innerHTML = `<p class="helper-text" style="margin:4px 0;">No tienes pagos ${dueTab === "vencidos" ? "vencidos" : "próximos en los siguientes 2 días"}.</p>`;
    return;
  }

  itemsToShow.forEach(p => {
    const cuotasTxt = p.Cuotas_Restantes !== "" && p.Cuotas_Restantes != null
      ? ` • Quedan ${p.Cuotas_Restantes} cuotas`
      : " • Pago fijo mensual";
    const row = document.createElement("div");
    row.className = "list-row";
    row.innerHTML = `
      <div class="row-main">
        <span class="row-title">${p.Nombre}</span>
        <span class="row-sub">Vence: ${String(p.Proxima_Fecha).slice(0, 10)}${cuotasTxt}</span>
      </div>
      <div class="row-right">
        <strong>${fmtUSD(p.Monto_Cuota)}</strong>
        <button class="confirm-pay-btn" onclick="confirmScheduledPayment(event, this, '${p.ID}', false)">Confirmar pago</button>
      </div>
    `;
    list.appendChild(row);
  });
}

// 6. Al confirmar pago, avanza la fecha al próximo mes/período y desaparece al instante de próximos/vencidos
async function confirmScheduledPayment(ev, btn, id, esAdelanto = false) {
  if (ev) {
    ev.preventDefault();
    ev.stopPropagation();
  }
  if (isActionBusy) return;
  const msg = esAdelanto
    ? `¿Adelantar el pago de esta cuota como realizado por ${activeUser}?`
    : `¿Confirmar este pago como realizado por ${activeUser}?`;
  if (!confirm(msg)) return;
  isActionBusy = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Procesando...";
  }
  try {
    await postAction({
      action: "confirm_payment",
      ID: id,
      Usuario: activeUser,
      esAdelanto: esAdelanto
    });
  } finally {
    isActionBusy = false;
  }
}

// 2. Menú de opciones (Editar / Eliminar) al mantener presionado un pago programado o Cashea
function openScheduledActionMenu(id) {
  const item = state.pagosProgramados.find(p => String(p.ID) === String(id));
  if (!item) return;
  selectedSchedItem = item;
  document.getElementById("schedActionTitle").textContent = item.Nombre;
  document.getElementById("schedActionSub").textContent =
    `Monto: ${fmtUSD(item.Monto_Cuota)} • Próximo vencimiento: ${String(item.Proxima_Fecha).slice(0, 10)}`;
  openModal("modalScheduledActions");
}

function openEditScheduledModal() {
  if (!selectedSchedItem) return;
  closeModal("modalScheduledActions");

  const p = selectedSchedItem;
  const esCashea = p.Categoria === "Cashea" || (p.Cuotas_Restantes !== "" && p.Cuotas_Restantes != null);

  document.getElementById("editSchedId").value = p.ID;
  document.getElementById("editSchedIsCashea").value = esCashea ? "1" : "0";
  document.getElementById("editSchedNombre").value = p.Nombre || "";
  document.getElementById("editSchedClasificacion").value = p.Clasificacion || "Necesidad";
  document.getElementById("editSchedMonto").value = Number(p.Monto_Cuota) || 0;
  document.getElementById("editSchedFecha").value = String(p.Proxima_Fecha).slice(0, 10);

  const cuotasWrap = document.getElementById("editSchedCuotasWrapper");
  const diaWrap = document.getElementById("editSchedDiaWrapper");

  if (esCashea) {
    cuotasWrap.classList.remove("hidden");
    diaWrap.classList.add("hidden");
    document.getElementById("editSchedCuotas").value = Number(p.Cuotas_Restantes) || 1;
  } else {
    cuotasWrap.classList.add("hidden");
    diaWrap.classList.remove("hidden");
    document.getElementById("editSchedDia").value = Number(p.Valor_Frecuencia) || 1;
  }

  openModal("modalEditScheduled");
}

async function confirmDeleteScheduledFromMenu() {
  if (!selectedSchedItem || isActionBusy) return;
  const item = selectedSchedItem;
  if (!confirm(`¿Eliminar "${item.Nombre}" y todas sus cuotas pendientes por completo?`)) return;
  closeModal("modalScheduledActions");
  isActionBusy = true;
  try {
    await postAction({
      action: "delete_scheduled",
      ID: item.ID
    });
  } finally {
    isActionBusy = false;
    selectedSchedItem = null;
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

function renderRecentRow(m) {
  const isIncome = m.Tipo === "Ingreso";
  const isSave = m.Tipo === "Ahorro";
  const sign = isIncome ? "+" : isSave ? "🎯 " : "-";
  const cls = isIncome ? "pos" : isSave ? "info" : "neg";
  const metaTag = m.Objetivo ? ` • ${m.Objetivo}` : "";
  const catTag = m.Categoria ? ` (${m.Categoria})` : "";
  const titulo = m.Descripcion || m.Categoria || "Movimiento";

  return `
    <div class="list-row">
      <div class="row-main">
        <span class="row-title">${titulo}</span>
        <span class="row-sub">${m.Usuario} • ${m.Clasificacion}${catTag}${metaTag} • ${m.Fecha}</span>
      </div>
      <strong class="${cls}" style="flex-shrink:0;">${sign}${fmtUSD(m.Monto)}</strong>
    </div>
  `;
}

function renderSwipeableHistoryRow(m) {
  const isIncome = m.Tipo === "Ingreso";
  const isSave = m.Tipo === "Ahorro";
  const sign = isIncome ? "+" : isSave ? "🎯 " : "-";
  const cls = isIncome ? "pos" : isSave ? "info" : "neg";
  const metaTag = m.Objetivo ? ` • ${m.Objetivo}` : "";
  const catTag = m.Categoria ? ` (${m.Categoria})` : "";
  const titulo = m.Descripcion || m.Categoria || "Movimiento";
  const safeDesc = titulo.replace(/'/g, "\\'").replace(/"/g, "&quot;");

  return `
    <div class="swipe-mov-wrapper">
      <div class="swipe-mov-content">
        <div class="row-main">
          <span class="row-title">${titulo}</span>
          <span class="row-sub">${m.Usuario} • ${m.Clasificacion}${catTag}${metaTag} • ${m.Fecha}</span>
        </div>
        <strong class="${cls}" style="flex-shrink:0;">${sign}${fmtUSD(m.Monto)}</strong>
      </div>
      <button type="button" class="swipe-del-action" onclick="deleteMovement(this, ${m._row}, '${safeDesc}', ${Number(m.Monto) || 0})">🗑️ Borrar</button>
    </div>
  `;
}

function attachHistorySwipeGestures() {
  document.querySelectorAll(".swipe-mov-wrapper").forEach(wrapper => {
    let startX = 0;
    let startY = 0;

    wrapper.addEventListener("touchstart", e => {
      startX = e.changedTouches[0].clientX;
      startY = e.changedTouches[0].clientY;
    }, { passive: true });

    wrapper.addEventListener("touchend", e => {
      const endX = e.changedTouches[0].clientX;
      const endY = e.changedTouches[0].clientY;
      const diffX = endX - startX;
      const diffY = endY - startY;

      if (Math.abs(diffX) > 35 && Math.abs(diffX) > Math.abs(diffY)) {
        if (diffX < 0) {
          document.querySelectorAll(".swipe-mov-wrapper.swiped").forEach(other => {
            if (other !== wrapper) other.classList.remove("swiped");
          });
          wrapper.classList.add("swiped");
        } else {
          wrapper.classList.remove("swiped");
        }
      }
    }, { passive: true });
  });
}

// Pulsación larga (~600ms) abre menú desplegable Editar / Eliminar
function attachScheduledLongPress() {
  document.querySelectorAll(".sched-pressable").forEach(el => {
    let timer = null;
    let startX = 0;
    let startY = 0;
    let triggered = false;

    const startPress = (x, y) => {
      startX = x;
      startY = y;
      triggered = false;
      el.classList.add("pressing");
      timer = setTimeout(() => {
        triggered = true;
        el.classList.remove("pressing");
        if (navigator.vibrate) navigator.vibrate(40);
        openScheduledActionMenu(el.dataset.id);
      }, 600);
    };

    const cancelPress = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      el.classList.remove("pressing");
    };

    el.addEventListener("touchstart", e => {
      if (e.target.closest("button")) return;
      const t = e.touches[0];
      startPress(t.clientX, t.clientY);
    }, { passive: true });

    el.addEventListener("touchmove", e => {
      if (!timer) return;
      const t = e.touches[0];
      if (Math.abs(t.clientX - startX) > 10 || Math.abs(t.clientY - startY) > 10) {
        cancelPress();
      }
    }, { passive: true });

    el.addEventListener("touchend", e => {
      cancelPress();
      if (triggered) {
        e.preventDefault();
        e.stopPropagation();
      }
    });

    el.addEventListener("touchcancel", cancelPress);

    el.addEventListener("mousedown", e => {
      if (e.button !== 0 || e.target.closest("button")) return;
      startPress(e.clientX, e.clientY);
    });
    el.addEventListener("mouseup", cancelPress);
    el.addEventListener("mouseleave", cancelPress);
  });
}

function renderMovements() {
  const recentEl = document.getElementById("recentMovements");
  const fullEl = document.getElementById("fullMovementsList");
  const schedEl = document.getElementById("allScheduledList");

  recentEl.innerHTML = "";
  fullEl.innerHTML = "";
  schedEl.innerHTML = "";

  const filteredRecent = state.movimientos.filter(m => m.Tipo === recentTab).slice(0, 6);
  if (filteredRecent.length === 0) {
    recentEl.innerHTML = `<p class="helper-text" style="margin:4px 0;">Aún no hay ${recentTab === "Gasto" ? "gastos" : "ingresos"} registrados.</p>`;
  } else {
    filteredRecent.forEach(m => recentEl.insertAdjacentHTML("beforeend", renderRecentRow(m)));
  }

  state.movimientos.forEach(m => {
    fullEl.insertAdjacentHTML("beforeend", renderSwipeableHistoryRow(m));
  });
  attachHistorySwipeGestures();

  // 7. Separar Cashea y Pagos Fijos en sus respectivas pestañas deslizables
  const activos = state.pagosProgramados.filter(p => p.Estado === "Activo");
  const casheaItems = activos.filter(p => p.Categoria === "Cashea" || (p.Cuotas_Restantes !== "" && p.Cuotas_Restantes != null));
  const fijosItems = activos.filter(p => !(p.Categoria === "Cashea" || (p.Cuotas_Restantes !== "" && p.Cuotas_Restantes != null)));

  if (schedTab === "cashea") {
    if (casheaItems.length === 0) {
      schedEl.innerHTML = `<p class="helper-text" style="margin:4px 0;">No tienes compras activas en Cashea.</p>`;
    } else {
      casheaItems.forEach(p => {
        const proxFecha = String(p.Proxima_Fecha).slice(0, 10);
        const cuotasRest = Math.max(1, Number(p.Cuotas_Restantes) || 1);
        const stepDays = Number(p.Valor_Frecuencia) || 14;
        const montoCuota = Number(p.Monto_Cuota) || 0;
        const totalDeuda = cuotasRest * montoCuota;

        let cuotasListHtml = "";
        for (let k = 0; k < cuotasRest; k++) {
          const fechaCuota = addDaysToYMD(proxFecha, k * stepDays);
          cuotasListHtml += `
            <div class="inst-line">
              <div class="inst-info">
                <span>Cuota ${k + 1} de ${cuotasRest} • <strong>${fechaCuota}</strong></span>
                <span class="warn"><strong>${fmtUSD(montoCuota)}</strong></span>
              </div>
              <button type="button" class="advance-pay-btn" onclick="confirmScheduledPayment(event, this, '${p.ID}', true)">Adelantar Pago</button>
            </div>
          `;
        }

        schedEl.insertAdjacentHTML("beforeend", `
          <details class="sched-details sched-pressable" data-id="${p.ID}">
            <summary>
              <div class="row-main">
                <span class="row-title">${p.Nombre} ▾</span>
                <span class="row-sub">Próxima: ${proxFecha} • ${cuotasRest} cuotas (Total: ${fmtUSD(totalDeuda)})</span>
              </div>
              <div class="row-right">
                <strong>${fmtUSD(montoCuota)}</strong>
                <button type="button" class="confirm-pay-btn" onclick="confirmScheduledPayment(event, this, '${p.ID}', false)">Pagar cuota</button>
              </div>
            </summary>
            <div class="installments-dropdown">
              ${cuotasListHtml}
            </div>
          </details>
        `);
      });
    }
  } else {
    if (fijosItems.length === 0) {
      schedEl.innerHTML = `<p class="helper-text" style="margin:4px 0;">No tienes pagos fijos mensuales programados.</p>`;
    } else {
      fijosItems.forEach(p => {
        const proxFecha = String(p.Proxima_Fecha).slice(0, 10);
        schedEl.insertAdjacentHTML("beforeend", `
          <div class="list-row sched-pressable" data-id="${p.ID}">
            <div class="row-main">
              <span class="row-title">${p.Nombre}</span>
              <span class="row-sub">Próximo: ${proxFecha} • Día ${p.Valor_Frecuencia} de cada mes</span>
            </div>
            <div class="row-right">
              <strong>${fmtUSD(p.Monto_Cuota)}</strong>
              <button type="button" class="confirm-pay-btn" onclick="confirmScheduledPayment(event, this, '${p.ID}', false)">Pagar</button>
            </div>
          </div>
        `);
      });
    }
  }

  attachScheduledLongPress();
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
        <input type="text" inputmode="numeric" class="pct-input" data-rubro="${r.Rubro}" value="${r.Porcentaje}" required />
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
  const currentYM = getTodayYMD().slice(0, 7);
  const currentY = getTodayYMD().slice(0, 4);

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

      const cat = m.Categoria || "Otro...";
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

// --- MODALES, CASHEA (INICIAL = 1RA CUOTA) Y BLOQUEO ANTI-DUPLICADOS ---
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

  const modalTitle = document.getElementById("modalMovTitle");
  if (modalTitle) {
    modalTitle.textContent = tipo === "Ingreso" ? "Registrar Ingreso" : "Registrar Gasto";
  }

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
    initInput.value = "0";
  }
  updateCasheaPreview();
}

// 3. Si pagó inicial, cuenta como la cuota 1; las restantes = (totalCuotas - 1)
function updateCasheaPreview() {
  const total = parseDecimal(document.getElementById("movMonto").value);
  const hasInit = document.getElementById("casheaHasInitial").value === "si";
  const inicial = hasInit ? parseDecimal(document.getElementById("casheaInicialMonto").value) : 0;
  const cuotasTotales = Math.max(1, parseInt(document.getElementById("casheaCuotas").value, 10) || 1);
  const primeraFecha = document.getElementById("casheaPrimeraFecha").value;

  const restante = Math.max(0, total - inicial);
  const cuotasRestantes = hasInit && inicial > 0 ? Math.max(0, cuotasTotales - 1) : cuotasTotales;
  const porCuota = cuotasRestantes > 0 ? restante / cuotasRestantes : 0;

  const preview = document.getElementById("casheaCalcPreview");
  let headText = "";
  if (hasInit && inicial > 0) {
    headText = cuotasRestantes > 0
      ? `Cuota 1 (Inicial): ${fmtUSD(inicial)} • Restan ${cuotasRestantes} cuotas de ${fmtUSD(porCuota)} c/14d`
      : `Pagado completo con inicial de ${fmtUSD(inicial)}`;
  } else {
    headText = `Sin inicial • ${cuotasTotales} cuotas de ${fmtUSD(porCuota)} c/14 días`;
  }

  if (primeraFecha && cuotasRestantes > 0) {
    const fechas = [];
    for (let i = 0; i < Math.min(cuotasRestantes, 4); i++) {
      fechas.push(addDaysToYMD(primeraFecha, i * 14));
    }
    const extra = cuotasRestantes > 4 ? "..." : "";
    preview.innerHTML = `${headText}<div style="font-size:11px;font-weight:400;margin-top:4px;color:var(--text);">Próximas: ${fechas.join(" → ")}${extra}</div>`;
  } else {
    preview.textContent = headText;
  }
}

function updateSuggestedGoalAmount() {
  const sel = document.getElementById("movGoalSelect");
  const wrapper = document.getElementById("goalAmountWrapper");
  const abonoInput = document.getElementById("movAbonoObjetivo");
  const monto = parseDecimal(document.getElementById("movMonto").value);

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
  document.getElementById("casheaPrimeraFecha").addEventListener("change", updateCasheaPreview);

  // 1. Movimiento (Gasto Contado, Gasto Cashea o Ingreso) con Fecha
  document.getElementById("formMovement").addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.target;
    await runFormWithLock(form, async () => {
      const tipo = document.getElementById("movTipo").value;
      const fecha = document.getElementById("movFecha").value || getTodayYMD();
      const monto = parseDecimal(document.getElementById("movMonto").value);
      const desc = document.getElementById("movDescripcion").value.trim();

      if (monto <= 0) {
        alert("Ingresa un monto válido mayor a 0.");
        return;
      }

      if (tipo === "Gasto") {
        const formaPago = document.getElementById("movFormaPago").value;
        const clasif = document.getElementById("movClasificacion").value;
        const cat = document.getElementById("movCategoria").value;

        if (formaPago === "Cashea") {
          const hasInit = document.getElementById("casheaHasInitial").value === "si";
          const inicial = hasInit ? parseDecimal(document.getElementById("casheaInicialMonto").value) : 0;
          const cuotas = Math.max(1, parseInt(document.getElementById("casheaCuotas").value, 10) || 1);
          const primeraFecha = document.getElementById("casheaPrimeraFecha").value;

          if (hasInit && inicial <= 0) {
            alert("Ingresa el monto de la inicial pagada.");
            return;
          }
          if (inicial > monto) {
            alert("La inicial no puede ser mayor al monto total.");
            return;
          }
          if (hasInit && inicial < monto && cuotas < 2) {
            alert("Si pagaste inicial y queda saldo pendiente, el financiamiento debe ser de al menos 2 cuotas en total.");
            return;
          }
          if (!primeraFecha) {
            alert("Selecciona la fecha de la siguiente cuota.");
            return;
          }

          const ok = await postAction({
            action: "add_cashea_expense",
            Fecha: fecha,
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
            setMovementType(recentTab);
            setPaymentMode("Contado");
            toggleCasheaInitial();
            setDefaultDates();
            closeModal("modalMovement");
          }
          return;
        }

        const ok = await postAction({
          action: "add_movement",
          Fecha: fecha,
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
          setMovementType(recentTab);
          setDefaultDates();
          closeModal("modalMovement");
        }
      } else {
        const goal = document.getElementById("movGoalSelect").value;
        const abono = parseDecimal(document.getElementById("movAbonoObjetivo").value);
        const ok = await postAction({
          action: "add_movement",
          Fecha: fecha,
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
          setMovementType(recentTab);
          setDefaultDates();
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
      const dia = Math.min(31, Math.max(1, parseInt(document.getElementById("fixedDia").value, 10) || 1));
      const monto = parseDecimal(document.getElementById("fixedMonto").value);
      if (monto <= 0) {
        alert("Ingresa un monto mensual válido.");
        return;
      }
      const now = new Date();
      let next = new Date(now.getFullYear(), now.getMonth(), dia);
      if (next < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
        next.setMonth(next.getMonth() + 1);
      }
      const nextStr = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;

      const ok = await postAction({
        action: "add_scheduled",
        Nombre: document.getElementById("fixedNombre").value.trim(),
        Clasificacion: document.getElementById("fixedClasificacion").value,
        Categoria: "Servicios",
        Monto_Cuota: monto,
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

  // 2B. Editar pago programado o Cashea
  document.getElementById("formEditScheduled").addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.target;
    await runFormWithLock(form, async () => {
      const isCashea = document.getElementById("editSchedIsCashea").value === "1";
      const monto = parseDecimal(document.getElementById("editSchedMonto").value);
      if (monto <= 0) {
        alert("Ingresa un monto válido.");
        return;
      }

      const payload = {
        action: "edit_scheduled",
        ID: document.getElementById("editSchedId").value,
        Nombre: document.getElementById("editSchedNombre").value.trim(),
        Clasificacion: document.getElementById("editSchedClasificacion").value,
        Monto_Cuota: monto,
        Proxima_Fecha: document.getElementById("editSchedFecha").value
      };

      if (isCashea) {
        payload.Cuotas_Restantes = Math.max(1, parseInt(document.getElementById("editSchedCuotas").value, 10) || 1);
      } else {
        payload.Valor_Frecuencia = Math.min(31, Math.max(1, parseInt(document.getElementById("editSchedDia").value, 10) || 1));
      }

      const ok = await postAction(payload);
      if (ok) {
        closeModal("modalEditScheduled");
        selectedSchedItem = null;
      }
    });
  });

  // 3. Abonar directo a objetivo
  document.getElementById("formDepositGoal").addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.target;
    await runFormWithLock(form, async () => {
      const goal = document.getElementById("depositGoalSelect").value;
      const monto = parseDecimal(document.getElementById("depositGoalMonto").value);
      const nota = document.getElementById("depositGoalNota").value.trim();

      if (monto <= 0) {
        alert("Ingresa un monto válido.");
        return;
      }

      const ok = await postAction({
        action: "add_movement",
        Fecha: getTodayYMD(),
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
        Meta_USD: parseDecimal(document.getElementById("newGoalMeta").value),
        Ahorrado_USD: parseDecimal(document.getElementById("newGoalInicial").value),
        Porcentaje_Auto: parseInt(document.getElementById("newGoalPct").value, 10) || 10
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
        const val = parseInt(inp.value, 10) || 0;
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