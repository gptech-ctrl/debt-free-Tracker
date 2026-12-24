import { describe, expect, it } from 'vitest';
import { readBill, readCard, readPucc, readRc } from '../src';

describe('scan parsers', () => {
  it('reads a bill, day first', () => {
    expect(
      readBill(
        'ANNA STORES\nInv No: A-91\nDate 05/12/2026\nSub total 1,100.00\nGrand Total ₹1,234.50',
      ),
    ).toEqual({ merchant: 'ANNA STORES', invoiceNo: 'A-91', date: '2026-12-05', amount: 1234.5 });
    expect(readBill('nothing useful here ###')).toEqual({ merchant: 'nothing useful here ###' });
    expect(readBill('Date 31/02/2026')).toEqual({});
  });

  it('reads a PUCC and an RC', () => {
    expect(
      readPucc(
        'POLLUTION UNDER CONTROL CERTIFICATE\nCertificate SL. No: KL0701234\nRegistration No : KL 07 AB 1234\nDate of Test: 05-12-2026\nValid Upto 04-12-2027\nEmission norms BHARAT STAGE VI\nFuel PETROL',
      ),
    ).toEqual({
      regNo: 'KL07AB1234',
      certNo: 'KL0701234',
      testedOn: '2026-12-05',
      expiresOn: '2027-12-04',
      stage: 'bs6',
      fuel: 'petrol',
    });
    expect(readRc('Regn. No KL07AB1234\nMaker HONDA\nModel ACTIVA 6G')).toEqual({
      regNo: 'KL07AB1234',
      maker: 'HONDA',
      model: 'ACTIVA 6G',
    });
  });

  it('keeps only bank, name and last four digits of a card', () => {
    const got = readCard('HDFC BANK\nREGALIA\n4111 1111 1111 1234\nVALID THRU 12/29\nCVV 123');
    expect(got).toEqual({ bank: 'HDFC Bank', nickname: 'HDFC Bank Regalia', last4: '1234' });
    expect(JSON.stringify(got)).not.toMatch(/4111|123"/);
  });
});
