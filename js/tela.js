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

/* ---------- valores escondidos ---------- */
// Só o que está desenhado na tela se esconde. Formulários, planilha e recados continuam com o valor de verdade.
let escondidos = false,
  desenhando = false;
export const valoresEscondidos = () => escondidos;
export const esconderValores = (sim) => {
  escondidos = sim;
};
/** Embrulha uma função que desenha na tela: dentro dela, os valores saem escondidos, se você pediu. */
export const naTela =
  (f) =>
  (...a) => {
    const antes = desenhando;
    desenhando = true;
    try {
      return f(...a);
    } finally {
      desenhando = antes;
    }
  };
const talvez = (texto, algarismos) => (escondidos && desenhando ? texto.replace(algarismos, '••••') : texto);

const real = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const curto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
/** Sempre à vista: para limites e exemplos do próprio app, que não dizem nada sobre você. */
export const dinheiroAVista = (c, moeda = 'BRL') =>
  (moeda === 'BRL' ? real : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda }))
    .format((c || 0) / 100)
    .replace('-', '−');
export const dinheiro = (c, moeda) => talvez(dinheiroAVista(c, moeda), /\d[\d.,]*/);
export const comSinal = (c, moeda) => (c > 0 ? '+' : '') + dinheiro(c, moeda);
export const dinheiroCurto = (c) => talvez(curto.format(c / 100).replace('-', '−'), /\d.*/);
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
