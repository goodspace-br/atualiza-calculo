/* Termos de uso e isenção de responsabilidade do Nexo.
 *
 * ATENÇÃO: o aceite registrado guarda o SHA-256 DESTE ARQUIVO inteiro. Qualquer mudança (até um espaço)
 * vira um texto novo: aumente a `versao` e a `data`, e todos precisarão aceitar de novo. Não editar à toa.
 * O texto foi aprovado pelo usuário em 08/12/2026.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Termos = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const versao = '1';
  const data = '2026-12-08';

  // Cada item vira uma caixa de marcar na tela de aceite e é gravado, com o texto exato, no registro.
  const declaracoes = [
    'Li e compreendi integralmente estes Termos de uso e isenção de responsabilidade.',
    'Sou profissional habilitado ou atuo sob a supervisão de um.',
    'Conferirei todo cálculo, prazo e documento produzido com o Nexo antes de utilizá-lo.',
    'Sou responsável pelos dados que cadastro e por suas cópias de segurança.',
    'Concordo com estes Termos e com o registro do meu aceite descrito no item 6.8.'
  ];

  const html = `
<p>Leia com atenção antes de usar o Nexo. Para usar a ferramenta, é preciso marcar as declarações ao
final e clicar em "Concordo". O aceite é registrado na forma do item 6.8.</p>

<h3>1. O que o Nexo é e o que não é</h3>
<p>1.1. O Nexo é uma <b>ferramenta de apoio</b> ao trabalho do profissional do direito. Ele organiza
processos, faz cálculos de atualização de débitos, sugere datas de prazos, consulta publicações e monta
minutas de petições a partir de modelos.</p>
<p>1.2. O Nexo <b>não presta consultoria jurídica, contábil ou financeira</b>. Ele não substitui o exame do
caso concreto, a leitura dos autos, o título executivo, as decisões judiciais nem o juízo técnico do
profissional que o utiliza.</p>
<p>1.3. O Nexo <b>não é um sistema oficial</b>. Ele não tem vínculo com tribunais, com o Conselho Nacional
de Justiça (CNJ), com o Banco Central do Brasil, com a Ordem dos Advogados do Brasil ou com qualquer órgão
público. Os resultados não têm fé pública nem presunção de exatidão.</p>

<h3>2. Responsabilidade do profissional</h3>
<p>2.1. Todo cálculo, data de prazo, petição, documento ou informação produzido com o Nexo é uma
<b>minuta</b>. Cabe ao usuário conferir, revisar e validar o conteúdo <b>antes</b> de qualquer uso,
protocolo ou juntada aos autos.</p>
<p>2.2. A decisão de usar o resultado é sempre do usuário. Ele responde, perante o cliente, o juízo e
terceiros, pelos atos que praticar no exercício profissional, nos termos da lei e do Estatuto da Advocacia
(Lei 8.906/1994, art. 32).</p>
<p>2.3. Os <b>critérios jurídicos</b> do cálculo (índice de correção, juros, multa, termos iniciais,
honorários, acréscimos legais e suas fontes) são <b>escolhidos e informados pelo usuário</b>. O Nexo não
decide qual critério se aplica ao caso. Ele só executa a conta com os critérios que recebe.</p>

<h3>3. Cálculos</h3>
<p>3.1. O Nexo segue convenções de cálculo descritas na própria memória de cálculo. Por exemplo: correção
pela variação mensal do índice, juros simples <i>pro rata die</i> e imputação de pagamentos conforme o
art. 354 do Código Civil. Essas convenções <b>podem divergir</b> das adotadas por calculadoras de
tribunais, peritos, contadorias judiciais ou pela parte contrária. É do usuário a responsabilidade de
verificar se são adequadas ao título e à decisão do caso.</p>
<p>3.2. Os índices econômicos (INPC, IPCA, IGP-M, Selic, Taxa Legal e outros) vêm de <b>fontes públicas de
terceiros</b>, principalmente o Sistema Gerenciador de Séries Temporais do Banco Central. Esses índices
podem ser publicados com atraso, revisados, corrigidos ou ficar indisponíveis. Um mês sem índice publicado
é tratado conforme indicado na memória de cálculo.</p>
<p>3.3. A importação de relatórios, listas de parcelas e guias de custas por texto copiado (inclusive de
documentos digitalizados) <b>pode ler valores ou datas de forma errada ou incompleta</b>. O usuário deve
conferir os dados importados com o documento original.</p>
<p>3.4. Arredondamentos, a data-base escolhida e a qualidade dos dados informados afetam o resultado. O Nexo
não garante que o valor calculado será aceito ou homologado em juízo.</p>

<h3>4. Prazos e intimações</h3>
<p>4.1. As datas de prazo mostradas pelo Nexo são <b>sugestões</b> calculadas a partir de regras gerais (por
exemplo, disponibilização no Diário de Justiça Eletrônico Nacional, contagem em dias úteis e suspensão de
fim de ano). Elas <b>não substituem</b> a contagem feita pelo próprio profissional nem a informação do
sistema processual do tribunal.</p>
<p>4.2. Por padrão, o Nexo considera só os feriados nacionais. <b>Feriados estaduais, municipais, forenses,
pontos facultativos, suspensões de expediente e indisponibilidades de sistema não são incluídos
automaticamente.</b> O usuário precisa cadastrá-los e conferi-los.</p>
<p>4.3. A ciência por outros meios (por exemplo, pelo portal do sistema processual), a interpretação do ato
judicial e as regras próprias de cada tribunal podem alterar o termo inicial e o final do prazo. O Nexo não
considera essas situações.</p>
<p>4.4. A busca de publicações depende de um <b>serviço público de terceiros</b> (API do CNJ), que pode estar
fora do ar, incompleto, atrasado ou alterado sem aviso. A ausência de uma publicação no Nexo <b>não
significa</b> que ela não exista. O acompanhamento processual pelos meios oficiais continua sendo obrigação
do profissional.</p>
<p>4.5. Sugestões automáticas de prazo, de situação do processo, de dados das partes ou de modelo de petição
são feitas por leitura automática de texto. Elas <b>podem errar</b> e devem ser conferidas.</p>
<p>4.6. <b>O controle de prazos é responsabilidade exclusiva do usuário.</b> O Nexo não responde por prazo
perdido, contado de forma errada ou não informado.</p>

<h3>5. Modelos de petição</h3>
<p>5.1. Os modelos são <b>textos genéricos de referência</b>. Podem não refletir a legislação, a
jurisprudência ou as normas do tribunal vigentes no momento do uso, nem as particularidades do caso.</p>
<p>5.2. Citações de dispositivos legais, súmulas, precedentes e doutrina devem ser <b>conferidas na
fonte</b> pelo usuário antes do uso.</p>
<p>5.3. O preenchimento automático de campos (partes, valores, datas, dados bancários e outros) usa as
informações cadastradas pelo usuário e pode conter erros ou dados desatualizados. Toda petição deve ser
revisada integralmente antes do protocolo.</p>

<h3>6. Dados, sigilo e LGPD</h3>
<p>6.1. <b>Onde ficam os dados.</b> Os processos, cálculos, petições, intimações e demais informações
cadastradas ficam gravados <b>apenas no navegador do computador do usuário</b>. Não são enviados a servidor
do Nexo. Por isso, <b>o desenvolvedor não tem acesso a esses dados e não consegue recuperá-los.</b> A única
informação guardada fora do navegador é o registro do aceite destes Termos (item 6.8).</p>
<p>6.2. <b>Backup.</b> É responsabilidade do usuário exportar e guardar cópias de segurança com regularidade.
Os dados podem ser perdidos, por exemplo, se o usuário limpar os dados do navegador, trocar de navegador ou
computador, reinstalar o sistema, se o navegador apagar os dados sozinho ou se o equipamento falhar.
<b>O Nexo não se responsabiliza por perda de dados.</b></p>
<p>6.3. <b>Segurança do equipamento.</b> O usuário é responsável pela segurança do computador e da conta que
utiliza: senha, bloqueio de tela, antivírus e atualizações. Também responde pelo acesso de terceiros ao
equipamento e por onde guarda os arquivos de backup, que contêm todos os dados cadastrados.</p>
<p>6.4. <b>Dados pessoais.</b> Ao cadastrar dados pessoais de partes, clientes ou terceiros, o usuário atua
como <b>controlador</b> desses dados, nos termos da Lei Geral de Proteção de Dados (Lei 13.709/2018). Cabe a
ele observar a finalidade, a necessidade, a base legal e o dever de sigilo profissional.</p>
<p>6.5. <b>Segredo de justiça.</b> Processos em segredo de justiça exigem cuidado redobrado. O usuário decide
se os cadastra e é responsável por isso.</p>
<p>6.6. <b>Serviços de terceiros.</b> Algumas funções enviam informações a serviços externos <b>somente por
ação do usuário ou para o funcionamento da ferramenta</b>. Exemplos: consulta de publicações à API do CNJ,
pelo número de inscrição na OAB; criação de evento no Google Agenda; arquivo de calendário (.ics) ou
planilha exportados. A partir daí, esses dados ficam sujeitos às políticas desses serviços.</p>
<p>6.7. <b>Acesso.</b> O acesso ao Nexo é protegido por login de terceiro (Cloudflare). O endereço de e-mail
usado no login é tratado por esse serviço, conforme a política de privacidade dele.</p>
<p>6.8. <b>Registro do aceite.</b> Para comprovar a aceitação destes Termos, são registrados e guardados pelo
responsável pela disponibilização do Nexo: o e-mail confirmado no login, a data e a hora do aceite (do
servidor), a data e a hora do login, a versão e a identificação criptográfica (SHA-256) do texto aceito,
cuja íntegra também é arquivada, as declarações marcadas, a confirmação de que o texto foi percorrido até o
fim, o tempo de permanência na tela de aceite, o endereço IP, o país de origem da conexão e a identificação
do navegador. Cada registro é encadeado ao anterior por identificação criptográfica, de modo que alterações
posteriores possam ser detectadas. Esses dados são tratados com base na execução do contrato e no exercício
regular de direitos (Lei 13.709/2018, art. 7º, V e VI) e guardados enquanto houver possibilidade de
discussão sobre o uso da ferramenta. O usuário pode baixar o comprovante do próprio aceite a qualquer
momento, na tela "Termos de uso".</p>

<h3>7. Disponibilidade e alterações</h3>
<p>7.1. O Nexo é oferecido <b>"no estado em que se encontra"</b>, sem garantia de funcionamento ininterrupto,
livre de erros ou adequado a uma finalidade específica. Ele depende de serviços de terceiros (hospedagem,
login, índices econômicos, publicações) que podem falhar ou mudar.</p>
<p>7.2. As funções, os modelos e as regras de cálculo podem ser alterados, corrigidos ou removidos a qualquer
tempo, inclusive por atualização automática. Cálculos já salvos no histórico guardam os dados usados na
época e podem ser reimpressos como foram feitos.</p>
<p>7.3. Estes Termos podem ser atualizados. Quando isso acontecer, o Nexo pedirá um novo aceite, também
registrado na forma do item 6.8.</p>

<h3>8. Limitação de responsabilidade</h3>
<p>8.1. Na máxima extensão permitida pela legislação, o desenvolvedor e os responsáveis pela
disponibilização do Nexo <b>não respondem</b> por danos diretos ou indiretos, lucros cessantes, perda de
prazo, perda de chance, perda de dados, multas, sanções processuais ou disciplinares, indeferimentos,
condenações ou quaisquer prejuízos decorrentes:</p>
<p class="termos-al">a) do uso ou da impossibilidade de uso da ferramenta;<br>
b) de erro, omissão ou desatualização em cálculos, índices, prazos, publicações ou modelos;<br>
c) de dados incorretos ou incompletos informados ou importados pelo usuário;<br>
d) de falhas de serviços de terceiros;<br>
e) do uso dos resultados sem a conferência descrita nestes Termos.</p>
<p>8.2. Se o Nexo for fornecido mediante contrato, as condições desse contrato prevalecem sobre este item
naquilo em que forem diferentes.</p>

<h3>9. Aceite</h3>
<p>Ao marcar as declarações abaixo e clicar em "Concordo", o usuário declara o que nelas consta e aceita
estes Termos de uso e isenção de responsabilidade.</p>
`;

  return {versao, data, declaracoes, html};
});
