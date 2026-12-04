import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { randomInt } from 'crypto';

export type GstinStatus = 'Active' | 'Cancelled' | 'Suspended';

export interface GstinLookup {
  portalVerified: boolean;
  isMock: boolean;
  status: GstinStatus;
  legalName: string | null;
  tradeName: string | null;
}

export interface EwayBillRecord {
  portalVerified: boolean;
  isMock: boolean;
  status: 'active' | 'expired' | 'cancelled';
  generatedDate: string;
  validUpto: string | null;
  fromGstin: string;
  toGstin: string;
  totalValueMinor: number;
  transporterId: string | null;
  vehicleNumber: string | null;
}

export interface PartAInput {
  consignorGstin: string;
  consigneeGstin: string | null;
  invoiceNumber: string;
  invoiceDate: string;
  invoiceValueMinor: number;
  fromPincode: string;
  toPincode: string;
  distanceKm: number | null;
  items: any[];
}

@Injectable()
export class GspProvider {
  // Mock runs only in development or test, and only when switched on.
  get isMock(): boolean {
    return (
      process.env.EWAYBILL_MOCK_MODE === 'true' &&
      ['development', 'test'].includes(process.env.NODE_ENV || '')
    );
  }

  private notConfigured(): never {
    throw new ServiceUnavailableException({
      code: 'EWAYBILL_GSP_NOT_CONFIGURED',
      message: 'The GST / e-way bill provider is not configured yet.',
    });
  }

  // Mock rule: the 13th character of the GSTIN decides the status.
  // '2' = Cancelled, '3' = Suspended, anything else = Active.
  async lookupGstin(gstin: string): Promise<GstinLookup> {
    if (!this.isMock) this.notConfigured(); // TODO live: call the GSP here
    const flag = gstin.charAt(12);
    const status: GstinStatus =
      flag === '2' ? 'Cancelled' : flag === '3' ? 'Suspended' : 'Active';
    return {
      portalVerified: false,
      isMock: true,
      status,
      legalName: 'MOCK LEGAL NAME PRIVATE LIMITED',
      tradeName: 'MOCK TRADE NAME',
    };
  }

  async getEwayBill(_ewayBillNumber: string): Promise<EwayBillRecord> {
    if (!this.isMock) this.notConfigured(); // TODO live
    const day = 24 * 3600 * 1000;
    return {
      portalVerified: false,
      isMock: true,
      status: 'active',
      generatedDate: new Date(Date.now() - day).toISOString(),
      validUpto: new Date(Date.now() + 4 * day).toISOString(),
      fromGstin: '27AABCU9603R1ZN',
      toGstin: '29AABCM8821K1Z3',
      totalValueMinor: 120000000,
      transporterId: process.env.ZOOP_TRANSPORTER_ID || null,
      vehicleNumber: null,
    };
  }

  // Part-A gives only a temporary slip. No bill number, no validity.
  async generatePartA(_input: PartAInput) {
    if (!this.isMock) this.notConfigured(); // TODO live
    return {
      isMock: true,
      provider: 'MOCK',
      slipNumber: `MOCK-SLIP-${randomInt(100000, 999999)}`,
    };
  }

  // Part-B (truck number) creates the real bill and starts the validity.
  async updatePartB(input: {
    slipNumber: string;
    vehicleNumber: string;
    distanceKm: number | null;
  }) {
    if (!this.isMock) this.notConfigured(); // TODO live
    // Mock only. The real GSP returns the validity, so never calculate it in the app.
    const days = Math.max(1, Math.ceil((input.distanceKm || 200) / 200));
    return {
      isMock: true,
      ewayBillNumber: `MOCK-${randomInt(1000000000, 10000000000)}`,
      validUpto: new Date(Date.now() + days * 24 * 3600 * 1000).toISOString(),
    };
  }
}
