# Referência

## Comandos

| | |
|---|---|
| `torii` | Abre o painel, e inicia o Torii se ele não estiver rodando. |
| `torii --no-open` | Mostra o endereço em vez de abrir uma janela. |
| `torii --activate` | Mantém ligado em segundo plano, também depois de reiniciar. |
| `torii --deactivate` | Desliga o segundo plano. |
| `torii update` | Instala a versão mais nova e reinicia o Torii se ele estiver em segundo plano. |
| `torii doctor` | Procura o que está errado. Sai com 1 quando algo impede o Torii de funcionar. |
| `torii --version` | Mostra a versão instalada. |
| `torii --help` | Mostra os comandos. |

## Variáveis

| | | |
|---|---|---|
| `TORII_PORT` | Porta do painel, só para este computador | `4117` |
| `TORII_DATA_DIR` | Onde tudo fica guardado | veja abaixo |

## Arquivos

Tudo fica em uma pasta:

- **Linux e WSL:** `~/.local/share/torii`, ou `torii` dentro de `XDG_DATA_HOME`
- **macOS:** `~/Library/Application Support/torii`

| | |
|---|---|
| `torii.db` | Reviews, configurações, fluxo e anotações, em SQLite |
| `workspaces/` | O código das reviews que estão abertas |
| `torii.log` | O que o Torii diz quando roda em segundo plano |
| `key` | Prova que um comando do terminal é seu. Não compartilhe. |

Feche o Torii antes de copiar a pasta, para um backup. Para apagar tudo, rode `torii --deactivate` e apague-a.

## Limites

| | |
|---|---|
| Procura por pedidos | a cada minuto |
| Etapas de IA ao mesmo tempo | 2 |
| Cada etapa de IA | 20 minutos |
| Etapas em um fluxo | 8 |
| Tempo quieto antes de outra rodada | 5 minutos |
| Rodadas seguidas do piloto automático | 10 |

## Desinstalar

```sh
torii --deactivate
npm uninstall -g @sugomi-js/torii
```

Depois apague a pasta acima, se não quiser guardar as suas reviews.
