# Manter ligado

O Torii só procura pedidos enquanto está rodando. Para mantê-lo ligado sem um terminal:

```sh
torii --activate
```

Se o Torii estiver aberto em um terminal, feche-o antes por lá com <kbd>Ctrl</kbd>+<kbd>C</kbd>.

Daí em diante ele roda em segundo plano, volta sozinho se parar e inicia:

| | |
|---|---|
| **Linux** | Com o computador. Precisa de systemd. Se o sistema não permitir, inicia quando você entra na sua conta, e o comando avisa. |
| **macOS** | Quando você entra na sua conta. |
| **Windows** | Quando o WSL inicia, e continua enquanto o WSL estiver aberto. |

## Abrir o painel

```sh
torii
```

Com o Torii ligado em segundo plano, isto só abre o painel. Você pode fechar a janela e o terminal.

## Desligar

```sh
torii --deactivate
```

Ele para e não inicia mais sozinho. As suas reviews, configurações e anotações ficam.

## Atualizar

```sh
torii update
```

Ele instala a versão mais nova pelo npm e, se o Torii estiver ligado em segundo plano, o reinicia. Uma review em andamento continua, repetindo a etapa em que estava. Se o Torii estiver aberto num terminal, feche-o lá e rode `torii` de novo.

Ele atualiza as cópias instaladas com `npm install -g`. Se você instalou de outro jeito, como pelo pnpm, atualize por ele: o próximo `torii` percebe a versão nova e a inicia.

::: info A partir da 0.6.0
As versões anteriores não têm esse comando. Para sair de uma delas, rode `npm install -g @sugomi-js/torii@latest` e depois `torii`.
:::

## Logins e variáveis

O segundo plano guarda o seu `PATH`, o proxy e as pastas dos programas como estavam quando você rodou `--activate`. Rode de novo depois de mudar algum deles.

Tokens nunca são guardados. Se você faz login por uma variável, como `GH_TOKEN` ou `ANTHROPIC_API_KEY`, o segundo plano não a tem, e o comando avisa. Faça o login pelo próprio programa: `gh auth login`, `claude auth login` ou `codex login`.

## systemd no WSL

Se o `--activate` disser que o WSL está sem systemd, coloque isto em `/etc/wsl.conf`:

```ini
[boot]
systemd=true
```

Depois rode `wsl --shutdown` no Windows, o que fecha tudo o que estiver aberto no WSL. Abra de novo e repita `torii --activate`.
