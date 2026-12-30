# Primeiros passos

Quando alguém pede a sua review, o Torii já deixa o código lido antes de você abrir. O Claude Code e o Codex procuram problemas, você discute o que eles encontraram, e a lista final vai para o GitHub no seu nome.

Ele roda no seu computador, com o `gh`, o `claude` e o `codex` que você já usa. Não existe servidor nosso, chave para copiar nem nada para instalar na sua organização.

## O que você precisa

- Linux, macOS ou Windows com WSL.
- [Node.js](https://nodejs.org) 24 ou mais novo.
- `git` e o [GitHub CLI](https://cli.github.com), com o login feito por `gh auth login`.
- [Claude Code](https://code.claude.com/docs/en/setup) ou [Codex](https://developers.openai.com/codex/cli), com o login feito. Um basta.

::: tip No Windows
Instale tudo dentro do WSL: Node.js, `git`, `gh`, as IAs e o Torii. O painel abre no navegador do Windows.
:::

## Instalar

```sh
npm install -g @sugomi-js/torii
torii
```

Uma janela abre com o painel. Deixe o terminal aberto enquanto usa, ou [mantenha o Torii ligado em segundo plano](./background).

## A sua primeira review

O painel lista os pull requests que já esperam a sua review, primeiro os que tiveram atividade recente. Escolha um e clique em **Iniciar review**.

Abaixo ficam os que você abriu, se quiser saber o que um revisor diria antes de alguém ler. Esses nunca começam sozinhos. Para qualquer outro, cole o link.

Se o `gh` ou as IAs não estiverem com o login feito neste computador, o painel mostra o que falta no lugar da lista. Abra **Configurações** para ver o que foi encontrado e o comando para fazer o login.

A review leva alguns minutos. Você pode fechar o painel enquanto isso: o que conta é o Torii estar rodando. Quando ela termina, vai para **Esperando você**, e nada foi publicado no GitHub ainda. [Decidir uma review](./reviews) mostra o que fazer a partir daí.

::: info A primeira demora mais
Na primeira review de um repositório, uma IA também estuda o código principal e anota como o projeto funciona, para orientar esta review e as seguintes. Veja [como isso é feito e onde conferir](./repositories).
:::

## Daí em diante

O Torii pergunta ao GitHub a cada minuto quais pull requests esperam a sua review, e começa sozinho. Se ele estava desligado quando alguém pediu, põe tudo em dia ao iniciar.

O que já esperava por você antes do primeiro uso só aparece na lista. Revisar tudo de uma vez poderia gastar o limite de uso da sua IA, então você escolhe quais começar.

## Antes de usar no trabalho

O código de cada review sai do seu computador para a IA que o lê, da Anthropic ou da OpenAI, na sua própria conta. Só revise código dos outros se você puder enviá-lo para lá.
