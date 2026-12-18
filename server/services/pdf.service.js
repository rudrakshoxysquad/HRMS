import PDFDocument from 'pdfkit';
import { formatCurrencyFromPaise } from '../utils/money.js';

function streamPdfToBuffer(buildFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 45, size: 'A4' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    buildFn(doc);
    doc.end();
  });
}

export async function generatePayslipPdf(payslip, organization) {
  const snap = payslip.snapshot;
  const currency = organization?.currency || 'INR';

  return streamPdfToBuffer((doc) => {
    // Header
    doc.rect(0, 0, 595, 85).fill('#0f172a');
    doc.fillColor('#ffffff').fontSize(18).font('Helvetica-Bold').text(organization?.name || 'Enterprise Organization', 45, 25);
    doc.fontSize(10).font('Helvetica').fillColor('#cbd5e1').text(
      `${organization?.address?.city || ''} ${organization?.address?.state || ''} • Payslip #${payslip.payslipNumber}`,
      45,
      50
    );
    doc.fontSize(12).font('Helvetica-Bold').fillColor('#ffffff').text(payslip.periodLabel, 420, 32, { align: 'right', width: 130 });

    doc.fillColor('#0f172a').fontSize(11).font('Helvetica-Bold').text('Employee Summary', 45, 105);
    doc.moveTo(45, 120).lineTo(550, 120).strokeColor('#e2e8f0').stroke();

    const emp = snap.employee || {};
    doc.fontSize(9.5).font('Helvetica');
    doc.text(`Employee Name: ${emp.fullName || '—'}`, 45, 130);
    doc.text(`Employee ID: ${emp.employeeCode || '—'}`, 310, 130);
    doc.text(`Department: ${emp.department || '—'}`, 45, 147);
    doc.text(`Designation: ${emp.designation || '—'}`, 310, 147);
    doc.text(`PAN: ${emp.pan || '—'}`, 45, 164);
    doc.text(`UAN: ${emp.uan || '—'}`, 310, 164);
    doc.text(`Payable Days: ${snap.payableDays} / ${snap.calendarDays}`, 45, 181);
    doc.text(`Unpaid Leave Days: ${snap.unpaidLeaveDays || 0}`, 310, 181);

    // Earnings & Deductions Table
    let y = 215;
    doc.rect(45, y, 245, 24).fill('#f1f5f9');
    doc.rect(305, y, 245, 24).fill('#f1f5f9');
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10);
    doc.text('EARNINGS', 55, y + 7);
    doc.text('AMOUNT', 210, y + 7, { width: 70, align: 'right' });
    doc.text('DEDUCTIONS', 315, y + 7);
    doc.text('AMOUNT', 470, y + 7, { width: 70, align: 'right' });

    y += 32;
    doc.font('Helvetica').fontSize(9.5);
    const earnings = [...(snap.earningsBreakdown || [])];
    if (snap.overtimePayPaise > 0) earnings.push({ name: 'Overtime Pay', earnedAmountPaise: snap.overtimePayPaise });
    if (snap.bonusPaise > 0) earnings.push({ name: 'Bonus', earnedAmountPaise: snap.bonusPaise });
    if (snap.arrearsPaise > 0) earnings.push({ name: 'Arrears', earnedAmountPaise: snap.arrearsPaise });
    if (snap.reimbursementsPaise > 0) earnings.push({ name: 'Expense Reimbursements', earnedAmountPaise: snap.reimbursementsPaise });

    const deductions = [...(snap.deductionsBreakdown || [])];
    if (snap.loanRecoveryPaise > 0) deductions.push({ name: 'Loan / Advance Recovery', amountPaise: snap.loanRecoveryPaise });

    const rows = Math.max(earnings.length, deductions.length);
    for (let i = 0; i < rows; i += 1) {
      const e = earnings[i];
      const d = deductions[i];
      if (e) {
        doc.fillColor('#334155').text(e.name || e.code, 55, y, { width: 150 });
        doc.text(formatCurrencyFromPaise(e.earnedAmountPaise, currency), 205, y, { width: 75, align: 'right' });
      }
      if (d) {
        doc.fillColor('#334155').text(d.name || d.code, 315, y, { width: 150 });
        doc.text(formatCurrencyFromPaise(d.amountPaise, currency), 465, y, { width: 75, align: 'right' });
      }
      y += 18;
    }

    y += 12;
    doc.moveTo(45, y).lineTo(550, y).strokeColor('#cbd5e1').stroke();
    y += 10;
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a');
    doc.text('Gross Earnings', 55, y);
    doc.text(formatCurrencyFromPaise(snap.grossEarningsPaise, currency), 205, y, { width: 75, align: 'right' });
    doc.text('Total Deductions', 315, y);
    doc.text(formatCurrencyFromPaise(snap.totalDeductionsPaise, currency), 465, y, { width: 75, align: 'right' });

    y += 30;
    doc.rect(45, y, 505, 42).fill('#eef2ff');
    doc.fillColor('#312e81').fontSize(11).font('Helvetica-Bold').text('NET SALARY PAYABLE', 60, y + 14);
    doc.fontSize(14).text(formatCurrencyFromPaise(snap.netPayPaise, currency), 350, y + 12, { width: 185, align: 'right' });

    doc.fillColor('#64748b').fontSize(8).font('Helvetica').text(
      'This is a computer-generated payslip and does not require a physical signature.',
      45,
      770,
      { align: 'center', width: 505 }
    );
  });
}

export async function generateHrLetterPdf({ title, organization, employee, bodyParagraphs = [] }) {
  return streamPdfToBuffer((doc) => {
    doc.rect(0, 0, 595, 75).fill('#0f172a');
    doc.fillColor('#ffffff').fontSize(17).font('Helvetica-Bold').text(organization?.name || 'Organization', 45, 22);
    doc.fontSize(9.5).font('Helvetica').fillColor('#cbd5e1').text(
      `${organization?.address?.line1 || ''} ${organization?.address?.city || ''} • ${organization?.email || ''}`,
      45,
      46
    );

    doc.fillColor('#0f172a').fontSize(15).font('Helvetica-Bold').text(title, 45, 105, { align: 'center', width: 505 });
    doc.fontSize(10).font('Helvetica').fillColor('#475569').text(`Date: ${new Date().toLocaleDateString('en-IN')}`, 45, 140);
    doc.text(`Employee: ${employee?.fullName || ''} (${employee?.employeeCode || ''})`, 45, 156);

    let y = 190;
    doc.fillColor('#1e293b').fontSize(10.5).font('Helvetica');
    for (const para of bodyParagraphs) {
      doc.text(para, 45, y, { width: 505, lineGap: 4 });
      y = doc.y + 14;
    }

    doc.font('Helvetica-Bold').text('Authorized Signatory', 45, Math.max(y + 30, 650));
    doc.font('Helvetica').fontSize(9.5).text(organization?.name || 'Human Resources', 45, Math.max(y + 46, 666));
  });
}
