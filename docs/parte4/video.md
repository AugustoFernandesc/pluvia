# Vídeo da Parte 4

🎬 **Assista no YouTube:** https://youtu.be/Glr2bbxWp9Y (10min16s)

O vídeo mostra o Pluvia funcionando de ponta a ponta, com o **painel web** do gestor à esquerda e o **app mobile** à direita, os dois passando pelo Kong e pelos BFFs.

| Parte | O que aparece | Início |
|---|---|---|
| 1 · Sistema e arquitetura | Painel, arquitetura final e os 10 bancos, um por serviço, com volume e rede próprios | 0:00 |
| 2 · CQRS | Chuva simulada no web: o Risco grava a sinalização e o modelo de leitura muda o nível no web e no app | 1:12 |
| 3 · SAGA | O gestor cria a ação no web (Equipes e Frota reservam). O agente a vê no app, inicia e conclui com relato, e o web mostra o resultado. Em seguida, a vistoria recusada pela Frota e a compensação que libera a equipe | 2:09 |
| 4 · IA | Explicação da região, previsão de chuva por tool do LangChain e respostas da base, no web e no app. Com o Ollama derrubado, as respostas saem em modo fallback | 4:47 |
| 5 · LLM | Mesma pergunta com e sem a base, resposta do cache em 0 ms, circuit breaker com o modelo fora e os números de avaliação, latência e custo | 7:22 |

## O que é demonstrado

| Critério da Parte 4 | No vídeo |
|---|---|
| Sistema funcional de ponta a ponta | Gateway, BFF Web, BFF Mobile e serviços de domínio, com as rotas visíveis no modo bastidores |
| SAGA com compensação | Caminho feliz até a conclusão em campo e falha da Frota com `LiberarEquipe` |
| CQRS | Escrita no Risco refletida no panorama de leitura em ~2 s |
| RAG | Base própria em pgvector, trechos consultados e comparação com e sem recuperação (14/15 contra 3/15 fatos) |
| LangChain | Chain com tools que consultam a previsão (Monitoramento) e a situação das regiões (Território e Risco) |
| LLM como serviço distribuído | Timeout com retry, circuit breaker, cache e fallback; latência e custo em [`rag-e-llm.md`](rag-e-llm.md) |

As páginas de apoio usadas no vídeo ficam em [`docs/parte4/video/`](video/).
