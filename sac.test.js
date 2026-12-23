const { test } = require("node:test");
const assert = require("node:assert/strict");
const { calculateSac } = require("./sac");

const base = {
  propertyValue: 13000, downPayment: 1000, months: 12,
  firstDueDate: "2024-01-31", annualRate: (1.01 ** 12 - 1) * 100,
  minimumPayment: 0, annualTR: 0, initialMIP: 0, monthlyDFI: 0, administrativeFee: 0,
  oneTimeAmortizations: [], periodicAmortizations: []
};
const charges = { annualTR: 2, initialMIP: 150, monthlyDFI: 60, administrativeFee: 25 };
function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, actual + " ≠ " + expected);
}
function simulate(options = {}) {
  const result = calculateSac({ ...base, ...options });
  let balance = result.financed;
  for (const r of result.rows) {
    assert.ok(balance > 0 && r.balance >= 0);
    near(r.balance, balance + r.monetaryCorrection - r.regularAmortization - r.extra);
    near(r.totalMonthPayment, r.interest + r.regularAmortization + r.monthlyCharges + r.extra);
    balance = r.balance;
  }
  near(balance, 0);
  near(result.totalPaid, result.financed + result.totalFinancingCost);
  return result;
}

test("SAC tradicional e vencimentos no fim do mês", () => {
  const r = simulate();
  near(r.totalInterest, 780);
  near(r.initialPayment, 1120);
  assert.equal(r.rows.length, 12);
  assert.equal(r.rows[1].dueDate.getDate(), 29);
  assert.equal(r.rows[2].dueDate.getDate(), 31);
});

test("TR acumulada sem dupla cobrança", () => {
  const r = simulate({ annualTR: 2 });
  const factor = 1.02 ** (1 / 12);
  near(r.rows[0].interest, 120 * factor);
  near(r.rows[11].regularAmortization, 1020);
  near(r.rows[0].basePayment, 1120 * factor);
});

test("encargos completos sem extras", () => {
  const r = simulate({ ...charges, months: 420 });
  assert.equal(r.rows.length, 420);
  near(r.rows[0].mip, 150);
  near(r.totalDFI, 420 * 60);
  near(r.totalAdministrativeFees, 420 * 25);
});

test("mínimo, extras simultâneos, MIP e quitação antecipada", () => {
  const r = simulate({
    ...charges, minimumPayment: 1500,
    oneTimeAmortizations: [{ date: "2024-01-01", amount: 500 }],
    periodicAmortizations: [{ every: 2, unit: "months", amount: 200, startInstallment: 1 }]
  });
  near(r.rows[0].totalMonthPayment, 2200);
  near(r.rows[1].mip, 150 * r.rows[0].balance / 12000);
  near(r.rows[1].totalMonthPayment, 1500);
  near(r.rows[2].totalMonthPayment, 1700);
  assert.ok(r.rows.length < 12);
  near(r.totalAdministrativeFees, 25 * r.rows.length);
});

test("limite da última parcela e entrada integral", () => {
  const r = simulate({ ...charges, minimumPayment: 50000 });
  assert.equal(r.rows.length, 1);
  near(r.totalPaid, 12000 * 1.02 ** (1 / 12) * 1.01 + 235);
  const cash = simulate({ ...charges, downPayment: 13000 });
  assert.equal(cash.rows.length, 0);
  assert.equal(cash.totalPaid, 0);
});
