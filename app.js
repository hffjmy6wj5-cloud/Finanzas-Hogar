const API_URL = "https://script.google.com/macros/s/AKfycbyWs8XKSF5zvk_eDqnriI_rSuaIA6sWPqi8utTwskLABeFuVwsefwSrk17nBymEQ_4IoA/exec";

let state = {
  movimientos: [],
  presupuesto: [],
  pagosProgramados: [],
  objetivos: []
};

let partnerName = localStorage.getItem("partnerName") || "Esposa";
let activeUser = localStorage.getItem("activeUser") || "Josué";

// Formateador de moneda USD
function fmtUSD(num) {
  return "$" + (Number(num) || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

// Inicialización
document.addEventListener("DOMContentLoaded", () => {
  initUserSwitch();
  initNavigation();
  initForms();
  setDefaultDates();
  loadData();
});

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
  });

  btn2.addEventListener("click", () => {
    activeUser = partnerName;
    localStorage.setItem("activeUser", activeUser);
    updatePills();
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
  const today = new Date().toISOString().split("T")[0];
  const casheaInput = document.getElementById("casheaFecha");
  if (casheaInput) casheaInput.value = today;
}

// Cargar datos desde Google Sheets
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
    }
  } catch (err) {
    console.error("Error cargando datos:", err);
    alert("No se pudo conectar con Google Sheets. Verifica tu conexión.");
  } finally {
    loader.classList.add("hidden");
  }
}

// Enviar acción POST sin bloqueo CORS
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

// Renderizado general
function renderAll() {
  renderSummaryAndBudget();
  renderDuePayments();
  renderMovements();
  renderGoalsAndBudgetEditor();
  populateGoalSelects();
}

function renderSummaryAndBudget() {
  const now = new Date();
  const currentMonth = now.toISOString().slice(0, 7); // YYYY-MM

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
      // Si el gasto se pagó usando un objetivo/reserva, no resta del efectivo libre del día a día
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

  // Barras de presupuesto por porcentaje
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
        <button class="confirm-pay-btn" onclick="confirmScheduledPayment('${p.ID}')">Confirmar pago</button>
      </div>
    `;
    list.appendChild(row);
  });
}

async function confirmScheduledPayment(id) {
  if (!confirm(`¿Confirmar este pago como realizado por ${activeUser}?`)) return;
  await postAction({
    action: "confirm_payment",
    ID: id,
    Usuario: activeUser
  });
}

function renderMovements() {
  const recentEl = document.getElementById("recentMovements");
  const fullEl = document.getElementById("fullMovementsList");
  const schedEl = document.getElementById("allScheduledList");

  recentEl.innerHTML = "";
  fullEl.innerHTML = "";
  schedEl.innerHTML = "";

  if (state.movimientos.length === 0) {
    recentEl.innerHTML = `<p class="helper-text">Aún no hay movimientos registrados.</p>`;
  }

  state.movimientos.forEach((m, idx) => {
    const isIncome = m.Tipo === "Ingreso";
    const isSave = m.Tipo === "Ahorro";
    const sign = isIncome ? "+" : isSave ? "🎯 " : "-";
    const cls = isIncome ? "pos" : isSave ? "info" : "neg";
    const metaTag = m.Objetivo ? ` • ${m.Objetivo}` : "";

    const html = `
      <div class="list-row">
        <div class="row-main">
          <span class="row-title">${m.Descripcion || m.Categoria}</span>
          <span class="row-sub">${m.Usuario} • ${m.Clasificacion}${metaTag} • ${m.Fecha}</span>
        </div>
        <div class="row-right">
          <strong class="${cls}">${sign}${fmtUSD(m.Monto)}</strong>
        </div>
      </div>
    `;

    if (idx < 6) recentEl.insertAdjacentHTML("beforeend", html);
    fullEl.insertAdjacentHTML("beforeend", html);
  });

  // Lista completa de pagos programados activos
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
            <button class="confirm-pay-btn" onclick="confirmScheduledPayment('${p.ID}')">Pagar</button>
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

  // Editor de porcentajes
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

// Lógica de modales y formularios
function openModal(id) {
  document.getElementById(id).classList.remove("hidden");
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}

function setMovementType(tipo) {
  document.getElementById("movTipo").value = tipo;
  document.querySelectorAll(".seg-btn").forEach(b => {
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

function initForms() {
  document.getElementById("movMonto").addEventListener("input", () => {
    if (document.getElementById("movTipo").value === "Ingreso") {
      updateSuggestedGoalAmount();
    }
  });

  // 1. Movimiento (Gasto o Ingreso)
  document.getElementById("formMovement").addEventListener("submit", async e => {
    e.preventDefault();
    const tipo = document.getElementById("movTipo").value;
    const monto = Number(document.getElementById("movMonto").value);
    const desc = document.getElementById("movDescripcion").value.trim();

    let payload = {
      action: "add_movement",
      Usuario: activeUser,
      Tipo: tipo,
      Monto: monto,
      Descripcion: desc
    };

    if (tipo === "Gasto") {
      const clasif = document.getElementById("movClasificacion").value;
      payload.Clasificacion = clasif;
      payload.Categoria = document.getElementById("movCategoria").value;
      payload.Objetivo = clasif === "Reserva" ? "Fondo de Emergencia" : "";
    } else {
      const goal = document.getElementById("movGoalSelect").value;
      const abono = Number(document.getElementById("movAbonoObjetivo").value) || 0;
      payload.Clasificacion = "Ingreso";
      payload.Categoria = "Ingreso";
      payload.Objetivo = goal;
      payload.Abono_Objetivo = goal ? abono : 0;
    }

    const ok = await postAction(payload);
    if (ok) {
      e.target.reset();
      setMovementType("Gasto");
      closeModal("modalMovement");
    }
  });

  // 2. Compra Cashea (cada 13 días)
  document.getElementById("formCashea").addEventListener("submit", async e => {
    e.preventDefault();
    const ok = await postAction({
      action: "add_scheduled",
      Nombre: "Cashea - " + document.getElementById("casheaNombre").value.trim(),
      Clasificacion: "Deseo",
      Categoria: "Cashea",
      Monto_Cuota: Number(document.getElementById("casheaMonto").value),
      Frecuencia: "Cada_X_Dias",
      Valor_Frecuencia: 13,
      Proxima_Fecha: document.getElementById("casheaFecha").value,
      Cuotas_Restantes: Number(document.getElementById("casheaCuotas").value)
    });
    if (ok) {
      e.target.reset();
      setDefaultDates();
      closeModal("modalCashea");
    }
  });

  // 3. Pago fijo mensual
  document.getElementById("formFixed").addEventListener("submit", async e => {
    e.preventDefault();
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
      e.target.reset();
      closeModal("modalFixed");
    }
  });

  // 4. Abonar directo a objetivo
  document.getElementById("formDepositGoal").addEventListener("submit", async e => {
    e.preventDefault();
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
      e.target.reset();
      closeModal("modalDepositGoal");
    }
  });

  // 5. Crear nuevo objetivo
  document.getElementById("formNewGoal").addEventListener("submit", async e => {
    e.preventDefault();
    const ok = await postAction({
      action: "add_goal",
      Objetivo: document.getElementById("newGoalNombre").value.trim(),
      Meta_USD: Number(document.getElementById("newGoalMeta").value),
      Ahorrado_USD: Number(document.getElementById("newGoalInicial").value),
      Porcentaje_Auto: Number(document.getElementById("newGoalPct").value)
    });
    if (ok) {
      e.target.reset();
      closeModal("modalNewGoal");
    }
  });

  // 6. Guardar porcentajes de presupuesto
  document.getElementById("budgetForm").addEventListener("submit", async e => {
    e.preventDefault();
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
}