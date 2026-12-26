// Utilitários de interface: HTML com escape automático e formatação.
class Seguro {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const parte = (v) =>
  v == null || v === false
    ? ''
    : Array.isArray(v)
      ? v.map(parte).join('')
      : v instanceof Seguro
        ? v.s
        : String(v).replace(/[&<>"']/g, (c) => ESCAPES[c]);
/** Acha um elemento dentro de `onde`, ou na página toda. */
export const $ = (seletor, onde = document) => onde.querySelector(seletor);

/** Todo valor interpolado é escapado, a menos que também venha de html``. */
export const html = (p, ...v) => new Seguro(p.reduce((s, x, i) => s + x + (i < v.length ? parte(v[i]) : ''), ''));
export const por = (alvo, conteudo) => {
  alvo.innerHTML = parte(conteudo);
};

const real = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const curto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
export const dinheiro = (c, moeda = 'BRL') =>
  (moeda === 'BRL' ? real : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda }))
    .format((c || 0) / 100)
    .replace('-', '−');
export const comSinal = (c, moeda) => (c > 0 ? '+' : '') + dinheiro(c, moeda);
export const dinheiroCurto = (c) => curto.format(c / 100).replace('-', '−');
export const paraCampo = (c) => (c == null ? '' : (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }));
export const porcento = (f) => f.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: f < 0.1 ? 1 : 0 });
const meio = (d) => new Date(`${d.length === 7 ? `${d}-01` : d}T12:00:00`);
const formato = (o) => {
  const f = new Intl.DateTimeFormat('pt-BR', o);
  return (d) => f.format(meio(d));
};
export const dataCurta = formato({ day: '2-digit', month: '2-digit', year: 'numeric' });
export const diaMes = (d) =>
  formato({ day: 'numeric', month: 'short' })(d).replace(/ de |\./g, (x) => (x === '.' ? '' : ' '));
export const diaSemana = formato({ weekday: 'long', day: 'numeric', month: 'long' });
export const mesCurto = (d) => formato({ month: 'short' })(d).replace('.', '');
export const mesLongo = formato({ month: 'long', year: 'numeric' });
export const nomeDoMes = formato({ month: 'long' });
/** O dia e a hora de um momento guardado, como 26/12/2026, 14:05. */
export const dataEHora = (momento) =>
  new Date(momento).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
export const inicial = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Junta com um ponto só o que existe: "Banco · final 1234". */
export const juntar = (...partes) => partes.filter(Boolean).join(' · ');
/** "1 lançamento", "2 lançamentos". */
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
