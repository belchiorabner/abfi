// Ler documento: escolher o arquivo da corretora, conferir as posições e salvar.
import { CLASSES_A_MAO, cotejar, lerInvestimentos } from '../carteira.js';
import { soma } from '../nucleo.js';
import { $, dataCurta, dinheiro, html, juntar, plural, por } from '../tela.js';
import { abrir, campoTexto, dialogo, emSeguida, enviar } from './dialogo.js';
import { dados, hoje } from './estado.js';
import { camposDoArquivo, linhaLida, marcadas, NADA_SAI } from './leitura.js';
import { opcoes } from './pecas.js';

export function pedirInvestimentos() {
  const campos = html`<p class="suave pequeno">Para investimentos em bancos e corretoras que não conectam. Use o arquivo com a posição da carteira, em PDF, Excel ou CSV. O app reconhece cada investimento e a classe dele.</p>
    <p class="suave pequeno">Tem mais de uma corretora? A Área do Investidor da B3 junta todas em um arquivo só: abra Extratos, depois Posição, e baixe em Excel.</p>
    ${camposDoArquivo()}
    ${campoTexto('instituicao', 'Onde está (se o arquivo não disser)', '', 60)}
    ${NADA_SAI}`;
  const ler = async (d) => {
    const lido = await lerInvestimentos(d.arquivo, { hoje, senha: d.senha });
    emSeguida(() => conferirInvestimentos(lido, d.instituicao.trim() || lido.instituicao));
  };
  abrir('Ler documento', campos, ler, { botao: 'Ler arquivo' });
}

function conferirInvestimentos(lido, onde) {
  const { itens, ausentes } = cotejar(lido.posicoes, dados, onde);
  const linhaPosicao = (p, i) =>
    linhaLida(i, {
      nome: p.atual?.nome ?? p.nome,
      marcado: !p.conectada && !p.repetida && !p.emprestimo,
      valor: p.saldo,
      opcoes: opcoes(CLASSES_A_MAO, classeAtual(p)),
      rotulo: 'Classe',
      sub: juntar(
        p.atual ? `atualiza, era ${dinheiro(p.atual.saldo)}` : 'novo',
        p.instituicao,
        p.vencimento && `vence em ${dataCurta(p.vencimento)}`,
      ),
      porque: porque(p),
    });
  const campos = html`<p class="suave pequeno">Achei ${plural(itens.length, 'investimento', 'investimentos')}${onde && `, em ${onde}`}. Nada foi gravado ainda.</p>
    <div class="soma" id="d-soma" role="status"></div>
    ${compararComTotais(itens, lido.totais)}
    ${lido.emDolar > 0 && html`<p class="suave pequeno">${lido.emDolar} em dólar ${lido.emDolar === 1 ? 'ficou' : 'ficaram'} de fora. Se quiser, adicione à mão pelo valor em reais.</p>`}
    <ul class="lista">${itens.map(linhaPosicao)}</ul>
    ${
      ausentes.length > 0 &&
      html`<h3>Não vieram neste arquivo</h3>
      <p class="suave pequeno">Estão no app, na mesma instituição. Se você vendeu ou resgatou, marque para excluir.</p>
      <div>${ausentes.map((i, k) => html`<label class="marcar"><input type="checkbox" name="x-${k}"> <span>Excluir ${i.nome}, ${dinheiro(i.saldo)}</span></label>`)}</div>`
    }`;
  const salvar = async (d, form) => {
    const linhas = marcadas(form, itens, { estrito: true }),
      sair = ausentes.filter((_, k) => d[`x-${k}`]).map((i) => i.id);
    if (!linhas.length && !sair.length) throw new Error('Marque pelo menos um investimento.');
    if (linhas.some((l) => l.v < 0)) throw new Error('O valor de um investimento não pode ser negativo.');
    await enviar('POST', 'posicoes', { excluir: sair, itens: linhas.map(paraGravar) }, 'Investimentos atualizados');
  };
  abrir('Conferir investimentos', campos, salvar, { botao: 'Salvar investimentos', longo: true });

  const form = $('form', dialogo);
  const refazer = () => {
    const linhas = marcadas(form, itens),
      novas = linhas.filter((l) => !l.x.atual).length,
      mudam = linhas.length - novas;
    const quais = juntar(
      novas > 0 && plural(novas, 'novo', 'novos'),
      mudam > 0 && plural(mudam, 'atualizado', 'atualizados'),
    );
    const total = dinheiro(soma(linhas, (l) => l.v));
    por(
      $('#d-soma'),
      html`<p>${linhas.length} de ${itens.length} marcados, somando <b>${total}</b>${quais && `: ${quais}`}.</p>`,
    );
  };
  form.addEventListener('input', refazer);
  refazer();
}
const classeAtual = (p) => (CLASSES_A_MAO.some(([id]) => id === p.atual?.subtipo) ? p.atual.subtipo : p.subtipo);
function porque(p) {
  if (p.conectada) return `já vem de ${p.conectada}, que está conectado`;
  if (p.repetida) return 'aparece duas vezes no arquivo';
  if (p.emprestimo) return 'é empréstimo de ativos: veja se já não está na lista';
  return p.incerta && 'confira o valor: a linha tem mais de um';
}
/** A soma do que foi lido bate com algum total escrito no arquivo? */
function compararComTotais(itens, totais) {
  const liquido = soma(itens, (p) => p.saldo),
    bruto = soma(itens, (p) => p.bruto),
    maior = Math.max(0, ...totais);
  if (totais.includes(liquido))
    return html`<p class="suave pequeno">Tudo o que foi lido soma ${dinheiro(liquido)}, igual a um total escrito no arquivo.</p>`;
  if (totais.includes(bruto))
    return html`<p class="suave pequeno">O valor bruto do que foi lido soma ${dinheiro(bruto)}, igual a um total escrito no arquivo. O app usa o valor líquido, que soma ${dinheiro(liquido)}.</p>`;
  return (
    maior > Math.max(liquido, bruto) &&
    html`<p class="alerta pequeno">O arquivo traz um total de ${dinheiro(maior)}, e o que li soma ${dinheiro(liquido)}. Veja se falta algum.</p>`
  );
}
/** O que o arquivo não diz (valor aplicado, vencimento) continua como estava. */
const paraGravar = ({ x, v, escolha }) => ({
  id: x.atual?.id,
  nome: x.atual?.nome ?? x.nome,
  subtipo: escolha,
  instituicao: x.atual?.instituicao ?? x.instituicao,
  saldo: v,
  aplicado: x.aplicado ?? x.atual?.aplicado ?? null,
  vencimento: x.vencimento ?? x.atual?.vencimento ?? null,
});
