# Decidir uma review

Uma review que terminou de ser lida espera por você. Na primeira review de um pull request, nada vai para o GitHub antes de você publicar.

## O painel

| | |
|---|---|
| **Pedidas** | Esperam a sua review no GitHub e ainda não começaram aqui. **Iniciar review** começa uma. Abaixo ficam as abertas por você, que nunca começam sozinhas. |
| **Revisando** | As IAs estão lendo. |
| **Esperando você** | Prontas para a sua decisão. |
| **Esperando o autor** | Publicadas, com pontos ainda em aberto. Veja [as rodadas seguintes](./follow-up). |
| **Finalizadas** | Publicadas sem nada em aberto, descartadas, canceladas, ou com a PR mergeada ou fechada. |

Dentro de uma review, o grafo mostra cada etapa. Clique em uma para ver o que a IA leu, quantos tokens usou e o que encontrou. Se uma etapa falhou, o motivo está ali, e **Rodar de novo** repete só ela, com outra IA se você quiser.

## Os pontos

Cada ponto tem a criticidade, o arquivo e a linha, uma explicação e o código em volta, com o que a PR adicionou e removeu. **Mostrar mais linhas** dá mais contexto, e o nome do arquivo o abre no GitHub, no commit que foi revisado.

![Um ponto ao lado do código, com a mensagem e a decisão à direita](/decision.pt-br.webp)

- Desmarque os pontos que não devem ser publicados.
- Quando duas etapas apontam a mesma linha, elas viram um ponto só, com as duas explicações.
- O GitHub só aceita comentários em linhas que estão no diff. Um ponto fora dele vai no texto da review.

O código aparece enquanto a review está aberta. Depois que você decide, o Torii apaga a cópia que baixou, e fica só o link.

## Conversar sobre eles

Pergunte por que algo é um problema, ou diga o que mudar:

> Traduza os pontos para inglês e deixe o f3 como baixa

> O provedor já trata isso por 24 horas. Ainda é um problema?

A IA volta ao código para responder. A lista muda na hora, cada mudança mostra como era antes, e **Desfazer** volta atrás. O que está na lista, e marcado, é o que será publicado.

## Publicar

1. Escreva uma mensagem, ou deixe **Gerar mensagem** fazer um rascunho a partir do que você decidiu. Dá para editar.
2. Escolha **Pedir alterações**, **Comentar** ou **Aprovar**. Em uma PR sua, o GitHub só permite comentar.
3. Leia mais uma vez e publique. A review sai no seu nome.

**Cuidar do resto sozinho** deixa as próximas rodadas com o [piloto automático](./follow-up#piloto-automatico).

**Descartar review** encerra sem publicar nada. Se o GitHub recusar o que foi enviado, nada foi publicado, e a review volta para você com o motivo.

## Se o autor mudar algo enquanto isso

O painel avisa quando o autor enviou código ou respondeu depois da análise. **Atualizar a rodada** confere tudo de novo e descarta o que você decidiu. **Publicar assim mesmo** mantém a sua decisão.
