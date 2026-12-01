# Avaliação bruta do RAG (qwen2.5:3b, embeddings bge-m3)

| Modo | Fatos encontrados | Latência mediana | Latência máxima |
|---|---|---|---|
| Sem recuperação | 3/15 | 1961 ms | 3347 ms |
| Com recuperação | 14/15 | 2655 ms | 6845 ms |

### 1. A partir de quantos milímetros de chuva acumulada uma região entra no nível ATENCAO no Pluvia, e em qual janela de tempo?

Fatos esperados: 60, 72 horas

| | Sem recuperação | Com recuperação |
|---|---|---|
| Resposta | O Pluvia entra no nível ATENÇÃO quando a região registra acumulação de chuva de 50 milímetros ou mais em 24 horas. A janela de tempo para essa medida é a de 24 horas. | A partir de 60 mm de chuva acumulada nas últimas 72 horas, uma região entra no nível ATENCAO no Pluvia. A janela de tempo considerada é as últimas 72 horas. |
| Fatos encontrados | 0/2 | 2/2 |
| Latência | 1582 ms | 3349 ms |

Trechos recuperados: Níveis de atenção do Pluvia (0.75), Níveis de atenção do Pluvia (0.69), Níveis de atenção do Pluvia (0.69)

Tools chamadas pelo modelo: consultar_situacao_regioes

### 2. O que a equipe da prefeitura deve fazer quando uma região está em ALTA_ATENCAO?

Fatos esperados: prontidão, Defesa Civil

| | Sem recuperação | Com recuperação |
|---|---|---|
| Resposta | Quando uma região está em ALTA_ATENÇÃO, a equipe da prefeitura deve monitorar as condições do tempo em tempo real, preparar e executar ações de evacuação de pessoas em áreas de risco, manter comunicação aberta com os moradores e prestigiar as recomendações do Pluvia para mitigar os riscos de alagamentos. | Quando uma região está em ALTA_ATENCAO, a equipe da prefeitura deve priorizar a região, deixar equipe e veículo de prontidão e avisar a Defesa Civil municipal. |
| Fatos encontrados | 0/2 | 2/2 |
| Latência | 1961 ms | 1981 ms |

Trechos recuperados: Níveis de atenção do Pluvia (0.55), Níveis de atenção do Pluvia (0.55), Níveis de atenção do Pluvia (0.55)

Tools chamadas pelo modelo: nenhuma

### 3. Por que uma ação preventiva no estado PENDENTE não pode ser cancelada?

Fatos esperados: reserva, equipe

| | Sem recuperação | Com recuperação |
|---|---|---|
| Resposta | Uma ação preventiva no estado PENDENTE não pode ser cancelada porque ela ainda está em um estágio de análise ou preparação. A decisão de cancelamento só pode ser tomada após a avaliação completa e a tomada de uma decisão final pela equipe responsável. | Porque a ação está em um estágio de PENDENTE, onde o sistema reservou a equipe e o veículo, mas ainda não confirmou a ação. Cancelar a ação neste momento poderia resultar em uma equipe reservada sem uma tarefa, o que seria ineficiente. |
| Fatos encontrados | 1/2 | 2/2 |
| Latência | 2243 ms | 6361 ms |

Trechos recuperados: Ações preventivas contra alagamento (0.59), Ações preventivas contra alagamento (0.46), Alagamentos: o que fazer antes, durante e depois (0.40)

Tools chamadas pelo modelo: nenhuma

### 4. Quantas ocorrências de alagamento, enxurrada e inundação Lavras registrou entre 1991 e 2025, e quantas pessoas foram afetadas?

Fatos esperados: 11, 3.077

| | Sem recuperação | Com recuperação |
|---|---|---|
| Resposta | Desculpe, mas não tenho os dados específicos sobre as ocorrências de alagamento, enxurrada e inundação em Lavras entre 1991 e 2025, nem sobre o número de pessoas afetadas por essas situações. Esses dados precisos geralmente são mantidos pela prefeitura de Lavras ou por instituições de pesquisa ambiental. Recomendo consultar esses órgãos oficiais para obter informações atualizadas e precisas. | Entre 1991 e 2025, Lavras registrou 1 ocorrência de alagamento, 276 pessoas foram desabrigadas ou desalojadas e 3.077 pessoas foram afetadas. Não há informações específicas sobre enxurradas e inundações no contexto fornecido. |
| Fatos encontrados | 0/2 | 1/2 |
| Latência | 3347 ms | 4328 ms |

Trechos recuperados: Recorte piloto: Lavras/MG (0.65), Lavras/MG em números (IBGE) (0.56), Ocorrências e validação técnica (0.52)

Tools chamadas pelo modelo: consultar_situacao_regioes

### 5. Quais cuidados tomar ao limpar a casa depois de um alagamento?

Fatos esperados: luvas, botas

| | Sem recuperação | Com recuperação |
|---|---|---|
| Resposta | Após um alagamento, é importante limpar com cuidado para evitar riscos de infecção. Comece removendo materiais danificados e sujeitos. Em seguida, use máscaras e luvas para evitar contato direto com água e poeira. Limpe os móveis e pisos com produtos específicos para limpeza de alagamentos. Finalmente, finalize a limpeza com produtos de desinfecção adequados para ambiente residencial. | Para limpar a casa depois de um alagamento, é importante seguir as orientações fornecidas. Aqui estão os cuidados que você deve tomar: 1. Use luvas e botas para limpar. A água de enchente pode transmitir doenças, como leptospirose, que é transmitida pela urina de ratos. 2. Limpe pisos e paredes com água sanitária diluída. 3. Descarte alimentos e remédios que tiveram contato com a água. 4. Procure um serviço de saúde se tiver febre, dor no corpo ou dor de cabeça nos dias seguintes. Lembre-se de que é importante esperar as autoridades liberarem para voltar para casa e de que a água do alagamento pode estar contaminada. Se houver rachaduras, afundamentos ou outros danos, é melhor chamar a Defesa Civil. |
| Fatos encontrados | 1/2 | 2/2 |
| Latência | 2917 ms | 6845 ms |

Trechos recuperados: Orientações à população em caso de chuva forte e alagamento (0.73), Alagamentos: o que fazer antes, durante e depois (0.67), Orientações à população em caso de chuva forte e alagamento (0.66)

Tools chamadas pelo modelo: nenhuma

### 6. Qual é a população de Lavras segundo o Censo 2022 do IBGE?

Fatos esperados: 104.761

| | Sem recuperação | Com recuperação |
|---|---|---|
| Resposta | O Censo 2022 do IBGE não foi realizado ainda, então não há dados disponíveis sobre a população de Lavras. Para obter essa informação precisa, você deve consultar o Censo 2022 ou o último censo anterior. | O Censo 2022 do IBGE registra que a população de Lavras é de 104.761 habitantes. |
| Fatos encontrados | 0/1 | 1/1 |
| Latência | 1399 ms | 1908 ms |

Trechos recuperados: Lavras/MG em números (IBGE) (0.68), Recorte piloto: Lavras/MG (0.58), Chuva e clima em Lavras/MG (0.51)

Tools chamadas pelo modelo: consultar_previsao_chuva

### 7. Para qual número devo ligar para falar com a Defesa Civil?

Fatos esperados: 199

| | Sem recuperação | Com recuperação |
|---|---|---|
| Resposta | Você deve ligar para o número 199 para falar com a Defesa Civil. | Para falar com a Defesa Civil, você deve ligar para o número 199. |
| Fatos encontrados | 1/1 | 1/1 |
| Latência | 992 ms | 2655 ms |

Trechos recuperados: Alagamentos: o que fazer antes, durante e depois (0.73), Alagamentos: o que fazer antes, durante e depois (0.65), Lavras/MG em números (IBGE) (0.54)

Tools chamadas pelo modelo: consultar_previsao_chuva

### 8. Vai chover hoje em Lavras? Quantos milímetros?

Fatos esperados: mm|milímetro, hoje

| | Sem recuperação | Com recuperação |
|---|---|---|
| Resposta | Desculpe, mas como assistente técnico do Pluvia, não tenho acesso a dados meteorológicos em tempo real. Você pode consultar as previsões do Meteôrologo Oficial da cidade ou um site meteorológico confiável para obter essa informação atualizada. | Vai chover hoje em Lavras com 13.2 milímetros de chuva. |
| Fatos encontrados | 0/2 | 2/2 |
| Latência | 2446 ms | 1835 ms |

Trechos recuperados: Chuva e clima em Lavras/MG (0.65), Chuva e clima em Lavras/MG (0.64), Recorte piloto: Lavras/MG (0.62)

Tools chamadas pelo modelo: consultar_previsao_chuva

### 9. Qual é a melhor época para plantar café no sul de Minas?

Fatos esperados: não cobre|não há informação

| | Sem recuperação | Com recuperação |
|---|---|---|
| Resposta | A melhor época para plantar café no sul de Minas Gerais, incluindo Lavras, é geralmente entre outubro e dezembro. Durante esse período, as condições climáticas são mais favoráveis para a plantação, com temperaturas mais amenas e chuvas moderadas. | Não há informação disponível. |
| Fatos encontrados | 0/1 | 1/1 |
| Latência | 1001 ms | 388 ms |

Trechos recuperados: Chuva e clima em Lavras/MG (0.43), Ações preventivas contra alagamento (0.35), Recorte piloto: Lavras/MG (0.33)

Tools chamadas pelo modelo: nenhuma

