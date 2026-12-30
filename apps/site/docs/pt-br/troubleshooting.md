# Quando algo dá errado

Comece por aqui:

```sh
torii doctor
```

Ele confere as versões, o banco de dados, a porta, o segundo plano, os programas e os logins, o GitHub e as últimas etapas que falharam. Ele não muda nada, e o relatório é em inglês.

- **✓** está certo.
- **!** merece atenção, mas o Torii funciona.
- **✗** impede o Torii de funcionar. A linha de baixo, com uma seta, diz o que fazer.

## Pedir ajuda

Cole o relatório inteiro em [uma issue](https://github.com/sugomi-dev/torii/issues/new). Nomes de repositórios e contas, e-mails e tokens são retirados, mas ele não reconhece tudo: leia antes de enviar.

## Problemas comuns

### Um programa não é encontrado

O Torii procura no seu `PATH` e nas pastas mais comuns. Se o programa estiver em outro lugar, coloque o caminho em **Configurações**, em **Configurar**. Se funciona no terminal e não em segundo plano, rode `torii --activate` de novo, para ele pegar o `PATH` atual.

### Login não feito

```sh
gh auth login
claude auth login
codex login
```

Depois use **Procurar de novo** nas Configurações.

### A porta está em uso por outro programa

Escolha outra, e use-a em todos os comandos:

```sh
TORII_PORT=4118 torii --activate
```

### O painel pede para abrir o Torii em um terminal

O painel só abre pelo link que o `torii` cria, que funciona uma vez, por 2 minutos. Rode `torii` de novo. Se nenhuma janela abrir, `torii --no-open` mostra o endereço para colar no navegador.

### Uma review não começou sozinha

- O Torii só procura enquanto está rodando. O `torii doctor` mostra se ele está.
- O pedido precisa ser para você, pelo nome. Para os seus times, ligue isso nas [Configurações](./settings#pedidos).
- O que já esperava antes do primeiro uso está em **Pedidas**, para você começar.

### Uma etapa falhou

Abra a review e clique na etapa para ver o motivo.

- **Limite de uso atingido:** espere, ou rode de novo com outra IA.
- **Interrompido após 20 minutos:** o pull request provavelmente é grande demais para uma etapa. Rode de novo, com outra IA se você tiver.

### A conta do gh não consegue ver o pull request

A conta que o `gh` usa não tem acesso àquele repositório. Se você tem mais de uma, escolha qual usar em **Configurações**, no **Configurar** do `gh`.

### O GitHub recusou fechar uma conversa

A review foi publicada. O painel mostra um link para você terminar no GitHub.
