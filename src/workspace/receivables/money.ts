import { BadRequestException } from '@nestjs/common';

export function parseMoney(value: string): bigint {
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(value)) {
    throw new BadRequestException('กรอกจำนวนเงินเป็นตัวเลขทศนิยมไม่เกิน 2 ตำแหน่ง');
  }
  const [whole, fraction = ''] = value.split('.');
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (cents === 0n) {
    throw new BadRequestException('จำนวนเงินต้องมากกว่าศูนย์');
  }
  return cents;
}

export function formatMoney(cents: bigint): string {
  const absolute = cents < 0n ? -cents : cents;
  return `${cents < 0n ? '-' : ''}${absolute / 100n}.${(absolute % 100n).toString().padStart(2, '0')}`;
}
