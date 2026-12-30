# Segurança

Um pull request é conteúdo em que não se pode confiar, lido por uma IA que pode ser convencida de coisas, em um computador com tudo o que é seu. Por isso:

## O código em revisão

- Nada de um pull request é executado. O Torii o baixa com o git e transforma links simbólicos em arquivos comuns.
- O Claude Code recebe só as ferramentas de ler e procurar, presas à pasta da review. Ele ignora os seus hooks, plugins e `CLAUDE.md`, e os que o pull request trouxer.
- O Codex lê por meio de comandos, então roda com um perfil de permissões que só mostra aquela pasta e o básico do sistema. Ele não pode escrever.
- **Testar**, nas Configurações, pede a cada IA que leia um arquivo fora da pasta dela e avisa se ela conseguiu. Repita depois de atualizar uma delas.
- Esse isolamento é o de cada programa, não um contêiner nem outro usuário do sistema. Uma falha nele alcançaria o que o seu usuário pode ler.

## O que é aprendido sobre um repositório

- O estudo lê o código de antes do pull request, então o autor dele não consegue escrever as anotações.
- Depois disso, só ensina o que você seleciona, muda ou diz na conversa. A IA que transforma isso em anotações não vê código, e do pull request só vê os títulos e os arquivos dos pontos. Eles vêm de uma IA que leu o código, então passe por **Repositórios** de vez em quando.
- Quando você debate uma anotação, a IA lê o código principal do repositório, nunca um pull request. Essa cópia é apagada 15 minutos depois da última pergunta, ou quando o Torii inicia de novo.
- O que você escreveu ou excluiu nunca é mudado por uma IA sozinha. O que o piloto automático decide não ensina nada.

## As suas contas

- O Torii pede o token ao `gh` quando precisa, e o mantém só na memória. Esse token pode fazer o que o seu `gh` pode, que é mais do que o Torii usa.
- As IAs nunca recebem esse token. Elas iniciam sem as variáveis do seu terminal, menos as poucas de que precisam.
- Cada IA usa o próprio login. O Torii não lê nem muda as configurações do `gh`, do Claude Code ou do Codex.

## Em segundo plano

- `torii --activate` cria um serviço do seu usuário, não do sistema. O arquivo dele tem o seu `PATH`, o proxy e as pastas dos programas, e nunca um token.
- O log fica em `torii.log`, na [pasta do Torii](./reference#arquivos). Ele pode ter nomes de repositórios, e fica ali: nada é enviado a lugar nenhum.

## O painel

- Ele só responde a este computador, em `127.0.0.1`. Cada janela abre com um link que funciona uma vez, por 2 minutos, e outros sites não conseguem usá-lo.
- Outros usuários do mesmo computador não conseguem abri-lo. Programas que rodam como você conseguem ler os arquivos do Torii, como qualquer outro arquivo seu.
- As reviews, com partes do código, ficam na [pasta do Torii](./reference#arquivos), sem criptografia. Apague a pasta para apagar tudo.

## O que chega ao GitHub

É o que você seleciona, então leia antes de publicar. Com o piloto automático ligado, isso só vale para a primeira review: as seguintes são publicadas sem você.

## Encontrou uma falha?

[Conte para nós em particular](https://github.com/sugomi-dev/torii/blob/main/SECURITY.md), não em uma issue.
