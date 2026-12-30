# O que ele aprende

O Torii vai conhecendo cada repositório, para as reviews seguirem o jeito daquele projeto. O repositório não precisa de arquivo de configuração, e ninguém lá precisa saber que o Torii existe.

O que ele sabe são anotações curtas, de uma frase cada. Uma anotação chega lá de três jeitos: pelo estudo do código, pelas suas decisões e pelo que você escreve.

## A primeira review: o estudo

Na primeira vez que o Torii revisa um pull request de um repositório, há uma etapa a mais antes das outras: **Estudar o repositório**.

1. O Torii baixa o código como ele era **antes** do pull request. O que o autor escreveu não está lá, então não consegue influenciar as anotações.
2. Uma IA lê esse código e procura o que um revisor recém-chegado erraria:
   - o que o projeto faz, as linguagens, os frameworks e a estrutura;
   - as convenções que o código segue de verdade, como erros, permissões, validação e acesso a dados, e onde fica cada tipo de coisa;
   - como ele é testado, e o que se espera que tenha teste;
   - o que o linter, os tipos e o CI já garantem, para ninguém precisar apontar.
3. Ela começa por documentos como `README`, `CONTRIBUTING`, `AGENTS.md` ou `CLAUDE.md`, mas precisa confirmar no código o que eles dizem.
4. Ela escreve até 20 anotações, só do que viu em mais de um lugar ou na configuração. Quando ajuda, a anotação traz o caminho onde você pode verificar.

As anotações são assim:

> Valores em dinheiro são inteiros em centavos. Nenhum cálculo usa números com casas decimais.

> Chamadas ao provedor de pagamento passam por payments/provider.ts, que já registra os erros.

O estudo não procura problemas: ele diz como o projeto é, e as etapas de revisão já usam isso na mesma review. Se ele falhar, a review continua sem ele, e a próxima tenta de novo.

### Ver o que ele encontrou

Clique em **Estudar o repositório** no grafo daquela review. Ali estão as anotações, e o log mostra os arquivos que a IA abriu. **Ver ou corrigir as anotações** leva para todas elas.

Para verificar uma anotação, abra o caminho que ela cita, ou use **Debater** e pergunte de onde ela veio.

### Quando ele estuda de novo

O código muda, então a primeira review de um pull request que chega um mês depois do último estudo faz outro. **Estudar o código de novo**, na página do repositório, pede isso antes: o estudo acontece na próxima primeira review, não na hora.

Um estudo novo substitui as anotações do anterior. As que vieram das suas decisões, e as que você escreveu ou editou, ficam.

## As reviews seguintes: as suas decisões

Depois que você publica uma review, uma IA olha o que você fez com os pontos e decide se aquilo ensina algo:

| O que você fez | O que pode ensinar |
|---|---|
| Explicou algo na conversa | Como aquilo funciona neste projeto. É o melhor jeito de ensinar. |
| Recusou o mesmo tipo de ponto em mais de uma review | Que ele não importa aqui. |
| Recusou uma vez, sem dizer por quê | Nada ainda: não dá para saber o motivo. |
| Trouxe de volta o que a conferência tinha descartado | Que aquilo importa aqui. |
| Pediu para traduzir, encurtar ou reescrever | Nada: vale só para aquela review. |
| Publicou tudo como veio | Nada. |

Por isso, em vez de só desmarcar um ponto, diga o motivo na conversa:

> Isso não é problema aqui: o gateway já limita o tamanho da requisição.

Essa IA não vê o código nem o texto do pull request, só os títulos, as criticidades e os arquivos dos pontos e o que você escreveu. A maioria das reviews não ensina nada, e uma muda no máximo 5 anotações. Ela pode adicionar uma anotação, corrigir uma ou tirar uma que se mostrou errada.

Para ver o que uma review ensinou, abra-a e clique em **Publicar**. O log diz o que foi aprendido, corrigido ou esquecido.

O que o [piloto automático](./follow-up#piloto-automatico) decide não ensina nada.

## O que você escreve

Em **Repositórios**, escolha um e use **Ensinar algo**. Serve para o que o código não mostra:

> As migrations são revisadas por outro time: não aponte.

Só dá para ensinar um repositório que está na lista, o que acontece depois da primeira review dele.

## Corrigir

Abra **Repositórios** e escolha um. Cada anotação diz de onde veio.

![As anotações de um repositório, cada uma com a sua origem](/notes.pt-br.webp)

- **Editar** muda o texto. Daí em diante a anotação é sua, e nenhuma IA a muda sozinha.
- **Excluir** tira a anotação. O Torii não a aprende de novo.
- **Debater** abre uma conversa com uma IA, que confere no código principal. Pergunte de onde a anotação veio ou diga o que está errado, e ela ajusta o texto quando você corrige. **Desfazer** volta atrás.

Passe por lá depois da primeira review de um repositório. Toda review dele recebe essas anotações, então uma errada repete o erro até você corrigir.

Um repositório guarda até 40 anotações. Quando enche, exclua o que importa menos para abrir espaço.

## Onde ficam

Só no seu computador, na [pasta do Torii](./reference#arquivos). Nada é escrito no repositório. As anotações vão para as IAs junto com o código, em cada review.
