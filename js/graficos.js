import { dataCurta, dinheiro, dinheiroCurto, html, inicial, mesCurto, mesLongo, naTela, por } from './tela.js';

const passoRedondo = (v) => {
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= v);
};
function escala(min, max, n = 3) {
  if (min === max) {
    min -= Math.abs(min) * 0.1 || 100;
    max += Math.abs(max) * 0.1 || 100;
  }
  const passo = passoRedondo((max - min) / n),
    de = Math.floor(min / passo) * passo,
    marcas = [];
  for (let v = de; v < max + passo; v += passo) {
    marcas.push(Math.round(v));
    if (v >= max) break;
  }
  return { de, ate: marcas.at(-1), marcas };
}
/** Desenha na largura real e redesenha quando ela muda. */
function montar(alvo, f) {
  const desenhar = naTela(f);
  let largura = 0;
  const observador = new ResizeObserver(() => {
    const w = Math.round(alvo.clientWidth);
    if (w && w !== largura) {
      largura = w;
      desenhar(w);
    }
  });
  observador.observe(alvo);
}
/** Leitura por mouse, toque e setas do teclado. */
function leitura(alvo, posicoes, texto, marcar) {
  const svg = alvo.querySelector('svg'),
    dica = alvo.querySelector('.dica');
  let atual = posicoes.length - 1;
  const mostrar = (i) => {
    atual = i;
    marcar(i);
    naTela(() => por(dica, texto(i)))();
    dica.hidden = false;
    const l = dica.offsetWidth;
    dica.style.left = `${Math.max(0, Math.min(alvo.clientWidth - l, posicoes[i] - l / 2))}px`;
  };
  const esconder = () => {
    dica.hidden = true;
    marcar(-1);
  };
  const perto = (e) => {
    const x = e.clientX - svg.getBoundingClientRect().left;
    return posicoes.reduce((m, p, i) => (Math.abs(p - x) < Math.abs(posicoes[m] - x) ? i : m), 0);
  };
  svg.addEventListener('pointermove', (e) => mostrar(perto(e)));
  svg.addEventListener('pointerdown', (e) => mostrar(perto(e)));
  svg.addEventListener('pointerleave', esconder);
  svg.addEventListener('blur', esconder);
  svg.addEventListener('focus', () => mostrar(atual));
  svg.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d) {
      e.preventDefault();
      mostrar(Math.max(0, Math.min(posicoes.length - 1, atual + d)));
    }
  });
}

// Espaço à direita para o maior rótulo do eixo: "1,5 mil" cortado viraria "1,5 mi".
const margem = (marcas) => 12 + 6.6 * Math.max(5, ...marcas.map((m) => dinheiroCurto(m).length));

export function linha(alvo, pontos, nome, altura = 180) {
  montar(alvo, (w) => {
    const t = pontos.map((p) => Date.parse(p.data)),
      esc = escala(Math.min(...pontos.map((p) => p.valor)), Math.max(...pontos.map((p) => p.valor)));
    const e = 6,
      d = margem(esc.marcas),
      topo = 10,
      base = altura - 26;
    const x = (i) => e + ((t[i] - t[0]) / (t.at(-1) - t[0])) * (w - e - d),
      y = (v) => base - ((v - esc.de) / (esc.ate - esc.de)) * (base - topo);
    const caminho = pontos.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.valor).toFixed(1)}`).join(''),
      fim = pontos.length - 1;
    // Um rótulo por mês, saltando meses quando não cabem.
    const meses = [];
    pontos.forEach((p, i) => {
      const m = p.data.slice(0, 7);
      if (meses.at(-1)?.m !== m) meses.push({ m, x: x(i) });
    });
    const salto = Math.ceil(meses.length / Math.max(2, Math.floor((w - e - d) / 52)));
    por(
      alvo,
      html`<svg width="${w}" height="${altura}" tabindex="0" role="img" aria-label="${nome}: de ${dinheiro(pontos[0].valor)} em ${dataCurta(pontos[0].data)} para ${dinheiro(pontos[fim].valor)} em ${dataCurta(pontos[fim].data)}">
      ${esc.marcas.map((m) => html`<line class="grade" x1="${e}" x2="${w - d}" y1="${y(m)}" y2="${y(m)}"/><text x="${w - d + 8}" y="${y(m) + 4}">${dinheiroCurto(m)}</text>`)}
      ${meses.filter((m, i) => i % salto === 0 && m.x < w - d - 24).map((m) => html`<text x="${m.x}" y="${altura - 6}">${mesCurto(m.m)}</text>`)}
      <path class="traco" d="${caminho}"/>
      <line class="mira" y1="${topo}" y2="${base}" hidden/><circle class="ponto" r="4.5" cx="${x(fim)}" cy="${y(pontos[fim].valor)}"/></svg><div class="dica" hidden></div>`,
    );
    const mira = alvo.querySelector('.mira'),
      ponto = alvo.querySelector('.ponto');
    leitura(
      alvo,
      pontos.map((_, i) => x(i)),
      (i) => html`<b>${dinheiro(pontos[i].valor)}</b>${dataCurta(pontos[i].data)}`,
      (i) => {
        const j = i < 0 ? fim : i;
        mira.toggleAttribute('hidden', i < 0);
        mira.setAttribute('x1', x(j));
        mira.setAttribute('x2', x(j));
        ponto.setAttribute('cx', x(j));
        ponto.setAttribute('cy', y(pontos[j].valor));
      },
    );
  });
}

export function barras(alvo, serie, altura = 220) {
  montar(alvo, (w) => {
    const esc = escala(0, Math.max(100, ...serie.flatMap((s) => [s.entrou, s.saiu])));
    const d = margem(esc.marcas),
      topo = 10,
      base = altura - 26,
      faixa = (w - d) / serie.length,
      larg = Math.min(24, faixa * 0.3);
    const y = (v) => base - (Math.max(0, v) / esc.ate) * (base - topo),
      centro = (i) => faixa * i + faixa / 2;
    const barra = (cls, x0, v) => {
      const y0 = y(v),
        h = base - y0,
        r = Math.min(4, h);
      return (
        h > 0 &&
        html`<path class="${cls}" d="M${x0},${base}V${y0 + r}q0,${-r} ${r},${-r}H${x0 + larg - r}q${r},0 ${r},${r}V${base}Z"/>`
      );
    };
    por(
      alvo,
      html`<svg width="${w}" height="${altura}" tabindex="0" role="img" aria-label="Entradas e saídas por mês; use as setas para ler cada mês">
      ${esc.marcas.map((m) => html`<line class="grade" x1="0" x2="${w - d}" y1="${y(m)}" y2="${y(m)}"/><text x="${w - d + 8}" y="${y(m) + 4}">${dinheiroCurto(m)}</text>`)}
      ${serie.map((s, i) => html`<g class="mes">${barra('entrou', centro(i) - larg - 1, s.entrou)}${barra('saiu', centro(i) + 1, s.saiu)}<text x="${centro(i)}" y="${altura - 6}" text-anchor="middle">${mesCurto(s.mes)}</text></g>`)}</svg><div class="dica" hidden></div>`,
    );
    const grupos = [...alvo.querySelectorAll('.mes')];
    leitura(
      alvo,
      serie.map((_, i) => centro(i)),
      (i) =>
        html`<b>${inicial(mesLongo(serie[i].mes))}</b>Entrou ${dinheiro(serie[i].entrou)}<br>Saiu ${dinheiro(serie[i].saiu)}<br>Resultado ${dinheiro(serie[i].resultado)}${serie[i].cartao !== 0 && html`<br>Compras no cartão ${dinheiro(serie[i].cartao)}`}`,
      (i) => grupos.forEach((g, j) => g.classList.toggle('apagado', i >= 0 && j !== i)),
    );
  });
}
