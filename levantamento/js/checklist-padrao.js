// Checklist padrao: as 53 atividades do sistema do Ruan (tipoprojetoatividade),
// na ordem dele, com o SQL, a mensagem e o nome do relatorio (28/12/2026).
// Ids fixos: e1..e5 e a01..a53. Fica fora de checklist-modelo.js para as outras
// telas nao baixarem estes textos: so a tela do cadastro e os scripts usam.
// Os SQL de UPDATE sao so para copiar.
export const CHECKLIST_INICIAL = {
  "etapas": [
    {
      "id": "e1",
      "nome": "Após Importar | Antes de Validar",
      "tarefas": [
        {
          "id": "a01",
          "descricao": "TOTAIS DE PRODUTO",
          "sql": "SELECT COUNT(*) FROM produto"
        },
        {
          "id": "a02",
          "descricao": "TOTAIS DE CLIENTE PREFERENCIAL",
          "sql": "SELECT COUNT(*) FROM clientepreferencial"
        },
        {
          "id": "a03",
          "descricao": "TOTAIS DE CLIENTE EVENTUAL",
          "sql": "SELECT COUNT(*) FROM clienteeventual"
        },
        {
          "id": "a04",
          "descricao": "TOTAIS DE CONVENIADO",
          "sql": "SELECT COUNT(*) FROM conveniado"
        },
        {
          "id": "a05",
          "descricao": "TOTAIS DE CREDITO ROTATIVO",
          "sql": "SELECT COUNT(*) FROM recebercreditorotativo"
        },
        {
          "id": "a06",
          "descricao": "TOTAIS DE CONTAS A PAGAR",
          "sql": "SELECT COUNT(*) FROM pagarfornecedor"
        },
        {
          "id": "a07",
          "descricao": "TOTAIS DE CONTAS A RECEBER",
          "sql": "SELECT COUNT(*) FROM receberoutrasreceitas"
        },
        {
          "id": "a08",
          "descricao": "TOTAIS DE TRANSACAO CONVENIADO",
          "sql": "SELECT COUNT(*) FROM conveniadotransacao c"
        },
        {
          "id": "a09",
          "descricao": "CODIGO ATUAL NULL PRODUTO",
          "sql": "SELECT * FROM implantacao.codant_produto WHERE codigoatual IS NULL"
        },
        {
          "id": "a10",
          "descricao": "CODIGO ATUAL NULL FORNECEDOR",
          "sql": "SELECT * FROM implantacao.codant_fornecedor WHERE codigoatual IS NULL"
        },
        {
          "id": "a11",
          "descricao": "CODIGO ATUAL NULL CLIENTE PREFERENCIAL",
          "sql": "SELECT * FROM implantacao.codant_clientepreferencial WHERE codigoatual IS NULL"
        },
        {
          "id": "a12",
          "descricao": "CODIGO ATUAL NULL CLIENTE EVENTUAL",
          "sql": "SELECT * FROM implantacao.codant_clienteeventual WHERE codigoatual IS NULL"
        },
        {
          "id": "a13",
          "descricao": "CODIGO ATUAL NULL CONVENIADO",
          "sql": "SELECT * FROM implantacao.codant_conveniado WHERE codigoatual IS NULL"
        },
        {
          "id": "a14",
          "descricao": "CODIGO ATUAL NULL CREDITO ROTATIVO",
          "sql": "SELECT * FROM implantacao.codant_recebercreditorotativo WHERE codigoatual IS NULL"
        },
        {
          "id": "a15",
          "descricao": "CODIGO ATUAL NULL CONTAS A PAGAR",
          "sql": "SELECT * FROM implantacao.codant_contapagar  WHERE codigoatual IS NULL"
        },
        {
          "id": "a16",
          "descricao": "CODIGO ATUAL NULL CONTAS A RECEBER",
          "sql": "SELECT * FROM implantacao.codant_contareceber WHERE codigoatual IS NULL"
        },
        {
          "id": "a17",
          "descricao": "CODIGO ATUAL NULL TRANSACAO CONVENIADO",
          "sql": "SELECT * FROM implantacao.codant_conveniotransacao cc"
        },
        {
          "id": "a18",
          "descricao": "VERIFICAR [EANS DUPLICADOS]",
          "sql": "SELECT\n        CONCAT_WS(' - ', cp.impid, cp.descricao) \"Produto Sistema Cliente\",\n        ce.ean \"EAN Sistema Cliente\",\n        (SELECT STRING_AGG(codigobarras::VARCHAR, ', ') FROM produtoautomacao pa2 WHERE pa2.id_produto = p2.id) \"EANs VR\",\n        CONCAT_WS(' - ', p2.id, p2.descricaocompleta) \"Como o Produto ficará no VR\",\n        CONCAT_WS(' - ', p.id::VARCHAR, p.descricaocompleta) \"Qual Produto VR que ficou com o EAN\",\n        CASE\n                WHEN cp.obsimportacao = 'PRODUTO JA CADASTRADO NO VR MASTER' THEN 'ATENÇÃO! OS PRODUTOS ' || STRING_AGG(cp.impid || '(' || cp.descricao || ')', ', ') OVER (PARTITION BY cp.codigoatual) || ' VIRARAM SOMENTE O PRODUTO ' || cp.codigoatual || '(' || p.descricaocompleta || ')'\n                ELSE 'O PRODUTO ' || cp.impid || '(' || cp.descricao || ')' || ' VIROU SOMENTE O PRODUTO ' || cp.codigoatual || '(' || p.descricaocompleta || ')'\n        END \"Observação\"\nFROM\n        implantacao.codant_produto cp\nJOIN\n        implantacao.codant_ean ce ON ce.importid = cp.impid\nLEFT JOIN\n        produtoautomacao pa ON pa.codigobarras = NULLIF(regexp_replace(ean, '[^0-9]', '', 'g'), '')::NUMERIC\nJOIN\n        produto p ON p.id = pa.id_produto\nLEFT JOIN\n        produto p2 ON p2.id = cp.codigoatual\nWHERE\n        NULLIF(regexp_replace(ean, '[^0-9]', '', 'g'), '')::NUMERIC IN (\n                SELECT\n                        NULLIF(regexp_replace(ean, '[^0-9]', '', 'g'), '')::NUMERIC EAN\n                FROM\n                        implantacao.codant_ean ce\n                WHERE\n                        NULLIF(regexp_replace(ean, '[^0-9]', '', 'g'), '')::NUMERIC > 999999\n                GROUP BY\n                        NULLIF(regexp_replace(ean, '[^0-9]', '', 'g'), '')::NUMERIC\n                HAVING\n                        COUNT(NULLIF(regexp_replace(ean, '[^0-9]', '', 'g'), '')::NUMERIC) > 1\n        )\nORDER BY\n        NULLIF(regexp_replace(ean, '[^0-9]', '', 'g'), '')::NUMERIC",
          "mensagem": "Segue a planilha de Produtos com EANs Duplicados / Divergentes.\n\nEsta planilha é disponibilizada apenas para consulta, permitindo identificar os códigos de barras (EAN) que estão vinculados a mais de um produto no seu sistema atual.\n\n🔍 Como analisar os casos na planilha através da coluna \"Observação\":\nPara entender qual ação tomar, consulte a coluna Observação na planilha para cada produto:\n\n1. Mesmo produto com mais de um EAN\nStatus na planilha: Identificado como o mesmo produto.\nO que fazer: Não precisa se preocupar. Trata-se do mesmo item cadastrado, portanto não haverá impacto negativo ou perda de dados.\n\n2. Produtos diferentes (um manteve o EAN e o outro teve o EAN alterado)\nStatus na planilha: Identificado que o EAN de um dos produtos foi alterado para evitar conflito.\nO que fazer: Apenas conferência. Verifique no seu sistema atual se o EAN que permaneceu no produto está correto para aquele item específico.\n\n3. Produtos diferentes com risco de unificação / substituição ⚠️ (MAIS CRÍTICO)\nStatus na planilha: Marcado com ATENÇÃO.\nO que fazer: Ação necessária e prioritária! Os itens com status ATENÇÃO exigem que você acesse o seu sistema atual e informe um EAN exclusivo e correto para cada produto. Isso evita que um produto seja unificado ou substituído por outro durante a migração.\n\n📋 Orientações Gerais:\nEsta planilha não precisa ser devolvida.\nNão é necessário realizar alterações nela, pois qualquer modificação feita no arquivo não será importada para o sistema.\nOs EANs que necessitarem de ajuste deverão ser corrigidos diretamente no seu sistema atual, antes do início do processo de importação.\n\n⚠ Importante:\nO sistema VR não permite que um mesmo código de barras (EAN) esteja vinculado a produtos diferentes. Caso as divergências (especialmente os casos sinalizados com ATENÇÃO) não sejam corrigidas no seu sistema atual antes do início da importação, o processo poderá interpretá-los como sendo um único produto.\nNessa situação, os cadastros poderão ser unificados durante a migração, consolidando informações como estoque, preço, margem de lucro e custo em um único registro. Como a unificação depende do processamento automático da migração, não é possível garantir quais dados serão mantidos no produto resultante. Por esse motivo, é fundamental realizar essas correções previamente.",
          "nomeRelatorio": "Produtos diferentes com o mesmo EAN"
        },
        {
          "id": "a19",
          "descricao": "VERIFICAR SE MUITOS PRODUTOS TIVERAM ALTERACAO NO CODIGO DE BALANCA",
          "sql": "WITH produto_ AS (\nSELECT\n        id, descricaocompleta\nFROM\n        produto\nWHERE\n        descricaocompleta IN(\n                SELECT\n                        pb.descricao \"Descrição Produto de Balança\"\n                FROM\n                        produto p\n                RIGHT JOIN implantacao.produtobalanca pb ON p.id = pb.codigo\n                WHERE\n                        LEFT(p.descricaocompleta, 5) != LEFT(pb.descricao, 5)\n                )\n        ),\nproduto__ AS(\nSELECT\n        p.id \"Código VR\", p.descricaocompleta \"Descrição\", pb.codigo, pb.descricao descricao\nFROM\n        produto p\nRIGHT JOIN implantacao.produtobalanca pb ON p.id = pb.codigo\nWHERE\n        LEFT(p.descricaocompleta, 5) != LEFT(pb.descricao, 5))\nSELECT\n        p2.codigo \"Código Anterior\", p2.descricao \"Descrição Anterior\", p1.id \"Novo Código\", p1.descricaocompleta \"Nova Descrição\"\nFROM\n        produto_ p1\nJOIN produto__ p2 ON p1.descricaocompleta = p2.descricao\n\n-- Comando alternativo com mais detalhes para analistas de Migração\nWITH produto_ AS (\nSELECT\n        id,\n        descricaocompleta\nFROM\n        produto\nWHERE\n        descricaocompleta IN(\n                SELECT\n                        pb.descricao \"Descrição Produto de Balança\"\n                FROM\n                        produto p\n                RIGHT JOIN\n                        implantacao.produtobalanca pb ON p.id = pb.codigo\n                WHERE\n                        LEFT(p.descricaocompleta, 5) != LEFT(pb.descricao, 5)\n        )\n), produto__ AS(\nSELECT\n        p.id \"Código VR\",\n        p.descricaocompleta \"Descrição\",\n        pb.codigo,\n        pb.descricao descricao\nFROM\n        produto p\nRIGHT JOIN\n        implantacao.produtobalanca pb ON p.id = pb.codigo\nWHERE\n        LEFT(p.descricaocompleta, 5) != LEFT(pb.descricao, 5)\n)\nSELECT\n        p2.codigo \"Cód Ant. Arq. Balança\",\n        p2.descricao \"Desc. Ant. Arq. Balança\",\n        p1.id \"Novo Cód.\",\n        p1.descricaocompleta \"Nova Desc.\",\n        CONCAT_WS(' - ', p.id, p.descricaocompleta) \"Prod. C/ O Cód. Ant. Arq. Balança\",\n        CONCAT_WS(' - ', pb.codigo, pb.descricao) \"Prod Arq. Balança C/ Novo Cód. \",\n        STRING_AGG(DISTINCT ce.ean, ', ') \"EANs Cód. Arq. Balança\",\n        STRING_AGG(DISTINCT ce2.ean, ', ') \"EANs Cód Novo Cód\",\n        CASE\n                WHEN pb.codigo IS NOT NULL AND p2.descricao = pb.descricao THEN 'Esse produto tem dois Códigos Diferente no arquivo de Balança'\n                WHEN BOOL_OR(NULLIF(REGEXP_REPLACE(ce.ean, '[^0-9]', '', 'g'), '')::NUMERIC = NULLIF(REGEXP_REPLACE(ce2.ean, '[^0-9]', '', 'g'), '')::NUMERIC) THEN 'Tem mais de um Produto com Esse Código de Balança'\n                WHEN BOOL_OR(p2.codigo != NULLIF(REGEXP_REPLACE(ce2.ean, '[^0-9]', '', 'g'), '')::NUMERIC) THEN 'O produto dentro do sistema não tem o Código de Balança como EAN'\n        END \"Observação\"\nFROM\n        produto_ p1\nJOIN\n        produto__ p2 ON p1.descricaocompleta = p2.descricao\nLEFT JOIN\n        produto p ON p2.codigo = p.id\nLEFT JOIN\n        implantacao.produtobalanca pb ON pb.codigo = p1.id\nLEFT JOIN\n        implantacao.codant_produto cp ON cp.codigoatual = p2.codigo\nLEFT JOIN\n        implantacao.codant_ean ce ON ce.importid = cp.impid\nLEFT JOIN\n        implantacao.codant_produto cp2 ON cp2.codigoatual = p1.id\nLEFT JOIN\n        implantacao.codant_ean ce2 ON ce2.importid = cp2.impid\nGROUP BY\n        p2.codigo,\n        p2.descricao,\n        p1.id,\n        p1.descricaocompleta,\n        p.id,\n        pb.codigo,\n        pb.descricao",
          "mensagem": "Segue a planilha de Produtos com Código de Balança Alterado.\nEsta planilha é disponibilizada apenas para consulta, permitindo identificar os produtos que tiveram o Código de Balança alterado durante a migração.\n📋 Orientações:\nEsta planilha não precisa ser devolvida.\nNão é necessário realizar alterações nela, pois qualquer modificação feita na planilha não será importada para o sistema.\nUtilize a planilha como referência para identificar os produtos que passaram a utilizar um novo Código de Balança.\n⚠ Importante:\nApós a virada da loja, os produtos listados deverão ser identificados na balança utilizando o novo Código de Balança. Por isso, é importante que os colaboradores responsáveis pela emissão de etiquetas nas balanças de Açougue, Hortifrúti e Padaria estejam cientes dessas alterações",
          "nomeRelatorio": "Produtos Que Tiveram o Código de Balança Alterados"
        },
        {
          "id": "a20",
          "descricao": "VERIFICAR DATA PRIMEIRA ENTRADA PRODUTO, CUSTO MEDIO COM E SEM IMPOSTO E CUSTO COM OU SEM IMPOSTO ZERADOS",
          "sql": "SELECT\n\tid_produto,\n\tdataprimeiraentrada,\n\tcustosemimposto,\n\tcustocomimposto,\n\tcustomediosemimposto,\n\tcustomediocomimposto\nFROM\n\tprodutocomplemento\nWHERE\n\tdataprimeiraentrada IS NULL\n\tOR\n\t(custosemimposto IS NULL\n\t\tOR custosemimposto = 0)\n\tOR\n\t(custocomimposto IS NULL\n\t\tOR custocomimposto = 0)\n\tOR\n\t(customediosemimposto IS NULL\n\t\tOR customediosemimposto = 0)\n\tOR\n\t(customediocomimposto IS NULL\n\t\tOR customediocomimposto = 0)"
        },
        {
          "id": "a21",
          "descricao": "VERIFICAR SE TEM PRECO POR EAN - [PRECO ATACAREJO]"
        },
        {
          "id": "a22",
          "descricao": "VERIFICAR SE VEIO PRODUTOS SEM NCM, CEST OU NATUREZA RECEITA",
          "sql": "SELECT\n        p.id \"ID VR\",\n        cp.impid \"ID Sistema\",\n        p.descricaocompleta \"Descrição\",\n        LPAD(p.ncm1::VARCHAR, 4, '0') || '.' || LPAD(p.ncm2::VARCHAR, 2, '0') || '.' || LPAD(p.ncm3::VARCHAR, 2, '0') \"NCM\",\n        LPAD(c.cest1::VARCHAR, 2, '0') || '.' || LPAD(c.cest2::VARCHAR, 3, '0') || '.' || LPAD(c.cest3::VARCHAR, 2, '0') \"CEST\",\n        t1.cst || ' - ' || t1.descricao \"Pis Cofins Débito\",\n        t1.cst || ' - ' || t2.descricao \"Pis Cofins Crédito\",\n        p.tiponaturezareceita \"Natureza Receita\",\n        'Sem NCM' \"Situação\"\nFROM\n        produto p\nLEFT JOIN\n        implantacao.codant_produto cp ON cp.codigoatual = p.id\nLEFT JOIN\n        cest c ON c.id = p.id_cest\nLEFT JOIN\n        tipopiscofins t1 ON t1.id = p.id_tipopiscofins\nLEFT JOIN\n        tipopiscofins t2 ON t2.id = p.id_tipopiscofinscredito\nWHERE\n        (ncm1 IS NULL\n                OR ncm2 IS NULL\n                OR ncm3 IS NULL\n        )\n        OR (ncm1 = 0\n                AND ncm2 = 0\n                AND ncm3 = 0\n        )\nUNION\nSELECT\n        p.id \"ID\",\n        cp.impid \"ID Sistema\",\n        p.descricaocompleta \"Descrição\",\n        LPAD(p.ncm1::VARCHAR, 4, '0') || '.' || LPAD(p.ncm2::VARCHAR, 2, '0') || '.' || LPAD(p.ncm3::VARCHAR, 2, '0') \"NCM\",\n        LPAD(c.cest1::VARCHAR, 2, '0') || '.' || LPAD(c.cest2::VARCHAR, 3, '0') || '.' || LPAD(c.cest3::VARCHAR, 2, '0') \"CEST\",\n        t1.cst || ' - ' || t1.descricao \"Pis Cofins Débito\",\n        t1.cst || ' - ' || t2.descricao \"Pis Cofins Crédito\",\n        p.tiponaturezareceita \"Natureza Receita\",\n        'Sem CEST' \"Situação\"\nFROM\n        produto p\nLEFT JOIN\n        implantacao.codant_produto cp ON cp.codigoatual = p.id\nJOIN\n        produtoaliquota pa ON p.id = pa.id_produto\nLEFT JOIN\n        cest c ON c.id = p.id_cest\nLEFT JOIN\n        tipopiscofins t1 ON t1.id = p.id_tipopiscofins\nLEFT JOIN\n        tipopiscofins t2 ON t2.id = p.id_tipopiscofinscredito\nWHERE\n        id_cest IS NULL\n        AND pa.id_aliquotadebito = 7\nUNION\nSELECT\n        p.id \"ID\",\n        cp.impid \"ID Sistema\",\n        p.descricaocompleta \"Descrição\",\n        LPAD(p.ncm1::VARCHAR, 4, '0') || '.' || LPAD(p.ncm2::VARCHAR, 2, '0') || '.' || LPAD(p.ncm3::VARCHAR, 2, '0') \"NCM\",\n        LPAD(c.cest1::VARCHAR, 2, '0') || '.' || LPAD(c.cest2::VARCHAR, 3, '0') || '.' || LPAD(c.cest3::VARCHAR, 2, '0') \"CEST\",\n        t1.cst || ' - ' || t1.descricao \"Pis Cofins Débito\",\n        t1.cst || ' - ' || t2.descricao \"Pis Cofins Crédito\",\n        p.tiponaturezareceita \"Natureza Receita\", \n        'Sem Natureza Receita' \"Situação\"\nFROM\n        produto p\nLEFT JOIN\n        implantacao.codant_produto cp ON cp.codigoatual = p.id\nLEFT JOIN\n        cest c ON c.id = p.id_cest\nLEFT JOIN\n        tipopiscofins t1 ON t1.id = p.id_tipopiscofins\nLEFT JOIN\n        tipopiscofins t2 ON t2.id = p.id_tipopiscofinscredito\nWHERE\n        id_tipopiscofins NOT IN (9, 0)\n        AND tiponaturezareceita IS NULL",
          "mensagem": "Segue a planilha de Produtos sem NCM, CEST ou Natureza da Receita.\nEsta planilha é disponibilizada apenas para consulta, permitindo identificar os produtos que não possuem NCM, CEST ou Natureza da Receita informados.\n📋 Orientações:\nEsta planilha não precisa ser devolvida.\nNão é necessário realizar alterações nela, pois qualquer modificação feita na planilha não será importada para o sistema.\nOs produtos listados deverão ser analisados e, se necessário, corrigidos diretamente no VR Master após a virada.",
          "nomeRelatorio": "Planilha de Produtos sem NCM, CEST ou Natureza Receita"
        }
      ]
    },
    {
      "id": "e2",
      "nome": "Após Validar | Antes de Atualizar",
      "tarefas": [
        {
          "id": "a23",
          "descricao": "ENVIAR PLANILHAS DE PRODUTOS BALANCA",
          "sql": "SELECT\n        p.id \"ID VR\",\n        cp.impid \"ID Sistema\",\n        p.descricaocompleta \"Descrição\",\n        te.descricao \"Unidade\",\n        CASE\n                WHEN p.pesavel = TRUE OR id_tipoembalagem = 4 THEN 'SIM'\n                ELSE 'NÃO'\n        END \"Pesável\"\nFROM\n        produto p \nJOIN\n        tipoembalagem te ON p.id_tipoembalagem = te.id\nLEFT JOIN\n        implantacao.codant_produto cp ON cp.codigoatual = p.id\nWHERE\n        (id_tipoembalagem = 4\n        OR pesavel = TRUE\n        OR p.id IN (\n                SELECT\n                        codigo\n                FROM\n                        implantacao.produtobalanca\n                        )\n                )\n        GROUP BY\n                p.id,\n                cp.impid,\n                p.descricaocompleta,\n                te.descricao",
          "mensagem": "Planilha de Balança\nSegue a planilha de Produtos de Balança.\nEsta planilha deve ser analisada para confirmar se as informações dos produtos estão corretas, principalmente a unidade de medida e a indicação de que o produto é pesável.\n📋 Orientações:\nVerifique se a unidade de medida dos produtos vendidos no PDV está de acordo com a informada na planilha.\nConfirme se cada produto deve ou não ser considerado pesável.\nNo VR, todos os produtos cadastrados com unidade de medida Kg são automaticamente considerados pesáveis.\nCaso um produto seja vendido por unidade, mas também precise ser enviado para a balança, é obrigatório informar isso na planilha para que ele seja configurado corretamente.\nApós realizar as alterações necessárias, exclua da planilha todas as linhas que já estiverem corretas, mantendo apenas os produtos que sofreram alteração.\n⚠ Importante:\nA planilha deve ser devolvida antes da virada da loja.\nApós a importação dos dados para o VR, não é possível alterar a unidade de medida dos produtos. Caso a planilha não seja enviada dentro do prazo, os produtos serão importados conforme as informações atualmente contidas nela.",
          "nomeRelatorio": "Planilha de Balança"
        },
        {
          "id": "a24",
          "descricao": "ENVIAR PLANILHAS DE CLIENTE PREFERENCIAL COM LIMITE ZERADO",
          "sql": "SELECT\n        c.id \"ID VR\",\n        cp.id \"ID Sistema\",\n        c.nome \"Nome\",\n        c.valorlimite \"Valor Limite\"\nFROM\n             clientepreferencial c\nJOIN\n            implantacao.codant_clientepreferencial cp ON cp.codigoatual = c.id\nWHERE\n            valorlimite = '0'",
          "mensagem": "Clientes Preferenciais com Limite de Crédito Zerado\nSegue a planilha de Clientes Preferenciais com Limite de Crédito Zerado.\nEsta planilha deve ser analisada para confirmar se os clientes listados realmente devem permanecer com limite de crédito igual a zero.\n📋 Orientações:\nVerifique se o limite de crédito de cada cliente está correto.\nCaso o cliente não deva permanecer com o limite zerado, informe o valor correto diretamente na planilha.\nApós realizar as alterações necessárias, exclua da planilha todas as linhas que já estiverem corretas, mantendo apenas os clientes que tiveram o limite de crédito alterado.\n⚠ Importante:\nQuando um Cliente Preferencial possui limite de crédito igual a zero, o PDV bloqueia a venda, informando que o cliente não possui limite disponível e aguardando uma liberação.\nDependendo das parametrizações do VR, essa liberação poderá ser realizada apenas por uma matrícula com nível de acesso superior, não sendo possível ao operador de caixa concluir a venda.\n📅 Prazo:\nA planilha deve ser devolvida antes da virada da loja. Caso não seja retornada dentro do prazo, os clientes serão importados com os limites informados na planilha, e qualquer alteração posterior deverá ser realizada manualmente no sistema.",
          "nomeRelatorio": "Clientes Preferenciais com Limite Zerado"
        },
        {
          "id": "a25",
          "descricao": "ENVIAR PLANILHAS DE PRODUTOS SEM NCM, CEST OU NATUREZA RECEITA"
        },
        {
          "id": "a26",
          "descricao": "ENVIAR PLANILHAS DE PRODUTOS QUE TIVERAM CODIGO DE BALANCA ALTERADOS",
          "sql": "WITH produto_ AS (\nSELECT\n        id, descricaocompleta\nFROM\n        produto\nWHERE\n        descricaocompleta IN(\n                SELECT\n                        pb.descricao \"Descrição Produto de Balança\"\n                FROM\n                        produto p\n                RIGHT JOIN implantacao.produtobalanca pb ON p.id = pb.codigo\n                WHERE\n                        LEFT(p.descricaocompleta, 5) != LEFT(pb.descricao, 5)\n                )\n        ),\nproduto__ AS(\nSELECT\n        p.id \"Código VR\", p.descricaocompleta \"Descrição\", pb.codigo, pb.descricao descricao\nFROM\n        produto p\nRIGHT JOIN implantacao.produtobalanca pb ON p.id = pb.codigo\nWHERE\n        LEFT(p.descricaocompleta, 5) != LEFT(pb.descricao, 5))\nSELECT\n        p2.codigo \"Código Anterior\", p2.descricao \"Descrição Anterior\", p1.id \"Novo Código\", p1.descricaocompleta \"Nova Descrição\"\nFROM\n        produto_ p1\nJOIN produto__ p2 ON p1.descricaocompleta = p2.descricao",
          "mensagem": "Segue a planilha de Produtos com Código de Balança Alterado.\nEsta planilha é disponibilizada apenas para consulta, permitindo identificar os produtos que tiveram o Código de Balança alterado durante a migração.\n📋 Orientações:\nEsta planilha não precisa ser devolvida.\nNão é necessário realizar alterações nela, pois qualquer modificação feita na planilha não será importada para o sistema.\nUtilize a planilha como referência para identificar os produtos que passaram a utilizar um novo Código de Balança.\n⚠ Importante:\nApós a virada da loja, os produtos listados deverão ser identificados na balança utilizando o novo Código de Balança. Por isso, é importante que os colaboradores responsáveis pela emissão de etiquetas nas balanças de Açougue, Hortifrúti e Padaria estejam cientes dessas alterações",
          "nomeRelatorio": "Produtos Que Tiveram o Código de Balança Alterados"
        },
        {
          "id": "a27",
          "descricao": "ENVIAR ACEITE DE MIGRACAO (MVR004)"
        },
        {
          "id": "a28",
          "descricao": "CONFIGURAR SERVIDOR DO BANCO DE DADOS DO CLIENTE: INSTALAR E CONFIGURAR POSTGRESQL, RESTAURAR BACKUP E CONFIGURAR AGENDA DE BACKUP"
        },
        {
          "id": "a29",
          "descricao": "REALIZAR UPDATE NA TABELA DATAPROCESSAMENTO",
          "sql": "UPDATE dataprocessamento SET data = now()"
        },
        {
          "id": "a30",
          "descricao": "COLOCAR ID DO FORNECEDOR NA LOJA"
        },
        {
          "id": "a31",
          "descricao": "COMPILAR VRIMPLANTACAO E TESTAR UMA ATUALIZACAO"
        },
        {
          "id": "a32",
          "descricao": "DELETAR CREDITO ROTATIVO"
        },
        {
          "id": "a33",
          "descricao": "DELETAR CHEQUE"
        },
        {
          "id": "a34",
          "descricao": "DELETAR TRANSACAO CONVENIDADO"
        },
        {
          "id": "a35",
          "descricao": "DELETAR TRANSACAO CONTAS A PAGAR"
        },
        {
          "id": "a36",
          "descricao": "DELETAR TRANSACAO CONTAS A RECEBER"
        }
      ]
    },
    {
      "id": "e3",
      "nome": "Antes da Virada",
      "tarefas": [
        {
          "id": "a37",
          "descricao": "CONFIRMAR ASSINATURA DO MVR004"
        },
        {
          "id": "a38",
          "descricao": "CONFIRMAR RETORNO A PLANILHA DE PRODUTO DE BALANCA"
        },
        {
          "id": "a39",
          "descricao": "CONFIRMAR RETORNO A PLANILHA DE CLIENTE PREFERENCIAL COM LIMITE ZERADO"
        },
        {
          "id": "a40",
          "descricao": "AJUSTAR PRODUTOS BALANCA"
        },
        {
          "id": "a41",
          "descricao": "AJUSTAR PRODUTOS LIMITES DOS CLIENTES PREFERENCIAIS"
        }
      ]
    },
    {
      "id": "e4",
      "nome": "Durante a Virada",
      "tarefas": [
        {
          "id": "a42",
          "descricao": "GERAR BACKUP E GUARDAR NO DRIVE DO PROJETO"
        },
        {
          "id": "a43",
          "descricao": "ATUALIZAR BASE DE DADOS"
        },
        {
          "id": "a44",
          "descricao": "VERIFICAR NOVAMENTE CODIGO ATUAL NULL DE CADA ITEM"
        },
        {
          "id": "a45",
          "descricao": "REALIZAR UPDATE PADRAO NA TABELA DE PRODUTO",
          "sql": "UPDATE\n    produto\nSET\n    conferido = true,\n    numeroparcela = quantidade_de_parcela_que_o_cliente_utiliza"
        },
        {
          "id": "a46",
          "descricao": "REALIZAR UPDATE PADRAO NA TABELA DE PRODUTOCOMPLEMENTO REFERENTE A FLAG EMITE ETIQUETA",
          "sql": "UPDATE\n\tprodutocomplemento\nSET\n\temiteetiqueta = true"
        },
        {
          "id": "a47",
          "descricao": "REALIZAR UPDATE PADRAO NA TABELA DE FORNECEDOR",
          "sql": "UPDATE\n\tfornecedor\nSET\n\tutilizaiva = true,\n\tutilizanfe = true,\n\temitenf = true,\n\tpermitenfsempedido= true,\n\tid_tipocustodevolucaotroca= 2"
        },
        {
          "id": "a48",
          "descricao": "REALIZAR UPDATE PADRAO NA TABELA DE CLIENTE PREFERENCIAL",
          "sql": "UPDATE\n\tclientepreferencial\nSET\n\tpermitecreditorotativo = true,\n\tpermitecheque = true,\n\tpermitechequevista = true,\n\tid_plano =  plano_de_contas_que_o_analista_de_implantacao_informar"
        },
        {
          "id": "a49",
          "descricao": "VERIFICAR A COLUNA DATAALTERACAO NA TABELA IMPLANTACAO.LOG_ATUALIZACAO"
        },
        {
          "id": "a50",
          "descricao": "VERIFICAR TABELA SPED"
        },
        {
          "id": "a51",
          "descricao": "FAZER UPDATE NO PRECO POR EAN"
        }
      ]
    },
    {
      "id": "e5",
      "nome": "Após Virada",
      "tarefas": [
        {
          "id": "a52",
          "descricao": "ANEXAR MVR004 NO ARTIA"
        },
        {
          "id": "a53",
          "descricao": "REPROCESSAR VENDAS NA CONSISTENCIA"
        }
      ]
    }
  ]
};
