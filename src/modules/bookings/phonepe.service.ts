import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'crypto';

@Injectable()
export class PhonePeService {
  private get merchantId(): string {
    return process.env.PHONEPE_MERCHANT_ID || '';
  }

  private get saltKey(): string {
    return process.env.PHONEPE_SALT_KEY || '';
  }

  private get saltIndex(): string {
    return process.env.PHONEPE_SALT_INDEX || '1';
  }

  private get baseUrl(): string {
    return (process.env.PHONEPE_BASE_URL || 'https://api-preprod.phonepe.com/apis/hermes').replace(/\/$/, '');
  }

  private sign(base64Payload: string, endpoint: string): string {
    const hash = createHash('sha256')
      .update(`${base64Payload}${endpoint}${this.saltKey}`)
      .digest('hex');
    return `${hash}###${this.saltIndex}`;
  }

  async initiatePayment(params: {
    merchantTransactionId: string;
    merchantUserId: string;
    amountMinor: number;
    mobileNumber?: string;
    redirectUrl: string;
    callbackUrl: string;
  }) {
    if (!this.merchantId || !this.saltKey) {
      throw new ServiceUnavailableException({
        code: 'PHONEPE_NOT_CONFIGURED',
        message: 'PhonePe gateway credentials are not configured.',
      });
    }

    const payload = {
      merchantId: this.merchantId,
      merchantTransactionId: params.merchantTransactionId,
      merchantUserId: params.merchantUserId,
      amount: params.amountMinor,
      redirectUrl: params.redirectUrl,
      redirectMode: 'REDIRECT',
      callbackUrl: params.callbackUrl,
      mobileNumber: params.mobileNumber,
      paymentInstrument: { type: 'PAY_PAGE' },
    };

    const base64Payload = Buffer.from(JSON.stringify(payload)).toString('base64');
    const xVerify = this.sign(base64Payload, '/pg/v1/pay');

    const res = await fetch(`${this.baseUrl}/pg/v1/pay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-VERIFY': xVerify,
      },
      body: JSON.stringify({ request: base64Payload }),
    });

    const json: any = await res.json();
    if (!res.ok || !json?.success) {
      throw new ServiceUnavailableException({
        code: 'PHONEPE_INIT_FAILED',
        message: json?.message || 'Failed to initiate PhonePe payment.',
        details: json,
      });
    }

    return {
      merchantTransactionId: params.merchantTransactionId,
      paymentUrl: json?.data?.instrumentResponse?.redirectInfo?.url || null,
      raw: json,
    };
  }

  async checkStatus(merchantTransactionId: string) {
    if (!this.merchantId || !this.saltKey) {
      throw new ServiceUnavailableException({
        code: 'PHONEPE_NOT_CONFIGURED',
        message: 'PhonePe gateway credentials are not configured.',
      });
    }

    const endpoint = `/pg/v1/status/${this.merchantId}/${merchantTransactionId}`;
    const xVerify = this.sign('', endpoint);

    const res = await fetch(`${this.baseUrl}${endpoint}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-VERIFY': xVerify,
        'X-MERCHANT-ID': this.merchantId,
      },
    });

    return res.json();
  }
}
