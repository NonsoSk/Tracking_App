import { describe, expect, it } from 'vitest';
import { alertKey, matchAlert, parseAlert, senderMatches } from './alerts';
import { buildLedgers } from './ledger';
import { createSampleSnapshot } from './sample';

describe('reading credit alerts', () => {
  it('reads a classic bank SMS', () => {
    const a = parseAlert(
      'Acct: 0123***789\nAmt: NGN60,000.00 CR\nDesc: TRF FROM MUSA ABUBAKAR/OPAY/keke remit\nAvail Bal: NGN1,250,300.25\nDate: 2026-12-05 6:04:11 PM',
    );
    expect(a).toMatchObject({ isCredit: true, amount: 60000, sender: 'MUSA ABUBAKAR', date: '2026-12-05', balance: 1250300 });
    expect(a.narration).toContain('keke remit');
  });

  it('reads a slash-style description with day-first dates', () => {
    const a = parseAlert('Credit\nAmt:NGN60,000.00\nAcc:074****321\nDesc:MOB/UTO/MUSA ABUBAKAR/Keke wk 49\nTime:05/12/2026 18:04\nAvail Bal:NGN310,000.00');
    expect(a).toMatchObject({ isCredit: true, amount: 60000, sender: 'MUSA ABUBAKAR', date: '2026-12-05' });
  });

  it('reads a wallet notification', () => {
    const a = parseAlert('Transfer Received: You have received ₦60,000.00 from AISHA MUSA BELLO. Remark: weekly remittance. Ref: 260512180400123');
    expect(a).toMatchObject({ isCredit: true, amount: 60000, sender: 'AISHA MUSA BELLO', reference: '260512180400123' });
    expect(a.narration).toBe('weekly remittance.');
  });

  it('reads a line-per-field alert without a description label', () => {
    const a = parseAlert('Acct:22XXXX1234\nDT:05/12/2026:18:04\nNIP/MUSA ABUBAKAR/KEKE REMIT\nCR Amt:60,000.00\nBal:450,000.00');
    expect(a).toMatchObject({ isCredit: true, amount: 60000, sender: 'MUSA ABUBAKAR', balance: 450000 });
  });

  it('tells debits apart and never takes the balance for the amount', () => {
    const a = parseAlert('Debit\nAmt: NGN5,000.00 DR\nDesc: POS PURCHASE\nBal: NGN60,000.00');
    expect(a.isCredit).toBe(false);
    expect(a.amount).toBe(5000);
  });

  it('gives the same key for the same alert', () => {
    const t = 'Amt: NGN60,000.00 CR Desc: TRF FROM MUSA/keke Date: 05/12/2026';
    expect(alertKey(parseAlert(t))).toBe(alertKey(parseAlert(t)));
  });
});

describe('matching alerts to remittances', () => {
  it('matches names by any shared real name', () => {
    expect(senderMatches('MUSA ABUBAKAR', ['Musa'])).toBe('Musa');
    expect(senderMatches('AISHA BELLO', ['Musa', 'Aisha Bello'])).toBe('Aisha Bello');
    expect(senderMatches('OPAY TRANSFER', ['Musa'])).toBeNull();
  });

  const today = '2026-11-30';
  const snapshot = createSampleSnapshot(today);
  const ledgers = buildLedgers(snapshot, today);

  it('finds the payment waiting for confirmation first', () => {
    const a = parseAlert('Amt: NGN60,000.00 CR\nDesc: TRF FROM MUSA ABUBAKAR/keke remit\nDate: 28/11/2026');
    const { matches, alreadyUsed } = matchAlert(a, snapshot, ledgers, today);
    expect(alreadyUsed).toBeNull();
    expect(matches[0].payment?.weekDue).toBe('2026-11-28');
    expect(matches[0].score).toBe(100);
  });

  it('flags a different amount and an unknown sender', () => {
    const a = parseAlert('Amt: NGN55,000.00 CR\nDesc: TRF FROM JOHN DOE/rent\nDate: 28/11/2026');
    const { matches } = matchAlert(a, snapshot, ledgers, today);
    expect(matches.every((m) => m.score < 45 + 30)).toBe(true);
  });

  it('refuses an alert that was already used', () => {
    const a = parseAlert('Amt: NGN60,000.00 CR Ref: TRF-XYZ-123456');
    const used = { ...snapshot, payments: [...snapshot.payments, { ...snapshot.payments[0], id: 'x', reference: 'TRF-XYZ-123456' }] };
    expect(matchAlert(a, used, ledgers, today).alreadyUsed?.id).toBe('x');
  });
});
