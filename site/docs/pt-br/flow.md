# O seu fluxo

O fluxo diz o que cada IA procura. Abra **Fluxo** no painel para mudar. As mudanças valem para novas reviews, e as que estão em andamento seguem com o fluxo em que começaram.

![O editor de fluxo, com as etapas da primeira review](/flow.pt-br.webp)

## Os dois fluxos

- **Primeira review:** por padrão, o Claude Code procura bugs e o Codex, problemas de segurança. Se só um estiver conectado, ele faz as duas.
- **Rodadas seguintes:** uma etapa confere o que continua em aberto, e outra procura problemas novos. A primeira não pode ser removida, porque sem ela nada seria fechado. Você pode mudar quem faz.

As etapas do meio rodam lado a lado, duas por vez no Torii inteiro. As outras esperam na fila.

## Adicionar uma etapa

Cada etapa é mais um olhar sobre o mesmo código, e mais um pedido à IA, na sua própria conta. Há etapas prontas para riscos de desempenho, testes e compatibilidade, ou comece de uma em branco.

Em **O que procurar**, diga só o que importa nesta etapa:

> Procure consultas dentro de loops e listas sem limite.

O Torii já explica à IA como ler o código, o que não apontar e como responder. Para o que é particular de um repositório, use as [anotações](./repositories) dele: o fluxo é o mesmo para todos.

Um fluxo tem até 8 etapas. **Voltar ao padrão** apaga as suas.

## Conferir pontos

Uma etapa opcional da primeira review. Uma IA volta ao código e tenta provar que cada ponto está errado antes de você ler.

- O que ela descarta sai da lista, com o motivo. **Trazer de volta** devolve o ponto.
- Ela também pode mudar a criticidade, e o ponto diz qual era antes.
- A review demora mais, e é mais um pedido à IA.

Prefira uma IA diferente da que mais encontra pontos: ninguém duvida bem do próprio trabalho.

## Quando uma IA atinge o limite de uso

Outra IA conectada assume a etapa, e o grafo mostra quem fez de verdade. O Torii dá outra chance à primeira depois de 30 minutos. Com só uma IA conectada, a etapa falha com a mensagem do programa, que costuma dizer quando o uso volta, e você pode rodar de novo mais tarde.
