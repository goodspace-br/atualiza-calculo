/* Modelos de petição que acompanham a ferramenta (genéricos, sem dados de processos).
   {{campo}} = preenchido automaticamente (ver Peticoes.CAMPOS); [[texto]] = trecho a completar (amarelo).
   Cada parágrafo é uma string; prefixo de estilo: "c|" centralizado, "s|" sem recuo, "q|" qualificação
   (recuo de 4 cm), "cit|" citação (recuo de 4 cm, fonte menor), "d|" à direita; sem prefixo = justificado
   com recuo de 1,25 cm. String vazia = linha em branco. Os modelos do usuário ficam no navegador (db.modelos). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Modelos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const par = (s) => {
    if (s === '') return '<p><br></p>';
    const m = /^(c|s|q|cit|d)\|/.exec(s);
    return m ? '<p class="' + m[1] + '">' + s.slice(m[0].length) + '</p>' : '<p>' + s + '</p>';
  };
  const html = (linhas) => linhas.map(par).join('');

  const TOPO = ['c|<b>{{enderecamento}}</b>', '', '', '', '', 's|<b>{{autos}}</b>', '', ''];
  const FECHO = ['', 'Termos em que pede deferimento.', '', 'c|{{local_data}}', '', '{{assinatura}}'];
  const INTERC = (acao) => 'q|<b>{{exequente}}</b>, parte exequente já qualificada nos autos em epígrafe, vem, respeitosamente, à presença de Vossa Excelência, {{por_procurador}}, ' +
    'em ' + acao + ' que move contra <b>{{executado}}</b>, ';

  const EMENTA_CAGED = [
    'cit|AGRAVO DE INSTRUMENTO. DIREITO PROCESSUAL CIVIL. EXECUÇÃO DE TÍTULO EXTRAJUDICIAL. LOCALIZAÇÃO DE BENS. <b>CONSULTA AOS SISTEMAS PREVJUD E CAGED. POSSIBILIDADE. RECURSO PROVIDO.</b>',
    'cit|I. CASO EM EXAME',
    'cit|1. Agravo de instrumento interposto pela parte exequente contra decisão que indeferiu o pedido de consulta aos sistemas PrevJud e Caged para verificação de eventual vínculo laboral ou previdenciário do executado.',
    'cit|<b>2. No processo de execução, iniciado em 2019, as tentativas anteriores de bloqueio de ativos financeiros e constrição de bens mostraram-se infrutíferas.</b>',
    'cit|3. A parte agravante sustenta que o acesso aos referidos sistemas pode revelar rendimentos passíveis de penhora, contribuindo para a efetividade da execução.',
    'cit|II. QUESTÃO EM DISCUSSÃO',
    'cit|4. A questão em discussão consiste em saber se é cabível a utilização dos sistemas PrevJud e Caged para localização de rendimentos do executado, com a finalidade de viabilizar eventual penhora salarial em execução de dívida não alimentar.',
    'cit|III. RAZÕES DE DECIDIR',
    'cit|<b>5. O art. 833, IV, do CPC estabelece a impenhorabilidade de salários, subsídios e remunerações, admitindo, contudo, mitigação dessa regra quando preservada a subsistência digna do devedor, conforme jurisprudência consolidada do STJ.</b>',
    'cit|<b>6. O PrevJud e o Caged são ferramentas oficiais de cooperação judiciária destinadas a localizar vínculos empregatícios e benefícios previdenciários, aptos a subsidiar medidas constritivas.</b>',
    'cit|<b>7. Admite-se a realização de consultas junto ao PrevJud e ao Caged quando esgotadas outras medidas de localização de bens, cabendo a análise da impenhorabilidade ser realizada em momento posterior, caso encontrados valores.</b>',
    'cit|<b>8. Diante do insucesso das diligências anteriores e da longa duração da execução, é medida adequada e necessária autorizar a consulta requerida, visando à satisfação do crédito exequendo.</b>',
    'cit|IV. DISPOSITIVO E TESE',
    'cit|9. Recurso conhecido e provido.',
    'cit|Tese de julgamento: "<b><u>É admissível a consulta aos sistemas PrevJud e Caged para localização de rendimentos do executado em execução de dívida não alimentar, quando esgotadas outras medidas executivas, sendo a análise sobre eventual impenhorabilidade realizada posteriormente.</u></b>"',
    'cit|(TJSC, Agravo de Instrumento n. 5073389-50.2024.8.24.0000, rel. Giancarlo Bremer Nones, Terceira Câmara Especial de Enfrentamento de Acervos, j. 02-09-2025, grifo nosso).',
  ];

  const LISTA = [
    {id: 'cumprimento-sentenca', categoria: 'Início da cobrança', titulo: 'Cumprimento de sentença (após a monitória)',
      descricao: 'Requer o início do cumprimento de sentença: intimação para pagar em 15 dias (art. 523), SISBAJUD e penhora. Traz o débito e as despesas do último cálculo salvo.',
      linhas: ['c|<b>{{enderecamento}}</b>', '', '', '', '', '', '',
        'q|<b>{{exequente}}</b>, {{qualificacao_exequente}}, vem, respeitosamente, à presença de Vossa Excelência, {{por_procurador}}, com fundamento nos arts. 513 e 523 do Código de Processo Civil, requerer o',
        '', 'c|<b>CUMPRIMENTO DE SENTENÇA</b>', '',
        's|em face de <b>{{executado}}</b>, {{qualificacao_executado}}, pelos fundamentos de fato e de direito a seguir expostos.',
        '', '<b>1. Do título executivo</b>',
        'A ação monitória ajuizada pela parte exequente tramitou perante este Juízo sob os autos n. {{autos_originarios}} e foi julgada procedente, nos seguintes termos:',
        'cit|[[cole aqui o dispositivo da sentença]]',
        'A sentença transitou em julgado em [[data do trânsito em julgado]], sem cumprimento voluntário da obrigação.',
        '', '<b>2. Do débito</b>',
        'O débito atualizado até {{data_calculo}} soma {{valor_sem_custas}}, conforme quadro abaixo e memória de cálculo anexa, que discrimina a correção monetária, os juros de mora, a multa contratual e os honorários advocatícios fixados pelo Juízo.',
        '{{resumo_calculo}}',
        'Além disso, a parte executada foi condenada ao pagamento das despesas processuais, que somam {{valor_custas}}, o que perfaz o total de <b>{{valor_total}}</b>.',
        '', '<b>3. Dos pedidos</b>',
        'Diante do exposto, requer o início da fase de cumprimento de sentença, com:',
        'a) a intimação {{da_parte_executada}} para pagar a quantia de <b><u>{{valor_total}}</u></b>, atualizada até a data do efetivo pagamento, no prazo de 15 (quinze) dias, sob pena de acréscimo de multa de 10% (dez por cento) e de honorários advocatícios de 10% (dez por cento), nos termos do art. 523, § 1º, do CPC;',
        'b) não havendo pagamento no prazo, a penhora on-line, via SISBAJUD, do valor devido, atualizado até a data do bloqueio, nos termos dos arts. 835, I, e 854 do CPC;',
        'c) não sendo frutífera a penhora on-line, a expedição de mandado de penhora e avaliação, seguindo-se os atos de expropriação;',
        'd) não havendo o pagamento espontâneo, o arbitramento de honorários de sucumbência na fase de cumprimento de sentença em [[percentual]] do valor da causa.',
        ...FECHO]},

    {id: 'impugnacao-embargos-monitorios', categoria: 'Defesa e manifestações', titulo: 'Impugnação aos embargos monitórios',
      descricao: 'Responde aos embargos à monitória: representação processual, ausência de prova da hipossuficiência, prescrição intercorrente e inépcia.',
      linhas: [...TOPO,
        'q|<b>{{exequente}}</b>, parte autora já qualificada nos autos em epígrafe, vem, respeitosamente, à presença de Vossa Excelência, {{por_procurador}}, na ação monitória que move contra <b>{{executado}}</b>, com fundamento no art. 702, § 5º, do Código de Processo Civil, apresentar',
        '', 'c|<b>IMPUGNAÇÃO AOS EMBARGOS MONITÓRIOS</b>', '',
        's|pelos fundamentos a seguir expostos.',
        '', '<b>1. Preliminarmente: da representação processual</b>',
        'Requer a intimação da parte embargante para regularizar sua representação processual, pois não há procuração nem documento pessoal juntados aos autos (art. 76 do CPC).',
        '', '<b>2. Do mérito</b>',
        'Os embargos são meramente protelatórios. Não há nos autos documento que demonstre a alegada hipossuficiência, razão pela qual o pedido deve ser rejeitado.',
        'Quanto à alegada prescrição intercorrente, a parte embargante não demonstra sua ocorrência. Limita-se a afirmar que "[[trecho dos embargos]]", argumento genérico que não a caracteriza. O decurso do prazo é elemento objetivo; o elemento subjetivo é a inércia do titular do direito, que não ocorreu no caso, como demonstra o andamento do processo.',
        'Também não há inépcia da petição inicial. O evento 1 reúne a documentação necessária ao esclarecimento dos fatos, sobretudo o contrato, que estabeleceu as condições ajustadas entre as partes. O cálculo apresentado indica o valor original, a data de vencimento e o valor atualizado de cada parcela até a data do cálculo ([[evento e documento do cálculo]]). Oportunamente, será apresentado cálculo atualizado.',
        'Como reconhece a própria parte embargante, a prova escrita sem eficácia de título executivo é requisito da ação monitória. Por isso a parte autora optou por essa via, a fim de constituir o título executivo judicial. A documentação juntada demonstra a contratação e a efetiva prestação dos serviços, atendendo ao disposto no art. 700 e seguintes do CPC.',
        '', '<b>3. Dos pedidos</b>',
        'Diante do exposto, requer a rejeição dos embargos monitórios, constituindo-se de pleno direito o título executivo judicial, com o prosseguimento do feito na forma do Título II do Livro I da Parte Especial do CPC (art. 702, § 8º).',
        ...FECHO]},

    {id: 'caged-prevjud', categoria: 'Pesquisa e penhora de bens', titulo: 'Consulta ao CAGED e ao PrevJud',
      descricao: 'Sem ativos financeiros: pede consulta de vínculo de emprego (CAGED) e de benefícios (PrevJud), com precedente do TJSC.',
      linhas: [...TOPO,
        INTERC('{{acao}}') + 'expor e requerer o que segue.',
        'Diante da inexistência de ativos financeiros suficientes para a quitação do débito, requer a consulta ao Cadastro Geral de Empregados e Desempregados (CAGED), diretamente por este Juízo, se possível, ou mediante ofício ao Ministério do Trabalho e Emprego, a fim de verificar eventual vínculo empregatício de {{parte_executada}}.',
        'Requer, ainda, a consulta ao sistema PrevJud, para obtenção de informações sobre eventuais benefícios previdenciários em nome {{da_parte_executada}}.',
        'Nesse sentido é o entendimento do Tribunal de Justiça de Santa Catarina:',
        ...EMENTA_CAGED,
        'Diante do exposto, requer a consulta aos sistemas CAGED e PrevJud e, localizado vínculo empregatício ou benefício, a intimação da parte exequente para requerer o que entender de direito.',
        ...FECHO]},

    {id: 'suspensao-inventario', categoria: 'Defesa e manifestações', titulo: 'Suspensão: habilitação de crédito no inventário',
      descricao: 'Falecimento da parte executada: informa a habilitação do crédito no inventário e pede a suspensão da execução.',
      linhas: [...TOPO,
        INTERC('{{acao}}') + 'apresentar manifestação nos termos seguintes.',
        'Diante do falecimento da parte executada, a parte exequente requereu, em [[data do pedido]], a habilitação de seu crédito nos autos do inventário n. [[número do inventário]], em trâmite perante [[juízo do inventário]], buscando a satisfação do crédito no juízo universal da sucessão, como faculta o art. 642 do Código de Processo Civil.',
        'O art. 313, I, do CPC dispõe que o processo se suspende pela morte de qualquer das partes. Embora a execução tenha prosseguido com a inclusão do espólio, a existência de inventário em curso, no qual se pediu a habilitação do crédito, configura prejudicialidade externa que justifica a suspensão (art. 313, V, "a", do CPC). A suspensão evita a prática de atos processuais inúteis e decisões conflitantes, em atenção à economia processual e à segurança jurídica.',
        'A habilitação de crédito no inventário é o procedimento previsto para que os credores do espólio tenham seus créditos reconhecidos e satisfeitos antes da partilha (arts. 642 a 646 do CPC). Se o crédito for reconhecido e pago no inventário, a execução perderá seu objeto; mantê-la em paralelo impõe ônus desnecessário às partes e ao Juízo.',
        'Diante do exposto, requer:',
        'a) a suspensão do presente feito, com fundamento no art. 313, I e V, "a", do Código de Processo Civil, até a apreciação definitiva do pedido de habilitação de crédito nos autos do inventário n. [[número do inventário]];',
        'b) a intimação do(a) inventariante, se for o caso, para que se manifeste sobre o pedido de suspensão.',
        ...FECHO]},

    {id: 'dados-bancarios-alvara', categoria: 'Valores e cálculo', titulo: 'Dados bancários para alvará',
      descricao: 'Após penhora de valores: informa os dados bancários do cliente para expedição do alvará e pede o prosseguimento quanto ao saldo.',
      linhas: [...TOPO,
        INTERC('{{acao}}') + 'expor e requerer o que segue.',
        'Diante da penhora do valor de [[valor penhorado, com extenso]], a parte exequente apresenta seus dados bancários para a expedição do alvará:',
        '{{dados_bancarios}}',
        'Requer, ainda, o prosseguimento do feito quanto ao saldo remanescente. Após a transferência do valor penhorado, será apresentado cálculo atualizado e serão requeridas as medidas pertinentes.',
        ...FECHO]},

    {id: 'juntada-calculo', categoria: 'Valores e cálculo', titulo: 'Juntada de cálculo atualizado',
      descricao: 'Apresenta o cálculo atualizado (quadro-resumo e memória anexa) e reitera os pedidos anteriores.',
      linhas: [...TOPO,
        INTERC('{{acao}}') + 'apresentar o cálculo atualizado do débito.',
        'O débito atualizado até {{data_calculo}} soma <b>{{valor_total}}</b>, conforme quadro abaixo e memória de cálculo anexa:',
        '{{resumo_calculo}}',
        'Diante do exposto, reiteram-se os pedidos [[da petição inicial (evento 1)]].',
        ...FECHO]},

    {id: 'alvara-pesquisa-bens', categoria: 'Pesquisa e penhora de bens', titulo: 'Alvará e pesquisa de bens (imóveis, PrevJud, RENAJUD)',
      descricao: 'Pede alvará do valor bloqueado e, como o bloqueio não garante a execução, pesquisa de imóveis, PrevJud e RENAJUD.',
      linhas: [...TOPO,
        INTERC('{{acao}}') + 'apresentar manifestação nos termos seguintes.',
        '', '<b>1. Preliminarmente: do alvará</b>',
        'Requer a expedição de alvará em favor da parte exequente quanto aos valores bloqueados no evento [[número do evento]], a ser creditado na seguinte conta:',
        '{{dados_bancarios}}',
        '', '<b>2. Das consultas aos sistemas conveniados</b>',
        'O débito atualizado até {{data_calculo}} soma {{valor_total}}, e o valor bloqueado não basta para garantir a execução. Esgotada, até o momento, a tentativa de satisfação por meio de ativos financeiros, impõe-se o prosseguimento com medidas eficazes, nos termos dos arts. 797 e 835 do CPC.',
        'Nos termos do art. 835, V, do CPC, requer a pesquisa de bens imóveis em nome {{da_parte_executada}} junto aos Cartórios de Registro de Imóveis, por meio dos convênios disponíveis a este Juízo, e, localizados bens, a imediata penhora, com posterior avaliação e registro da constrição na respectiva matrícula. Requer, também, a expedição de certidão de inteiro teor da matrícula dos imóveis eventualmente encontrados.',
        'Considerando a possibilidade de {{parte_executada}} perceber rendimentos ou benefícios previdenciários, requer a consulta ao sistema PrevJud, a fim de verificar eventual vínculo empregatício ativo, benefícios previdenciários e fontes pagadoras. Constatada remuneração ou vínculo ativo, requer a expedição de ofício para desconto em folha, observado o percentual legalmente admitido.',
        'Por fim, nos termos do art. 835, IV, do CPC, requer a pesquisa de veículos em nome {{da_parte_executada}} por meio do sistema RENAJUD e, localizados veículos, a restrição de transferência e de circulação, a penhora e a posterior avaliação.',
        'Segue o valor atualizado do débito, conforme memória de cálculo anexa:',
        '{{resumo_calculo}}',
        '', '<b>3. Dos pedidos</b>',
        'Diante do exposto, requer:',
        'a) a expedição de alvará em favor da parte exequente quanto aos valores bloqueados;',
        'b) a pesquisa e a penhora de bens imóveis em nome {{da_parte_executada}};',
        'c) a consulta ao sistema PrevJud;',
        'd) a pesquisa e a restrição de veículos via RENAJUD;',
        'e) o prosseguimento da execução até a integral satisfação do crédito.',
        ...FECHO]},

    {id: 'renajud', categoria: 'Pesquisa e penhora de bens', titulo: 'Penhora de veículos (RENAJUD)',
      descricao: 'Penhora on-line sem êxito: pede penhora de veículos via RENAJUD e apresenta o cálculo atualizado.',
      linhas: [...TOPO,
        INTERC('{{acao}}') + 'expor e requerer o que segue.',
        'Tendo em vista que a penhora de valores restou infrutífera, requer, nos termos do art. 835, IV, do CPC, a pesquisa e a penhora de veículos em nome {{da_parte_executada}} por meio do sistema RENAJUD, com a restrição de transferência e de circulação dos veículos localizados.',
        'Na oportunidade, apresenta o cálculo atualizado do débito, conforme memória anexa:',
        '{{resumo_calculo}}',
        'O valor total atualizado é de <b>{{valor_total}}</b>.',
        ...FECHO]},

    {id: 'intimacao-novo-endereco', categoria: 'Defesa e manifestações', titulo: 'Intimação em novo endereço',
      descricao: 'Pede a intimação da parte executada em novo endereço (por exemplo, após renúncia do advogado dela).',
      linhas: [...TOPO,
        INTERC('{{acao}}') + 'expor e requerer o que segue.',
        'A parte executada, anteriormente representada por advogado regularmente constituído, teve ciência inequívoca da presente execução, conforme os atos praticados nos autos, bem como da renúncia ao mandato, conforme documentação juntada.',
        'De toda sorte, requer a intimação {{da_parte_executada}} no endereço <b>[[endereço completo, com CEP]]</b>, conforme consta [[onde consta o endereço, ex.: na procuração dos autos principais]].',
        'Por oportuno, apresenta o cálculo atualizado do débito, conforme memória anexa, no valor de {{valor_total}}.',
        ...FECHO]},

    {id: 'acordo', categoria: 'Acordo', titulo: 'Acordo para homologação (petição conjunta)',
      descricao: 'Petição conjunta das partes informando acordo de parcelamento e pedindo a homologação (art. 487, III, "b", CPC).',
      linhas: [...TOPO,
        'q|<b>{{exequente}}</b> e <b>{{executado}}</b>, partes já qualificadas nos autos em epígrafe, vêm, respeitosamente, à presença de Vossa Excelência informar que celebraram <b>ACORDO</b>, nos seguintes termos e condições:',
        'A parte exequente aceita e a parte executada se compromete a pagar o débito no valor total de <b>[[valor total do acordo, com extenso]]</b>, da seguinte forma:',
        'a) [[quantidade]] parcelas mensais de [[valor da parcela, com extenso]], com vencimento da primeira em [[data]];',
        'b) [[última parcela, se diferente, com valor e extenso]];',
        'c) os pagamentos serão feitos por meio de boletos bancários emitidos pelo financeiro da parte exequente e entregues no ato da assinatura do acordo.',
        'Em caso de atraso ou descumprimento do acordo, incidirá multa de [[percentual da multa]] sobre o saldo devedor, com o vencimento antecipado das parcelas vincendas.',
        'A quantia acordada abrange os honorários advocatícios e as custas processuais eventualmente desembolsadas ou antecipadas pela parte exequente, não sendo devido pela parte executada qualquer outro valor, <u>ressalvadas as custas finais e as despesas cartorárias, se houver</u>.',
        'As cartas de anuência (baixa de protesto) somente serão disponibilizadas pela parte exequente após a compensação do boleto de cada parcela, até a quitação total da dívida. A retirada das cartas de anuência na sede da parte exequente e a baixa do protesto, após a quitação, são de responsabilidade da parte executada, <u>assim como eventuais custas de cartório</u>.',
        'Diante do exposto, as partes requerem a homologação do acordo, nos termos do art. 487, III, "b", do Código de Processo Civil.',
        'As partes declaram que, em razão da composição alcançada, não têm interesse recursal, desistindo desde logo de recursos e incidentes decorrentes do presente litígio, bem como do prazo para recorrer da decisão que homologar o acordo, de modo que produza efeitos tão logo publicada.',
        '', 'Termos em que pedem deferimento.', '', 'c|{{local_data}}', '', '',
        '<table class="ass"><tbody><tr><td><p class="c">________________________________</p><p class="c">{{exequente}}</p><p class="c">Parte exequente</p></td>' +
          '<td><p class="c">________________________________</p><p class="c">{{executado}}</p><p class="c">Parte executada</p></td></tr></tbody></table>',
        '', '',
        '<table class="ass"><tbody><tr><td>{{assinatura}}</td><td><p class="c"><b><i>[[advogado(a) da parte executada]]</i></b></p><p class="c"><i>[[OAB/UF nº]]</i></p></td></tr></tbody></table>']},

    {id: 'peticao-simples', categoria: 'Geral', titulo: 'Petição simples (em branco)',
      descricao: 'Endereçamento, autos, qualificação, um parágrafo para escrever e o fecho com assinatura.',
      linhas: [...TOPO,
        INTERC('{{acao}}') + 'expor e requerer o que segue.',
        '[[escreva aqui o pedido]]',
        ...FECHO]},
  ];

  const MODELOS = LISTA.map((m) => ({id: 'pad-' + m.id, padrao: true, categoria: m.categoria, titulo: m.titulo, descricao: m.descricao, html: html(m.linhas)}));
  return {MODELOS, html};
});
