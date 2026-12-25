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
  '01000000': 'outras-receitas', '01010000': 'salario', '01030000': 'honorarios',
  '02000000': 'emprestimos', '02010000': 'tarifas', '02020000': 'tarifas',
  '02030001': 'moradia', '02030002': 'transporte', '02030003': 'educacao',
  '03000000': 'aplicacoes', '03060000': 'rendimentos',
  '04000000': 'entre-contas',
  '05000000': 'transferencias', '05100000': 'pagamento-cartao',
  '06000000': 'obrigacoes',
  '07000000': 'servicos', '07020000': 'educacao', '07030000': 'saude', '07040000': 'lazer',
  '08000000': 'compras', '08090000': 'outras-receitas',
  '09000000': 'digital', '10000000': 'mercado', '11000000': 'alimentacao', '12000000': 'viagem',
  '13000000': 'doacoes', '14000000': 'apostas', '15000000': 'impostos', '16000000': 'tarifas',
  '17000000': 'moradia', '18000000': 'saude', '19000000': 'transporte', '20000000': 'seguros',
  '21000000': 'lazer', '99999999': 'outros',
};

/** Procura o ID exato; se não houver, sobe para a subcategoria e depois para o grupo. */
export function categoriaDaPluggy(id) {
  if (!id) return 'outros';
  const s = String(id);
  return PLUGGY[s] ?? PLUGGY[s.slice(0, 4) + '0000'] ?? PLUGGY[s.slice(0, 2) + '000000'] ?? 'outros';
}
