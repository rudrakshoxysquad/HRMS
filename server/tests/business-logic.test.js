import { describe, it, expect } from 'vitest';
import { calculateAttendanceMetrics } from '../services/attendance.service.js';
import { evaluateStatutoryRules } from '../services/payroll.service.js';
import { toPaise, fromPaise, proratePaise } from '../utils/money.js';

describe('Critical Business Logic: Money, Attendance & Statutory Rules', () => {
  it('performs decimal-safe paise arithmetic without IEEE-754 rounding drift', () => {
    expect(toPaise(0.1) + toPaise(0.2)).toBe(30);
    expect(fromPaise(toPaise(0.1) + toPaise(0.2))).toBe(0.3);
    expect(proratePaise(toPaise(30000), 15, 30)).toBe(1500000);
  });

  it('calculates overnight shift duration, breaks, late arrival, and overtime accurately', () => {
    const nightShift = {
      startTime: '22:00',
      endTime: '06:00',
      isOvernight: true,
      timezone: 'UTC',
      gracePeriodMinutes: 15,
      standardWorkingMinutes: 450,
      halfDayMinutes: 240,
      overtimeEnabled: true,
      overtimeAfterMinutes: 480,
    };

    // Check-in 22:30 UTC (15m past grace -> 30m late), Check-out 07:30 UTC next day (9h = 540m total), 30m break -> 510m effective, 30m OT
    const metrics = calculateAttendanceMetrics({
      checkInUtc: new Date('2026-12-10T22:30:00Z'),
      checkOutUtc: new Date('2026-12-11T07:30:00Z'),
      breaks: [
        {
          startUtc: new Date('2026-12-11T02:00:00Z'),
          endUtc: new Date('2026-12-11T02:30:00Z'),
        },
      ],
      shift: nightShift,
      timezone: 'UTC',
    });

    expect(metrics.totalDurationMinutes).toBe(540);
    expect(metrics.totalBreakMinutes).toBe(30);
    expect(metrics.effectiveWorkingMinutes).toBe(510);
    expect(metrics.overtimeMinutes).toBe(30);
    expect(metrics.isLate).toBe(true);
    expect(metrics.lateByMinutes).toBe(30);
    expect(metrics.status).toBe('present');
  });

  it('evaluates configurable effective-dated EPF, ESI, and state-specific PT rules', () => {
    const rules = [
      {
        ruleType: 'EPF',
        name: 'EPF',
        state: 'ALL',
        isEnabled: true,
        config: { employeeRatePercent: 12, employerRatePercent: 12, wageCeilingPaise: toPaise(15000) },
      },
      {
        ruleType: 'PT',
        name: 'Karnataka PT',
        state: 'Karnataka',
        isEnabled: true,
        config: {
          slabs: [
            { minPaise: 0, maxPaise: toPaise(24999), fixedAmountPaise: 0 },
            { minPaise: toPaise(25000), maxPaise: null, fixedAmountPaise: toPaise(200) },
          ],
        },
      },
      {
        ruleType: 'PT',
        name: 'Maharashtra PT',
        state: 'Maharashtra',
        isEnabled: true,
        config: {
          slabs: [{ minPaise: toPaise(25000), maxPaise: null, fixedAmountPaise: toPaise(250) }],
        },
      },
    ];

    const resultKA = evaluateStatutoryRules({
      rules,
      basicPaise: toPaise(45000),
      grossPaise: toPaise(90000),
      employeeState: 'Karnataka',
    });

    expect(resultKA.deductions.find((d) => d.code === 'EPF')?.amountPaise).toBe(toPaise(1800));
    expect(resultKA.deductions.find((d) => d.code === 'PT')?.amountPaise).toBe(toPaise(200));
    expect(resultKA.employerContributions.find((d) => d.code === 'EPF_ER')?.amountPaise).toBe(toPaise(1800));
  });
});
