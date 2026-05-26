const { Readable } = require("stream");
const ExcelJS = require("exceljs");

const AdCampaign = require("../models/AdCampaign");
const GlobalStats = require("../models/GlobalStats");
const ProcessedPayroll = require("../models/ProcessedPayroll");
const { generateA5PayslipBuffer, generatePayrollScheduleBuffer } = require("../utils/docxGenerator");

const requiredEmployeeHeaders = ["employeeName", "nrcNumber"];
const salaryHeaders = ["basicPay", "baseSalary"];
const nrcPattern = /^\d{6}\/\d{2}\/\d$/;

function roundMoney(value) {
  return Math.round(value * 100) / 100;
}

function numberValue(value) {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "object" && value.result !== undefined) return numberValue(value.result);

  const parsed = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function textValue(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "object" && value.text) return String(value.text).trim();
  return String(value).trim();
}

function activeAdvertQuery(placement) {
  const now = new Date();

  return {
    placement,
    isActive: true,
    $and: [
      { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
      { $or: [{ endsAt: null }, { endsAt: { $gte: now } }] }
    ]
  };
}

function safeFilenamePart(value, fallback = "Payroll") {
  return String(value || fallback)
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "");
}

function extractLineItems(row, prefix) {
  const items = [];

  for (let index = 1; index <= 3; index += 1) {
    const label = textValue(row[`${prefix}${index}Label`]);
    const value = numberValue(row[`${prefix}${index}`]);

    if (label && value > 0) {
      items.push({ label, value: roundMoney(value) });
    }
  }

  return items;
}

function calculateZambianPayroll(baseSalary, allowances, deductions) {
  const allowanceTotal = allowances.reduce((sum, item) => sum + item.value, 0);
  const otherDeductionTotal = deductions.reduce((sum, item) => sum + item.value, 0);
  const totalEarnings = baseSalary + allowanceTotal;
  const taxableGross = totalEarnings;
  const napsa = totalEarnings * 0.05;
  const nhima = baseSalary * 0.01;
  const taxableIncome = Math.max(0, taxableGross - napsa - nhima);
  const bands = [
    { limit: 5100, rate: 0 },
    { limit: 7100, rate: 0.2 },
    { limit: 9200, rate: 0.3 },
    { limit: Infinity, rate: 0.37 }
  ];

  let previousLimit = 0;
  let zra = 0;

  for (const band of bands) {
    const taxableSlice = Math.max(0, Math.min(taxableIncome, band.limit) - previousLimit);
    zra += taxableSlice * band.rate;
    previousLimit = band.limit;

    if (taxableIncome <= band.limit) break;
  }

  const totalDeductions = zra + napsa + nhima + otherDeductionTotal;
  let taxBandCategory = "First K5,100.00 @ 0%";

  if (taxableIncome > 9200) {
    taxBandCategory = "K9,200.01 and Above @ 37%";
  } else if (taxableIncome > 7100) {
    taxBandCategory = "K7,100.01 to K9,200.00 @ 30%";
  } else if (taxableIncome > 5100) {
    taxBandCategory = "K5,100.01 to K7,100.00 @ 20%";
  }

  return {
    baseSalary: roundMoney(baseSalary),
    allowanceTotal: roundMoney(allowanceTotal),
    chargeableIncome: roundMoney(taxableIncome),
    taxableGross: roundMoney(taxableGross),
    taxBandCategory,
    zra: roundMoney(zra),
    napsa: roundMoney(napsa),
    nhima: roundMoney(nhima),
    otherDeductionTotal: roundMoney(otherDeductionTotal),
    totalDeductions: roundMoney(totalDeductions),
    netSalary: roundMoney(taxableGross - totalDeductions)
  };
}

async function workbookFromUpload(file) {
  const workbook = new ExcelJS.Workbook();

  if (/\.csv$/i.test(file.originalname) || file.mimetype === "text/csv") {
    await workbook.csv.read(Readable.from(file.buffer));
  } else {
    await workbook.xlsx.load(file.buffer);
  }

  return workbook;
}

function findEmployeeHeaderRow(sheet) {
  let headerRowNumber = 0;

  sheet.eachRow((row, rowNumber) => {
    if (headerRowNumber) return;

    const values = row.values.slice(1).map((value) => textValue(value));
    if (requiredEmployeeHeaders.every((header) => values.includes(header)) && salaryHeaders.some((header) => values.includes(header))) {
      headerRowNumber = rowNumber;
    }
  });

  return headerRowNumber;
}

function extractCorporateMetadata(sheet, headerRowNumber) {
  const company = { name: "", address: "", email: "", phone: "", paymentMethod: "Bank Transfer" };
  const keyMap = {
    "company legal name": "name",
    companyname: "name",
    "physical typing address": "address",
    physicaladdress: "address",
    address: "address",
    email: "email",
    "phone number": "phone",
    phonenumber: "phone",
    phone: "phone",
    "payment method": "paymentMethod",
    paymentmethod: "paymentMethod"
  };

  for (let rowNumber = 1; rowNumber < headerRowNumber; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const key = textValue(row.getCell(1).value).toLowerCase();
    const value = textValue(row.getCell(2).value);
    const normalizedKey = keyMap[key];

    if (normalizedKey && value) {
      company[normalizedKey] = value;
    }
  }

  return company;
}

function parseEmployeeRows(sheet, headerRowNumber, company) {
  const headers = sheet.getRow(headerRowNumber).values.slice(1).map((value) => textValue(value));
  const missingColumns = requiredEmployeeHeaders.filter((header) => !headers.includes(header));

  if (missingColumns.length || !salaryHeaders.some((header) => headers.includes(header))) {
    throw new Error("Spreadsheet must include employeeName, nrcNumber, and basicPay columns.");
  }

  const payslipsData = [];

  sheet.eachRow((excelRow, rowNumber) => {
    if (rowNumber <= headerRowNumber) return;

    const row = {};
    headers.forEach((header, index) => {
      row[header] = excelRow.getCell(index + 1).value;
    });

    if (Object.values(row).every((value) => value === null || value === undefined || value === "")) return;

    const employeeName = textValue(row.employeeName);
    const nrcNumber = textValue(row.nrcNumber);
    const baseSalary = numberValue(row.basicPay || row.baseSalary);

    if (!employeeName || !nrcPattern.test(nrcNumber) || baseSalary <= 0) {
      throw new Error(`Invalid employee values on row ${rowNumber}. NRC must match xxxxxx/xx/x.`);
    }

    const allowances = extractLineItems(row, "allowance");
    const deductions = extractLineItems(row, "deduction");

    payslipsData.push({
      employeeName,
      nrcNumber,
      payrollPeriod: textValue(row.payrollPeriod),
      leaveDaysAccrued: roundMoney(numberValue(row.leaveDaysAccrued)),
      allowances,
      deductions,
      downloaded: false,
      ...calculateZambianPayroll(baseSalary, allowances, deductions)
    });
  });

  if (!payslipsData.length) {
    throw new Error("Spreadsheet must contain at least one valid employee row.");
  }

  if (!company.name) company.name = "KATUMBAPAY CLIENT";

  return payslipsData;
}

async function parsePayrollUpload(file) {
  const workbook = await workbookFromUpload(file);
  const sheet = workbook.worksheets[0];

  if (!sheet) {
    throw new Error("The uploaded workbook does not contain any sheets.");
  }

  const headerRowNumber = findEmployeeHeaderRow(sheet);

  if (!headerRowNumber) {
    throw new Error("Could not find the employee table header row.");
  }

  const company = extractCorporateMetadata(sheet, headerRowNumber);
  const payslipsData = parseEmployeeRows(sheet, headerRowNumber, company);

  return { company, payslipsData };
}

async function processPayroll(req, res, next) {
  try {
    if (!req.file) {
      res.status(400).json({ error: "Upload a valid XLSX or CSV payroll file." });
      return;
    }

    const { company, payslipsData } = await parsePayrollUpload(req.file);
    company.paymentMethod = company.paymentMethod || textValue(req.body.paymentMethod) || "Bank Transfer";
    const processedPayroll = await ProcessedPayroll.create({
      companyName: company.name,
      company,
      totalEmployees: payslipsData.length,
      payslipsData
    });

    await GlobalStats.getSingleton();
    await GlobalStats.updateOne(
      { singletonKey: "platform" },
      { $inc: { totalCompaniesServed: 1, totalPayslipsProcessed: payslipsData.length } }
    );

    res.json({
      ok: true,
      payrollId: processedPayroll._id,
      resultsUrl: `/payroll/workspace/${processedPayroll._id}`,
      rowCount: payslipsData.length
    });
  } catch (error) {
    error.status = 400;
    next(error);
  }
}

async function paginatedResults(req, res, next) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = [5, 10, 20].includes(Number(req.query.limit)) ? Number(req.query.limit) : 5;
    const payroll = await ProcessedPayroll.findById(req.params.id).lean();

    if (!payroll) {
      res.status(404).json({ error: "Processed payroll run was not found." });
      return;
    }

    const start = (page - 1) * limit;
    const rows = payroll.payslipsData.slice(start, start + limit).map((row, offset) => ({
      index: start + offset,
      employeeName: row.employeeName,
      nrcNumber: row.nrcNumber,
      payrollPeriod: row.payrollPeriod || "Current Period",
      leaveDaysAccrued: row.leaveDaysAccrued || 0,
      taxableGross: row.taxableGross,
      totalDeductions: row.totalDeductions,
      zra: row.zra,
      napsa: row.napsa,
      nhima: row.nhima,
      netSalary: row.netSalary,
      downloaded: Boolean(row.downloaded)
    }));

    res.json({
      payrollId: payroll._id,
      companyName: payroll.companyName,
      totalEmployees: payroll.totalEmployees,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(payroll.totalEmployees / limit)),
      rows
    });
  } catch (error) {
    next(error);
  }
}

async function resultsWorkspace(req, res, next) {
  try {
    const [payroll, leftAd, rightAd] = await Promise.all([
      ProcessedPayroll.findById(req.params.id)
        .select("companyName totalEmployees payslipsData.payrollPeriod")
        .lean(),
      AdCampaign.findOne(activeAdvertQuery("result_left_banner")).sort({ updatedAt: -1 }).lean(),
      AdCampaign.findOne(activeAdvertQuery("result_right_banner")).sort({ updatedAt: -1 }).lean()
    ]);

    if (!payroll) {
      res.status(404).render("index", { stats: await GlobalStats.getSingleton() });
      return;
    }

    const payrollPeriod = payroll.payslipsData[0]?.payrollPeriod || "Current Period";
    const employeeLabel = payroll.totalEmployees === 1 ? "one employee" : `${payroll.totalEmployees.toLocaleString()} employees`;

    res.render("results", {
      payrollId: payroll._id,
      companyName: payroll.companyName,
      employeeLabel,
      payrollPeriod,
      resultAds: {
        left: leftAd,
        right: rightAd
      },
      totalEmployees: payroll.totalEmployees
    });
  } catch (error) {
    next(error);
  }
}

async function downloadPayslip(req, res, next) {
  try {
    const employeeIndex = Number(req.params.employeeIndex);
    const payroll = await ProcessedPayroll.findById(req.params.id);

    if (!payroll || !Number.isInteger(employeeIndex) || employeeIndex < 0 || employeeIndex >= payroll.payslipsData.length) {
      res.status(404).json({ error: "Payslip was not found." });
      return;
    }

    const employee = payroll.payslipsData[employeeIndex];
    const buffer = await generateA5PayslipBuffer(payroll.company, employee);
    payroll.payslipsData[employeeIndex].downloaded = true;
    payroll.markModified("payslipsData");
    await payroll.save();

    const safeName = safeFilenamePart(employee.employeeName, "Employee");
    const safePeriod = safeFilenamePart(employee.payrollPeriod || "Current Period", "Current-Period");
    const filename = `${safeName}-${safePeriod}-Payslip.docx`;

    res.setHeader("Content-Disposition", `attachment; filename=${filename}`);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    res.send(buffer);
  } catch (error) {
    next(error);
  }
}

async function downloadPayrollSchedule(req, res, next) {
  try {
    const payroll = await ProcessedPayroll.findById(req.params.id);

    if (!payroll) {
      res.status(404).json({ error: "Payroll schedule was not found." });
      return;
    }

    const buffer = await generatePayrollScheduleBuffer(payroll.company, payroll.payslipsData);
    const period = payroll.payslipsData[0]?.payrollPeriod || "Current Period";
    const safeCompany = safeFilenamePart(payroll.companyName, "Company");
    const safePeriod = safeFilenamePart(period, "Current-Period");
    const filename = `${safeCompany}-${safePeriod}-Payroll-Schedule.docx`;

    res.setHeader("Content-Disposition", `attachment; filename=${filename}`);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    res.send(buffer);
  } catch (error) {
    next(error);
  }
}

async function downloadTemplate(req, res, next) {
  try {
    const selectedPaymentMethod = textValue(req.query.paymentMethod) || "Bank Transfer";
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Payroll Matrix");

    worksheet.addRow(["KATUMBAPAY PAYROLL MASTER TEMPLATE"]);
    worksheet.addRow(["Complete the company profile below, then enter employee payroll records from row 9."]);
    worksheet.addRow(["Company Legal Name", "Frontline Softwares Limited"]);
    worksheet.addRow(["Physical Typing Address", "Plot 1234, Lusaka"]);
    worksheet.addRow(["Email", "fsmaindesk@gmail.com"]);
    worksheet.addRow(["Phone Number", "+260 977 000 000"]);
    worksheet.addRow(["Payment Method", selectedPaymentMethod]);
    worksheet.addRow([]);
    worksheet.addRow([
      "employeeName",
      "nrcNumber",
      "basicPay",
      "payrollPeriod",
      "leaveDaysAccrued",
      "allowance1Label",
      "allowance1",
      "allowance2Label",
      "allowance2",
      "allowance3Label",
      "allowance3",
      "deduction1Label",
      "deduction1",
      "deduction2Label",
      "deduction2",
      "deduction3Label",
      "deduction3"
    ]);
    worksheet.addRow([
      "Samuel Katumba",
      "123456/78/9",
      15000,
      "May-26",
      12,
      "Meals",
      2000,
      "Transport",
      2500,
      "Reasearch",
      5000,
      "Izwe Loan",
      2500,
      "Tithe",
      1500,
      "Club",
      800
    ]);
    worksheet.mergeCells("A1:Q1");
    worksheet.mergeCells("A2:Q2");
    worksheet.getCell("A1").font = { bold: true, color: { argb: "FFFFFFFF" }, size: 16 };
    worksheet.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF170B3B" } };
    worksheet.getCell("A1").alignment = { horizontal: "center" };
    worksheet.getCell("A2").font = { italic: true, color: { argb: "FF64748B" } };
    worksheet.getCell("A2").alignment = { horizontal: "center" };
    ["A3", "A4", "A5", "A6", "A7"].forEach((cell) => {
      worksheet.getCell(cell).font = { bold: true, color: { argb: "FF9A3412" } };
      worksheet.getCell(cell).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFEDD5" } };
    });
    worksheet.getRow(9).font = { bold: true, color: { argb: "FFFFFFFF" } };
    worksheet.getRow(9).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEA580C" } };
    worksheet.getRow(10).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF7ED" } };
    worksheet.views = [{ state: "frozen", ySplit: 9 }];
    worksheet.columns.forEach((column) => {
      column.width = 20;
    });
    worksheet.eachRow((row) => {
      row.eachCell((cell) => {
        cell.border = {
          top: { style: "thin", color: { argb: "FFE2E8F0" } },
          bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
          left: { style: "thin", color: { argb: "FFE2E8F0" } },
          right: { style: "thin", color: { argb: "FFE2E8F0" } }
        };
        cell.alignment = { vertical: "middle", wrapText: true };
      });
    });

    const buffer = await workbook.xlsx.writeBuffer();

    res.setHeader("Content-Disposition", "attachment; filename=katumbapay-payroll-template.xlsx");
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.send(buffer);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  downloadPayslip,
  downloadPayrollSchedule,
  downloadTemplate,
  paginatedResults,
  processPayroll,
  resultsWorkspace
};
