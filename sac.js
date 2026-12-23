function addMonths(date, monthsToAdd) {
  const d = new Date(date + "T00:00:00");
  const day = d.getDate();
  d.setMonth(d.getMonth() + monthsToAdd + 1, 0);
  d.setDate(Math.min(day, d.getDate()));
  return d;
}

function monthDiff(fromDate, toDate) {
  const from = new Date(fromDate + "T00:00:00");
  const to = new Date(toDate + "T00:00:00");
  return (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
}

function getExtraAmortization(config, installmentNumber) {
  let total = 0;

  for (const a of config.oneTimeAmortizations) {
    const diff = monthDiff(config.firstDueDate, a.date);
    if (diff + 1 === installmentNumber) total += Number(a.amount);
  }

  for (const a of config.periodicAmortizations) {
    const interval = a.unit === "years" ? a.every * 12 : a.every;
    if (installmentNumber >= a.startInstallment) {
      const delta = installmentNumber - a.startInstallment;
      if (delta % interval === 0) total += Number(a.amount);
    }
  }

  return total;
}

function calculateSac(config) {
  const financed = config.propertyValue - config.downPayment;
  const monthlyRate = Math.pow(1 + config.annualRate / 100, 1 / 12) - 1;
  const monthlyTR = Math.pow(1 + config.annualTR / 100, 1 / 12) - 1;
  const initialCorrectedBalance = financed * (1 + monthlyTR);
  const mipRate = financed > 0 ? config.initialMIP / initialCorrectedBalance : 0;
  const { monthlyDFI: dfi, administrativeFee } = config;
  let sacAmortization = financed / config.months;
  let balance = financed;
  const rows = [];
  let totalPaid = 0, totalInterest = 0, totalMonetaryCorrection = 0;
  let totalMIP = 0, totalDFI = 0, totalAdministrativeFees = 0;

  for (let i = 1; i <= config.months && balance > 0; i++) {
    const monetaryCorrection = balance * monthlyTR;
    balance += monetaryCorrection;
    sacAmortization *= 1 + monthlyTR;
    const interest = balance * monthlyRate;
    const regularAmortization = i === config.months ? balance : Math.min(balance, sacAmortization);
    const mip = balance * mipRate;
    const monthlyCharges = mip + dfi + administrativeFee;
    const basePayment = interest + regularAmortization + monthlyCharges;
    const extraByMinimumPayment = Math.max(0, config.minimumPayment - basePayment);
    const plannedExtra = getExtraAmortization(config, i);
    const remaining = balance - regularAmortization;
    // Absorve resíduos de ponto flutuante para evitar uma parcela adicional.
    const requested = extraByMinimumPayment + plannedExtra;
    const extra = remaining - requested < 1e-7 ? remaining : requested;
    const totalMonthPayment = basePayment + extra;
    balance = remaining - extra;

    totalPaid += totalMonthPayment;
    totalInterest += interest;
    totalMonetaryCorrection += monetaryCorrection;
    totalMIP += mip;
    totalDFI += dfi;
    totalAdministrativeFees += administrativeFee;
    rows.push({
      number: i, dueDate: addMonths(config.firstDueDate, i - 1),
      monetaryCorrection, interest, regularAmortization, mip, dfi, administrativeFee,
      monthlyCharges, basePayment, extra, totalMonthPayment, balance
    });
  }

  const totalFinancingCost = totalInterest + totalMonetaryCorrection + totalMIP + totalDFI + totalAdministrativeFees;
  return {
    financed, rows, totalPaid, totalInterest, totalMonetaryCorrection,
    totalMIP, totalDFI, totalAdministrativeFees, totalFinancingCost,
    initialPayment: rows[0]?.basePayment ?? 0
  };
}

if (typeof module !== "undefined") module.exports = { calculateSac };
