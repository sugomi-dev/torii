# O que ele aprende

O Torii vai conhecendo cada repositório, para as reviews seguirem o jeito daquele projeto. O repositório não precisa de arquivo de configuração, e ninguém lá precisa saber que o Torii existe.

## De onde vêm as anotações

**Do código.** Na primeira review de um repositório, uma IA estuda o código principal, sem o pull request: como ele é organizado, as convenções, como é testado. Ela estuda de novo na próxima primeira review depois de um mês, ou quando você pede em **Estudar o código de novo**.

**Das suas decisões.** Depois que você publica uma review, o Torii anota o que aprendeu com os pontos que você recusou ou mudou e com o que você explicou na conversa. Publicar tudo como veio não ensina nada, e o piloto automático também não.

**De você.** Em **Ensinar algo**, escreva o que as IAs devem sempre saber:

> As migrations são revisadas por outro time: não aponte.

## Corrigir

Abra **Repositórios** e escolha um. Cada anotação diz de onde veio.

![As anotações de um repositório, cada uma com a sua origem](/notes.pt-br.webp)

- **Editar** muda o texto. Daí em diante a anotação é sua, e nenhuma IA a muda sozinha.
- **Excluir** tira a anotação. O Torii não a aprende de novo.
- **Debater** abre uma conversa com uma IA, que confere no código principal. Pergunte de onde a anotação veio ou diga o que está errado, e ela ajusta o texto quando você corrige. **Desfazer** volta atrás.

Passe por lá de vez em quando, principalmente depois das primeiras reviews: toda review daquele repositório recebe essas anotações.

## Onde ficam

Só no seu computador, na [pasta do Torii](./reference#arquivos). Nada é escrito no repositório. As anotações vão para as IAs junto com o código, em cada review.
