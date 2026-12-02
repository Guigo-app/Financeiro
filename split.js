import { sameUser } from './utils';

// ---------- Regras de divisão ----------
// split_mode: '50_50' = igual entre todos | '100' = só os outros (quem pagou não participa) | '100_<user>' = só aquela pessoa
export function participantes(exp, members) {
  const mode = exp.split_mode || '50_50';
  if (mode === '100') {
    const others = members.filter((m) => !sameUser(m, exp.paid_by));
    return others.length ? others : [exp.paid_by];
  }
  if (mode.startsWith('100_')) {
    const who = mode.slice(4);
    return [members.find((m) => sameUser(m, who)) || who];
  }
  return members.length ? members : [exp.paid_by];
}

export function calcBalances(expenses, members) {
  const net = {};
  members.forEach((m) => { net[m] = 0; });
  expenses.filter((e) => !e.is_settled).forEach((e) => {
    const amt = Number(e.amount) || 0;
    const parts = participantes(e, members);
    const share = amt / parts.length;
    net[e.paid_by] = (net[e.paid_by] || 0) + amt;
    parts.forEach((p) => { net[p] = (net[p] || 0) - share; });
  });
  return net;
}

export function simplify(net) {
  const cred = Object.entries(net).filter(([, v]) => v > 0.005).map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v);
  const debt = Object.entries(net).filter(([, v]) => v < -0.005).map(([k, v]) => ({ k, v: -v })).sort((a, b) => b.v - a.v);
  const out = [];
  let i = 0, j = 0;
  while (i < cred.length && j < debt.length) {
    const amt = Math.min(cred[i].v, debt[j].v);
    out.push({ from: debt[j].k, to: cred[i].k, amount: amt });
    cred[i].v -= amt; debt[j].v -= amt;
    if (cred[i].v < 0.005) i++;
    if (debt[j].v < 0.005) j++;
  }
  return out;
}

