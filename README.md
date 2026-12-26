# AbFi

App de finanças pessoais no estilo do Mobills: contas, cartões, orçamento, metas, investimentos, bens e uma aba de suporte que confere os lançamentos, com os dados chegando pelo Open Finance. Roda no seu computador ou inteiro dentro do iPhone.

## Começar no computador

1. Instale o [Node.js](https://nodejs.org) 24 LTS (24.22.1 ou mais novo).
2. Nesta pasta, rode:

   ```
   npm ci
   npm start
   ```

3. Abra <http://localhost:3000> e crie sua senha.

Para conhecer o app com dados fictícios, abra <http://localhost:3000/?demo>.

## Conectar os bancos

O caminho é o [Pluggy Passport](https://passport.pluggy.ai) (antigo Meu Pluggy), gratuito para uso pessoal. A tela **Conexões** mostra os mesmos passos.

1. No Passport, conecte seus bancos e corretoras na Carteira. A autorização acontece no app do próprio banco.
2. Em **Acesso via API**, confirme o CPF, escolha os bancos e crie o acesso. Guarde o Client ID e o Client Secret: o secret aparece uma vez só.
3. No AbFi, em **Conexões**, cole as duas credenciais.
4. De volta ao Passport, em **Conexões na API**, copie o `itemId` de cada banco com o status "Disponível na API" e cole no AbFi. Os IDs da Carteira e do MCP não funcionam aqui.

## O que saber antes de confiar nos números

- **Não é em tempo real.** A Pluggy lê os bancos cerca de uma vez por dia. O AbFi consulta a Pluggy a cada 6 horas e no botão "Buscar dados novos".
- **Só leitura.** O app não paga, não transfere e não investe.
- **"Entrou", "Saiu" e "Resultado" seguem o dinheiro na conta.** A compra no cartão só pesa quando a fatura é paga. Logo abaixo, o app mostra as compras no cartão do mês e o resultado pelo que você gastou, na conta e no cartão, sem a fatura paga, cujas compras já contaram.
- **Categorias e limites contam pela data da compra**, inclusive no cartão, e as parcelas, no mês de cada uma. O pagamento da fatura não soma ali, porque as compras já somaram. Sem nenhum cartão conectado, o pagamento soma. Quando duas regras de categoria servem, vale a de texto mais longo. Se você tem um cartão conectado e outro não, mude a categoria do pagamento do segundo para "Fatura de cartão não conectado".
- **Aplicações, resgates e transferências entre suas contas** ficam fora de "Entrou" e "Saiu".
- **Renomear uma parcela renomeia a compra inteira**, inclusive as parcelas que ainda vão chegar do banco. A categoria e a nota continuam individuais.
- **"Fatura em aberto" é uma estimativa**: soma as compras feitas depois do último fechamento informado pelo banco.
- **Cartão que não conecta** pode ser cadastrado à mão em Cartões, com o valor de cada fatura. Ela entra no total das faturas e, até ser paga, diminui o patrimônio. O gasto conta pelo pagamento, também nas categorias: o app procura na conta um Pix, boleto ou débito de cartão de mesmo valor e o marca como "Fatura de cartão não conectado". Um valor redondo, ou uma compra em loja, só conta como pagamento se você mudar a categoria dele.
- **Ler fatura**, em Cartões, lança as compras de um cartão que não conecta a partir do arquivo dela (PDF, Excel, CSV ou OFX) ou de prints do app do banco, escolhidos todos de uma vez. O texto dos prints é reconhecido no próprio aparelho, com um leitor de 5 MB baixado só na primeira vez, e pode ter erro: prefira o arquivo. O app sugere a categoria de cada uma e compara a soma com o total, e nada é gravado antes de você conferir. As compras contam nas categorias no mês de cada uma, e o pagamento dessa fatura deixa de contar ali. Ler de novo a mesma fatura troca as compras, sem repetir.
- **Ler extrato**, no Extrato, faz o mesmo com a conta de um banco que não conecta, a partir do arquivo dele (PDF, OFX, CSV ou Excel; prints não). O app descobre o que entrou e o que saiu pelo sinal, pelos saldos ou pelo texto, e avisa quando o arquivo não deixa claro. Se o extrato traz os saldos, ele confere se a soma fecha. O que já está na conta vem desmarcado, e uma leitura inteira pode ser desfeita.
- **O que tem data futura é "previsto"** e fica fora das somas, no Resumo, no Extrato e na planilha.
- **O valor igual não basta para um pagamento de fatura ser reconhecido.** O texto, a categoria do banco ou a própria fatura precisa indicar. Na dúvida, o app pergunta na Conferência.
- **Lançamento que some do banco** sai das telas, mas fica guardado por 60 dias, com as suas edições, caso volte. Se o banco mandar uma lista incompleta, nada sai.
- **O mesmo banco conectado duas vezes** é avisado, e em Conexões dá para juntar as duas conexões sem perder o histórico.
- **Suporte** explica como cada lançamento conta, aponta suspeitas (fatura somada nas categorias, cobranças iguais, transferência entre suas contas) e compara o extrato ou a fatura em PDF, OFX, CSV ou Excel com os lançamentos. As respostas são prontas, sem inteligência artificial, e o arquivo é lido no próprio aparelho, sem ser guardado. A leitura de PDF varia com o banco: confira a soma lida com o total da fatura.
- **Contas fixas**, em Planejamento, são o que você paga ou recebe todo mês. O app acha o pagamento no extrato pelo texto, ou pelo mesmo valor perto do vencimento, avisa 3 dias antes e quando não acha. Ele sugere as que já se repetem no seu histórico.
- **A previsão do fim do mês** soma o saldo de hoje, as contas fixas que faltam, os lançamentos com data futura e as faturas que vencem até lá. O gasto do dia a dia não entra, então ela mostra o máximo que pode sobrar.
- **A média de cada categoria**, no Resumo, usa até 6 meses anteriores e, no mês atual, só até o mesmo dia de cada um. Aparece a partir de dois meses completos de lançamentos.
- **O olho ao lado do título** esconde os valores em todas as telas. É só visual: quem protege os dados é a senha.
- **Investimentos** mostram o saldo e o resultado que a instituição informa. Cada uma calcula o resultado de um jeito. Não use para declarar imposto.
- **Ler documento**, em Investimentos, traz de um arquivo (PDF, Excel ou CSV) a posição de bancos e corretoras que não conectam, com a classe de cada investimento. O arquivo de posição da Área do Investidor da B3 reúne várias corretoras. Esses valores não mudam sozinhos: para atualizar, leia um arquivo novo. Quando há valor bruto e líquido, vale o líquido. Cada corretora escreve de um jeito, então confira o que foi lido antes de salvar.
- **Imóveis, veículos e outros bens** você cadastra em Bens, no Resumo, e atualiza quando o valor mudar. Se houver financiamento, só a parte já paga entra no patrimônio. Incluir ou reavaliar um bem também move a linha de evolução.
- **A evolução do patrimônio** começa no dia em que você passa a usar o app: o Open Finance não informa saldos passados.

## No iPhone

O AbFi tem uma versão que roda inteira dentro do iPhone, sem computador ligado e sem servidor. Ela é um app da web: tem ícone na Tela de Início, abre em tela cheia e funciona sem internet com os últimos dados. Precisa do iOS 17.5 ou mais novo.

1. Monte os arquivos com `npm run iphone`. Eles vão para a pasta `iphone/`. Quem recebeu o `abfi-iphone.zip` já tem essa pasta pronta.
2. Hospede a pasta em um endereço `https://`. São só arquivos do app, sem nenhum dado seu. Duas opções gratuitas:
   - **GitHub Pages:** envie o conteúdo da pasta para um repositório público e, em Settings, Pages, escolha a branch `main` e a pasta raiz.
   - **Netlify Drop** (<https://app.netlify.com/drop>): pelo computador, arraste a pasta e entre com uma conta gratuita para ficar com o endereço.
3. No iPhone, abra o endereço no Safari, toque em Compartilhar e em **Adicionar à Tela de Início**.
4. Abra pelo ícone e crie a senha. O Safari e o app instalado guardam dados separados, então comece pelo ícone.

O que muda em relação ao computador:

- **Os dados ficam só naquele iPhone**, criptografados com a sua senha (AES-256). Quem hospeda os arquivos não recebe nada: o app só conversa com a Pluggy.
- **Não há como recuperar a senha.** Guarde-a no app Senhas.
- **Apagar o app da Tela de Início apaga os dados.** Faça backup em Conexões, de preferência todo mês, e salve no app Arquivos. O arquivo também é criptografado.
- **A busca de dados acontece quando o app abre**, se a última leitura tiver mais de 6 horas. A linha de patrimônio ganha um ponto em cada dia em que você abre o app.
- **O app se bloqueia depois de 5 minutos em segundo plano.** O que estava sendo preenchido volta depois da senha.
- **Dá para entrar com Face ID ou Touch ID**, com iOS 18 ou mais novo: ative em Conexões. O iPhone guarda uma chave de acesso (passkey) que abre a chave dos dados, e a senha não é guardada. Quem sabe o código do iPhone também consegue entrar por ali. Trocar a senha ou restaurar um backup desliga, e os backups continuam pedindo a senha.
- **O iPhone e o computador não se sincronizam.** Escolha um deles como principal.
- **Proteja a conta da hospedagem** com verificação em duas etapas: quem controla o endereço controla o código do app.

Quem prefere usar a versão do computador também no celular pode instalar o [Tailscale](https://tailscale.com) nos dois aparelhos e rodar `tailscale serve 3000` no computador, que precisa ficar ligado. Não abra a porta 3000 para a internet.

## Seus dados no computador

Tudo fica na pasta `data/`: o banco de dados, inclusive as credenciais da Pluggy, em um arquivo que só o seu usuário lê. O arquivo não é criptografado, então ative a criptografia do disco (FileVault ou BitLocker). Para fazer backup, pare o app e copie a pasta. Não envie `data/` nem `.env` para ninguém, nem para o GitHub: o `.gitignore` já os exclui.

Esqueceu a senha? Com o app parado, rode:

```
node -e "const{DatabaseSync:D}=require('node:sqlite');new D('data/abfi.db').exec(\"DELETE FROM ajustes WHERE chave='senha'; DELETE FROM sessoes\")"
```

O próximo acesso pede uma senha nova, e os dados continuam lá.

## Para quem for mexer no código

| Onde | O quê |
|---|---|
| `public/js/nucleo.js` | todas as regras de cálculo, em funções puras |
| `public/js/suporte.js` | explicações, conferência automática e perguntas da aba Suporte |
| `public/js/documento.js` | leitura de PDF, OFX e CSV e comparação com os lançamentos |
| `public/js/fatura.js`, `imagem.js` | leitura da fatura, em arquivo ou em prints |
| `public/js/extrato.js` | leitura do extrato da conta: sinal, saldo, categoria e o que já está no app |
| `public/js/fixas.js` | contas fixas, previsão do fim do mês e sugestões |
| `public/ocr/` | Tesseract.js 7.0.0 (Apache 2.0), com o modelo de português `4.0.0_best_int`. Fica fora da instalação no iPhone e é guardado na primeira leitura de imagem |
| `public/pdf/` | PDF.js 5.5.207 (Mozilla, Apache 2.0). As versões de 5.6.83 até antes da 6.2.108 têm falha grave, e as 6.x pedem Safari 18 |
| `public/js/categorias.js` | categorias do app e correspondência com as da Pluggy |
| `public/js/app.js` | ponto de partida: monta a página e leva cada toque à tela dona dele |
| `public/js/telas/` | uma tela por arquivo, e as peças comuns: `estado.js` (dados e escolhas), `dialogo.js` (formulários e recados), `pecas.js` (números, medidores e linhas), `leitura*.js` (Ler fatura, Ler extrato e Ler documento) e `acesso.js` (senha e bloqueio) |
| `public/js/tela.js` | HTML com escape automático e formatação de datas e valores |
| `public/js/carteira.js`, `planilha.js` | leitura dos investimentos e de arquivos do Excel |
| `public/js/motor/conversao.js` | conversão dos dados da Pluggy (sinais, datas, moeda) |
| `public/js/motor/sincronia.js` | leitura, gravação, pareamento de pagamento de fatura e junção de conexões repetidas |
| `public/js/motor/api.js` | rotas e validação, iguais no computador e no iPhone |
| `public/js/motor/aparelho.js`, `cofre.js`, `sqlite.js`, `cliente.js` | só iPhone: sessão, criptografia, banco e acesso à Pluggy |
| `public/js/motor/rosto.js` | só iPhone: Face ID e Touch ID, com chave de acesso (WebAuthn com a extensão PRF) |
| `server/` | só computador: servidor HTTP, senha e arquivo do banco |

`npm test` roda os testes. A única dependência instalada é o SDK oficial da Pluggy; o SQLite para navegador ([sql.js](https://github.com/sql-js/sql.js), licença MIT) já vem em `public/sqlite/`. Valores são inteiros em centavos; positivo entra, negativo sai. O código segue o formato do [Prettier](https://prettier.io), com as opções de `.prettierrc.json`.
