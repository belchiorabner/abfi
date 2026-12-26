// tipo: despesa | receita | misto (o sinal decide) | neutro (fora das somas de entrada e saída)
export const CATEGORIAS = [
  { id: 'moradia', nome: 'Moradia', tipo: 'despesa' },
  { id: 'mercado', nome: 'Mercado', tipo: 'despesa' },
  { id: 'alimentacao', nome: 'Restaurantes e delivery', tipo: 'despesa' },
  { id: 'transporte', nome: 'Transporte', tipo: 'despesa' },
  { id: 'saude', nome: 'Saúde e bem-estar', tipo: 'despesa' },
  { id: 'educacao', nome: 'Educação', tipo: 'despesa' },
  { id: 'compras', nome: 'Compras', tipo: 'despesa' },
  { id: 'lazer', nome: 'Lazer', tipo: 'despesa' },
  { id: 'viagem', nome: 'Viagem', tipo: 'despesa' },
  { id: 'digital', nome: 'Assinaturas e digital', tipo: 'despesa' },
  { id: 'servicos', nome: 'Serviços e telefonia', tipo: 'despesa' },
  { id: 'seguros', nome: 'Seguros', tipo: 'despesa' },
  { id: 'impostos', nome: 'Impostos', tipo: 'despesa' },
  { id: 'tarifas', nome: 'Tarifas e juros', tipo: 'despesa' },
  { id: 'obrigacoes', nome: 'Obrigações legais', tipo: 'despesa' },
  { id: 'doacoes', nome: 'Doações', tipo: 'despesa' },
  { id: 'apostas', nome: 'Apostas', tipo: 'despesa' },
  { id: 'cartao-externo', nome: 'Fatura de cartão não conectado', tipo: 'despesa' },
  { id: 'salario', nome: 'Salário', tipo: 'receita' },
  { id: 'honorarios', nome: 'Honorários e negócios', tipo: 'receita' },
  { id: 'rendimentos', nome: 'Rendimentos', tipo: 'receita' },
  { id: 'outras-receitas', nome: 'Outras receitas', tipo: 'receita' },
  { id: 'transferencias', nome: 'Pix, boletos e transferências', tipo: 'misto' },
  { id: 'emprestimos', nome: 'Empréstimos', tipo: 'misto' },
  { id: 'outros', nome: 'Sem categoria', tipo: 'misto' },
  { id: 'entre-contas', nome: 'Entre minhas contas', tipo: 'neutro' },
  { id: 'pagamento-cartao', nome: 'Pagamento de fatura', tipo: 'neutro' },
  { id: 'aplicacoes', nome: 'Aplicações e resgates', tipo: 'neutro' },
];

// IDs da árvore de categorias da Pluggy (GET /categories).
const PLUGGY = {
  '01000000': 'outras-receitas',
  '01010000': 'salario',
  '01030000': 'honorarios',
  '02000000': 'emprestimos',
  '02010000': 'tarifas',
  '02020000': 'tarifas',
  '02030001': 'moradia',
  '02030002': 'transporte',
  '02030003': 'educacao',
  '03000000': 'aplicacoes',
  '03060000': 'rendimentos',
  '04000000': 'entre-contas',
  '05000000': 'transferencias',
  '05100000': 'pagamento-cartao',
  '06000000': 'obrigacoes',
  '07000000': 'servicos',
  '07020000': 'educacao',
  '07030000': 'saude',
  '07040000': 'lazer',
  '08000000': 'compras',
  '08090000': 'outras-receitas',
  '09000000': 'digital',
  10000000: 'mercado',
  11000000: 'alimentacao',
  12000000: 'viagem',
  13000000: 'doacoes',
  14000000: 'apostas',
  15000000: 'impostos',
  16000000: 'tarifas',
  17000000: 'moradia',
  18000000: 'saude',
  19000000: 'transporte',
  20000000: 'seguros',
  21000000: 'lazer',
  99999999: 'outros',
};

/** Procura o ID exato; se não houver, sobe para a subcategoria e depois para o grupo. */
export function categoriaDaPluggy(id) {
  if (!id) return 'outros';
  const s = String(id);
  return PLUGGY[s] ?? PLUGGY[s.slice(0, 4) + '0000'] ?? PLUGGY[s.slice(0, 2) + '000000'] ?? 'outros';
}

// Palpite pelo nome da loja, para o que é lido de uma fatura. A ordem importa: o mais específico vem antes.
const PELO_NOME = [
  ['tarifas', /\b(anuidade|iof|juros|multa|encargos?|tarifas?|mora)\b/],
  [
    'alimentacao',
    /\b(ifood|ifd|uber ?eats|rappi|aiqfome|ze delivery|restaurante?|rest|churrasc\w*|lanch\w*|pizz\w*|(ham)?burg\w*|mc ?donald\w*|arcos dourados|subway|outback|starbucks|cafe\w*|padaria|panific\w*|confeitaria|doceria|sorvet\w*|acai|sushi|temak\w*|bar|boteco|bistro|cantina|delivery)\b/,
  ],
  [
    'transporte',
    /^99\b|\b(uber|99 ?(app|pop|taxis?|tecnologia)|cabify|(auto )?posto|combust\w*|ipiranga|shell|estaciona\w*|parking|estapar|sem parar|veloe|conectcar|pedagio|metro|metrorio|cptm|bilhete unico|sptrans|riocard)\b/,
  ],
  [
    'compras',
    /\b(mercado ?livre|meli|amazon(?! ?prime)|amzn|shopee|shein|aliexpress|magalu|magazine ?luiza|americanas|casas bahia|renner|riachuelo|c ?& ?a|zara|centauro|decathlon|netshoes|leroy merlin|tok ?stok|kabum|fast ?shop|livraria|papelaria|petz|cobasi|pet ?shop|boticario|sephora|nike|adidas)\b/,
  ],
  [
    'mercado',
    /\b(super ?mercados?|hiper ?mercados?|mini ?mercados?|mercado(?! ?pago)|mercearia|carrefour|pao de acucar|assai|atacad\w*|sams club|st marche|zaffari|hortifruti|sacolao|quitanda|acougue|emporio|oxxo)\b/,
  ],
  [
    'saude',
    /\b(farmacias?|drogarias?|drogasil|droga ?raia|raia|pague menos|panvel|laborat\w*|clinica\w*|hospital|medic[oa]s?|odonto\w*|dentista|fisio\w*|psico\w*|academia|smart ?fit|wellhub|gympass|total ?pass|unimed|plano de saude)\b/,
  ],
  [
    'digital',
    /\b(netflix|spotify|prime video|amazon ?prime|disney|hbo|globoplay|deezer|youtube|google|apple|itunes|icloud|microsoft|xbox|playstation|steam|openai|chatgpt|claude|canva|adobe|dropbox|kindle|audible|streaming)\b/,
  ],
  ['educacao', /\b(escola|colegio|faculdade|universidade|cursos?|udemy|alura|coursera|hotmart)\b/],
  [
    'viagem',
    /\b(latam|gol|azul(?! seguros)|booking|airbnb|hote(l|is)|pousada|hostel|decolar|123 ?milhas|maxmilhas|smiles|hurb|cvc|expedia|clickbus|buser|localiza|movida|unidas)\b/,
  ],
  [
    'lazer',
    /\b(cinema\w*|cinemark|cinepolis|kinoplex|ingressos?|ingresso\.com|sympla|eventim|ticketmaster|teatro|parque)\b/,
  ],
  ['seguros', /\b(seguros?|seguradora|sulamerica|tokio marine)\b/],
  ['impostos', /\b(ipva|iptu|darf|detran|receita federal)\b/],
  ['moradia', /\b(aluguel|condominio|enel|cpfl|cemig|sabesp|copasa|sanepar|comgas|energia eletrica)\b/],
  ['servicos', /\b(vivo|claro|tim|telefonica|internet|correios|lavanderia|cartorio)\b/],
  ['doacoes', /\b(doacao|doacoes|unicef|medicos sem fronteiras)\b/],
];
// "PAG*Padaria" é a padaria, e não a maquininha.
const MAQUININHA =
  /^(mercado ?pago|mercadopago|mp|pag ?seguro|pag|pg|ec|ton|stone|sumup|infinitepay|picpay|paypal|ebn|dl|dm|htm) ?\*+ ?/;
/** `texto` já normalizado, sem acento e em minúsculas. Devolve uma categoria ou null. */
export const palpite = (texto) => {
  const t = texto.replace(MAQUININHA, '').replace(/[*_\-/]+/g, ' ');
  return PELO_NOME.find(([, re]) => re.test(t))?.[0] ?? null;
};
