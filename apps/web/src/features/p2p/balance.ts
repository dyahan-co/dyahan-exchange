import { dyahanApi } from '../../api/dyahanApi';
import { session } from '../../auth/session';
import { balanceChanged } from '../../store/balanceSlice';
import type { AppStore } from '../../store';

function safeAmount(value: string): number {
  if (!/^\d+$/.test(value)) throw new Error('Сервер вернул некорректный баланс КУМ.');
  const amount = Number(value);
  if (!Number.isSafeInteger(amount))
    throw new Error('Баланс КУМ превышает поддерживаемый диапазон.');
  return amount;
}

export async function refreshP2PBalance(dispatch: AppStore['dispatch']): Promise<void> {
  const token = session.getToken();
  if (!token) throw new Error('Войдите в аккаунт, чтобы обновить баланс.');

  const wallet = await dyahanApi.wallet(token);
  if (wallet.currency !== 'KUM') throw new Error('Сервер вернул кошелёк в неизвестной валюте.');

  dispatch(
    balanceChanged({
      available: safeAmount(wallet.availableMinor),
      reserved: safeAmount(wallet.heldMinor),
    }),
  );
}
