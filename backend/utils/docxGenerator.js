const {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType
} = require("docx");

const C = {
  headerDark: "43192D",
  headerSoft: "FED7AA",
  contactTint: "FFEDD5",
  infoBg: "FFF7ED",
  infoLabel: "EA580C",
  infoValue: "43192D",
  earnHeadBg: "FFEDD5",
  earnHeadTxt: "9A3412",
  earnStripe: "FFF7ED",
  earnAccent: "F97316",
  earnTotal: "C2410C",
  dedHeadBg: "FFE4E6",
  dedHeadTxt: "9F1239",
  dedStripe: "FFF1F2",
  dedAccent: "FB7185",
  dedTotal: "BE123C",
  netBg: "EA580C",
  netLabel: "FED7AA",
  netValue: "FFFFFF",
  text: "2F1F18",
  textMuted: "7C6255",
  borderLight: "F1D8C7",
  bgSubtle: "FFF7ED",
  white: "FFFFFF"
};

const PAGE = {
  width: 8391,
  height: 11906,
  margin: 620
};

const FONT = "Aptos";

function cleanText(value) {
  if (!value) return "";
  return String(value).replace(/\r/g, "").replace(/\*\*/g, "").replace(/\*/g, "").replace(/#{1,6}\s?/g, "").trim();
}

function zmw(value) {
  const num = Number(value || 0);
  return `ZMW ${num.toLocaleString("en-ZM", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const NONE = { style: BorderStyle.NONE, size: 0, color: C.white };
const noBorders = () => ({ top: NONE, bottom: NONE, left: NONE, right: NONE });

function thinBorder(color = C.borderLight) {
  return { style: BorderStyle.SINGLE, size: 1, color };
}

function lightBorders() {
  const b = thinBorder();
  return { top: b, bottom: b, left: b, right: b };
}

function softPanelBorders(color = C.borderLight) {
  const b = thinBorder(color);
  return { top: b, bottom: b, left: b, right: b };
}

function pad(vertical = 90) {
  return { top: vertical, bottom: vertical, left: 140, right: 140 };
}

function spacer(after = 180) {
  return new Paragraph({ spacing: { after } });
}

function txt(text, opts = {}) {
  return new TextRun({
    text: cleanText(text),
    bold: Boolean(opts.bold),
    italics: Boolean(opts.italics),
    color: opts.color || C.text,
    size: opts.size || 15,
    font: opts.font || FONT
  });
}

function buildHeader(company, documentTitle = "P  A  Y  S  L  I  P") {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            borders: noBorders(),
            shading: { type: ShadingType.CLEAR, fill: C.headerDark },
            margins: { top: 220, bottom: 190, left: 220, right: 220 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 40 },
                children: [txt(cleanText(company.name).toUpperCase(), { bold: true, size: 24, color: C.white })]
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 50 },
                children: [txt(documentTitle, { bold: true, size: 18, color: C.white })]
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  txt(
                    [company.address, company.email, company.phone].filter(Boolean).map(cleanText).join("  |  "),
                    { size: 12, color: C.contactTint }
                  )
                ]
              })
            ]
          })
        ]
      })
    ]
  });
}

function buildEmployeeInfo(employee) {
  const fields = [
    ["Employee Name", employee.employeeName],
    ["NRC Number", employee.nrcNumber],
    ["Payroll Period", employee.payrollPeriod || "Current Period"],
    ["Leave Days Accrued", employee.leaveDaysAccrued || 0],
    ["Taxable Gross", zmw(employee.taxableGross)]
  ];

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: fields.map((field, idx) =>
      new TableRow({
        children: [
          new TableCell({
            width: { size: 38, type: WidthType.PERCENTAGE },
            borders: softPanelBorders(),
            shading: { type: ShadingType.CLEAR, fill: C.infoBg },
            margins: pad(60),
            children: [new Paragraph({ children: [txt(field[0], { bold: true, size: 14, color: C.infoLabel })] })]
          }),
          new TableCell({
            width: { size: 62, type: WidthType.PERCENTAGE },
            borders: softPanelBorders(),
            shading: { type: ShadingType.CLEAR, fill: idx % 2 === 0 ? C.white : C.bgSubtle },
            margins: pad(60),
            children: [new Paragraph({ children: [txt(field[1], { bold: true, size: 15, color: C.infoValue })] })]
          })
        ]
      })
    )
  });
}

function buildSection(title, items, totalValue, theme) {
  const headerRow = new TableRow({
    children: [
      new TableCell({
        columnSpan: 2,
        borders: noBorders(),
        shading: { type: ShadingType.CLEAR, fill: theme.headBg },
        margins: pad(60),
        children: [new Paragraph({ children: [txt(`*  ${title}`, { bold: true, size: 16, color: theme.headTxt })] })]
      })
    ]
  });
  const itemRows = items.map((item, idx) =>
    new TableRow({
      children: [
        new TableCell({
          width: { size: 58, type: WidthType.PERCENTAGE },
          borders: softPanelBorders(),
          shading: idx % 2 !== 0 ? { type: ShadingType.CLEAR, fill: theme.stripe } : undefined,
          margins: pad(50),
          children: [new Paragraph({ children: [txt(item.label, { size: 14, color: C.text })] })]
        }),
        new TableCell({
          width: { size: 42, type: WidthType.PERCENTAGE },
          borders: softPanelBorders(),
          shading: idx % 2 !== 0 ? { type: ShadingType.CLEAR, fill: theme.stripe } : undefined,
          margins: pad(50),
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [txt(zmw(item.value), { size: 14, color: C.text })]
            })
          ]
        })
      ]
    })
  );
  const accentTop = { style: BorderStyle.SINGLE, size: 4, color: theme.accent };
  const accentBot = { style: BorderStyle.SINGLE, size: 2, color: theme.accent };
  const side = thinBorder(C.borderLight);
  const totalRow = new TableRow({
    children: [
      new TableCell({
        width: { size: 58, type: WidthType.PERCENTAGE },
        borders: { top: accentTop, bottom: accentBot, left: side, right: side },
        margins: pad(55),
        children: [new Paragraph({ children: [txt(`TOTAL ${title.toUpperCase()}`, { bold: true, size: 14, color: theme.total })] })]
      }),
      new TableCell({
        width: { size: 42, type: WidthType.PERCENTAGE },
        borders: { top: accentTop, bottom: accentBot, left: side, right: side },
        margins: pad(55),
        children: [
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: [txt(zmw(totalValue), { bold: true, size: 15, color: theme.total })]
          })
        ]
      })
    ]
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...itemRows, totalRow]
  });
}

function buildNetPay(netSalary) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            borders: noBorders(),
            shading: { type: ShadingType.CLEAR, fill: C.netBg },
            margins: { top: 120, bottom: 120, left: 180, right: 180 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 20 },
                children: [txt("NET PAY", { bold: true, size: 13, color: C.netLabel })]
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [txt(zmw(netSalary), { bold: true, size: 22, color: C.netValue })]
              })
            ]
          })
        ]
      })
    ]
  });
}

function buildFooter() {
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 120 },
    children: [
      txt("Made with KatumbaPay by Frontline Softwares  |  No signature required", {
        size: 12,
        color: C.textMuted,
        italics: true
      })
    ]
  });
}

function scheduleCell(textValue, opts = {}) {
  return new TableCell({
    borders: softPanelBorders(opts.border || C.borderLight),
    shading: opts.fill ? { type: ShadingType.CLEAR, fill: opts.fill } : undefined,
    margins: pad(opts.pad || 55),
    children: [
      new Paragraph({
        alignment: opts.align || AlignmentType.LEFT,
        children: [txt(textValue, { bold: opts.bold, size: opts.size || 13, color: opts.color || C.text })]
      })
    ]
  });
}

function buildScheduleSummary(company, employees) {
  const totalGross = employees.reduce((sum, employee) => sum + Number(employee.taxableGross || 0), 0);
  const totalDeductions = employees.reduce((sum, employee) => sum + Number(employee.totalDeductions || 0), 0);
  const totalNet = employees.reduce((sum, employee) => sum + Number(employee.netSalary || 0), 0);

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          scheduleCell("Employees", { fill: C.infoBg, bold: true, color: C.infoLabel }),
          scheduleCell(String(employees.length), { fill: C.white, bold: true, align: AlignmentType.RIGHT }),
          scheduleCell("Payment Method", { fill: C.infoBg, bold: true, color: C.infoLabel }),
          scheduleCell(company.paymentMethod || "Bank Transfer", { fill: C.white, bold: true, align: AlignmentType.RIGHT })
        ]
      }),
      new TableRow({
        children: [
          scheduleCell("Total Gross", { fill: C.earnHeadBg, bold: true, color: C.earnTotal }),
          scheduleCell(zmw(totalGross), { fill: C.white, bold: true, align: AlignmentType.RIGHT }),
          scheduleCell("Total Deductions", { fill: C.dedHeadBg, bold: true, color: C.dedTotal }),
          scheduleCell(zmw(totalDeductions), { fill: C.white, bold: true, align: AlignmentType.RIGHT })
        ]
      }),
      new TableRow({
        children: [
          scheduleCell("Net Payroll Payable", { fill: C.netBg, bold: true, color: C.netValue }),
          scheduleCell(zmw(totalNet), { fill: C.netBg, bold: true, color: C.netValue, align: AlignmentType.RIGHT }),
          scheduleCell("Prepared For", { fill: "FFF7ED", bold: true, color: C.infoLabel }),
          scheduleCell(cleanText(company.name), { fill: "FFF7ED", bold: true, align: AlignmentType.RIGHT })
        ]
      })
    ]
  });
}

function buildScheduleTable(employees) {
  const rows = [
    new TableRow({
      children: [
        scheduleCell("#", { fill: C.headerDark, bold: true, color: C.white }),
        scheduleCell("Employee", { fill: C.headerDark, bold: true, color: C.white }),
        scheduleCell("NRC", { fill: C.headerDark, bold: true, color: C.white }),
        scheduleCell("Gross", { fill: C.headerDark, bold: true, color: C.white, align: AlignmentType.RIGHT }),
        scheduleCell("Deductions", { fill: C.headerDark, bold: true, color: C.white, align: AlignmentType.RIGHT }),
        scheduleCell("Net Pay", { fill: C.headerDark, bold: true, color: C.white, align: AlignmentType.RIGHT })
      ]
    })
  ];

  employees.forEach((employee, index) => {
    const fill = index % 2 === 0 ? C.white : C.bgSubtle;
    rows.push(
      new TableRow({
        children: [
          scheduleCell(String(index + 1), { fill }),
          scheduleCell(employee.employeeName, { fill, bold: true }),
          scheduleCell(employee.nrcNumber, { fill }),
          scheduleCell(zmw(employee.taxableGross), { fill, align: AlignmentType.RIGHT }),
          scheduleCell(zmw(employee.totalDeductions), { fill, align: AlignmentType.RIGHT }),
          scheduleCell(zmw(employee.netSalary), { fill, bold: true, color: C.earnTotal, align: AlignmentType.RIGHT })
        ]
      })
    );
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows
  });
}

async function generateA5PayslipBuffer(company, employee) {
  const earnings = [{ label: "Basic Pay", value: employee.baseSalary }, ...employee.allowances];
  const totalEarnings = earnings.reduce((sum, item) => sum + Number(item.value || 0), 0);
  const deductions = [
    { label: "ZRA PAYE", value: employee.zra },
    { label: "NAPSA", value: employee.napsa },
    { label: "NHIMA", value: employee.nhima },
    ...employee.deductions
  ];
  const earningsTheme = {
    headBg: C.earnHeadBg,
    headTxt: C.earnHeadTxt,
    stripe: C.earnStripe,
    accent: C.earnAccent,
    total: C.earnTotal
  };
  const deductionsTheme = {
    headBg: C.dedHeadBg,
    headTxt: C.dedHeadTxt,
    stripe: C.dedStripe,
    accent: C.dedAccent,
    total: C.dedTotal
  };
  const children = [
    buildHeader(company),
    spacer(140),
    buildEmployeeInfo(employee),
    spacer(130),
    buildSection("Earnings", earnings, totalEarnings, earningsTheme),
    spacer(130),
    buildSection("Deductions", deductions, employee.totalDeductions, deductionsTheme),
    spacer(140),
    buildNetPay(employee.netSalary),
    buildFooter()
  ];
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: PAGE.width, height: PAGE.height },
            margin: { top: PAGE.margin, right: PAGE.margin, bottom: PAGE.margin, left: PAGE.margin }
          }
        },
        children
      }
    ]
  });

  return Packer.toBuffer(doc);
}

async function generatePayrollScheduleBuffer(company, employees) {
  const period = employees[0]?.payrollPeriod || "Current Period";
  const children = [
    buildHeader(company, "P A Y R O L L   S C H E D U L E"),
    spacer(140),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
      children: [txt(`PAYROLL PAYMENT SCHEDULE - ${period}`, { bold: true, size: 20, color: C.headerDark })]
    }),
    buildScheduleSummary(company, employees),
    spacer(150),
    buildScheduleTable(employees),
    buildFooter()
  ];
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 620, right: 620, bottom: 620, left: 620 }
          }
        },
        children
      }
    ]
  });

  return Packer.toBuffer(doc);
}

module.exports = { cleanText, generateA5PayslipBuffer, generatePayrollScheduleBuffer };
