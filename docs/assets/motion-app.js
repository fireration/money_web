import { openStorage } from "./spending-storage.js";

const byId = (id) => document.getElementById(id);
const periodFormat = new Intl.DateTimeFormat("en", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit",
});
const numberFormat = new Intl.NumberFormat("ko-KR");
const won = (value) => numberFormat.format(value) + "원";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const liftIn = [
  { opacity: 0.52, transform: "translateY(6px)" },
  { opacity: 1, transform: "translateY(0)" },
];
const brighten = [{ opacity: 0.68 }, { opacity: 1 }];

const forms = {
  budget: { input: byId("budget-input"), button: byId("budget-button"), error: byId("budget-error") },
  expense: { input: byId("expense-input"), button: byId("expense-button"), error: byId("expense-error") },
};
const list = byId("expenses");
const plot = byId("chart");
const stack = byId("stack");
const connection = byId("connection");
const retry = byId("retry");

let storage, month, snapshot;
let busy = false;
let refreshRequired = false;
let pendingExpense;

function animateChange(element, keyframes, duration = 200) {
  if (reducedMotion.matches || !element?.animate) return;
  element.animate(keyframes, { duration, easing: "cubic-bezier(.2,.7,.25,1)" });
}

function capturePositions(container) {
  if (reducedMotion.matches) return null;
  const origin = container.getBoundingClientRect().top;
  return new Map(Array.from(container.children, (entry) => [
    entry.dataset.id, entry.getBoundingClientRect().top - origin,
  ]));
}

function animateReflow(container, previousPositions) {
  if (!previousPositions) return;
  const origin = container.getBoundingClientRect().top;
  const moved = Array.from(container.children, (entry) => ({
    entry,
    distance: previousPositions.get(entry.dataset.id) - (entry.getBoundingClientRect().top - origin),
  })).filter(({ distance }) => Math.abs(distance) > 1);
  for (const { entry, distance } of moved) {
    const offset = Math.max(-36, Math.min(36, distance));
    animateChange(entry, [{ transform: "translateY(" + offset + "px)" }, { transform: "translateY(0)" }], 230);
  }
}

function currentMonth() {
  const parts = periodFormat.formatToParts();
  const year = parts.find(({ type }) => type === "year").value;
  const month = parts.find(({ type }) => type === "month").value;
  return year + "-" + month + "-01";
}

function updateMonth() {
  const [year, number] = month.split("-");
  const label = byId("month");
  label.dateTime = year + "-" + number;
  label.textContent = year + "년 " + Number(number) + "월";
}

function setInputError(field, message = "") {
  field.input.toggleAttribute("aria-invalid", Boolean(message));
  if (message) field.input.setAttribute("aria-invalid", "true");
  field.error.hidden = !message;
  field.error.textContent = message;
}

function parseAmount(input) {
  const value = input.trim();
  if (!value) throw new Error("금액을 입력해 주세요.");
  if (!/^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)$/.test(value)) {
    throw new Error("금액은 1원 이상의 정수로 입력해 주세요.");
  }
  const amount = BigInt(value.replaceAll(",", ""));
  if (amount === 0n) throw new Error("금액은 1원 이상이어야 해요.");
  if (amount >= 10n ** 30n) throw new Error("금액은 30자리까지 입력할 수 있어요.");
  return amount;
}

function showConnection(message = "", failed = false) {
  byId("connection-message").textContent = message;
  connection.hidden = !message;
  connection.toggleAttribute("data-error", failed);
  connection.toggleAttribute("data-working", Boolean(message) && !failed);
  retry.hidden = !failed;
}

function setControls() {
  const unavailable = busy || refreshRequired || !snapshot;
  forms.budget.input.readOnly = busy;
  forms.expense.input.readOnly = busy;
  forms.budget.input.disabled = refreshRequired || !snapshot;
  forms.expense.input.disabled = refreshRequired || !snapshot?.budget;
  forms.budget.button.disabled = unavailable;
  forms.expense.button.disabled = unavailable || !snapshot.budget;
  byId("expense-hint").hidden = !snapshot || Boolean(snapshot.budget);
  retry.disabled = busy;
  for (const button of list.querySelectorAll("button")) button.disabled = unavailable;
}

function renderTower(entries, total, budget, interaction) {
  const previousBlocks = interaction?.kind === "delete" ? capturePositions(stack) : null;
  let addedBlock;
  const empty = byId("empty-chart");
  empty.hidden = entries.length > 0;
  const line = byId("budget-line");
  const previousLine = line.hidden ? "" : line.style.bottom;
  line.hidden = budget === null;
  const maximum = total > (budget ?? 0n) ? total : (budget ?? 0n);
  const height = (amount) => maximum ? Number(amount * 82_000_000_000n / maximum) / 1_000_000_000 : 0;
  if (budget !== null) {
    line.style.bottom = height(budget) + "%";
    byId("line-amount").textContent = "예산 " + won(budget);
  }

  let base = 0n;
  const blocks = document.createDocumentFragment();
  for (const entry of entries) {
    const top = base + entry.amount;
    const block = document.createElement("div");
    block.className = "block";
    block.dataset.id = entry.id;
    if (interaction?.kind === "add" && interaction.id === entry.id) addedBlock = block;
    block.style.bottom = height(base) + "%";
    block.style.height = height(top) - height(base) + "%";
    if (budget !== null && top > budget) {
      const over = base >= budget ? entry.amount : top - budget;
      block.dataset.over = "";
      block.style.setProperty("--over", Number(over * 100_000_000n / entry.amount) / 1_000_000 + "%");
    }
    if (height(top) - height(base) >= 14) {
      const label = document.createElement("span");
      label.className = "block-amount";
      label.textContent = won(entry.amount);
      block.append(label);
    }
    blocks.append(block);
    base = top;
  }
  stack.replaceChildren(blocks);
  animateReflow(stack, previousBlocks);
  if (addedBlock) {
    animateChange(addedBlock, [
      { clipPath: "inset(100% 0 0 0)", filter: "brightness(1.2)" },
      { clipPath: "inset(0 0 0 0)", filter: "brightness(1)" },
    ], 310);
  }
  if (!line.hidden && interaction) {
    if (previousLine && previousLine !== line.style.bottom) {
      animateChange(line, [{ bottom: previousLine }, { bottom: line.style.bottom }], 250);
    } else if (interaction.kind === "budget") {
      animateChange(line, brighten, 270);
    }
  }

  const emptyLabel = document.createElement("span");
  emptyLabel.textContent = "아직 등록된 지출이 없어요.";
  empty.replaceChildren(emptyLabel);
  if (!entries.length && interaction?.kind === "delete") animateChange(empty, brighten);
  const cap = budget === null ? "월간 예산 미설정" : "월간 예산 " + won(budget);
  plot.setAttribute("aria-label", "지출 탑. " + entries.length + "건, 누적 지출 " + won(total) + ". " + cap + ".");
}

function deleteButton(action, text, label, variant) {
  const button = document.createElement("button");
  button.className = "button " + variant;
  button.type = "button";
  button.dataset.action = action;
  button.textContent = text;
  button.setAttribute("aria-label", label);
  return button;
}

function renderHistory(entries, interaction) {
  const previousRows = interaction?.kind === "delete" || interaction?.kind === "add" ? capturePositions(list) : null;
  let addedRow;
  const rows = document.createDocumentFragment();
  for (let position = entries.length - 1; position >= 0; position -= 1) {
    const entry = entries[position];
    const row = document.createElement("li");
    const amount = document.createElement("span");
    amount.className = "expense-amount";
    amount.textContent = won(entry.amount);
    row.dataset.id = entry.id;
    if (interaction?.kind === "add" && interaction.id === entry.id) addedRow = row;
    row.dataset.description = (position + 1) + "번째 지출 " + won(entry.amount);
    const remove = deleteButton("review", "삭제", row.dataset.description + " 삭제", "delete-button");
    row.append(amount, remove);
    rows.append(row);
  }
  list.replaceChildren(rows);
  animateReflow(list, previousRows);
  animateChange(addedRow, liftIn, 240);
  byId("count").textContent = entries.length + "건";
  byId("empty-history").textContent = "등록한 지출이 여기에 표시돼요.";
  byId("empty-history").hidden = entries.length > 0;
}

function renderSnapshot(interaction) {
  const spent = byId("spent");
  const balance = byId("balance");
  const previousSpent = spent.textContent;
  const previousBalance = balance.textContent;
  const { budget, entries } = snapshot;
  const total = entries.reduce((sum, entry) => sum + entry.amount, 0n);
  const over = budget !== null && total > budget;
  const reached = budget !== null && total === budget;
  spent.textContent = won(total);
  byId("balance-label").textContent = over ? "초과 금액" : "남은 예산";
  balance.textContent = budget === null ? "—" : won(over ? total - budget : budget - total);
  byId("balance-card").dataset.status = over ? "over" : "";
  byId("balance-note").textContent = budget === null ? "예산 미설정" : reached ? "예산선에 도달했어요." : "";
  byId("over-legend").hidden = !over;
  forms.budget.button.textContent = budget === null ? "설정" : "변경";
  forms.budget.button.setAttribute("aria-label", budget === null ? "월간 예산 설정" : "월간 예산 변경");
  renderTower(entries, total, budget, interaction);
  renderHistory(entries, interaction);
  if (interaction && spent.textContent !== previousSpent) animateChange(spent, liftIn);
  if (interaction && balance.textContent !== previousBalance) animateChange(balance.parentElement, liftIn);
}

function resetSnapshot() {
  snapshot = null;
  pendingExpense = null;
  for (const field of Object.values(forms)) {
    field.input.value = "";
    setInputError(field);
  }
  byId("spent").textContent = "—";
  byId("balance").textContent = "—";
  byId("balance-label").textContent = "남은 예산";
  byId("balance-note").textContent = "";
  byId("balance-card").dataset.status = "";
  byId("over-legend").hidden = true;
  byId("budget-line").hidden = true;
  byId("empty-chart").hidden = false;
  byId("empty-chart").textContent = "지출 탑을 불러오는 중입니다.";
  plot.setAttribute("aria-label", "지출 탑을 불러오는 중입니다.");
  stack.replaceChildren();
  list.replaceChildren();
  byId("count").textContent = "";
  byId("empty-history").hidden = false;
  byId("empty-history").textContent = "기록을 불러오는 중이에요.";
}

async function load(reset = false) {
  if (busy) return;
  busy = true;
  if (reset) resetSnapshot();
  month = currentMonth();
  updateMonth();
  showConnection("저장된 기록을 확인하고 있어요.");
  setControls();
  try {
    storage ??= await openStorage();
    snapshot = await storage.loadMonth(month);
    forms.budget.input.value = snapshot.budget === null ? "" : numberFormat.format(snapshot.budget);
    refreshRequired = false;
    renderSnapshot();
    showConnection();
    animateChange(plot, brighten);
  } catch (error) {
    refreshRequired = true;
    const setup = error.message === "SUPABASE_NOT_CONFIGURED";
    const fallback = "저장된 기록을 불러오지 못했어요. 연결 상태를 확인한 뒤 다시 시도해 주세요.";
    showConnection(setup ? "아직 저장 공간이 연결되지 않았어요." : browserError(error, fallback), true);
    if (!snapshot) {
      byId("empty-chart").textContent = "지출 탑을 불러올 수 없어요.";
      plot.setAttribute("aria-label", "지출 탑을 불러올 수 없어요.");
      byId("empty-history").textContent = "지출 내역을 불러올 수 없어요.";
    }
  } finally {
    busy = false;
    setControls();
  }
}

function syncMonth() {
  if (month === currentMonth()) return true;
  if (!busy) void load(true);
  return false;
}

function browserError(error, fallback) {
  if (error.message === "BROWSER_STORAGE_UNAVAILABLE") return "브라우저에서 사이트 데이터 저장을 허용해 주세요.";
  if (error.message === "BROWSER_KEY_INVALID") return "이 브라우저에 저장된 기록 키를 읽을 수 없어요.";
  if (error.message === "BROWSER_KEY_MISSING") return "이 브라우저에서 기록 키를 찾을 수 없어요. 페이지를 새로고침해 주세요.";
  if (error.message === "STORAGE_TIMEOUT") return "서버 응답이 늦어요. 잠시 후 같은 작업을 다시 시도해 주세요.";
  return fallback;
}

async function mutate(message, write, accepted, failed, interaction) {
  const requestMonth = month;
  let stored = false;
  busy = true;
  showConnection(message);
  setControls();
  try {
    await write();
    stored = true;
    accepted();
    snapshot = await storage.loadMonth(requestMonth);
    showConnection();
    renderSnapshot(interaction);
  } catch (error) {
    if (stored) {
      refreshRequired = true;
      showConnection("변경은 저장됐지만 최신 기록을 불러오지 못했어요.", true);
    } else {
      showConnection();
      failed(browserError(error, "저장을 확인하지 못했어요. 연결 상태를 확인한 뒤 다시 시도해 주세요."));
    }
    return false;
  } finally {
    busy = false;
    setControls();
    syncMonth();
  }
  return month === requestMonth;
}

function bindAmountForm(name, save) {
  const field = forms[name];
  field.input.addEventListener("input", () => setInputError(field));
  byId(name + "-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!syncMonth() || field.button.disabled) return;
    let amount;
    try {
      amount = parseAmount(field.input.value);
    } catch (error) {
      setInputError(field, error.message);
      field.input.focus();
      return;
    }
    setInputError(field);
    save(field, amount);
  });
}

bindAmountForm("budget", async (field, amount) => {
  const firstBudget = snapshot.budget === null;
  const saved = await mutate("예산을 저장하고 있어요.", () => storage.saveBudget(month, amount), () => {
    field.input.value = numberFormat.format(amount);
    byId("announcement").textContent = "월간 예산 " + won(amount) + "을 저장했어요.";
  }, (message) => setInputError(field, message), { kind: "budget" });
  if (saved && firstBudget) forms.expense.input.focus();
});

bindAmountForm("expense", async (field, amount) => {
  if (pendingExpense?.amount !== amount) pendingExpense = { id: crypto.randomUUID(), amount };
  const entry = pendingExpense;
  const saved = await mutate("지출을 등록하고 있어요.", () => storage.addExpense(month, entry), () => {
    pendingExpense = null;
    field.input.value = "";
    byId("announcement").textContent = "지출 " + won(amount) + "을 등록했어요.";
  }, (message) => setInputError(field, message), { kind: "add", id: entry.id });
  if (saved) field.input.focus();
});

function closeDeletePrompt() {
  const row = list.querySelector("[data-confirming]");
  if (!row) return null;
  row.removeAttribute("data-confirming");
  row.querySelector(".delete-confirmation").remove();
  row.querySelector(".delete-error").remove();
  const review = row.querySelector('[data-action="review"]');
  review.hidden = false;
  return review;
}

function openDeletePrompt(row, review) {
  closeDeletePrompt();
  const controls = document.createElement("div");
  controls.className = "delete-confirmation";
  const cancel = deleteButton("cancel", "취소", "지출 삭제 취소", "delete-cancel");
  const confirm = deleteButton("confirm", "삭제 확인", row.dataset.description + " 삭제 확인", "delete-button delete-commit");
  const error = document.createElement("p");
  error.className = "error delete-error";
  error.setAttribute("role", "alert");
  error.hidden = true;
  controls.append(cancel, confirm);
  row.dataset.confirming = "";
  review.hidden = true;
  row.append(controls, error);
  cancel.focus();
}

list.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled || !syncMonth()) return;
  const row = button.closest("li");
  if (button.dataset.action === "review") {
    openDeletePrompt(row, button);
    return;
  }
  if (button.dataset.action === "cancel") {
    cancelDelete();
    return;
  }

  const error = row.querySelector(".delete-error");
  error.hidden = true;
  const position = Array.from(list.children).indexOf(row);
  button.textContent = "삭제 중";
  const deleted = await mutate("지출을 삭제하고 있어요.", () => storage.deleteExpense(month, row.dataset.id), () => {
    closeDeletePrompt();
    byId("announcement").textContent = "지출을 삭제했어요.";
  }, (message) => {
    error.textContent = message;
    error.hidden = false;
  }, { kind: "delete" });

  if (deleted) {
    const next = list.children[position] ?? list.children[position - 1];
    (next?.querySelector('[data-action="review"]') ?? forms.expense.input).focus();
  } else if (row.isConnected && !refreshRequired) {
    button.textContent = "삭제 확인";
    button.focus();
  }
});

function cancelDelete() {
  const review = closeDeletePrompt();
  if (!review) return;
  review.focus();
  animateChange(review, brighten, 150);
}

list.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || busy || !list.querySelector("[data-confirming]")) return;
  event.preventDefault();
  cancelDelete();
});

retry.addEventListener("click", () => void load(month !== currentMonth()));
window.addEventListener("focus", syncMonth);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) syncMonth();
});
setInterval(syncMonth, 20_000);
void load(true);
