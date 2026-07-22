const expressionDisplay = document.getElementById("expressionDisplay");
const resultPreview = document.getElementById("resultPreview");
const historyList = document.getElementById("historyList");
const historyCount = document.getElementById("historyCount");
const themeToggle = document.getElementById("themeToggle");

const OPERATORS = new Set(["+", "−", "×", "÷"]);
const HISTORY_KEY = "codealpha-calculator-history";
const THEME_KEY = "codealpha-calculator-theme";

let expression = "";
let justCalculated = false;
let history = loadHistory();

function formatExpression(value) {
  return value || "0";
}

function normalizeOperator(value) {
  return value.replaceAll("×", "*").replaceAll("÷", "/").replaceAll("−", "-");
}

function formatNumber(value) {
  if (!Number.isFinite(value)) {
    throw new Error("Invalid result");
  }

  const rounded = Number.parseFloat(value.toPrecision(12));
  return Math.abs(rounded) >= 1e12 || (Math.abs(rounded) > 0 && Math.abs(rounded) < 1e-8)
    ? rounded.toExponential(6)
    : rounded.toLocaleString("en-US", { maximumFractionDigits: 10 });
}

function updateDisplay() {
  expressionDisplay.textContent = formatExpression(expression);

  if (!expression) {
    resultPreview.textContent = "Ready";
    return;
  }

  try {
    const result = evaluateExpression(expression);
    resultPreview.textContent = `= ${formatNumber(result)}`;
  } catch {
    resultPreview.textContent = "Keep typing";
  }
}

function inputValue(value) {
  if (justCalculated && /[0-9.(]/.test(value)) {
    expression = "";
  }

  justCalculated = false;

  if (OPERATORS.has(value)) {
    addOperator(value);
    return;
  }

  if (value === ".") {
    addDecimal();
    return;
  }

  if (value === "%") {
    addPercent();
    return;
  }

  if (value === "(") {
    addOpeningParenthesis();
    return;
  }

  if (value === ")") {
    addClosingParenthesis();
    return;
  }

  expression += value;
  updateDisplay();
}

function addOperator(operator) {
  if (!expression) {
    if (operator === "−") {
      expression = "−";
    }
    updateDisplay();
    return;
  }

  const last = expression.at(-1);
  if (OPERATORS.has(last)) {
    expression = expression.slice(0, -1) + operator;
  } else if (last !== "(" && last !== ".") {
    expression += operator;
  }

  updateDisplay();
}

function addDecimal() {
  const currentNumber = expression.match(/(\d*\.?\d*)$/)?.[0] ?? "";
  if (currentNumber.includes(".")) {
    return;
  }

  const last = expression.at(-1);
  expression += !expression || OPERATORS.has(last) || last === "(" ? "0." : ".";
  updateDisplay();
}

function addPercent() {
  if (/[0-9]$/.test(expression)) {
    expression += "%";
    updateDisplay();
  }
}

function addOpeningParenthesis() {
  if (justCalculated) {
    expression = "";
  }

  if (!expression || OPERATORS.has(expression.at(-1)) || expression.at(-1) === "(") {
    expression += "(";
  } else {
    expression += "×(";
  }

  justCalculated = false;
  updateDisplay();
}

function addClosingParenthesis() {
  const opens = (expression.match(/\(/g) || []).length;
  const closes = (expression.match(/\)/g) || []).length;

  if (opens > closes && /[0-9%)]$/.test(expression)) {
    expression += ")";
    updateDisplay();
  }
}

function clearCalculator() {
  expression = "";
  justCalculated = false;
  updateDisplay();
}

function deleteLast() {
  expression = expression.slice(0, -1);
  justCalculated = false;
  updateDisplay();
}

function toggleSign() {
  if (!expression) {
    expression = "−";
    updateDisplay();
    return;
  }

  const match = expression.match(/(\(?−?\d*\.?\d+%?\)?$)/);
  if (!match) {
    return;
  }

  const target = match[0];
  const start = expression.length - target.length;
  const unwrapped = target.replace(/^\((.*)\)$/, "$1");
  const replacement = unwrapped.startsWith("−") ? unwrapped.slice(1) : `(−${unwrapped})`;
  expression = expression.slice(0, start) + replacement;
  updateDisplay();
}

function calculate() {
  try {
    const result = evaluateExpression(expression);
    const answer = formatNumber(result);
    addHistory(expression, answer);
    expression = answer.replaceAll(",", "");
    justCalculated = true;
    updateDisplay();
  } catch {
    resultPreview.textContent = "Error";
  }
}

function tokenize(rawExpression) {
  const raw = normalizeOperator(rawExpression);
  const tokens = [];
  let index = 0;

  while (index < raw.length) {
    const char = raw[index];

    if (/\s/.test(char)) {
      index += 1;
      continue;
    }

    const previous = tokens.at(-1);
    const isUnaryMinus = char === "-" && (!previous || previous.type === "operator" || previous.value === "(");

    if (/\d|\./.test(char) || isUnaryMinus) {
      let number = isUnaryMinus ? "-" : "";
      index += isUnaryMinus ? 1 : 0;

      while (index < raw.length && /[\d.]/.test(raw[index])) {
        number += raw[index];
        index += 1;
      }

      if (number === "-" && raw[index] === "(") {
        tokens.push({ type: "number", value: -1 });
        tokens.push({ type: "operator", value: "*" });
        continue;
      }

      if (!/^-?\d*\.?\d+$/.test(number)) {
        throw new Error("Invalid number");
      }

      let value = Number(number);
      if (raw[index] === "%") {
        value /= 100;
        index += 1;
      }

      tokens.push({ type: "number", value });
      continue;
    }

    if ("+-*/".includes(char)) {
      tokens.push({ type: "operator", value: char });
      index += 1;
      continue;
    }

    if (char === "(" || char === ")") {
      tokens.push({ type: "paren", value: char });
      index += 1;
      continue;
    }

    if (char === "%") {
      const token = tokens.at(-1);
      if (!token || token.type !== "number") {
        throw new Error("Invalid percent");
      }
      token.value /= 100;
      index += 1;
      continue;
    }

    throw new Error("Unknown token");
  }

  return tokens;
}

function evaluateExpression(rawExpression) {
  if (!rawExpression || OPERATORS.has(rawExpression.at(-1)) || rawExpression.at(-1) === ".") {
    throw new Error("Incomplete expression");
  }

  const tokens = tokenize(rawExpression);
  const output = [];
  const operators = [];
  const precedence = { "+": 1, "-": 1, "*": 2, "/": 2 };

  tokens.forEach((token) => {
    if (token.type === "number") {
      output.push(token);
      return;
    }

    if (token.type === "operator") {
      while (
        operators.length &&
        operators.at(-1).type === "operator" &&
        precedence[operators.at(-1).value] >= precedence[token.value]
      ) {
        output.push(operators.pop());
      }
      operators.push(token);
      return;
    }

    if (token.value === "(") {
      operators.push(token);
      return;
    }

    while (operators.length && operators.at(-1).value !== "(") {
      output.push(operators.pop());
    }

    if (!operators.length) {
      throw new Error("Mismatched parentheses");
    }
    operators.pop();
  });

  while (operators.length) {
    const token = operators.pop();
    if (token.value === "(") {
      throw new Error("Mismatched parentheses");
    }
    output.push(token);
  }

  const stack = [];
  output.forEach((token) => {
    if (token.type === "number") {
      stack.push(token.value);
      return;
    }

    const right = stack.pop();
    const left = stack.pop();

    if (left === undefined || right === undefined) {
      throw new Error("Invalid expression");
    }

    const result = {
      "+": left + right,
      "-": left - right,
      "*": left * right,
      "/": right === 0 ? Number.NaN : left / right
    }[token.value];

    if (!Number.isFinite(result)) {
      throw new Error("Invalid calculation");
    }

    stack.push(result);
  });

  if (stack.length !== 1) {
    throw new Error("Invalid expression");
  }

  return stack[0];
}

function addHistory(expr, answer) {
  history.unshift({ expression: expr, answer });
  history = history.slice(0, 12);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  renderHistory();
}

function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function renderHistory() {
  historyList.innerHTML = "";
  historyCount.textContent = history.length;

  if (!history.length) {
    const empty = document.createElement("li");
    empty.className = "history-empty";
    empty.textContent = "No calculations yet";
    historyList.appendChild(empty);
    return;
  }

  history.forEach((item) => {
    const entry = document.createElement("li");
    entry.tabIndex = 0;
    entry.innerHTML = `
      <div class="expression">${item.expression}</div>
      <div class="answer">${item.answer}</div>
    `;
    entry.addEventListener("click", () => {
      expression = item.answer.replaceAll(",", "");
      justCalculated = true;
      updateDisplay();
    });
    historyList.appendChild(entry);
  });
}

function copyResult() {
  const result = resultPreview.textContent.replace(/^=\s*/, "");
  if (!expression || result === "Keep typing" || result === "Ready" || result === "Error") {
    return;
  }

  navigator.clipboard?.writeText(result);
  resultPreview.textContent = "Copied";
  window.setTimeout(updateDisplay, 800);
}

document.querySelector(".keypad").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) {
    return;
  }

  const { action, value } = button.dataset;
  if (value) inputValue(value);
  if (action === "clear") clearCalculator();
  if (action === "delete") deleteLast();
  if (action === "toggle-sign") toggleSign();
  if (action === "equals") calculate();
});

document.querySelector(".quick-actions").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) {
    return;
  }

  if (button.dataset.action === "copy") {
    copyResult();
  }

  if (button.dataset.action === "clear-history") {
    history = [];
    localStorage.removeItem(HISTORY_KEY);
    renderHistory();
  }
});

document.addEventListener("keydown", (event) => {
  const keyMap = {
    "*": "×",
    "/": "÷",
    "-": "−",
    Enter: "=",
    Escape: "AC",
    Delete: "AC",
    Backspace: "DEL"
  };

  const key = keyMap[event.key] || event.key;

  if (/^\d$/.test(key) || ["+", "−", "×", "÷", ".", "%", "(", ")"].includes(key)) {
    event.preventDefault();
    inputValue(key);
  } else if (key === "=") {
    event.preventDefault();
    calculate();
  } else if (key === "AC") {
    clearCalculator();
  } else if (key === "DEL") {
    deleteLast();
  }
});

themeToggle.addEventListener("click", () => {
  document.documentElement.classList.toggle("light");
  const theme = document.documentElement.classList.contains("light") ? "light" : "dark";
  localStorage.setItem(THEME_KEY, theme);
});

if (localStorage.getItem(THEME_KEY) === "light") {
  document.documentElement.classList.add("light");
}

renderHistory();
updateDisplay();
