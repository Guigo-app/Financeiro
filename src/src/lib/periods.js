import { MESES, MESES_LONGOS, parseMoney } from './utils';

// Períodos de um ano conforme a preferência: mensal (Jan…Dez) ou quinzenal (Jan.1, Jan.2…)
export function periodsOf(settings) {
  if (settings?.periodo === 'quinzenal') {
    return MESES.flatMap((m, i) => [1, 2].map((q) => ({
      key: `${m}.${q}`, mes: i, q, short: `${m} ${q}ª`, label: `${q}ª quinz.`, long: `${MESES_LONGOS[i]} · ${q}ª quinzena`,
    })));
  }
  return MESES.map((m, i) => ({ key: m, mes: i, q: 0, short: m, label: m, long: MESES_LONGOS[i] }));
}

// Todas as chaves que pertencem a um mês (para gráficos e totais mensais funcionarem nos dois modos)
export const monthKeys = (mes) => [MESES[mes], `${MESES[mes]}.1`, `${MESES[mes]}.2`];

// Valor de um item no mês inteiro (soma mensal + quinzenas), opcionalmente só o confirmado
export function monthValue({ valores, checks }, anoKey, mes, item, onlyChecked = false) {
  return monthKeys(mes).reduce((acc, k) => {
    const c = checks?.[anoKey]?.[k]?.[item];
    if (onlyChecked && !c) return acc;
    // confirmado com valor real diferente do previsto: o check guarda o valor real
    if (typeof c === 'string') return acc + parseMoney(c);
    return acc + parseMoney(valores?.[anoKey]?.[k]?.[item]);
  }, 0);
}

// Item pago no cartão: o valor já está dentro da fatura, então não entra de novo no saldo
export function isOnCard(settings, item) {
  const p = settings?.itens?.[item]?.pagamento || '';
  return p.startsWith('cartao:') && settings.cartoes?.some((c) => `cartao:${c.id}` === p);
}

export const PAGAMENTOS = [
  { value: '', label: 'Não definido' },
  { value: 'boleto', label: 'Boleto' },
  { value: 'pix', label: 'Pix' },
  { value: 'debito', label: 'Débito em conta' },
  { value: 'caixinha', label: 'Caixinha / reserva' },
];
