const expenses = [...sampleData.expenses];
const won = new Intl.NumberFormat("ko-KR");
const dateFormat = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", timeZone: "UTC" });
const formatAmount = (amount) => `${won.format(amount)}원`;
const screens = [...document.querySelectorAll("main > section")];
const navigation = [...document.querySelectorAll("nav a")];
const blocks = document.querySelector("#blocks");
const expenseList = document.querySelector("#expense-list");
const budgetLine = document.querySelector("#budget-line");
const expenseForm = document.querySelector("#expense-form");
const amountInput = document.querySelector("#amount");
const amountError = document.querySelector("#amount-error");

function showScreen(moveFocus) {
  const screen = screens.find(({ id }) => location.hash === `#${id}`) ?? screens[0];
  for (const section of screens) {
    section.hidden = section !== screen;
  }
  for (const link of navigation) {
    if (link.hash === `#${screen.id}`) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  }
  if (moveFocus) {
    screen.querySelector("h1").focus();
    window.scrollTo(0, 0);
  }
}

function renderExpenses() {
  const total = expenses.reduce((sum, expense) => sum + expense.amount, 0);
  const balance = sampleData.budget - total;
  const scale = 84 / Math.max(sampleData.budget, total);

  document.querySelector("#total").textContent = formatAmount(total);
  document.querySelector("#budget").textContent = formatAmount(sampleData.budget);
  const balanceLabel = document.querySelector("#balance-label");
  balanceLabel.textContent = balance < 0 ? "초과 금액" : "남은 예산";
  balanceLabel.parentElement.classList.toggle("over-budget", balance < 0);
  document.querySelector("#balance").textContent = formatAmount(Math.abs(balance));
  const count = `${expenses.length}건`;
  document.querySelector("#tower-count").textContent = count;
  document.querySelector("#list-count").textContent = count;
  budgetLine.style.bottom = `${sampleData.budget * scale}%`;

  const tower = document.createDocumentFragment();
  const list = document.createDocumentFragment();
  for (const expense of expenses) {
    const block = document.createElement("div");
    block.className = "block";
    block.style.height = `${expense.amount * scale}%`;
    tower.append(block);

    const row = document.createElement("li");
    const date = document.createElement(expense.date ? "time" : "span");
    if (expense.date) {
      date.dateTime = expense.date;
      date.textContent = dateFormat.format(new Date(expense.date));
    } else {
      date.textContent = "직접 입력";
    }
    const amount = document.createElement("strong");
    amount.textContent = formatAmount(expense.amount);
    row.append(date, amount);
    list.prepend(row);
  }
  blocks.replaceChildren(tower);
  expenseList.replaceChildren(list);
}

function clearError() {
  amountInput.removeAttribute("aria-invalid");
  amountError.textContent = "";
}

amountInput.addEventListener("input", clearError);
expenseForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const value = amountInput.value.trim();
  const amount = Number(value);
  const currentTotal = expenses.reduce((sum, expense) => sum + expense.amount, 0);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(amount) || amount <= 0) {
    amountInput.setAttribute("aria-invalid", "true");
    amountError.textContent = "0원보다 큰 정수 금액을 숫자로 입력해 주세요.";
    amountInput.focus();
    return;
  }
  if (!Number.isSafeInteger(currentTotal + amount)) {
    amountInput.setAttribute("aria-invalid", "true");
    amountError.textContent = "합계가 너무 큽니다. 금액을 줄여 주세요.";
    amountInput.focus();
    return;
  }
  expenses.push({ amount });
  expenseForm.reset();
  clearError();
  renderExpenses();
  location.hash = "#list";
});

window.addEventListener("hashchange", () => showScreen(true));
document.querySelector("#sample-month").textContent = `${sampleData.month} 샘플`;
renderExpenses();
showScreen(false);
