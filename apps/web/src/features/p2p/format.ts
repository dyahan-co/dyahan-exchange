export function decimalCents(value: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;

  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

export function formatCents(cents: bigint): string {
  const whole = (cents / 100n).toLocaleString('ru-RU');
  const fraction = String(cents % 100n).padStart(2, '0');
  return `${whole},${fraction}`;
}

export function orderPriceCents(price: number): bigint {
  const cents = decimalCents(String(price));
  if (cents === null) throw new Error('Сервер вернул некорректную цену заявки.');
  return BigInt(cents);
}
