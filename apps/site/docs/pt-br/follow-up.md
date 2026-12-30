# Rodadas seguintes e piloto automático

Depois que você publica uma review com pontos, o Torii acompanha o pull request até não sobrar nenhum em aberto.

## Quando uma rodada começa

Uma rodada começa quando o autor envia código, responde, ou alguém fecha um ponto no GitHub. O Torii espera o pull request ficar 5 minutos quieto, porque as pessoas enviam e respondem várias coisas seguidas. **Conferir agora** não espera.

Em cada rodada, uma IA volta ao código e dá uma conclusão para cada ponto em aberto:

| | |
|---|---|
| **resolvido** | O código agora resolve. O autor dizer que resolveu não basta. |
| **não é problema** | A resposta do autor, ou o código, mostra que nunca foi. |
| **aceito** | Continua lá, e o autor assume o risco. |
| **continua aberto** | Nada resolveu ainda. |

Outra etapa procura problemas novos no que mudou desde a última review.

## A sua decisão

Para cada ponto, você vê a conclusão, o motivo e um rascunho da resposta. Edite a resposta, escolha se o ponto fecha e publique como na primeira review.

Um ponto **aceito** nunca é fechado por você. Se concorda com o autor, marque **Fechar este ponto**.

Se o GitHub recusar fechar uma conversa ou receber uma resposta, o painel mostra um link para você terminar por lá.

**Parar de acompanhar** encerra as rodadas daquele pull request.

## Piloto automático

O piloto automático decide as próximas rodadas no seu lugar. Ele fica desligado até você ligar, em uma review com **Cuidar do resto sozinho**, ou em todas as novas nas **Configurações**. A primeira review é sempre sua.

Em cada rodada, ele:

- responde ao autor e fecha o que está **resolvido** ou **não é problema**;
- publica os problemas novos que encontrou, menos os de criticidade baixa. Ele pede alterações quando algum é de criticidade alta ou crítica, e nos outros casos só comenta;
- aprova quando todos os pontos estão fechados e nada novo apareceu. Em uma PR sua, ele comenta em vez de aprovar.

Ele para e chama você quando:

- o autor quer assumir um risco em vez de resolver;
- uma etapa falhou, então nem tudo foi conferido;
- ele já decidiu 10 rodadas seguidas ali.

::: warning Ele aprova no seu nome
A aprovação se baseia no que uma IA concluiu. Pense duas vezes onde uma aprovação sozinha já permite o merge.
:::
